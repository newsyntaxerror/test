// 30fps 고정 MP4 인코딩 — 원본 영상의 프레임을 한 장씩 WebCodecs(VideoEncoder)로
// 인코딩하고 내장 mp4-muxer로 묶는다. 오디오는 '원본 소리'를 그대로(음량·음소거·배속만
// 반영) AAC로 넣고, AAC 인코더가 없거나 청크를 하나도 못 내보내는 환경(아이폰 구버전)은
// MediaRecorder(오디오 전용)로 녹음해 그 AAC 프레임을 합친다(하이브리드).
// WebCodecs 자체가 없는 브라우저는 실시간 MediaRecorder 녹화로 내려간다.
import { Muxer, ArrayBufferTarget } from './mp4-muxer.js?v=1.0.0';
import {
  audioRecorderSupported,
  pickAudioRecorderMime,
  recordAudioMp4,
  measureAudioStart,
  demuxAudioMp4,
  isWebKit,
} from './audio-mp4.js?v=1.0.0';
import { diagLog } from './diag.js?v=1.0.0';

export const FPS = 30;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function webCodecsVideoSupported() {
  return typeof window.VideoEncoder === 'function' && typeof window.VideoFrame === 'function';
}
export function webCodecsAudioSupported() {
  return typeof window.AudioEncoder === 'function' && typeof window.AudioData === 'function';
}
export function hybridAudioSupported() {
  return webCodecsVideoSupported() && audioRecorderSupported();
}
export { pickAudioRecorderMime };

// ── 인코더 설정 ─────────────────────────────────────────────
function videoCandidates(res) {
  const base = { width: res.w, height: res.h, bitrate: res.vbps, framerate: FPS };
  const codecs = res.h > 1280
    ? ['avc1.420028', 'avc1.4d0028', 'avc1.640028']
    : ['avc1.42001f', 'avc1.4d001f', 'avc1.64001f'];
  return codecs.map((codec) => ({ ...base, codec, avc: { format: 'avc' }, latencyMode: 'quality' }));
}

export async function pickVideoConfig(res) {
  for (const cfg of videoCandidates(res)) {
    try {
      const r = await VideoEncoder.isConfigSupported(cfg);
      if (r && r.supported) return r.config || cfg;
    } catch (e) { /* 다음 후보 */ }
  }
  return null;
}

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

// 표준 AudioSpecificConfig(2바이트) 만들기
export function aacAsc(sampleRate, channels) {
  const bits = [];
  const push = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  push(2, 5);                                 // AAC-LC
  const fi = AAC_RATES.indexOf(sampleRate);
  if (fi < 0) { push(15, 4); push(sampleRate, 24); } else push(fi, 4);
  push(channels || 2, 4);
  while (bits.length % 8) bits.push(0);
  const out = new Uint8Array(bits.length / 8);
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    out[i / 8] = b;
  }
  return out;
}

// WebKit(iOS 26)은 esds 통째를 description으로 보낸다(WebKit 302253) → 표준 ASC로 교체
function validAsc(desc) {
  if (!desc) return false;
  const u8 = desc instanceof Uint8Array ? desc : new Uint8Array(desc);
  if (u8.length < 2 || u8.length > 5) return false;
  const objectType = u8[0] >> 3;
  if (objectType < 1 || objectType > 4) return false;
  const fi = ((u8[0] & 0x07) << 1) | (u8[1] >> 7);
  if (fi > 12 && fi !== 15) return false;
  return true;
}

export async function pickAudioConfig(sampleRate = 48000) {
  const cands = [
    { codec: 'mp4a.40.2', mux: 'aac', chunk: 1024, bitrate: 192000 },
    { codec: 'opus', mux: 'opus', chunk: 960, bitrate: 160000 },
  ];
  for (const c of cands) {
    const cfg = { codec: c.codec, sampleRate, numberOfChannels: 2, bitrate: c.bitrate };
    try {
      const r = await AudioEncoder.isConfigSupported(cfg);
      if (r && r.supported) return { ...c, cfg: r.config || cfg };
    } catch (e) { /* 다음 후보 */ }
  }
  return null;
}

// ── 원본 영상 프레임 꺼내기 ─────────────────────────────────
// display:none 이면 iOS 사파리가 백그라운드 디코딩을 스로틀링하므로 화면 밖 2px로 붙여 둔다.
export class FrameGrabber {
  constructor() {
    this.el = null;
    this.url = null;
  }

  async setSource(url) {
    if (!url) { this.el = null; this.url = null; return; }
    if (this.url === url && this.el) return;
    if (!this.el) {
      const v = document.createElement('video');
      v.muted = true;
      v.defaultMuted = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('muted', '');
      v.preload = 'auto';
      v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
      document.body.appendChild(v);
      this.el = v;
    }
    const v = this.el;
    this.url = url;
    await new Promise((resolve) => {
      let done = false;
      const fin = () => { if (done) return; done = true; v.removeEventListener('loadeddata', fin); v.removeEventListener('error', fin); resolve(); };
      v.addEventListener('loadeddata', fin);
      v.addEventListener('error', fin);
      v.src = url;
      try { v.load(); } catch (e) {}
      setTimeout(fin, 8000);
    });
  }

  async seekTo(time) {
    const v = this.el;
    if (!v) return;
    const t = Math.max(0, time);
    const target = Math.min(t, Math.max(0, (v.duration || t) - 0.001));
    if (v.readyState >= 2 && Math.abs(v.currentTime - target) < 1 / 90) return;
    await new Promise((resolve) => {
      let done = false;
      const fin = () => {
        if (done) return;
        done = true;
        v.removeEventListener('seeked', fin);
        resolve();
      };
      v.addEventListener('seeked', fin);
      try { v.currentTime = target; } catch (e) { fin(); return; }
      setTimeout(fin, 140);                 // 무한 대기 방지
    });
    if (typeof v.requestVideoFrameCallback === 'function') {
      await new Promise((resolve) => {
        let done = false;
        const fin = () => { if (done) return; done = true; resolve(); };
        const to = setTimeout(fin, 90);
        try { v.requestVideoFrameCallback(() => { clearTimeout(to); fin(); }); } catch (e) { clearTimeout(to); fin(); }
      });
    }
  }

  destroy() {
    if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el);
    this.el = null;
    this.url = null;
  }
}

// ── 오디오 A: 오프라인 믹스(AudioBuffer) → AAC/Opus 청크 ──────
// 먹서에 넣기 전에 배열로 모아 둔다. 인코더가 청크를 0개 내보내면(아이폰 버그)
// 여기서 실패로 끝나고, 호출 쪽이 MediaRecorder 경로로 넘어간다.
async function encodeAudioChunks(audioBuffer, acfg, onProgress) {
  const srcRate = audioBuffer.sampleRate;
  const totalFrames = audioBuffer.length;
  const L = audioBuffer.getChannelData(0);
  const R = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : L;
  const chunks = [];
  let error = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      try {
        if (acfg.mux === 'aac') {
          const dc = meta && meta.decoderConfig;
          const desc = dc && dc.description;
          if (dc && !validAsc(desc)) {
            meta = { ...(meta || {}), decoderConfig: { ...dc, description: aacAsc(srcRate, 2) } };
          } else if (!dc && chunks.length === 0) {
            meta = { ...(meta || {}), decoderConfig: { codec: 'mp4a.40.2', sampleRate: srcRate, numberOfChannels: 2, description: aacAsc(srcRate, 2) } };
          }
        }
        chunks.push({ chunk, meta });
      } catch (e) { if (!error) error = e; }
    },
    error: (e) => { error = e; },
  });
  enc.configure({ ...acfg.cfg, sampleRate: srcRate, numberOfChannels: 2 });
  const block = acfg.chunk;
  for (let off = 0; off < totalFrames; off += block) {
    if (error) break;
    const n = Math.min(block, totalFrames - off);
    const data = new Float32Array(n * 2);
    data.set(L.subarray(off, off + n), 0);
    data.set(R.subarray(off, off + n), n);
    const ad = new AudioData({
      format: 'f32-planar',
      sampleRate: srcRate,
      numberOfFrames: n,
      numberOfChannels: 2,
      timestamp: Math.round((off * 1e6) / srcRate),
      data,
    });
    enc.encode(ad);
    ad.close();
    if (enc.encodeQueueSize > 24) await sleep(2);
    if (onProgress && off % (block * 40) === 0) onProgress({ phase: 'audio', done: off, total: totalFrames });
  }
  if (!error) { try { await enc.flush(); } catch (e) { error = e; } }
  try { enc.close(); } catch (e) {}
  if (error) throw error;
  if (!chunks.length) throw new Error('오디오 인코더가 소리를 하나도 내보내지 못했어요');
  return chunks;
}

// ── 오디오 B: MediaRecorder(오디오 전용) → AAC/Opus 프레임 ────
function bufferFirstSound(audioBuffer) {
  const L = audioBuffer.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < L.length; i += 13) peak = Math.max(peak, Math.abs(L[i]));
  if (peak < 1e-4) return null;
  const thr = Math.max(1e-4, peak * 0.02);
  const n = Math.min(L.length, Math.floor(audioBuffer.sampleRate * 0.8));
  for (let i = 0; i < n; i += 16) {
    let m = 0;
    const e = Math.min(i + 16, L.length);
    for (let j = i; j < e; j++) m = Math.max(m, Math.abs(L[j]));
    if (m > thr) return i / audioBuffer.sampleRate;
  }
  return null;
}

async function prepareHybridAudio(audioBuffer, audioContext, total, onProgress) {
  if (!audioBuffer || !audioRecorderSupported()) return null;
  const mixFirstSound = bufferFirstSound(audioBuffer);
  try {
    onProgress && onProgress({ phase: 'audio-record', t: 0, total: audioBuffer.duration });
    const rec = await recordAudioMp4(audioBuffer, { audioContext, onProgress });
    if (!rec) return null;
    onProgress && onProgress({ phase: 'audio-demux' });
    const raw = await rec.blob.arrayBuffer();
    const src = demuxAudioMp4(raw);
    if (!src || !src.samples.length) return null;

    const start = await measureAudioStart(rec, audioContext, src.samples[0].ts, rec.intendedOffset, mixFirstSound) + (src.editStart || 0);
    const samples = [];
    for (const s of src.samples) {
      let ts = s.ts - start;
      let dur = s.dur;
      if (ts + dur <= 0) continue;
      if (ts >= total - 0.002) continue;
      if (ts < 0) { dur += ts; ts = 0; }
      dur = Math.min(dur, total - ts);
      if (!(dur > 0)) continue;
      samples.push({ data: s.data, ts, dur });
    }
    if (!samples.length) return null;
    return {
      codec: src.codec,
      sampleRate: src.sampleRate,
      channels: src.channels,
      description: src.description,
      samples,
    };
  } catch (e) {
    diagLog('warn', '하이브리드 오디오를 만들지 못했어요 → 무음 30fps 영상으로 저장', e && e.message);
    return null;
  }
}

function addHybridAudio(muxer, hyb, onProgress) {
  const dec = {
    codec: hyb.codec === 'aac' ? 'mp4a.40.2' : 'opus',
    sampleRate: hyb.sampleRate,
    numberOfChannels: hyb.channels,
  };
  if (hyb.description) dec.description = hyb.description;
  const meta = { decoderConfig: dec };
  for (let i = 0; i < hyb.samples.length; i++) {
    const s = hyb.samples[i];
    muxer.addAudioChunkRaw(s.data, 'key', Math.round(s.ts * 1e6), Math.round(s.dur * 1e6), i === 0 ? meta : undefined);
    if (onProgress && i % 64 === 0) onProgress({ phase: 'audio-mux', done: i, total: hyb.samples.length });
  }
}

/**
 * 고정 30fps MP4 인코딩.
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {(t:number, videoEl:HTMLVideoElement|null)=>void} o.draw
 * @param {number} o.total  출력 길이(초)
 * @param {{w:number,h:number,vbps:number}} o.res
 * @param {string|null} o.videoUrl
 * @param {number} o.srcStart  원본에서 시작할 시점(초)
 * @param {number} o.speed     배속
 * @param {number} o.videoDur  원본 길이
 * @param {AudioBuffer|null} o.audioBuffer  원본 소리(음량·배속 반영해 미리 렌더한 것)
 * @param {AudioContext|null} [o.audioContext]
 * @param {(p:object)=>void} [o.onProgress]
 */
export async function encodeMp4(o) {
  const { canvas, draw, total, res, videoUrl, srcStart, speed, videoDur, audioBuffer, audioContext, onProgress } = o;
  if (!webCodecsVideoSupported()) return null;
  const vcfg = await pickVideoConfig(res);
  if (!vcfg) { diagLog('warn', 'H.264 VideoEncoder 설정을 지원하는 조합이 없어요'); return null; }

  const frames = Math.max(1, Math.round(total * FPS));
  const rate = speed > 0.05 ? speed : 1;
  const srcTimeAt = (t) => Math.min(Math.max(0, videoDur - 0.02), srcStart + t * rate);

  // 오디오 경로: A(AudioEncoder) → B(MediaRecorder 하이브리드) → 무음
  let acfg = null;
  let chunks = null;
  let hybrid = null;
  if (audioBuffer) {
    if (webCodecsAudioSupported()) {
      acfg = await pickAudioConfig(audioBuffer.sampleRate);
      // 사진첩·인스타는 MP4 안의 Opus를 읽지 못한다. WebKit(iOS 17/18)은 AAC 인코더가 없어도
      // MediaRecorder가 AAC로 녹음해 주므로 그쪽(경로 B)으로 내려가고, 그 밖의 환경은
      // Opus로 담되 화면에 '일부 앱은 소리를 못 읽을 수 있어요'라고 알린다.
      if (acfg && acfg.mux === 'opus' && isWebKit() && audioRecorderSupported()) acfg = null;
      if (acfg) {
        try {
          chunks = await encodeAudioChunks(audioBuffer, acfg, onProgress);
          diagLog('info', `오디오 A: ${acfg.codec} ${chunks.length}청크`);
        } catch (e) {
          diagLog('warn', '오디오 A 실패 → MediaRecorder로 다시 시도', e && e.message);
          chunks = null; acfg = null;
        }
      }
    }
    if (!chunks) {
      hybrid = await prepareHybridAudio(audioBuffer, audioContext, frames / FPS, onProgress);
      if (hybrid) diagLog('info', `오디오 B(하이브리드): ${hybrid.codec} ${hybrid.samples.length}샘플`);
    }
  }

  const audioTrack = chunks
    ? { codec: acfg.mux, numberOfChannels: 2, sampleRate: audioBuffer.sampleRate }
    : hybrid
      ? { codec: hybrid.codec, numberOfChannels: hybrid.channels, sampleRate: hybrid.sampleRate }
      : undefined;
  if (!audioTrack) diagLog('warn', '소리 없이(무음) 영상을 만듭니다');

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: res.w, height: res.h, frameRate: FPS },
    audio: audioTrack,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  // 오디오 먼저 넣는다(영상 seek 전에 끝내 두면 인코더 대기와 겹치지 않는다)
  if (chunks) {
    for (let i = 0; i < chunks.length; i++) {
      muxer.addAudioChunk(chunks[i].chunk, chunks[i].meta);
      if (onProgress && i % 128 === 0) onProgress({ phase: 'audio-mux', done: i, total: chunks.length });
    }
  } else if (hybrid) {
    addHybridAudio(muxer, hybrid, onProgress);
  }

  let vError = null;
  const venc = new VideoEncoder({
    output: (chunk, meta) => { try { muxer.addVideoChunk(chunk, meta); } catch (e) { if (!vError) vError = e; } },
    error: (e) => { vError = e; },
  });
  venc.configure(vcfg);

  const grabber = new FrameGrabber();
  try {
    if (videoUrl) await grabber.setSource(videoUrl);
    const keyEvery = FPS * 2;
    for (let i = 0; i < frames; i++) {
      if (vError) break;
      const t = Math.min(total, i / FPS);
      if (videoUrl) await grabber.seekTo(srcTimeAt(t) + 0.5 / FPS);
      draw(t, grabber.el);
      const ts = Math.round((i * 1e6) / FPS);
      const frame = new VideoFrame(canvas, { timestamp: ts, duration: Math.round(1e6 / FPS) });
      venc.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();
      while (venc.encodeQueueSize > 6 && !vError) await sleep(4);
      if (onProgress && (i % 3 === 0 || i === frames - 1)) onProgress({ phase: 'video', i: i + 1, frames, t });
    }
    if (vError) throw vError;
    await venc.flush();
    if (vError) throw vError;
    muxer.finalize();
  } finally {
    try { venc.close(); } catch (e) {}
    grabber.destroy();
  }

  const buf = target.buffer;
  if (!buf || buf.byteLength < 1024) return null;
  return {
    blob: new Blob([buf], { type: 'video/mp4' }),
    frames,
    fps: FPS,
    width: res.w,
    height: res.h,
    videoCodec: vcfg.codec,
    audioCodec: chunks ? acfg.codec : hybrid ? hybrid.codec : null,
    audioPath: chunks ? 'encoder' : hybrid ? 'recorder' : 'silent',
    audioSamples: hybrid ? hybrid.samples.length : chunks ? chunks.length : 0,
    duration: frames / FPS,
  };
}

// ── WebCodecs가 아예 없을 때: 실시간 MediaRecorder 녹화 ───────
// 캔버스(30fps captureStream) + 오디오(MediaStreamAudioDestination)를 한 스트림으로 녹화한다.
// 캡처 트랙은 반드시 stop()해서 정리한다(iOS는 살아있는 캡처 트랙이 다음 녹화를 비게 만든다).
export async function recordRealtime(o) {
  const { canvas, draw, total, videoEl, audioBuffer, sourceStart, speed, videoDur, audioContext, onProgress } = o;
  if (typeof MediaRecorder !== 'function' || !canvas.captureStream) return null;

  const mimes = [
    'video/mp4;codecs=avc1.42001f,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4',
    'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
  ];
  let mime = '';
  for (const m of mimes) {
    try { if (MediaRecorder.isTypeSupported(m)) { mime = m; break; } } catch (e) {}
  }
  if (!mime) return null;

  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = audioContext;
  let ownCtx = false;
  if (!ctx) { ctx = new AC({ sampleRate: 48000 }); ownCtx = true; }
  try { if (ctx.state !== 'running') await ctx.resume(); } catch (e) {}

  const stream = canvas.captureStream(FPS);
  const cleanup = [];
  let srcNode = null, dest = null, keep = null;
  if (audioBuffer) {
    dest = ctx.createMediaStreamDestination();
    keep = ctx.createGain(); keep.gain.value = 0;      // WebKit 그래프 유지
    srcNode = ctx.createBufferSource();
    srcNode.buffer = audioBuffer;
    srcNode.connect(dest);
    srcNode.connect(keep);
    keep.connect(ctx.destination);
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    cleanup.push(() => { try { srcNode.stop(); } catch (e) {} });
    cleanup.push(() => { try { srcNode.disconnect(); } catch (e) {} });
    cleanup.push(() => { try { keep.disconnect(); } catch (e) {} });
  }

  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: o.vbps || 4000000, audioBitsPerSecond: 192000 });
  const chunks = [];
  let recErr = null;
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onerror = (e) => { recErr = (e && e.error && e.error.message) || 'recorder error'; };
  const stopped = new Promise((r) => { rec.onstop = r; });

  try {
    if (videoEl) {
      videoEl.muted = true;
      try { videoEl.currentTime = sourceStart; } catch (e) {}
      videoEl.playbackRate = speed || 1;
      try { await videoEl.play(); } catch (e) {}
    }
    rec.start(1000);
    srcNode && srcNode.start();
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = () => {
        const el = (performance.now() - t0) / 1000;
        if (recErr) return resolve();
        const t = Math.min(total, el);
        // 원본은 실시간(배속)으로 흐르므로 영상 시점을 직접 맞춰 준다
        draw(t, videoEl);
        if (onProgress && Math.floor(el * 10) % 2 === 0) onProgress({ phase: 'video', i: Math.round(el * FPS), frames: Math.round(total * FPS), t });
        if (el >= total + 0.08) return resolve();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {}
    await Promise.race([stopped, new Promise((r) => setTimeout(r, 4000))]);
  } finally {
    try { if (videoEl) { videoEl.pause(); } } catch (e) {}
    cleanup.forEach((f) => f());
    // 캡처 트랙 정리 (iOS 필수)
    try { stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); } catch (e) {}
    try { dest && dest.stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); } catch (e) {}
    if (ownCtx) { try { await ctx.close(); } catch (e) {} }
  }

  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  if (!blob.size) return null;
  return { blob, mime: blob.type, audioPath: audioBuffer ? 'recorder' : 'silent', duration: total, videoCodec: 'mediarecorder' };
}

// 숏츠 포맷 — 원본 영상·원본 소리를 유지한 채 숏츠·릴스 틀에 담아 30fps MP4로 저장한다.
import {
  W, H, BUILTINS, RATIOS, COLOR_FX, FIT_MODES, DEFAULT_FIT, STATE_VERSION,
  loadUserFormats, saveUserFormat, deleteUserFormat,
  cloneFormat, normalizeFormat, STATE_KEY,
} from './formats.js?v=1.1.0';
import { loadAssets, drawScene } from './draw.js?v=1.1.0';
import { decodeMediaFile } from './analyze.js?v=1.1.0';
import { installDiag, diagLog } from './diag.js?v=1.1.0';
import { encodeMp4, recordRealtime, webCodecsVideoSupported } from './encode.js?v=1.1.0';

const VERSION = 'v1.1.0';
const BUILD = '2026-12-16';
const $ = (id) => document.getElementById(id);

// ── 상태 ────────────────────────────────────────────────────
const DEFAULTS = {
  fmtId: 'classic',
  fmt: null,
  title1: '',
  title2: '',
  title1Color: '',       // '' = 포맷 기본 색을 따른다
  title2Color: '',
  bottomColor: '',
  title1Scale: 1,
  title2Scale: 1,
  bottomText: '다인이네',
  bottomScale: 1,
  badgeOn: true,
  badgeLogo: 'cat',
  speed: 1,
  volume: 100,
  mute: false,
  colorFx: 'none',
  trimStart: 0,
  trimEnd: 0,
  res: '720',
};

const state = { ...DEFAULTS, fmt: cloneFormat(BUILTINS[0]) };

let videoEl = null;
let videoUrl = null;
let file = null;
let duration = 0;
let audioBuffer = null;
let actx = null;          // 미리보기/디코딩 공용 AudioContext
let mediaSrc = null;
let gainNode = null;
let playing = false;
let rafId = 0;
let seekToken = 0;
let jumpPending = false;
let lastClock = -1;
let lastClockAt = 0;
let rendering = false;

const preview = $('preview');
const pctx = preview.getContext('2d');
const PREVIEW_SCALE = preview.width / W;   // 540 / 1080 = 0.5

const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_TOUCH = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } })();

// ── 저장/복원 ───────────────────────────────────────────────
let saveTimer = 0;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const { fmt, ...rest } = state;
      localStorage.setItem(STATE_KEY, JSON.stringify({ ...rest, sv: STATE_VERSION, fmt }));
    } catch (e) { /* 저장 공간 부족은 무시 */ }
  }, 180);
}

function loadState() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null'); } catch (e) { saved = null; }
  if (!saved || typeof saved !== 'object') return;
  for (const k of Object.keys(DEFAULTS)) {
    if (k === 'fmt') continue;
    if (saved[k] !== undefined && saved[k] !== null) state[k] = saved[k];
  }
  if (saved.fmt && typeof saved.fmt === 'object') {
    // 저장된 포맷이 어떤 프리셋에서 출발했는지(saved.fmtId)에 맞춰 기본값을 깔고 덮어쓴다.
    const declared = BUILTINS.find((b) => b.id === saved.fmtId);
    const base = declared || BUILTINS[0];
    state.fmt = { ...cloneFormat(base), ...saved.fmt };
    state.fmt.badge = { ...(base.badge || {}), ...(saved.fmt.badge || {}) };
    state.fmt.border = { ...(base.border || {}), ...(saved.fmt.border || {}) };
    // 예전에 저장된 상태에는 없던 값은 그 포맷의 새 기본값을 따른다.
    if (saved.fmt.ratioAuto === undefined) state.fmt.ratioAuto = !!base.ratioAuto;
    if (saved.fmt.fit === undefined) state.fmt.fit = DEFAULT_FIT;
  }

  // ── v1 → v2 마이그레이션 ──────────────────────────────────
  // v1은 클래식 쇼츠가 ratioAuto:false(고정 0.94) + 무조건 크롭이어서 영상이 잘렸다.
  // 예전 상태가 남아 있어도 새 기본(원본 비율 · 안 잘림)이 바로 적용되게 맞춘다.
  const sv = Number(saved.sv || 1);
  if (sv < STATE_VERSION) {
    const b = BUILTINS.find((x) => x.id === state.fmtId);
    if (b && b.ratioAuto) { state.fmt.ratioAuto = true; state.fmt.ar = b.ar; }
    if (state.fmt.fit !== 'cover') state.fmt.fit = DEFAULT_FIT;
    state.fmt = normalizeFormat(state.fmt);
    diagLog('info', `저장 상태 v${sv} → v${STATE_VERSION}: 영상 안 잘림(원본 비율) 기본값 적용`);
    saveState();   // 새 기본값을 저장해 두어 다음 방문에도 그대로 적용된다
  }
  state.speed = clampNum(state.speed, 0.75, 2, 1);
  state.volume = clampNum(state.volume, 0, 150, 100);
  state.trimStart = Math.max(0, Number(state.trimStart) || 0);
  state.trimEnd = Math.max(0, Number(state.trimEnd) || 0);
  if (!['720', '1080'].includes(state.res)) state.res = '720';
  if (!COLOR_FX.some((c) => c.id === state.colorFx)) state.colorFx = 'none';
}

function clampNum(v, a, b, d) {
  const n = Number(v);
  if (!isFinite(n)) return d;
  return Math.max(a, Math.min(b, n));
}

// ── 포맷 ────────────────────────────────────────────────────
function effectiveFmt() {
  const f = cloneFormat(state.fmt);
  f.badge = {
    ...(BUILTINS[0].badge || {}),
    ...(state.fmt.badge || {}),
    show: !!state.badgeOn,
    logo: state.badgeLogo,
  };
  return f;
}

function applyPreset(fmt) {
  state.fmtId = fmt.id;
  state.fmt = cloneFormat(fmt);
  state.badgeOn = !!(fmt.badge && fmt.badge.show);
  state.badgeLogo = (fmt.badge && fmt.badge.logo) || 'cat';
  state.title1Color = '';
  state.title2Color = '';
  state.bottomColor = '';
  syncControls();
  saveState();
  renderPreview();
}

function selectPreset(id) {
  const f = BUILTINS.find((b) => b.id === id) || loadUserFormats().find((u) => u.id === id);
  if (!f) return;
  applyPreset(f);
  diagLog('info', `포맷 선택: ${f.name}`);
}

// ── UI 목록 만들기 ──────────────────────────────────────────
function buildPresets() {
  const wrap = $('presetList');
  wrap.innerHTML = '';
  for (const f of BUILTINS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.dataset.id = f.id;
    b.setAttribute('aria-pressed', String(state.fmtId === f.id));
    const inner = f.mode === 'full' ? 'inset:0' : `left:${Math.max(4, (100 - f.widthPct) / 2)}%;top:${Math.max(4, f.posPct)}%;width:${f.widthPct}%;height:${Math.min(70, 100 - f.posPct - 8)}%`;
    b.innerHTML = `<i class="mini" style="background:${f.bg}">
        <i style="position:absolute;${inner};background:linear-gradient(150deg,#5a5a6e,#26262f);border-radius:${Math.min(6, f.radius / 8)}px"></i>
      </i><b></b><span></span>`;
    b.querySelector('b').textContent = f.name;
    b.querySelector('span').textContent = f.hint || '';
    b.addEventListener('click', () => selectPreset(f.id));
    wrap.appendChild(b);
  }
}

function buildMyFormats() {
  const wrap = $('myFormats');
  const list = loadUserFormats();
  wrap.innerHTML = '';
  if (!list.length) {
    const p = document.createElement('span');
    p.className = 'dim small';
    p.textContent = '저장한 포맷이 없어요. 직접 설정을 고친 뒤 위에서 저장해 보세요.';
    wrap.appendChild(p);
    return;
  }
  for (const f of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('aria-pressed', String(state.fmtId === f.id));
    b.dataset.id = f.id;
    b.innerHTML = `<span></span><i class="x" role="button" aria-label="삭제">✕</i>`;
    b.querySelector('span').textContent = f.name;
    b.addEventListener('click', () => selectPreset(f.id));
    b.querySelector('.x').addEventListener('click', (e) => {
      e.stopPropagation();
      if (!confirm(`'${f.name}' 포맷을 지울까요?`)) return;
      deleteUserFormat(f.id);
      if (state.fmtId === f.id) applyPreset(BUILTINS[0]);
      buildMyFormats();
      buildPresets();
      diagLog('info', `내 포맷 삭제: ${f.name}`);
    });
    wrap.appendChild(b);
  }
}

function buildChips(el, items, isOn, onPick) {
  el.innerHTML = '';
  for (const it of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.id = it.id;
    b.textContent = it.name;
    b.setAttribute('aria-pressed', String(!!isOn(it)));
    b.addEventListener('click', () => onPick(it));
    el.appendChild(b);
  }
}

function buildSwatches(el, onPick, effective) {
  el.innerHTML = '';
  const swatches = ['#FFFFFF', '#FF2A85', '#00F5D4', '#FFE600', '#111111'];
  for (const c of swatches) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = c;
    b.dataset.color = c;
    b.setAttribute('aria-pressed', String(String(effective).toUpperCase() === c.toUpperCase()));
    b.title = c;
    b.addEventListener('click', () => onPick(c));
    el.appendChild(b);
  }
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'chip';
  reset.textContent = '기본';
  reset.addEventListener('click', () => onPick(''));
  el.appendChild(reset);
}

function buildStaticLists() {
  buildPresets();
  buildMyFormats();

  buildChips($('ratioList'), RATIOS.map((r) => ({ id: r.id, name: r.name })), (it) => {
    if (it.id === 'original') return !!state.fmt.ratioAuto;
    const r = RATIOS.find((x) => x.id === it.id);
    return !state.fmt.ratioAuto && Math.abs((state.fmt.ar || 0) - r.ar) < 0.001;
  }, (it) => {
    if (it.id === 'original') { state.fmt.ratioAuto = true; }
    else {
      const r = RATIOS.find((x) => x.id === it.id);
      state.fmt.ratioAuto = false;
      state.fmt.ar = r.ar;
    }
    syncControls(); saveState(); renderPreview();
  });

  buildChips($('fitList'), FIT_MODES, (it) => (state.fmt.fit || DEFAULT_FIT) === it.id, (it) => {
    state.fmt.fit = it.id;
    syncControls(); saveState(); renderPreview();
  });

  buildChips($('speedList'), [0.75, 1, 1.25, 1.5, 2].map((v) => ({ id: String(v), name: `${v}x` })),
    (it) => Math.abs(state.speed - Number(it.id)) < 0.001,
    (it) => { setSpeed(Number(it.id)); });

  buildChips($('colorList'), COLOR_FX, (it) => state.colorFx === it.id, (it) => {
    state.colorFx = it.id;
    syncControls(); saveState(); renderPreview();
  });

  buildChips($('resList'), [
    { id: '720', name: '720×1280' },
    { id: '1080', name: '1080×1920' },
  ], (it) => state.res === it.id, (it) => {
    state.res = it.id;
    syncControls(); saveState();
  });

  buildChips($('bgSwatches'), ['#000000', '#0E0E12', '#FAF7F2', '#F4EFE6', '#FFEDF3', '#E8F6F3'].map((c) => ({ id: c, name: '' })),
    (it) => String(state.fmt.bg).toUpperCase() === it.id.toUpperCase(),
    (it) => {
      state.fmt.bg = it.id;
      syncControls(); saveState(); renderPreview();
    });
  // 배경색 스와치는 빈 이름 대신 색만 보이게
  for (const b of $('bgSwatches').children) {
    b.classList.add('swatch');
    b.style.background = b.dataset.id;
    b.textContent = '';
  }
}

// ── 컨트롤 ↔ 상태 ───────────────────────────────────────────
function effectiveColor(which) {
  const fmt = state.fmt;
  if (which === 'title1') return state.title1Color || fmt.titleColor || '#FFFFFF';
  if (which === 'title2') return state.title2Color || fmt.titleColor || '#FFFFFF';
  return state.bottomColor || fmt.bottomColor || '#FFFFFF';
}

function syncControls() {
  const fmt = state.fmt;
  $('fmtLabel').textContent = fmt.name;
  $('fmtHint').textContent = fmt.hint || '';
  $('bottomKind').textContent = fmt.mode === 'classic' ? '(배지)' : '(캡션)';
  $('badgeField').hidden = fmt.mode !== 'classic';   // 배지(아이콘+문구)는 클래식 쇼츠에서만 쓴다

  $('title1').value = state.title1;
  $('title2').value = state.title2;
  $('bottomText').value = state.bottomText;
  $('title1Color').value = toHex(effectiveColor('title1'));
  $('title2Color').value = toHex(effectiveColor('title2'));
  $('bottomColor').value = toHex(effectiveColor('bottom'));
  $('title1Size').value = String(Math.round(state.title1Scale * 100));
  $('title2Size').value = String(Math.round(state.title2Scale * 100));
  $('bottomSize').value = String(Math.round(state.bottomScale * 100));
  $('title1SizeVal').textContent = `${Math.round(state.title1Scale * 100)}%`;
  $('title2SizeVal').textContent = `${Math.round(state.title2Scale * 100)}%`;
  $('bottomSizeVal').textContent = `${Math.round(state.bottomScale * 100)}%`;

  $('badgeOn').checked = !!state.badgeOn;
  $('badgeLogo').value = state.badgeLogo || 'cat';

  $('vidWidth').value = String(Math.round(fmt.widthPct));
  $('vidPos').value = String(Math.round(fmt.posPct));
  $('vidWidthVal').textContent = `${Math.round(fmt.widthPct)}%`;
  $('vidPosVal').textContent = `${Math.round(fmt.posPct)}%`;
  $('bgColor').value = toHex(fmt.bg);
  $('radius').value = String(Math.round(fmt.radius || 0));
  $('radiusVal').textContent = String(Math.round(fmt.radius || 0));
  $('borderOn').checked = !!(fmt.border && fmt.border.show);
  $('borderColor').value = toHex((fmt.border && fmt.border.color) || '#ffffff');

  $('speed').value = String(state.speed);
  $('speedVal').textContent = `${state.speed.toFixed(2)}x`;
  $('speedNote').textContent = `${state.speed.toFixed(2)}x`;
  $('volume').value = String(state.volume);
  $('volVal').textContent = `${state.volume}%`;
  $('volNote').textContent = state.mute ? '음소거' : `${state.volume}%`;
  $('mute').checked = !!state.mute;

  $('exportMeta').textContent = `${state.res === '1080' ? '1080×1920' : '720×1280'} · 30fps · ${fmt.name}`;
  updateAudioGain();
  updatePlayBar();

  // 칩 눌림 상태 갱신
  for (const b of $('presetList').children) b.setAttribute('aria-pressed', String(b.dataset.id === state.fmtId));
  for (const b of $('myFormats').children) if (b.dataset) b.setAttribute('aria-pressed', String(b.dataset.id === state.fmtId));
  for (const b of $('speedList').children) b.setAttribute('aria-pressed', String(Math.abs(state.speed - Number(b.dataset.id)) < 0.001));
  for (const b of $('colorList').children) b.setAttribute('aria-pressed', String(state.colorFx === b.dataset.id));
  for (const b of $('resList').children) b.setAttribute('aria-pressed', String(state.res === b.dataset.id));
  for (const b of $('ratioList').children) {
    const id = b.dataset.id;
    const r = RATIOS.find((x) => x.id === id);
    const on = id === 'original' ? !!fmt.ratioAuto : (!fmt.ratioAuto && Math.abs((fmt.ar || 0) - (r ? r.ar : -1)) < 0.001);
    b.setAttribute('aria-pressed', String(on));
  }
  for (const b of $('bgSwatches').children) b.setAttribute('aria-pressed', String(String(fmt.bg).toUpperCase() === String(b.dataset.id).toUpperCase()));
  for (const b of $('fitList').children) b.setAttribute('aria-pressed', String(b.dataset.id === (fmt.fit === 'cover' ? 'cover' : DEFAULT_FIT)));
  updateFitNote();
  refreshSwatchPressed();
}

// 영상 맞춤 안내 — 지금 설정에서 영상이 잘리는지/안 잘리는지 한 줄로 알려 준다.
function updateFitNote() {
  const el = $('fitNote');
  if (!el) return;
  const fmt = state.fmt;
  const fit = fmt.fit === 'cover' ? 'cover' : DEFAULT_FIT;
  const asp = videoEl && videoEl.videoWidth ? videoEl.videoWidth / videoEl.videoHeight : 0;
  const boxAr = fmt.mode === 'full' ? 9 / 16 : (fmt.ratioAuto && asp ? asp : (fmt.ar > 0.05 ? fmt.ar : 0.75));
  const cropped = !!asp && Math.abs(boxAr - asp) > 0.01;
  if (fit === 'contain') {
    el.textContent = !asp
      ? '안 잘림 — 영상 전체가 틀 안에 들어가요.'
      : cropped
        ? '안 잘림 — 영상 전체가 틀 안에 들어가고 남는 자리는 배경색으로 채워져요.'
        : '안 잘림 — 영상 전체가 틀 안에 들어가요.';
  } else {
    el.textContent = !asp
      ? '꽉 채우기 — 틀을 채우고 넘치는 부분은 잘라요.'
      : cropped
        ? '꽉 채우기 — 비율이 달라 영상 가장자리가 잘려요.'
        : '꽉 채우기 — 틀과 영상 비율이 같아 잘리는 곳은 없어요.';
  }
}

function refreshSwatchPressed() {
  const pairs = [['swTitle1', 'title1'], ['swTitle2', 'title2'], ['swBottom', 'bottom']];
  for (const [elId, which] of pairs) {
    const eff = String(effectiveColor(which)).toUpperCase();
    for (const b of $(elId).children) {
      if (!b.dataset.color) continue;
      b.setAttribute('aria-pressed', String(String(b.dataset.color).toUpperCase() === eff));
    }
  }
}

function toHex(c) {
  const s = String(c || '#000000');
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + s.slice(1).split('').map((x) => x + x).join('');
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s);
  if (m) return '#' + [1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, '0')).join('');
  return '#000000';
}

// ── 미리보기 ────────────────────────────────────────────────
function sceneState(t) {
  const fmt = effectiveFmt();
  const aspect = videoEl && videoEl.videoWidth ? videoEl.videoWidth / videoEl.videoHeight : 0;
  return {
    fmt,
    video: videoEl,
    t: t || 0,
    aspect: fmt.ratioAuto ? aspect : 0,
    colorFx: state.colorFx,
    fitY: 0.42,
    title1: state.title1,
    title2: state.title2,
    title1Color: state.title1Color,
    title2Color: state.title2Color,
    title1Scale: state.title1Scale,
    title2Scale: state.title2Scale,
    bottomText: fmt.mode === 'classic' && !state.badgeOn ? '' : state.bottomText,
    bottomScale: state.bottomScale,
  };
}

function renderPreview() {
  if (!pctx) return;
  const S = sceneState(videoEl ? videoEl.currentTime : 0);
  S.scale = PREVIEW_SCALE;
  drawScene(pctx, S);
}

function updatePlayBar() {
  const t = videoEl ? videoEl.currentTime : 0;
  const span = Math.max(0.01, (state.trimEnd || duration || 0) - (state.trimStart || 0));
  const p = Math.max(0, Math.min(1, ((t - state.trimStart) / span) || 0));
  $('playBar').style.width = `${(p * 100).toFixed(2)}%`;
  $('previewTime').textContent = `${fmtTime(Math.max(0, t - state.trimStart))} / ${fmtTime(duration ? span / state.speed : 0)}`;
}

function fmtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}

function ensureAudioGraph() {
  if (mediaSrc || !videoEl) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    actx = actx || new AC({ sampleRate: 48000 });
    mediaSrc = actx.createMediaElementSource(videoEl);
    gainNode = actx.createGain();
    mediaSrc.connect(gainNode);
    gainNode.connect(actx.destination);
    updateAudioGain();
  } catch (e) {
    diagLog('warn', '미리보기 오디오 그래프를 만들지 못했어요(요소 음량으로 대신)', e && e.message);
    mediaSrc = null;
  }
}

function updateAudioGain() {
  const v = state.mute ? 0 : state.volume / 100;
  if (gainNode) {
    try { gainNode.gain.value = v; } catch (e) {}
    if (videoEl) videoEl.muted = false;
  } else if (videoEl) {
    try {
      videoEl.muted = !!state.mute;
      videoEl.volume = Math.min(1, Math.max(0, state.volume / 100));
    } catch (e) {}
  }
}

async function playPreview() {
  if (!videoEl || !videoEl.src) return;
  ensureAudioGraph();
  if (actx && actx.state !== 'running') { try { await actx.resume(); } catch (e) {} }
  const token = ++seekToken;
  if (videoEl.currentTime < state.trimStart - 0.02 || videoEl.currentTime >= state.trimEnd - 0.03) {
    videoEl.currentTime = state.trimStart;
    await waitSeek(videoEl, 600);
  }
  if (token !== seekToken) return;                 // 그 사이에 멈추거나 다른 요청이 왔으면 양보
  try { videoEl.playbackRate = state.speed; } catch (e) {}
  updateAudioGain();
  try { await videoEl.play(); } catch (e) {
    diagLog('warn', '재생을 시작하지 못했어요', e && e.message);
    return;
  }
  playing = true;
  $('btnPlay').textContent = '⏸';
  lastClock = -1;
  lastClockAt = performance.now();
  if (!rafId) rafId = requestAnimationFrame(previewLoop);
}

function pausePreview() {
  playing = false;
  seekToken++;
  $('btnPlay').textContent = '▶';
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  try { if (videoEl && !videoEl.paused) videoEl.pause(); } catch (e) {}
  renderPreview();
}

function previewLoop() {
  rafId = 0;
  if (!playing || !videoEl) return;
  const t = videoEl.currentTime;

  // 구간 끝 → 시작으로 되감기(한 번만)
  if (t >= state.trimEnd - 0.02 && !jumpPending) {
    jumpPending = true;
    videoEl.currentTime = state.trimStart;
    setTimeout(() => { jumpPending = false; }, 260);
  }

  // 오디오 시계 감시 — 재생 중인데 시간이 멈춰 있으면(사파리 디코딩 스톨) 다시 밀어 준다
  if (Math.abs(t - lastClock) > 0.0015) {
    lastClock = t;
    lastClockAt = performance.now();
  } else if (performance.now() - lastClockAt > 1500 && !videoEl.seeking) {
    lastClockAt = performance.now();
    diagLog('warn', '미리보기 재생이 멈춰 있어 다시 시작했어요');
    try { videoEl.playbackRate = state.speed; } catch (e) {}
    videoEl.play().catch(() => {});
  }

  renderPreview();
  updatePlayBar();
  rafId = requestAnimationFrame(previewLoop);
}

function waitSeek(el, timeout = 700) {
  return new Promise((resolve) => {
    let done = false;
    const fin = () => { if (done) return; done = true; el.removeEventListener('seeked', fin); resolve(); };
    el.addEventListener('seeked', fin);
    setTimeout(fin, timeout);
  });
}

// ── 파일 ────────────────────────────────────────────────────
async function loadFile(f) {
  if (!f) return;
  pausePreview();
  file = f;
  if (videoUrl) { try { URL.revokeObjectURL(videoUrl); } catch (e) {} }
  videoUrl = URL.createObjectURL(f);

  if (!videoEl) {
    videoEl = document.createElement('video');
    videoEl.id = 'srcVideo';
    videoEl.playsInline = true;
    videoEl.setAttribute('playsinline', '');
    videoEl.preload = 'auto';
    videoEl.crossOrigin = 'anonymous';
    $('stage').appendChild(videoEl);
  }
  // MediaElementAudioSourceNode는 요소당 하나만 만들 수 있으므로, 이미 있으면 그대로 두고 src만 바꾼다.
  if (videoEl.muted) videoEl.muted = false;
  videoEl.src = videoUrl;

  await new Promise((resolve) => {
    let done = false;
    const fin = () => { if (done) return; done = true; videoEl.removeEventListener('loadedmetadata', fin); videoEl.removeEventListener('error', fin); resolve(); };
    videoEl.addEventListener('loadedmetadata', fin);
    videoEl.addEventListener('error', fin);
    setTimeout(fin, 12000);
  });

  duration = isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 0;
  if (!duration) {
    $('fileMeta').textContent = '영상을 읽지 못했어요';
    $('renderMsg').textContent = '이 영상을 브라우저가 열지 못했어요. 다른 형식(MP4)으로 다시 올려 주세요.';
    diagLog('error', '영상 메타데이터를 읽지 못했어요');
    return;
  }

  const keepStart = Math.min(state.trimStart, Math.max(0, duration - 0.2));
  const keepEnd = state.trimEnd > 0 ? Math.min(state.trimEnd, duration) : duration;
  state.trimStart = keepStart;
  state.trimEnd = Math.max(keepStart + 0.2, keepEnd);

  $('fileMeta').textContent = `${f.name} · ${fmtTime(duration)} · ${(f.size / 1048576).toFixed(1)}MB`;
  $('stage').classList.add('has-video');
  setupTrimSliders();
  updateFitNote();
  $('btnRender').disabled = false;
  $('renderMsg').textContent = '구간과 포맷을 고른 뒤 영상 만들기를 눌러 주세요.';
  videoEl.currentTime = state.trimStart;
  renderPreview();
  updatePlayBar();
  diagLog('info', `영상 불러옴: ${f.name} · ${duration.toFixed(2)}초 · ${videoEl.videoWidth}×${videoEl.videoHeight}`);

  // 원본 소리 디코딩(여기서 실패하면 영상만 저장할 수 있다고 알린다)
  decodeAudio(f);
}

async function decodeAudio(f) {
  audioBuffer = null;
  document.documentElement.dataset.audio = 'pending';
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    actx = actx || new AC({ sampleRate: 48000 });
    const t0 = performance.now();
    audioBuffer = await decodeMediaFile(actx, f, () => {});
    diagLog('info', `원본 소리 준비: ${audioBuffer.duration.toFixed(2)}초 · ${audioBuffer.sampleRate}Hz · ${audioBuffer.numberOfChannels}ch (${Math.round(performance.now() - t0)}ms)`);
    document.documentElement.dataset.audio = 'ready';
  } catch (e) {
    document.documentElement.dataset.audio = 'error';
    diagLog('error', '원본 소리를 읽지 못했어요 → 영상만 저장됩니다', e && (e.userMessage || e.message));
    $('renderMsg').textContent = `소리를 읽지 못했어요(${e && (e.userMessage || e.message)}). 영상만 저장할 수 있어요.`;
  }
}

function setupTrimSliders() {
  const s = $('trimStart');
  const e = $('trimEnd');
  for (const el of [s, e]) {
    el.min = '0';
    el.max = String(Math.max(0.2, duration));
    el.step = '0.05';
    el.disabled = false;
  }
  s.value = String(state.trimStart);
  e.value = String(state.trimEnd);
  $('trimPickStart').disabled = false;
  $('trimPickEnd').disabled = false;
  $('trimFull').disabled = false;
  updateTrimLabels();
}

function updateTrimLabels() {
  $('trimStartLbl').textContent = fmtTime(state.trimStart);
  $('trimEndLbl').textContent = fmtTime(state.trimEnd);
  const span = Math.max(0, state.trimEnd - state.trimStart);
  $('trimLen').textContent = `길이 ${(span / state.speed).toFixed(1)}초${state.speed !== 1 ? ` (원본 ${span.toFixed(1)}초)` : ''}`;
  updatePlayBar();
}

function setTrim(which, v) {
  if (!duration) return;
  const minGap = 0.2;
  if (which === 'start') {
    state.trimStart = clampNum(v, 0, state.trimEnd - minGap, 0);
  } else {
    state.trimEnd = clampNum(v, state.trimStart + minGap, duration, duration);
  }
  $('trimStart').value = String(state.trimStart);
  $('trimEnd').value = String(state.trimEnd);
  if (videoEl) {
    const t = videoEl.currentTime;
    if (t < state.trimStart || t > state.trimEnd) {
      videoEl.currentTime = state.trimStart;
      renderPreview();
    }
  }
  updateTrimLabels();
  saveState();
}

function setSpeed(v) {
  state.speed = clampNum(v, 0.75, 2, 1);
  if (videoEl) { try { videoEl.playbackRate = state.speed; } catch (e) {} }
  syncControls();
  updateTrimLabels();
  saveState();
}

// ── 원본 소리 → 오프라인 렌더(음량·배속 반영) ────────────────
async function renderSourceAudio(start, end, speed, volumePct) {
  if (!audioBuffer) return null;
  const sr = 48000;
  const dur = Math.max(0.05, Math.min(end, audioBuffer.duration) - start);
  const outDur = Math.max(0.05, dur / speed);
  const len = Math.max(1, Math.round(outDur * sr));
  const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const oc = new OC(2, len, sr);
  const src = oc.createBufferSource();
  src.buffer = audioBuffer;
  src.playbackRate.value = speed;
  const g = oc.createGain();
  g.gain.value = Math.max(0, volumePct / 100);
  src.connect(g);
  g.connect(oc.destination);
  try { src.start(0, start, dur); } catch (e) { return null; }
  return await oc.startRendering();
}

// ── 결과 카드 ───────────────────────────────────────────────
function canShareFile(f) {
  if (!navigator.share || !navigator.canShare) return false;
  try { return !!navigator.canShare({ files: [f] }); } catch (e) { return false; }
}
function fileShareSupported(type) {
  if (!navigator.share || !navigator.canShare || typeof File !== 'function') return false;
  try { return canShareFile(new File([new Blob(['0'], { type })], 'probe', { type })); } catch (e) { return false; }
}
function downloadUrl(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function addOut(title, meta, blob, filename) {
  const url = URL.createObjectURL(blob);
  const card = document.createElement('div');
  card.className = 'outcard';
  card.innerHTML = '<div class="oc-l"><b></b><span></span></div><div class="oc-r"></div>';
  card.querySelector('.oc-l b').textContent = title;
  card.querySelector('.oc-l span').textContent = meta;
  const right = card.querySelector('.oc-r');

  const type = blob.type || '';
  const supported = fileShareSupported(type);
  const shareable = /^(video|image)\//.test(type) && (supported || IS_IOS || IS_TOUCH);
  if (shareable) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = (IS_IOS || IS_TOUCH) ? 'primary sm' : 'ghost sm';
    btn.textContent = '사진첩에 저장';
    btn.addEventListener('click', () => {
      const f = new File([blob], filename, { type });
      if (!canShareFile(f)) {
        downloadUrl(url, filename);
        toastMsg('공유 시트를 열 수 없어 파일로 저장했어요. 사진첩에 넣으려면 공유 시트의 비디오 저장을 눌러 주세요.');
        return;
      }
      navigator.share({ files: [f] }).catch((e) => {
        if (e && e.name === 'AbortError') return;
        downloadUrl(url, filename);
        toastMsg('공유 시트를 열 수 없어 파일로 저장했어요.');
      });
    });
    right.appendChild(btn);
  }

  const link = document.createElement('a');
  link.className = shareable && !(IS_IOS || IS_TOUCH) ? 'primary sm' : 'ghost sm';
  link.download = filename;
  link.href = url;
  link.textContent = '파일로 저장';
  right.appendChild(link);

  $('outList').prepend(card);
  $('saveHint').hidden = false;
}

let toastTimer = 0;
function toastMsg(text) {
  $('renderMsg').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { if (!rendering) $('renderMsg').textContent = '저장 완료.'; }, 4200);
}

// ── 저장(내보내기) ──────────────────────────────────────────
async function renderVideo() {
  if (rendering) return;
  if (!file || !duration) { $('renderMsg').textContent = '먼저 영상을 올려 주세요.'; return; }
  pausePreview();
  rendering = true;
  $('btnRender').disabled = true;
  $('progWrap').hidden = false;
  $('prog').style.width = '0%';

  const speed = state.speed;
  const start = state.trimStart;
  const end = Math.max(start + 0.2, state.trimEnd);
  const outDur = Math.max(0.1, (end - start) / speed);
  const res = state.res === '1080'
    ? { w: 1080, h: 1920, vbps: 6000000 }
    : { w: 720, h: 1280, vbps: 4000000 };

  const msg = (s) => { $('renderMsg').textContent = s; };
  msg('소리를 준비하는 중…');

  try {
    let abuf = null;
    if (!state.mute && state.volume > 0) {
      try {
        abuf = await renderSourceAudio(start, end, speed, state.volume);
      } catch (e) {
        diagLog('warn', '저장용 소리를 만들지 못했어요 → 무음으로 계속', e && e.message);
        abuf = null;
      }
      if (abuf) diagLog('info', `저장용 소리: ${abuf.duration.toFixed(2)}초 · ${abuf.sampleRate}Hz · 게인 ${state.volume}%`);
      else diagLog('warn', '저장용 소리를 만들지 못해 무음으로 저장합니다');
    } else {
      diagLog('info', '음소거 상태 → 소리 없이 저장');
    }

    // 렌더 캔버스(저장 해상도) — 미리보기와 같은 drawScene을 쓴다
    const canvas = document.createElement('canvas');
    canvas.width = res.w;
    canvas.height = res.h;
    const c2 = canvas.getContext('2d');
    const aspect = videoEl.videoWidth ? videoEl.videoWidth / videoEl.videoHeight : 0;
    const base = sceneState(0);
    const draw = (t, el) => {
      drawScene(c2, {
        ...base,
        video: el || videoEl,
        t,
        aspect,
        scale: res.w / W,
      });
    };

    const onProgress = (p) => {
      let pct = 0;
      if (p.phase === 'video') pct = 8 + (p.i / p.frames) * 90;
      else if (p.phase === 'audio') pct = 2 + (p.done / Math.max(1, p.total)) * 5;
      else if (p.phase === 'audio-record') pct = 2 + (p.t / Math.max(0.1, p.total)) * 80;
      else if (p.phase === 'audio-demux' || p.phase === 'audio-mux') pct = 6;
      $('prog').style.width = `${Math.min(99, pct).toFixed(1)}%`;
      if (p.phase === 'video') msg(`영상 만드는 중… ${p.i}/${p.frames}프레임 (${Math.min(99, Math.round(pct))}%)`);
      else if (p.phase === 'audio-record') msg('아이폰용 소리를 녹음하는 중… (영상 길이만큼 걸려요)');
      else if (p.phase === 'audio') msg('소리를 넣는 중…');
    };

    msg('영상 만드는 중…');
    let out = null;
    if (webCodecsVideoSupported()) {
      out = await encodeMp4({
        canvas, draw, total: outDur, res,
        videoUrl, srcStart: start, speed, videoDur: duration,
        audioBuffer: abuf, audioContext: actx, onProgress,
      });
    }
    if (!out) {
      msg('이 브라우저는 WebCodecs가 없어 실시간으로 녹화합니다(길이만큼 걸려요)…');
      diagLog('warn', 'WebCodecs 미지원 → MediaRecorder 실시간 녹화');
      const expEl = document.createElement('video');
      expEl.muted = true;
      expEl.playsInline = true;
      expEl.setAttribute('playsinline', '');
      expEl.src = videoUrl;
      document.body.appendChild(expEl);
      try {
        out = await recordRealtime({
          canvas, draw, total: outDur, videoEl: expEl, audioBuffer: abuf,
          sourceStart: start, speed, videoDur: duration, audioContext: actx,
          vbps: res.vbps, onProgress,
        });
      } finally {
        try { expEl.pause(); expEl.removeAttribute('src'); expEl.load(); expEl.remove(); } catch (e) {}
      }
    }
    if (!out || !out.blob) throw new Error('영상을 만들지 못했어요');

    $('prog').style.width = '100%';
    const ext = /mp4/.test(out.blob.type || '') ? 'mp4' : 'webm';
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
    const safeName = (state.fmt.name || 'shorts').replace(/[^\w가-힣]+/g, '');
    const filename = `shorts-${safeName}_${stamp}_${out.duration.toFixed(1)}s.${ext}`;
    const mb = (out.blob.size / 1048576).toFixed(1);
    const codecName = out.audioCodec === 'aac' ? 'AAC' : out.audioCodec === 'opus' ? 'Opus' : (out.audioCodec || '');
    const audioTxt = out.audioPath === 'silent' ? '무음' : `소리 ${codecName || 'AAC'}`;
    addOut(
      `🎬 ${filename}`,
      `${res.w}×${res.h} · 30fps · ${out.duration.toFixed(1)}초 · ${mb}MB · ${audioTxt}${out.audioPath === 'recorder' ? ' (녹음 경로)' : ''}`,
      out.blob,
      filename,
    );
    msg(`저장 완료 · ${res.w}×${res.h} 30fps · ${out.duration.toFixed(1)}초 · ${audioTxt}${codecName === 'Opus' ? ' · 이 브라우저는 AAC 인코더가 없어 Opus로 담았어요(아이폰 사진첩·일부 앱은 소리를 못 읽을 수 있어요)' : ''}`);
    diagLog('info', `저장 완료: ${filename} · ${mb}MB · 경로=${out.audioPath} · 비디오=${out.videoCodec} · 오디오=${out.audioCodec || '-'}`);
  } catch (e) {
    diagLog('error', '영상 저장 실패', e && (e.message || e));
    msg(`영상을 만들지 못했어요: ${e && (e.message || e)}`);
    $('prog').style.width = '0%';
  } finally {
    rendering = false;
    $('btnRender').disabled = !file;
  }
}

// ── 이벤트 연결 ─────────────────────────────────────────────
function bind() {
  $('fileVideo').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) loadFile(f);
  });

  const dz = $('dropZone');
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => {
    e.preventDefault(); dz.classList.add('over');
  }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => {
    e.preventDefault(); dz.classList.remove('over');
  }));
  dz.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  $('btnPlay').addEventListener('click', () => { playing ? pausePreview() : playPreview(); });

  $('trimStart').addEventListener('input', (e) => setTrim('start', Number(e.target.value)));
  $('trimEnd').addEventListener('input', (e) => setTrim('end', Number(e.target.value)));
  $('trimPickStart').addEventListener('click', () => { if (videoEl) setTrim('start', videoEl.currentTime); });
  $('trimPickEnd').addEventListener('click', () => { if (videoEl) setTrim('end', videoEl.currentTime); });
  $('trimFull').addEventListener('click', () => {
    if (!duration) return;
    state.trimStart = 0; state.trimEnd = duration;
    setupTrimSliders(); saveState(); renderPreview();
  });

  $('speed').addEventListener('input', (e) => setSpeed(Number(e.target.value)));
  $('volume').addEventListener('input', (e) => {
    state.volume = clampNum(e.target.value, 0, 150, 100);
    if (state.volume > 0) state.mute = false;
    syncControls(); saveState();
  });
  $('mute').addEventListener('change', (e) => {
    state.mute = e.target.checked;
    syncControls(); saveState();
  });

  $('title1').addEventListener('input', (e) => { state.title1 = e.target.value; saveState(); renderPreview(); });
  $('title2').addEventListener('input', (e) => { state.title2 = e.target.value; saveState(); renderPreview(); });
  $('bottomText').addEventListener('input', (e) => { state.bottomText = e.target.value; saveState(); renderPreview(); });

  $('title1Color').addEventListener('input', (e) => { state.title1Color = e.target.value; refreshSwatchPressed(); saveState(); renderPreview(); });
  $('title2Color').addEventListener('input', (e) => { state.title2Color = e.target.value; refreshSwatchPressed(); saveState(); renderPreview(); });
  $('bottomColor').addEventListener('input', (e) => { state.bottomColor = e.target.value; refreshSwatchPressed(); saveState(); renderPreview(); });

  $('title1Size').addEventListener('input', (e) => { state.title1Scale = clampNum(e.target.value, 60, 180, 100) / 100; syncControls(); saveState(); renderPreview(); });
  $('title2Size').addEventListener('input', (e) => { state.title2Scale = clampNum(e.target.value, 60, 180, 100) / 100; syncControls(); saveState(); renderPreview(); });
  $('bottomSize').addEventListener('input', (e) => { state.bottomScale = clampNum(e.target.value, 60, 180, 100) / 100; syncControls(); saveState(); renderPreview(); });

  $('badgeOn').addEventListener('change', (e) => { state.badgeOn = e.target.checked; saveState(); renderPreview(); });
  $('badgeLogo').addEventListener('change', (e) => { state.badgeLogo = e.target.value; saveState(); renderPreview(); });

  $('vidWidth').addEventListener('input', (e) => {
    state.fmt.widthPct = clampNum(e.target.value, 30, 100, 87);
    $('vidWidthVal').textContent = `${Math.round(state.fmt.widthPct)}%`;
    saveState(); renderPreview();
  });
  $('vidPos').addEventListener('input', (e) => {
    state.fmt.posPct = clampNum(e.target.value, 0, 100, 25);
    $('vidPosVal').textContent = `${Math.round(state.fmt.posPct)}%`;
    saveState(); renderPreview();
  });
  $('bgColor').addEventListener('input', (e) => {
    state.fmt.bg = e.target.value;
    for (const b of $('bgSwatches').children) b.setAttribute('aria-pressed', String(String(b.dataset.id).toUpperCase() === e.target.value.toUpperCase()));
    saveState(); renderPreview();
  });
  $('radius').addEventListener('input', (e) => {
    state.fmt.radius = clampNum(e.target.value, 0, 80, 0);
    $('radiusVal').textContent = String(Math.round(state.fmt.radius));
    saveState(); renderPreview();
  });
  $('borderOn').addEventListener('change', (e) => {
    state.fmt.border = { ...(state.fmt.border || {}), show: e.target.checked, width: e.target.checked ? ((state.fmt.border && state.fmt.border.width) || 2) : 0 };
    saveState(); renderPreview();
  });
  $('borderColor').addEventListener('input', (e) => {
    state.fmt.border = { ...(state.fmt.border || {}), show: true, color: e.target.value, width: (state.fmt.border && state.fmt.border.width) || 2 };
    $('borderOn').checked = true;
    saveState(); renderPreview();
  });

  $('btnSaveFmt').addEventListener('click', () => {
    const name = ($('fmtName').value || '').trim() || `${state.fmt.name} 사본`;
    // 배지 켜기/끄기·아이콘 선택도 포맷에 함께 저장한다
    const toSave = cloneFormat(state.fmt);
    toSave.badge = { ...(toSave.badge || {}), show: !!state.badgeOn, logo: state.badgeLogo };
    const saved = saveUserFormat(toSave, name);
    state.fmtId = saved.id;
    state.fmt = cloneFormat(saved);
    $('fmtName').value = '';
    buildMyFormats();
    syncControls();
    saveState();
    $('renderMsg').textContent = `'${saved.name}' 포맷을 저장했어요. 새로고침해도 남아 있어요.`;
    diagLog('info', `내 포맷 저장: ${saved.name}`);
  });

  $('btnRender').addEventListener('click', renderVideo);

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !/input|textarea|select/i.test(document.activeElement.tagName)) {
      e.preventDefault();
      playing ? pausePreview() : playPreview();
    }
  });

  window.addEventListener('beforeunload', () => { if (videoUrl) URL.revokeObjectURL(videoUrl); });
}

// ── 시작 ────────────────────────────────────────────────────
async function init() {
  installDiag({
    version: VERSION,
    build: BUILD,
    info: () => ({
      fmt: state.fmt.name, res: state.res, speed: state.speed,
      trim: `${state.trimStart.toFixed(2)}~${state.trimEnd.toFixed(2)}`,
      duration: duration.toFixed(2), audio: audioBuffer ? audioBuffer.duration.toFixed(2) : 'none',
      webcodecs: typeof VideoEncoder === 'function',
    }),
  });

  loadState();

  buildSwatches($('swTitle1'), (c) => { state.title1Color = c; refreshSwatchPressed(); saveState(); renderPreview(); }, effectiveColor('title1'));
  buildSwatches($('swTitle2'), (c) => { state.title2Color = c; refreshSwatchPressed(); saveState(); renderPreview(); }, effectiveColor('title2'));
  buildSwatches($('swBottom'), (c) => { state.bottomColor = c; refreshSwatchPressed(); saveState(); renderPreview(); }, effectiveColor('bottom'));

  buildStaticLists();
  bind();
  syncControls();

  await loadAssets();
  renderPreview();
  diagLog('info', `준비 완료 · ${VERSION} · WebCodecs=${webCodecsVideoSupported()} · AudioEncoder=${typeof AudioEncoder === 'function'}`);
  document.documentElement.dataset.ready = '1';
}

init().catch((e) => {
  diagLog('error', '앱 초기화 실패', e && (e.stack || e.message || e));
  document.documentElement.dataset.ready = 'error';
});

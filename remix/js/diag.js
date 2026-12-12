// 경량 진단 로그 (v1.9)
//  · 평소에는 화면을 가리지 않는다. 상단 '진단' 버튼을 누르면 최근 기록이 열리고 복사할 수 있다.
//  · 콘솔 오류·경고, 처리되지 않은 예외/프라미스 거부를 자동으로 모은다.
//  · 오류가 처음 생기면 한 번만 자동으로 열어, 아이폰에서도 원인을 바로 볼 수 있게 한다.
const MAX = 260;
const KEEP = 200;

const entries = [];
let installed = false;
let refs = null;
let metaFn = null;
let unseenErrors = 0;
let autoOpened = false;

function stamp() {
  const d = new Date();
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function toText(args) {
  return args.map((a) => {
    if (a instanceof Error) return `${a.name}: ${a.message}${a.stack ? '\n' + String(a.stack).split('\n').slice(0, 4).join('\n') : ''}`;
    if (typeof a === 'string') return a;
    if (a === undefined) return 'undefined';
    try { return JSON.stringify(a); } catch (e) { return String(a); }
  }).join(' ');
}

export function diagLog(level, ...args) {
  push(level, args, false);
}

// 처리되지 않은 예외처럼 사용자가 바로 알아야 하는 오류 — 한 번만 패널을 자동으로 연다.
export function diagFatal(...args) {
  push('error', args, true);
}

function push(level, args, auto) {
  const lv = level === 'warn' || level === 'error' || level === 'debug' ? level : 'info';
  let text = '';
  try { text = toText(args); } catch (e) { text = '(로그 변환 실패)'; }
  entries.push({ at: stamp(), lv, text: text.length > 900 ? text.slice(0, 900) + '…' : text });
  if (entries.length > MAX) entries.splice(0, entries.length - KEEP);
  if (lv === 'error') unseenErrors += 1;
  paint();
  if (auto && !autoOpened) {
    autoOpened = true;
    open();
  }
}

function paint() {
  if (!refs) return;
  const { btn, badge, list, meta } = refs;
  if (badge) {
    if (unseenErrors > 0) {
      badge.hidden = false;
      badge.textContent = unseenErrors > 9 ? '9+' : String(unseenErrors);
      badge.classList.add('err');
    } else {
      badge.hidden = true;
      badge.textContent = '';
      badge.classList.remove('err');
    }
  }
  if (btn) btn.classList.toggle('has-err', unseenErrors > 0);
  if (!list || refs.panel.hidden) return;
  list.textContent = entries.map((e) => `${e.at} ${e.lv.toUpperCase().padEnd(5)} ${e.text}`).join('\n');
  list.scrollTop = list.scrollHeight;
  if (meta) {
    const info = infoText();
    meta.textContent = info.summary;
  }
}

function infoText() {
  const lines = [];
  const summary = [];
  try {
    const ua = navigator.userAgent || '';
    summary.push(navigator.platform || '');
  } catch (e) {}
  let extra = {};
  try { extra = (metaFn && metaFn()) || {}; } catch (e) { extra = {}; }
  for (const k of Object.keys(extra)) {
    const v = extra[k];
    if (v === undefined || v === null || v === '') continue;
    lines.push(`${k}: ${v}`);
  }
  try {
    lines.push(`UA: ${navigator.userAgent}`);
    lines.push(`언어/시간대: ${navigator.language} ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
    lines.push(`화면: ${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x`);
    lines.push(`문서 상태: ${document.visibilityState}`);
    lines.push(`서비스워커: ${navigator.serviceWorker && navigator.serviceWorker.controller ? '제어 중' : '없음'}`);
  } catch (e) {}
  const sw = entries.filter((e) => e.lv === 'error').length;
  summary.push(`오류 ${sw}`);
  return { lines, summary: summary.join(' · ') };
}

export function diagText() {
  const { lines } = infoText();
  const body = entries.map((e) => `${e.at} ${e.lv.toUpperCase().padEnd(5)} ${e.text}`).join('\n');
  return `[옹알이 리믹스 진단 로그]\n${lines.join('\n')}\n\n${body || '(기록 없음)'}\n`;
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* 아래 대체 경로 */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand && document.execCommand('copy');
    ta.remove();
    return !!ok;
  } catch (e) {
    return false;
  }
}

function open() {
  if (!refs) return;
  refs.panel.hidden = false;
  unseenErrors = 0;
  paint();
}

function close() {
  if (!refs) return;
  refs.panel.hidden = true;
  unseenErrors = 0;
  paint();
}

function toggle() {
  if (!refs) return;
  if (refs.panel.hidden) open(); else close();
}

export function clearDiag() {
  entries.length = 0;
  unseenErrors = 0;
  paint();
}

/**
 * 설치 — init()에서 한 번 부른다.
 * @param {{version:string, build:string, info?:()=>object}} opts
 */
export function installDiag(opts = {}) {
  if (installed) return;
  installed = true;
  metaFn = opts.info || null;
  const btn = document.getElementById('btnDiag');
  const panel = document.getElementById('diagPanel');
  const list = document.getElementById('diagList');
  const meta = document.getElementById('diagMeta');
  const badge = document.getElementById('diagBadge');
  const copy = document.getElementById('diagCopy');
  const clear = document.getElementById('diagClear');
  const closeBtn = document.getElementById('diagClose');
  refs = { btn, panel, list, meta, badge };
  if (!panel) return;

  // 이전에 남은 기록이 있으면 정리(새로 설치될 때)
  if (btn) btn.addEventListener('click', toggle);
  if (closeBtn) closeBtn.addEventListener('click', close);
  if (clear) clear.addEventListener('click', () => { clearDiag(); diagLog('info', '진단 로그를 지웠어요'); });
  if (copy) copy.addEventListener('click', async () => {
    const ok = await copyText(diagText());
    const before = copy.textContent;
    copy.textContent = ok ? '복사됨' : '복사 실패';
    setTimeout(() => { copy.textContent = before; }, 1400);
  });

  // 콘솔·전역 오류 수집 (원래 동작은 그대로 유지)
  const wrap = (level) => {
    const orig = console[level] ? console[level].bind(console) : () => {};
    console[level] = (...args) => { try { diagLog(level, ...args); } catch (e) {} orig(...args); };
  };
  wrap('error');
  wrap('warn');
  window.addEventListener('error', (e) => {
    if (e && e.target && e.target !== window && e.target.tagName) {
      const src = e.target.currentSrc || e.target.src || e.target.href || '';
      diagFatal(`리소스 로드 실패: ${e.target.tagName} ${src}`);
      return;
    }
    diagFatal('처리되지 않은 오류', e && (e.error || e.message));
  }, true);
  window.addEventListener('unhandledrejection', (e) => {
    diagFatal('처리되지 않은 프라미스 거부', e && e.reason);
  });

  diagLog('info', `진단 로그 시작 · ${opts.version || ''} build ${opts.build || ''}`);
  try {
    const canRec = typeof MediaRecorder === 'function';
    diagLog('info', `기기: ${navigator.platform || '-'} · WebCodecs(video)=${typeof VideoEncoder === 'function'} · WebCodecs(audio)=${typeof AudioEncoder === 'function'} · MediaRecorder=${canRec}${canRec ? ` (${['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'video/mp4', 'video/webm'].filter((m) => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }).join(', ')})` : ''}`);
  } catch (e) {}
}

// 테스트·디버깅용
export function diagEntries() { return entries.slice(); }

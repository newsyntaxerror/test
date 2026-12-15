// 숏츠 · 릴스 포맷 프리셋 — 기본 5종 + 내가 저장한 포맷(localStorage)
//
// 좌표계는 항상 1080×1920(9:16)이고, 저장 해상도(720×1280 / 1080×1920)에 맞춰
// 그릴 때 scale만 곱한다. 그래서 미리보기와 MP4가 픽셀 단위로 같다.
export const W = 1080;
export const H = 1920;

// 비율 칩 (직접 설정에서 쓴다)
export const RATIOS = [
  { id: '9:16', ar: 9 / 16, name: '9:16 세로' },
  { id: '4:5', ar: 4 / 5, name: '4:5 피드' },
  { id: '1:1', ar: 1, name: '1:1 정사각' },
  { id: '3:4', ar: 3 / 4, name: '3:4' },
  { id: '16:9', ar: 16 / 9, name: '16:9 가로' },
  { id: 'original', ar: 0, name: '원본 비율' },
];

export const COLOR_FX = [
  { id: 'none', name: '원본' },
  { id: 'warm', name: '따뜻함' },
  { id: 'film', name: '필름' },
  { id: 'vivid', name: '선명' },
  { id: 'mono', name: '흑백' },
];

// 영상 맞춤(fit) 기본값 — 어떤 영상이 들어와도 잘리지 않는 'contain'.
// fit: 'contain' = 영상 전체가 틀 안에 들어간다(안 잘림)
// fit: 'cover'   = 틀을 꽉 채우고 넘치는 부분은 잘라 낸다(크롭, 사용자가 고를 때만)
export const FIT_MODES = [
  { id: 'contain', name: '안 잘림 (전체 맞추기)' },
  { id: 'cover', name: '꽉 채우기 (크롭)' },
];
export const DEFAULT_FIT = 'contain';

export const BUILTINS = [
  {
    id: 'classic',
    builtin: true,
    name: '클래식 쇼츠',
    hint: '검정 9:16 · 영상 안 잘림 · 상단 후킹 2줄 · 하단 배지',
    mode: 'classic',
    bg: '#000000',
    accent: '#FF2A85',
    titleColor: '#FFFFFF',
    bottomColor: '#FFFFFF',
    ar: 0.94,          // 영상이 없을 때만 쓰는 기본 비율(영상이 있으면 원본 비율)
    ratioAuto: true,   // 원본 비율 — 영상이 잘리지 않는다
    fit: DEFAULT_FIT,
    widthPct: 87,
    posPct: 28,
    maxHeightPct: 62,
    radius: 0,
    border: { show: true, color: 'rgba(255,255,255,.10)', width: 2 },
    titleSize: 1,
    bottomSize: 1,
    badge: { show: true, logo: 'cat', text: '다인이네', size: 136, textSize: 62 },
    serif: false,
  },
  {
    id: 'full',
    builtin: true,
    name: '풀스크린 릴스',
    hint: '9:16 틀 · 영상 안 잘림 · 위아래 그림자 자막',
    mode: 'full',
    bg: '#000000',
    accent: '#00F5D4',
    titleColor: '#FFFFFF',
    bottomColor: '#FFFFFF',
    ar: 9 / 16,
    fit: DEFAULT_FIT,
    widthPct: 100,
    posPct: 0,
    maxHeightPct: 100,
    radius: 0,
    border: { show: false, color: '#FFFFFF', width: 0 },
    titleSize: 1,
    bottomSize: 1,
    badge: { show: false, logo: 'cat', text: '다인이네', size: 92, textSize: 42 },
    serif: false,
  },
  {
    id: 'card45',
    builtin: true,
    name: '인스타 피드 4:5',
    hint: '화이트 여백 · 중앙 4:5 · 상단 제목 + 하단 캡션',
    mode: 'card',
    bg: '#FAF7F2',
    accent: '#FF2A85',
    titleColor: '#111111',
    bottomColor: '#5B564E',
    ar: 4 / 5,
    fit: DEFAULT_FIT,
    widthPct: 80,
    posPct: 26,
    maxHeightPct: 56,
    radius: 26,
    border: { show: false, color: '#E6DFD3', width: 0 },
    titleSize: 1,
    bottomSize: 1,
    badge: { show: false, logo: 'cat', text: '다인이네', size: 110, textSize: 52 },
    serif: false,
  },
  {
    id: 'card11',
    builtin: true,
    name: '인스타 피드 1:1',
    hint: '다크 여백 · 중앙 1:1 · 상단 제목 + 하단 캡션',
    mode: 'card',
    bg: '#0E0E12',
    accent: '#8B5CF6',
    titleColor: '#FFFFFF',
    bottomColor: 'rgba(255,255,255,.72)',
    ar: 1,
    fit: DEFAULT_FIT,
    widthPct: 80,
    posPct: 27,
    maxHeightPct: 52,
    radius: 8,
    border: { show: false, color: '#2A2A33', width: 0 },
    titleSize: 1,
    bottomSize: 1,
    badge: { show: false, logo: 'cat', text: '@daini', size: 96, textSize: 44 },
    serif: false,
  },
  {
    id: 'snap',
    builtin: true,
    name: '감성 홈스냅',
    hint: '크림 여백 · 영상 안 잘림 · 얇은 테두리 · 세리프 캡션',
    mode: 'snap',
    bg: '#F4EFE6',
    accent: '#A67C52',
    titleColor: '#3B322A',
    bottomColor: '#6B6055',
    ar: 4 / 5,         // 영상이 없을 때만 쓰는 기본 비율
    ratioAuto: true,   // 원본 비율 — 영상이 잘리지 않는다
    fit: DEFAULT_FIT,
    widthPct: 76,
    posPct: 30,
    maxHeightPct: 54,
    radius: 2,
    border: { show: true, color: '#3B322A', width: 2 },
    titleSize: 0.9,
    bottomSize: 0.9,
    badge: { show: false, logo: 'none', text: '', size: 0, textSize: 0 },
    serif: true,
  },
];

export const STORE_KEY = 'shorts-format.formats.v1';
export const STATE_KEY = 'shorts-format.state.v1';
// 저장 상태 버전 — v2에서 '영상 안 잘림(contain)'이 기본이 됐다.
export const STATE_VERSION = 2;

// 저장된 포맷(내 포맷·이전 상태)을 지금 기본값에 맞춰 다듬는다.
//  · fit이 없던 시절 저장본 → 'contain'(안 잘림)
export function normalizeFormat(f) {
  const out = cloneFormat(f);
  if (out.fit !== 'cover') out.fit = DEFAULT_FIT;
  return out;
}

export function loadUserFormats() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((f) => f && f.id && f.name && !f.builtin).map(normalizeFormat) : [];
  } catch (e) { return []; }
}

export function saveUserFormats(list) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); return true; }
  catch (e) { return false; }
}

export function allFormats() {
  return [...BUILTINS, ...loadUserFormats()];
}

export function findFormat(id) {
  return allFormats().find((f) => f.id === id) || BUILTINS[0];
}

export function cloneFormat(f, overrides = {}) {
  return JSON.parse(JSON.stringify({ ...f, ...overrides }));
}

// 내 포맷 저장 — 같은 이름이면 덮어쓴다. id는 'my-<timestamp>'
export function saveUserFormat(fmt, name) {
  const list = loadUserFormats();
  const clean = cloneFormat(fmt);
  clean.builtin = false;
  clean.name = name || fmt.name || '내 포맷';
  const i = list.findIndex((f) => f.id === fmt.id && !f.builtin);
  if (i >= 0) { clean.id = list[i].id; list[i] = clean; }
  else { clean.id = 'my-' + Date.now().toString(36); list.push(clean); }
  saveUserFormats(list);
  return clean;
}

export function deleteUserFormat(id) {
  const list = loadUserFormats().filter((f) => f.id !== id);
  saveUserFormats(list);
}

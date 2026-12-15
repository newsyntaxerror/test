// 장면 렌더러 — 클래식 쇼츠 / 풀스크린 릴스 / 인스타 카드 / 감성 홈스냅
//
// 레이아웃은 언제나 1080×1920 좌표로 계산하고, 저장 해상도에 맞춰 scale만 곱한다.
// 미리보기(캔버스)와 MP4(30fps 렌더)가 같은 drawScene()을 쓰므로 결과가 같다.
import { W, H } from './formats.js?v=1.0.0';

const SANS = 'Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
const SERIF = 'Georgia, "Nanum Myeongjo", "Noto Serif KR", "Times New Roman", serif';

const assets = { cat: null, dog: null };
let fontReady = false;

function loadImage(src) {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

export async function loadAssets() {
  const [cat, dog] = await Promise.all([loadImage('assets/daini-cat.jpg'), loadImage('assets/daini-dog.jpg')]);
  assets.cat = cat; assets.dog = dog;
  try {
    if (document.fonts && document.fonts.load) {
      await document.fonts.load('800 100px Pretendard');
      fontReady = document.fonts.check('800 100px Pretendard');
    }
  } catch (e) { fontReady = false; }
  return assets;
}

export function getLogoImage(key) {
  if (key === 'dog') return assets.dog;
  if (key === 'none' || !key) return null;
  return assets.cat;
}

const fontOf = (fmt, size, weight = 800) =>
  `${weight} ${Math.round(size)}px ${fmt && fmt.serif ? SERIF : SANS}`;

// ── 레이아웃 ────────────────────────────────────────────────
// videoBox: 비율(ar)·폭(%)·세로 위치(%)·최대 높이(%)로 계산한다.
export function computeLayout(fmt, aspect) {
  const W1 = W, H1 = H;
  let box;
  if (fmt.mode === 'full') {
    box = { x: 0, y: 0, w: W1, h: H1 };
  } else {
    const ar = (fmt.ratioAuto && aspect > 0.05) ? aspect : (fmt.ar > 0.05 ? fmt.ar : 0.75);
    const wPct = Math.max(20, Math.min(100, fmt.widthPct == null ? 87 : fmt.widthPct));
    let w = Math.round((W1 * wPct) / 100);
    let h = Math.round(w / ar);
    const maxH = Math.round((H1 * Math.max(10, Math.min(100, fmt.maxHeightPct == null ? 70 : fmt.maxHeightPct))) / 100);
    if (h > maxH) { h = maxH; w = Math.round(h * ar); }
    const pos = Math.max(0, Math.min(100, fmt.posPct == null ? 25 : fmt.posPct));
    const y = Math.round((H1 - h) * (pos / 100));
    box = { x: Math.round((W1 - w) / 2), y, w, h };
  }

  const radius = Math.max(0, Math.min(120, fmt.radius || 0));
  const isOverlay = fmt.mode === 'full';

  // 제목 영역 — 위쪽 여백(클래식·카드) 또는 화면 위 오버레이(풀스크린)
  const title = isOverlay
    ? { inkBottom: 344, maxW: W1 - 96, maxH: 290, gap: 10, overlay: 'top' }
    : {
      inkBottom: Math.max(150, box.y - 36),
      maxW: Math.min(Math.round(W1 * 0.92), Math.max(box.w, 700)),
      maxH: Math.max(110, box.y - 64),
      gap: 8,
      overlay: null,
    };

  const belowTop = box.y + box.h;
  const belowSpace = H1 - belowTop;
  const bottom = isOverlay
    ? { cy: H1 - 150, maxW: W1 - 120, overlay: 'bottom', size: 58 }
    : {
      cy: Math.round(belowTop + Math.max(60, Math.min(belowSpace * 0.5, 190))),
      maxW: Math.min(Math.round(W1 * 0.86), Math.max(box.w, 640)),
      overlay: null,
      size: 52,
    };

  const badgeCy = Math.min(H1 - 96, Math.round(belowTop + Math.max(70, Math.min(belowSpace * 0.55, 150))));
  return { box, radius, title, bottom, badgeCy, isOverlay };
}

// ── 작은 도구들 ─────────────────────────────────────────────
function roundRect(c, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

// *강조* 표시 파싱
function runs(text, baseColor, accentColor) {
  const out = [];
  let buf = '';
  let accent = false;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '*') {
      if (buf) out.push({ text: buf, color: accent ? accentColor : baseColor });
      buf = '';
      accent = !accent;
      while (s[i + 1] === '*') i++;
    } else buf += ch;
  }
  if (buf) out.push({ text: buf, color: accent ? accentColor : baseColor });
  return out;
}
const plain = (t) => String(t || '').replace(/\*/g, '');

function lineMetrics(c, fmt, text, size, weight = 800) {
  c.font = fontOf(fmt, size, weight);
  const m = c.measureText(plain(text) || ' ');
  const asc = m.actualBoundingBoxAscent || size * 0.78;
  const desc = m.actualBoundingBoxDescent || size * 0.22;
  return { w: m.width, asc, desc, h: asc + desc };
}

function fitLines(c, fmt, lines, maxW, maxH, gap, scale, start) {
  for (let size = Math.round(start * scale); size >= 24; size -= 2) {
    let w = 0, h = 0;
    lines.forEach((l, i) => {
      const m = lineMetrics(c, fmt, l, size);
      w = Math.max(w, m.w);
      h += m.h + (i ? gap : 0);
    });
    if (w <= maxW && h <= maxH) return size;
  }
  return 24;
}

function drawLineItems(c, fmt, items, sizes, cx, top, gap) {
  let y = top;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const size = sizes[i];
    const m = lineMetrics(c, fmt, it.text, size);
    c.font = fontOf(fmt, size);
    const rs = runs(it.text, it.color, c.__accentColor);
    const totalW = rs.reduce((a, r) => a + c.measureText(r.text).width, 0);
    let x = cx - totalW / 2;
    for (const r of rs) {
      c.fillStyle = r.color;
      c.fillText(r.text, x, y + m.asc);
      x += c.measureText(r.text).width;
    }
    y += m.h + gap;
  }
  return y - gap;
}

// 캡션 줄바꿈(최대 2줄, 넘치면 말줄임)
function wrapLines(c, fmt, text, size, maxW, maxLines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  c.font = fontOf(fmt, size, 600);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (c.measureText(next).width <= maxW || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const keep = lines.slice(0, maxLines);
    let last = keep[maxLines - 1];
    while (last.length > 2 && c.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    keep[maxLines - 1] = last + '…';
    return keep;
  }
  return lines;
}

function bgIsDark(hex) {
  const h = String(hex || '#000').replace('#', '');
  const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const n = parseInt(v, 16) || 0;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) < 128;
}

function drawVideoCover(c, el, box, radius, fitY, colorFx) {
  c.save();
  if (radius) { roundRect(c, box.x, box.y, box.w, box.h, radius); c.clip(); }
  else { c.beginPath(); c.rect(box.x, box.y, box.w, box.h); c.clip(); }

  if (el && (el.videoWidth || el.videoHeight)) {
    const vw = el.videoWidth, vh = el.videoHeight;
    const ar = box.w / box.h;
    let sw = vw, sh = vw / ar;
    if (sh > vh) { sh = vh; sw = vh * ar; }
    const sx = Math.max(0, Math.min(vw - sw, (vw - sw) / 2));
    const maxSy = Math.max(0, vh - sh);
    const sy = maxSy * Math.max(0, Math.min(1, fitY));
    c.drawImage(el, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
    applyColorFx(c, el, box, sx, sy, sw, sh, colorFx);
  } else {
    // 영상이 없을 때는 빈 자리만 은은하게 보여 준다(안내 문구는 화면 쪽에서)
    const g = c.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
    g.addColorStop(0, '#141418'); g.addColorStop(0.5, '#1d1d24'); g.addColorStop(1, '#101014');
    c.fillStyle = g; c.fillRect(box.x, box.y, box.w, box.h);
  }
  c.restore();
}

// 색감 프리셋 — 합성 모드만 써서 아이폰 사파리에서도 가볍다
function applyColorFx(c, el, box, sx, sy, sw, sh, mode) {
  if (!mode || mode === 'none') return;
  c.save();
  if (mode === 'mono') {
    c.globalCompositeOperation = 'saturation';
    c.fillStyle = 'hsl(0, 0%, 50%)';
    c.fillRect(box.x, box.y, box.w, box.h);
  } else if (mode === 'vivid') {
    c.globalCompositeOperation = 'overlay';
    c.globalAlpha = 0.42;
    c.drawImage(el, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.03;
    c.fillStyle = '#ffffff';
    c.fillRect(box.x, box.y, box.w, box.h);
  } else if (mode === 'warm') {
    c.globalCompositeOperation = 'soft-light';
    c.globalAlpha = 0.55;
    c.fillStyle = '#ff9a4d';
    c.fillRect(box.x, box.y, box.w, box.h);
    c.globalCompositeOperation = 'multiply';
    c.globalAlpha = 0.10;
    c.fillStyle = '#ffe0c2';
    c.fillRect(box.x, box.y, box.w, box.h);
  } else if (mode === 'film') {
    c.globalCompositeOperation = 'multiply';
    c.globalAlpha = 0.14;
    c.fillStyle = '#f6e8d2';
    c.fillRect(box.x, box.y, box.w, box.h);
    c.globalCompositeOperation = 'soft-light';
    c.globalAlpha = 0.38;
    c.fillStyle = '#6b4a2e';
    c.fillRect(box.x, box.y, box.w, box.h);
    c.globalCompositeOperation = 'overlay';
    c.globalAlpha = 0.18;
    c.fillStyle = '#ffd6aa';
    c.fillRect(box.x, box.y, box.w, box.h);
  }
  c.restore();
}

// 하단 배지 — 치즈냥이 아이콘 + 문구 (클래식 쇼츠)
function drawBadge(c, fmt, lay, text) {
  const b = fmt.badge || {};
  if (!b.show) return;
  const d = b.size || 130;
  const cy = lay.badgeCy;
  const textSize = b.textSize || 60;
  const logo = getLogoImage(b.logo || 'cat');
  const gap = 26;

  c.save();
  c.font = fontOf(fmt, textSize, 800);
  const tw = text ? c.measureText(text).width : 0;
  const groupW = (logo ? d : 0) + (text ? gap + tw : 0);
  const x0 = W / 2 - groupW / 2;

  if (logo) {
    const cx = x0 + d / 2;
    c.save();
    c.beginPath();
    c.arc(cx, cy, d / 2, 0, Math.PI * 2);
    c.closePath();
    c.fillStyle = '#FFFFFF';
    c.fill();
    c.restore();
    c.save();
    c.beginPath(); c.arc(cx, cy, d / 2 - 3, 0, Math.PI * 2); c.clip();
    const pad = d * 0.06;
    c.drawImage(logo, cx - d / 2 + pad, cy - d / 2 + pad, d - pad * 2, d - pad * 2);
    c.restore();
  }
  if (text) {
    c.font = fontOf(fmt, textSize, 800);
    c.fillStyle = fmt.bottomColor || '#FFFFFF';
    c.textBaseline = 'middle';
    c.fillText(text, x0 + (logo ? d + gap : 0), cy + textSize * 0.04);
    c.textBaseline = 'alphabetic';
  }
  c.restore();
}

// ── 장면 그리기 ────────────────────────────────────────────
/**
 * @param {CanvasRenderingContext2D} c
 * @param {object} S {fmt, video, t, scale, aspect, colorFx, fitY,
 *                    title1, title2, title1Color, title2Color, title1Scale, title2Scale,
 *                    bottomText, bottomScale}
 */
export function drawScene(c, S) {
  const fmt = S.fmt;
  const lay = computeLayout(fmt, S.aspect);
  const sc = S.scale || 1;
  const dark = bgIsDark(fmt.bg);

  c.setTransform(sc, 0, 0, sc, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = fmt.bg || '#000000';
  c.fillRect(0, 0, W, H);
  c.__accentColor = fmt.accent || '#FF2A85';

  // 어두운 배경에는 은은한 빛 번짐
  if (dark) {
    const g = c.createRadialGradient(W / 2, lay.box.y + lay.box.h / 2, 80, W / 2, lay.box.y + lay.box.h / 2, W * 0.95);
    g.addColorStop(0, 'rgba(255,255,255,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  // 영상
  drawVideoCover(c, S.video, lay.box, lay.radius, S.fitY == null ? 0.42 : S.fitY, S.colorFx);

  // 테두리(홈스냅) · 클래식의 얇은 프레임 라인
  const bd = fmt.border || {};
  if (bd.show && bd.width) {
    c.save();
    c.strokeStyle = bd.color || 'rgba(255,255,255,.12)';
    c.lineWidth = bd.width;
    const inset = fmt.mode === 'snap' ? 8 : 1;
    roundRect(c, lay.box.x + inset, lay.box.y + inset, lay.box.w - inset * 2, lay.box.h - inset * 2, Math.max(0, lay.radius - 1));
    c.stroke();
    c.restore();
  }

  // 제목(후킹) 줄
  const baseColor = fmt.titleColor || (dark ? '#FFFFFF' : '#111111');
  const items = [];
  const t1 = String(S.title1 || '').trim();
  const t2 = String(S.title2 || '').trim();
  if (t1) items.push({ text: t1, color: S.title1Color || baseColor, scale: clamp(S.title1Scale || 1, 0.4, 2) });
  if (t2) items.push({ text: t2, color: S.title2Color || baseColor, scale: clamp(S.title2Scale || 1, 0.4, 2) });

  if (items.length) {
    const zone = lay.title;
    if (zone.overlay === 'top') {
      const g = c.createLinearGradient(0, 0, 0, zone.inkBottom + 160);
      g.addColorStop(0, 'rgba(0,0,0,.66)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, zone.inkBottom + 160);
    }
    const baseSize = fitLines(c, fmt, items.map((i) => i.text), zone.maxW, zone.maxH, zone.gap, fmt.titleSize || 1, 176);
    let sizes = items.map((i) => Math.max(24, Math.round(baseSize * i.scale)));
    const maxWSoft = Math.min(W - 40, Math.round(zone.maxW * 1.12));
    let guard = 0;
    while (guard++ < 200) {
      const ms = items.map((it, i) => lineMetrics(c, fmt, it.text, sizes[i]));
      const h = ms.reduce((a, m, i) => a + m.h + (i ? zone.gap : 0), 0);
      const tall = h > zone.maxH * 1.55;
      const wide = ms.some((m) => m.w > maxWSoft);
      if (!tall && !wide) break;
      let changed = false;
      for (let i = 0; i < sizes.length; i++) {
        if (ms[i].w > maxWSoft && sizes[i] > 24) { sizes[i] = Math.max(24, Math.floor(sizes[i] * 0.92)); changed = true; }
      }
      if (!changed && tall) {
        let k = 0;
        for (let i = 1; i < sizes.length; i++) if (sizes[i] > sizes[k]) k = i;
        if (sizes[k] > 24) { sizes[k] = Math.max(24, Math.floor(sizes[k] * 0.94)); changed = true; }
      }
      if (!changed) break;
    }
    const blockH = items.reduce((a, it, i) => a + lineMetrics(c, fmt, it.text, sizes[i]).h + (i ? zone.gap : 0), 0);
    const top = Math.max(28, zone.inkBottom - blockH);
    c.save();
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    if (dark || zone.overlay) {
      c.shadowColor = 'rgba(0,0,0,.62)';
      c.shadowBlur = zone.overlay ? 22 : 10;
      c.shadowOffsetY = 5;
    }
    drawLineItems(c, fmt, items, sizes, W / 2, top, zone.gap);
    c.restore();
  }

  // 하단 — 클래식은 배지(아이콘+문구), 나머지는 캡션
  const bottomText = String(S.bottomText || '').trim();
  if (fmt.mode === 'classic') {
    drawBadge(c, fmt, lay, bottomText);
  } else if (bottomText) {
    const zone = lay.bottom;
    if (zone.overlay === 'bottom') {
      const g = c.createLinearGradient(0, H - 420, 0, H);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,.62)');
      c.fillStyle = g; c.fillRect(0, H - 420, W, 420);
    }
    const baseSize = Math.round(zone.size * (fmt.bottomSize || 1) * clamp(S.bottomScale || 1, 0.5, 2));
    const lines = wrapLines(c, fmt, bottomText, baseSize, zone.maxW, 2);
    c.save();
    c.font = fontOf(fmt, baseSize, fmt.mode === 'snap' ? 500 : 600);
    c.fillStyle = fmt.bottomColor || (dark ? 'rgba(255,255,255,.72)' : '#5B564E');
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (zone.overlay || dark) {
      c.shadowColor = 'rgba(0,0,0,.55)';
      c.shadowBlur = zone.overlay ? 18 : 6;
      c.shadowOffsetY = 3;
    }
    const gap = Math.round(baseSize * 0.34);
    let y = zone.cy - ((lines.length - 1) * (baseSize + gap)) / 2;
    for (const ln of lines) {
      c.fillText(ln, W / 2, y);
      y += baseSize + gap;
    }
    c.restore();
  }

  // 홈스냅 얇은 안쪽 라인
  if (fmt.mode === 'snap') {
    c.save();
    c.strokeStyle = 'rgba(59,50,42,.18)';
    c.lineWidth = 1.5;
    c.strokeRect(lay.box.x - 22, lay.box.y - 22, lay.box.w + 44, lay.box.h + 44);
    c.restore();
  }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, Number(v) || 0)); }

export { W, H, fontReady };

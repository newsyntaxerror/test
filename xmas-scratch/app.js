'use strict';
/* ══════════════════════════════════════════════════════════════════════
   XMAS SCRATCH TAROT — 커플 즉석복권 타로
   서버 없이 URL 파라미터 + 결정론적 해시로 동작하는 단일 페이지 앱
   ══════════════════════════════════════════════════════════════════════ */

/* ─────────────────────────────────────────────────────────────────────
   ① 수익화 설정 — 여기 값만 바꾸면 화면이 그대로 갱신됩니다.
   ───────────────────────────────────────────────────────────────────── */

/* 🎁 쿠팡 파트너스 추천 상품
   - url 에 파트너스 링크(https://link.coupang.com/a/XXXX)를 넣으면 새 창으로 연결됩니다.
   - url 이 비어 있으면 '준비 중' 토스트가 뜨는 자리 표시 상태로 동작합니다. */
const COUPANG_GIFTS = [
  { emoji: '🧸', name: '커플 머그 2P 세트', price: '12,900원', url: '' },
  { emoji: '🕯️', name: '크리스마스 캔들 세트', price: '18,500원', url: '' },
  { emoji: '🧣', name: '커플 니트 목도리', price: '24,900원', url: '' }
];

/* 📢 광고 (구글 애드센스)
   client('ca-pub-...')와 slot 숫자를 채우면 하단 광고 슬롯에 실제 <ins> 배너가 자동 삽입됩니다.
   비워 두면 레이아웃 확인용 플레이스홀더가 표시됩니다. */
const ADSENSE = { client: '', slot: '' };

/* ─────────────────────────────────────────────────────────────────────
   ② 타로 카드 덱 (크리스마스 테마 커스텀 9장)
   ───────────────────────────────────────────────────────────────────── */

const starPts = (cx, cy, spikes, outer, inner) => {
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = (Math.PI / spikes) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
};
const pine = (x, y, s, op = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#0e3527" fill-opacity="${op}">
  <path d="M0 -48 L15 -8 H-15 Z"/><path d="M0 -28 L22 14 H-22 Z"/>
  <path d="M0 -48 L8 -28 H-8 Z" fill="#f7e6b4" fill-opacity=".45"/>
  <rect x="-3" y="14" width="6" height="11" fill="#4a3018"/></g>`;
const snowGround = (y, op = 0.12) =>
  `<path d="M0 ${y} Q 55 ${y - 16} 110 ${y - 6} T 240 ${y - 12} V 355 H 0 Z" fill="#f7e6b4" fill-opacity="${op}"/>`;

const CARDS = [
  {
    id: 'lovers', name: '연인', roman: 'VI', keyword: '끌림',
    sky: ['#3b0f1c', '#7a1f2d', '#2c0a12'],
    art: `
      <path d="M34 98 Q120 64 206 98" fill="none" stroke="#e6c273" stroke-width="1" stroke-opacity=".45"/>
      ${[[54, 90], [76, 80], [99, 74], [122, 71], [145, 74], [168, 80], [190, 90]]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="#f7e6b4" fill-opacity=".95"/><circle cx="${x}" cy="${y}" r="6" fill="#f7e6b4" fill-opacity=".1"/>`).join('')}
      <path d="M120 180 C 97 160, 87 147, 87 134 C 87 123, 96 116, 106 116 C 113 116, 118 120, 120 125 C 122 120, 127 116, 134 116 C 144 116, 153 123, 153 134 C 153 147, 143 160, 120 180 Z" fill="url(#PFX-heart)" stroke="#f7e6b4" stroke-width=".8" stroke-opacity=".45"/>
      <ellipse cx="120" cy="292" rx="88" ry="20" fill="#f7e6b4" fill-opacity=".09"/>
      <g fill="#f7e6b4">
        <circle cx="103" cy="216" r="11.5" fill-opacity=".94"/>
        <path d="M91 282 q0 -46 12 -46 q12 0 12 46 z" fill-opacity=".94"/>
        <circle cx="139" cy="209" r="11.5" fill-opacity=".94"/>
        <path d="M127 282 q0 -54 12 -54 q12 0 12 54 z" fill-opacity=".94"/>
      </g>
      <path d="M108 250 q12 10 26 -2" stroke="#3b0f1c" stroke-opacity=".35" stroke-width="4" stroke-linecap="round" fill="none"/>
      <circle cx="120" cy="196" r="2" fill="#e6c273"/>`,
    text: '두 사람 사이의 온도는 이미 충분해요. 「연인」 카드는 말보다 손끝이 먼저인 하루를 권해요. 장갑 낀 손을 잡아도, 코끝이 빨개져도 좋으니 한 번 더 붙어서 걷는 거예요. 마음이 통하는 순간은 생각보다 조용히 옵니다.',
    advice: '고백이나 사과를 미뤘다면 크리스마스 전날이 마지막 타이밍이에요. 짧게, 솔직하게.',
    comment: '24일 저녁엔 예약을 미리 걸어두세요. 이 카드가 나온 커플은 “집에서”보다 “밖에서”가 길해요.'
  },
  {
    id: 'star', name: '별', roman: 'XVII', keyword: '소원',
    sky: ['#0d1738', '#243a6e', '#070d20'],
    art: `
      <circle cx="120" cy="140" r="80" fill="url(#PFX-glow)"/>
      <polygon points="${starPts(120, 140, 4, 52, 15)}" fill="url(#PFX-gold)" fill-opacity=".95"/>
      <polygon points="${starPts(120, 140, 4, 34, 9)}" transform="rotate(45 120 140)" fill="#f7e6b4" fill-opacity=".85"/>
      <circle cx="120" cy="140" r="6" fill="#fffdf7"/>
      ${[[52, 78, 3], [186, 92, 2.4], [70, 190, 2.2], [176, 178, 3], [44, 132, 1.8], [198, 138, 2]]
        .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f7e6b4" fill-opacity=".85"/>`).join('')}
      ${pine(56, 300, 1.5, .95)}${pine(184, 306, 1.1, .8)}
      ${snowGround(292, 0.14)}
      <path d="M0 322 Q 60 306 120 318 T 240 310" fill="none" stroke="#f7e6b4" stroke-opacity=".2" stroke-width="1"/>`,
    text: '머리 위로 별이 쏟아지는 밤이에요. 두 사람 사이에 아직 말하지 못한 소원이 있다면 오늘 꺼내보세요. 「별」은 “조금 느려도 괜찮다”고 말하는 카드예요. 서두르는 마음보다 오래 빛나는 마음이 이깁니다.',
    advice: '밤 11시 이후, 창가에서 소원 하나씩 말해보기. 이번 주 안에요.',
    comment: '이 카드가 나온 커플은 밤 데이트가 길해요. 조명 낮은 곳, 사람 적은 골목을 골라보세요.'
  },
  {
    id: 'sun', name: '태양', roman: 'XIX', keyword: '환함',
    sky: ['#6d2410', '#b8642a', '#3f130a'],
    art: `
      <circle cx="120" cy="146" r="86" fill="url(#PFX-glow)"/>
      <circle cx="120" cy="146" r="34" fill="url(#PFX-gold)"/>
      <circle cx="120" cy="146" r="34" fill="none" stroke="#fff6dd" stroke-opacity=".6" stroke-width="1.2"/>
      ${Array.from({ length: 16 }, (_, i) => {
        const a = (Math.PI / 8) * i, r1 = 42, r2 = i % 2 ? 58 : 68;
        return `<line x1="${(120 + Math.cos(a) * r1).toFixed(1)}" y1="${(146 + Math.sin(a) * r1).toFixed(1)}" x2="${(120 + Math.cos(a) * r2).toFixed(1)}" y2="${(146 + Math.sin(a) * r2).toFixed(1)}" stroke="#f7e6b4" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>`;
      }).join('')}
      ${snowGround(276, 0.2)}
      ${pine(64, 316, 1.3, .9)}${pine(178, 322, 1.7, .85)}
      <ellipse cx="120" cy="300" rx="96" ry="16" fill="#fff" fill-opacity=".08"/>
      <path d="M24 330 Q 80 318 140 328 T 224 322" fill="none" stroke="#f7e6b4" stroke-opacity=".22" stroke-width="1"/>`,
    text: '햇살이 눈 위에서 반짝이는 날이에요. 함께 있으면 웃음이 먼저 나는 조합. 사진 많이 찍고, 밝은 쪽으로 걸어가면 운이 더 붙어요. 이 카드는 두 사람이 서로의 기분을 끌어올려 주는 관계라는 뜻이에요.',
    advice: '낮 12시~3시 사이 야외 데이트가 길해요. 핫팩 하나씩 챙기고요.',
    comment: '낮 데이트로 잡으세요. 해가 있을 때 찍은 사진이 이번 크리스마스 최고의 운을 불러요.'
  },
  {
    id: 'moon', name: '달', roman: 'XVIII', keyword: '깊이',
    sky: ['#141033', '#2b2358', '#080614'],
    defs: `<mask id="PFX-mask"><rect x="0" y="0" width="240" height="360" fill="#fff"/><circle cx="136" cy="140" r="30" fill="#000"/></mask>`,
    art: `
      <circle cx="120" cy="140" r="78" fill="url(#PFX-glow)"/>
      <circle cx="120" cy="140" r="38" fill="url(#PFX-gold)" mask="url(#PFX-mask)"/>
      ${[[60, 92, 2.2], [182, 104, 2.8], [72, 176, 1.8], [190, 172, 2], [150, 70, 1.6]]
        .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f7e6b4" fill-opacity=".8"/>`).join('')}
      ${snowGround(288, 0.1)}
      ${pine(48, 306, 1.2, .95)}${pine(96, 316, .8, .8)}${pine(196, 312, 1.4, .9)}
      <path d="M120 340 Q 100 320 118 306 Q 138 292 120 276" fill="none" stroke="#f7e6b4" stroke-opacity=".35" stroke-width="2" stroke-dasharray="3 5"/>`,
    text: '달빛 아래에서는 평소보다 마음이 깊어져요. 오늘은 서로의 “요즘 힘든 일”을 하나씩 꺼내보세요. 비밀이 아니라 고백이 관계를 단단하게 만들어요. 이 카드는 두 사람이 조용한 쪽에서 더 가까워진다는 뜻이에요.',
    advice: '시끄러운 곳보다 한적한 골목 산책이 어울려요. 손난로 하나만 챙기면 완벽해요.',
    comment: '이 카드가 나온 커플은 밤 9시 이후가 길해요. 사람 많은 곳 대신 조용한 동네를 골라보세요.'
  },
  {
    id: 'magician', name: '마법사', roman: 'I', keyword: '시작',
    sky: ['#062a1c', '#125c3f', '#041a12'],
    art: `
      <circle cx="120" cy="160" r="82" fill="url(#PFX-glow)"/>
      <ellipse cx="120" cy="300" rx="70" ry="14" fill="#f7e6b4" fill-opacity=".1"/>
      <path d="M120 96 L134 132 H106 Z" fill="url(#PFX-gold)"/>
      <path d="M120 96 L126 116 H114 Z" fill="#f7e6b4" fill-opacity=".8"/>
      <circle cx="120" cy="146" r="12" fill="#f7e6b4" fill-opacity=".95"/>
      <path d="M120 158 C 96 168, 84 214, 82 276 H 158 C 156 214, 144 168, 120 158 Z" fill="#0a3b2a" stroke="#e6c273" stroke-opacity=".55" stroke-width="1.2"/>
      <path d="M120 176 L104 268 M120 176 L136 268" stroke="#e6c273" stroke-opacity=".35" stroke-width="1"/>
      <line x1="150" y1="196" x2="176" y2="164" stroke="#f7e6b4" stroke-width="2.6" stroke-linecap="round"/>
      <polygon points="${starPts(180, 158, 5, 10, 4)}" fill="#f7e6b4"/>
      ${[[70, 150, 5, '#c0392b'], [172, 128, 4, '#e6c273'], [64, 208, 4, '#2f7a53']]
        .map(([x, y, r, c]) => `<line x1="${x}" y1="${y - 30}" x2="${x}" y2="${y - r - 1}" stroke="#f7e6b4" stroke-opacity=".3" stroke-width="1"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y - r * .4}" r="${r * .4}" fill="#fff" fill-opacity=".35"/>`).join('')}`,
    text: '두 사람 손에 이미 재료가 다 있어요. 여행이든 집들이든, “언젠가”를 “이번 주말”로 바꾸면 마법이 시작돼요. 이 카드는 계획이 아니라 실행이 두 사람을 앞으로 데려간다고 말해요.',
    advice: '둘 중 한 명이 먼저 예약 버튼을 눌러야 해요. 오늘이 그날이에요.',
    comment: '이 카드가 나온 커플은 “예약”이 운을 열어요. 오늘 안에 하나만 결제해 두세요.'
  },
  {
    id: 'wheel', name: '운명의 수레바퀴', roman: 'X', keyword: '타이밍',
    sky: ['#4a0f1a', '#9a3140', '#3a0a12'],
    art: `
      <circle cx="120" cy="172" r="86" fill="url(#PFX-glow)"/>
      <circle cx="120" cy="172" r="58" fill="none" stroke="url(#PFX-gold)" stroke-width="3"/>
      <circle cx="120" cy="172" r="46" fill="none" stroke="#f7e6b4" stroke-opacity=".35" stroke-width="1"/>
      ${Array.from({ length: 8 }, (_, i) => {
        const a = (Math.PI / 4) * i;
        return `<line x1="${(120 + Math.cos(a) * 14).toFixed(1)}" y1="${(172 + Math.sin(a) * 14).toFixed(1)}" x2="${(120 + Math.cos(a) * 57).toFixed(1)}" y2="${(172 + Math.sin(a) * 57).toFixed(1)}" stroke="#e6c273" stroke-opacity=".5" stroke-width="1.4"/>`;
      }).join('')}
      <circle cx="120" cy="172" r="13" fill="url(#PFX-gold)"/>
      <polygon points="${starPts(120, 172, 4, 6, 2.4)}" fill="#4a0f1a"/>
      ${[[62, 116, 4.4], [178, 118, 3.6], [64, 232, 3.6], [178, 230, 4.4]]
        .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e6c273"/><circle cx="${x}" cy="${y}" r="${r * 2.4}" fill="#e6c273" fill-opacity=".12"/>`).join('')}
      <path d="M84 300 Q 120 316 156 300 L 150 322 Q 120 334 90 322 Z" fill="#e6c273" fill-opacity=".55"/>`,
    text: '운명의 수레바퀴가 이번 크리스마스에 두 사람 쪽으로 돌아와요. 우연처럼 생긴 일이 사실은 오래 준비된 타이밍일 수 있어요. 이 카드는 “지금이 그때”라고 알려주는 신호예요.',
    advice: '지난 인연이 떠오르더라도 흔들리지 마세요. 지금 손을 잡은 사람이 정답이에요.',
    comment: '이 카드가 나온 커플은 우연을 놓치지 마세요. 취소된 예약 자리, 남은 좌석이 행운이에요.'
  },
  {
    id: 'world', name: '세계', roman: 'XXI', keyword: '완성',
    sky: ['#08302c', '#146b60', '#04201c'],
    art: `
      <circle cx="120" cy="176" r="86" fill="url(#PFX-glow)"/>
      <circle cx="120" cy="182" r="58" fill="#0b4f45" fill-opacity=".8" stroke="url(#PFX-gold)" stroke-width="2.4"/>
      <circle cx="120" cy="182" r="52" fill="#0e6b5c" fill-opacity=".65"/>
      ${pine(98, 214, .9, .95)}${pine(140, 218, 1.1, .9)}
      <path d="M96 186 q10 -8 20 0" stroke="#f7e6b4" stroke-width="2" fill="none" stroke-linecap="round"/>
      <circle cx="98" cy="176" r="4" fill="#f7e6b4"/><circle cx="114" cy="176" r="4" fill="#f7e6b4"/>
      ${[[104, 156, 1.6], [136, 150, 1.4], [150, 176, 1.8], [92, 148, 1.2], [124, 196, 1.4]]
        .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" fill-opacity=".55"/>`).join('')}
      <ellipse cx="120" cy="244" rx="52" ry="10" fill="#e6c273" fill-opacity=".85"/>
      <path d="M74 244 q46 14 92 0 v 12 q-46 14 -92 0 z" fill="#b8862f"/>
      <path d="M120 138 l3 8 8 1 -6 6 2 8 -7 -4 -7 4 2 -8 -6 -6 8 -1 z" fill="#f7e6b4" fill-opacity=".9"/>`,
    text: '한 바퀴를 다 돌아 완성되는 카드예요. 두 사람은 “거의 다 왔어요”. 크리스마스에 작은 약속 하나만 더 얹으면 올해가 예쁘게 닫혀요. 이 카드는 끝이 아니라 다음 계절의 시작을 뜻해요.',
    advice: '내년 계획을 함께 말로 꺼내보기. 종이에 적어두면 더 좋아요.',
    comment: '이 카드가 나온 커플은 “기념일”을 만들면 좋아요. 12월 25일을 두 사람의 날로 정해보세요.'
  },
  {
    id: 'strength', name: '힘', roman: 'VIII', keyword: '기다림',
    sky: ['#0a2418', '#1d5236', '#061409'],
    art: `
      <circle cx="120" cy="160" r="84" fill="url(#PFX-glow)"/>
      <g fill="none" stroke="#f7e6b4" stroke-opacity=".88" stroke-width="4" stroke-linecap="round">
        <path d="M108 168 C 102 152, 96 146, 86 142"/>
        <path d="M97 153 C 89 149, 84 141, 87 133"/>
        <path d="M102 161 C 95 163, 88 161, 84 157"/>
        <path d="M132 168 C 138 152, 144 146, 154 142"/>
        <path d="M143 153 C 151 149, 156 141, 153 133"/>
        <path d="M138 161 C 145 163, 152 161, 156 157"/>
      </g>
      <ellipse cx="120" cy="188" rx="27" ry="30" fill="#c99b45"/>
      <ellipse cx="120" cy="207" rx="17" ry="14" fill="#e6c273"/>
      <circle cx="112" cy="196" r="3" fill="#2a1a08"/><circle cx="128" cy="196" r="3" fill="#2a1a08"/>
      <ellipse cx="103" cy="176" rx="8" ry="12" fill="#b8862f" transform="rotate(-18 103 176)"/>
      <ellipse cx="137" cy="176" rx="8" ry="12" fill="#b8862f" transform="rotate(18 137 176)"/>
      <path d="M106 212 q14 8 28 0" stroke="#7a1f2d" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M106 214 q14 26 28 0 l0 14 q-14 16 -28 0 z" fill="#8d2735"/>
      ${snowGround(300, 0.1)}
      ${[[62, 132, 2.2], [180, 126, 2.6], [72, 200, 1.8]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f7e6b4" fill-opacity=".7"/>`).join('')}`,
    text: '힘은 세게 붙드는 게 아니라 오래 견디는 거예요. 「힘」 카드는 두 사람이 서로의 느린 부분을 기다려줄 때 더 가까워진다고 말해요. 조급함이 관계를 흔들 때, 이 카드가 브레이크가 되어 줍니다.',
    advice: '오늘은 이기려 하지 말고 한 번만 먼저 양보해보세요. 그게 이 카드의 사용법이에요.',
    comment: '이 카드가 나온 커플은 서두르지 마세요. 1월에 더 좋아지는 흐름이에요.'
  },
  {
    id: 'bell', name: '종', roman: 'IX', keyword: '용서',
    sky: ['#2a0a12', '#6d1d2b', '#1a050b'],
    art: `
      <circle cx="120" cy="156" r="80" fill="url(#PFX-glow)"/>
      <path d="M120 118 c-4 0 -7 3 -7 7 0 3 1 5 3 6 -18 4 -28 22 -32 52 -3 18 -9 26 -16 31 h104 c-7 -5 -13 -13 -16 -31 -4 -30 -14 -48 -32 -52 2 -1 3 -3 3 -6 0 -4 -3 -7 -7 -7 z" fill="url(#PFX-gold)"/>
      <circle cx="120" cy="212" r="7" fill="#a9762a"/>
      <path d="M120 96 q0 -8 0 -10" stroke="#f7e6b4" stroke-width="3" stroke-linecap="round"/>
      <path d="M64 214 q56 22 112 0" fill="none" stroke="#f7e6b4" stroke-opacity=".35" stroke-width="2"/>
      <g transform="translate(84 268)">
        <path d="M0 0 q-16 -10 -26 -2 q-4 8 10 12 q14 4 16 -10 z" fill="#2f7a53"/>
        <path d="M0 6 q-14 4 -22 14 q4 8 16 2 q10 -6 6 -16 z" fill="#24614a"/>
        <circle cx="4" cy="2" r="3.4" fill="#c0392b"/><circle cx="-2" cy="8" r="3" fill="#c0392b"/>
      </g>
      <path d="M158 290 l6 -20 6 20 -6 -6 z" fill="#e6c273" fill-opacity=".6"/>
      ${[[62, 120, 2.2], [180, 132, 2.6], [70, 188, 1.8], [176, 196, 2]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f7e6b4" fill-opacity=".7"/>`).join('')}`,
    text: '종소리가 울리면 마음이 정리돼요. 오래 묵힌 서운함이 있다면 이번 크리스마스에 울려 보내세요. 「종」은 용서와 새로운 시작의 카드예요. 사과는 지는 게 아니라 관계를 다시 켜는 스위치예요.',
    advice: '짧은 문자 하나로 충분해요. “그때 내가 좀 심했지”부터 시작해보세요.',
    comment: '이 카드가 나온 커플은 24일 전에 한 번 정리하고 만나세요. 미뤄둔 얘기가 발목을 잡아요.'
  }
];

/* 크리스마스 데이트 추천 */
const DATE_IDEAS = [
  '성수동 카페 골목에서 따뜻한 라떼 한 잔, 그다음 편집숍 구경. 12월엔 5시만 넘어도 조명이 예뻐요.',
  '남산 케이블카 타고 눈 내리는 서울 야경 보기. 매표 줄이 길면 걸어 올라가도 충분히 낭만적이에요.',
  '집에서 오뎅탕 끓여 먹으며 크리스마스 영화 2편 연속 재생. 담요 하나로 충분한 코스예요.',
  '노들섬 겨울 야시장에서 츄러스와 핫초코. 강바람 부는 쪽보다 안쪽 자리를 잡으세요.',
  '별마당 도서관에서 책 한 권씩 골라 서로에게 선물하기. 포장은 그 자리에서 해도 좋아요.',
  '홍대 보드게임카페에서 2시간 승부욕 대결. 지는 사람이 커피 사기 규칙을 꼭 정하세요.',
  '서촌 골목 산책 후 작은 국숫집에서 따뜻한 한 그릇. 관광객 많은 길은 피하는 게 좋아요.',
  '조용한 이자카야에서 사케 한 잔. 금요일 밤 9시는 예약이 필수예요.',
  '크리스마스 마켓에서 오너먼트 하나씩 골라 트리에 달기. 매년 하나씩 늘리는 규칙으로요.',
  '새벽 편의점 라면과 집 앞 눈길 산책. 이 카드가 나온 커플은 소박한 코스가 오래 기억에 남아요.'
];

/* 점수 구간 */
const BANDS = [
  { min: 94, label: '산타도 인정한 소울메이트', line: '두 사람만의 언어가 이미 있는 사이예요. 올해 크리스마스는 이 관계를 한 단계 굳히는 밤이 될 거예요.' },
  { min: 88, label: '올해의 운명적 케미', line: '우연히 겹친 일이 많았다면 그건 우연이 아니에요. 크리스마스에 한 걸음 더 가까워질 타이밍이에요.' },
  { min: 82, label: '설렘이 자라는 중', line: '아직 서로를 알아가는 중이라 더 설레는 조합이에요. 작은 표현 하나가 관계의 온도를 크게 올려요.' },
  { min: 0, label: '은은하게 스며든 사이', line: '화려하진 않아도 오래 갈 관계의 모양이에요. 크리스마스엔 평소보다 한 번 더 다정하게 굴어보세요.' }
];

const KEYWORDS = ['포근한', '웃긴', '츤데레', '다정한', '계획형', '즉흥형', '집순이', '집돌이', '여행광', '야식러버', '고양이파', '강아지파'];

/* ─────────────────────────────────────────────────────────────────────
   ③ 유틸
   ───────────────────────────────────────────────────────────────────── */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, '');
const honorific = (n) => { const t = (n || '').trim(); return t.endsWith('님') ? t : `${t}님`; };
const personKey = (p) => `${norm(p.name)}|${p.birth || ''}|${(p.keywords || []).slice().sort().join(',')}`;

function computeResult(a, b) {
  const [k1, k2] = [personKey(a), personKey(b)].sort();
  const h = fnv1a(`${k1}||${k2}`);
  const score = 77 + (h % 23);
  const card = CARDS[(h >>> 7) % CARDS.length];
  const idea = DATE_IDEAS[(h >>> 13) % DATE_IDEAS.length];
  const band = BANDS.find((x) => score >= x.min) || BANDS[BANDS.length - 1];
  const lucky = [
    (h % 9) + 1,
    ((h >>> 5) % 28) + 1,
    ((h >>> 11) % 45) + 1
  ];
  const no = `${(h % 9000 + 1000)}`;
  return { h, score, card, idea, band, lucky, no };
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'auto' });
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 2400);
}

function showScreen(id) {
  $$('.screen').forEach((s) => s.classList.toggle('is-active', s.id === id));
  scrollToTop();
}

/* 모달 */
function openModal({ title, html, onOpen }) {
  const m = $('#modal');
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  m.hidden = false;
  document.body.style.overflow = 'hidden';
  if (onOpen) onOpen($('#modalBody'));
}
function closeModal() {
  $('#modal').hidden = true;
  document.body.style.overflow = '';
}
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => { if (e.target.dataset.close !== undefined) closeModal(); });

/* 클립보드 */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* fallback */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, ta.value.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  return ok;
}

/* ─────────────────────────────────────────────────────────────────────
   ④ 카드 SVG
   ───────────────────────────────────────────────────────────────────── */
function cardSVG(card) {
  const p = card.id;
  return `<svg viewBox="0 0 240 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${card.name} 타로 카드">
  <defs>
    <linearGradient id="${p}-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${card.sky[0]}"/><stop offset=".55" stop-color="${card.sky[1]}"/><stop offset="1" stop-color="${card.sky[2]}"/>
    </linearGradient>
    <radialGradient id="${p}-glow" cx=".5" cy=".38" r=".62">
      <stop offset="0" stop-color="#f7e6b4" stop-opacity=".42"/><stop offset="1" stop-color="#f7e6b4" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${p}-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f7e6b4"/><stop offset=".48" stop-color="#e6c273"/><stop offset="1" stop-color="#b8862f"/>
    </linearGradient>
    <linearGradient id="${p}-heart" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f7e6b4"/><stop offset="1" stop-color="#c99b45"/>
    </linearGradient>
    ${card.defs || ''}
  </defs>
  <rect x="3" y="3" width="234" height="354" rx="16" fill="url(#${p}-sky)"/>
  <rect x="3" y="3" width="234" height="354" rx="16" fill="url(#${p}-glow)"/>
  ${card.art.split('PFX').join(p)}
  <rect x="3" y="3" width="234" height="354" rx="16" fill="none" stroke="url(#${p}-gold)" stroke-width="2.4"/>
  <rect x="12" y="12" width="216" height="336" rx="11" fill="none" stroke="#e6c273" stroke-opacity=".28" stroke-dasharray="1.5 5"/>
  <text x="120" y="36" text-anchor="middle" font-family="Georgia,serif" font-size="12" letter-spacing="4" fill="#e6c273" fill-opacity=".92">${card.roman}</text>
  <text x="120" y="336" text-anchor="middle" font-family="Georgia,serif" font-size="6.5" letter-spacing="3.5" fill="#e6c273" fill-opacity=".5">XMAS · TAROT</text>
</svg>`;
}

/* ─────────────────────────────────────────────────────────────────────
   ⑤ 화면 상태
   ───────────────────────────────────────────────────────────────────── */
const state = {
  invite: null,       // A의 정보 (URL에서 읽음)
  a: null,            // A의 정보
  b: null,            // B의 정보
  picked: { A: [], B: [] },
  result: null,
  revealed: false,
  isTest: false
};

/* URL 파라미터 */
function readParams() {
  const q = new URLSearchParams(location.search);
  const name = (q.get('a') || '').trim();
  if (!name) return null;
  return {
    name: name.slice(0, 12),
    birth: /^\d{4}-\d{2}-\d{2}$/.test(q.get('ab') || '') ? q.get('ab') : '',
    keywords: (q.get('ak') || '').split(',').map((s) => s.trim()).filter((s) => KEYWORDS.includes(s)).slice(0, 2)
  };
}

function buildInviteURL(a) {
  const u = new URL(location.href);
  const p = new URLSearchParams();
  p.set('a', a.name);
  if (a.birth) p.set('ab', a.birth);
  if (a.keywords.length) p.set('ak', a.keywords.join(','));
  p.set('v', '1');
  return `${u.origin}${u.pathname}?${p.toString()}`;
}

/* 키워드 칩 */
function buildChips(owner) {
  const wrap = $(`.chips[data-chips="${owner}"]`);
  wrap.innerHTML = KEYWORDS.map((k) => `<button type="button" class="chip" data-k="${k}" aria-pressed="false">${k}</button>`).join('');
  wrap.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    const k = btn.dataset.k;
    const arr = state.picked[owner];
    const i = arr.indexOf(k);
    if (i >= 0) {
      arr.splice(i, 1);
      btn.classList.remove('is-on');
      btn.setAttribute('aria-pressed', 'false');
    } else {
      if (arr.length >= 2) {
        toast('키워드는 2개까지 고를 수 있어요');
        return;
      }
      arr.push(k);
      btn.classList.add('is-on');
      btn.setAttribute('aria-pressed', 'true');
    }
  });
}
function toggleKeywords(owner) {
  const btn = $(`#kwToggle${owner}`);
  const panel = $(`#kwPanel${owner}`);
  btn.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  });
}

/* 폼 값 읽기 */
function readForm(owner) {
  const name = $(`#${owner.toLowerCase()}Name`).value.trim();
  const birth = $(`#${owner.toLowerCase()}Birth`).value;
  return { name, birth, keywords: state.picked[owner].slice() };
}
function validate(owner, p) {
  const field = $(`#${owner.toLowerCase()}Name`).closest('.field');
  const err = $(`#${owner.toLowerCase()}NameErr`);
  if (!p.name) {
    field.classList.add('is-bad');
    err.textContent = '이름을 입력해 주세요 (닉네임도 좋아요)';
    err.classList.add('is-on');
    $(`#${owner.toLowerCase()}Name`).focus();
    return false;
  }
  field.classList.remove('is-bad');
  err.classList.remove('is-on');
  return true;
}

/* 입력을 고치면 오류 문구 지우기 */
['A', 'B'].forEach((o) => {
  const el = $(`#${o.toLowerCase()}Name`);
  el.addEventListener('input', () => {
    if (!el.value.trim()) return;
    el.closest('.field').classList.remove('is-bad');
    $(`#${o.toLowerCase()}NameErr`).classList.remove('is-on');
  });
});

/* ─────────────────────────────────────────────────────────────────────
   ⑥ 1단계 : A 입력 → 링크
   ───────────────────────────────────────────────────────────────────── */
$('#formA').addEventListener('submit', (e) => {
  e.preventDefault();
  const a = readForm('A');
  if (!validate('A', a)) return;
  state.a = a;
  const url = buildInviteURL(a);
  $('#linkOut').value = url;
  $('#shareWho').textContent = honorific(a.name);
  showScreen('screen-share');
});

$('#copyBtn').addEventListener('click', async () => {
  const ok = await copyText($('#linkOut').value);
  toast(ok ? '초대 링크를 복사했어요 💌' : '복사가 안 되면 링크를 길게 눌러 복사해 주세요');
});

$('#shareBtn').addEventListener('click', async () => {
  const url = $('#linkOut').value;
  const shareData = {
    title: '크리스마스 커플 즉석복권 타로 🎄',
    text: `${state.a ? state.a.name : '나'}의 크리스마스 궁합 복권이 도착했어요!`,
    url
  };
  if (navigator.share) {
    try { await navigator.share(shareData); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const ok = await copyText(`${shareData.text}\n${url}`);
  toast(ok ? '링크를 복사했어요. 붙여넣기만 하면 돼요' : '공유가 안 되면 링크를 길게 눌러 복사해 주세요');
});

$('#testBtn').addEventListener('click', () => {
  location.href = `${$('#linkOut').value}&t=1`;
});
$('#againBtn').addEventListener('click', () => {
  location.href = location.pathname;
});

/* ─────────────────────────────────────────────────────────────────────
   ⑦ 2단계 : B 입력 → 티켓
   ───────────────────────────────────────────────────────────────────── */
function goTestPartner() {
  const names = ['산타', '루돌프', '진저', '노엘', '크래커'];
  let n = names[Math.floor(Math.random() * names.length)];
  if (state.invite && norm(n) === norm(state.invite.name)) n = '노엘';
  $('#bName').value = n;
  $('#bBirth').value = '1995-12-25';
  $('#formB').dispatchEvent(new Event('submit', { cancelable: true }));
}

$('#formB').addEventListener('submit', (e) => {
  e.preventDefault();
  const b = readForm('B');
  if (!validate('B', b)) return;
  if (norm(b.name) === norm(state.invite.name) && b.birth === state.invite.birth) {
    toast('상대방 이름을 넣어주세요 😊');
    return;
  }
  state.b = b;
  startTicket();
});
$('#joinTest').addEventListener('click', goTestPartner);

/* ─────────────────────────────────────────────────────────────────────
   ⑧ 티켓 렌더
   ───────────────────────────────────────────────────────────────────── */
function startTicket() {
  const res = computeResult(state.invite, state.b);
  state.result = res;

  $('#pairA').textContent = state.invite.name;
  $('#pairB').textContent = state.b.name;
  $('#pairDateA').textContent = state.invite.birth ? state.invite.birth.replace(/-/g, '.') : (state.invite.keywords.join(' · ') || 'MYSTERY');
  $('#pairDateB').textContent = state.b.birth ? state.b.birth.replace(/-/g, '.') : (state.b.keywords.join(' · ') || 'MYSTERY');
  $('#ticketNo').textContent = `1225-${res.no}`;

  $('#revealCard').innerHTML = cardSVG(res.card);
  $('#revealName').textContent = res.card.name;
  $('#revealScore').textContent = res.score;

  showScreen('screen-ticket');
  window.scrollTo({ top: 0, behavior: 'auto' });
  requestAnimationFrame(() => {
    setupScratch();
    renderResult(res);
  });
}

/* 결과 상세 */
function renderResult(res) {
  const { score, card, idea, band, lucky } = res;
  $('#bandLabel').textContent = band.label;
  $('#scoreBig').textContent = score;
  const ring = $('#scoreRing');
  const deg = Math.round((score / 100) * 360);
  requestAnimationFrame(() => ring.style.setProperty('--deg', `${deg}deg`));

  const stars = score >= 88 ? 5 : 4;
  $('#resultStars').innerHTML = Array.from({ length: 5 }, (_, i) => (i < stars ? '★' : '<span class="off">★</span>')).join('');
  $('#resultNames').textContent = `${state.invite.name} ❤ ${state.b.name}`;
  $('#resultOneliner').textContent = band.line;

  $('#tarotBig').innerHTML = cardSVG(card);
  $('#tarotName').textContent = card.name;
  $('#tarotRoman').textContent = `ARCANA ${card.roman}`;
  $('#tarotText').textContent = card.text;
  $('#tarotAdvice').textContent = `💡 ${card.advice}`;

  $('#dateIdea').textContent = idea;
  $('#luckyNums').textContent = lucky.join(' · ');
  $('#resultComment').textContent = `${card.comment} 24일과 25일 중 하루는 꼭 둘만의 시간으로 비워두세요.`;

  renderGifts();
  renderAdSlot();
}

function renderGifts() {
  const rail = $('#giftRail');
  rail.innerHTML = COUPANG_GIFTS.map((g) => {
    const inner = `
      <div class="gift__thumb">${g.emoji}</div>
      <div class="gift__name">${g.name}</div>
      <div class="gift__price">${g.price}</div>
      <div class="gift__cta">쿠팡에서 보기</div>`;
    return g.url
      ? `<a class="gift" href="${g.url}" target="_blank" rel="noopener noreferrer sponsored">${inner}</a>`
      : `<button class="gift" type="button" data-gift="${g.name}">${inner}</button>`;
  }).join('');
  rail.onclick = (e) => {
    const btn = e.target.closest('[data-gift]');
    if (btn) toast('선물 링크를 준비 중이에요 🎁');
  };
}

function renderAdSlot() {
  const slot = $('#adslot');
  if (ADSENSE.client && ADSENSE.slot) {
    slot.innerHTML = `<ins class="adsbygoogle" style="display:block;width:100%;" data-ad-client="${ADSENSE.client}" data-ad-slot="${ADSENSE.slot}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    if (!window.__adsenseLoaded) {
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ADSENSE.client);
      s.crossOrigin = 'anonymous';
      document.head.appendChild(s);
      window.__adsenseLoaded = true;
    }
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }
}

/* ─────────────────────────────────────────────────────────────────────
   ⑨ 스크래치 엔진
   ───────────────────────────────────────────────────────────────────── */
let canvas, ctx, dpr = 1, drawing = false, lastPt = null;
let lastCheck = 0, revealed = false, rafCheck = 0;
let foilW = 0, foilH = 0;

const REVEAL_AT = 0.48;

function setupScratch() {
  canvas = $('#scratchCanvas');
  const wrap = $('#scratchWrap');
  const rect = wrap.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  foilW = w; foilH = h;
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawFoil(w, h);
  revealed = false;
  drawing = false;
  lastCheck = 0;
  updateMeter(0);
  $('#meterTip').textContent = '48% 넘으면 자동 공개';
  canvas.classList.remove('is-gone');
  $('#foilTag').classList.remove('is-gone');
  attachScratchEvents();
}

function drawFoil(w, h) {
  // 금박 베이스
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#c79b47');
  g.addColorStop(0.18, '#f4e0a7');
  g.addColorStop(0.36, '#d2aa58');
  g.addColorStop(0.52, '#fbf1d3');
  g.addColorStop(0.68, '#cfa353');
  g.addColorStop(0.86, '#f0d595');
  g.addColorStop(1, '#b98c3a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // 대각 셔머
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  for (let i = -h; i < w + h; i += 7) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h, h);
    ctx.stroke();
  }
  ctx.restore();

  // 눈송이 패턴
  ctx.save();
  const seed = 20261225;
  const rnd = (n) => {
    const x = Math.sin(seed + n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  };
  for (let i = 0; i < 26; i++) {
    const x = rnd(i) * w;
    const y = rnd(i + 40) * h;
    const r = 3 + rnd(i + 80) * 5;
    ctx.globalAlpha = 0.22 + rnd(i + 120) * 0.18;
    ctx.strokeStyle = '#fffdf2';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (Math.PI / 3) * k;
      ctx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 은은한 금속 비네트
  const vg = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.15, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  vg.addColorStop(0, 'rgba(255,255,255,0)');
  vg.addColorStop(1, 'rgba(104,62,6,.22)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);

  // 테두리
  ctx.save();
  ctx.strokeStyle = 'rgba(120,80,15,.35)';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.restore();

  // 문구
  const cx = w / 2;
  const big = Math.max(11, Math.min(20, w * 0.072));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(92,52,8,.6)';
  ctx.font = `700 ${Math.max(7, big * 0.46)}px Georgia, "Times New Roman", serif`;
  drawSpaced(ctx, 'COUPLE LOTTERY · 2026', cx, h * 0.36, Math.max(1.4, big * 0.14));
  ctx.font = `800 ${big}px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  ctx.fillStyle = 'rgba(80,44,6,.72)';
  ctx.fillText('쓱쓱 긁어보세요', cx, h * 0.5);
  ctx.font = `700 ${Math.max(7, big * 0.5)}px Georgia, serif`;
  ctx.fillStyle = 'rgba(92,52,8,.5)';
  drawSpaced(ctx, 'SCRATCH TO REVEAL', cx, h * 0.6, Math.max(1, big * 0.12));
  ctx.font = `600 ${Math.max(9, big * 0.6)}px -apple-system, sans-serif`;
  ctx.fillStyle = 'rgba(92,52,8,.38)';
  ctx.fillText('✦   ✦   ✦', cx, h * 0.68);
  ctx.restore();
}

function drawSpaced(c, text, x, y, gap) {
  const chars = [...text];
  const widths = chars.map((ch) => c.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  let cur = x - total / 2;
  c.textAlign = 'left';
  chars.forEach((ch, i) => {
    c.fillText(ch, cur, y);
    cur += widths[i] + gap;
  });
  c.textAlign = 'center';
}

function attachScratchEvents() {
  if (canvas.__bound) return;
  canvas.__bound = true;

  const toLocal = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  };

  const start = (x, y) => {
    if (revealed) return;
    drawing = true;
    lastPt = { x, y };
    scratchAt(x, y, 30);
    scheduleCheck(true);
  };
  const move = (x, y) => {
    if (!drawing || revealed) return;
    const p = lastPt || { x, y };
    strokeTo(p.x, p.y, x, y);
    lastPt = { x, y };
    scheduleCheck();
  };
  const end = () => { drawing = false; lastPt = null; };

  if (window.PointerEvent) {
    canvas.addEventListener('pointerdown', (e) => {
      if (revealed) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      const p = toLocal(e.clientX, e.clientY);
      start(p.x, p.y);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = toLocal(e.clientX, e.clientY);
      move(p.x, p.y);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) =>
      canvas.addEventListener(ev, end));
  } else {
    canvas.addEventListener('touchstart', (e) => {
      if (revealed) return;
      e.preventDefault();
      const t = e.touches[0];
      const p = toLocal(t.clientX, t.clientY);
      start(p.x, p.y);
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const t = e.touches[0];
      const p = toLocal(t.clientX, t.clientY);
      move(p.x, p.y);
    }, { passive: false });
    ['touchend', 'touchcancel'].forEach((ev) => canvas.addEventListener(ev, end));
    canvas.addEventListener('mousedown', (e) => {
      if (revealed) return;
      const p = toLocal(e.clientX, e.clientY);
      start(p.x, p.y);
    });
    canvas.addEventListener('mousemove', (e) => {
      if (!drawing) return;
      const p = toLocal(e.clientX, e.clientY);
      move(p.x, p.y);
    });
    window.addEventListener('mouseup', end);
  }

  // 스크롤 방지 (iOS 구형)
  canvas.addEventListener('touchmove', (e) => {
    if (drawing) e.preventDefault();
  }, { passive: false });
}

function scratchAt(x, y, size) {
  const r = size / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.62, 'rgba(0,0,0,0.98)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function strokeTo(x1, y1, x2, y2) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const step = 7;
  const n = Math.max(1, Math.ceil(dist / step));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    scratchAt(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 30 + Math.sin(t * 3) * 2);
  }
}

function scheduleCheck(force) {
  const now = performance.now();
  if (!force && now - lastCheck < 110) return;
  lastCheck = now;
  cancelAnimationFrame(rafCheck);
  rafCheck = requestAnimationFrame(() => {
    const ratio = computeRatio();
    updateMeter(ratio);
    if (ratio >= REVEAL_AT && !revealed) revealAll();
  });
}

function computeRatio() {
  if (!ctx) return 0;
  const step = 8;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let clear = 0, total = 0;
  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      total++;
      if (data[(y * canvas.width + x) * 4 + 3] < 40) clear++;
    }
  }
  return total ? clear / total : 0;
}

function updateMeter(ratio) {
  const pct = Math.min(100, Math.round(ratio * 100));
  $('#meterFill').style.width = `${pct}%`;
  $('#meterPct').textContent = `${pct}%`;
}

function revealAll() {
  if (revealed) return;
  revealed = true;
  state.revealed = true;
  $('#meterFill').style.width = '100%';
  $('#meterPct').textContent = '100%';
  $('#meterTip').textContent = '공개 완료 🎉';
  canvas.classList.add('is-gone');
  $('#foilTag').classList.add('is-gone');
  $('#revealLayer').classList.add('is-anim');
  $('#resultBlock').hidden = false;
  $('#allBtn').style.display = 'none';
  $('#scratchHint').textContent = '긁어서 나온 결과예요. 아래에 자세한 해석이 있어요.';
  if (navigator.vibrate) { try { navigator.vibrate([14, 40, 18]); } catch (e) { /* noop */ } }
  launchConfetti();
  setTimeout(() => {
    const el = $('#resultBlock');
    const y = el.getBoundingClientRect().top + window.scrollY - 12;
    window.scrollTo({ top: y, behavior: 'smooth' });
  }, 520);
}

$('#allBtn').addEventListener('click', () => {
  if (!state.result) return;
  if (!revealed) {
    // 전체 지우기 연출
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillRect(0, 0, foilW, foilH);
    ctx.restore();
    updateMeter(1);
  }
  revealAll();
});

/* ─────────────────────────────────────────────────────────────────────
   ⑩ 꽃가루
   ───────────────────────────────────────────────────────────────────── */
function launchConfetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#confetti');
  const dprC = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth, H = window.innerHeight;
  c.width = W * dprC;
  c.height = H * dprC;
  c.style.width = `${W}px`;
  c.style.height = `${H}px`;
  const cx = c.getContext('2d');
  cx.setTransform(dprC, 0, 0, dprC, 0, 0);

  const colors = ['#e6c273', '#f7e6b4', '#8d2735', '#c0392b', '#2f7a53', '#fffdf7', '#ffffff'];
  const parts = [];
  const N = 150;
  for (let i = 0; i < N; i++) {
    parts.push({
      x: W * 0.5 + (Math.random() - 0.5) * W * 0.6,
      y: H * 0.34 + (Math.random() - 0.5) * 80,
      vx: (Math.random() - 0.5) * 9,
      vy: -Math.random() * 11 - 3,
      w: 4 + Math.random() * 7,
      h: 6 + Math.random() * 9,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.28,
      color: colors[(Math.random() * colors.length) | 0],
      round: Math.random() > 0.72,
      life: 1
    });
  }

  let start = performance.now();
  const DUR = 4600;

  function frame(t) {
    const dt = Math.min(32, t - (frame.prev || t));
    frame.prev = t;
    cx.clearRect(0, 0, W, H);
    let alive = 0;
    for (const p of parts) {
      p.vy += 0.32 * (dt / 16);
      p.vx *= 0.992;
      p.vy *= 0.995;
      p.x += p.vx * (dt / 16);
      p.y += p.vy * (dt / 16);
      p.rot += p.vr * (dt / 16);
      if (p.y > H + 40) p.life = 0;
      if (!p.life) continue;
      alive++;
      cx.save();
      cx.translate(p.x, p.y);
      cx.rotate(p.rot);
      cx.fillStyle = p.color;
      cx.globalAlpha = 0.95;
      if (p.round) {
        cx.beginPath();
        cx.arc(0, 0, p.w * 0.55, 0, Math.PI * 2);
        cx.fill();
      } else {
        cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      cx.restore();
    }
    if (alive > 0 && t - start < DUR) {
      requestAnimationFrame(frame);
    } else {
      cx.clearRect(0, 0, W, H);
    }
  }
  requestAnimationFrame(frame);
}

/* ─────────────────────────────────────────────────────────────────────
   ⑪ 결과 카드 이미지
   ───────────────────────────────────────────────────────────────────── */
function roundRect(c, x, y, w, h, r) {
  if (c.roundRect) { c.beginPath(); c.roundRect(x, y, w, h, r); return; }
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function loadSVGImage(svg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

function wrapLines(c, text, maxW) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (c.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
    } else {
      line = t;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/* maxLines 줄까지만 그리고 넘치면 말줄임 */
function fitLines(c, text, maxW, maxLines) {
  const lines = wrapLines(c, text, maxW);
  if (lines.length <= maxLines) return lines;
  const out = lines.slice(0, maxLines);
  let last = out[maxLines - 1];
  while (last.length > 1 && c.measureText(`${last}…`).width > maxW) {
    last = last.slice(0, -1);
  }
  out[maxLines - 1] = `${last.replace(/[\s,·]+$/, '')}…`;
  return out;
}

/* 카드 해석을 앞 두 문장으로 줄이기 */
function twoSentences(text) {
  const parts = text.match(/[^.]+\.["”]?/g) || [text];
  return parts.slice(0, 2).join(' ').trim();
}

async function buildResultImage() {
  const W = 900, H = 1320;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const { score, card, idea, band } = state.result;
  const nameA = state.invite.name, nameB = state.b.name;

  // 배경
  const bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#fffdf7');
  bg.addColorStop(0.5, '#f9f0dc');
  bg.addColorStop(1, '#eddfc0');
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);

  // 상단 그린 밴드
  const band1 = x.createLinearGradient(0, 0, W, 240);
  band1.addColorStop(0, '#0a2a1d');
  band1.addColorStop(0.6, '#124a35');
  band1.addColorStop(1, '#0a2a1d');
  x.fillStyle = band1;
  x.fillRect(0, 0, W, 224);
  x.fillStyle = 'rgba(230,194,115,.85)';
  x.font = '600 20px Georgia, serif';
  x.textAlign = 'center';
  drawSpaced(x, 'MERRY CHRISTMAS · COUPLE LOTTERY', W / 2, 76, 3.2);
  x.fillStyle = '#f7e6b4';
  x.font = '800 54px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  drawSpaced(x, 'XMAS SCRATCH TAROT', W / 2, 148, 5);
  x.fillStyle = 'rgba(247,230,180,.55)';
  x.font = '600 18px Georgia, serif';
  x.fillText('✦   ✦   ✦', W / 2, 190);

  // 프레임
  x.strokeStyle = 'rgba(169,118,42,.55)';
  x.lineWidth = 2;
  x.strokeRect(30, 30, W - 60, H - 60);
  x.strokeStyle = 'rgba(169,118,42,.28)';
  x.lineWidth = 1;
  x.strokeRect(42, 42, W - 84, H - 84);

  // 이름
  x.fillStyle = '#3d0d16';
  x.font = '800 46px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  x.textAlign = 'center';
  x.fillText(`${nameA} ❤ ${nameB}`, W / 2, 290);

  // 밴드 라벨
  x.fillStyle = '#7a1f2d';
  x.font = '700 22px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  x.fillText(band.label, W / 2, 336);

  // 점수
  const scoreGrad = x.createLinearGradient(0, 360, 0, 500);
  scoreGrad.addColorStop(0, '#8d2735');
  scoreGrad.addColorStop(0.55, '#c0392b');
  scoreGrad.addColorStop(1, '#60111f');
  x.fillStyle = scoreGrad;
  x.font = '900 132px -apple-system, "Apple SD Gothic Neo", sans-serif';
  x.fillText(String(score), W / 2 - 22, 494);
  x.fillStyle = '#9c8a68';
  x.font = '800 30px -apple-system, sans-serif';
  x.fillText('점', W / 2 + 96, 486);

  // 타로 카드
  const cw = 250, chh = 375;
  try {
    const img = await loadSVGImage(cardSVG(card));
    const cx = (W - cw) / 2;
    const cy = 536;
    x.save();
    x.shadowColor = 'rgba(60,40,10,.35)';
    x.shadowBlur = 26;
    x.shadowOffsetY = 10;
    roundRect(x, cx, cy, cw, chh, 16);
    x.fillStyle = '#000';
    x.fill();
    x.restore();
    x.save();
    roundRect(x, cx, cy, cw, chh, 16);
    x.clip();
    x.drawImage(img, cx, cy, cw, chh);
    x.restore();
  } catch (e) { /* 카드 없이도 저장 */ }

  // 카드 이름
  x.fillStyle = '#3d0d16';
  x.font = '800 34px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  x.fillText(card.name, W / 2, 975);
  x.fillStyle = '#a9762a';
  x.font = '600 16px Georgia, serif';
  drawSpaced(x, `ARCANA ${card.roman} · ${card.keyword}`, W / 2, 1004, 2.4);

  // 해석
  x.fillStyle = '#4b3c28';
  x.font = '500 22px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const lines = fitLines(x, twoSentences(card.text), W - 180, 3);
  lines.forEach((ln, i) => x.fillText(ln, W / 2, 1054 + i * 34));

  // 데이트 추천
  x.fillStyle = '#7a1f2d';
  x.font = '700 19px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  drawSpaced(x, 'CHRISTMAS DATE IDEA', W / 2, 1178, 2.6);
  x.fillStyle = '#6d5c40';
  x.font = '500 20px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const dl = fitLines(x, idea, W - 200, 2);
  dl.forEach((ln, i) => x.fillText(ln, W / 2, 1208 + i * 30));

  // 푸터
  x.fillStyle = 'rgba(120,95,50,.55)';
  x.font = '600 15px Georgia, serif';
  drawSpaced(x, 'NEWSYNTAXERROR.GITHUB.IO/TEST/XMAS-SCRATCH', W / 2, 1274, 1.6);

  return c;
}

$('#saveBtn').addEventListener('click', async () => {
  const btn = $('#saveBtn');
  const prev = btn.textContent;
  btn.textContent = '카드 만드는 중…';
  btn.disabled = true;
  try {
    const c = await buildResultImage();
    const dataUrl = c.toDataURL('image/png');
    openModal({
      title: '결과 카드가 완성됐어요 🎄',
      html: `
        <img src="${dataUrl}" alt="크리스마스 커플 궁합 결과 카드">
        <p class="savehint">아이폰은 이미지를 길게 눌러 <b>‘사진에 저장’</b>을 눌러주세요.<br>안드로이드는 아래 버튼으로 바로 저장돼요.</p>
        <a class="btn btn--primary btn--block modal__cta" href="${dataUrl}" download="xmas-scratch-${state.result.score}.png">이미지 저장</a>
      `
    });
    // 데스크톱/안드로이드 자동 다운로드 시도
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `xmas-scratch-${state.result.score}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (e) {
    toast('이미지를 만들지 못했어요. 잠시 후 다시 시도해 주세요');
  } finally {
    btn.textContent = prev;
    btn.disabled = false;
  }
});

$('#reshareBtn').addEventListener('click', async () => {
  const url = buildInviteURL(state.invite);
  const text = `${state.invite.name} ❤ ${state.b.name} 크리스마스 궁합 ${state.result.score}점, ${state.result.card.name} 카드가 나왔어요! 너도 긁어봐 🎄`;
  if (navigator.share) {
    try { await navigator.share({ title: '커플 즉석복권 타로', text, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const ok = await copyText(`${text}\n${url}`);
  toast(ok ? '결과와 링크를 복사했어요' : '복사가 안 되면 주소창의 링크를 복사해 주세요');
});

$('#restartBtn').addEventListener('click', () => { location.href = location.pathname; });

$('#unlockBtn').addEventListener('click', () => {
  openModal({
    title: '풀 리포트, 오픈 준비 중이에요 🎁',
    html: `
      <p><b>${state.invite.name} ❤ ${state.b.name}</b> 커플을 위한 1,900원 풀 리포트는 지금 다듬고 있어요.</p>
      <ul>
        <li>두 사람 속마음 3문항 심층 해석</li>
        <li>크리스마스 데이트 플랜 3종 (예약 타이밍 포함)</li>
        <li>2027년까지 이어지는 관계 흐름 캘린더</li>
        <li>싸웠을 때 화해시키는 문장 5개</li>
      </ul>
      <p>크리스마스 전에 열리면 가장 먼저 알려드릴게요. 그때까지는 위의 무료 결과로 충분히 즐겨주세요!</p>
      <button class="btn btn--primary btn--block modal__cta" data-close>확인</button>
    `
  });
});

/* ─────────────────────────────────────────────────────────────────────
   ⑫ 눈 내리기 & 시작
   ───────────────────────────────────────────────────────────────────── */
function makeSnow() {
  const box = $('#snow');
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const n = 16;
  let html = '';
  for (let i = 0; i < n; i++) {
    const left = Math.random() * 100;
    const dur = 9 + Math.random() * 12;
    const delay = -Math.random() * dur;
    const size = 2.5 + Math.random() * 3.5;
    const drift = (Math.random() * 40 - 20).toFixed(0);
    const op = 0.2 + Math.random() * 0.45;
    html += `<i style="left:${left}%;width:${size}px;height:${size}px;animation-duration:${dur}s;animation-delay:${delay}s;--drift:${drift}px;opacity:${op}"></i>`;
  }
  box.innerHTML = html;
}

function init() {
  makeSnow();
  buildChips('A');
  buildChips('B');
  toggleKeywords('A');
  toggleKeywords('B');
  renderGifts();

  // 오늘 날짜로 최대값 설정
  const today = new Date().toISOString().slice(0, 10);
  ['#aBirth', '#bBirth'].forEach((s) => { $(s).max = today; });

  const invite = readParams();
  if (invite) {
    state.invite = invite;
    state.isTest = new URLSearchParams(location.search).get('t') === '1';
    $('#invName').textContent = honorific(invite.name);
    const bits = [];
    if (invite.birth) bits.push(invite.birth.replace(/-/g, '.'));
    if (invite.keywords.length) bits.push(invite.keywords.join(' · '));
    $('#invMeta').textContent = bits.length
      ? `${honorific(invite.name)}의 정보 · ${bits.join(' / ')}`
      : '당신의 이름과 생일만 알려주면 바로 긁을 수 있어요.';
    document.title = `${honorific(invite.name)}의 크리스마스 궁합 복권 🎄`;
    showScreen('screen-join');
    if (state.isTest) {
      setTimeout(() => { $('#bName').focus(); }, 300);
    }
  } else {
    showScreen('screen-create');
  }

  // 리사이즈 시 복권 다시 그리기 (아직 안 긁었을 때만)
  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (state.result && !revealed) setupScratch();
    }, 250);
  });
}

init();

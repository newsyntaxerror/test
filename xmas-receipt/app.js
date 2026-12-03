/* ============================================================
   3초 타로 스캔 · 크리스마스 운명 영수증
   - 서버 없이 브라우저에서만 동작
   ============================================================ */
(function () {
  'use strict';

  /* ============================================================
     1. 쿠팡 파트너스 설정  ★여기만 고치면 됩니다★
     url 에 파트너스 링크(https://link.coupang.com/a/XXXX)를 넣으세요.
     비워 두면 쿠팡 검색 링크로 연결됩니다.
     ============================================================ */
  const COUPANG_ITEMS = [
    { mode: 'solo',   em: '🧣', name: '포근한 니트 머플러',        desc: '첫눈에 어울리는 포인트 컬러', url: '' , q: '크리스마스 머플러' },
    { mode: 'solo',   em: '🕯️', name: '우드 향 캔들 세트',         desc: '혼자인 밤을 채우는 온기',     url: '' , q: '캔들 세트' },
    { mode: 'solo',   em: '🔮', name: '미니 타로 카드 덱',          desc: '올해 마지막 운세 뽑기',       url: '' , q: '타로카드' },
    { mode: 'couple', em: '🧸', name: '커플 곰돌이 키링',           desc: '둘만의 크리스마스 기념품',    url: '' , q: '커플 키링' },
    { mode: 'couple', em: '📷', name: '인스탁스 즉석카메라 필름',   desc: '오늘을 사진으로 남기기',      url: '' , q: '인스탁스 필름' },
    { mode: 'couple', em: '🍫', name: '수제 초콜릿 선물 세트',       desc: '싸움엔 초콜릿이 특효',        url: '' , q: '수제 초콜릿 선물세트' }
  ];

  /* ============================================================
     2. 타로 카드 22장
     ============================================================ */
  const CARDS = [
    { no: 'I', name: '눈사람', en: 'THE SNOWMAN', w: 6,
      kw: ['첫눈', '설렘'], art: 'snowman',
      trait: '눈처럼 조용히 다가오는 사람',
      warn: '마음을 아끼다 타이밍을 놓치기 쉬워요',
      lucky: '따뜻한 니트 장갑',
      line: '이번 겨울, 첫눈 같은 순간에 마음이 움직여요.' },

    { no: 'II', name: '촛불', en: 'THE CANDLE', w: 4,
      kw: ['기다림', '온기'], art: 'candle',
      trait: '말없이 곁을 지켜 주는 사람',
      warn: '서운함을 쌓아 두면 촛농처럼 굳어 버려요',
      lucky: '우드 향 캔들',
      line: '기다리던 연락이 작은 불씨처럼 번질 수 있어요.' },

    { no: 'III', name: '리본 하트', en: 'THE RIBBON HEART', w: 8,
      kw: ['고백', '두근거림'], art: 'heart',
      trait: '리본처럼 예쁘게 마음을 감싸는 사람',
      warn: '표현이 서툴러 마음이 전달되지 않을 수 있어요',
      lucky: '빨간 리본 포인트 소품',
      line: '준비한 마음을 풀어놓기 좋은 날이에요.' },

    { no: 'IV', name: '황금 종', en: 'THE GOLDEN BELL', w: 7,
      kw: ['소식', '반가움'], art: 'bell',
      trait: '반가운 소식을 들고 오는 사람',
      warn: '연락이 엇갈려 하루쯤 늦어질 수 있어요',
      lucky: '미니 벨 오너먼트',
      line: '벨이 울리듯 반가운 소식이 들려와요.' },

    { no: 'V', name: '선물상자', en: 'THE GIFT', w: 7,
      kw: ['마음', '선물'], art: 'gift',
      trait: '작은 것도 예쁘게 포장해 주는 사람',
      warn: '선물에 기대다 서운함이 생길 수 있어요',
      lucky: '미니 선물 상자 세트',
      line: '받기만 하던 마음을 먼저 건네 보세요.' },

    { no: 'VI', name: '별', en: 'THE STAR', w: 9,
      kw: ['희망', '별빛'], art: 'star',
      trait: '멀리서도 눈에 들어오는 사람',
      warn: '기대가 커진 만큼 작은 오해도 커져요',
      lucky: '별 모양 무드등',
      line: '가장 밝게 빛나는 사람이 이미 당신 곁에 있어요.' },

    { no: 'VII', name: '사슴', en: 'THE REINDEER', w: 8,
      kw: ['동행', '충직함'], art: 'deer',
      trait: '오래 곁을 지켜 온 익숙한 사람',
      warn: '익숙함이 무관심으로 보이지 않게 조심해요',
      lucky: '사슴 오너먼트',
      line: '멀리 있던 인연이 다시 가까워지는 시기예요.' },

    { no: 'VIII', name: '눈송이', en: 'THE SNOWFLAKE', w: 5,
      kw: ['정리', '새로움'], art: 'snowflake',
      trait: '한 번 마음을 정하면 흔들리지 않는 사람',
      warn: '지난 일을 다시 꺼내면 싸움이 길어져요',
      lucky: '눈결 패턴 스웨터',
      line: '내려놓아야 새 눈이 쌓이는 법이에요.' },

    { no: 'IX', name: '장미', en: 'THE ROSE', w: 8,
      kw: ['매력', '열정'], art: 'rose',
      trait: '한 번 보면 잊히지 않는 분위기의 사람',
      warn: '질투가 애정의 크기만큼 커지기 쉬워요',
      lucky: '레드 장미 한 송이',
      line: '당신의 매력이 유난히 잘 보이는 크리스마스예요.' },

    { no: 'X', name: '홀리', en: 'THE HOLLY', w: 7,
      kw: ['축복', '인연'], art: 'holly',
      trait: '가족 같은 편안함을 주는 사람',
      warn: '주변 사람의 말에 흔들리지 마세요',
      lucky: '홀리 리스 장식',
      line: '오래된 인연이 축복처럼 다시 이어져요.' },

    { no: 'XI', name: '달', en: 'THE MOON', w: 5,
      kw: ['설렘', '비밀'], art: 'moon',
      trait: '낮보다 밤에 더 잘 통하는 사람',
      warn: '확인하지 않은 추측으로 서운해하지 마세요',
      lucky: '달 모양 스탠드',
      line: '말하지 못한 마음이 달빛처럼 새어 나와요.' },

    { no: 'XII', name: '해', en: 'THE SUN', w: 9,
      kw: ['확신', '활력'], art: 'sun',
      trait: '웃음이 전염되는 밝은 사람',
      warn: '무심한 한마디가 상대에겐 오래 남아요',
      lucky: '골드 포인트 이어링',
      line: '망설이던 관계가 한 걸음 앞으로 나아가요.' },

    { no: 'XIII', name: '산타 모자', en: 'THE SANTA HAT', w: 6,
      kw: ['장난', '웃음'], art: 'santa',
      trait: '같이 있으면 웃음이 끊기지 않는 사람',
      warn: '장난이 지나치면 진심이 묻혀요',
      lucky: '산타 모자 소품',
      line: '가벼운 장난이 관계를 풀어 주는 열쇠가 돼요.' },

    { no: 'XIV', name: '열쇠', en: 'THE KEY', w: 7,
      kw: ['해답', '문'], art: 'key',
      trait: '오래 닫혀 있던 마음을 여는 사람',
      warn: '확신 없이 밀어붙이면 문이 더 굳게 닫혀요',
      lucky: '빈티지 키링',
      line: '물어보지 못했던 한마디가 관계를 열어 줘요.' },

    { no: 'XV', name: '리스', en: 'THE WREATH', w: 8,
      kw: ['완성', '평화'], art: 'wreath',
      trait: '함께 있으면 마음이 정리되는 사람',
      warn: '서로의 시간을 존중하지 않으면 답답해져요',
      lucky: '미니 리스 월장식',
      line: '둘의 관계가 한 바퀴 돌아 제자리를 찾아요.' },

    { no: 'XVI', name: '양말', en: 'THE STOCKING', w: 5,
      kw: ['기대', '깜짝'], art: 'stocking',
      trait: '알고 보면 다정한 사람',
      warn: '서프라이즈가 오해로 보이지 않게 설명해요',
      lucky: '니트 크리스마스 양말',
      line: '기대하지 않았던 자리에서 다정함을 발견해요.' },

    { no: 'XVII', name: '편지', en: 'THE LETTER', w: 7,
      kw: ['연락', '진심'], art: 'letter',
      trait: '문자보다 편지가 어울리는 사람',
      warn: '짧은 답장에 의미를 너무 싣지 마세요',
      lucky: '크리스마스 카드 세트',
      line: '12월 25일, 오래 기다린 연락이 도착할 수 있어요.' },

    { no: 'XVIII', name: '트리', en: 'THE TREE', w: 8,
      kw: ['성장', '키다리'], art: 'tree',
      trait: '보면 볼수록 좋아지는 사람',
      warn: '익숙함에 기대어 표현을 줄이면 서운해져요',
      lucky: '미니 트리 오너먼트',
      line: '천천히 자라난 마음이 이번 겨울에 꽃을 피워요.' },

    { no: 'XIX', name: '천사 날개', en: 'THE WING', w: 6,
      kw: ['보호', '위로'], art: 'wing',
      trait: '힘든 날 조용히 안아 주는 사람',
      warn: '혼자 애쓰지 말고 도움을 요청해요',
      lucky: '천사 날개 오너먼트',
      line: '지친 마음을 알아봐 주는 사람이 곁에 있어요.' },

    { no: 'XX', name: '얼음 심장', en: 'THE ICE HEART', w: 4,
      kw: ['정면돌파', '용기'], art: 'ice',
      trait: '차가워 보이지만 속이 깊은 사람',
      warn: '무뚝뚝한 말투가 상처가 될 수 있어요',
      lucky: '핸드크림 세트',
      line: '얼어붙은 사이를 녹일 한마디가 준비돼 있어요.' },

    { no: 'XXI', name: '별자리', en: 'THE CONSTELLATION', w: 9,
      kw: ['운명', '연결'], art: 'constellation',
      trait: '처음인데 오래된 것 같은 사람',
      warn: '운명이라는 말로 확인을 미루지 마세요',
      lucky: '별자리 목걸이',
      line: '점들이 이어지듯 두 사람의 시간이 연결돼요.' },

    { no: 'XXII', name: '썰매', en: 'THE SLEIGH', w: 7,
      kw: ['질주', '고백'], art: 'sleigh',
      trait: '앞장서서 이끌어 주는 사람',
      warn: '속도를 맞추지 않으면 한쪽만 지쳐요',
      lucky: '따뜻한 핫초코 세트',
      line: '멈춰 있던 관계가 썰매처럼 미끄러지듯 풀려요.' }
  ];

  /* ============================================================
     3. 카드 일러스트 (SVG)
     ============================================================ */
  const GOLD = '#c79a52', GOLD2 = '#b9924f', CREAM = '#fffdf7';
  const DEEP = '#0d3b2e', DEEP2 = '#17624a', BURG = '#8e2530', BURG2 = '#a3303c';
  const ICE = '#8fc3d4';

  const ART = {
    snowman: `
      <ellipse cx="60" cy="146" rx="30" ry="5" fill="${GOLD}" opacity=".28"/>
      <circle cx="60" cy="122" r="25" fill="${CREAM}" stroke="#ddd0b4"/>
      <circle cx="60" cy="87" r="18" fill="${CREAM}" stroke="#ddd0b4"/>
      <circle cx="60" cy="61" r="13" fill="${CREAM}" stroke="#ddd0b4"/>
      <rect x="46" y="45" width="28" height="4" rx="2" fill="${DEEP}"/>
      <rect x="50" y="34" width="20" height="12" rx="2" fill="${BURG}"/>
      <circle cx="56" cy="59" r="1.5" fill="${DEEP}"/><circle cx="64" cy="59" r="1.5" fill="${DEEP}"/>
      <path d="M60 62 l9 3 -9 4z" fill="#e0803a"/>
      <path d="M60 98 l-13 5 3 6 10 -3 10 3 3 -6z" fill="${BURG}"/>
      <circle cx="60" cy="114" r="1.6" fill="${GOLD}"/><circle cx="60" cy="124" r="1.6" fill="${GOLD}"/>
      <path d="M41 100 L28 94" stroke="${BURG}" stroke-width="3" stroke-linecap="round"/>
      <path d="M79 100 L92 94" stroke="${BURG}" stroke-width="3" stroke-linecap="round"/>`,

    candle: `
      <circle cx="60" cy="78" r="26" fill="${GOLD}" opacity=".16"/>
      <path d="M60 54 c9 9 9 16 0 22 -9 -6 -9 -13 0 -22z" fill="#e0803a"/>
      <path d="M60 61 c4 5 4 9 0 12 -4 -3 -4 -7 0 -12z" fill="#ffd89a"/>
      <rect x="52" y="82" width="16" height="44" rx="3" fill="${CREAM}" stroke="#ddd0b4"/>
      <path d="M52 88 q8 4 16 0" stroke="${GOLD}" stroke-width="1.2" fill="none"/>
      <rect x="44" y="126" width="32" height="6" rx="3" fill="${GOLD}"/>
      <ellipse cx="60" cy="136" rx="22" ry="4" fill="${GOLD}" opacity=".3"/>`,

    heart: `
      <path d="M60 122 C 30 102, 30 72, 47 66 C 56 63, 60 72, 60 78 C 60 72, 64 63, 73 66 C 90 72, 90 102, 60 122z" fill="${BURG}"/>
      <path d="M60 122 C 30 102, 30 72, 47 66" fill="none" stroke="${GOLD}" stroke-width="1.6" opacity=".7"/>
      <path d="M44 84 L26 92 M76 84 L94 92" stroke="${GOLD}" stroke-width="2" stroke-linecap="round"/>
      <path d="M40 96 L26 92 L34 104 Z" fill="${GOLD}" opacity=".55"/>
      <path d="M80 96 L94 92 L86 104 Z" fill="${GOLD}" opacity=".55"/>
      <circle cx="60" cy="86" r="3" fill="${CREAM}" opacity=".55"/>`,

    bell: `
      <path d="M60 58 c15 0 23 15 23 32 v14 h-46 v-14 c0 -17 8 -32 23 -32z" fill="${GOLD}"/>
      <path d="M60 58 c-6 0 -10 10 -10 32 v14 h20 v-14 c0 -22 -4 -32 -10 -32z" fill="${GOLD2}" opacity=".45"/>
      <rect x="35" y="102" width="50" height="7" rx="3.5" fill="${GOLD2}"/>
      <rect x="56" y="48" width="8" height="12" rx="4" fill="${GOLD2}"/>
      <circle cx="60" cy="118" r="6" fill="${BURG}"/>
      <path d="M48 68 q6 -4 12 -2" stroke="${CREAM}" stroke-width="1.8" fill="none" opacity=".55"/>`,

    gift: `
      <rect x="32" y="86" width="56" height="44" rx="4" fill="${BURG}"/>
      <rect x="26" y="74" width="68" height="16" rx="4" fill="${BURG2}"/>
      <rect x="55" y="74" width="10" height="56" fill="#e6c88a"/>
      <path d="M60 76 c-11 0 -19 -6 -19 -15 0 -7 11 -9 15 0 2 4 4 9 4 15z" fill="#e6c88a"/>
      <path d="M60 76 c11 0 19 -6 19 -15 0 -7 -11 -9 -15 0 -2 4 -4 9 -4 15z" fill="#e6c88a"/>
      <path d="M26 96 h68" stroke="#000" stroke-opacity=".12"/>
      <path d="M38 100 v26 M82 100 v26" stroke="#000" stroke-opacity=".1"/>`,

    star: `
      <path d="M60 50 l10 27 28 2 -22 18 8 28 -24 -16 -24 16 8 -28 -22 -18 28 -2z" fill="${GOLD}"/>
      <path d="M60 60 l7 19 20 1 -16 13 6 20 -17 -11 -17 11 6 -20 -16 -13 20 -1z" fill="#f6dfb2" opacity=".55"/>
      <circle cx="30" cy="60" r="2" fill="${GOLD}"/>
      <circle cx="92" cy="52" r="2.4" fill="${GOLD}"/>
      <circle cx="88" cy="118" r="1.8" fill="${GOLD}"/>`,

    deer: `
      <g stroke="${GOLD}" stroke-width="2.6" fill="none" stroke-linecap="round">
        <path d="M52 76 C 44 62 40 54 33 47"/>
        <path d="M47 62 l-10 -4"/>
        <path d="M68 76 C 76 62 80 54 87 47"/>
        <path d="M73 62 l10 -4"/>
      </g>
      <path d="M60 98 C 47 98 41 89 41 80 C 41 72 49 67 60 67 C 71 67 79 72 79 80 C 79 89 73 98 60 98z" fill="${BURG}"/>
      <ellipse cx="60" cy="102" rx="10" ry="8" fill="${BURG2}"/>
      <circle cx="52" cy="83" r="2.2" fill="${CREAM}"/><circle cx="68" cy="83" r="2.2" fill="${CREAM}"/>
      <circle cx="60" cy="105" r="2.6" fill="${DEEP}"/>
      <path d="M56 110 q4 3 8 0" stroke="${CREAM}" stroke-width="1.2" fill="none" opacity=".6"/>`,

    snowflake: `
      <g stroke="${ICE}" stroke-width="2.8" stroke-linecap="round" fill="none">
        <path d="M60 52 V126"/><path d="M28 70 L92 108"/><path d="M92 70 L28 108"/>
        <path d="M60 70 l-9 -9 M60 70 l9 -9 M60 100 l-9 9 M60 100 l9 9"/>
        <path d="M45 84 l-11 -1 M75 84 l11 -1 M45 95 l-11 1 M75 95 l11 1"/>
      </g>
      <circle cx="60" cy="89" r="5" fill="${GOLD}"/>
      <circle cx="60" cy="52" r="2.4" fill="${ICE}"/><circle cx="60" cy="126" r="2.4" fill="${ICE}"/>`,

    rose: `
      <path d="M60 108 v26" stroke="${DEEP}" stroke-width="2.6"/>
      <path d="M60 118 c-11 2 -15 -5 -17 -10 9 -4 15 1 17 10z" fill="${DEEP}"/>
      <path d="M60 126 c11 2 15 -5 17 -10 -9 -4 -15 1 -17 10z" fill="${DEEP2}"/>
      <circle cx="60" cy="84" r="23" fill="${BURG}"/>
      <path d="M60 84 c-8 0 -12 -5 -12 -10 s5 -10 12 -10 12 5 12 10" fill="none" stroke="${GOLD}" stroke-width="1.5" opacity=".8"/>
      <path d="M60 92 c7 0 12 4 12 9" fill="none" stroke="${GOLD}" stroke-width="1.5" opacity=".8"/>
      <path d="M60 66 c-6 -2 -9 2 -9 6" fill="none" stroke="${GOLD}" stroke-width="1.5" opacity=".6"/>`,

    holly: `
      <path d="M58 76 C 42 60 24 64 26 80 C 28 95 46 98 58 88z" fill="${DEEP}"/>
      <path d="M62 76 C 78 60 96 64 94 80 C 92 95 74 98 62 88z" fill="${DEEP2}"/>
      <path d="M40 74 l8 6 M34 84 l10 2" stroke="${GOLD}" stroke-width="1.2" opacity=".6"/>
      <path d="M80 74 l-8 6 M86 84 l-10 2" stroke="${GOLD}" stroke-width="1.2" opacity=".6"/>
      <circle cx="50" cy="102" r="7" fill="${BURG}"/>
      <circle cx="70" cy="102" r="7" fill="${BURG2}"/>
      <circle cx="60" cy="114" r="7" fill="${BURG}"/>
      <circle cx="48" cy="100" r="2" fill="${CREAM}" opacity=".5"/>`,

    moon: `
      <path d="M72 56 A 34 34 0 1 0 72 124 A 27 27 0 1 1 72 56 Z" fill="#e6c88a"/>
      <circle cx="34" cy="60" r="2.4" fill="${GOLD}"/>
      <circle cx="90" cy="72" r="1.8" fill="${GOLD}"/>
      <circle cx="86" cy="116" r="2.2" fill="${GOLD}"/>
      <circle cx="40" cy="120" r="1.6" fill="${GOLD}"/>
      <path d="M96 48 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z" fill="${GOLD}"/>`,

    sun: `
      <circle cx="60" cy="90" r="20" fill="#e6c88a"/>
      <circle cx="60" cy="90" r="13" fill="#f6dfb2" opacity=".7"/>
      <g stroke="${GOLD}" stroke-width="3" stroke-linecap="round">
        <path d="M60 58 V44"/><path d="M60 122 V136"/>
        <path d="M28 90 H14"/><path d="M92 90 H106"/>
        <path d="M37 67 L27 57"/><path d="M83 67 L93 57"/>
        <path d="M37 113 L27 123"/><path d="M83 113 L93 123"/>
      </g>`,

    santa: `
      <path d="M28 110 C 32 76 56 50 84 56 C 98 59 102 72 96 80" fill="${BURG}"/>
      <path d="M34 104 C 40 78 60 60 82 62" fill="none" stroke="${BURG2}" stroke-width="3" opacity=".7"/>
      <rect x="24" y="104" width="70" height="16" rx="8" fill="${CREAM}" stroke="#ddd0b4"/>
      <circle cx="98" cy="78" r="9" fill="${CREAM}" stroke="#ddd0b4"/>
      <path d="M46 104 q6 -10 14 -4" stroke="${GOLD}" stroke-width="1.4" fill="none" opacity=".6"/>`,

    key: `
      <circle cx="60" cy="64" r="15" fill="none" stroke="${GOLD}" stroke-width="6"/>
      <circle cx="60" cy="64" r="6" fill="none" stroke="${GOLD}" stroke-width="2" opacity=".6"/>
      <rect x="57" y="78" width="6" height="46" fill="${GOLD}"/>
      <rect x="63" y="104" width="14" height="6" rx="1" fill="${GOLD}"/>
      <rect x="63" y="114" width="10" height="6" rx="1" fill="${GOLD}"/>
      <path d="M48 56 l-4 -5" stroke="${GOLD}" stroke-width="2" stroke-linecap="round"/>`,

    wreath: `
      <circle cx="60" cy="90" r="28" fill="none" stroke="${DEEP}" stroke-width="13"/>
      <circle cx="60" cy="90" r="28" fill="none" stroke="${DEEP2}" stroke-width="8" stroke-dasharray="6 6"/>
      <circle cx="60" cy="90" r="28" fill="none" stroke="${GOLD}" stroke-width="1" opacity=".45"/>
      <circle cx="40" cy="104" r="3.4" fill="${BURG}"/>
      <circle cx="80" cy="104" r="3.4" fill="${BURG}"/>
      <circle cx="60" cy="118" r="3.4" fill="${BURG}"/>
      <circle cx="60" cy="62" r="3.4" fill="${BURG2}"/>
      <path d="M60 122 l-14 -7 2 12z" fill="${BURG2}"/>
      <path d="M60 122 l14 -7 -2 12z" fill="${BURG2}"/>
      <circle cx="60" cy="122" r="4" fill="${GOLD}"/>`,

    stocking: `
      <path d="M46 58 h24 v42 c16 2 22 10 22 18 0 10 -12 15 -27 15 -17 0 -19 -10 -19 -22z" fill="${BURG}"/>
      <path d="M46 58 h24 v10 h-24z" fill="${CREAM}" opacity=".9"/>
      <rect x="43" y="50" width="30" height="11" rx="3" fill="${CREAM}" stroke="#ddd0b4"/>
      <path d="M58 58 v42 c16 2 22 10 22 18 0 10 -12 15 -27 15" fill="none" stroke="${GOLD}" stroke-width="1.2" opacity=".5"/>
      <path d="M68 106 q8 4 6 12" stroke="${GOLD}" stroke-width="1.4" fill="none" opacity=".6"/>
      <circle cx="56" cy="78" r="2" fill="${CREAM}" opacity=".5"/>`,

    letter: `
      <rect x="28" y="66" width="64" height="46" rx="4" fill="${CREAM}" stroke="${GOLD}"/>
      <path d="M29 68 L60 94 L91 68" fill="none" stroke="${GOLD}" stroke-width="1.8"/>
      <path d="M29 110 L50 88 M91 110 L70 88" stroke="${GOLD}" stroke-width="1.2" opacity=".5"/>
      <circle cx="60" cy="95" r="7.5" fill="${BURG}"/>
      <path d="M60 91.5 l1.4 2.6 2.8 .4 -2 2.1 .5 2.9 -2.7 -1.4 -2.7 1.4 .5 -2.9 -2 -2.1 2.8 -.4z" fill="${CREAM}" opacity=".9"/>`,

    tree: `
      <rect x="56" y="118" width="9" height="14" rx="2" fill="#6b4a2a"/>
      <path d="M60 84 L88 124 H32z" fill="${DEEP}"/>
      <path d="M60 66 L82 100 H38z" fill="${DEEP2}"/>
      <path d="M60 50 L78 80 H42z" fill="#1d7a5c"/>
      <circle cx="48" cy="112" r="2" fill="${GOLD}"/><circle cx="72" cy="110" r="2" fill="${GOLD}"/>
      <circle cx="60" cy="98" r="2" fill="${BURG}"/><circle cx="50" cy="92" r="1.8" fill="${BURG2}"/>
      <path d="M60 44 l3 7 8 1 -6 5 2 8 -7 -4 -7 4 2 -8 -6 -5 8 -1z" fill="${GOLD}"/>`,

    wing: `
      <path d="M58 126 C 38 122 24 104 28 78 C 32 54 52 48 58 58 C 48 66 44 78 48 92 C 52 108 56 116 58 126z" fill="${CREAM}" stroke="${GOLD}" stroke-width="1.2"/>
      <g transform="translate(120,0) scale(-1,1)">
        <path d="M58 126 C 38 122 24 104 28 78 C 32 54 52 48 58 58 C 48 66 44 78 48 92 C 52 108 56 116 58 126z" fill="${CREAM}" stroke="${GOLD}" stroke-width="1.2"/>
      </g>
      <path d="M44 78 q10 2 12 12 M50 68 q8 4 9 12" stroke="${GOLD}" stroke-width="1" fill="none" opacity=".6"/>
      <path d="M76 78 q-10 2 -12 12 M70 68 q-8 4 -9 12" stroke="${GOLD}" stroke-width="1" fill="none" opacity=".6"/>
      <circle cx="60" cy="58" r="4" fill="${GOLD}" opacity=".8"/>`,

    ice: `
      <path d="M60 122 C 30 102, 30 74, 47 68 C 56 65, 60 74, 60 80 C 60 74, 64 65, 73 68 C 90 74, 90 102, 60 122z" fill="${ICE}" stroke="#dff1f7" stroke-width="1.4"/>
      <path d="M60 122 L44 86 M60 122 L76 86 M60 80 V122" stroke="#eaf8fc" stroke-width="1.2" opacity=".75"/>
      <path d="M44 86 L60 96 L76 86" stroke="#eaf8fc" stroke-width="1.2" opacity=".55" fill="none"/>
      <circle cx="48" cy="76" r="1.8" fill="#fff" opacity=".8"/>`,

    constellation: `
      <g stroke="${GOLD}" stroke-width="1.2" opacity=".75" fill="none">
        <path d="M30 122 L48 92 L68 100 L82 66 L96 76"/>
        <path d="M48 92 L44 70 L66 58"/>
      </g>
      <circle cx="30" cy="122" r="3.2" fill="${GOLD}"/>
      <circle cx="48" cy="92" r="4.4" fill="#f6dfb2"/>
      <circle cx="68" cy="100" r="3.4" fill="${GOLD}"/>
      <circle cx="82" cy="66" r="5" fill="#f6dfb2"/>
      <circle cx="96" cy="76" r="2.8" fill="${GOLD}"/>
      <circle cx="44" cy="70" r="3" fill="${GOLD}"/>
      <circle cx="66" cy="58" r="2.6" fill="${GOLD}"/>`,

    sleigh: `
      <path d="M30 96 C 38 76 56 72 74 78 L 92 86 C 97 88 96 96 90 98 L 40 102 C 33 102 28 99 30 96z" fill="${BURG}"/>
      <path d="M28 106 C 46 114 76 114 94 100" fill="none" stroke="${GOLD}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M40 96 v-14 h12 v14" fill="none" stroke="${CREAM}" stroke-width="1.4" opacity=".8"/>
      <rect x="52" y="74" width="16" height="14" rx="2" fill="#e6c88a"/>
      <rect x="58" y="74" width="4" height="14" fill="${BURG2}"/>
      <circle cx="84" cy="92" r="2" fill="${CREAM}" opacity=".6"/>
      <path d="M22 88 l-8 -3 M22 96 l-9 0" stroke="${GOLD}" stroke-width="2" stroke-linecap="round" opacity=".7"/>`
  };

  /* ============================================================
     4. 상태
     ============================================================ */
  const state = {
    mode: null,      // 'solo' | 'couple'
    name: '',
    birth: '',
    deck: [],        // 뽑기 전 남은 카드 인덱스
    picked: [],      // 뽑은 카드 인덱스
    res: null,
    blobUrl: null
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    screens: { mode: $('screenMode'), draw: $('screenDraw'), result: $('screenResult') },
    modeBtns: document.querySelectorAll('.mode-btn'),
    optPanel: $('optPanel'),
    nameInput: $('nameInput'),
    birthInput: $('birthInput'),
    nameLabel: $('nameLabel'),
    birthField: $('birthField'),
    startBtn: $('startBtn'),
    drawMode: $('drawMode'),
    deck: $('deck'),
    slots: $('slots'),
    pickCount: $('pickCount'),
    toReceipt: $('toReceiptBtn'),
    resetDraw: $('resetDrawBtn'),
    resTitle: $('resTitle'),
    resSub: $('resSub'),
    scanline: $('scanline'),
    receiptImg: $('receiptImg'),
    receiptWait: $('receiptWait'),
    downloadBtn: $('downloadBtn'),
    summary: $('summary'),
    giftList: $('giftList'),
    giftsDesc: $('giftsDesc'),
    againBtn: $('againBtn')
  };

  /* ============================================================
     5. 유틸
     ============================================================ */
  const ROMAN = null;

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(arr, rnd) { return arr[Math.floor(rnd() * arr.length) % arr.length]; }
  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function todayStr() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function hhmm() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function dotDate(iso) {
    if (!iso) return '';
    return iso.replace(/-/g, '.');
  }

  /* ============================================================
     6. 카드 렌더
     ============================================================ */
  function cardFaceHTML(card) {
    return `<div class="cardface">
      <span class="cardface__no">${card.no}</span>
      <svg class="cardface__art" viewBox="0 0 120 170" aria-hidden="true">${ART[card.art] || ''}</svg>
      <span class="cardface__nm">${card.name}</span>
    </div>`;
  }

  function renderDeck() {
    el.deck.innerHTML = '';
    const m = state.deck.length;
    const spacing = m > 9 ? 23 : m > 5 ? 27 : 32;
    const spread = Math.min(66, m * 5.4);

    state.deck.forEach((idx, i) => {
      const card = CARDS[idx];
      const angle = m > 1 ? -spread / 2 + (spread / (m - 1)) * i : 0;
      const dx = (i - (m - 1) / 2) * spacing;
      const dy = -Math.abs(angle) * 0.42;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tcard';
      b.dataset.idx = String(idx);
      b.style.zIndex = String(i + 1);
      b.style.transform = `translate(${dx}px, ${dy}px) rotate(${angle}deg)`;
      b.setAttribute('aria-label', `타로 카드 ${i + 1} 뽑기`);
      b.innerHTML = `
        <div class="tcard__back"><span class="tcard__star">✦</span></div>
        <div class="tcard__face">
          <span class="tcard__num">${card.no}</span>
          <svg class="tcard__art" viewBox="0 0 120 170" aria-hidden="true">${ART[card.art] || ''}</svg>
          <span class="tcard__name">${card.name}</span>
        </div>`;
      b.addEventListener('click', () => pickCard(idx, b));
      el.deck.appendChild(b);
    });
    el.deck.dataset.count = String(m);
  }

  function pickCard(idx, btn) {
    if (state.picked.length >= 3) return;
    if (state.picked.indexOf(idx) !== -1) return;
    state.picked.push(idx);

    // 덱에서 제거 + 애니메이션
    btn.classList.add('is-taken');
    state.deck = state.deck.filter((v) => v !== idx);

    // 슬롯에 뒤집어 넣기
    const slot = el.slots.children[state.picked.length - 1];
    if (slot) {
      slot.classList.remove('is-empty');
      slot.innerHTML = `
        <div class="pick__inner">
          <div class="pick__back"></div>
          <div class="pick__front" data-face="${idx}">${cardFaceHTML(CARDS[idx])}</div>
        </div>`;
      requestAnimationFrame(() => {
        setTimeout(() => slot.classList.add('is-flipped'), 90);
      });
    }

    el.pickCount.textContent = String(state.picked.length);
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }

    setTimeout(() => {
      if (state.picked.length >= 3) {
        el.deck.style.opacity = '0';
        el.deck.style.pointerEvents = 'none';
        el.toReceipt.hidden = false;
        el.toReceipt.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        renderDeck();
      }
    }, 260);
  }

  /* ============================================================
     7. 결과 계산
     ============================================================ */
  const INITIALS = [
    ['ㄱ', 'ㅅ'], ['ㅇ', 'ㅈ'], ['ㅂ', 'ㅁ'], ['ㅅ', 'ㅎ'], ['ㅈ', 'ㅇ'], ['ㅎ', 'ㅅ'],
    ['ㄴ', 'ㅈ'], ['ㅇ', 'ㅅ'], ['ㅋ', 'ㅎ'], ['ㅁ', 'ㅈ'], ['ㅈ', 'ㅂ'], ['ㅅ', 'ㅇ'],
    ['ㄱ', 'ㅎ'], ['ㄷ', 'ㅇ'], ['ㅂ', 'ㅅ'], ['ㅇ', 'ㅎ'], ['ㅊ', 'ㅈ'], ['ㄱ', 'ㅈ']
  ];
  const TYPE_POOL = [
    '조용하지만 오래 곁에 남는 사람', '웃음이 많은 밝은 사람', '말보다 행동이 앞서는 사람',
    '취향이 잘 맞는 사람', '나보다 나를 더 잘 아는 사람', '한 번 마음을 주면 변하지 않는 사람'
  ];
  const SOLO_DATE_POOL = [
    '25일 저녁, 모르는 번호의 문자를 조심해서 열어 보세요.',
    '크리스마스 이브 밤 10시 전후가 골든타임이에요.',
    '카톡 "읽음" 표시가 하루 늦게 뜰 수 있어요. 초조해하지 마세요.',
    '오래된 대화방을 한 번 열어 보면 흐름이 보여요.',
    '약속 장소에서 우연히 마주칠 확률이 높아요.'
  ];
  const SOLO_ACTION_POOL = [
    '먼저 인사하는 쪽이 이번엔 당신이에요.',
    '사진 한 장, 짧은 안부 한 줄이면 충분해요.',
    '나가는 길에 따뜻한 음료 한 잔을 들고 가 보세요.',
    '오늘은 답장을 반나절 미뤄 두세요. 상대가 먼저 움직여요.',
    '크리스마스 장식이 보이는 카페에 앉아 보세요.'
  ];
  const COUPLE_COMMENT_POOL = [
    '둘 다 표현이 서툴러서 마음이 늦게 도착해요. 먼저 말해 보세요.',
    '같이 무언가를 만드는 시간이 관계를 단단하게 해요.',
    '사소한 약속을 지키는 것이 이번 크리스마스 최고의 이벤트예요.',
    '서로 다른 속도를 인정하면 고민의 절반이 사라져요.',
    '사진 찍는 걸 잊지 마세요. 이번 겨울은 오래 기억될 거예요.'
  ];
  const COUPLE_ITEM_POOL = [
    '빨간 리본 포인트 소품', '커플 니트 장갑', '미니 크리스마스 트리',
    '따뜻한 핫초코 세트', '즉석카메라 필름', '별 모양 무드등'
  ];

  function buildResult() {
    const seedStr = [
      state.mode, state.name, state.birth, todayStr(),
      state.picked.join('-')
    ].join('|');
    const rnd = mulberry32(hash(seedStr));

    const cards = state.picked.map((i) => CARDS[i]);
    const score = cards.reduce((s, c) => s + c.w, 0);       // 12 ~ 27
    const minS = 9, maxS = 27;
    const ratio = Math.max(0, Math.min(1, (score - minS) / (maxS - minS)));

    const pct = state.mode === 'solo'
      ? 52 + Math.round(ratio * 45)      // 52 ~ 97
      : 58 + Math.round(ratio * 41);     // 58 ~ 99

    const kws = [];
    cards.forEach((c) => c.kw.forEach((k) => { if (kws.indexOf(k) === -1) kws.push(k); }));
    const keywords = kws.slice(0, 3);

    const ini = pick(INITIALS, rnd);
    const typeLine = pick(TYPE_POOL, rnd);

    const now = new Date();
    const serial = `${String(now.getMonth() + 1)}${String(now.getDate())}-1225-${String(
      1000 + Math.floor(rnd() * 8999))}`;

    const res = {
      mode: state.mode,
      name: state.name || '',
      birth: state.birth || '',
      pct,
      cards,
      keywords,
      initial: `${ini[0]} · ${ini[1]}`,
      typeLine,
      serial,
      dateLine: '2026.12.25 (금)',
      time: hhmm(),
      comment: '',
      warning: '',
      lucky: ''
    };

    if (state.mode === 'solo') {
      res.trait = `${cards[0].trait}, ${typeLine}`;
      res.comment = `${cards[0].line} ${pick(SOLO_DATE_POOL, rnd)} ${pick(SOLO_ACTION_POOL, rnd)}`;
    } else {
      res.warning = `${cards[1].warn}`;
      res.lucky = cards[2].lucky || pick(COUPLE_ITEM_POOL, rnd);
      res.comment = `${cards[0].line} ${pick(COUPLE_COMMENT_POOL, rnd)}`;
    }
    return res;
  }

  /* ============================================================
     8. 영수증 캔버스 렌더
     ============================================================ */
  const RC = {
    W: 720, PAD: 56, S: 2,
    paper: '#f7f0e0', ink: '#22231d', ink2: '#6f6858',
    gold: '#b9924f', goldLt: '#d9b579', burg: '#8e2530', deep: '#0d3b2e'
  };
  const FONT = {
    mono: '"Courier New", "D2Coding", ui-monospace, monospace',
    sans: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Noto Sans KR", "Malgun Gothic", sans-serif',
    serif: 'Georgia, "Times New Roman", serif'
  };

  function spaced(ctx, text, cx, y, gap) {
    const chars = text.split('');
    let total = 0;
    chars.forEach((c) => { total += ctx.measureText(c).width + gap; });
    total -= gap;
    let x = cx - total / 2;
    chars.forEach((c) => {
      ctx.fillText(c, x, y);
      x += ctx.measureText(c).width + gap;
    });
    return total;
  }

  function wrapLines(ctx, text, maxW) {
    const out = [];
    let line = '';
    const tokens = text.split(' ');
    tokens.forEach((tok) => {
      const test = line ? line + ' ' + tok : tok;
      if (ctx.measureText(test).width <= maxW) {
        line = test;
      } else {
        if (line) out.push(line);
        // 한 단어가 너무 길면 글자 단위로
        if (ctx.measureText(tok).width > maxW) {
          let buf = '';
          for (const ch of tok) {
            if (ctx.measureText(buf + ch).width > maxW) { out.push(buf); buf = ch; }
            else buf += ch;
          }
          line = buf;
        } else {
          line = tok;
        }
      }
    });
    if (line) out.push(line);
    return out;
  }

  function zigzagPath(ctx, W, H, teeth, amp) {
    const p = new Path2D();
    const step = teeth;
    p.moveTo(0, amp);
    for (let x = 0; x <= W; x += step) {
      p.lineTo(x + step / 2, 0);
      p.lineTo(x + step, amp);
    }
    p.lineTo(W, H - amp);
    for (let x = W; x >= 0; x -= step) {
      p.lineTo(x - step / 2, H);
      p.lineTo(x - step, H - amp);
    }
    p.closePath();
    return p;
  }

  function renderReceipt(res) {
    const W = RC.W, PAD = RC.PAD, S = RC.S;
    const maxW = W - PAD * 2;

    // 1) 내용을 넉넉한 캔버스에 먼저 그린다
    const A = document.createElement('canvas');
    A.width = W * S; A.height = 4200 * S;
    const c = A.getContext('2d');
    c.scale(S, S);
    c.textBaseline = 'alphabetic';

    let y = 96;

    // 헤더
    c.fillStyle = RC.gold;
    c.font = `700 19px ${FONT.mono}`;
    spaced(c, '✦  X M A S   D E S T I N Y  ✦', W / 2, y, 0.5);
    y += 46;

    c.fillStyle = RC.ink;
    c.font = `800 34px ${FONT.sans}`;
    c.textAlign = 'center';
    c.fillText('크리스마스 운명 영수증', W / 2, y);
    c.textAlign = 'left';
    y += 28;

    c.fillStyle = RC.ink2;
    c.font = `500 13px ${FONT.mono}`;
    spaced(c, '3-SECOND TAROT SCAN · 2026', W / 2, y, 2.4);
    y += 30;

    // 이중 실선
    c.strokeStyle = RC.ink; c.lineWidth = 2;
    c.beginPath(); c.moveTo(PAD, y); c.lineTo(W - PAD, y); c.stroke();
    c.lineWidth = 1;
    c.beginPath(); c.moveTo(PAD, y + 5); c.lineTo(W - PAD, y + 5); c.stroke();
    y += 34;

    // 메타 정보
    const metaRows = [
      ['NO.', res.serial],
      ['DATE', res.dateLine],
      ['TIME', res.time],
      ['MODE', res.mode === 'solo' ? 'SOLO / 솔로' : 'COUPLE / 커플'],
      ['NAME', res.name || '익명의 주인공']
    ];
    if (res.birth) metaRows.push(['BIRTH', dotDate(res.birth)]);
    c.font = `500 15px ${FONT.mono}`;
    metaRows.forEach(([k, v]) => {
      c.fillStyle = RC.ink2;
      c.fillText(k, PAD, y);
      c.fillStyle = RC.ink;
      c.textAlign = 'right';
      c.font = `700 15px ${FONT.mono}`;
      c.fillText(v, W - PAD, y);
      c.textAlign = 'left';
      c.font = `500 15px ${FONT.mono}`;
      y += 27;
    });

    // 점선
    y += 6;
    c.save();
    c.setLineDash([5, 6]); c.strokeStyle = RC.ink2; c.lineWidth = 1;
    c.beginPath(); c.moveTo(PAD, y); c.lineTo(W - PAD, y); c.stroke();
    c.restore();
    y += 38;

    // 뽑은 카드
    c.fillStyle = RC.gold;
    c.font = `700 13px ${FONT.mono}`;
    spaced(c, 'D R A W N   C A R D S', W / 2, y, 0.6);
    y += 34;

    res.cards.forEach((card, i) => {
      c.fillStyle = RC.gold;
      c.font = `700 14px ${FONT.mono}`;
      c.fillText(card.no, PAD, y);

      c.fillStyle = RC.ink;
      c.font = `800 21px ${FONT.sans}`;
      c.fillText(card.name, PAD + 58, y);

      c.fillStyle = RC.ink2;
      c.font = `500 14px ${FONT.sans}`;
      c.textAlign = 'right';
      c.fillText(card.kw.join(' · '), W - PAD, y);
      c.textAlign = 'left';

      y += 34;
      if (i < res.cards.length - 1) {
        c.strokeStyle = 'rgba(34,35,29,.14)';
        c.beginPath(); c.moveTo(PAD, y - 12); c.lineTo(W - PAD, y - 12); c.stroke();
      }
    });

    // 굵은 구분선
    y += 4;
    c.strokeStyle = RC.ink; c.lineWidth = 3;
    c.beginPath(); c.moveTo(PAD, y); c.lineTo(W - PAD, y); c.stroke();
    c.lineWidth = 1;
    y += 44;

    // 메인 수치
    c.textAlign = 'center';
    c.fillStyle = RC.ink2;
    c.font = `700 17px ${FONT.sans}`;
    c.fillText(res.mode === 'solo' ? '12월 25일 전 연락 올 확률' : '이번 크리스마스 애정도', W / 2, y);
    y += 22;

    c.fillStyle = RC.burg;
    c.font = `800 118px ${FONT.sans}`;
    const pctTxt = `${res.pct}%`;
    c.fillText(pctTxt, W / 2, y + 100);
    y += 130;

    // 퍼센트 밑 골드 라인
    const lw = 200;
    c.strokeStyle = RC.goldLt; c.lineWidth = 2;
    c.beginPath(); c.moveTo(W / 2 - lw / 2, y); c.lineTo(W / 2 + lw / 2, y); c.stroke();
    y += 40;

    // 키워드
    c.fillStyle = RC.ink2;
    c.font = `600 14px ${FONT.mono}`;
    c.fillText('KEYWORDS', W / 2, y);
    y += 26;
    c.fillStyle = RC.deep;
    c.font = `800 22px ${FONT.sans}`;
    c.fillText(res.keywords.join('   /   '), W / 2, y);
    y += 40;

    // 초성 or 럭키아이템
    if (res.mode === 'solo') {
      c.fillStyle = RC.ink2;
      c.font = `600 14px ${FONT.mono}`;
      c.fillText('인연의 초성', W / 2, y);
      y += 30;
      c.fillStyle = RC.gold;
      c.font = `800 30px ${FONT.sans}`;
      c.fillText(res.initial, W / 2, y);
      y += 34;
      c.fillStyle = RC.ink;
      c.font = `600 17px ${FONT.sans}`;
      const tl = wrapLines(c, res.trait, maxW);
      tl.forEach((ln) => { c.fillText(ln, W / 2, y); y += 26; });
      y += 10;
    } else {
      c.fillStyle = RC.ink2;
      c.font = `600 14px ${FONT.mono}`;
      c.fillText('럭키 아이템', W / 2, y);
      y += 30;
      c.fillStyle = RC.deep;
      c.font = `800 24px ${FONT.sans}`;
      c.fillText(res.lucky, W / 2, y);
      y += 40;

      // 싸움 주의보 박스
      c.textAlign = 'left';
      const bw = maxW - 10;
      c.font = `600 16px ${FONT.sans}`;
      const wl = wrapLines(c, res.warning, bw - 44);
      const bh = 44 + wl.length * 26;
      c.fillStyle = 'rgba(142,37,48,.06)';
      c.fillRect(PAD + 5, y, bw, bh);
      c.strokeStyle = 'rgba(142,37,48,.35)';
      c.lineWidth = 1;
      c.strokeRect(PAD + 5, y, bw, bh);
      c.fillStyle = RC.burg;
      c.font = `800 12px ${FONT.mono}`;
      c.fillText('⚠ 싸움 주의보', PAD + 20, y + 26);
      c.fillStyle = RC.ink;
      c.font = `600 16px ${FONT.sans}`;
      wl.forEach((ln, i) => c.fillText(ln, PAD + 20, y + 52 + i * 26));
      y += bh + 26;
      c.textAlign = 'center';
    }

    // 코멘트 박스
    c.textAlign = 'center';
    c.fillStyle = RC.ink2;
    c.font = `700 12px ${FONT.mono}`;
    c.fillText(res.mode === 'solo' ? 'CHRISTMAS COMMENT' : 'DATE COMMENT', W / 2, y);
    y += 30;
    c.fillStyle = RC.ink;
    c.font = `600 18px ${FONT.sans}`;
    const cl = wrapLines(c, res.comment, maxW - 20);
    cl.forEach((ln) => { c.fillText(ln, W / 2, y); y += 30; });
    y += 14;

    // 점선
    c.save();
    c.setLineDash([5, 6]); c.strokeStyle = RC.ink2;
    c.beginPath(); c.moveTo(PAD, y); c.lineTo(W - PAD, y); c.stroke();
    c.restore();
    y += 34;

    // 합계 줄 (영수증 개그)
    c.textAlign = 'left';
    c.fillStyle = RC.ink2;
    c.font = `500 15px ${FONT.mono}`;
    c.fillText('TOTAL', PAD, y);
    c.fillStyle = RC.ink;
    c.font = `700 19px ${FONT.sans}`;
    c.textAlign = 'right';
    c.fillText(res.mode === 'solo' ? '설렘 1건  ₩ 0' : '사랑 1건  ₩ 0', W - PAD, y);
    y += 26;
    c.textAlign = 'left';
    c.fillStyle = RC.ink2;
    c.font = `500 13px ${FONT.mono}`;
    c.fillText('PAYMENT', PAD, y);
    c.textAlign = 'right';
    c.fillText('CARD ✦ MERRY', W - PAD, y);
    y += 34;
    c.textAlign = 'left';

    // 바코드
    const bcH = 64, bcW = maxW - 40, bx = PAD + 20;
    let x = bx;
    c.fillStyle = RC.ink;
    let bi = 0;
    while (x < bx + bcW) {
      const w = [2, 3, 5, 1][bi % 4];
      if (bi % 7 !== 5) c.fillRect(x, y, w, bcH);
      x += w + [2, 3, 2, 4][(bi * 3) % 4];
      bi++;
    }
    y += bcH + 20;
    c.fillStyle = RC.ink2;
    c.font = `500 13px ${FONT.mono}`;
    c.textAlign = 'center';
    spaced(c, res.serial, W / 2, y, 3);
    y += 34;

    c.fillStyle = RC.gold;
    c.font = `700 16px ${FONT.mono}`;
    spaced(c, 'M E R R Y   C H R I S T M A S', W / 2, y, 0.8);
    y += 26;
    c.fillStyle = RC.ink2;
    c.font = `500 12px ${FONT.sans}`;
    c.fillText('재미로 보는 타로입니다 · 진짜 운명은 직접 만나서 ✦', W / 2, y);
    y += 24;
    c.textAlign = 'left';

    // 2) 최종 캔버스: 종이 + 톱니 테두리 + 내용
    const contentBottom = y + 30;
    const H = Math.ceil(contentBottom + 14);

    const out = document.createElement('canvas');
    out.width = W * S; out.height = H * S;
    const o = out.getContext('2d');
    o.scale(S, S);

    const paper = zigzagPath(o, W, H, 18, 9);
    o.fillStyle = RC.paper;
    o.fill(paper);

    // 종이 질감 (아주 얕은 세로 줄)
    o.save();
    o.clip(paper);
    o.globalAlpha = 0.5;
    for (let i = 0; i < H; i += 4) {
      o.fillStyle = i % 8 === 0 ? 'rgba(0,0,0,.012)' : 'rgba(255,255,255,.10)';
      o.fillRect(0, i, W, 2);
    }
    o.restore();

    o.save();
    o.clip(paper);
    o.drawImage(A, 0, 0, W * S, contentBottom * S, 0, 0, W, contentBottom);
    o.restore();

    // 톱니 테두리 선
    o.strokeStyle = 'rgba(34,35,29,.10)';
    o.lineWidth = 1;
    o.stroke(paper);

    return out;
  }

  /* ============================================================
     9. 결과 화면
     ============================================================ */
  function showScreen(key) {
    Object.keys(el.screens).forEach((k) => {
      el.screens[k].classList.toggle('is-active', k === key);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function summaryHTML(res) {
    const head = res.mode === 'solo'
      ? `<div class="sum__hero">
           <span class="sum__hero-lb">12월 25일 전 연락 올 확률</span>
           <span class="sum__hero-n">${res.pct}<em>%</em></span>
           <span class="sum__hero-sub">인연의 초성 <b>${res.initial}</b> · ${res.keywords.join(' · ')}</span>
         </div>`
      : `<div class="sum__hero">
           <span class="sum__hero-lb">이번 크리스마스 애정도</span>
           <span class="sum__hero-n">${res.pct}<em>%</em></span>
           <span class="sum__hero-sub">럭키 아이템 <b>${res.lucky}</b> · ${res.keywords.join(' · ')}</span>
         </div>`;

    const rows = res.cards.map((c) => `
      <div class="sum__row">
        <span class="sum__ico">
          <svg viewBox="0 0 120 170" aria-hidden="true">${ART[c.art]}</svg>
        </span>
        <span class="sum__txt">
          <span class="sum__nm">${c.name}</span>
          <span class="sum__kw">${c.kw.join(' · ')}</span>
        </span>
        <span class="sum__no">${c.no}</span>
      </div>`).join('');

    const detail = res.mode === 'solo'
      ? `<p class="sum__dt">${res.trait}</p>`
      : `<p class="sum__dt"><b>싸움 주의보</b> ${res.warning}</p>`;

    return head + detail + rows;
  }

  function renderGifts(mode) {
    const items = COUPANG_ITEMS.filter((i) => i.mode === mode);
    el.giftList.innerHTML = items.map((it) => {
      const href = it.url || `https://www.coupang.com/np/search?q=${encodeURIComponent(it.q || it.name)}`;
      return `<li>
        <a class="gift" href="${href}" target="_blank" rel="noopener noreferrer sponsored">
          <span class="gift__em">${it.em}</span>
          <span class="gift__tx">
            <span class="gift__nm">${it.name}</span>
            <span class="gift__pg">${it.desc}</span>
          </span>
          <span class="gift__go">보기 →</span>
        </a>
      </li>`;
    }).join('');
  }

  function showResult() {
    const res = buildResult();
    state.res = res;

    el.resTitle.textContent = res.mode === 'solo'
      ? '당신의 크리스마스 연락운'
      : '두 사람의 크리스마스 궁합';
    el.resSub.textContent = '영수증을 길게 눌러 저장하거나, 아래 버튼으로 내려받으세요.';

    el.summary.innerHTML = summaryHTML(res);
    renderGifts(res.mode);

    showScreen('result');

    // 영수증 렌더
    el.receiptImg.hidden = true;
    el.receiptWait.hidden = false;
    el.receiptWait.textContent = '영수증 인쇄 중…';
    el.scanline.classList.remove('is-off');

    const finish = () => {
      try {
        const canvas = renderReceipt(res);
        canvas.toBlob((blob) => {
          if (!blob) { el.receiptWait.textContent = '영수증을 만들지 못했어요. 다시 시도해 주세요.'; return; }
          if (state.blobUrl) URL.revokeObjectURL(state.blobUrl);
          state.blobUrl = URL.createObjectURL(blob);
          el.receiptImg.onload = () => {
            el.receiptImg.hidden = false;
            el.receiptWait.hidden = true;
            el.scanline.classList.add('is-off');
          };
          el.receiptImg.src = state.blobUrl;
          el.receiptImg.dataset.filename = `xmas-receipt-${res.mode}-${res.pct}.png`;
          el.downloadBtn.disabled = false;
        }, 'image/png');
      } catch (e) {
        console.error('[receipt] render failed', e);
        el.receiptWait.textContent = '영수증을 만들지 못했어요. 다시 시도해 주세요.';
      }
    };

    setTimeout(finish, 620);
  }

  /* ============================================================
     10. 이벤트
     ============================================================ */
  function setMode(mode) {
    state.mode = mode;
    el.modeBtns.forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    el.optPanel.hidden = false;
    el.nameLabel.firstChild.nodeValue = mode === 'solo' ? '닉네임 ' : '내 이름 ';
    el.startBtn.disabled = false;
    el.startBtn.textContent = mode === 'solo' ? '솔로 타로 스캔 시작 ✦' : '커플 타로 스캔 시작 ✦';
  }

  el.modeBtns.forEach((b) => {
    b.addEventListener('click', () => setMode(b.dataset.mode));
  });

  el.startBtn.addEventListener('click', () => {
    if (!state.mode) return;
    state.name = (el.nameInput.value || '').trim().slice(0, 12);
    state.birth = el.birthInput.value || '';
    startDraw();
  });

  function startDraw() {
    const seed = hash([state.mode, state.name, state.birth, String(Date.now())].join('|'));
    const rnd = mulberry32(seed);
    const all = CARDS.map((_, i) => i);
    state.deck = shuffle(all, rnd).slice(0, 13);
    state.picked = [];

    el.drawMode.textContent = state.mode === 'solo' ? 'SOLO SCAN' : 'COUPLE SCAN';
    el.pickCount.textContent = '0';
    el.toReceipt.hidden = true;
    el.deck.style.opacity = '1';
    el.deck.style.pointerEvents = '';
    [...el.slots.children].forEach((s, i) => {
      s.className = 'pick is-empty';
      s.innerHTML = `<span class="pick__ph">${i + 1}</span>`;
    });
    renderDeck();
    showScreen('draw');
  }

  el.resetDraw.addEventListener('click', () => {
    if (state.picked.length === 0) { startDraw(); return; }
    startDraw();
  });

  el.toReceipt.addEventListener('click', () => {
    if (state.picked.length < 3) return;
    showResult();
  });

  el.downloadBtn.addEventListener('click', () => {
    if (!state.blobUrl) return;
    const a = document.createElement('a');
    a.href = state.blobUrl;
    a.download = el.receiptImg.dataset.filename || 'xmas-receipt.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  el.againBtn.addEventListener('click', () => {
    state.picked = [];
    state.res = null;
    showScreen('mode');
  });

  /* ============================================================
     11. 배경 별
     ============================================================ */
  (function stars() {
    const box = $('stars');
    if (!box) return;
    const n = 42;
    let html = '';
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 100, y = Math.random() * 100;
      const d = (Math.random() * 4 + 2).toFixed(1);
      const delay = (Math.random() * 4).toFixed(1);
      const s = Math.random() > 0.86 ? 3 : 2;
      html += `<i style="left:${x}%;top:${y}%;width:${s}px;height:${s}px;animation-duration:${d}s;animation-delay:${delay}s"></i>`;
    }
    box.innerHTML = html;
  })();

  /* 디버그/검증용 (콘솔 확인) */
  window.__xmasReceipt = { state, buildResult, renderReceipt, COUPANG_ITEMS };
})();

#!/usr/bin/env node
'use strict';

/**
 * 네이버 블로그 임시저장 자동화 (스켈레톤)
 * ────────────────────────────────────────────
 * 왜 스켈레톤인가: 네이버 에디터의 DOM 은 예고 없이 바뀌고, 로그인·해외 IP 차단은
 * 사람이 한 번 풀어야 한다. 그래서 "사람이 쓰는 속도로, 실패하면 스크린샷을 남기고 멈추는"
 * 안전한 기본형만 만들어 두고, 셀렉터는 아래 SEL 한 곳에서 고칠 수 있게 했다.
 *
 * 사용 예
 *   # 1) 무엇을 할지 먼저 확인 (브라우저 안 띄움, 로그인 불필요)
 *   node scripts/naver-blog-draft.js --body-file drafts/blog-주제.md --dry-run
 *
 *   # 2) 처음 한 번은 화면을 띄워 로그인 (프로필에 세션 저장)
 *   node scripts/naver-blog-draft.js --blog-id 내아이디 --body-file drafts/blog-주제.md --headful
 *
 *   # 3) 이후에는 창 없이 임시저장
 *   node scripts/naver-blog-draft.js --blog-id 내아이디 --body-file drafts/blog-주제.md
 *
 * 준비물
 *   npm i playwright && npx playwright install chromium
 *
 * ⚠️ 해외 IP 차단
 *   네이버는 해외 IP 로그인/글쓰기를 막는 경우가 있다(NID 로그인 화면으로 튕기거나
 *   "비정상적인 접근" 안내). 이 스크립트는 그 상황을 감지하면 안내를 출력하고 종료한다.
 *   집 PC(국내 IP)에서 실행하거나, 해외 서버라면 VPN·Tailscale 등으로 국내 회선을 쓰는 편이 낫다.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const SEL = {
  // 네이버 블로그 글쓰기 (스마트에디터 ONE / SE3)
  editorFrame: 'iframe#mainFrame, iframe#se3_iframe',
  title: '.se-title-text .se-text-paragraph, .se-title-text, .se-documentTitle .se-text-paragraph',
  body: '.se-main-container .se-component-content .se-text-paragraph, .se-component-content',
  imageInput: 'input[type="file"][accept*="image"], input[type="file"]',
  saveButton: '.se-save-btn, button[class*="save"], button:has-text("저장")',
  saveMenuDraft: 'button:has-text("임시저장"), li:has-text("임시저장"), a:has-text("임시저장")',
  titlePlaceholder: '.se-title-text .se-placeholder, .se-documentTitle .se-placeholder',
};

function parseArgs(argv) {
  const args = { images: [], headful: false, dryRun: false, keepOpen: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--blog-id') args.blogId = next();
    else if (a === '--title') args.title = next();
    else if (a === '--body-file') args.bodyFile = next();
    else if (a === '--images') args.images = String(next() || '').split(',').filter(Boolean);
    else if (a === '--profile') args.profile = next();
    else if (a === '--out-dir') args.outDir = next();
    else if (a === '--headful') args.headful = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--keep-open') args.keepOpen = true;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const humanPause = (min = 60, max = 160) => sleep(min + Math.floor(Math.random() * (max - min)));

/** 마크다운 → 네이버 에디터에 넣을 평문 문단 배열 */
function markdownToParagraphs(md) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  for (const raw of lines) {
    let line = raw;
    if (/^```/.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (/^\s*$/.test(line)) continue;
    if (/^\s*\|/.test(line)) continue; // 표는 본문에서 제외
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) continue;

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      out.push({ type: 'heading', text: heading[2].trim() });
      continue;
    }
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    if (bullet) {
      out.push({ type: 'text', text: `• ${stripInline(bullet[1])}` });
      continue;
    }
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (numbered) {
      out.push({ type: 'text', text: stripInline(line.trim()) });
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      out.push({ type: 'text', text: stripInline(line.replace(/^\s*>\s?/, '')) });
      continue;
    }
    const image = line.match(/^!\[([^\]]*)\]\(([^)]+)\)/);
    if (image) {
      out.push({ type: 'image', text: image[1] || '', src: image[2] });
      continue;
    }
    if (/^해시태그\s*:/.test(line)) {
      out.push({ type: 'tags', text: line.replace(/^해시태그\s*:\s*/, '').trim() });
      continue;
    }
    out.push({ type: 'text', text: stripInline(line.trim()) });
  }
  return out;
}

function stripInline(s) {
  return String(s)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1$2')
    .trim();
}

function pickTitle(paragraphs, fallback) {
  if (fallback) return fallback;
  const h1 = paragraphs.find((p) => p.type === 'heading');
  if (h1) return h1.text;
  const first = paragraphs.find((p) => p.type === 'text');
  return (first ? first.text : '제목 없음').slice(0, 60);
}

function printPlan({ blogId, title, blocks, images, targetUrl, dryRun }) {
  const textCount = blocks.filter((b) => b.type === 'text' || b.type === 'heading').length;
  const lines = [
    '',
    '── 네이버 블로그 임시저장 계획 ─────────────────────',
    `  블로그 ID : ${blogId || '(미지정 — --blog-id 필요)'}`,
    `  글쓰기 URL: ${targetUrl || '(블로그 ID 없음)'}`,
    `  제목      : ${title}`,
    `  본문      : 문단 ${textCount}개 / 이미지 ${images.length}장`,
    `  프로필    : ${path.join(os.homedir(), '.my-pickle-server', 'naver-profile')}`,
    `  모드      : ${dryRun ? '미리보기(dry-run) — 브라우저를 열지 않습니다' : '실행'}`,
    '',
    '  본문 미리보기(앞 300자):',
    `  ${blocks.filter((b) => b.text).map((b) => b.text).join(' ').slice(0, 300)}…`,
    '',
    '  ⚠️ 해외 IP 차단: 네이버는 해외 IP 로그인·글쓰기를 막을 수 있습니다.',
    '     집 PC(국내 회선)에서 실행하거나, 첫 로그인은 --headful 로 직접 하세요.',
    '─────────────────────────────────────────────────',
    '',
  ];
  console.log(lines.join('\n'));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      [
        '사용법: node scripts/naver-blog-draft.js --blog-id ID --body-file drafts/x.md [옵션]',
        '',
        '  --blog-id   네이버 블로그 아이디 (예: naver_id)',
        '  --title     제목 직접 지정 (없으면 본문 첫 제목 사용)',
        '  --body-file 초안 마크다운 경로',
        '  --images    첨부 이미지 경로들 (쉼표 구분)',
        '  --headful   브라우저 창을 띄움 (첫 로그인용)',
        '  --dry-run   계획만 출력하고 종료',
        '  --keep-open 저장 후 브라우저를 닫지 않음',
        '  --profile   로그인 프로필 경로 (기본 ~/.my-pickle-server/naver-profile)',
        '',
      ].join('\n')
    );
    return 0;
  }

  if (!args.bodyFile) {
    console.error('✖ --body-file 이 필요합니다. (예: --body-file drafts/blog-주제.md)');
    return 2;
  }
  const bodyPath = path.resolve(args.bodyFile);
  if (!fs.existsSync(bodyPath)) {
    console.error(`✖ 초안 파일이 없습니다: ${bodyPath}`);
    return 2;
  }

  const markdown = fs.readFileSync(bodyPath, 'utf8');
  const blocks = markdownToParagraphs(markdown);
  const title = pickTitle(blocks, args.title);
  const blogId = args.blogId || '';
  const targetUrl = blogId ? `https://blog.naver.com/${blogId}/postwrite` : '';
  const images = args.images.map((p) => path.resolve(p)).filter((p) => fs.existsSync(p));
  const outDir = path.resolve(args.outDir || path.join('out'));
  if (!args.dryRun) fs.mkdirSync(outDir, { recursive: true });

  printPlan({ blogId, title, blocks, images, targetUrl, dryRun: args.dryRun });
  if (args.dryRun) {
    console.log('✅ 미리보기 완료. 실제 실행은 --dry-run 을 빼고 다시 실행하세요.');
    return 0;
  }
  if (!blogId) {
    console.error('✖ 실제 실행에는 --blog-id 가 필요합니다.');
    return 2;
  }

  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error(
      [
        '✖ playwright 가 설치되어 있지 않습니다.',
        '    npm i playwright',
        '    npx playwright install chromium',
        '  (서버 UI의 자동화 탭에서 실행할 때도 같은 준비가 필요합니다)',
      ].join('\n')
    );
    return 2;
  }

  const profileDir = path.resolve(args.profile || path.join(os.homedir(), '.my-pickle-server', 'naver-profile'));
  fs.mkdirSync(profileDir, { recursive: true });

  const context = await chromium.launchPersistentContext(profileDir, {
    headless: !args.headful,
    viewport: { width: 1280, height: 900 },
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    slowMo: 40,
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const page = context.pages()[0] || (await context.newPage());
  const shot = async (name) => {
    const file = path.join(outDir, `naver-${name}-${Date.now()}.png`);
    try {
      await page.screenshot({ path: file, fullPage: false });
      console.log(`  📸 ${file}`);
    } catch {
      /* 무시 */
    }
  };

  try {
    console.log('→ 블로그 글쓰기 페이지로 이동');
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await humanPause(1200, 2200);

    const url = page.url();
    if (/nid\.naver\.com/.test(url)) {
      await shot('login-required');
      console.error(
        [
          '',
          '✖ 로그인이 필요합니다 (또는 해외 IP 로 차단되었습니다).',
          '  1) 이 명령을 --headful 로 한 번 실행해 브라우저에서 직접 로그인하세요.',
          '     프로필에 세션이 저장되어 다음부터는 창 없이 동작합니다.',
          '  2) 해외 서버에서 돌린다면 국내 회선(VPN/Tailscale)을 거쳐 접속하세요.',
          '     네이버는 해외 IP 로그인을 "비정상 접근"으로 막는 경우가 있습니다.',
          '  3) 2단계 인증/기기 등록이 걸려 있으면 해제하거나, 등록된 기기에서 실행하세요.',
          '',
        ].join('\n')
      );
      return 3;
    }

    // 에디터는 iframe 안에 있을 수 있다 (SE3 / 스마트에디터 ONE)
    let frame = page;
    for (const sel of SEL.editorFrame.split(',').map((s) => s.trim())) {
      const handle = await page.$(sel).catch(() => null);
      if (handle) {
        const f = await handle.contentFrame();
        if (f) {
          frame = f;
          break;
        }
      }
    }
    await humanPause(1000, 1800);

    // 제목
    console.log(`→ 제목 입력: ${title}`);
    const titleLocator = frame.locator(SEL.title).first();
    await titleLocator.click({ timeout: 20000 }).catch(async () => {
      await frame.locator('[contenteditable="true"]').first().click();
    });
    await humanPause(150, 300);
    for (const ch of title) {
      await page.keyboard.type(ch);
      await humanPause(25, 90);
    }
    await page.keyboard.press('Enter');
    await humanPause(300, 600);

    // 본문
    console.log(`→ 본문 입력 (${blocks.length} 블록)`);
    let imageCursor = 0;
    for (const block of blocks) {
      if (block.type === 'image') {
        if (images[imageCursor]) {
          console.log(`  🖼️ 이미지: ${path.basename(images[imageCursor])}`);
          const input = frame.locator(SEL.imageInput).first();
          await input.setInputFiles(images[imageCursor]).catch(() => console.log('  ⚠️ 이미지 입력 실패 — 건너뜀'));
          imageCursor += 1;
          await humanPause(2000, 3200);
        }
        continue;
      }
      if (block.type === 'tags') {
        continue; // 태그는 에디터 하단 '태그' 영역에서 따로 넣는 편이 안전
      }
      const text = block.type === 'heading' ? `【${block.text}】` : block.text;
      for (const ch of text) {
        await page.keyboard.type(ch);
        await humanPause(12, 55);
      }
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await humanPause(120, 320);
    }

    // 임시저장: 저장 버튼 → 임시저장 메뉴
    console.log('→ 임시저장');
    await shot('before-save');
    let saved = false;
    try {
      await frame.locator(SEL.saveButton).first().click({ timeout: 8000 });
      await humanPause(600, 1100);
      await page.locator(SEL.saveMenuDraft).first().click({ timeout: 8000 });
      saved = true;
    } catch {
      // 대안: 단축키/직접 저장 버튼
      try {
        await page.keyboard.press('Control+S');
        saved = true;
      } catch {
        saved = false;
      }
    }
    await humanPause(1500, 2500);
    await shot(saved ? 'saved' : 'save-failed');

    if (saved) {
      console.log('✅ 임시저장을 요청했습니다. 브라우저/블로그에서 "임시저장 글"을 확인하세요.');
    } else {
      console.error('⚠️ 임시저장 버튼을 찾지 못했습니다. 스크린샷을 보고 SEL.saveButton 을 맞춰 주세요.');
    }

    if (args.keepOpen) {
      console.log('브라우저를 열어 둡니다. 확인 후 직접 닫으세요. (Ctrl+C 로 종료)');
      await new Promise(() => {});
    }
    return saved ? 0 : 4;
  } catch (err) {
    await shot('error');
    console.error(`✖ 실행 중 오류: ${err.message}`);
    return 1;
  } finally {
    if (!args.keepOpen) {
      await context.close().catch(() => {});
    }
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  });

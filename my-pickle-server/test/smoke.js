#!/usr/bin/env node
'use strict';

/**
 * 스모크 테스트 — 서버를 임시 포트/임시 작업공간으로 띄우고 핵심 경로를 확인한다.
 *   npm test
 * CLI 가 없어도(데모 모드) 통과해야 한다. 실제 엔진 호출은 하지 않는다.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.TEST_PORT || 8899);
const BASE = `http://127.0.0.1:${PORT}`;
const WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-test-'));

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ✅ ${name}`);
  } else {
    failed += 1;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/status`);
      if (res.ok) return true;
    } catch {
      /* 아직 안 떴음 */
    }
    await sleep(250);
  }
  return false;
}

function parseSse(text) {
  const events = [];
  for (const chunk of text.split('\n\n')) {
    if (!chunk.trim() || chunk.startsWith(':')) continue;
    let event = 'message';
    const data = [];
    for (const line of chunk.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).trim());
    }
    if (!data.length) continue;
    try {
      events.push({ event, data: JSON.parse(data.join('\n')) });
    } catch {
      /* 무시 */
    }
  }
  return events;
}

async function main() {
  console.log('\n🥒 my-pickle-server 스모크 테스트\n');
  console.log(`   작업공간: ${WORKSPACE}`);

  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', WORKSPACE_DIR: WORKSPACE, ACCESS_PIN: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  child.stdout.on('data', (c) => {
    serverLog += c.toString();
  });
  child.stderr.on('data', (c) => {
    serverLog += c.toString();
  });

  const cleanup = () => {
    try {
      child.kill('SIGTERM');
    } catch {
      /* 무시 */
    }
  };
  process.on('exit', cleanup);

  try {
    const up = await waitForServer();
    check('서버 기동 (/api/status 200)', up, serverLog.slice(-300));
    if (!up) throw new Error('서버가 뜨지 않았습니다.');

    /* 1. 상태 */
    const status = await (await fetch(`${BASE}/api/status`)).json();
    check('status.ok === true', status.ok === true);
    check('엔진 2종 노출 (claude, codex)', Array.isArray(status.engines) && status.engines.length === 2);
    check('각 엔진 ready/demo 필드 존재', status.engines.every((e) => typeof e.ready === 'boolean' && typeof e.demo === 'boolean'));
    check('도구 상태 목록 존재', Array.isArray(status.tools) && status.tools.some((t) => t.id === 'ffmpeg'));
    check('pinRequired=false (테스트 환경)', status.pinRequired === false);

    /* 2. 파일 목록 */
    const filesRes = await (await fetch(`${BASE}/api/files?path=&depth=1`)).json();
    check('files.ok === true', filesRes.ok === true);
    check('workspace 폴더 목록에 memory 포함', Array.isArray(filesRes.entries) && filesRes.entries.some((e) => e.name === 'memory' && e.type === 'dir'));

    /* 3. 경로 탈출 차단 */
    const escape = await fetch(`${BASE}/api/file?path=../package.json`);
    check('경로 탈출(../) 차단', escape.status === 400);

    /* 4. 메모 저장 */
    const putMemory = await (
      await fetch(`${BASE}/api/memory`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '# 테스트 메모\n- 존댓말' }),
      })
    ).json();
    check('메모 저장', putMemory.ok === true);
    const gotMemory = await (await fetch(`${BASE}/api/memory`)).json();
    check('메모 다시 읽기', String(gotMemory.content).includes('존댓말'));

    /* 5. 업로드 */
    const upload = await (
      await fetch(`${BASE}/api/upload?name=%ED%85%8C%EC%8A%A4%ED%8A%B8.png`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png' },
        body: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      })
    ).json();
    check('파일 업로드', upload.ok === true && /uploads\//.test(upload.path));
    const fetched = await fetch(`${BASE}/files/${upload.path}`);
    check('업로드 파일 서빙', fetched.status === 200);

    /* 6. 채팅 (SSE) */
    const chatRes = await fetch(`${BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '테스트입니다. 짧게 인사해 주세요.', engine: 'claude' }),
    });
    check('chat 응답 헤더가 SSE', (chatRes.headers.get('content-type') || '').includes('text/event-stream'));
    const events = parseSse(await chatRes.text());
    const kinds = events.map((e) => e.event);
    check('meta 이벤트 수신', kinds.includes('meta'));
    check('delta 이벤트 수신', kinds.includes('delta'));
    check('done 이벤트 수신', kinds.includes('done'));
    const done = events.find((e) => e.event === 'done');
    check('응답 텍스트 비어 있지 않음', done && done.data.text.length > 20);
    check('대화 ID 반환', done && /^c[a-z0-9]+$/.test(done.data.conversationId));

    /* 7. 대화 이력 영구 저장 */
    const convId = done.data.conversationId;
    const convFile = path.join(WORKSPACE, 'memory', 'conversations', `${convId}.json`);
    check('대화 파일 저장됨', fs.existsSync(convFile));
    const conv = JSON.parse(fs.readFileSync(convFile, 'utf8'));
    check('대화에 사용자/어시스턴트 메시지 2개', conv.messages.length === 2);
    const list = await (await fetch(`${BASE}/api/conversations`)).json();
    check('대화 목록에 노출', list.conversations.some((c) => c.id === convId));

    /* 8. 블로그 모드 → 초안 파일 생성 */
    const blogRes = await fetch(`${BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '주말 홈카페', engine: 'claude', mode: 'blog' }),
    });
    const blogEvents = parseSse(await blogRes.text());
    const artifact = blogEvents.find((e) => e.event === 'artifact');
    check('블로그 모드에서 drafts/ 초안 생성', Boolean(artifact) && /^drafts\//.test(artifact.data.path));

    /* 9. UI 정적 파일 */
    const html = await (await fetch(`${BASE}/`)).text();
    check('index.html 서빙', html.includes('내 AI 비서'));
    const css = await fetch(`${BASE}/styles.css`);
    check('styles.css 서빙', css.status === 200);
    const js = await fetch(`${BASE}/app.js`);
    check('app.js 서빙', js.status === 200);

    /* 10. PIN 보호 (별도 프로세스 없이 미들웨어만 확인: 잘못된 PIN) */
    const badPin = await fetch(`${BASE}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' }),
    });
    check('PIN 미설정 시 auth 통과', badPin.status === 200);
  } catch (err) {
    failed += 1;
    console.log(`  ❌ 예외: ${err.message}`);
  } finally {
    cleanup();
    await sleep(300);
    try {
      fs.rmSync(WORKSPACE, { recursive: true, force: true });
    } catch {
      /* 무시 */
    }
  }

  console.log(`\n결과: ${passed} 통과 / ${failed} 실패\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main();

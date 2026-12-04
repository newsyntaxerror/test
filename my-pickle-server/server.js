'use strict';

/**
 * 나만의 AI 비서 서버
 *  - Claude Code / Codex CLI 를 구독 로그인 그대로 붙여 웹 채팅으로 쓴다.
 *  - 블로그 초안, 숏츠 대본·자막·TTS, 작업공간 파일 관리를 한 화면에서.
 *
 * 실행: npm start   (기본 http://localhost:8787)
 */

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

/* .env 간단 로더 (외부 의존성 없이) */
(function loadEnv() {
  const file = path.join(__dirname, '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (/^["'].*["']$/.test(value)) value = value.slice(1, -1);
    if (!(key in process.env)) process.env[key] = value;
  }
})();

const engines = require('./lib/engines');
const store = require('./lib/store');
const files = require('./lib/files');
const { buildPrompt, MODE_INSTRUCTIONS } = require('./lib/prompts');
const { buildDemoReply } = require('./lib/demo');

const app = express();
const VERSION = require('./package.json').version;
const STARTED_AT = Date.now();

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const PIN = String(process.env.ACCESS_PIN || '').trim();
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(`my-pickle-server:${PIN}:${os.hostname()}`).digest('hex');
const COOKIE_NAME = 'mps_auth';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30일

store.ensureDirs();

app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

/* ── 접속 비밀번호(선택) ───────────────────────────────── */

function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function pinToken() {
  return crypto.createHmac('sha256', SESSION_SECRET).update(`pin:${PIN}`).digest('hex');
}

function safeEqual(a = '', b = '') {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function isAuthed(req) {
  if (!PIN) return true;
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  return Boolean(token) && safeEqual(token, pinToken());
}

let reqIsHttps = false;
app.use((req, _res, next) => {
  reqIsHttps = Boolean(req.secure);
  next();
});

function authCookie(value, maxAge = COOKIE_MAX_AGE) {
  const attrs = [`${COOKIE_NAME}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (reqIsHttps) attrs.push('Secure');
  return attrs.join('; ');
}

function requireAuth(req, res, next) {
  if (isAuthed(req)) return next();
  return res.status(401).json({ ok: false, error: 'PIN이 필요합니다.', pinRequired: true });
}

/* ── 상태 ─────────────────────────────────────────────── */

function resolveBin(name) {
  return engines._internals.whichBin(name);
}

function moduleAvailable(name) {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
}

function toolStatus() {
  const list = [
    { id: 'node', label: 'Node.js', bin: process.execPath, found: true, version: process.version },
    { id: 'ffmpeg', label: 'FFmpeg', bin: resolveBin('ffmpeg'), found: Boolean(resolveBin('ffmpeg')) },
    { id: 'edge-tts', label: 'edge-tts', bin: resolveBin('edge-tts'), found: Boolean(resolveBin('edge-tts')) },
    { id: 'python3', label: 'Python 3', bin: resolveBin('python3') || resolveBin('python'), found: Boolean(resolveBin('python3') || resolveBin('python')) },
    { id: 'playwright', label: 'Playwright', bin: null, found: moduleAvailable('playwright') || moduleAvailable('playwright-core') },
    { id: 'git', label: 'Git', bin: resolveBin('git'), found: Boolean(resolveBin('git')) },
  ];
  return list;
}

app.get('/api/status', (req, res) => {
  const statuses = engines.getStatuses({ refresh: req.query.refresh === '1' });
  res.json({
    ok: true,
    name: 'my-pickle-server',
    version: VERSION,
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    host: os.hostname(),
    uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
    pinRequired: Boolean(PIN),
    authed: isAuthed(req),
    workspace: path.relative(process.cwd(), store.ROOT) || 'workspace',
    engines: statuses,
    tools: toolStatus(),
    modes: Object.keys(MODE_INSTRUCTIONS),
    stats: store.stats(),
  });
});

app.get('/healthz', (_req, res) => res.type('text/plain').send('ok'));

app.post('/api/auth', (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (!PIN) return res.json({ ok: true, pinRequired: false });
  if (!safeEqual(pin, PIN)) {
    return res.status(401).json({ ok: false, error: 'PIN이 맞지 않습니다.' });
  }
  res.setHeader('Set-Cookie', authCookie(pinToken()));
  res.json({ ok: true });
});

app.post('/api/logout', (_req, res) => {
  res.setHeader('Set-Cookie', authCookie('', 0));
  res.json({ ok: true });
});

/* ── 채팅 (SSE) ───────────────────────────────────────── */

function sseInit(res) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
}

function sseSend(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function chunkText(text, size = 14) {
  const chunks = [];
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
  return chunks;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.post('/api/chat', requireAuth, async (req, res) => {
  const body = req.body || {};
  const message = String(body.message || '').slice(0, 20000);
  const engineId = engines.DEFS[body.engine] ? body.engine : 'claude';
  const mode = MODE_INSTRUCTIONS[body.mode] ? body.mode : null;
  const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 8) : [];

  if (!message.trim() && attachments.length === 0) {
    return res.status(400).json({ ok: false, error: '메시지가 비어 있습니다.' });
  }

  sseInit(res);

  const abort = new AbortController();
  let finished = false;
  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(': ping\n\n');
  }, 15000);

  // 주의: req 의 'close' 는 본문을 다 읽으면 바로 발생한다. 클라이언트 연결 종료는 res 에서 감지한다.
  res.on('close', () => {
    if (!finished) abort.abort();
    clearInterval(heartbeat);
  });

  let conv;
  try {
    conv = body.conversationId ? store.getConversation(body.conversationId) : store.createConversation({ engine: engineId });
  } catch {
    conv = store.createConversation({ engine: engineId });
  }

  const statuses = engines.getStatuses();
  const status = statuses.find((s) => s.id === engineId);
  const demo = !status?.ready;
  const startedAt = Date.now();

  store.appendMessage(conv.id, { role: 'user', content: message, attachments, mode });
  sseSend(res, 'meta', {
    conversationId: conv.id,
    title: conv.title,
    engine: engineId,
    engineLabel: status?.label || engineId,
    demo,
    mode,
  });

  let answer = '';
  try {
    if (demo) {
      const demoReply = buildDemoReply({ message, mode, statuses, engineId });
      sseSend(res, 'status', { text: '데모 모드 — CLI 준비 전이라 예시 응답을 만듭니다' });

      for (const piece of chunkText(demoReply.text, 18)) {
        if (abort.signal.aborted) break;
        sseSend(res, 'delta', { text: piece });
        await sleep(12);
      }
      answer = demoReply.text;

      if (demoReply.draft) {
        const saved = store.saveDraft({ name: demoReply.draft.name, content: demoReply.draft.content });
        sseSend(res, 'artifact', { ...saved, kind: 'draft', demo: true });
      }
    } else {
      const prompt = buildPrompt({
        message,
        mode,
        attachments,
        memory: store.readMemory(),
        engineLabel: status?.label,
      });

      const result = await engines.streamEngine({
        engineId,
        prompt,
        cwd: store.ROOT,
        signal: abort.signal,
        onEvent: (ev) => {
          if (ev.type === 'delta') sseSend(res, 'delta', { text: ev.text });
          else if (ev.type === 'status') sseSend(res, 'status', { text: ev.text });
        },
      });
      answer = result.text;

      for (const art of store.recentArtifacts(Date.now() - startedAt + 1000)) {
        sseSend(res, 'artifact', { ...art, kind: 'file' });
      }
    }

    store.appendMessage(conv.id, {
      role: 'assistant',
      content: answer,
      engine: engineId,
      demo,
      mode,
    });

    sseSend(res, 'done', {
      conversationId: conv.id,
      engine: engineId,
      demo,
      text: answer,
      durationMs: Date.now() - startedAt,
    });
  } catch (err) {
    const messageText =
      err?.code === 'ABORTED'
        ? '요청이 취소되었습니다.'
        : err?.message || '응답을 만들지 못했습니다.';
    if (answer) {
      store.appendMessage(conv.id, { role: 'assistant', content: answer, engine: engineId, demo, mode, error: messageText });
    }
    sseSend(res, 'error', { error: messageText, hint: status?.hint || null });
  } finally {
    finished = true;
    clearInterval(heartbeat);
    if (!res.writableEnded) res.end();
  }
});

/* ── 대화 이력 ────────────────────────────────────────── */

app.get('/api/conversations', requireAuth, (_req, res) => {
  res.json({ ok: true, conversations: store.listConversations() });
});

app.get('/api/conversations/:id', requireAuth, (req, res) => {
  try {
    res.json({ ok: true, conversation: store.getConversation(req.params.id) });
  } catch (err) {
    res.status(404).json({ ok: false, error: err.message });
  }
});

app.patch('/api/conversations/:id', requireAuth, (req, res) => {
  try {
    res.json({ ok: true, conversation: store.renameConversation(req.params.id, req.body?.title) });
  } catch (err) {
    res.status(404).json({ ok: false, error: err.message });
  }
});

app.delete('/api/conversations/:id', requireAuth, (req, res) => {
  try {
    res.json(store.deleteConversation(req.params.id));
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

/* ── 메모리 ───────────────────────────────────────────── */

app.get('/api/memory', requireAuth, (_req, res) => {
  res.json({ ok: true, path: 'memory/MEMORY.md', content: store.readMemory() });
});

app.put('/api/memory', requireAuth, (req, res) => {
  res.json({ ok: true, ...store.writeMemory(req.body?.content) });
});

app.post('/api/memory/append', requireAuth, (req, res) => {
  res.json({ ok: true, ...store.appendMemory(req.body?.note) });
});

/* ── 작업공간 파일 ────────────────────────────────────── */

app.get('/api/files', requireAuth, (req, res) => {
  try {
    const depth = req.query.depth ? Number(req.query.depth) : 2;
    res.json({ ok: true, ...files.listDir(store.ROOT, String(req.query.path || ''), Number.isFinite(depth) ? depth : 2) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/file', requireAuth, (req, res) => {
  try {
    const info = files.readTextFile(store.ROOT, String(req.query.path || ''));
    if (info.binary) {
      info.url = `/files/${encodeURI(info.path)}`;
    }
    res.json({ ok: true, file: info });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.put('/api/file', requireAuth, (req, res) => {
  try {
    const rel = String(req.body?.path || '');
    if (!rel) return res.status(400).json({ ok: false, error: 'path가 필요합니다.' });
    res.json({ ok: true, ...files.writeTextFile(store.ROOT, rel, req.body?.content ?? '') });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

/* ── 업로드 (원시 바이너리 본문) ──────────────────────── */

const UPLOAD_LIMIT = process.env.UPLOAD_LIMIT_MB ? Number(process.env.UPLOAD_LIMIT_MB) : 40;

app.post(
  '/api/upload',
  requireAuth,
  express.raw({ type: '*/*', limit: `${UPLOAD_LIMIT}mb` }),
  (req, res) => {
    try {
      const original = String(req.query.name || 'file');
      const safeName = path
        .basename(original)
        .replace(/[^\p{L}\p{N}._-]+/gu, '_')
        .slice(0, 80) || 'file';
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ ok: false, error: '빈 파일입니다.' });
      }
      const day = new Date().toISOString().slice(0, 10);
      const dir = path.join(store.PATHS.uploads, day);
      fs.mkdirSync(dir, { recursive: true });
      const stamp = Date.now().toString(36);
      const fileName = `${stamp}-${safeName}`;
      const abs = path.join(dir, fileName);
      fs.writeFileSync(abs, req.body);
      const rel = path.relative(store.ROOT, abs).split(path.sep).join('/');
      res.json({
        ok: true,
        path: rel,
        name: safeName,
        size: req.body.length,
        mime: req.headers['content-type'] || 'application/octet-stream',
        url: `/files/${encodeURI(rel)}`,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  }
);

/* ── 자동화 (네이버 임시저장 / TTS·자막) ──────────────── */

function runScript({ command, args, cwd, timeoutMs = 180000, env = {} }) {
  return new Promise((resolve) => {
    const started = Date.now();
    let out = '';
    let err = '';
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      return resolve({ ok: false, code: null, output: String(e.message), durationMs: 0 });
    }
    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        /* 무시 */
      }
    }, timeoutMs);
    child.stdout.on('data', (c) => {
      out += c.toString('utf8');
      if (out.length > 60000) out = out.slice(-60000);
    });
    child.stderr.on('data', (c) => {
      err += c.toString('utf8');
      if (err.length > 40000) err = err.slice(-40000);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, code: null, output: `${out}\n${err}\n${e.message}`.trim(), durationMs: Date.now() - started });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        ok: code === 0,
        code,
        output: `${out}${err ? `\n${err}` : ''}`.trim(),
        durationMs: Date.now() - started,
      });
    });
  });
}

app.get('/api/automation/status', requireAuth, (_req, res) => {
  const tools = toolStatus();
  res.json({
    ok: true,
    tools,
    scripts: {
      naverDraft: fs.existsSync(path.join(__dirname, 'scripts', 'naver-blog-draft.js')),
      tts: fs.existsSync(path.join(__dirname, 'scripts', 'video-tts-sub.sh')),
    },
  });
});

app.post('/api/automation/naver-draft', requireAuth, async (req, res) => {
  const { draftPath, blogId = '', dryRun = true, headful = false, images = [] } = req.body || {};
  let abs;
  try {
    abs = files.safeResolve(store.ROOT, String(draftPath || ''));
    if (!fs.existsSync(abs)) throw new Error(`초안 파일을 찾을 수 없습니다: ${draftPath}`);
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
  const script = path.join(__dirname, 'scripts', 'naver-blog-draft.js');
  const args = [script, '--body-file', abs, '--out-dir', store.PATHS.out];
  if (blogId) args.push('--blog-id', String(blogId));
  if (dryRun) args.push('--dry-run');
  if (headful) args.push('--headful');
  if (Array.isArray(images) && images.length) {
    const absImages = images
      .map((p) => {
        try {
          return files.safeResolve(store.ROOT, String(p));
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    if (absImages.length) args.push('--images', absImages.join(','));
  }
  const result = await runScript({ command: process.execPath, args, cwd: __dirname, timeoutMs: 240000 });
  res.json({ ok: result.ok, ...result, dryRun: Boolean(dryRun) });
});

app.post('/api/automation/tts', requireAuth, async (req, res) => {
  const { draftPath, voice = 'ko-KR-SunHiNeural', bg = '', burnSubs = true, rate = '+0%' } = req.body || {};
  let abs;
  try {
    abs = files.safeResolve(store.ROOT, String(draftPath || ''));
    if (!fs.existsSync(abs)) throw new Error(`대본 파일을 찾을 수 없습니다: ${draftPath}`);
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
  const script = path.join(__dirname, 'scripts', 'video-tts-sub.sh');
  if (!fs.existsSync(script)) {
    return res.status(500).json({ ok: false, error: 'video-tts-sub.sh 스크립트가 없습니다.' });
  }
  const args = [script, '--script', abs, '--voice', String(voice), '--rate', String(rate), '--out', store.PATHS.out];
  if (bg) {
    try {
      args.push('--bg', files.safeResolve(store.ROOT, String(bg)));
    } catch {
      /* 배경은 건너뛴다 */
    }
  }
  if (burnSubs) args.push('--burn-subs');
  const result = await runScript({ command: 'bash', args, cwd: __dirname, timeoutMs: 300000 });
  res.json({ ok: result.ok, ...result });
});

/* ── 정적 파일 ────────────────────────────────────────── */

app.use('/files', requireAuth, express.static(store.ROOT, { dotfiles: 'deny', fallthrough: false }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: '1h' }));

app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: '없는 API입니다.' }));

// JSON 파싱 오류 등
app.use((err, _req, res, _next) => {
  const code = err?.status || err?.statusCode || 500;
  if (code === 413) return res.status(413).json({ ok: false, error: `업로드 한도를 넘었습니다 (최대 ${UPLOAD_LIMIT}MB).` });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'JSON 형식이 잘못되었습니다.' });
  res.status(code).json({ ok: false, error: err?.message || '서버 오류' });
});

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}

const server = app.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log('');
  console.log('  🥒 my-pickle-server v' + VERSION);
  console.log(`  로컬:  ${url}`);
  for (const ip of lanAddresses()) console.log(`  같은 와이파이:  http://${ip}:${PORT}`);
  console.log(`  작업공간: ${store.ROOT}`);
  console.log(`  접속 PIN: ${PIN ? '설정됨' : '없음 (집 안에서만 쓸 때 권장)'}`);
  const statuses = engines.getStatuses();
  for (const s of statuses) {
    console.log(
      `  ${s.ready ? '✅' : '⚪'} ${s.label}: ${s.installed ? s.version || '설치됨' : '설치 안 됨'}` +
        `${s.ready ? '' : s.auth.state === 'missing' ? ' (로그인 필요)' : s.hint ? ` (${s.hint})` : ''}`
    );
  }
  if (statuses.every((s) => !s.ready)) {
    console.log('  ⚠️  CLI가 준비되지 않아 데모 모드로 동작합니다. README의 3단계를 보세요.');
  }
  console.log('');
});

function shutdown(signal) {
  console.log(`\n${signal} — 서버를 종료합니다.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

module.exports = { app, server };

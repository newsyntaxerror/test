'use strict';

/**
 * 작업공간 저장소 — 대화 이력과 메모리를 파일로 영구 저장한다.
 *
 *   workspace/
 *     memory/MEMORY.md            ← 오래 기억할 취향·규칙 (사용자가 직접 편집 가능)
 *     memory/conversations/*.json ← 대화 이력 원본
 *     drafts/                     ← 블로그 초안·숏츠 대본
 *     uploads/YYYY-MM-DD/         ← 첨부 파일
 *     out/                        ← TTS·영상 결과물
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(process.env.WORKSPACE_DIR || path.join(__dirname, '..', 'workspace'));

const PATHS = {
  root: ROOT,
  memory: path.join(ROOT, 'memory'),
  conversations: path.join(ROOT, 'memory', 'conversations'),
  drafts: path.join(ROOT, 'drafts'),
  uploads: path.join(ROOT, 'uploads'),
  out: path.join(ROOT, 'out'),
  memoryFile: path.join(ROOT, 'memory', 'MEMORY.md'),
};

function ensureDirs() {
  for (const dir of Object.values(PATHS)) {
    if (path.extname(dir)) continue;
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(PATHS.memoryFile)) {
    fs.writeFileSync(
      PATHS.memoryFile,
      [
        '# 비서 메모',
        '',
        '이 파일은 비서가 대화에서 기억해야 할 내용을 적어 두는 곳입니다. 직접 고쳐도 됩니다.',
        '',
        '## 취향 / 규칙',
        '- (예) 블로그 본문은 1500자 이상, 존댓말, 소제목 4개',
        '',
        '## 진행 중인 일',
        '- ',
        '',
      ].join('\n'),
      'utf8'
    );
  }
}

function nowIso() {
  return new Date().toISOString();
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function newId(prefix = 'c') {
  return `${prefix}${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
}

/* ── 대화 ─────────────────────────────────────────────── */

function indexPath() {
  return path.join(PATHS.conversations, 'index.json');
}

function listConversations() {
  const list = readJson(indexPath(), []);
  return Array.isArray(list) ? list.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)) : [];
}

function touchIndex(conv) {
  const list = listConversations().filter((c) => c.id !== conv.id);
  list.unshift({
    id: conv.id,
    title: conv.title,
    engine: conv.engine,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
    messageCount: conv.messages.length,
    demo: Boolean(conv.demo),
  });
  // 최근 200개만 유지
  writeJson(indexPath(), list.slice(0, 200));
}

function conversationPath(id) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw new Error('잘못된 대화 ID');
  return path.join(PATHS.conversations, `${id}.json`);
}

function createConversation({ engine = 'claude', title = '새 대화' } = {}) {
  const conv = {
    id: newId('c'),
    title,
    engine,
    demo: false,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    messages: [],
  };
  writeJson(conversationPath(conv.id), conv);
  touchIndex(conv);
  return conv;
}

function getConversation(id) {
  const conv = readJson(conversationPath(id), null);
  if (!conv) {
    const err = new Error('대화를 찾을 수 없습니다.');
    err.code = 'NOT_FOUND';
    throw err;
  }
  return conv;
}

function appendMessage(id, message) {
  const conv = getConversation(id);
  conv.messages.push({
    id: newId('m'),
    at: nowIso(),
    ...message,
  });
  if (message.role === 'user' && (conv.title === '새 대화' || !conv.title)) {
    const text = String(message.content || '').replace(/\s+/g, ' ').trim();
    conv.title = text.slice(0, 40) || '새 대화';
  }
  if (message.demo) conv.demo = true;
  conv.engine = message.engine || conv.engine;
  conv.updatedAt = nowIso();
  // 파일이 무한히 커지지 않도록 최근 200 메시지만 보관
  if (conv.messages.length > 200) conv.messages = conv.messages.slice(-200);
  writeJson(conversationPath(conv.id), conv);
  touchIndex(conv);
  return conv;
}

function renameConversation(id, title) {
  const conv = getConversation(id);
  conv.title = String(title || '').slice(0, 80) || conv.title;
  conv.updatedAt = nowIso();
  writeJson(conversationPath(conv.id), conv);
  touchIndex(conv);
  return conv;
}

function deleteConversation(id) {
  const file = conversationPath(id);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  writeJson(
    indexPath(),
    listConversations().filter((c) => c.id !== id)
  );
  return { ok: true };
}

/* ── 메모 ─────────────────────────────────────────────── */

function readMemory() {
  try {
    return fs.readFileSync(PATHS.memoryFile, 'utf8');
  } catch {
    return '';
  }
}

function writeMemory(content) {
  fs.mkdirSync(path.dirname(PATHS.memoryFile), { recursive: true });
  fs.writeFileSync(PATHS.memoryFile, String(content ?? ''), 'utf8');
  return { ok: true, path: 'memory/MEMORY.md' };
}

function appendMemory(note) {
  const text = String(note || '').trim();
  if (!text) return { ok: false };
  const stamp = new Date().toISOString().slice(0, 10);
  fs.appendFileSync(PATHS.memoryFile, `\n- [${stamp}] ${text}\n`, 'utf8');
  return { ok: true };
}

/* ── 초안 저장 ────────────────────────────────────────── */

function saveDraft({ name, content, ext = 'md' }) {
  fs.mkdirSync(PATHS.drafts, { recursive: true });
  const safe =
    String(name || 'draft')
      .replace(/[^\p{L}\p{N}_-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'draft';
  const base = `${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}-${safe}.${ext}`;
  const file = path.join(PATHS.drafts, base);
  fs.writeFileSync(file, String(content ?? ''), 'utf8');
  return { path: `drafts/${base}`, name: base, size: Buffer.byteLength(String(content ?? '')) };
}

/** 최근 생성/수정된 산출물 찾기 (엔진이 직접 파일을 쓴 경우 포함) */
function recentArtifacts(sinceMs = 120000, limit = 5) {
  const dirs = [PATHS.drafts, PATHS.out];
  const cutoff = Date.now() - sinceMs;
  const found = [];
  for (const dir of dirs) {
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      const abs = path.join(dir, name);
      try {
        const st = fs.statSync(abs);
        if (st.isFile() && st.mtimeMs >= cutoff) {
          found.push({
            path: path.relative(ROOT, abs).split(path.sep).join('/'),
            name,
            size: st.size,
            mtime: st.mtime.toISOString(),
          });
        }
      } catch {
        /* 무시 */
      }
    }
  }
  return found.sort((a, b) => (a.mtime < b.mtime ? 1 : -1)).slice(0, limit);
}

function stats() {
  let uploadCount = 0;
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else uploadCount += 1;
    }
  };
  walk(PATHS.uploads);
  return {
    conversations: listConversations().length,
    uploads: uploadCount,
  };
}

module.exports = {
  PATHS,
  ROOT,
  ensureDirs,
  newId,
  listConversations,
  createConversation,
  getConversation,
  appendMessage,
  renameConversation,
  deleteConversation,
  readMemory,
  writeMemory,
  appendMemory,
  saveDraft,
  recentArtifacts,
  stats,
};

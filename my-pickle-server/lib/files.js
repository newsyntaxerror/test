'use strict';

/**
 * 작업공간 파일 접근 — 경로 탈출(../)을 막고, 텍스트/바이너리를 구분해 돌려준다.
 */

const fs = require('fs');
const path = require('path');

const TEXT_EXT = new Set([
  '.md', '.txt', '.json', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.css', '.html', '.htm',
  '.yml', '.yaml', '.toml', '.ini', '.env', '.csv', '.tsv', '.srt', '.vtt', '.sh', '.ps1', '.py',
  '.xml', '.log', '.gitignore', '.conf',
]);
const MAX_TEXT = 400 * 1024;

function safeResolve(root, relPath = '') {
  const rel = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const abs = path.resolve(root, rel);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (abs !== root && !abs.startsWith(rootWithSep)) {
    const err = new Error('작업공간 밖의 경로는 열 수 없습니다.');
    err.code = 'FORBIDDEN_PATH';
    throw err;
  }
  return abs;
}

const HIDDEN_SKIP = new Set(['node_modules', '.git']);

function listDir(root, relPath = '', depth = 2) {
  const abs = safeResolve(root, relPath);
  const st = fs.statSync(abs);
  if (!st.isDirectory()) throw new Error('폴더가 아닙니다.');

  const walk = (dir, level) => {
    const out = [];
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return out;
    }
    entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name, 'ko');
    });
    for (const e of entries) {
      if (HIDDEN_SKIP.has(e.name)) continue;
      const absChild = path.join(dir, e.name);
      const rel = path.relative(root, absChild).split(path.sep).join('/');
      let size = 0;
      let mtime = null;
      try {
        const s = fs.statSync(absChild);
        size = s.size;
        mtime = s.mtime.toISOString();
      } catch {
        continue;
      }
      if (e.isDirectory()) {
        out.push({ name: e.name, path: rel, type: 'dir', size: 0, mtime, children: level > 0 ? walk(absChild, level - 1) : undefined });
      } else {
        out.push({ name: e.name, path: rel, type: 'file', size, mtime, ext: path.extname(e.name).toLowerCase() });
      }
    }
    return out;
  };

  return {
    path: path.relative(root, abs).split(path.sep).join('/'),
    entries: walk(abs, Math.max(0, Math.min(depth, 4))),
  };
}

function readTextFile(root, relPath) {
  const abs = safeResolve(root, relPath);
  const st = fs.statSync(abs);
  if (!st.isFile()) throw new Error('파일이 아닙니다.');
  const ext = path.extname(abs).toLowerCase();
  const isText = TEXT_EXT.has(ext) || ext === '';
  const buf = fs.readFileSync(abs);
  const truncated = buf.length > MAX_TEXT;
  const slice = truncated ? buf.subarray(0, MAX_TEXT) : buf;
  const result = {
    path: path.relative(root, abs).split(path.sep).join('/'),
    name: path.basename(abs),
    size: st.size,
    mtime: st.mtime.toISOString(),
    truncated,
  };
  if (isText && !slice.includes(0)) {
    return { ...result, binary: false, content: slice.toString('utf8') };
  }
  return { ...result, binary: true, content: null };
}

function writeTextFile(root, relPath, content) {
  const abs = safeResolve(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, String(content ?? ''), 'utf8');
  return { ok: true, path: path.relative(root, abs).split(path.sep).join('/'), size: fs.statSync(abs).size };
}

module.exports = { safeResolve, listDir, readTextFile, writeTextFile, TEXT_EXT };

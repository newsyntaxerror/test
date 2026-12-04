'use strict';

/**
 * 엔진 어댑터 — Claude Code CLI / Codex CLI 를 child_process 로 호출한다.
 *
 * 설계 원칙
 *  - 구독(auth) 로그인 세션을 그대로 사용한다. API 키를 서버에 넣지 않아도 된다.
 *  - 프롬프트는 인자 대신 stdin 으로 넘긴다. (긴 글·줄바꿈·따옴표 문제와 Windows 이스케이프 문제 회피)
 *  - CLI 가 없거나 로그인 전이면 "왜 안 되는지 + 어떻게 고치는지"를 상태로 돌려주고,
 *    서버는 데모/폴백 응답으로 넘어간다.
 */

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const STATUS_TTL_MS = 60 * 1000;

const DEFS = {
  claude: {
    id: 'claude',
    label: 'Claude Code',
    binNames: ['claude'],
    installHint: 'npm install -g @anthropic-ai/claude-code',
    loginHint:
      '터미널에서 `claude` 를 실행하고 /login 으로 Claude 구독(Pro/Max) 계정에 로그인하세요. ' +
      '또는 `claude setup-token` 으로 발급한 토큰을 CLAUDE_CODE_OAUTH_TOKEN 에 넣어도 됩니다.',
  },
  codex: {
    id: 'codex',
    label: 'Codex CLI',
    binNames: ['codex'],
    installHint: 'npm install -g @openai/codex',
    loginHint:
      '터미널에서 `codex login` 을 실행해 ChatGPT 구독 계정으로 로그인하세요. ' +
      '(API 키를 쓰려면 OPENAI_API_KEY 환경변수)',
  },
};

const cache = new Map();

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function whichBin(name) {
  const finder = process.platform === 'win32' ? 'where' : 'which';
  try {
    const r = spawnSync(finder, [name], { encoding: 'utf8', timeout: 8000 });
    if (r.status === 0) {
      const first = String(r.stdout || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find(Boolean);
      return first || null;
    }
  } catch {
    /* 무시 */
  }
  return null;
}

function readVersion(bin) {
  try {
    const r = spawnSync(bin, ['--version'], {
      encoding: 'utf8',
      timeout: 10000,
      shell: process.platform === 'win32',
    });
    const out = `${r.stdout || ''}\n${r.stderr || ''}`.trim();
    if (r.status === 0 && out) return out.split(/\r?\n/)[0].trim();
  } catch {
    /* 무시 */
  }
  return null;
}

/** Claude Code 구독 로그인 흔적 확인 (~/.claude/.credentials.json) */
function claudeAuth() {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    return { state: 'logged-in', source: 'CLAUDE_CODE_OAUTH_TOKEN' };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return { state: 'api-key', source: 'ANTHROPIC_API_KEY' };
  }
  const candidates = [
    path.join(os.homedir(), '.claude', '.credentials.json'),
    path.join(os.homedir(), '.config', 'claude', '.credentials.json'),
  ];
  for (const file of candidates) {
    const json = readJson(file);
    if (!json) continue;
    const oauth = json.claudeAiOauth || json.oauthAccount || null;
    if (!oauth) continue;
    const expiresAt = Number(oauth.expiresAt || 0);
    if (expiresAt && expiresAt < Date.now()) {
      return { state: 'expired', source: file.replace(os.homedir(), '~') };
    }
    return { state: 'logged-in', source: file.replace(os.homedir(), '~') };
  }
  return { state: 'missing', source: null };
}

/** Codex 로그인 흔적 확인 (~/.codex/auth.json) */
function codexAuth() {
  if (process.env.OPENAI_API_KEY) {
    return { state: 'api-key', source: 'OPENAI_API_KEY' };
  }
  const file = path.join(os.homedir(), '.codex', 'auth.json');
  const json = readJson(file);
  if (json) {
    const token =
      json.tokens?.access_token || json.tokens?.id_token || json.access_token || json.OPENAI_API_KEY;
    if (token) return { state: 'logged-in', source: '~/.codex/auth.json' };
  }
  return { state: 'missing', source: null };
}

function getStatus(engineId, { refresh = false } = {}) {
  const def = DEFS[engineId];
  if (!def) throw new Error(`알 수 없는 엔진입니다: ${engineId}`);

  const cached = cache.get(engineId);
  if (!refresh && cached && Date.now() - cached.at < STATUS_TTL_MS) return cached.value;

  let bin = null;
  for (const name of def.binNames) {
    bin = whichBin(name);
    if (bin) break;
  }
  const installed = Boolean(bin);
  const version = installed ? readVersion(bin) : null;
  const auth = engineId === 'claude' ? claudeAuth() : codexAuth();

  const ready = installed && (auth.state === 'logged-in' || auth.state === 'api-key');

  let hint = '';
  if (!installed) {
    hint = `${def.label} 가 설치되어 있지 않습니다. 설치: ${def.installHint}`;
  } else if (auth.state === 'expired') {
    hint = `${def.label} 로그인 세션이 만료되었습니다. ${def.loginHint}`;
  } else if (auth.state === 'missing') {
    hint = `${def.label} 로그인이 필요합니다. ${def.loginHint}`;
  }

  const value = {
    id: def.id,
    label: def.label,
    installed,
    bin,
    version,
    auth,
    ready,
    demo: !ready,
    hint,
    installHint: def.installHint,
    loginHint: def.loginHint,
  };
  cache.set(engineId, { at: Date.now(), value });
  return value;
}

function getStatuses(opts) {
  return Object.keys(DEFS).map((id) => getStatus(id, opts));
}

function buildInvocation(engineId) {
  if (engineId === 'claude') {
    // 프롬프트는 stdin (-p 만 주면 표준입력을 읽는다)
    const args = [
      '-p',
      '--output-format',
      'stream-json',
      '--include-partial-messages',
      '--verbose',
    ];
    const perm = process.env.CLAUDE_PERMISSION_MODE || 'acceptEdits';
    if (perm !== 'none') args.push('--permission-mode', perm);
    if (process.env.CLAUDE_SKIP_PERMISSIONS === '1') args.push('--dangerously-skip-permissions');
    if (process.env.CLAUDE_MODEL) args.push('--model', process.env.CLAUDE_MODEL);
    return { args };
  }
  if (engineId === 'codex') {
    const args = ['exec', '--json', '--skip-git-repo-check'];
    if (process.env.CODEX_MODEL) args.push('-m', process.env.CODEX_MODEL);
    args.push('-'); // '-' = 표준입력에서 프롬프트 읽기
    return { args };
  }
  throw new Error(`알 수 없는 엔진입니다: ${engineId}`);
}

function friendlyError(engineId, stderr, exitCode) {
  const def = DEFS[engineId];
  const raw = (stderr || '').trim();
  const lower = raw.toLowerCase();
  if (lower.includes('not logged in') || lower.includes('login') || lower.includes('unauthorized') || lower.includes('401')) {
    return `${def.label} 로그인이 필요합니다. ${def.loginHint}`;
  }
  if (lower.includes('rate limit') || lower.includes('429')) {
    return `${def.label} 사용량 한도에 걸렸습니다. 잠시 후 다시 시도하거나 다른 엔진을 선택하세요.`;
  }
  const tail = raw.split(/\r?\n/).slice(-6).join('\n');
  return tail
    ? `${def.label} 실행이 종료되었습니다 (exit ${exitCode}).\n${tail}`
    : `${def.label} 실행이 종료되었습니다 (exit ${exitCode}).`;
}

/**
 * 엔진 실행 + 스트리밍.
 * @returns {Promise<{text:string, engine:string, durationMs:number}>}
 */
function streamEngine({
  engineId,
  prompt,
  cwd,
  onEvent = () => {},
  timeoutMs = Number(process.env.ENGINE_TIMEOUT_MS || 300000),
  signal,
}) {
  return new Promise((resolve, reject) => {
    const st = getStatus(engineId);
    if (!st.installed) {
      const err = new Error(st.hint || `${st.label} 를 사용할 수 없습니다.`);
      err.code = 'ENGINE_MISSING';
      err.status = st;
      return reject(err);
    }

    const started = Date.now();
    const { args } = buildInvocation(engineId);
    let child;
    try {
      child = spawn(st.bin, args, {
        cwd,
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', TERM: 'dumb' },
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
      });
    } catch (e) {
      return reject(e);
    }

    let full = '';
    let sawDelta = false;
    let rawTail = '';
    let stderrBuf = '';
    let settled = false;
    let timedOut = false;
    let resultObj = null;
    let resultError = '';

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGTERM');
        setTimeout(() => child.kill('SIGKILL'), 3000).unref?.();
      } catch {
        /* 무시 */
      }
    }, timeoutMs);

    const onAbort = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        /* 무시 */
      }
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanup = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener?.('abort', onAbort);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const delta = (text) => {
      if (!text) return;
      sawDelta = true;
      full += text;
      onEvent({ type: 'delta', text });
    };

    const handleClaude = (obj) => {
      if (obj.type === 'system' && obj.subtype === 'init') {
        onEvent({
          type: 'status',
          text: `세션 시작 · 모델 ${obj.model || '기본'}`,
        });
        return;
      }
      if (obj.type === 'stream_event') {
        const ev = obj.event || {};
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
          delta(ev.delta.text || '');
        } else if (ev.type === 'content_block_start' && ev.content_block?.type === 'tool_use') {
          onEvent({ type: 'status', text: `도구 사용: ${ev.content_block.name || 'tool'}` });
        } else if (ev.type === 'message_start') {
          onEvent({ type: 'status', text: '응답 생성 중…' });
        }
        return;
      }
      if (obj.type === 'assistant' && !sawDelta) {
        for (const block of obj.message?.content || []) {
          if (block.type === 'text' && block.text) delta(block.text);
        }
        return;
      }
      if (obj.type === 'user') {
        for (const block of obj.message?.content || []) {
          if (block.type === 'tool_result') {
            onEvent({ type: 'status', text: '도구 결과 반영 중…' });
          }
        }
        return;
      }
      if (obj.type === 'result') {
        resultObj = obj;
        if (obj.is_error) {
          resultError = String(obj.result || obj.error || '실행 오류');
        } else if (!sawDelta && obj.result) {
          delta(String(obj.result));
        }
      }
    };

    const handleCodex = (obj) => {
      const msg = obj.msg || null;
      const type = obj.type || (msg && msg.type) || '';
      const item = obj.item || msg || {};

      if (type === 'thread.started' || type === 'session.created') {
        onEvent({ type: 'status', text: 'Codex 세션 시작' });
        return;
      }
      if (item && (item.type === 'agent_message' || type === 'agent_message')) {
        const text = item.text || item.message || '';
        if (text && text !== full) {
          if (!full) {
            delta(text);
          } else if (text.startsWith(full)) {
            // 누적형 업데이트 → 늘어난 부분만
            delta(text.slice(full.length));
          } else if (!full.endsWith(text)) {
            delta(`\n\n${text}`);
          }
        }
        return;
      }
      if (type === 'item.completed' && item.type === 'reasoning') {
        onEvent({ type: 'status', text: '생각 정리 중…' });
        return;
      }
      if (type === 'turn.failed' || type === 'error' || type === 'stream_error') {
        resultError = String(item.message || obj.message || obj.error || '실행 오류');
        return;
      }
      if (type === 'turn.completed') {
        resultObj = obj;
      }
    };

    const handleLine = (line) => {
      const text = line.trim();
      if (!text) return;
      let obj;
      try {
        obj = JSON.parse(text);
      } catch {
        rawTail += `${line}\n`;
        if (rawTail.length > 8000) rawTail = rawTail.slice(-8000);
        return;
      }
      try {
        if (engineId === 'claude') handleClaude(obj);
        else handleCodex(obj);
      } catch {
        /* 한 줄 파싱 실패는 전체를 막지 않는다 */
      }
    };

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', handleLine);

    child.stdout.on('data', (chunk) => {
      // readline 이 줄 단위로 처리하지만, 프레임 없는 출력도 흘려보낸다
      const s = chunk.toString('utf8');
      if (!s.includes('\n') && !s.trim().startsWith('{')) {
        rawTail += s;
        if (rawTail.length > 8000) rawTail = rawTail.slice(-8000);
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      if (stderrBuf.length > 20000) stderrBuf = stderrBuf.slice(-20000);
    });

    child.on('error', (err) => {
      fail(new Error(`${st.label} 실행 실패: ${err.message}`));
    });

    child.on('close', (code) => {
      if (settled) return;
      rl.close();

      if (signal?.aborted) {
        settled = true;
        cleanup();
        const err = new Error('요청이 취소되었습니다.');
        err.code = 'ABORTED';
        return reject(err);
      }
      if (timedOut) {
        return fail(new Error(`${st.label} 응답이 ${Math.round(timeoutMs / 1000)}초 안에 끝나지 않았습니다.`));
      }
      if (resultError) {
        return fail(new Error(resultError));
      }
      if (!full && rawTail.trim()) {
        delta(rawTail.trim());
      }
      if (code !== 0 && !full) {
        return fail(new Error(friendlyError(engineId, stderrBuf, code)));
      }
      settled = true;
      cleanup();
      resolve({
        text: full.trim(),
        engine: engineId,
        durationMs: Date.now() - started,
        result: resultObj,
        stderr: stderrBuf.trim() || null,
      });
    });

    // 프롬프트 전달
    try {
      child.stdin.write(prompt);
      child.stdin.end();
    } catch {
      /* 종료된 파이프 무시 */
    }

    if (st.installed) {
      onEvent({ type: 'status', text: `${st.label}${st.version ? ` ${st.version}` : ''} 호출` });
    }
  });
}

module.exports = {
  DEFS,
  getStatus,
  getStatuses,
  streamEngine,
  _internals: { whichBin, claudeAuth, codexAuth },
};

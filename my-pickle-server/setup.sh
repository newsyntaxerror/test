#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# my-pickle-server 설치 · 실행 (macOS / Linux / NAS)
#   bash setup.sh            설치 + 실행
#   bash setup.sh install    설치만
# ─────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")"

BOLD="$(printf '\033[1m')"; DIM="$(printf '\033[2m')"; GREEN="$(printf '\033[32m')"; YELLOW="$(printf '\033[33m')"; RED="$(printf '\033[31m')"; OFF="$(printf '\033[0m')"
step() { printf "\n%s%s%s\n" "$BOLD" "$1" "$OFF"; }
ok()   { printf "%s✅ %s%s\n" "$GREEN" "$1" "$OFF"; }
warn() { printf "%s⚠️  %s%s\n" "$YELLOW" "$1" "$OFF"; }
die()  { printf "%s✖ %s%s\n" "$RED" "$1" "$OFF"; exit 1; }

printf "%s🥒 my-pickle-server 설치%s\n" "$BOLD" "$OFF"

step "1/4 Node.js 확인"
if ! command -v node >/dev/null 2>&1; then
  die "Node.js 가 없습니다. https://nodejs.org 에서 18 이상을 설치하거나, 'brew install node' / 'sudo apt install nodejs npm'"
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then
  die "Node.js 18 이상이 필요합니다 (현재 $(node -v)). nvm 이 있다면 'nvm install 20 && nvm use 20'"
fi
ok "Node.js $(node -v) · npm $(npm -v)"

step "2/4 의존성 설치"
if [ -d node_modules ]; then
  ok "이미 설치되어 있습니다 (건너뜀)"
else
  npm install --omit=dev
  ok "설치 완료"
fi

step "3/4 환경 설정"
if [ ! -f .env ]; then
  cp .env.example .env
  ok ".env 를 만들었습니다 (기본 포트 8787)"
else
  ok ".env 가 이미 있습니다"
fi
if grep -q '^ACCESS_PIN=$' .env 2>/dev/null || ! grep -q '^ACCESS_PIN=.\+' .env 2>/dev/null; then
  warn "ACCESS_PIN 이 비어 있습니다. 집 와이파이 안에서만 쓸 거라면 그대로 두고,"
  warn "밖에서 접속(터널·포트포워딩)할 계획이면 .env 에 ACCESS_PIN=원하는숫자 를 넣으세요."
fi

step "4/4 CLI(엔진) 확인"
if command -v claude >/dev/null 2>&1; then
  ok "Claude Code: $(claude --version 2>/dev/null | head -1)"
  if [ -f "$HOME/.claude/.credentials.json" ] || [ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ] || [ -n "${ANTHROPIC_API_KEY:-}" ]; then
    ok "Claude 로그인 흔적 확인됨"
  else
    warn "Claude 로그인이 필요합니다 → 터미널에서 'claude' 실행 후 /login (구독 계정)"
  fi
else
  warn "Claude Code 가 없습니다 → npm install -g @anthropic-ai/claude-code  (설치 후 'claude' → /login)"
fi

if command -v codex >/dev/null 2>&1; then
  ok "Codex CLI: $(codex --version 2>/dev/null | head -1)"
  if [ -f "$HOME/.codex/auth.json" ] || [ -n "${OPENAI_API_KEY:-}" ]; then
    ok "Codex 로그인 흔적 확인됨"
  else
    warn "Codex 로그인이 필요합니다 → 'codex login' (ChatGPT 구독 계정)"
  fi
else
  warn "Codex CLI 가 없습니다 (선택) → npm install -g @openai/codex"
fi

if [ "${1:-run}" = "install" ]; then
  printf "\n설치만 마쳤습니다. 실행: npm start\n"
  exit 0
fi

printf "\n%s──────────────────────────────────────────────%s\n" "$DIM" "$OFF"
printf "  서버를 시작합니다. 같은 와이파이의 폰에서 아래 주소로 접속하세요.\n"
printf "  종료: Ctrl+C\n"
printf "%s──────────────────────────────────────────────%s\n\n" "$DIM" "$OFF"

exec npm start

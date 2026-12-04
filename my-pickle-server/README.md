# 🥒 my-pickle-server

집에 있는 **내 PC / NAS** 를 개인 AI 비서 서버로 바꾸는 작은 프로그램입니다.
API 종량제 대신 **이미 구독 중인 Claude Code / Codex CLI 의 로그인(auth) 세션**을 그대로 쓰고,
폰·태블릿 브라우저에서 채팅하듯 블로그 초안·숏츠 대본·자막/TTS·작업공간 파일을 다룹니다.

```
   📱 폰 / 💻 노트북 (같은 와이파이 또는 Tailscale)
            │  http://192.168.0.10:8787
            ▼
   ┌──────────────────────────────┐
   │  my-pickle-server (Node.js)  │
   │  ├ 웹 채팅 UI (SSE 스트리밍)  │
   │  ├ /api/chat → CLI 어댑터     │──► claude  (구독 로그인)
   │  ├ /api/files → 작업공간      │──► codex   (구독 로그인)
   │  └ 자동화: 네이버 임시저장,    │
   │           FFmpeg + edge-tts  │
   └──────────────────────────────┘
            │
      workspace/  ← 초안·업로드·음성·자막·대화 이력
```

- **웹 UI**: 한국어 채팅, 스트리밍 타이핑, 파일·이미지 첨부, 엔진 선택(Claude/Codex), CLI 로그인 상태 배지
- **빠른 실행 3종**: `📝 블로그 글+임시저장`, `🎬 숏츠 대본+자막/TTS`, `📁 작업공간 보기`
- **자동화**: 네이버 블로그 임시저장(Playwright), 대본→TTS 음성+SRT 자막+영상(FFmpeg + edge-tts)
- **안전**: 선택적 접속 PIN, 경로 탈출 차단, 개인 데이터는 `workspace/` 에만 (git 제외)

---

## 1. 5분 설치

### Windows (집 PC)

```powershell
# 1) Node.js 18+ 설치: https://nodejs.org  (LTS)
# 2) 이 폴더에서
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

방화벽 알림이 뜨면 **개인 네트워크** 를 허용하세요. 창에 표시되는 `http://192.168.x.x:8787` 을 폰에서 열면 됩니다.

### macOS / Linux

```bash
bash setup.sh          # 설치 + 실행
bash setup.sh install  # 설치만
```

### NAS (Synology / QNAP / 미니PC · Docker)

```bash
docker compose up -d --build
# → http://NAS주소:8787
```

`docker-compose.yml` 은 `./workspace` 를 데이터로, 호스트의 `~/.claude` · `~/.codex` 를 **읽기/쓰기**로 붙입니다.
(구독 로그인 토큰이 주기적으로 갱신되므로 쓰기 권한이 필요합니다. 로그인은 호스트에서 먼저 하세요.)

### 수동 실행

```bash
npm install
cp .env.example .env      # 필요하면 ACCESS_PIN 지정
npm start                 # http://localhost:8787
```

---

## 2. 엔진(CLI) 로그인 — 한 번만

이 서버는 **API 키를 요구하지 않습니다.** 터미널에서 이미 쓰고 있는 구독 로그인을 그대로 씁니다.

| 엔진 | 설치 | 로그인 | 확인 |
| --- | --- | --- | --- |
| **Claude Code** | `npm install -g @anthropic-ai/claude-code` | `claude` 실행 → `/login` (Claude Pro/Max 구독) | `claude --version` |
| **Codex CLI** | `npm install -g @openai/codex` | `codex login` (ChatGPT 구독) | `codex --version` |

- 로그인 후 서버를 다시 시작하면 상단 배지가 **로그인됨** 으로 바뀝니다.
- 구독 대신 토큰을 쓰고 싶다면 `.env` 의 `CLAUDE_CODE_OAUTH_TOKEN` / `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`.
- **CLI 가 없거나 로그인 전이면?** 서버는 죽지 않고 **데모 모드** 로 동작합니다.
  화면·파일·자동화 흐름을 먼저 확인하고, 로그인만 하면 같은 요청이 실제 모델로 넘어갑니다.
  (데모 응답은 항상 맨 위에 `⚠️ 데모 응답입니다` 로 표시됩니다.)

---

## 3. 폰에서 접속

1. PC 와 폰을 **같은 와이파이** 에 연결
2. 서버 콘솔에 찍힌 `같은 와이파이: http://192.168.0.x:8787` 을 폰 브라우저에서 열기
3. **홈 화면에 추가** 하면 앱처럼 전체 화면으로 열립니다 (iOS Safari: 공유 → 홈 화면에 추가)

### 밖에서도 쓰고 싶다면 (권장 순서)

| 방법 | 특징 |
| --- | --- |
| **Tailscale** (추천) | 설치만 하면 사설망. 포트 개방 불필요, 가장 안전 |
| Cloudflare Tunnel | 도메인 + `cloudflared`. HTTPS 무료 |
| 공유기 포트포워딩 | 가장 위험. **반드시 `ACCESS_PIN` 설정 + HTTPS** |

> 외부에 노출할 때는 `.env` 에 `ACCESS_PIN=숫자4~8자리` 를 꼭 넣으세요.
> PIN 을 정하면 모든 `/api/*` 와 파일 접근이 잠기고, 30일짜리 HttpOnly 쿠키로 유지됩니다.

---

## 4. 화면 사용법

| 위치 | 기능 |
| --- | --- |
| 상단 배지 | Claude / Codex 설치·로그인 상태 (누르면 상세 안내) |
| 상단 `Claude · Codex` | 이번 대화에 쓸 엔진 선택 |
| `📝 블로그 글+임시저장` | 주제만 입력 → 제목 3개·본문 1,500자·이미지 자리·태그 초안, `drafts/` 에 저장 |
| `🎬 숏츠 대본+자막/TTS` | 장면표·내레이션·SRT·합성 명령까지 |
| `📁` (오른쪽 위) | 작업공간 서랍 — 파일 / 메모 / 자동화 탭 |
| `🧠 비서 메모` | 모든 대화 프롬프트에 함께 들어가는 취향·규칙 (`workspace/memory/MEMORY.md`) |
| `📎` | 파일·이미지 첨부 (붙여넣기도 가능). `workspace/uploads/날짜/` 에 저장 |
| `◐` | 테마 (자동 / 다크 / 라이트) |

대화 이력은 `workspace/memory/conversations/` 에 JSON 으로 남고, 왼쪽 목록에서 다시 열 수 있습니다.

---

## 5. API 요약

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| `GET` | `/api/status` | 엔진·도구·PIN 상태 (인증 전에도 호출 가능) |
| `POST` | `/api/auth` | `{pin}` → 쿠키 발급 |
| `POST` | `/api/chat` | `{message, engine, mode, conversationId, attachments[]}` → **SSE** (`meta`·`status`·`delta`·`artifact`·`done`·`error`) |
| `GET` | `/api/conversations` · `/api/conversations/:id` | 대화 목록·열기 |
| `PATCH`/`DELETE` | `/api/conversations/:id` | 이름 변경·삭제 |
| `GET` | `/api/files?path=&depth=` | 작업공간 목록 |
| `GET`/`PUT` | `/api/file` | 파일 읽기·쓰기 (텍스트) |
| `POST` | `/api/upload?name=` | 원시 바이너리 업로드 (최대 40MB) |
| `GET`/`PUT` | `/api/memory` | 비서 메모 |
| `POST` | `/api/automation/naver-draft` | `{draftPath, blogId, dryRun}` |
| `POST` | `/api/automation/tts` | `{draftPath, voice, bg, burnSubs}` |
| `GET` | `/files/*` | 작업공간 파일 (이미지·음성 미리보기) |

curl 로 스트리밍 확인:

```bash
curl -N -X POST http://localhost:8787/api/chat \
  -H 'Content-Type: application/json' \
  -d '{"message":"오늘 할 일 3개만 정리해줘","engine":"claude"}'
```

---

## 6. 자동화 스크립트

### 네이버 블로그 임시저장

```bash
# 계획만 확인 (로그인·브라우저 불필요)
node scripts/naver-blog-draft.js --body-file drafts/blog-주제.md --dry-run

# 첫 로그인 (창을 띄워 직접 로그인 → 세션 저장)
node scripts/naver-blog-draft.js --blog-id 내아이디 --body-file drafts/blog-주제.md --headful

# 이후에는 창 없이 임시저장
node scripts/naver-blog-draft.js --blog-id 내아이디 --body-file drafts/blog-주제.md
```

준비물: `npm i playwright && npx playwright install chromium`

- 제목 → 본문 문단 → 이미지 순서로 **사람 속도**(글자당 12~90ms)로 입력합니다.
- 이미지 자리 표시(`![설명](이미지-자리-1.png)`)를 만나면 `--images` 로 준 **파일을 순서대로** 넣습니다.
- 실패하면 `out/naver-*.png` 스크린샷을 남기고 멈춥니다. 셀렉터는 파일 상단 `SEL` 에 모아 두었습니다.

> ⚠️ **해외 IP 차단**: 네이버는 해외 IP 로그인·글쓰기를 막는 경우가 있습니다(NID 로그인으로 튕김).
> 해외 서버라면 VPN·Tailscale 로 국내 회선을 거치거나, 집 PC 에서 실행하세요.
> 스크립트는 이 상황을 감지하면 안내 후 종료합니다(종료 코드 3).

### 대본 → 음성 + 자막 + 영상

```bash
bash scripts/video-tts-sub.sh --script drafts/shorts-주제.md \
  --voice ko-KR-SunHiNeural --bg out/background.png --burn-subs
```

- 대본에 `## 내레이션` 제목이 있으면 **그 아래 줄만** 읽습니다. 없으면 머리말·표·코드·이미지 줄을 빼고 읽습니다.
- 문장 단위로 잘라 TTS → 세그먼트별 SRT 시간을 누적해 하나로 합칩니다.
- 결과: `out/voice-*.mp3`, `out/subtitles-*.srt`, (배경 지정 시) `out/shorts-*.mp4`
- 준비물: `ffmpeg`, `ffprobe`, `pip install edge-tts`

---

## 7. 폴더 구조

```
my-pickle-server/
├── server.js                # Express 서버 (SSE·파일·자동화·PIN)
├── lib/
│   ├── engines.js           # claude / codex 어댑터 (stdin 프롬프트, JSONL 파싱)
│   ├── prompts.js           # 빠른 실행 모드별 지시문
│   ├── demo.js              # CLI 준비 전 데모 응답
│   ├── store.js             # 대화 이력·메모·초안 저장
│   └── files.js             # 안전한 경로 처리
├── public/                  # 웹 UI (index.html · styles.css · app.js)
├── scripts/
│   ├── naver-blog-draft.js  # 네이버 임시저장 (Playwright)
│   └── video-tts-sub.sh     # TTS + SRT + 영상 (FFmpeg/edge-tts)
├── workspace/               # ← 개인 데이터 (git 제외)
│   ├── memory/MEMORY.md
│   ├── memory/conversations/
│   ├── drafts/  uploads/  out/
├── setup.sh · setup.ps1
├── Dockerfile · docker-compose.yml
└── .env.example
```

---

## 8. 보안 · 주의

- `ACCESS_PIN` 없이 인터넷에 노출하지 마세요. 이 서버는 **내 PC 에서 CLI 를 실행**할 수 있습니다.
- `CLAUDE_PERMISSION_MODE=acceptEdits` 는 파일 편집을 자동 승인합니다(작업공간 안). 더 조이려면 `default`.
  `CLAUDE_SKIP_PERMISSIONS=1` 은 명령까지 무제한이므로 정말 필요할 때만.
- `.env`, `workspace/`, `.naver-profile/` 은 git 에 올리지 않습니다(`.gitignore`).
- 네이버 세션 프로필에는 로그인 쿠키가 들어 있습니다. 백업·공유하지 마세요.
- 비용: 구독 한도 안에서 동작합니다. 한도에 닿으면 `429` 안내가 채팅에 표시됩니다.

## 9. 문제 해결

| 증상 | 원인 / 해결 |
| --- | --- |
| 응답이 `⚠️ 데모 응답입니다` | CLI 미설치·미로그인. 배지 클릭 → 안내대로 `claude` / `codex login` |
| `EADDRINUSE` | 포트 충돌. `.env` 의 `PORT` 변경 또는 `lsof -i :8787` 로 기존 프로세스 종료 |
| 폰에서 안 열림 | 같은 와이파이인지, PC 방화벽에서 Node 허용, `HOST=0.0.0.0` 확인 |
| 네이버가 로그인 화면으로 튕김 | 해외 IP 차단 또는 세션 만료 → `--headful` 로 재로그인 |
| `edge-tts` 오류 | `pip install -U edge-tts` (음성 이름은 `edge-tts --list-voices` 로 확인) |
| 자막이 안 보임 | 한글 폰트 필요: `sudo apt install fonts-noto-cjk` |
| Top badge 가 계속 `로그인 필요` | 서버를 재시작하거나 배지를 눌러 `다시 확인` |

## 10. 라이선스

MIT. 개인용으로 자유롭게 고쳐 쓰세요.

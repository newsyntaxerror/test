<#
  my-pickle-server 설치 · 실행 (Windows PowerShell)
    powershell -ExecutionPolicy Bypass -File .\setup.ps1
    powershell -ExecutionPolicy Bypass -File .\setup.ps1 -InstallOnly
#>
param([switch]$InstallOnly)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

function Step($t) { Write-Host ""; Write-Host $t -ForegroundColor Cyan }
function Ok($t)   { Write-Host "OK  $t" -ForegroundColor Green }
function Warn($t) { Write-Host "!   $t" -ForegroundColor Yellow }
function Die($t)  { Write-Host "X   $t" -ForegroundColor Red; exit 1 }

Write-Host "my-pickle-server 설치 (Windows)" -ForegroundColor White

Step "1/4 Node.js 확인"
try { $nodeVersion = node -v } catch { Die "Node.js 가 없습니다. https://nodejs.org 에서 LTS(18 이상)를 설치하세요." }
$major = [int]($nodeVersion.TrimStart('v').Split('.')[0])
if ($major -lt 18) { Die "Node.js 18 이상이 필요합니다 (현재 $nodeVersion)" }
Ok "Node.js $nodeVersion"

Step "2/4 의존성 설치"
if (Test-Path "node_modules") { Ok "이미 설치되어 있습니다 (건너뜀)" }
else { npm install --omit=dev; if ($LASTEXITCODE -ne 0) { Die "npm install 실패" }; Ok "설치 완료" }

Step "3/4 환경 설정"
if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Ok ".env 를 만들었습니다 (기본 포트 8787)"
} else { Ok ".env 가 이미 있습니다" }
$envText = Get-Content ".env" -Raw
if ($envText -match "(?m)^ACCESS_PIN=\s*$") {
  Warn "ACCESS_PIN 이 비어 있습니다. 집 와이파이 밖에서 접속할 계획이면 .env 에 ACCESS_PIN=숫자를 넣으세요."
}

Step "4/4 CLI(엔진) 확인"
$claude = Get-Command claude -ErrorAction SilentlyContinue
if ($claude) {
  Ok "Claude Code: $((claude --version) 2>$null | Select-Object -First 1)"
  if (Test-Path "$env:USERPROFILE\.claude\.credentials.json") { Ok "Claude 로그인 흔적 확인됨" }
  else { Warn "Claude 로그인이 필요합니다 -> 새 터미널에서 'claude' 실행 후 /login (구독 계정)" }
} else {
  Warn "Claude Code 가 없습니다 -> npm install -g @anthropic-ai/claude-code  (설치 후 'claude' -> /login)"
}

$codex = Get-Command codex -ErrorAction SilentlyContinue
if ($codex) {
  Ok "Codex CLI: $((codex --version) 2>$null | Select-Object -First 1)"
  if (Test-Path "$env:USERPROFILE\.codex\auth.json") { Ok "Codex 로그인 흔적 확인됨" }
  else { Warn "Codex 로그인이 필요합니다 -> 'codex login' (ChatGPT 구독 계정)" }
} else {
  Warn "Codex CLI 가 없습니다 (선택) -> npm install -g @openai/codex"
}

if ($InstallOnly) { Write-Host ""; Write-Host "설치만 마쳤습니다. 실행: npm start"; exit 0 }

Write-Host ""
Write-Host "----------------------------------------------"
Write-Host "  서버를 시작합니다. 같은 와이파이의 폰에서 접속하세요."
Write-Host "  방화벽 알림이 뜨면 [개인 네트워크] 허용을 눌러 주세요."
Write-Host "  종료: Ctrl+C"
Write-Host "----------------------------------------------"
Write-Host ""
npm start

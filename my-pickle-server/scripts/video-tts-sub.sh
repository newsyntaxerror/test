#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# 대본 → TTS 음성 + SRT 자막 (+ 배경 있으면 MP4까지)
#
#   bash scripts/video-tts-sub.sh --script drafts/shorts-주제.md \
#        [--voice ko-KR-SunHiNeural] [--rate +0%] [--pitch +0Hz] \
#        [--out out] [--bg out/background.png] [--burn-subs]
#
# 준비물: ffmpeg, ffprobe, edge-tts (pip install edge-tts)
#   - 대본에 "## 내레이션" 제목이 있으면 그 아래 줄만 읽습니다.
#     없으면 머리말·표·코드·이미지 줄을 빼고 본문 전체를 읽습니다.
# ─────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT=""
VOICE="ko-KR-SunHiNeural"
RATE="+0%"
PITCH="+0Hz"
OUT_DIR="out"
BG=""
BURN_SUBS=0
MAX_CHARS=220

while [[ $# -gt 0 ]]; do
  case "$1" in
    --script) SCRIPT="${2:-}"; shift 2 ;;
    --voice) VOICE="${2:-}"; shift 2 ;;
    --rate) RATE="${2:-}"; shift 2 ;;
    --pitch) PITCH="${2:-}"; shift 2 ;;
    --out) OUT_DIR="${2:-}"; shift 2 ;;
    --bg) BG="${2:-}"; shift 2 ;;
    --max-chars) MAX_CHARS="${2:-}"; shift 2 ;;
    --burn-subs) BURN_SUBS=1; shift ;;
    -h|--help)
      sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *)
      echo "✖ 알 수 없는 옵션: $1" >&2
      exit 2 ;;
  esac
done

if [[ -z "$SCRIPT" ]]; then
  echo "✖ --script drafts/대본.md 가 필요합니다." >&2
  exit 2
fi
if [[ ! -f "$SCRIPT" ]]; then
  echo "✖ 대본 파일이 없습니다: $SCRIPT" >&2
  exit 2
fi

need() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "✖ $1 이(가) 없습니다. $2" >&2
    exit 3
  fi
}
need ffmpeg "설치: macOS 'brew install ffmpeg' / Ubuntu 'sudo apt install ffmpeg' / Windows 'winget install Gyan.FFmpeg'"
need ffprobe "ffmpeg 와 함께 설치됩니다."
need python3 "설치: https://www.python.org / 'sudo apt install python3'"

if command -v edge-tts >/dev/null 2>&1; then
  EDGE_TTS=(edge-tts)
elif python3 -c "import edge_tts" >/dev/null 2>&1; then
  EDGE_TTS=(python3 -m edge_tts)
else
  echo "✖ edge-tts 가 없습니다. 설치: pip install edge-tts" >&2
  exit 3
fi

mkdir -p "$OUT_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "→ 대본에서 내레이션 추출"
python3 - "$SCRIPT" "$WORK/segments.txt" "$MAX_CHARS" <<'PY'
import re, sys
src, dst, max_chars = sys.argv[1], sys.argv[2], int(sys.argv[3])
lines = open(src, encoding='utf-8').read().replace('\r\n', '\n').split('\n')

def strip_md(s):
    s = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', s)
    s = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', s)
    s = re.sub(r'`([^`]+)`', r'\1', s)
    s = re.sub(r'\*\*([^*]+)\*\*', r'\1', s)
    s = re.sub(r'(?<!\*)\*([^*]+)\*(?!\*)', r'\1', s)
    return s.strip()

# "내레이션" 섹션이 있으면 그 아래만 사용
section, picked = None, []
for raw in lines:
    line = raw.rstrip()
    h = re.match(r'^##+\s+(.*)$', line)
    if h:
        section = h.group(1).strip()
        continue
    if section is not None and ('내레이션' in section or '나레이션' in section):
        if line.strip():
            picked.append(strip_md(line))
if not picked:
    section = None
    in_code = False
    for raw in lines:
        line = raw.strip()
        if line.startswith('```'):
            in_code = not in_code
            continue
        if in_code or not line:
            continue
        if line.startswith('#') or line.startswith('|') or line.startswith('해시태그'):
            continue
        if line.startswith('![') or re.match(r'^[-=]{3,}$', line):
            continue
        if line.startswith('- ') or line.startswith('* '):
            line = line[2:]
        picked.append(strip_md(line))

# 줄 단위로 나누고, 각 줄 안에서 문장을 max_chars 이하로 묶는다 (자막 싱크가 줄과 맞도록)
segments = []
for item in picked:
    buf = ''
    for sent in re.split(r'(?<=[.!?。！？])\s+', item):
        sent = sent.strip()
        if not sent:
            continue
        if len(sent) > max_chars:
            if buf:
                segments.append(buf)
                buf = ''
            for i in range(0, len(sent), max_chars):
                segments.append(sent[i:i + max_chars])
            continue
        if buf and len(buf) + len(sent) + 1 <= max_chars:
            buf = f'{buf} {sent}'.strip()
        else:
            if buf:
                segments.append(buf)
            buf = sent
    if buf:
        segments.append(buf)

# TTS가 읽지 않아야 할 기호 정리
segments = [re.sub(r'[|>#*_~`]', ' ', s).strip() for s in segments]
segments = [s for s in segments if s]
open(dst, 'w', encoding='utf-8').write('\n'.join(segments) + ('\n' if segments else ''))
print(f'   세그먼트 {len(segments)}개, {sum(len(s) for s in segments)}자')
PY

SEG_COUNT=$(grep -c . "$WORK/segments.txt" 2>/dev/null || echo 0)
if [[ "$SEG_COUNT" -eq 0 ]]; then
  echo "✖ 읽을 문장을 찾지 못했습니다. 대본에 '## 내레이션' 아래 줄을 넣어 보세요." >&2
  exit 4
fi

echo "→ 음성 합성 (voice=$VOICE, rate=$RATE)"
: > "$WORK/list.txt"
i=0
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  i=$((i + 1))
  seg="$WORK/seg_$(printf '%03d' "$i")"
  printf '  [%02d/%02d] %s…\n' "$i" "$SEG_COUNT" "${line:0:40}"
  "${EDGE_TTS[@]}" --voice "$VOICE" --rate "$RATE" --pitch "$PITCH" \
      --text "$line" --write-media "$seg.mp3" --write-subtitles "$seg.srt"
  printf "file '%s'\n" "$seg.mp3" >> "$WORK/list.txt"
done < "$WORK/segments.txt"

echo "→ 음성 합치기"
ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "$WORK/list.txt" \
  -c:a libmp3lame -q:a 4 "$OUT_DIR/voice-$STAMP.mp3"

echo "→ 자막 시간 맞추기 (SRT 병합)"
python3 - "$WORK" "$OUT_DIR/subtitles-$STAMP.srt" <<'PY'
import os, re, subprocess, sys, glob
work, out = sys.argv[1], sys.argv[2]

def duration(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                        '-of', 'default=nw=1:nk=1', path], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0

def parse_srt(text):
    blocks = re.split(r'\n\s*\n', text.strip())
    cues = []
    for b in blocks:
        lines = [l for l in b.split('\n') if l.strip()]
        if len(lines) < 2:
            continue
        m = re.search(r'(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})', b)
        if not m:
            continue
        body = '\n'.join(lines[2:]) if re.match(r'^\d+$', lines[0].strip()) else '\n'.join(lines[1:])
        cues.append((m.group(1), m.group(2), body))
    return cues

def to_sec(t):
    h, m, rest = t.replace('.', ',').split(':')
    s, ms = rest.split(',')
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000

def fmt(sec):
    ms = int(round(sec * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f'{h:02d}:{m:02d}:{s:02d},{ms:03d}'

offset, cues_out, idx = 0.0, [], 0
for seg in sorted(glob.glob(os.path.join(work, 'seg_*.mp3'))):
    srt = seg[:-4] + '.srt'
    dur = duration(seg)
    if os.path.exists(srt):
        for start, end, body in parse_srt(open(srt, encoding='utf-8').read()):
            idx += 1
            cues_out.append(f'{idx}\n{fmt(to_sec(start) + offset)} --> {fmt(to_sec(end) + offset)}\n{body}\n')
    offset += dur

open(out, 'w', encoding='utf-8').write('\n'.join(cues_out))
print(f'   자막 {idx}줄 → {out}')
PY

RESULT_MP3="$OUT_DIR/voice-$STAMP.mp3"
RESULT_SRT="$OUT_DIR/subtitles-$STAMP.srt"

if [[ -n "$BG" ]]; then
  if [[ ! -f "$BG" ]]; then
    echo "⚠️ 배경 파일이 없어 영상 합성은 건너뜁니다: $BG"
  else
    echo "→ 영상 합성 (배경: $BG)"
    VF_ARGS=()
    if [[ "$BURN_SUBS" -eq 1 ]]; then
      ESC_SRT="${RESULT_SRT//\\/\\\\}"
      ESC_SRT="${ESC_SRT//:/\\:}"
      VF_ARGS=(-vf "subtitles='${ESC_SRT}':force_style='FontName=Noto Sans CJK KR,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=1,Shadow=0,MarginV=40'")
    fi
    case "$BG" in
      *.png|*.PNG|*.jpg|*.JPG|*.jpeg|*.JPEG|*.webp|*.WEBP|*.bmp|*.BMP)
        ffmpeg -hide_banner -loglevel error -y -loop 1 -framerate 30 -i "$BG" -i "$RESULT_MP3" \
          ${VF_ARGS[@]+"${VF_ARGS[@]}"} -c:v libx264 -tune stillimage -pix_fmt yuv420p -c:a aac -b:a 192k -shortest \
          "$OUT_DIR/shorts-$STAMP.mp4" ;;
      *)
        ffmpeg -hide_banner -loglevel error -y -i "$BG" -i "$RESULT_MP3" \
          ${VF_ARGS[@]+"${VF_ARGS[@]}"} -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest \
          "$OUT_DIR/shorts-$STAMP.mp4" ;;
    esac
    echo "   영상 → $OUT_DIR/shorts-$STAMP.mp4"
  fi
fi

echo ""
echo "✅ 완료"
echo "   음성 : $RESULT_MP3"
echo "   자막 : $RESULT_SRT"
[[ -f "$OUT_DIR/shorts-$STAMP.mp4" ]] && echo "   영상 : $OUT_DIR/shorts-$STAMP.mp4"
echo ""
echo "   다음 단계: 영상에 자막을 직접 얹으려면 --burn-subs 를 붙여 다시 실행하세요."

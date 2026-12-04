# my-pickle-server — 집 PC / NAS 용 이미지
#   docker build -t my-pickle-server .
#   docker run -d -p 8787:8787 -e ACCESS_PIN=1234 -v $PWD/workspace:/data my-pickle-server
#
# 참고: 컨테이너는 root 로 실행합니다. Claude/Codex CLI 가 ~/.claude, ~/.codex 에
#       토큰을 갱신해 쓰기 때문에, 호스트 세션을 그대로 마운트하려면 쓰기 권한이 필요합니다.
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PORT=8787 \
    HOST=0.0.0.0 \
    WORKSPACE_DIR=/data \
    TZ=Asia/Seoul

# FFmpeg(영상·자막), Python(edge-tts), 한글 폰트(자막 렌더)
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg python3 python3-pip ca-certificates git curl tini fonts-noto-cjk \
    && pip3 install --no-cache-dir --break-system-packages edge-tts \
    && rm -rf /var/lib/apt/lists/*

# CLI 포함 여부 (이미지가 커지므로 기본 포함, 필요 없으면 --build-arg INSTALL_CLIS=0)
ARG INSTALL_CLIS=1
RUN if [ "$INSTALL_CLIS" = "1" ]; then \
      npm install -g @anthropic-ai/claude-code @openai/codex; \
    fi

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .

RUN mkdir -p /data /root/.claude /root/.codex

EXPOSE 8787
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.js"]

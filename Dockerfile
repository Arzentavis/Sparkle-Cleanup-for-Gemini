# Cloud image: Node + system ffmpeg (with libx264). No bin/ folder needed.
FROM node:22-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server.mjs package.json ./
COPY lib ./lib
COPY public ./public

ENV HOST=0.0.0.0 \
    PORT=10000 \
    GWR_NO_OPEN=1 \
    MAX_JOBS=2 \
    LOW_MEMORY=1 \
    MAX_UPLOAD_MB=300

EXPOSE 10000
USER node
CMD ["node", "server.mjs"]

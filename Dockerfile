# syntax=docker/dockerfile:1

# ---- Build the Svelte UI ----
FROM node:22-bookworm-slim AS build
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
WORKDIR /app/agent
COPY agent/package.json agent/package-lock.json ./
RUN npm ci
COPY agent/ ./
RUN npm run build

# ---- Runtime ----
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    CONTAINER=1 \
    HOST=0.0.0.0 \
    PORT=10000 \
    HOME=/home/node \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

# poppler-utils: read and join PDFs (pdfinfo, pdftotext, pdffonts, pdfimages, pdfunite)
# libreoffice-writer: Word (.docx) output and turning .docx into PDF for case files
# ffmpeg (+ ffprobe): explainer videos
# Noto fonts: Hindi, Tamil and the other Indian scripts in generated PDFs
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      poppler-utils \
      libreoffice-writer \
      ffmpeg \
      fonts-noto-core \
      fonts-noto-extra \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/agent
COPY agent/package.json agent/package-lock.json ./
RUN npm ci --omit=dev \
    && npx playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*

COPY agent/src ./src
COPY agent/corpus ./corpus
COPY agent/desktop ./desktop
COPY agent/profile.example.json ./profile.example.json
COPY --from=build /app/agent/dist ./dist
# demo-server.ts serves ../../docs/form/index.html, relative to agent/src
COPY docs/form /app/docs/form

RUN mkdir -p /app/agent/.data /home/node/Documents /home/node/Videos \
    && chown -R node:node /app /home/node /ms-playwright

USER node
EXPOSE 10000

# Run TypeScript directly with Node 22's built-in type stripping (the UI is already built).
CMD ["node", "src/main.ts"]

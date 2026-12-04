# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS builder
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/obsidian-web/package.json ./packages/obsidian-web/package.json

RUN pnpm --filter @obsidian/web install --frozen-lockfile

COPY packages/obsidian-web ./packages/obsidian-web

ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @obsidian/web build && pnpm --filter @obsidian/web build:worker

FROM node:24-alpine AS runner
WORKDIR /app

ARG REEL_BUILD_SHA="unknown"
ARG REEL_BUILD_TIME=""

LABEL org.opencontainers.image.title="Reel"
LABEL org.opencontainers.image.description="Reel — Self-hosted Jellyfin streaming frontend for movies, series, and music"

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV ORBIT_DB_PATH="/data/orbit/orbit.sqlite"
ENV REEL_BUILD_SHA=$REEL_BUILD_SHA
ENV REEL_BUILD_TIME=$REEL_BUILD_TIME

RUN addgroup --system --gid 1001 obsidian && \
    adduser --system --uid 1001 obsidian && \
    mkdir -p /data/orbit && \
    chown -R obsidian:obsidian /data/orbit

COPY --from=builder --chown=obsidian:obsidian /app/packages/obsidian-web/public ./packages/obsidian-web/public
COPY --from=builder --chown=obsidian:obsidian /app/packages/obsidian-web/.next/standalone ./
COPY --from=builder --chown=obsidian:obsidian /app/packages/obsidian-web/.next/static ./packages/obsidian-web/.next/static
COPY --from=builder --chown=obsidian:obsidian /app/packages/obsidian-web/dist-worker ./packages/obsidian-web/dist-worker

USER obsidian

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:3000/api/runtime-config || exit 1

CMD ["node", "packages/obsidian-web/server.js"]

# ORBIT Deployment Guide

ORBIT runs in two modes within **Reel**:
1. **In-Process Engine** inside the `@obsidian/web` Next.js server (`runtime = 'nodejs'`), handling live API requests, warm LRU caching, incremental embedding updates, and SQLite WAL persistence.
2. **Optional Companion Worker** (`dist-worker/workers/cli.js`), performing periodic retention purges, background semantic embedding completion (including optional Ollama calls), user profile snapshot refreshes, and offline evaluation logging using advisory SQLite leases so it never contends destructively with live web traffic.

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `ORBIT_DB_PATH` | `.orbit-data/orbit.sqlite` (Docker: `/data/orbit/orbit.sqlite`) | Path to persistent SQLite WAL database (`:memory:` supported for isolated tests) |
| `ORBIT_SECRET_KEY` | Auto-generated `0600` `.orbit-secret.key` | Optional explicit key used for AES-256-GCM encryption of Seerr API credentials |
| `ORBIT_SEMANTIC_PROVIDER` | `local-hybrid` | `local-hybrid` (CPU-native 128-dim), `ollama`, `transformers`, or `disabled` |
| `ORBIT_EMBEDDING_ENDPOINT` | empty | Optional HTTP endpoint for Ollama embeddings when `ORBIT_SEMANTIC_PROVIDER=ollama` |
| `ORBIT_EMBEDDING_MODEL` | `orbit-local-semantic-v1` (or `nomic-embed-text` for `ollama`) | Embedding model identifier stored alongside vectors |
| `ORBIT_WORKER_INTERVAL_MS` | `300000` (5 min, minimum `5000`) | Sleep interval between worker passes |
| `ORBIT_WORKER_ONCE` | unset | Set `true` (or pass `--once`) to run one pass and exit cleanly |
| `REEL_DEFAULT_SERVER_URLS` (`OBSIDIAN_DEFAULT_SERVER_URLS` alias) | empty | Optional pre-configured Jellyfin URL(s) exposed via `/api/runtime-config` |
| `REEL_ALLOW_SERVER_SELECTION` (`OBSIDIAN_ALLOW_SERVER_SELECTION` alias) | `true` | Set `false` to restrict ORBIT/Reel API calls strictly to configured server URLs |

## Next.js Configuration Requirements

`packages/obsidian-web/next.config.ts` declares `serverExternalPackages: ['node:sqlite']` so Next.js 16 / Turbopack keeps Node 24's built-in `node:sqlite` module external in server routes. Node `>= 24` (`node:24-alpine` in Docker) is required.

## Building & Running the Standalone Worker

```bash
pnpm --filter @obsidian/web build:worker
# One-shot maintenance pass:
node packages/obsidian-web/dist-worker/workers/cli.js --once
# Continuous daemon:
pnpm --filter @obsidian/web orbit:worker
```

`scripts/build-orbit-worker.mjs` compiles `tsconfig.worker.json` into `dist-worker/` and appends `.js` specifiers to relative ESM imports so source files remain extensionless for Next.js Turbopack while executing natively in Node 24.

## Docker Compose (`packaging/docker/obsidian/docker-compose.obsidian.yml`)

- Multi-stage `packaging/docker/obsidian/Dockerfile` (`node:24-alpine`) runs `pnpm --filter @obsidian/web build && pnpm --filter @obsidian/web build:worker`, provisions `/data/orbit` owned by user `obsidian`, and copies standalone Next.js output alongside `dist-worker`.
- `docker-compose.obsidian.yml` mounts named volume `obsidian_orbit_data:/data/orbit` across both services:
  - **`obsidian`**: `2.0` CPUs / `1G` RAM limit, healthcheck on `/api/runtime-config`.
  - **`obsidian-orbit-worker`**: `1.0` CPU / `512M` RAM limit, starts after `obsidian` is healthy, executes `node packages/obsidian-web/dist-worker/workers/cli.js`, stops cleanly on `SIGINT`/`SIGTERM`.

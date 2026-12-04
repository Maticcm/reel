<div align="center">

<img src="packages/obsidian-web/public/reel-logo.svg" alt="Reel" width="76" height="76" />

# Reel

**Self-hosted cinematic streaming frontend for Jellyfin**

*Movies, Series, Music, Reel Captions, and Local Hybrid Recommendations — built with Next.js 16, React 19, TypeScript, and Liquid Glass UI.*

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-087EA4?logo=react&logoColor=white)](https://react.dev/)
[![Node 24](https://img.shields.io/badge/Node.js-24%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Docker Ready](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](packaging/docker/obsidian/docker-compose.obsidian.yml)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)

</div>

---

Reel is a modern, self-hosted streaming web client engineered from the ground up for [Jellyfin](https://jellyfin.org/). Designed around a persistent dark-cinema interface (`#08090B` / `#00A8E1`), zero-flicker App Router navigation, a custom subtitle rendering engine, a persistent multi-route music player, and **ORBIT** — an on-server hybrid recommendation engine backed by SQLite.

---

## Key Features

- **Cinema Video Player** — Direct Play, Direct Stream, and HLS fallback (`hls.js`) with in-player quality & bitrate selection, multi-track audio switching, chapter & queue drawer, intro/credits segment skipping, aspect ratio modes (`Fit`, `Fill`, `Zoom`), Picture-in-Picture, keyboard shortcuts, and touch gestures.
- **Reel Captions** — Custom subtitle engine built around **Reel Signature** typography (`Plus Jakarta Sans`) alongside **Classic Cinema**, **Minimal**, and **High Contrast** presets:
  - Dynamic typography & margin scaling matched to actual rendered video dimensions and aspect ratios across desktop, TV, tablet, and mobile viewports.
  - Accent speaker markers, timing sync offset (`-10.0s` to `+10.0s`), WebVTT / `.srt` parsing, ASS (`assjs`) / PGS (`libpgs`) graphical tracks, forced/SDH badges, OS high-contrast adaptation, and automatic duplicate-caption suppression.
  - Real-time preview inside both Settings and the in-player track menu.
- **Persistent Music Experience** — Dedicated Music home, albums, artists, playlists, favorites, crossfade & repeat/shuffle controls, queue drawer, and an uninterrupted mini-player across route transitions.
- **ORBIT Hybrid Recommendation Engine** — Local recommendation & taste-learning service running in-process on Node 24's built-in `node:sqlite`, combining collaborative/content signals, semantic vectors (`local-hybrid`, optional Ollama, or disabled), taste onboarding, explanation endpoints, and an optional background worker.
- **Optional Seerr Integration** — Discover external movies and TV shows and submit requests directly from Reel, storing Seerr credentials encrypted with AES-256-GCM (`ORBIT_SECRET_KEY`).
- **Native-Feeling Navigation & Synced Preferences** — Persistent navigation shell, instant `Ctrl/Cmd+K` command search, per-user Jellyfin `DisplayPreferences` sync with local isolation, responsive touch controls, and installable PWA manifest.

---

## Quick Start

### Option 1 — Docker Compose (Recommended)

Runs the Reel web app on port `3000` alongside the companion `obsidian-orbit-worker` service sharing a persistent SQLite volume (`/data/orbit`).

1. Copy `.env.example` to `.env` and set your Jellyfin URL (and optional secret key):
   ```bash
   cp .env.example .env
   ```
2. Start the stack:
   ```bash
   docker compose --env-file .env -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d --build
   ```
   **Windows PowerShell:**
   ```powershell
   $env:REEL_DEFAULT_SERVER_URLS = "https://jellyfin.example.com"
   docker compose -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d --build
   ```
3. Open `http://localhost:3000` (health check: `GET /api/runtime-config`).

### Option 2 — Standalone Docker Image

```bash
docker build -f packaging/docker/obsidian/Dockerfile -t reel-web:latest .
docker run -d \
  --name reel-web \
  -p 3000:3000 \
  -v reel_orbit_data:/data/orbit \
  -e REEL_DEFAULT_SERVER_URLS="https://jellyfin.example.com" \
  -e REEL_ALLOW_SERVER_SELECTION="true" \
  reel-web:latest
```

### Option 3 — Local Development

**Prerequisites:** Node.js `>= 24.11.0 < 25.0.0` (uses built-in `node:sqlite`) and `pnpm 12.15.0`.

```bash
corepack enable
pnpm install
pnpm dev
```

Common workspace scripts:

| Command | Description |
| --- | --- |
| `pnpm dev` | Start Next.js development server on port `3000` |
| `pnpm build` | Build production Next.js standalone bundle |
| `pnpm build:worker` | Compile standalone ORBIT background worker (`dist-worker/`) |
| `pnpm start` | Start production server (`next start -p 3000`) |
| `pnpm check:types` | Run TypeScript typechecking (`tsc --noEmit`) |
| `pnpm lint` | Run ESLint across the web app |
| `pnpm test` | Run Vitest unit & component test suite |
| `pnpm test:e2e` | Run Playwright E2E tests |

---

## Environment Variables

See [`.env.example`](.env.example) for a full template:

| Variable | Default | Description |
| --- | --- | --- |
| `REEL_DEFAULT_SERVER_URLS` | empty | Pre-configured Jellyfin server URL(s), comma-separated |
| `REEL_ALLOW_SERVER_SELECTION` | `true` | Allow entering custom Jellyfin server URLs on the login screen |
| `ORBIT_DB_PATH` | `.orbit-data/orbit.sqlite` | Path to persistent SQLite WAL database (`/data/orbit/orbit.sqlite` in Docker) |
| `ORBIT_SECRET_KEY` | auto-generated | Optional 32-byte hex key (`openssl rand -hex 32`) for encrypting Seerr API keys |
| `ORBIT_SEMANTIC_PROVIDER` | `local-hybrid` | `local-hybrid`, `ollama`, `transformers`, or `disabled` |
| `ORBIT_EMBEDDING_ENDPOINT` | empty | Ollama endpoint URL when `ORBIT_SEMANTIC_PROVIDER=ollama` |
| `ORBIT_EMBEDDING_MODEL` | `orbit-local-semantic-v1` | Embedding model identifier stored with ORBIT vectors |
| `ORBIT_WORKER_INTERVAL_MS` | `300000` | Background ORBIT worker interval in ms (minimum `5000`) |
| `REEL_ALLOWED_DEV_ORIGINS` | empty | Optional comma-separated dev hostnames allowed by `next dev` |

---

## Reverse Proxy & HTTPS

Reel communicates directly from the browser to your Jellyfin API, so both Reel and your Jellyfin server should be served over HTTPS (with CORS configured if hosted on different origins).

- Sample Nginx configuration: [`packaging/docker/obsidian/nginx.conf`](packaging/docker/obsidian/nginx.conf)
- Nginx Proxy Manager guide: [`packaging/docker/obsidian/nginx-proxy-manager.md`](packaging/docker/obsidian/nginx-proxy-manager.md)
- Detailed guides: [`docs/README.md`](docs/README.md), [`docs/deployment.md`](docs/deployment.md), [`docs/auto-updates.md`](docs/auto-updates.md), and [`docs/orbit.md`](docs/orbit.md)

---

## Repository Structure

```text
.
├── .github/workflows/ci.yml              # Typecheck, lint, unit test, and build CI
├── docs/
│   ├── README.md                         # Documentation hub
│   ├── getting-started.md                # Local setup, scripts, and testing
│   ├── deployment.md                     # Production Docker & reverse proxy guides
│   ├── auto-updates.md                   # In-UI updater (Webhook & self-update)
│   ├── architecture.md                   # System & player/captions architecture
│   ├── design-system.md                  # Colors, typography, Liquid Glass & a11y
│   └── orbit.md                          # ORBIT recommendation engine & Seerr APIs
├── packages/
│   └── obsidian-web/                     # Next.js 16 + React 19 application & ORBIT engine
│       ├── e2e/                          # Playwright visual & behavioral test suites
│       ├── scripts/                      # Build & audit helper scripts
│       └── src/
│           ├── app/                      # App Router pages & API routes
│           ├── components/               # Player, captions, music, media, settings, UI primitives
│           ├── lib/                      # Jellyfin client, subtitles, loading, navigation utilities
│           ├── orbit/                    # SQLite-backed recommendation engine & worker CLI
│           └── store/                    # Zustand stores (auth, playback, music, preferences)
└── packaging/docker/obsidian/            # Multi-stage Dockerfile, Compose stack, Nginx config
```

---

## Acknowledgments & License

Reel is an independent Next.js/React streaming application built for the [Jellyfin](https://jellyfin.org/) ecosystem using `@jellyfin/sdk`, with codec/device-profile references informed by open Jellyfin web clients.

Licensed under the **GNU General Public License v3.0 only** ([`LICENSE`](LICENSE)).

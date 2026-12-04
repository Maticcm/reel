<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/obsidian-web/public/reel-logo.svg" />
  <source media="(prefers-color-scheme: light)" srcset="packages/obsidian-web/public/reel-logo-light.svg" />
  <img src="packages/obsidian-web/public/reel-logo.svg" alt="Reel mark" width="56" height="56" />
</picture>

# Reel

**Self-hosted cinematic streaming for Jellyfin.**

Movies, series, persistent music playback, a custom typography-driven caption engine, and local hybrid recommendations — built cleanly with Next.js 16, React 19, TypeScript, and Node 24.

<p>
  <a href="https://github.com/Maticcm/reel/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Maticcm/reel/ci.yml?branch=main&style=flat-square&label=CI&color=00A8E1" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-08090B?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React-19-08090B?style=flat-square&logo=react&logoColor=00A8E1" alt="React 19" />
  <img src="https://img.shields.io/badge/Node.js-24%2B-08090B?style=flat-square&logo=nodedotjs&logoColor=32C48D" alt="Node 24" />
  <img src="https://img.shields.io/badge/License-GPL--3.0-08090B?style=flat-square&color=141619" alt="GPL-3.0 License" />
</p>

<p>
  <a href="#quick-start">Quick Start</a> &nbsp;·&nbsp;
  <a href="#core-capabilities">Features</a> &nbsp;·&nbsp;
  <a href="#reel-captions">Reel Captions</a> &nbsp;·&nbsp;
  <a href="#orbit-recommendations">ORBIT</a> &nbsp;·&nbsp;
  <a href="docs/README.md">Documentation</a> &nbsp;·&nbsp;
  <a href="https://github.com/Maticcm/reel">Source</a>
</p>

<br />

<img src="docs/assets/hero-banner.svg" alt="Reel overview banner showing dark cinema styling and core subsystems" width="100%" />

</div>

---

Reel connects directly from your browser to your self-hosted [Jellyfin](https://jellyfin.org/) server without proxying media streams through Next.js. On the server side, built-in Node 24 SQLite powers **ORBIT** recommendations, AES-256-GCM encrypted Seerr discovery requests, and administrator-gated in-UI updates.

---

## Core Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Cinematic Streaming</h3>
      <p>Built around a persistent App Router navigation shell with zero-flicker route transitions, infinite-scroll library browsing, and a full-bleed cinema player.</p>
      <ul>
        <li>Direct Play &amp; Direct Stream first, escalating to HLS (<code>hls.js</code>) fallback cleanly</li>
        <li>In-player quality limits, multi-track audio, chapters, queue, and MediaSegments skip buttons</li>
        <li><code>Fit</code>, <code>Fill</code>, and <code>Zoom</code> aspect modes, Picture-in-Picture, keyboard &amp; touch controls</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Reel Captions</h3>
      <p>Custom subtitle stage designed to eliminate native browser boxiness, clipping, and duplicate cue painting.</p>
      <ul>
        <li>Four curated presets: <strong>Reel Signature</strong> (default), Classic Cinema, Minimal, and High Contrast</li>
        <li>Responsive sizing matched to actual rendered video bounds &amp; bottom HUD clearance</li>
        <li>WebVTT, <code>.srt</code>, ASS (<code>assjs</code>), PGS (<code>libpgs</code>), speaker accent bars, and timing offset sync</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>ORBIT Hybrid Recommendations</h3>
      <p>Local-first discovery engine running in-process on Node 24 <code>node:sqlite</code> in WAL mode — zero external telemetry.</p>
      <ul>
        <li>Blends watch history, favorites, taste seeds, novelty, freshness, and MMR diversity</li>
        <li>Explainability endpoint (<code>/api/recommendations/explain/[id]</code>) and taste onboarding</li>
        <li>Optional background worker CLI and Ollama / local-hybrid semantic vectors</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Music Experience</h3>
      <p>Dedicated music workspace with continuous playback across navigation.</p>
      <ul>
        <li>Browse albums, artists, genres, favorites, and custom playlists</li>
        <li>Persistent mini-player and Now Playing view synchronized across routes</li>
        <li>Configurable crossfade, repeat, shuffle, volume, and live queue management</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <strong>Also included:</strong>
  Optional Seerr Requests (<code>AES-256-GCM</code>) &nbsp;·&nbsp;
  In-UI Admin Auto-Updates &nbsp;·&nbsp;
  <code>Ctrl/Cmd+K</code> Command Search &nbsp;·&nbsp;
  Synced <code>DisplayPreferences</code> &amp; PWA Support
</p>

---

## Reel Captions

Generic `<video>` subtitles vary wildly across browsers and often clash against bright skies, overlap player docks, or paint twice when native HLS tracks activate alongside custom overlays.

<p align="center">
  <img src="docs/assets/reel-captions-showcase.svg" alt="Reel Captions preset treatments: Reel Signature, Classic Cinema, High Contrast, and Minimal" width="100%" />
</p>

- **Curated Presets & Fine Controls:** Pick **Reel Signature**, **Classic Cinema**, **Minimal**, or **High Contrast**, then tune scale (`85%`–`160%`), font weight (`400`–`700`), ink color, backdrop scrim opacity, edge shadow definition, placement (`Bottom`, `Raised`, `Top`), and timing sync offset (`-10.0s` to `+10.0s`) with live scene previews in Settings and inside the player.
- **Speaker & Unicode Craft:** Uses `Plus Jakarta Sans` (`latin` & `latin-ext`) for balanced multi-line wrapping and sharp Central European diacritics (`Č, Š, Ž`), plus an `#00A8E1` left marker bar when speakers are tagged (`<v>` or dialogue turns).
- **Double-Subtitle Prevention:** Keeps active WebVTT `<track>` elements in `'hidden'` mode with native `::cue` paint suppressed, disables HLS.js native track rendering (`renderTextTracksNatively: false`, `subtitleDisplay = false`), deduplicates overlapping cue entries, and clears graphical ASS/PGS layers cleanly on track switches.

---

## ORBIT & Music Experience

- **ORBIT Engine:** Computes multi-signal rankings partitioned per Jellyfin server and user inside `orbit.sqlite`. Users control exploration ratio, retention windows, taste seeds, and tracking opt-outs directly in Settings; administrators can inspect latency (`p50`/`p95`), index counts, and offline benchmarks (`Recall@10`, `NDCG@10`). Deep dive in [docs/orbit.md](docs/orbit.md).
- **Music Without Interruptions:** The shared Zustand + `<audio>` playback engine stays mounted outside individual route trees so switching between albums, playlists, search, or settings never drops audio.

---

## Quick Start

### 1. Docker Compose (Recommended)

Runs the Next.js standalone server (`obsidian-web`) on port `3000` alongside the companion `obsidian-orbit-worker` service sharing a persistent `/data/orbit` volume.

1. Create an environment file from [`.env.example`](.env.example):
   ```bash
   cp .env.example .env
   ```
2. Set `REEL_DEFAULT_SERVER_URLS` to your Jellyfin server URL inside `.env` (plus `ORBIT_SECRET_KEY` if you plan to store Seerr API keys), then launch:

**Bash:**
```bash
REEL_BUILD_SHA=$(git rev-parse HEAD) REEL_BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ) \
docker compose --env-file .env -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d --build
```

**PowerShell:**
```powershell
$env:REEL_BUILD_SHA = (git rev-parse HEAD)
$env:REEL_DEFAULT_SERVER_URLS = "https://jellyfin.example.com"
docker compose -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d --build
```

Verify startup at `http://localhost:3000/api/runtime-config`.

<details>
<summary><strong>Standalone Docker (web container only)</strong></summary>

```bash
docker build -f packaging/docker/obsidian/Dockerfile -t reel-web:latest .

docker run -d \
  --name reel-web \
  --restart unless-stopped \
  -p 3000:3000 \
  -v reel_orbit_data:/data/orbit \
  -e REEL_DEFAULT_SERVER_URLS="https://jellyfin.example.com" \
  -e REEL_ALLOW_SERVER_SELECTION="true" \
  reel-web:latest
```

</details>

### 2. Local Development

**Prerequisites:** Node.js `>= 24.11.0 < 25.0.0` (built-in `node:sqlite`) and `pnpm 12.15.0`.

```bash
corepack enable
pnpm install
pnpm dev
```

<details>
<summary><strong>Workspace commands reference</strong></summary>

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start Next.js 16 development server (`http://localhost:3000`) |
| `pnpm build` | Build production Next.js standalone server |
| `pnpm build:worker` | Compile standalone ORBIT worker CLI into `dist-worker/` |
| `pnpm orbit:worker` | Run compiled ORBIT background maintenance worker |
| `pnpm check:types` | Run TypeScript typechecking (`tsc --noEmit`) |
| `pnpm lint` | Run ESLint across all workspace files |
| `pnpm test` | Run Vitest unit & component tests |
| `pnpm test:e2e` | Run Playwright E2E test suites |

</details>

---

## Configuration

Essential variables from [`.env.example`](.env.example):

| Variable | Default | Description |
| --- | --- | --- |
| `REEL_DEFAULT_SERVER_URLS` | — | Pre-configured Jellyfin URL(s), comma-separated (`https://...`) |
| `REEL_ALLOW_SERVER_SELECTION` | `true` | Allow custom Jellyfin server URLs at `/login` (`false` locks to defaults) |
| `ORBIT_DB_PATH` | `.orbit-data/orbit.sqlite` | Persistent SQLite WAL path (`/data/orbit/orbit.sqlite` in Docker) |
| `ORBIT_SECRET_KEY` | auto-generated | 32-byte hex secret (`openssl rand -hex 32`) for encrypting Seerr API keys |
| `ORBIT_SEMANTIC_PROVIDER` | `local-hybrid` | `local-hybrid`, `ollama`, `transformers`, or `disabled` |
| `REEL_UPDATE_WEBHOOK_URL` | — | Optional Watchtower or [`update-webhook.mjs`](packaging/docker/obsidian/update-webhook.mjs) endpoint for 1-click UI updates |
| `REEL_UPDATE_WEBHOOK_TOKEN` | — | Bearer token sent with `Authorization: Bearer ...` on UI update triggers |
| `REEL_ENABLE_SELF_UPDATE` | `false` | Enable bare-metal git pull/rebuild/exit self-update for systemd/PM2 hosts |

Full variable tables and reverse proxy instructions (Nginx, Nginx Proxy Manager, HTTPS & CORS notes) live in [docs/deployment.md](docs/deployment.md) and [docs/auto-updates.md](docs/auto-updates.md).

---

## Architecture & Tech Stack

<p align="center">
  <img src="docs/assets/architecture-overview.svg" alt="Reel architecture diagram separating direct browser-to-Jellyfin media streaming from Node 24 SQLite ORBIT services" width="100%" />
</p>

- **Framework & UI:** Next.js 16 (App Router, `output: 'standalone'`), React 19, TypeScript 6, Tailwind CSS v4, Radix UI, Motion for React, GSAP, Embla Carousel, Lucide Icons.
- **State & Caching:** TanStack Query v5 (`AbortSignal` + WebSocket invalidation) paired with user/server-scoped Zustand stores.
- **Playback & Backend:** `@jellyfin/sdk`, `hls.js`, `assjs`, `libpgs`, built-in Node 24 `node:sqlite` (`WAL` mode), AES-256-GCM crypto, and GitHub CI in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

---

## Documentation

| Guide | Topic |
| --- | --- |
| [**docs/README.md**](docs/README.md) | Documentation hub & navigation |
| [**docs/getting-started.md**](docs/getting-started.md) | Local development, scripts, and Vitest / Playwright testing |
| [**docs/deployment.md**](docs/deployment.md) | Docker Compose, SQLite volumes, and Nginx / TLS reverse proxies |
| [**docs/auto-updates.md**](docs/auto-updates.md) | Enabling 1-click admin updates in Settings (Docker & host setups) |
| [**docs/architecture.md**](docs/architecture.md) | App Router structure, player pipeline, Reel Captions, and Music Engine |
| [**docs/design-system.md**](docs/design-system.md) | Tokens, typography, Liquid Glass tiers, Infinite Reel loader, and a11y |
| [**docs/orbit.md**](docs/orbit.md) | Hybrid ranking signals, SQLite schema, API endpoints, and Seerr |

---

## Contributing

Contributions are welcome. Before opening a pull request, verify changes locally:

```bash
pnpm run check:types
pnpm run lint
pnpm run test
pnpm run build && pnpm run build:worker
```

See [docs/getting-started.md](docs/getting-started.md) for development workflows and fixture-backed Playwright tests.

---

## Acknowledgments & License

Reel is an independent Next.js and React streaming frontend built for the [Jellyfin](https://jellyfin.org/) ecosystem on top of `@jellyfin/sdk`, with codec/device-profile references informed by open Jellyfin web clients.

Licensed under the **GNU General Public License v3.0 only** ([`LICENSE`](LICENSE)).

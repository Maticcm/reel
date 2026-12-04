# Reel Documentation

Welcome to the documentation for **Reel**, a self-hosted streaming frontend for Jellyfin built with Next.js 16, React 19, TypeScript, and the ORBIT hybrid recommendation engine.

## Guides

| Document | Audience | Summary |
| --- | --- | --- |
| [**Getting Started**](getting-started.md) | Developers & contributors | Node 24 / pnpm setup, scripts, environment variables, and running unit or Playwright tests. |
| [**Production Deployment**](deployment.md) | Self-hosters | Docker Compose stack, persistent SQLite volumes, Nginx / NPM reverse proxies, and Jellyfin CORS/HTTPS. |
| [**In-UI Auto-Updates**](auto-updates.md) | Administrators | Enabling 1-click updates from Settings via Watchtower, the host webhook daemon, or bare-metal self-update. |
| [**Architecture Overview**](architecture.md) | Engineers | Next.js App Router structure, Cinema Player, Reel Captions engine, Music Player, and state management. |
| [**Design System**](design-system.md) | Designers & UI developers | Color palette, typography scale, Liquid Glass surfaces, Infinite Reel loader, and accessibility standards. |
| [**ORBIT & Seerr Guide**](orbit.md) | Engineers & admins | Hybrid recommendation scoring, SQLite WAL storage, REST endpoints, companion worker, and Seerr integration. |

## Related Files

- Root project overview: [README.md](../README.md)
- Environment template: [`.env.example`](../.env.example)
- Docker Compose recipe: [`packaging/docker/obsidian/docker-compose.obsidian.yml`](../packaging/docker/obsidian/docker-compose.obsidian.yml)
- Host update webhook daemon: [`packaging/docker/obsidian/update-webhook.mjs`](../packaging/docker/obsidian/update-webhook.mjs)

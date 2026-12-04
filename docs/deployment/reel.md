# Obsidian Deployment Guide

## 1. Local Development (PowerShell / Bash)
Point Obsidian dynamically at any Jellyfin instance using environment variables (never hardcoded into tracked source files):

```powershell
$env:OBSIDIAN_DEV_SERVER_URL = "https://your-jellyfin-server.example.com"
pnpm obsidian:dev
```

Verify runtime discovery at `http://localhost:3000/api/runtime-config`.

## 2. Production Standalone Build
```bash
pnpm obsidian:build
OBSIDIAN_DEFAULT_SERVER_URLS=https://your-jellyfin-server.example.com pnpm obsidian:start
```

Next.js outputs a minimal standalone server bundle under `packages/obsidian-web/.next/standalone`.

## 3. Docker Deployment
Multi-stage non-root image recipe lives at `packaging/docker/obsidian/Dockerfile`:

```bash
docker build -f packaging/docker/obsidian/Dockerfile -t obsidian-web:latest .
docker run -d \
  --name obsidian-web \
  -p 3000:3000 \
  -e OBSIDIAN_DEFAULT_SERVER_URLS=https://your-jellyfin-server.example.com \
  -e OBSIDIAN_ALLOW_SERVER_SELECTION=true \
  obsidian-web:latest
```

Or deploy via Docker Compose (`packaging/docker/obsidian/docker-compose.obsidian.yml`):

```bash
OBSIDIAN_DEFAULT_SERVER_URLS=https://your-jellyfin-server.example.com docker compose -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d
```

## 4. Nginx & Nginx Proxy Manager
- Full standalone Nginx site configuration: `packaging/docker/obsidian/nginx.conf`
- Nginx Proxy Manager step-by-step setup: `packaging/docker/obsidian/nginx-proxy-manager.md`
- Ensure WebSocket upgrades (`Upgrade`, `Connection`) remain enabled so `/socket` and HMR/streaming proxies operate cleanly.

## 5. Jellyfin Server CORS Note
Because Obsidian communicates directly from the user's browser to your Jellyfin server API, ensure Jellyfin allows your Obsidian origin (Jellyfin ships `Access-Control-Allow-Origin: *` by default; if restricted via reverse proxy, add your Obsidian origin cleanly).

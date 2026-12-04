# Production Deployment

Reel runs in production as a lightweight Node 24 standalone web server paired with an optional background ORBIT worker container.

## Architecture Requirements

1. **Direct Browser-to-Jellyfin Streaming:** The browser fetches metadata, artwork, and media streams directly from your Jellyfin server for Direct Play performance without double-proxying video payloads through Next.js.
2. **HTTPS Origin Alignment:** When Reel is served over HTTPS (e.g. `https://media.example.com`), your Jellyfin server must also be reachable over HTTPS (e.g. `https://jellyfin.example.com`) to prevent browser mixed-content blocks.
3. **CORS:** Jellyfin ships permissive CORS headers by default (`Access-Control-Allow-Origin: *`). If your Jellyfin reverse proxy strips or restricts CORS headers, allow your Reel origin.

---

## Option 1 — Docker Compose (Recommended)

[`packaging/docker/obsidian/docker-compose.obsidian.yml`](../packaging/docker/obsidian/docker-compose.obsidian.yml) runs two services backed by a shared persistent Docker volume (`obsidian_orbit_data:/data/orbit`):

- **`obsidian`** (`obsidian-web`): Multi-stage `node:24-alpine` Next.js standalone server listening on port `3000` with healthcheck at `/api/runtime-config`.
- **`obsidian-orbit-worker`**: Background ORBIT scheduler executing `node packages/obsidian-web/dist-worker/workers/cli.js` once `obsidian` is healthy.

1. Create an environment file from the template:
   ```bash
   cp .env.example .env
   chmod 600 .env
   ```
   Set at minimum:
   ```dotenv
   REEL_DEFAULT_SERVER_URLS=https://jellyfin.example.com
   REEL_ALLOW_SERVER_SELECTION=true
   ORBIT_SECRET_KEY=<run: openssl rand -hex 32>
   ```
2. Build and start the stack:
   ```bash
   REEL_BUILD_SHA=$(git rev-parse HEAD) REEL_BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ) \
   docker compose --env-file .env -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d --build
   ```
   **Windows PowerShell:**
   ```powershell
   $env:REEL_BUILD_SHA = (git rev-parse HEAD)
   docker compose -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d --build
   ```

---

## Option 2 — Standalone Docker Container

```bash
docker build \
  --build-arg REEL_BUILD_SHA=$(git rev-parse HEAD) \
  -f packaging/docker/obsidian/Dockerfile \
  -t reel-web:latest .

docker run -d \
  --name reel-web \
  --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -v reel_orbit_data:/data/orbit \
  -e REEL_DEFAULT_SERVER_URLS=https://jellyfin.example.com \
  -e REEL_ALLOW_SERVER_SELECTION=true \
  -e ORBIT_SECRET_KEY="$(openssl rand -hex 32)" \
  reel-web:latest
```

---

## Persistent Data & Backups

ORBIT stores library indexes, user preferences, recommendation events, and AES-256-GCM encrypted Seerr credentials inside a single SQLite WAL database (`/data/orbit/orbit.sqlite`).

If `ORBIT_SECRET_KEY` is left unset, Reel generates a random 32-byte key in `.orbit-secret.key` alongside the SQLite file. Setting `ORBIT_SECRET_KEY` explicitly in `.env` keeps encrypted credentials portable across container recreations.

---

## Reverse Proxy Setup

Expose port `3000` (prefer binding `127.0.0.1:3000:3000` on hosts running a local proxy) behind TLS:

- **Raw Nginx:** Use the template at [`packaging/docker/obsidian/nginx.conf`](../packaging/docker/obsidian/nginx.conf), which sets HTTP/1.1, WebSocket upgrade headers, `client_max_body_size 32M`, `86400s` read/send timeouts, and security headers.
- **Nginx Proxy Manager:** Follow [`packaging/docker/obsidian/nginx-proxy-manager.md`](../packaging/docker/obsidian/nginx-proxy-manager.md).
- **Caddy Example:**
  ```caddyfile
  media.example.com {
      reverse_proxy 127.0.0.1:3000
  }
  ```

Verify deployment health after bringing up TLS:

```bash
curl -fsS https://media.example.com/api/runtime-config
```

Next: [Configure 1-Click In-UI Auto-Updates](auto-updates.md).

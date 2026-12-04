# Deploying Reel Behind Nginx Proxy Manager (NPM)

## Prerequisites
- Running Jellyfin Server (e.g., `https://jellyfin.example.com`) with CORS enabled or accessible from client browsers.
- Running Reel container (`obsidian-web:latest` on port `3000`).

## Proxy Host Settings (NPM UI)
1. **Details Tab:**
   - **Domain Names:** `reel.example.com`
   - **Scheme:** `http`
   - **Forward Hostname / IP:** `obsidian` (service name from Docker Compose, or Docker host IP if external)
   - **Forward Port:** `3000`
   - **Cache Assets:** Off (Next.js hashes assets automatically under `/_next/static/*`)
   - **Websockets Support:** On
   - **Block Common Exploits:** On
2. **SSL Tab:**
   - Enable SSL Certificate (Let's Encrypt) + Force SSL + HTTP/2 Support.
3. **Advanced Tab (Custom Nginx Configuration):**
```nginx
proxy_http_version 1.1;
proxy_read_timeout 86400s;
proxy_send_timeout 86400s;
```

## Runtime Server Configuration
Set environment variables on the Reel container so users see your server preselected at `/login` without rebuilding images (`OBSIDIAN_*` aliases remain supported for backward compatibility):
```bash
REEL_DEFAULT_SERVER_URLS=https://jellyfin.example.com
REEL_ALLOW_SERVER_SELECTION=true
```

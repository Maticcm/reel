# In-UI Auto-Updates

Reel administrators can check for upstream GitHub updates, inspect recent release notes and commits, and trigger **Update & Restart** directly inside **Settings → Administration → Software Updates**.

When an update is available on the configured GitHub repository (`REEL_UPDATE_REPO` / `REEL_UPDATE_BRANCH`), an indicator dot also appears next to **Administration** in Settings.

---

## Security Model

1. **Jellyfin administrator verification.** The caller must be an administrator on a Jellyfin server listed in `REEL_DEFAULT_SERVER_URLS` or `REEL_DEV_SERVER_URL`. Configure the server's final URL, including any base path. Identity verification requires a direct response from that URL.
2. **Server-Side Targets Only:** Webhook URLs, tokens, repository slugs, and branches come exclusively from server environment variables (`process.env`). The browser never supplies shell arguments or destination URLs.
3. **Concurrency Locking:** Simultaneous update triggers are blocked with HTTP `409` while another update or restart is in progress.

---

## Update Modes

Reel automatically selects one of three operating modes based on environment configuration:

| Mode | Trigger Requirement | Execution Behavior | Best For |
| --- | --- | --- | --- |
| **`webhook`** | Valid `REEL_UPDATE_WEBHOOK_URL` | Sends authenticated HTTP request (`Authorization: Bearer <token>`) to Watchtower or host daemon, then polls `/api/runtime-config` until Reel returns online. | Production Docker Compose |
| **`git-local`** | `REEL_ENABLE_SELF_UPDATE=true` + `.git` directory | Runs `git fetch`, `git pull --ff-only`, `pnpm install --frozen-lockfile`, `pnpm run build`, and `pnpm run build:worker`, then exits cleanly (`process.exit(0)`) for supervisor restart. | Systemd / PM2 / bare-metal Node |
| **`manual`** | Default when neither is set | Checks GitHub and shows changelog + one-click copyable CLI commands. | Custom CI pipelines / immutable hosts |

---

## Option A — Docker Compose Source-Build Updater (`update-webhook.mjs`)

If you build Reel directly from a cloned repository using `docker compose up -d --build`, Docker containers cannot rebuild themselves from inside the container without mounting the Docker socket. Reel includes a lightweight zero-dependency Node 24 host listener at [`packaging/docker/obsidian/update-webhook.mjs`](../packaging/docker/obsidian/update-webhook.mjs) that listens strictly on loopback by default.

### 1. Run the host webhook listener (Systemd example)

Generate a shared secret:
```bash
openssl rand -hex 32
```

Create `/etc/systemd/system/reel-updater.service`:
```ini
[Unit]
Description=Reel Host Update Webhook Listener
After=network-online.target docker.service

[Service]
Type=simple
WorkingDirectory=/opt/reel
Environment=REEL_REPO_DIR=/opt/reel
Environment=REEL_WEBHOOK_HOST=127.0.0.1
Environment=REEL_WEBHOOK_PORT=9095
Environment=REEL_UPDATE_BRANCH=main
Environment=REEL_UPDATE_WEBHOOK_TOKEN=replace-with-your-generated-secret
ExecStart=/usr/bin/node /opt/reel/packaging/docker/obsidian/update-webhook.mjs
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Enable and start it:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now reel-updater
```

### 2. Wire Reel Compose environment

In `.env`:
```dotenv
REEL_UPDATE_WEBHOOK_URL=http://host.docker.internal:9095/update
REEL_UPDATE_WEBHOOK_TOKEN=replace-with-your-generated-secret
```

*(On Linux Docker Engine, add `extra_hosts: ["host.docker.internal:host-gateway"]` in a Compose override file so the `obsidian` container can reach `127.0.0.1:9095` on the host, or bind `REEL_WEBHOOK_HOST` to your Docker bridge gateway IP.)*

---

## Option B — Watchtower HTTP API (Pre-Built Registry Images)

[`packaging/docker/obsidian/docker-compose.obsidian.yml`](../packaging/docker/obsidian/docker-compose.obsidian.yml) includes an opt-in `watchtower` service under the `autoupdate` Compose profile:

```dotenv
REEL_UPDATE_WEBHOOK_URL=http://watchtower:8080/v1/update
REEL_UPDATE_WEBHOOK_TOKEN=replace-with-your-generated-secret
```

Launch with the profile enabled:
```bash
docker compose --profile autoupdate --env-file .env -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d
```

Watchtower inspects only containers labeled `com.centurylinklabs.watchtower.enable=true` (`obsidian` and `obsidian-orbit-worker`).

---

## Option C — Bare-Metal / Systemd Host Self-Update

If Reel runs directly on the host under **systemd** (`Restart=always`) or **PM2**:

1. Set `REEL_ENABLE_SELF_UPDATE=true` in `.env`.
2. Restart Reel (`systemctl restart reel`).
3. Clicking **Update & Restart** in **Settings → Administration** pulls the fast-forward branch, runs `pnpm install --frozen-lockfile`, rebuilds Next.js and the ORBIT worker, exits gracefully so the process manager boots the new release, and automatically reloads your browser tab once `/api/runtime-config` passes health checks.

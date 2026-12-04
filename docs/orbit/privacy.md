# ORBIT Privacy, Security & Permission Isolation

ORBIT is engineered for private, self-hosted deployments with strict user boundary enforcement and transparent privacy controls.

## 1. Zero Cloud Leakage by Default

- **No External Telemetry**: Behavioral events, taste profiles, and feedback stay inside the local SQLite database (`ORBIT_DB_PATH`).
- **CPU-Native Semantics**: Default embedding generation (`orbit-local-semantic-v1`) runs purely inside the Node.js process with zero external API calls. External embeddings (e.g., local Ollama instance via `ORBIT_SEMANTIC_PROVIDER=ollama`) are strictly opt-in and off by default.
- **Sensitive Metadata Stripping**: `sanitizeMetadata` (`src/orbit/core/utilities.ts`) strips keys such as `token`, `accessToken`, `api_key`, `password`, `secret`, `authorization`, and `cookie` before any event reaches SQLite. Access tokens are never written to disk.

## 2. Server-Verified Identity & Permission Isolation

- **No Trusted Client `userId`**: Every `/api/recommendations/**` endpoint verifies the caller's token directly against Jellyfin `/Users/Me` (`src/orbit/ingestion/jellyfin-auth.ts`) using both `Authorization: MediaBrowser ..., Token="..."` and `X-Emby-Token`.
- **Per-User Snapshots**: Catalog access rights are synchronized from Jellyfin per `(server_key, user_id)` into `orbit_user_accessible_items`.
- **Policy Change Detection**: A `policyHash` derived from `IsAdministrator`, `EnableAllFolders`, `EnabledFolders`, `BlockedChannels`, `BlockedTags`, `AllowedTags`, parental ratings, and the sorted accessible item ID hash invalidates warm recommendation caches immediately if a user's library permissions change.
- **Endpoint Enforcement**: `GET /api/recommendations/similar/[id]`, `GET /api/recommendations/explain/[id]`, `POST /api/recommendations/feedback`, and item-scoped events reject or ignore inaccessible `itemId`s (returning HTTP `404` on restricted `similar`/`explain`/`feedback` lookups so existence of admin-only items is never leaked).

## 3. SSRF & Input Hardening

- `normalizeServerUrl` permits legitimate HTTP/HTTPS LAN and homelab hosts while rejecting non-HTTP(S) schemes, embedded credentials (`user:pass@`), and link-local / cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`, `*.internal`).
- Optional deployment lock-down is supported via `OBSIDIAN_ALLOW_SERVER_SELECTION=false` with `OBSIDIAN_DEFAULT_SERVER_URLS`.
- `isValidMediaId` constrains media IDs to `^[a-zA-Z0-9_-]+$` (`1..128` chars), rejecting path traversal characters.
- Per-user sliding-window rate limiters protect all recommendation endpoints against request bursts.

## 4. User-Controlled Privacy & Data Controls

Available in **Settings → ORBIT Recommendations & Privacy** (`src/app/settings/page.tsx`) and `/api/recommendations/preferences`:

1. **Personalized Recommendations Toggle** (`personalizationEnabled`): Disables ORBIT personalization immediately and returns empty ORBIT shelves (`fallbackReason: "personalization_disabled"`), leaving only standard Jellyfin library rows.
2. **Detailed Behavioral Learning Toggle** (`detailedTrackingEnabled`): Stops storing passive interaction telemetry (`impression`, `click`, `details_open`, `playback_progress`, `search_query`); explicit user actions (`like`, `dislike`, `not_interested`, `hide`) still work when invoked directly.
3. **Controlled Discovery Share** (`explorationRatio`): User-adjustable exploration budget (`0%`, `12%`, `20%`, `30%`).
4. **Configurable Local Retention Window** (`retentionDays`): Enforced automatically by the background worker via `applyRetentionPolicy` (`30`, `90`, `180`, or `365` days).
5. **Reset Learned Preferences**: Clears inferred taste profile snapshot and feedback ratings, returning ORBIT to cold-start without touching Jellyfin history.
6. **Delete Local ORBIT History**: Permanently deletes local events, impressions, feedback, profile snapshots, cached payloads, and evaluation history from SQLite (`DELETE /api/recommendations/preferences?mode=history`) while keeping the user's Jellyfin server watch history completely untouched.

## 5. Opt-In Seerr Secret & Permission Handling

- **Disabled by Default**: `orbit_seerr_config.enabled` defaults to `0` (`false`); zero external Seerr calls are made until an administrator explicitly configures and enables the integration.
- **Encrypted Key Storage**: The Seerr API key is encrypted at rest using AES-256-GCM (`ORBIT_SECRET_KEY` or a local `0600` `.orbit-secret.key` in the ORBIT data directory) and is never returned to any client API caller or logged.
- **No Permission Bypass**: Administrator configuration routes enforce `IsAdministrator` from Jellyfin `/Users/Me`, and external requests default to `mapped_user_only` so users cannot bypass Seerr's own user permissions or approval rules.

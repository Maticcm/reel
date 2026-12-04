# ORBIT HTTP API Reference

All ORBIT API routes live under `packages/obsidian-web/src/app/api/recommendations/`, run on the Next.js Node.js runtime (`export const runtime = 'nodejs'`, `dynamic = 'force-dynamic'`), return `Cache-Control: no-store, max-age=0`, and verify caller identity directly against Jellyfin `/Users/Me`.

## Authentication Headers (Required on All Endpoints)

- `X-Obsidian-Server`: Base URL of the user's Jellyfin server (validated against SSRF rules; invalid URLs return `401`).
- `Authorization`: `Bearer <jellyfinAccessToken>` (or `X-Obsidian-Token: <token>`).

Client-supplied `userId` values are never trusted or accepted; ORBIT derives `userId`, `isAdmin`, and `policyHash` directly from Jellyfin.

## Rate Limits

Sliding-window rate limits per `(kind, serverKey, userId)` enforced in `src/app/api/recommendations/_utils.ts`:
- Read endpoints (`GET`): `120` requests / `60s`
- Write endpoints (`POST` / `DELETE`): `180` requests / `60s`

---

## Endpoints

### `GET /api/recommendations`
Returns personalized ORBIT shelves, cold-start status, confidence breakdown, and latency telemetry for the authenticated user.

- **Query parameters**:
  - `refresh=1`: Bypass memory/SQLite recommendation caches and resync Jellyfin catalog.
  - `genre=<name>`: Temporary session context genre filter.
  - `search=<term>`: Temporary search term session signal.
  - `type=Movie|Series`: Temporary media type emphasis.
  - `maxRuntime=<minutes>`: Session context parameter (parsed if positive integer).
- **Response (`200`)**: `OrbitHomeResponse` (`modelVersion`, `generatedAt`, `cacheHit`, `latencyMs`, `coldStart`, `onboardingRecommended`, `confidence`, `shelves[]`, `excludedIds[]`, optional `fallbackReason`).

### `GET /api/recommendations/similar/[id]`
Returns content-and-semantic similar titles accessible to the current user.

- **Query parameters**: `limit` (clamped `1..36`, default `16`).
- **Security**: Validates `id` format (`400` if invalid) and verifies item accessibility (`404` if missing or outside user's Jellyfin permissions).
- **Response (`200`)**: `OrbitSimilarResponse` (`seedItemId`, `seedTitle`, `modelVersion`, `generatedAt`, `items[]`).

### `GET /api/recommendations/explain/[id]`
Returns evidence-grounded explanation and score breakdown (`tasteSimilarity`, `likedContentSimilarity`, `contextualRelevance`, `qualityPrior`, `novelty`, `freshness`, `penalties`) for a specific accessible item.

- **Security**: Returns `404` if item is outside user permissions.

### `POST /api/recommendations/events`
Ingests batched behavioral interactions (`impression`, `click`, `details_open`, `playback_start`, `playback_progress`, `playback_complete`, `rewatch`, `favorite`, `unfavorite`, `dislike`, `not_interested`, `hide`, `watchlist_add`, `watchlist_remove`, `search_query`, `search_to_play`, `autoplay_preview`, `playback_error`).

- **Payload**: Single event object, `{ events: [...] }`, or top-level JSON array (`1..50` events).
- **Response (`200`)**: `{ accepted, deduplicated, droppedByPrivacy, cacheInvalidated }`.

### `POST /api/recommendations/feedback`
Records or clears explicit per-item recommendation feedback.

- **Payload**: `{ itemId: string, feedbackType: 'like' | 'dislike' | 'not_interested' | 'hide' | 'clear', reason?: string }`.
- **Behavior**: Immediately persists feedback and invalidates both in-process LRU and SQLite caches so dismissed titles disappear without waiting for background jobs.

### `GET / POST / DELETE /api/recommendations/preferences`
- **`GET`**: Returns current `OrbitUserPreferences`, `confidence`, `profileSummary` (`topGenres`, `topDirectors`, `topThemes`), and `feedbackCount`.
- **`POST`**: Updates user preferences (`personalizationEnabled`, `detailedTrackingEnabled`, `explorationRatio` `[0, 0.35]`, `retentionDays` `[7, 730]`, `onboardingCompleted`, `onboardingSkipped`, `favoriteGenres`, `seedItemIds`, `preferredMediaTypes`), or executes `{ action: "reset_profile" }`.
- **`DELETE`**: `?mode=profile` resets profile and feedback; `?mode=history` (default) erases local events, impressions, feedback, cached recommendations, evaluation results, and profile snapshot.

### `GET /api/recommendations/status`
Returns subsystem health metrics (`healthy`, `modelVersion`, `semanticProvider`, `indexedItems`, `accessibleItems`, `embeddedItems`, `eventCount`, `feedbackCount`, `lastSyncAt`, `lastWorkerRunAt`, `confidence`, `metrics`, `latency`, `preferences`, `profileSummary`). Pass `?eval=1` to force an on-demand online/offline evaluation snapshot.

## Error Codes

- `400`: Invalid item ID, malformed preferences, or unsupported event batch.
- `401`: Missing or rejected Jellyfin token / invalid server header.
- `403`: Disabled Jellyfin account or restricted server selection (`REEL_ALLOW_SERVER_SELECTION=false` / `OBSIDIAN_ALLOW_SERVER_SELECTION=false`).
- `404`: Requested item is missing or outside the user's Jellyfin permissions.
- `429`: Rate limit exceeded.
- `503`: Jellyfin identity verification endpoint unreachable.

---

## Opt-In Seerr Endpoints (`/api/orbit/seerr/**`)

- **`GET / POST /api/orbit/seerr/config`** *(Administrator only — `403` for non-admin users)*: Returns sanitized settings (`hasApiKey` boolean only — raw Seerr API keys are never exposed) or saves encrypted server-side configuration.
- **`POST /api/orbit/seerr/test`** *(Administrator only)*: Tests Seerr `/api/v1/status` connectivity and records health state.
- **`GET /api/orbit/seerr/status`**: Authenticated public integration status (`enabled`, `externalRecsEnabled`, `canRequest`, `requestPolicy`, `healthy`).
- **`GET /api/orbit/seerr/title/[mediaType]/[tmdbId]`**: Authenticated external detail view merging TMDB/Seerr metadata, Jellyfin availability, and per-season statuses.
- **`POST /api/orbit/seerr/request`**: Authenticated request submission (`{ mediaType, tmdbId, seasons? }`) with Jellyfin deduplication (`409`), duplicate season guard (`409`), approval workflow status mapping, and Seerr user-mapping enforcement.
- **`GET /api/orbit/seerr/requests`**: Reconciles the signed-in user's Seerr requests with live Seerr and Jellyfin availability.

---

## Isolated ORBIT Music Endpoints (`/api/recommendations/music/**`)

- **`GET /api/recommendations/music`**: Returns `OrbitMusicHomeResponse` (`domain: 'music'`, `generatedAt`, `itemCount`, `shelves[]`) across up to 8 music shelves without consulting Seerr or video (`Movie`/`Series`) profiles. Pass `?refresh=1` to force catalog resync.
- **`POST /api/recommendations/music/events`**: Records music playback telemetry (`music_play_start`, `music_play_progress`, `music_play_complete`, `music_skip`, `music_favorite`).
- **`POST /api/recommendations/music/feedback`**: Records or clears explicit music feedback (`like`, `dislike`, `not_interested`, `clear`) per `(serverKey, userId, itemId)`.

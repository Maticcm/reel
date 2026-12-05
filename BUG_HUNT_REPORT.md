# Reel engineering verification report

**Initial review date** December 4, 2026

**Repository** `Maticcm/reel`, branch `main`

**Environment** Windows, Node 24.13.0, pnpm 12.15.0, Playwright, Next.js development server and standalone production server. The integration suites used isolated local fixtures and temporary SQLite databases.

## Active Work Lock (Live Agent Coordination)

> Live lock updated by each agent before claiming bugs, running tests, or committing. Any parallel agent should claim bug IDs starting at **Next free Bug ID** and avoid editing files listed under **Claimed files**.

- **Active agent**: `A1 — Core functionality, security & reliability (Directive v2)`
- **Current cycle**: `Cycle 46 — Personalization, Seerr Admin & Account Settings Session Isolation and Locked-Server Protection`
- **Claimed Bug ID**: `None active`
- **Last completed bug IDs**: `BH-46`, `BH-47`, `BH-48`, `BH-49`, `BH-50`, `BH-51`, `BH-52`, `BH-53`, `BH-54`, `BH-55`, `BH-56`, `BH-57`, `BH-58`, `BH-59`, `BH-60`, `BH-61`, `BH-62`, `BH-63`, `BH-64`, `BH-65`, `BH-66`, `BH-67`, `BH-68`, `BH-69`, `BH-70`, `BH-71`, `BH-72`, `BH-73`, `BH-74`, `BH-75`, `BH-76`, `BH-77`, `BH-78`, `BH-79`, `BH-80`, `BH-81`, `BH-82`, `BH-83`, `BH-84`, `BH-85`
- **Next free Bug ID for any agent**: `BH-86`
- **Git operation lock**: `Free` (mutex: `reel-bug-hunt-git.lock` in `git rev-parse --git-common-dir`)
- **Status**: `BH-85 fixed, verified (Vitest 50/50 files 258/258 tests + live Settings & locked-server standalone check on video.maticcm.com 0 errors), and pushed (b622825) to origin/main — ready for Cycle 47` (Updated `2026-12-05 15:40 CET`)
- **Claimed files**: `None active (BH-85 files released)`
- **Safe untouched surfaces for parallel agents**:
  - `packages/obsidian-web/src/components/player/player-menus.tsx`
  - `packages/obsidian-web/src/orbit/candidates/**`, `src/orbit/profiles/**`, `src/orbit/ranking/**`
  - `packages/obsidian-web/src/components/settings/{account,general,playback,personalization,administration}-section.tsx`
  - `packages/obsidian-web/src/lib/jellyfin/{images,items,media-detail,search}.ts`

### Agent #2 coordination

- **Cycle** Agent #2 Cycle 62
- **Claimed IDs** BH-A2-062 reserved pending reproduction
- **Stage** Investigating
- **Scope** First visit to Music during a Jellyfin catalog outage
- **Reserved files** None. Read-only investigation.
- **Last updated** 2026-12-05 13:42:49 +01:00
- **Next** Reproduce the initial recommendations response with an isolated Jellyfin fixture and no previously saved catalog.
- **Shared Git lock** Open `reel-bug-hunt-git.lock` inside the directory returned by `git rev-parse --git-common-dir` using an exclusive Windows file handle (`FileMode.OpenOrCreate`, `FileShare.None`). Hold it across fetch, staging, staged-diff review, commit, push, and remote verification. Release by closing the handle.

### Agent #3 coordination

- **Cycle** Agent #3 Cycle 54
- **Claimed IDs** None
- **Stage** Investigating
- **Scope** Keyboard and screen reader context after title-detail recovery
- **Reserved files** None. Read-only browser verification.
- **Last updated** 2026-12-05 14:03:10 +01:00
- **Next** Trace the first focus destination after Retry and check whether restored heading focus improves the flow.

## Current engineering status

Updated December 5, 2026 after branch integration and Agent 3 playback verification. The sections below preserve earlier checkpoints.

- **Latest checks** After synchronizing BH-A3-044 with the library fix on main, 229 unit tests, 22 Chromium navigation and search cases, and TypeScript passed. The preceding Settings checkpoint passed 12 isolated Chromium cases. The earlier integration build compiled for production. The integration suite skipped two opt-in live cases, and its sole browser failure passed the focused rerun after BH-A3-043.
- **Live evidence** Read-only General Settings confirmation passed at 200% root text size. Live Chromium search and playback worked at desktop and mobile dimensions, including keyboard pause and both return-focus transitions. Playback progress requests were intercepted, so the probe did not measure persistence.
- **Measured playback sample** On one 1080p title in the local development app with live Jellyfin, Play to the probe threshold of decoded video past 0.5 seconds took 6.31 s at 1440×900 and 5.42 s at 390×844. Two runs cannot establish production latency or a trend.
- **Recent integrations** GitHub main retains the history of the 40 deleted topic branches and includes the Featured Pause, Restore defaults reflow, and keyboard playback return fixes.
- **Release verification still open** The covered UI journeys surfaced no unresolved critical or high-severity issue. Production-scale catalogs, a deployment restart, real-device and assistive-technology behavior, and extended stability still need evidence. The latest live run used one Jellyfin server and Chromium.
- **Next priority** Confirm accessible focus and context after successful title detail recovery. The live title loaded after Retry on both tested viewports. Agent reservations are in the Active Work Lock above.

## Executive summary

Reel started and streamed fixture media locally, but its clean-checkout CI failed because the PWA service worker was accidentally ignored. Instance-wide update authorization was also broader than the configured Jellyfin trust boundary. The review restored the tracked worker, narrowed update authorization, fixed stale browser tests, and addressed dependency advisories. It also corrected the Seerr title cache scope, bounded the ORBIT identity cache, and made authenticated upstream requests require direct responses.

The feature and security changes were committed in verified checkpoints and pushed to `origin/main` through the repository owner's configured Git account. The report covers local and fixture-based behavior. Live integrations and deployment limits are documented below.

## Testing coverage

| Surface | Evidence and result |
| --- | --- |
| Startup and PWA | Development and standalone builds started. Runtime configuration, login, manifest, artwork, and service worker returned HTTP 200 on standalone. Chromium registered the actual worker and found eight precached assets with zero Next.js JavaScript or CSS entries. |
| Sign-in and session handling | Fixture coverage for server entry and saved-server management, password login, public profiles, keyboard focus, Quick Connect code display and stale-response cancellation, access without a session, and session expiry. Final approval on a second real device was unavailable. |
| Home, libraries, Movies, Series, and My List | Tested shelves and grouped carousels, drag and keyboard navigation, list actions, browse pagination and filters, loading and retry, signed-in navigation, and responsive layouts. |
| Search and navigation | Tested ordering, partial and typo matching, filters, empty and retry states, composition input, pagination, history restoration, in-flight request cancellation, keyboard and touch, and maintaining the current page during cold navigation. |
| Film, series, seasons, episodes, and video | Tested resume and restart, Next Up, versions and source handoff, favorite rollback, missing or denied metadata, direct routes, real fixture decoding, control bounds, brief and sustained buffering, and VTT, SRT, and ASS captions. Live transcoding, PGS playback, HDR, and a broader device or codec matrix remain unverified. |
| Music | Tested discovery, albums and artists, playlists, queue operations, navigation with uninterrupted music, Now Playing, and delayed audio. Available fixtures do not establish playback quality on production libraries and equipment. |
| Settings and ORBIT | Tested local and synced preferences, rollback after backend errors, episode and movie playback signals, feedback and exclusions, reset and deletion, multi-user access isolation, SQLite worker maintenance, cache deduplication, and cache eviction. |
| Seerr and updates | Local Seerr fixtures covered admin configuration, request creation and retry, availability transitions, and permission checks. Update tests used mocks. No real update, restart, webhook, or media request was triggered. |
| Accessibility and UI | Tested keyboard and focus restoration, overlay bounds, reduced motion, WCAG-tagged axe scans, and screenshots. Visually inspected sign-in at 320, 375, 768, 1024, 1440, 1920, and 2560 CSS pixels. No horizontal overflow or axe violations appeared on the tested sign-in surface. |
| Deployment | Validated the Compose configuration, built both artifacts, ran standalone on loopback, and ran the worker against a fresh database. The Docker Desktop engine was unavailable. The image build and container runtime remain unverified. |

## Issue register

Nine issue groups were confirmed and resolved. The breakdown is three P1, five P2, and one P3. No P0 issue was confirmed during this review.

| ID | Severity | Symptoms and verification | Cause and resolution | Changed files |
| --- | --- | --- | --- | --- |
| BH-01 | P1 | Clean GitHub CI reported missing `public/sw.js` in two service-worker tests. The standalone worker now returns 200, registers, and precaches eight app assets. | A repository-wide ignore rule kept hand-authored source out of Git. Removed the rule and tracked the worker. | `.gitignore`, `public/sw.js` |
| BH-02 | P1 | Authorization review of the software update route found incomplete Reel-side trust checks. Focused tests cover configured and unconfigured identity providers, admins and viewers, and locked selection with no defaults. | Jellyfin administrator status alone was insufficient for an instance-wide action. The API now requires a Reel-configured Jellyfin URL, and Settings only queries or renders update controls when the user qualifies. Shared configuration stays inside the worker source tree and the compiler suppresses output on failure. | System update and runtime-config API routes, Jellyfin configuration and authorization, Settings, auth store, worker TypeScript configuration and tests |
| BH-03 | P1 | Initial audits reported five advisories in the production dependency tree and eight additional ones in lint tooling. Both repeat audits reported zero known vulnerabilities. | Updated DOMPurify, the Axios redirect dependency, ESLint, and affected lint dependencies within supported versions. | Web package manifest and pnpm lockfile |
| BH-04 | P2 | Code review found that the Seerr request dialog used a title-only key distinct from the user-scoped details and prefetch key. Seerr request and retry fixture tests passed after the change. | The dialog now shares the existing Jellyfin server and user-scoped title cache with navigation and details. | `components/orbit/seerr-request-dialog.tsx` |
| BH-05 | P2 | Several fixture tests expected the old sign-in heading. Live-only tests also attempted to sign in on an unconfigured instance. The full development suite now reaches the fixture workflows and explicitly skips the unavailable live flows. | Revised selectors to target the displayed fixture server, added explicit opt-in for real sessions, and added coverage for rapid method switching, mobile setup, and focus restoration. | Sign-in, navigation, loading, music, ORBIT, Seerr, settings and UI browser tests, getting-started guide |
| BH-06 | P2 | The loader test failed to reach the Seerr retry alert and could not show video buffering. It now passes both Seerr recovery and real fixture-backed buffering assertions. | Hover prefetch could consume the expected failure, and the video mock returned an empty body. The fixture controls failure until Retry and models media readiness and time during a decoded video stall. | `e2e/loading-animation.spec.ts` |
| BH-07 | P3 | The Chromium landscape controls snapshot differed by 22,161 pixels. Two captures produced the same hash. Side-by-side inspection showed stale navigation chrome and missing showcase controls in the reference. | Updated the single stale Chromium landscape reference. The Firefox and WebKit references already matched. | Chromium landscape controls snapshot |
| BH-08 | P2 | The identity cache exceeded its intended 512-entry size when entries were still fresh. A fixture verifies the oldest unneeded entry is evicted while a recently touched entry remains cached. | Replaced the expired-only sweep with a bounded least-recently-used map. Repeated and concurrent lookups still share the cache or in-flight verification. | `orbit/ingestion/jellyfin-auth.ts`, ORBIT performance tests |
| BH-09 | P2 | Credential-handling review found that ORBIT fetches did not require a direct upstream response. Verified the auth request policy with a stub and retested the Jellyfin and Seerr fixture flows. | Credential-bearing verification, catalog sync, and Seerr requests require direct responses. Operators should configure canonical URLs, including any base paths. | ORBIT Jellyfin authentication, catalog sync, Seerr client, ORBIT and update docs |

### Cycle 1–12 Addendum (2026-12-04 Ongoing Autonomous Bug Hunt)

Following the initial checkpoint (`BH-01`–`BH-09`), continuous investigation Cycles 1–12 uncovered and resolved forty additional bugs (`BH-10`–`BH-49`), bringing confirmed and resolved issues to **49 total** (`0` unresolved, `0` blocked across active unit/integration paths; live-server and Docker engine checks remain environment-gated as noted below). Breakdown by severity: **5 P1**, **41 P2**, **3 P3** (`0` P0).

| ID | Severity | Symptoms and verification | Cause and resolution | Changed files |
| --- | --- | --- | --- | --- |
| BH-10 | P2 | Seeking mid-crossfade in the music player cancelled the active fade timer prematurely and left `<audio>.volume` muted or stuck below `1`. Verified with 2 regression tests in `audio-engine.test.tsx`. | Replaced the effect-local `fadeTimer` variable with `fadeTimerRef` + `stopFade(restoreVolume)`, removed `pendingSeekSec` from the playback setup effect dependencies, and restored volume on pause, completion, and unmount. | `packages/obsidian-web/src/components/music/audio-engine.tsx`, `packages/obsidian-web/src/components/__tests__/audio-engine.test.tsx` |
| BH-11 | P2 | Clearing the music queue and immediately replaying the same track ID left `audio.dataset.trackId` matching the previous ID, preventing `audio.src` from reloading. Verified with `audio-engine.test.tsx`. | Cleared `delete audio.dataset.trackId` alongside `audio.removeAttribute('src')` when unloading the active track, and tracked `lastPlayNonceRef` to distinguish distinct play dispatches. | `packages/obsidian-web/src/components/music/audio-engine.tsx`, `packages/obsidian-web/src/components/__tests__/audio-engine.test.tsx` |
| BH-12 | P1 | `normalizeServerUrl` permitted several cloud-metadata and unspecified link-local IP/hostname forms (`0.0.0.0`, `::`, `169.254.0.0/16`, `100.100.100.200`, `::ffff:169.254.*`, `fd00:ec2::254`, `fe80::`, `metadata.goog`, `*.internal`), and `extractAuthCredentials` did not sanitize header-breaking whitespace/quote/control characters in Jellyfin tokens. Verified in `orbit-storage-security.test.ts` (3 tests). | Hardened `normalizeServerUrl` to strip trailing dots/brackets and reject restricted metadata/link-local addresses (while keeping `localhost`/`127.0.0.1`/LAN hosts working) and rejected `/[\r\n\0"\s]/` in extracted Jellyfin tokens. | `packages/obsidian-web/src/orbit/core/utilities.ts`, `packages/obsidian-web/src/orbit/ingestion/jellyfin-auth.ts`, `packages/obsidian-web/src/orbit/tests/orbit-storage-security.test.ts` |
| BH-13 | P2 | Self-update execution could fail on Windows when spawning bare `pnpm`, reload the UI prematurely after 12 client polls before the server actually went down/restarted, and miss override/env compose files in the Docker webhook. Verified in `updater.test.ts` (5 tests). | Used `pnpm.cmd` on `win32`, removed premature client-side reload at `attempts >= 12` when commit SHA had not changed or health drop had not occurred, and added `resolveComposeArgs()` supporting `REEL_COMPOSE_FILES`, override/prod auto-detection, and `--env-file .env`. | `packages/obsidian-web/src/lib/system/updater.ts`, `packages/obsidian-web/src/lib/system/update-client.ts`, `packaging/docker/obsidian/update-webhook.mjs`, `packages/obsidian-web/src/lib/system/__tests__/updater.test.ts` |
| BH-14 | P2 | Removing the active playing track via `removeFromQueue(index)` left stale `currentTimeSec`, `durationSec`, `buffering`, and `error`, did not bump `playNonce` if the next track shared an ID, and left `nowPlayingOpen: true` when removing the final track. Verified with 3 regression tests in `music-player-store.test.ts`. | Reset playback clocks/buffers/errors and bumped `playNonce` when replacing the active track, and cleared `nowPlayingOpen`, `buffering`, `error`, and clocks when the queue becomes empty. | `packages/obsidian-web/src/store/music-player-store.ts`, `packages/obsidian-web/src/store/__tests__/music-player-store.test.ts` |
| BH-15 | P2 | Switching accounts or logging out while `loadMyList()`, `syncWatchlistToServer()`, `toggleMyList` Undo, `toggleFavorite()`, or `togglePlayed()` was in flight allowed stale User A server responses, module-scoped `cachedDto`, or error rollbacks/undo callbacks to overwrite User B's state. Verified with 3 tests in `watchlist-store.test.ts`. | Added monotonic `watchlistSessionVersion` + `cachedDtoScope` validation across async boundaries, undo callbacks, and error rollbacks in `watchlist-store.ts`. | `packages/obsidian-web/src/store/watchlist-store.ts`, `packages/obsidian-web/src/store/__tests__/watchlist-store.test.ts` |
| BH-16 | P2 | Switching accounts or servers directly without passing through a signed-out state skipped resetting `useWatchlistStore`, `useMusicPlayerStore`, `useUiStore`, active video playback, and React Query caches in `Providers`, and left `pendingCount`/`saveQueue` stuck when `loadPreferences()` detected a direct scope change. Verified in `preferences-store.test.ts` (9 tests). | Tracked `prevSessionScopeRef` in `Providers` to clear stores, overlays, playback, and `queryClient` on authenticated scope transitions, and reset `saveQueue`/`pendingCount`/`lastSavedAt` on direct `scopeChanged` inside `loadPreferences()`. | `packages/obsidian-web/src/components/providers.tsx`, `packages/obsidian-web/src/store/preferences-store.ts`, `packages/obsidian-web/src/store/__tests__/preferences-store.test.ts` |
| BH-17 | P2 | Switching audio tracks in `usePlaybackStore` re-enabled default subtitles when `activeSubtitleIndex` was explicitly `null`, `extractExternalSubtitles` misjoined relative `DeliveryUrl`s missing a leading `/`, and `stopPlayback()` left stale stream metadata, track arrays, clocks, and `MediaSession` metadata behind. Verified in `playback-store.test.ts` (3 tests) and `e2e/player-preview.spec.ts` (4 passed). | Typed `subtitleStreamIndex?: number \| null` and preserved `null` across `switchAudioTrack`, normalized missing leading `/` on relative `DeliveryUrl` paths without mutating query parameters, and reset stream/track arrays, clocks, `forceTranscode`, and `navigator.mediaSession.metadata` in `stopPlayback()`. | `packages/obsidian-web/src/store/playback-store.ts`, `packages/obsidian-web/src/store/__tests__/playback-store.test.ts` |
| BH-18 | P2 | `OrbitSeerrService.testConnection()` only computed `normalizeServerUrl(override.baseUrl)` without rejecting restricted SSRF targets, sending probe requests straight to raw overridden URLs, and `getTitleDetail()` returned unvalidated non-HTTP trailer schemes verbatim. Verified with `orbit-seerr.test.ts` (4 tests). | Rejected invalid/restricted `override.baseUrl` inputs in `testConnection()` before creating `SeerrClient`, required a non-empty normalized target URL, and enforced `http:`/`https:` scheme validation via `sanitizeHttpTrailerUrl()` on `relatedVideos` URLs. | `packages/obsidian-web/src/orbit/seerr/service.ts`, `packages/obsidian-web/src/orbit/tests/orbit-seerr.test.ts` |
| BH-19 | P2 | Calling `ObsidianJellyfinSocket.connect()` repeatedly while `CONNECTING` tore down active sockets, and delayed `open`/`message`/`close` events from a superseded WebSocket after switching servers could emit stale server events or clear the new socket's keepalive timer and schedule duplicate reconnects. Verified in `socket.test.ts`. | Preserved in-flight `CONNECTING` sockets for matching URLs and guarded WebSocket listeners with `this.socket === ws && !this.stopped`. | `packages/obsidian-web/src/lib/jellyfin/socket.ts`, `packages/obsidian-web/src/lib/jellyfin/__tests__/socket.test.ts` |
| BH-20 | P2 | `ReelCaptionStage` left `rVfcHandle`/`rafHandle` non-null when a frame callback ran after video pause/end, blocking loop restarts on resume, and did not cancel cached-track microtasks across rapid switches or unmounts. Verified in `reel-caption-stage.test.tsx`. | Cleared `rVfcHandle`/`rafHandle` at frame-callback entry and guarded cached-track microtasks with an effect cancellation flag. | `packages/obsidian-web/src/components/player/reel-caption-stage.tsx`, `packages/obsidian-web/src/components/__tests__/reel-caption-stage.test.tsx` |
| BH-21 | P2 | `SlidingWindowRateLimiter` pruned expired entries above 4096 keys but had no LRU eviction cap, allowing unbounded map growth under active key bursts within a single rate-limit window. Verified in `orbit-core.test.ts`. | Added configurable `maxKeys` (default `4096`), LRU refresh on key access, and oldest-key eviction when pruning leaves size above `maxKeys`. | `packages/obsidian-web/src/orbit/core/utilities.ts`, `packages/obsidian-web/src/orbit/tests/orbit-core.test.ts` |
| BH-22 | P2 | `parseTimestampToSeconds()` rejected >3-digit subsecond fractions (`00:01:02.5000`) while accepting impossible clock fields (`00:01:60`), and `findActiveCues()` scanned backward linearly during silent gaps and truncated overlapping background cues spanning >30 entries. Verified in `reel-captions.test.ts` (6 tests). | Supported variable subsecond fractions, rejected invalid second/minute calendar bounds, and replaced bounded heuristic backtracking with memoized `WeakMap` `prefixMaxEnd` exact O(log N + K) pruning. | `packages/obsidian-web/src/lib/subtitles/caption-parser.ts`, `packages/obsidian-web/src/lib/subtitles/__tests__/reel-captions.test.ts` |
| BH-23 | P2 | `ingestUserEvents()` processed deduplicated duplicate retries (`INSERT OR IGNORE`, `inserted === 0`) for impression attribution and recommendation cache invalidation, letting client retries thrash cached ORBIT shelves. Verified in `orbit-core.test.ts`. | Returned `insertedEvents` for newly inserted rows (`changes > 0`) from `OrbitRepository.insertEvents()` and scoped attribution/invalidation in `ingestUserEvents()` strictly to `insertedEvents`. | `packages/obsidian-web/src/orbit/storage/repositories.ts`, `packages/obsidian-web/src/orbit/ingestion/events.ts`, `packages/obsidian-web/src/orbit/tests/orbit-core.test.ts` |
| BH-24 | P2 | Switching Jellyfin accounts or logging out did not clear queued `orbit-client.ts` events, `sentImpressions`, or `sessionStorage` attribution/session IDs, letting buffered User A events flush with User B's token, stranding bursts >40 items, and letting `sentImpressions` grow unbounded. Verified with 3 tests in `orbit-client.test.ts`. | Added `pendingScope` validation in `trackOrbitEvent`/`flushOrbitEvents`, chunked overflow flushing (>40 events), `MAX_SENT_IMPRESSIONS` (2000) eviction, and `resetOrbitClientForSessionChange()` wired into `Providers`. | `packages/obsidian-web/src/orbit/client/orbit-client.ts`, `packages/obsidian-web/src/components/providers.tsx`, `packages/obsidian-web/src/orbit/tests/orbit-client.test.ts` |
| BH-25 | P2 | Concurrent cold-start `getHomeRecommendations`/`getStatus` calls on an unsynced user triggered duplicate upstream Jellyfin `/Items` syncs, `backgroundSyncs` cleanup could delete a newer job on race, and `getOrbitService()` retained stale closed SQLite instances across `closeOrbitDb()`. Verified in `orbit-perf.test.ts` (4 tests). | Added per-user `foregroundSyncs` coalescing in `ensureSynced()`, identity-checked `backgroundSyncs` cleanup, and `getOrbitDbGeneration()` invalidation inside `getOrbitService()`. | `packages/obsidian-web/src/orbit/learning/pipeline.ts`, `packages/obsidian-web/src/orbit/storage/db.ts`, `packages/obsidian-web/src/orbit/tests/orbit-perf.test.ts` |
| BH-26 | P2 | `syncUserMusicCatalog()` omitted `redirect: 'error'` on credential-bearing Jellyfin `/Items` requests, and `OrbitMusicService.getMusicRecommendations()` swallowed 401/403 `OrbitAuthError` failures instead of failing closed. Verified in `obsidian-music.test.ts` (4 tests). | Enforced `redirect: 'error'` on upstream music sync requests and re-threw `OrbitAuthError` in `getMusicRecommendations()`. | `packages/obsidian-web/src/orbit/music/sync.ts`, `packages/obsidian-web/src/orbit/music/service.ts`, `packages/obsidian-web/src/orbit/tests/obsidian-music.test.ts` |
| BH-27 | P2 | Concurrent stale `getMusicRecommendations()` requests ran duplicate upstream music syncs, same-millisecond `recordEvent()` calls without explicit `eventId` collided on timestamp IDs, and `getOrbitMusicService()` retained closed SQLite handles after `closeOrbitDb()`. Verified in `obsidian-music.test.ts`. | Added `inFlightSyncs` coalescing per user, replaced `Date.now()` fallback IDs with `randomUUID()`, and keyed `musicServiceInstances` with `getOrbitDbGeneration()`. | `packages/obsidian-web/src/orbit/music/service.ts`, `packages/obsidian-web/src/orbit/tests/obsidian-music.test.ts` |
| BH-28 | P2 | `getObsidianDeviceId()` crashed if `localStorage` threw (`SecurityError`/`QuotaExceededError`), and `normalizeServerUrl()` did not reject non-HTTP schemes/embedded credentials or strip query/hash fragments before path joins. Verified in `client.test.ts` (3 tests). | Wrapped `localStorage` access in `try/catch` with in-memory UUID fallback, rejected non-HTTP schemes and embedded credentials, and stripped `search`/`hash` in `normalizeServerUrl()`. | `packages/obsidian-web/src/lib/jellyfin/client.ts`, `packages/obsidian-web/src/lib/jellyfin/__tests__/client.test.ts` |
| BH-29 | P2 | `SeerrClient.requestJson()` cleared its timeout timer as soon as response headers arrived, allowing stalled or hung `res.json()` response bodies to block indefinitely. Verified with `orbit-seerr.test.ts` (5 tests). | Moved `clearTimeout(timer)` into the `finally` block so the `AbortController` timeout remains active through response body parsing. | `packages/obsidian-web/src/orbit/seerr/client.ts`, `packages/obsidian-web/src/orbit/tests/orbit-seerr.test.ts` |
| BH-30 | P2 | `useAuthStore.logout()` awaited network `api.logout()` before clearing local session/persisted auth (locking users signed-in up to 15s offline and risking overwriting a subsequent re-login), `loginWithCredentials()` ignored server switches made mid-flight, and `removeServer()` left stale `quickConnect` & cached API state behind. Verified in `auth-verification.test.ts` (3 tests). | Cleared local session state synchronously in `logout()` before best-effort remote revocation, added `isSameActiveServer()` guards in `loginWithCredentials()`, and cleared `quickConnect` + `clearJellyfinApiCache()` in `removeServer()`. | `packages/obsidian-web/src/store/auth-store.ts`, `packages/obsidian-web/src/store/__tests__/auth-verification.test.ts` |
| BH-31 | P2 | `fetchJsonWithRetry()` in `jellyfin-sync.ts` cleared timers before `res.json()`, produced `NaN` delays on non-numeric/HTTP-date `Retry-After` headers, and lacked a `break` after reaching `retries` in its `catch` block (risking an infinite retry loop on repeated errors). Verified in `jellyfin-sync.test.ts` (2 tests). | Moved `clearTimeout(timer)` into `finally`, added `parseRetryAfterMs()` supporting integer seconds and HTTP-dates with bounds `[250, 5000]`, and broke cleanly on final retry exhaustion. | `packages/obsidian-web/src/orbit/ingestion/jellyfin-sync.ts`, `packages/obsidian-web/src/orbit/tests/jellyfin-sync.test.ts` |
| BH-32 | P2 | `VideoPlayer`'s ASS/SSA loader fetched external subtitle files without an `AbortController` or `res.ok` check, feeding HTTP error payloads into `assjs` and failing to abort superseded fetches on track switch or unmount. Verified in `video-player.test.tsx` (9 tests). | Passed an effect-scoped `AbortController.signal` into the ASS subtitle fetch, aborted it in cleanup, and returned early on non-OK HTTP statuses. | `packages/obsidian-web/src/components/player/video-player.tsx`, `packages/obsidian-web/src/components/__tests__/video-player.test.tsx` |
| BH-33 | P2 | `rerankWithMmr()` mutated input candidate `breakdown.mmrScore` in place across shared candidate lists and overrode `maxPerCollection` caps whenever `maxPerPrimaryGenre` exhausted candidates. Verified in `orbit-core.test.ts` (7 tests). | Cloned selected recommendation objects/breakdowns before setting `mmrScore`, relaxed only `maxPerPrimaryGenre` on the fallback pass, and stopped cleanly rather than exceeding `maxPerCollection` when eligible candidates already existed. | `packages/obsidian-web/src/orbit/ranking/diversity.ts`, `packages/obsidian-web/src/orbit/tests/orbit-core.test.ts` |
| BH-34 | P2 | `SystemUpdateSection` recreated a fresh `queryKey` array reference every render, resetting the 2s updater poll interval without in-flight overlap protection or `AbortSignal` cleanup on unmount, and leaked the copy-toast timeout on unmount. Verified in `system-update-section.test.tsx` (3 tests). | Memoized `queryKey` via `useMemo`, guarded polling ticks with `inFlight`/`disposed`/`AbortController` cleanup, and cleared `copiedTimerRef` on unmount and re-copy. | `packages/obsidian-web/src/components/settings/system-update-section.tsx`, `packages/obsidian-web/src/components/__tests__/system-update-section.test.tsx` |
| BH-35 | P2 | `fetchExternalEmbedding()` passed `ORBIT_EMBEDDING_ENDPOINT` directly to `fetch` without SSRF validation or `redirect: 'error'` and normalized vectors containing `NaN`/non-numeric entries. Verified in `orbit-core.test.ts` (8 tests). | Validated endpoints with `normalizeServerUrl()`, enforced `redirect: 'error'`, required finite numeric arrays `[16, 4096]`, and fell back to local semantic embeddings on rejection. | `packages/obsidian-web/src/orbit/features/semantic.ts`, `packages/obsidian-web/src/orbit/tests/orbit-core.test.ts` |
| BH-36 | P2 | `orbit/workers/cli.ts` closed SQLite immediately on `SIGINT`/`SIGTERM` while a tick was running, and `scheduler.ts` compared `postEmbeddedCount` against `getEmbeddingModelName()` instead of the active model prefix (misreporting counts when Ollama embeddings fell back or succeeded). Verified in `orbit-core.test.ts`. | Made signal shutdown idempotent and awaited active ticks (with a 5s bound) before closing SQLite, and aligned worker embedding counters on the resolved active model identifier. | `packages/obsidian-web/src/orbit/workers/cli.ts`, `packages/obsidian-web/src/orbit/workers/scheduler.ts`, `packages/obsidian-web/src/orbit/tests/orbit-core.test.ts` |
| BH-37 | P1 | `SeerrRequestDialog` showed an infinite `"Loading season availability from Seerr…"` spinner whenever `initialSeasons` was supplied (e.g., from `/discover/tv/[id]`) because disabled TanStack Query v5 queries keep `isPending === true` while idle; rapid double-clicks could also submit duplicate requests or leak selection/error state across items. Verified in `cycle10-ui-regressions.test.tsx`. | Gated loader/error display on `needsSeasonDetail && (detailQuery.isLoading \|\| detailQuery.isError)`, keyed selection/error state by `${mediaType}:${tmdbId}`, and added a synchronous `submittingRef` guard in `handleConfirm()`. | `packages/obsidian-web/src/components/orbit/seerr-request-dialog.tsx`, `packages/obsidian-web/src/components/__tests__/cycle10-ui-regressions.test.tsx` |
| BH-38 | P2 | `MusicSearchPage` kept rendering stale `keepPreviousData` results after clearing the query, masked search failures as empty results without a retry action, and ignored `?q=` query changes while mounted. Verified in `cycle10-ui-regressions.test.tsx`. | Keyed `MusicSearchContent` by `?q=`, disabled `keepPreviousData` when empty, gated `data` on non-empty non-error queries, and rendered an explicit `role="alert"` Retry banner on search errors. | `packages/obsidian-web/src/app/music/search/page.tsx`, `packages/obsidian-web/src/components/__tests__/cycle10-ui-regressions.test.tsx` |
| BH-39 | P2 | Favoriting a track in `MusicMiniPlayer`, `NowPlayingOverlay`, or `TrackRow` mutated isolated local component state instead of the shared queue, causing desync between views, reverted hearts across Next/Previous navigation, and unsafe rollback races. Verified in `music-player-store.test.ts` (4 tests) and `cycle10-ui-regressions.test.tsx`. | Added `setTrackFavorite(trackId, isFavorite)` with persistence to `useMusicPlayerStore`, shared queue favorite state across `MusicMiniPlayer`, `NowPlayingOverlay`, and `TrackRow`, and scoped error rollbacks by active track/storage scope. | `packages/obsidian-web/src/store/music-player-store.ts`, `packages/obsidian-web/src/components/music/mini-player.tsx`, `packages/obsidian-web/src/components/music/now-playing-overlay.tsx`, `packages/obsidian-web/src/components/music/track-row.tsx`, `packages/obsidian-web/src/store/__tests__/music-player-store.test.ts`, `packages/obsidian-web/src/components/__tests__/cycle10-ui-regressions.test.tsx` |
| BH-40 | P2 | `ExternalMediaCard` froze `availability` in initial component state at mount, ignoring subsequent polling/refetch transitions (`downloading` -> `available`), and displayed unclamped download percentages. Verified in `cycle10-ui-regressions.test.tsx`. | Replaced frozen state with base-checked `optimisticAvailability` keyed by `externalId` and upstream `item.availability`, and clamped displayed progress to `[0, 100]`. | `packages/obsidian-web/src/components/orbit/external-media-card.tsx`, `packages/obsidian-web/src/components/__tests__/cycle10-ui-regressions.test.tsx` |
| BH-41 | P2 | `OrbitOnboardingDialog` kept `Save preferences` disabled on empty catalogs even when format-only saving was explicitly offered, and `IntegrationsSection` could display stale Jellyfin probe latency/version after switching servers or unmounting. Verified in `cycle10-ui-regressions.test.tsx`. | Enabled format-only saves in `OrbitOnboardingDialog` when `availableGenres` and pickable items are empty, and added mount/request-ID/active-server guards plus `serverUrl`-scoped results in `IntegrationsSection`. | `packages/obsidian-web/src/components/orbit/orbit-onboarding-dialog.tsx`, `packages/obsidian-web/src/components/settings/integrations-section.tsx`, `packages/obsidian-web/src/components/__tests__/cycle10-ui-regressions.test.tsx` |
| BH-42 | P2 | Multi-disc album tracks played out of alignment when raw Jellyfin tracks were unsorted across discs, sibling album/artist/playlist routes could retain stale `favOverride`/local UI state without parameter remounts, and album/artist favorite toggles lacked busy guards or error feedback. Verified in `cycle11-ui-regressions.test.tsx`. | Keyed `AlbumDetailContent`, `ArtistDetailContent`, and `PlaylistDetailContent` by route `id`, unified `orderedTracks` from `discGroups` across play/shuffle/tracklist indexing, and added `favBusyRef` + base-keyed `favOverride` + `aria-pressed` + toast error feedback. | `packages/obsidian-web/src/app/music/album/[id]/page.tsx`, `packages/obsidian-web/src/app/music/artist/[id]/page.tsx`, `packages/obsidian-web/src/app/music/playlists/[id]/page.tsx`, `packages/obsidian-web/src/components/__tests__/cycle11-ui-regressions.test.tsx` |
| BH-43 | P2 | `MyListPage` swallowed all upstream Jellyfin failures via `Promise.allSettled()`, making error/Retry UI unreachable and falsely displaying empty collection states on network failures. Verified in `cycle11-ui-regressions.test.tsx`. | Surfaced total-failure rejection to React Query `isError`, tracked per-tab `failedTabs` flags, and gated error/Retry rendering on `listQuery.isError \|\| activeTabFailed`. | `packages/obsidian-web/src/app/my-list/page.tsx`, `packages/obsidian-web/src/components/__tests__/cycle11-ui-regressions.test.tsx` |
| BH-44 | P2 | `MusicFavoritesPage` masked upstream fetch failures as empty favorites and rendered blank panels on empty sub-tabs (`Songs`/`Albums`/`Artists`). Verified in `cycle11-ui-regressions.test.tsx`. | Added `role="alert"` + Retry handling for `favQuery.isError`, `aria-pressed` attributes on filter buttons, and tab-specific empty state headings (`visibleCount === 0`). | `packages/obsidian-web/src/app/music/favorites/page.tsx`, `packages/obsidian-web/src/components/__tests__/cycle11-ui-regressions.test.tsx` |
| BH-45 | P2 | `MediaActions` ORBIT `Not interested` Undo toast mutated against the current prop `item.Id` if the user navigated before clicking Undo (and `perform()` lacked a synchronous guard), while `FloatingNav` left broken `<img>` tags on failed avatar URLs. Verified in `cycle11-ui-regressions.test.tsx`. | Bound `itemId`/`itemName` inside mutation variables so Undo always clears feedback on the hidden item, added `busyRef` synchronous guarding, and added `onError` avatar fallback to initials in `FloatingNav`. | `packages/obsidian-web/src/components/media/detail/media-actions.tsx`, `packages/obsidian-web/src/components/layout/floating-nav.tsx`, `packages/obsidian-web/src/components/__tests__/cycle11-ui-regressions.test.tsx` |
| BH-46 | P2 | `BrowseLibraryView` and `MediaDetailPage` (`children`) replaced already-loaded grid items with a full-page error state whenever pagination `fetchNextPage()` failed (`catalogQuery.isError` / `children.isError`), and `BrowseLibraryView`'s `IntersectionObserver` lacked a `isFetchNextPageError` guard. Verified in `cycle12-ui-regressions.test.tsx`. | Preserved loaded pages when `items.length > 0` / `childItems.length > 0`, added inline `role="alert"` Retry loading more controls for `isFetchNextPageError`, and gated auto-fetch on `!isFetchNextPageError`. | `packages/obsidian-web/src/components/media/browse-library-view.tsx`, `packages/obsidian-web/src/components/media/detail/media-detail-page.tsx`, `packages/obsidian-web/src/components/__tests__/cycle12-ui-regressions.test.tsx` |
| BH-47 | P2 | `HomePage` left optimistic ORBIT `'like'`/`'clear'` feedback overrides stuck highlighted on API errors without feedback, lacked `.catch()` recovery on `'not_interested'` Undo, and failed open (`canRequest: true`) on `ExternalMediaCard` before `seerrStatusQuery` resolved or on error. Verified in `cycle12-ui-regressions.test.tsx`. | Rolled back `feedbackOverrides` to prior state + notified on failure, added Undo failure restoration + error toast, and gated `canRequest` strictly on `Boolean(seerrStatusQuery.data?.enabled && seerrStatusQuery.data?.canRequest)`. | `packages/obsidian-web/src/app/page.tsx`, `packages/obsidian-web/src/components/__tests__/cycle12-ui-regressions.test.tsx` |
| BH-48 | P2 | `VideoPlayer` converted explicit `activeSubtitleIndex === null` (subtitles off) to `undefined` during DirectStream/Transcode `onError` fallback (re-enabling default subtitles), read stale closure `currentTimeSec` in `onError`, and omitted `startTicks`, `audioStreamIndex`, `subtitleStreamIndex`, and `queue` when clicking `"Switch to compatibility mode"`. Verified in `cycle12-ui-regressions.test.tsx` & `e2e/player-preview.spec.ts` (4 passed). | Passed `store.activeSubtitleIndex` (`number \| null`), live `store.currentTimeSec`, `store.activeAudioIndex`, and `store.queue` across both `onError` fallback stages and Compatibility Mode recovery. | `packages/obsidian-web/src/components/player/video-player.tsx`, `packages/obsidian-web/src/components/__tests__/cycle12-ui-regressions.test.tsx` |
| BH-49 | P3 | `Combobox` keyboard `End`/`ArrowUp` handling computed an out-of-range `-1` active index when `enabled.length === 0`, and `useSearchHistory.remove()` filtered a stale render snapshot instead of fresh `localStorage` state. Verified in `cycle12-ui-regressions.test.tsx`. | Guarded `handleKey` on `if (enabled.length === 0) return;` and updated `useSearchHistory.remove()` to filter fresh `readRecent(key)`. | `packages/obsidian-web/src/components/ui/combobox.tsx`, `packages/obsidian-web/src/components/search/use-reel-search.ts`, `packages/obsidian-web/src/components/__tests__/cycle12-ui-regressions.test.tsx` |

## Performance and resource results

- Forty standalone loopback runtime-config requests had a **4.0 ms median** and **7.3 ms p95**. These measurements include local browser and HTTP overhead.
- With a fixture identity provider, sign-in became usable in **233–270 ms** across seven fresh Chromium contexts. The 89,940-byte WebP was requested once at tested widths of 1024px and up. The 320px, 375px, and 768px layouts made zero artwork requests.
- The ORBIT cache tests confirmed one identity call per distinct token during concurrent requests and a stale-cache response within 150 ms while simulated catalog sync took 250 ms. The identity map now retains at most 512 verified entries.
- The startup suite passed at 4× Chromium CPU throttling. Real fixture playback confirmed that a short stall stays below the indicator threshold, a longer stall displays the indicator, and resumed progress clears it.
- A Chromium session switched between Password and Quick Connect 85 times. After the first ten cycles, the post-GC DOM and event listener counts held at 235 nodes and 355 listeners. Used JavaScript heap rose from 5.93 MB at startup to 8.87 MB at cycle 85. The single session leaves long-run heap behavior inconclusive.
- A clean before-and-after production timing baseline was unavailable. The measurements describe this build and synthetic workloads.

## Security and integrity

Unauthenticated standalone requests to recommendations, Seerr administration, and software updates returned HTTP 401 with `Cache-Control: no-store`. Fixture tests covered disabled or invalid identities, administrator access checks, server and user isolation, retained data and preference changes, and Seerr request permissions. Dependency audits covered both production and development trees. Infrastructure actions were exercised through mocks.

Custom Jellyfin server selection remains available by default for self-hosting. It lets Reel make upstream requests for user-selected servers. For a deployment with users outside the operator's trust boundary, configure approved Jellyfin URLs, disable custom server selection, and restrict outbound network access to expected services. This review did not verify live proxy, TLS, DNS, or network policy.

## Verification and release assessment

| Check | Result |
| --- | --- |
| `pnpm lint`, `pnpm check:types`, `pnpm test`, `pnpm build:worker` | Cycle 12 latest post-fix run passed: `tsc --noEmit` (0 errors), `eslint .` (0 errors), Vitest **44/44 files, 173/173 tests passed**, and `build:worker` (**37 JS modules**) succeeded cleanly. |
| Development Playwright & HTTP sweep (Cycle 2, `http://127.0.0.1:3100`) | Passed **35 passed, 3 opt-in live-server skipped, 0 failed** across 13 suites (`carousel-interaction`, `loading-animation`, `login`, `music`, `navigation-ready`, `navigation-seamless`, `orbit`, `player-preview`, `reel-captions`, `reel-search`, `seerr`, `settings`, `ui-polish-qa`). Live HTTP probes confirmed `/api/runtime-config -> 200`, `/api/system/update` (GET/POST) `-> 401`, `/api/recommendations -> 401`, `/api/orbit/seerr/config -> 401`, nonexistent route `-> 404`. |
| Standalone Production Build & Verification (Cycles 3, 5, 8, 9, 10, 11 & 12, `http://127.0.0.1:3101`) | `REEL_DIST_DIR=.next-verify-prod` `next build` and `build:worker` (37 JS modules) succeeded (`0` errors; default `.next/standalone` remained locked by external PID on port `3000`). Cycle 12 standalone Chromium Playwright run (`orbit`, `player-preview`, `reel-search`, `seerr`) passed **11 passed, 0 skipped, 0 failed** after prior full 13-spec sweeps (`0 failed`; `firefox` project not configured in `playwright.config.ts`). |
| `pnpm build`, `pnpm build:worker` | Passed. The standalone app served HTTP requests and the worker completed a one-shot pass on an isolated SQLite database with zero reported errors. |
| Chromium development regression | 57 passed, seven live-only tests skipped. |
| Chromium standalone regression | 46 passed, seven live-only tests skipped. The 11 development-showcase tests ran in development, and the standalone build returned the expected HTTP 404 for that route. |
| Firefox and WebKit controls and search | 20 controls and 10 search scenarios passed. Two Chromium-only touch scenarios and two live search scenarios were skipped. |
| Firefox and WebKit media | 36 player and media-detail scenarios passed. Four playback scenarios were skipped in Windows WebKit because its bundled browser could not decode the fixture. |
| Dependency audits | `pnpm audit` and `pnpm audit --prod` reported zero known vulnerabilities. |
| Clean-checkout CI | Passed on the code checkpoint `0f6add8`. [GitHub Actions run](https://github.com/Maticcm/reel/actions/runs/47365916323) |

### Remaining limitations

- Seven live Jellyfin browser scenarios require a dedicated configured server. Real Seerr requests, Quick Connect approval on a second device, authenticated streaming codec variations, and production-scale catalogs remain unverified.
- Docker, proxy and TLS configuration, and upgrade or restart behavior require verification against the intended deployment. The local worker used fixture SQLite data and did not connect to a real embedding provider.
- The Windows WebKit media suite lacks support for the repository's H.264 and AAC fixture. Accessibility checks use automation and keyboard interaction, with assistive-technology and real-device testing still open.

### Assessment

| Category | Score | Basis and deductions |
| --- | ---: | --- |
| Functionality | 91 | Major journeys passed with fixtures. The live catalog, Seerr, and Quick Connect approval paths were unavailable. |
| Stability | 90 | Both runtime modes launched, repeated browser suites passed on covered routes, and the worker ran on a fresh and fixture-populated database. No long-running production soak was available. |
| Reliability | 89 | Tested retries, rollback, stale replies, session expiry, concurrent identity checks, and cached and uncached recommendations. Fault recovery in a deployed reverse proxy or updater remains unverified. |
| Performance | 83 | Local smoke measurements and throttled, buffered, and cached flows passed. No large live library, long session, network saturation, or production baseline was available. |
| Security | 84 | Privileged authorization was tightened, cross-user fixtures passed, and both dependency audits were clear. Internet-facing traffic and live infrastructure still require deployment review. |
| UI and UX | 91 | Reviewed responsive navigation, controls, feedback, forms, and keyboard and reduced-motion behavior. No assistive-technology user study was performed. |
| Responsiveness | 94 | Sign-in passed all seven widths and other major flows passed device-sized fixtures. Native TV and mobile browsers on real hardware were unavailable. |
| Code quality | 89 | Focused changes passed local lint, types, unit, build, and browser checks. Existing dev tooling peer-range and SQLite experimental warnings remain. |
| Production readiness | 82 | Standalone artifact and worker are verified locally. Docker runtime, reverse proxy, real Jellyfin and Seerr, and operational update/restart need deployment smoke tests. |
| Testing coverage | 90 | Major paths had runtime coverage and two regression passes. Live-only cases, specific codecs and devices, and extended infrastructure tests remain open. |

### Current Investigation State & Next Planned Checks

- **Completed Cycles (Cycles 1–12)**: `BH-10`–`BH-49` resolved with regression unit suites (`44/44` files, `173/173` tests), clean `tsc`/`eslint`/`next build`/`build:worker` (37 JS modules), and verified standalone Chromium HTTP + Playwright coverage (`orbit`, `player-preview`, `reel-search`, `seerr` in Cycle 12 + Cycles 5/8/9/11 sweeps on `http://127.0.0.1:3101`, `0 failed`).
- **Next Planned Investigation (Cycle 13)**: Deep audit of player subcomponents (`player-menus.tsx`, `player-timeline.tsx`), ORBIT ranking/profile/candidate modules (`src/orbit/candidates/**`, `src/orbit/profiles/**`), and Jellyfin helper libraries (`src/lib/jellyfin/{images,items,media-detail,search,music-queries}.ts`) while leaving Agent #2's reserved files untouched.
- **Unverified / Environment-Gated**: Real Docker Desktop daemon execution, live external Jellyfin/Seerr server integration suites, non-Chromium Playwright projects (only `chromium` is defined in `playwright.config.ts` in this cycle), and real-device TV/mobile Safari/Chrome hardware playback.

**Verdict.** The verified standalone build is suitable for a controlled self-hosted rollout. Production sign-off remains conditional on live Jellyfin and Seerr checks and the operator's Docker, proxy, and update configuration.

### Agent #2 Cycle 1 — BH-A2-001

- **Severity and status** P2 accessibility. Reproduced 2026-12-04 22:13 CET. Fixed in `be15787` on `origin/main`. Cycle 1 file reservations released.
- **Reproduction and cause** Open Settings → Playback, focus Reel Signature under Reel Captions preset, then press Arrow Down. Focus and selection stay on Reel Signature. The custom buttons declared radio roles but had no radio-group keyboard handling, and all four buttons were separate Tab stops.
- **Fix and files** Native grouped radio inputs inside the existing styled labels in `packages/obsidian-web/src/components/settings/subtitle-appearance-section.tsx` provide Arrow selection, one Tab stop, and a visible focus outline. The existing preview and saved-preference path handle native selection changes.
- **Regression and verification** The new browser test in `packages/obsidian-web/e2e/reel-captions.spec.ts` failed before the fix on Arrow Down. After the fix, Chromium, Firefox, and WebKit verified Arrow Down and Arrow Right, Tab leaving the group, the matching preview, and persistence after sync and reload. The caption suite passed 10 tests. Two playback-fixture tests skipped on Windows WebKit because its browser lacks the bundled H.264/AAC decoder. Targeted ESLint and Git whitespace checks passed.
- **Coordination** Agent #1 preserved the Agent #2 reservation through its Cycle 12 checkpoint. The browser suite used an isolated server and fixture account.

### Agent #2 Cycle 2 — BH-A2-002

- **Severity and status** P2 reliability. Reproduced 2026-12-04 22:17 CET. Fix verified and pushed in `a2b83c0` to `origin/main`. Remote ancestry verified after fetching. Cycle 2 reservations released.
- **Reproduction** In Settings, change Show technology badges, delay that Jellyfin write, and change it back. Release the first write while holding the second. Before the fix, the visible switch shows the second value while the account-scoped local cache contains the first.
- **Cause and fix** A successful response wrote its request snapshot to local storage despite a newer edit already being visible. `packages/obsidian-web/src/store/preferences-store.ts` now writes the latest in-memory preferences to the local cache while retaining the acknowledged snapshot for server rollback.
- **Regression and verification** The new browser test in `packages/obsidian-web/e2e/settings.spec.ts` reproduced the old local value and verified the corrected cache and eventual sync. Both Settings browser fixture tests passed, including failure rollback and cross-user isolation. One opt-in live test skipped. All nine preference store unit tests, targeted ESLint, and Git whitespace checks passed.
- **Coordination** No Agent #1 or Agent #3 source files were needed. The report update is serialized through an exclusive file handle.

### Agent #3 Cycle 1 — BH-A3-001

- **Severity and surface** P2, sign-in during automatic Jellyfin discovery. Confirmed December 4, 2026 at 22:16 CET.
- **Reproduction** With motion enabled, open `/login` in a fresh browser session with one configured Jellyfin server and a public profile. At 320 × 568, hold the public server-info response until the page shows discovery, then release it. Observe the first frames as the server row, sign-in tabs, and password form appear.
- **Symptom and cause** The tabs overlapped the server row by up to 52 CSS px. The password input reached up to 241 CSS px below the glass in the Edge frame probe. Independent Motion layout projections moved the form and resized the glass on different trajectories while the server row entered normal flow. The exiting discovery message also briefly appeared over the profile row.
- **Fix** Keep the glass bounds and outer form wrapper in the same layout as the sign-in section. End the discovery placeholder immediately when the stage changes. The section, sign-in methods, and backdrop retain their existing motion.
- **Files** `packages/obsidian-web/src/app/login/page.tsx` and `packages/obsidian-web/e2e/login.spec.ts`.
- **Verification** The new Chromium regression failed on a 52 px overlap before the fix. All five sign-in Playwright tests, targeted ESLint, and TypeScript checks passed after it. Edge sampled 45 frames at each of 320 × 568, 390 × 844, 568 × 320, and 1440 × 900. The row gap stayed at least 12 CSS px and the password input stayed at least 68 CSS px within the glass. The browser checks used fixture Jellyfin responses.
- **Evidence** Local Agent #3 directory `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`. The matched before and after frames are `sign-in-long-title-before-320x568.png` and `sign-in-long-title-after-320x568.png`. The responsive captures use `sign-in-discovery-after-{width}x{height}.png`.
- **Status** Verified and pushed as commit 3088267dbe2753428fdbe3fc8b5caf644358803c on branch codex/reel-agent3-bh-a3-001. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #2 Cycle 3 — BH-A2-003

- **Severity and status** P2 accessibility. Reproduced 2026-12-04 22:19 CET. Fix verified and pushed in `e61695a` to `origin/main`. Remote ancestry verified after fetching. Cycle 3 reservations released.
- **Reproduction and cause** Open Play Queue with several tracks, focus a Remove button, and press Enter. The button unmounts and focus leaves the current queue action, forcing keyboard users to start over to remove another track.
- **Fix and files** `packages/obsidian-web/src/components/music/queue-drawer.tsx` transfers focus on removal to the next row or the preceding row at the end of the list. When the queue becomes empty the close button receives focus. The transfer runs only when the removed control was focused.
- **Regression and verification** The updated `packages/obsidian-web/e2e/music.spec.ts` failed before the fix and passed afterward. It verifies repeated keyboard removal and the empty-queue fallback on mobile. Music navigation and uninterrupted playback passed. One live navigation case skipped. Targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** Queue files were reserved separately from Agent #1 player components and Agent #3 sign-in work.

### Agent #1 Cycle 13 — BH-50

- **Severity and status** P2 playback & navigation reliability. Reproduced and fixed 2026-12-04 22:21 CET. Fixed in `dbf0195` on `main` and pushed to `origin/main` (verified `HEAD === origin/main`). Reservations released.
- **Reproduction and cause** During playback in `VideoPlayer`, opening Settings -> Compatibility Transcode or Stream Quality called `startPlayback(itemId, ...)` with dropped audio/queue/subtitle state (and coerced explicit `subtitleStreamIndex: null` = Subtitles Off to `undefined`, re-enabling default subtitles) and stale closure `currentTimeSec`. Opening Chapters & Queue and selecting another episode called `startPlayback` directly without updating the `/watch/[id]` route or running `stopPlayback(false)` route transition cleanup.
- **Fix and files** Updated `packages/obsidian-web/src/components/player/video-player.tsx` so `onForceTranscode`, `onSelectQuality`, `onError` fallback stages, and the error recovery button read live `usePlaybackStore.getState()`, preserve `audioStreamIndex`, explicit `subtitleStreamIndex` (`null` stays `null`), `queue`, live playback timestamp, and `store.item?.Id ?? itemId`, and keep `fallbackStageRef.current` in sync. Updated `onPlayQueueItem` to seek to `0` for the current item or navigate via `router.replace('/watch/<id>?t=0', { scroll: false })` for other queued items.
- **Regression and verification** Added two component regressions in `packages/obsidian-web/src/components/__tests__/cycle13-ui-regressions.test.tsx`. Ran `pnpm --filter @obsidian/web check:types` (`tsc --noEmit`: 0 errors), `pnpm --filter @obsidian/web lint` (`eslint .`: 0 errors), `pnpm --filter @obsidian/web exec vitest run` (**45/45 files, 175/175 tests passed**), `pnpm --filter @obsidian/web build:worker` (37 JS modules), and standalone production `REEL_DIST_DIR=.next-verify-prod next build` + Chromium Playwright `e2e/player-preview.spec.ts` on `http://127.0.0.1:3101` (**4 passed, 0 failed**).

### Agent #3 Cycle 2 — BH-A3-002

- **Severity and surface** P2, server management on the sign-in page. Confirmed December 4, 2026 at 22:21 CET.
- **Reproduction** With a configured fixture server and a 568 × 320 viewport, open `/login` and activate **Servers** with Enter from the top of the page. Keyboard focus reaches the Jellyfin server URL input, but about 91% of that field is below the viewport.
- **Cause and fix** The focus call suppressed native scrolling. Use native scrolling when transferring focus to the server address field.
- **Files** `packages/obsidian-web/src/app/login/page.tsx` and `packages/obsidian-web/e2e/login.spec.ts`.
- **Verification** The new Chromium regression reproduced a viewport intersection ratio of 0.087 before the fix and verified full field visibility plus focus restoration after Back. All six sign-in Playwright tests, targeted ESLint, and TypeScript checks passed. Edge confirmed the whole focused field at 568 × 320 and 667 × 375, with Quick Connect and keyboard method switching still usable.
- **Evidence** Local Agent #3 captures `strict-landscape-servers-568.png` and `strict-landscape-servers-after-568.png` in `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`.
- **Status** Verified and pushed as commit b9b21297c11406c25bd71837cc8d02496561d822 on branch codex/reel-agent3-bh-a3-002. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #2 Cycle 4 — BH-A2-004

- **Severity and status** P2 accessibility. Reproduced 2026-12-04 22:22 CET. Fix verified and pushed in `be3f6c1` to `origin/main`. Remote ancestry verified after fetching. Cycle 4 reservations released.
- **Reproduction and cause** Open My List at 320 CSS pixels, focus My List, and press Arrow Left to wrap to Continue Watching. The keyboard handler focused and selected the new tab while suppressing all scrolling. Before the fix its right edge was approximately 131 CSS pixels beyond the group.
- **Fix and files** `packages/obsidian-web/src/components/obsidian/motion-primitives.tsx` now scrolls a clipped focus target into view within the horizontal group. The page itself keeps its vertical scroll position.
- **Regression and verification** The new browser test in `packages/obsidian-web/e2e/my-list.spec.ts` failed before the fix and passed afterward on Chromium, Firefox, and WebKit. It checks wraparound in both directions and unchanged page scroll. The 10-case Chromium carousel, My List, and search run passed. Targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** Held separate reservations from Agent #1 player and Agent #3 sign-in work.

### Agent #3 Cycle 3 — BH-A3-003

- **Severity and surface** P2, password focus after selecting a public profile. Confirmed December 4, 2026 at 22:23 CET.
- **Reproduction** At 568 × 320 or 667 × 375, open a configured fixture server on `/login` and select the public profile under Password or Quick Connect. The username fills and the password field gains focus, but the field stays entirely below the viewport.
- **Cause and fix** Both password-focus paths suppressed native scrolling. Use native scrolling on direct focus and on focus after switching from Quick Connect.
- **Files** `packages/obsidian-web/src/app/login/page.tsx` and `packages/obsidian-web/e2e/login.spec.ts`.
- **Verification** Both new Chromium regressions failed with zero viewport intersection before the fix. All eight sign-in Playwright tests, targeted ESLint, and TypeScript checks passed after it. Edge showed the full focused password field at 568 × 320, 667 × 375, and 320 × 568 from both methods.
- **Evidence** Local Agent #3 captures `profile-focus-before-{true,false}.png` and `profile-focus-after-{true,false}.png` in `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`. The true suffix denotes Quick Connect.
- **Status** Verified and pushed as commit ca47bf50433478e1e55f800009798e2c38647d34 on branch codex/reel-agent3-bh-a3-003. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #2 Cycle 5 — BH-A2-005

- **Severity and status** P1 navigation reliability. Reproduced 2026-12-04 22:24 CET. Fix verified and pushed in `11122b6` to `origin/main`. Remote ancestry verified after fetching. Cycle 5 reservations released.
- **Reproduction and cause** Open Movies, hover the My List link until a fixture request responds, then click My List. The route reaches its error boundary because navigation prefetch used the page query key but omitted the failure status each tab reads.
- **Fix and files** `packages/obsidian-web/src/lib/jellyfin/queries.ts` now owns the shared My List collection request. The My List page and `packages/obsidian-web/src/lib/navigation/prefetch.ts` both use it, including per-tab errors and shared Retry behavior.
- **Regression and verification** The new browser test in `packages/obsidian-web/e2e/my-list.spec.ts` fails on the original prefetched route and verifies normal My List rendering, a Favorites-only error, and recovery after Retry. Both My List browser tests passed on Chromium, Firefox, and WebKit. All ten targeted Chromium navigation tests, nine navigation and Cycle 11 unit tests, targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** The existing BH-43 direct-load failure and Retry behavior remains covered. Agent #1 and Agent #3 source changes were excluded.

### Agent #1 Cycle 13 — BH-51

- **Severity and status** P2 routing & error recovery. Reproduced and fixed 2026-12-04 22:24 CET. Fixed in `ab88f93` on `main` and pushed to `origin/main` (verified `HEAD === origin/main`). Reservations released.
- **Reproduction and cause** Navigating to `/music/genre/<malformed%ZZ>` called unguarded `decodeURIComponent(name)`, throwing `URIError` into the route error boundary. When `fetchMusicGenreDetail` failed (`isError`) or returned empty `{ albums: [], tracks: [] }`, `MusicGenreContent` rendered neither an error alert/Retry control nor an empty-state explanation, leaving a blank page below the header; navigation across genres also reused unkeyed state.
- **Fix and files** Updated `packages/obsidian-web/src/app/music/genre/[name]/page.tsx` with local `safeDecodeGenre()` (`decodeURIComponent` with `try/catch` fallback), `key={genreName}` on `MusicGenreContent`, a `role="alert"` error card with a `Retry` button calling `genreQuery.refetch()`, and a clear empty-state panel with a link back to `/music`.
- **Regression and verification** Added `BH-51` route recovery test in `packages/obsidian-web/src/components/__tests__/cycle13-ui-regressions.test.tsx`. Ran `pnpm --filter @obsidian/web check:types` (`tsc --noEmit`: 0 errors), `pnpm --filter @obsidian/web lint` (`eslint .`: 0 errors), `pnpm --filter @obsidian/web exec vitest run` (**45/45 files, 176/176 tests passed**), `pnpm --filter @obsidian/web build:worker` (37 JS modules), and standalone production `REEL_DIST_DIR=.next-verify-prod next build` + Chromium Playwright `e2e/music.spec.ts` on `http://127.0.0.1:3101` (**1 passed, 0 failed**).

### Agent #3 Cycle 4 — BH-A3-004

- **Severity and surface** P3, Quick Connect to Password visual handoff. Confirmed December 4, 2026 at 22:25 CET.
- **Reproduction** With motion enabled, open Quick Connect on a configured fixture server and wait for the six-digit code. Select the public profile to switch to Password. At 568 × 320 or 1440 × 900 the outgoing code and instructions show through the incoming password form.
- **Cause and fix** The outgoing and incoming panes faded in the same space. End the outgoing Quick Connect pane immediately and retain the incoming form animation.
- **Files** `packages/obsidian-web/src/app/login/page.tsx` and `packages/obsidian-web/e2e/login.spec.ts`.
- **Verification** Edge recorded up to 29 CSS px of code and password-field overlap before the fix and no overlapping frames afterward at 568 × 320, 320 × 568, and 1440 × 900. The new Chromium regression reproduced concurrent visible panes before the fix. All nine sign-in Playwright tests, targeted ESLint, and TypeScript checks passed after it.
- **Evidence** Local Agent #3 captures `crossfade-before-568.png` and `crossfade-after-568.png` in `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`.
- **Status** Verified and pushed as commit 8863201bfc0d563a1008454582710d3523a454bb on branch codex/reel-agent3-bh-a3-004. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #2 Cycle 6 — BH-A2-006

- **Severity and status** P2 accessibility. Reproduced 2026-12-04 22:28 CET. Fix verified and pushed in `656af1e` to `origin/main`. Remote ancestry verified after fetching. Cycle 6 reservations released.
- **Reproduction and cause** Add a title to My List, focus Dismiss notification, then move the pointer over and away from the toast. The shared paused flag clears on mouse exit even though focus is still there, removing the notification and its focused button.
- **Fix and files** `packages/obsidian-web/src/components/obsidian/toast-provider.tsx` now tracks hover and focus independently. Auto-dismiss resumes when neither condition applies and uses the existing remaining duration.
- **Regression and verification** The new browser test in `packages/obsidian-web/e2e/toast.spec.ts` failed before the fix and now passes on Chromium, Firefox, and WebKit. It holds focus beyond the 4.5-second timer and checks eventual dismissal once focus leaves. The full targeted Chromium media and notification run passed 17 tests. Targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** Agent #1 player and Agent #3 settings changes were excluded.

### Agent #1 Cycle 13 — BH-52

- **Severity and status** P2 player scrubbing reliability. Reproduced and fixed 2026-12-04 22:28 CET. Fixed in `2273e6b` on `main` and pushed to `origin/main` (verified `HEAD === origin/main`). Reservations released.
- **Reproduction and cause** Scrubbing `PlayerTimeline` previewed the pointer position via `onScrubPreview`, updating `currentTimeSec` (`scrubPreviewSec`), and if a touch/mouse drag ended via `pointercancel`, `finishDrag` committed `clampedCurrent` (the mid-drag preview timestamp) as an unwanted seek. `lostpointercapture` had no handler, leaving `dragging`/`scrubPreviewSec` stuck until another scrub, and `durationSec <= 0` clamped `safeDuration = 1` so clicking or arrow/End keys at `durationSec === 0` emitted seeks (`1s`, `10s`) and `aria-valuemax="1"`.
- **Fix and files** Updated `packages/obsidian-web/src/components/player/player-timeline.tsx` to snapshot `dragStartTimeRef` on pointer down, invoke `onScrubCancel` (or fall back to `dragStartTimeRef.current`) on `pointercancel` / `lostpointercapture`, guard pointer and keyboard scrubbing and percentage math on `hasKnownDuration = Number.isFinite(durationSec) && durationSec > 0`, and set `aria-valuemax` to `0` when unknown. Wired `onScrubCancel={() => setScrubPreviewSec(null)}` in `packages/obsidian-web/src/components/player/video-player.tsx`.
- **Regression and verification** Added `BH-52` unit test in `packages/obsidian-web/src/components/__tests__/cycle13-ui-regressions.test.tsx`. Ran `pnpm --filter @obsidian/web check:types` (`tsc --noEmit`: 0 errors), `pnpm --filter @obsidian/web lint` (`eslint .`: 0 errors), `pnpm --filter @obsidian/web exec vitest run` (**45/45 files, 177/177 tests passed**), `pnpm --filter @obsidian/web build:worker` (37 JS modules), and standalone production `REEL_DIST_DIR=.next-verify-prod next build` + Chromium Playwright `e2e/player-preview.spec.ts` on `http://127.0.0.1:3101` (**4 passed, 0 failed**).

### Agent #3 Cycle 5 — BH-A3-005

- **Severity and surface** P2, keyboard navigation in mobile Settings. Confirmed December 4, 2026 at 22:28 CET.
- **Reproduction** At 320 × 568 or 568 × 320, focus Playback in the Settings category list and press Enter. Focus lands on the document body when the list unmounts. Focus is lost again when activating **All Settings**.
- **Cause and fix** Mobile Settings replaced the active control without transferring focus to the new view. Focus the category heading on entry and restore focus to the originating list button or profile shortcut on return. A direct category URL falls back to that category's button.
- **Files** `packages/obsidian-web/src/app/settings/page.tsx` and `packages/obsidian-web/e2e/settings.spec.ts`.
- **Verification** The Chromium regression failed on the missing Playback heading focus before the fix and passed for both Playback and the Account shortcut afterward. Three Settings tests passed and the opt-in live server test skipped. Targeted ESLint and TypeScript passed. Edge confirmed visible heading and trigger focus at 320 × 568 and 568 × 320, and that keyboard focus stayed on the category button at 768 × 1024 and 1440 × 900. Screen-reader output was not tested.
- **Evidence** Local Agent #3 captures `settings-playback-320.png`, `settings-playback-after-320.png`, `settings-back-568.png`, and `settings-back-after-568.png` in `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`.
- **Status** Verified and pushed as commit a065032fe95af40ca7babb7e7dd9a3a04ece600f on branch codex/reel-agent3-bh-a3-005. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #2 Cycle 7 — BH-A2-007

- **Severity and status** P2 reliability. Reproduced 2026-12-04 22:30 CET. Fix verified and pushed in `c42785d` to `origin/main`. Remote ancestry verified after fetching. Cycle 7 reservations released.
- **Reproduction and cause** Open an existing playlist while Jellyfin returns 503 for its tracks endpoint. The page reported Playlist not found and had no way to retry because the absent query result was treated as a missing playlist regardless of the error.
- **Fix and files** `packages/obsidian-web/src/app/music/playlists/[id]/page.tsx` now shows an accessible load error and a Retry action for recoverable query failures. HTTP 404 retains the missing-playlist message.
- **Regression and verification** The updated `packages/obsidian-web/e2e/music.spec.ts` reproduced the false missing message, then verified recovery of the playlist and its track rows, plus the genuine missing-item state. Both Chromium music fixture tests, targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** Agent #1 player and Agent #3 sign-in and settings changes were excluded.

### Agent #3 Cycle 6 — BH-A3-006

- **Severity and surface** P2, keyboard focus obscured by the floating mobile navigation. Confirmed December 4, 2026 at 22:30 CET.
- **Reproduction** At 320 × 568, open `/settings?section=playback`, focus the Playback heading, and press Tab. The maximum streaming-quality selector receives focus entirely behind the bottom dock. Further Tab stops can hit the same problem in narrow portrait and short landscape.
- **Cause and fix** The document scrollport accounted for the fixed header only. Add bottom scroll padding when the floating mobile dock is present, including its bottom safe-area allowance. This restores the focused control's visibility for the path covered by WCAG 2.4.11.
- **Files** `packages/obsidian-web/src/app/globals.css`, `packages/obsidian-web/src/components/layout/floating-nav.tsx`, and `packages/obsidian-web/e2e/settings.spec.ts`.
- **Verification** The Chromium regression measured the focused selector's bottom about 70 CSS px below the dock's top before the fix and verified clearance afterward. The combined login and Settings suite passed 13 tests and skipped the opt-in live server test. Targeted ESLint and TypeScript passed. Edge checked 18 Tab stops at each of 14 viewports from 320 × 568 through 3840 × 2160, including 568 × 320 and 667 × 375, with zero sampled controls behind the dock. Real-device safe areas and browser zoom were not verified.
- **Evidence** Local Agent #3 captures `settings-focus-occlusion-320.png` and `settings-focus-dock-after-320.png` in `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`.
- **Status** Verified and pushed as commit d13b6d387e958d31fe9010caf3cefa57dbc43f88 on branch codex/reel-agent3-bh-a3-006. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #1 Cycle 14 — BH-53

- **Severity and status** P2 watchlist & user-data consistency. Reproduced and fixed 2026-12-04 22:32 CET. Fixed in `52d9206` on `main` and pushed to `origin/main` (verified `HEAD === origin/main`). Reservations released.
- **Reproduction and cause** In `useWatchlistStore`, Undo toast `onAction` handlers for `toggleFavorite` (removing a favorite) and `togglePlayed` (marking unwatched) called `void userDataApi.markFavoriteItem(...)` / `markPlayedItem(...)` without handling network rejections, causing unhandled Promise rejections and leaving optimistic `IsFavorite` / `Played` UI overrides stuck out of sync. In-session `toggleFavorite` and `togglePlayed` also lacked per-item sequence checks so an out-of-order delayed rejection could overwrite a newer toggle, and `toggleMyList` Undo restored a stale `previous` snapshot that wiped concurrent edits to other items.
- **Fix and files** Updated `packages/obsidian-web/src/store/watchlist-store.ts` with `favoriteOpSeq` / `playedOpSeq` / `myListSyncSeq` sequencing helpers cleared in `resetForSessionChange()`, stale-reply guards in both success/error paths, error-catching rollback + user error toasts on Favorite and Played Undo actions, and non-destructive My List Undo re-insertion at `removedIndex` onto current `myListIds`.
- **Regression and verification** Added three store regressions in `packages/obsidian-web/src/store/__tests__/watchlist-store.test.ts`. Ran `pnpm --filter @obsidian/web check:types` (`tsc --noEmit`: 0 errors), `pnpm --filter @obsidian/web lint` (`eslint .`: 0 errors), `pnpm --filter @obsidian/web exec vitest run` (**45/45 files, 180/180 tests passed**; `watchlist-store.test.ts` 6/6 passed), and `pnpm --filter @obsidian/web build:worker` (37 JS modules).

### Agent #2 Cycle 8 — BH-A2-008

- **Severity and status** P2 reliability. Reproduced 2026-12-04 22:32 CET. Fix verified and pushed in `e4414aa` to `origin/main`. Remote ancestry verified after fetching. Cycle 8 reservations released.
- **Reproduction and cause** Move one playlist track while its Jellyfin request is held. A different row still offers Move and Remove against the old order because only the initiating entry ID was tracked as pending.
- **Fix and files** `packages/obsidian-web/src/app/music/playlists/[id]/page.tsx` now guards mutations synchronously and disables playlist edit actions until the current request and refresh settle.
- **Regression and verification** The updated `packages/obsidian-web/e2e/music.spec.ts` failed before the fix because the second row remained enabled. It now verifies disabled movement and unavailable removal while the first write is held, and restored controls against the new order after completion. All three targeted Chromium music tests passed, including a separate rerun with the removal assertions. Targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** Agent #1 and Agent #3 source changes were excluded.

### Agent #2 Cycle 9 — BH-A2-009

- **Severity and status** P2 artwork reliability. Reproduced 2026-12-04 22:34 CET. Fix verified and pushed in `fef8425` to `origin/main`. Remote ancestry verified after fetching. Cycle 9 reservations released.
- **Reproduction and cause** Open Night Crossing at a 900 CSS-pixel viewport while Jellyfin returns 503 for alternate backdrop widths and still serves the base backdrop. The shared image component treated the selected candidate as the only source and immediately showed a placeholder.
- **Fix and files** `packages/obsidian-web/src/components/obsidian/jellyfin-image.tsx` retries the base URL once if a different responsive candidate fails, and keeps the existing placeholder when the base also fails.
- **Regression and verification** The new browser case in `packages/obsidian-web/e2e/reel-media-pages.spec.ts` failed against the original component. The corrected behavior passed in Chromium, Firefox, and WebKit, including the placeholder when both URLs fail. The Chromium media-detail suite passed 17 tests. Targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** Agent #1 and Agent #3 source changes were excluded.

### Agent #1 Cycle 14 — BH-54

- **Severity and status** P2 hero accessibility & navigation reliability. Reproduced and fixed 2026-12-04 22:35 CET. Fixed in `a3ca717` on `main` and pushed to `origin/main` (verified `HEAD === origin/main`). Reservations released.
- **Reproduction and cause** In `HeroBillboard`, when Jellyfin returned a clear-logo image URL that failed to load (`404`/network error), there was no `onError` fallback so a broken `<img>` icon rendered while `<h1 className="sr-only">` kept the visible title hidden. When a valid clear-logo loaded, `alt={activeItem.Name}` duplicated the `sr-only` `<h1>` announcement, and `/watch/${activeItem.Id}` / `/item/${activeItem.Id}` interpolated raw `activeItem.Id` without `encodeURIComponent` or missing-ID guards.
- **Fix and files** Updated `packages/obsidian-web/src/components/media/hero-billboard.tsx` to track `failedLogoUrl`, fall back cleanly to the visible `<h1 className="obsidian-type-hero">` on `onError`, mark decorative clear-logos `alt=""` (avoiding duplicate title speech), URL-encode `activeItem.Id` in `/watch/` and `/item/` links, and disable My List when `activeItem.Id` is missing.
- **Regression and verification** Added `BH-54` regression in `packages/obsidian-web/src/components/__tests__/cycle14-ui-regressions.test.tsx`. Ran `pnpm --filter @obsidian/web check:types` (`tsc --noEmit`: 0 errors), `pnpm --filter @obsidian/web lint` (`eslint .`: 0 errors), `pnpm --filter @obsidian/web exec vitest run` (**46/46 files, 181/181 tests passed**), `pnpm --filter @obsidian/web build:worker` (37 JS modules), and standalone production `REEL_DIST_DIR=.next-verify-prod next build` + Chromium Playwright `e2e/orbit.spec.ts` on `http://127.0.0.1:3101` (**1 passed, 0 failed**).

### Agent #3 Cycle 7 — BH-A3-008

- **Severity and surface** P2, external search result rendering. Confirmed December 4, 2026 at 22:36 CET.
- **Reproduction** With the fixture Seerr service enabled, search for Moana and choose **Include external results**. A result without a poster crashes the page into its error state. This also reproduces with BH-A3-007 reverted.
- **Cause and fix** When both the artwork source and recorded responsive failure were absent, an optional-chain comparison could evaluate true and dereference the null failure record. Check for the failure record before comparing either source value. The existing poster fallback now renders for absent artwork.
- **File** `packages/obsidian-web/src/components/obsidian/jellyfin-image.tsx`.
- **Verification** The existing external-search scenario reproduced the error boundary before the fix and passed afterward. The combined Chromium search and media detail suite passed all 23 tests, including the responsive rendition retry. Targeted ESLint and TypeScript passed. Edge displayed the fallback card at 320 × 568, 568 × 320, and 1440 × 900.
- **Evidence** Local Agent #3 directory `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`. The baseline failure screenshot is in `BH-A3-007-baseline-external/` and after captures use `external-artwork-after-{width}.png`.
- **Status** Verified and pushed as commit 320ad2b211e10efaf8a29b17fd7dd4b6fdc47299 on branch codex/reel-agent3-bh-a3-008. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #2 Cycle 10 — BH-A2-010

- **Severity and status** P2 music reliability. Reproduced 2026-12-04 22:37 CET. Fix verified and pushed in `91cb1d3` to `origin/main`. Remote ancestry verified after fetching. Cycle 10 reservations released.
- **Reproduction and cause** Play Telemetry One and open Lyrics while Jellyfin returns 503. The lyrics query swallowed the error and cached a missing result, so the drawer reported that lyrics were unavailable and offered no retry.
- **Fix and files** `packages/obsidian-web/src/lib/jellyfin/music-queries.ts` returns the missing result for a 404 and propagates other failures. `packages/obsidian-web/src/components/music/now-playing-overlay.tsx` shows a retryable load error while keeping the message for tracks with no lyrics.
- **Regression and verification** The updated browser test in `packages/obsidian-web/e2e/music.spec.ts` failed against the original drawer, then recovered lyrics through Retry after a 503. A second track with a 404 kept the unavailable state. The three Chromium music tests passed, with a separate successful rerun of the expanded lyrics scenario. Targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** Agent #1 and Agent #3 source edits were excluded.

### Agent #3 Cycle 7 — BH-A3-007

- **Severity and surface** P2, keyboard focus in global search. Confirmed December 4, 2026 at 22:34 CET.
- **Reproduction** At 320 × 568, 568 × 320, or 1440 × 900, open global search with the keyboard from the mobile dock or desktop header and press Escape. Focus returns to the page body and the next Tab restarts the page focus sequence.
- **Cause and fix** The compact search input used React autofocus before the dialog could record the opening control. Let the existing dialog autofocus the first control and restore the launcher's focus on close.
- **Files** `packages/obsidian-web/src/components/search/search-experience.tsx` and `packages/obsidian-web/e2e/reel-search.spec.ts`.
- **Verification** The Chromium regression failed on the missing launcher focus before the fix and passed afterward on the mobile dock and desktop header. Edge confirmed the empty dialog fit at all three viewports and that the launcher regained visible keyboard focus after Escape. The combined Chromium search and media detail suite passed 23 tests after the separately published BH-A3-008 artwork guard. Targeted ESLint and TypeScript passed.
- **Evidence** Local Agent #3 directory `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`. The initial focus failure is captured in `BH-A3-007-before/`. The post-close focus ring is shown in `global-search-return-focus-after-568.png`.
- **Status** Verified and pushed as commit 5ea849bbf0a48c9b24ad3f65d0cc83ecb120c03b on branch codex/reel-agent3-bh-a3-007. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #2 Cycle 11 — BH-A2-011

- **Severity and status** P2 catalog reliability. Reproduced 2026-12-04 22:41 CET. Fix verified and pushed in `39a70ee` to `origin/main`. Remote ancestry verified after fetching. Cycle 11 reservations released.
- **Reproduction and cause** Open Season 1 while Jellyfin returns one episode per response with an explicit total of two. Reel stops at the first response because it treats every response shorter than the requested 200 entries as the end.
- **Fix and files** `packages/obsidian-web/src/lib/jellyfin/media-detail.ts` uses the reported total to continue capped pages and preserves the no-progress stop. The short-page heuristic still applies when the server omits the total.
- **Regression and verification** The new browser case in `packages/obsidian-web/e2e/reel-media-pages.spec.ts` failed against the original loader. It now verifies offsets 0 and 1 and both episode rows in Chromium, Firefox, and WebKit. All 18 Chromium media-detail cases, targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** BH-46 covered errors during catalog pagination. This fix covers an episode-list fetch terminating before the reported count. Agent #1 and Agent #3 source edits were excluded.

### Agent #1 Cycle 15 — BH-55

- **Severity and status** P2 Seerr integration reliability. Reproduced and fixed 2026-12-04 22:41 CET. Fixed in `8b6ac20` on `main` and pushed to `origin/main` (verified `HEAD === origin/main`). Reservations released.
- **Reproduction and cause** In `src/orbit/seerr/client.ts`, `extractDownloadProgress()` added `size` to `total` while substituting `0` for missing `sizeLeft` (reporting a false `100%` completion or `NaN` on non-finite inputs) and allowed oversized `sizeLeft > size` to drag multi-item totals below zero; `getTrending()` let explicit `mediaType: 'person'` entries pass because `Boolean(item.title || item.name)` short-circuited; and `findUserByJellyfin()` compared `jellyfinUserId` strictly without hyphen/case normalization.
- **Fix and files** Updated `packages/obsidian-web/src/orbit/seerr/client.ts` so `extractDownloadProgress` requires finite positive `size` and finite `sizeLeft` clamped to `[0, size]`, `getTrending` rejects explicit non-`movie`/non-`tv` `mediaType` items, and `findUserByJellyfin` normalizes hyphen/case differences when matching `jellyfinUserId`.
- **Regression and verification** Added regression tests in `packages/obsidian-web/src/orbit/tests/orbit-seerr.test.ts`. Ran `pnpm --filter @obsidian/web check:types` (`tsc --noEmit`: 0 errors), `pnpm --filter @obsidian/web lint` (`eslint .`: 0 errors), `pnpm --filter @obsidian/web exec vitest run` (**46/46 files, 182/182 tests passed**; `orbit-seerr.test.ts` 6/6 passed), `pnpm --filter @obsidian/web build:worker` (37 JS modules), and standalone production `REEL_DIST_DIR=.next-verify-prod next build` + Chromium Playwright `e2e/seerr.spec.ts` on `http://127.0.0.1:3101` (**1 passed, 0 failed**).

### Agent #2 Cycle 12 — BH-A2-012

- **Severity and status** P2 episode navigation. Reproduced 2026-12-04 22:43 CET. Fix verified and pushed in `34c5611` to `origin/main`. Remote ancestry verified after fetching. Cycle 12 reservations released.
- **Reproduction and cause** Open an episode with no SeasonId, ParentId pointing to its series, and a known season number. Reel treats the series ID as the season ID, so the Season 1 link opens the series and the episode request is scoped to the wrong ID.
- **Fix and files** `packages/obsidian-web/src/components/media/detail/media-detail-page.tsx` resolves the series parent independently, uses a matching season number when there is no explicit season, and preserves season membership for list entries missing SeriesId.
- **Regression and verification** The updated browser tests in `packages/obsidian-web/e2e/reel-media-pages.spec.ts` verify series and season links, the current episode marker, season membership, and clicking through to Season 1, with and without SeriesId. The original implementation failed on the wrong season link. Five focused Chromium cases and four Firefox and WebKit sparse-metadata cases passed. Targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Coordination** Agent #1 and Agent #3 source edits were excluded.

### Agent #2 Cycle 13 — BH-A2-013

- **Severity and status** P2 installed-app reliability. Reproduced 2026-12-04 22:46 CET. Fix verified and pushed in `ea85385` to `origin/main` from an isolated worktree atop the integrated branch. Chromium install and the two service-worker unit checks passed again there. Remote ancestry verified after fetching. Cycle 13 reservations released.
- **Reproduction and cause** Serve the Reel worker from a clean browser context and return 503 for `/reel-logo-light.svg` during installation. The single `Cache.addAll` operation rejects, and the worker never controls the page.
- **Fix and files** `packages/obsidian-web/public/sw.js` caches the required manifest and lets branding downloads settle independently. An unavailable branding asset no longer aborts installation.
- **Regression and verification** The new browser case in `packages/obsidian-web/e2e/pwa.spec.ts` uses the real worker and an isolated HTTP fixture. Chromium, Firefox, and WebKit verified activation and offline access to a successfully cached logo. The failed response was absent from the cache. Both existing service-worker unit checks, targeted ESLint, and Git whitespace checks passed.
- **Coordination** BH-01 restored the tracked worker. This fix addresses failure during installation. Agent #1 and Agent #3 source edits were excluded.

### Agent #1 Cycle 15 — BH-56

- **Severity and status** P2 UI metadata formatting & edge-case safety (**fixture verified**). Reproduced and fixed 2026-12-04 22:45 CET. Fixed in `9b64614` on `main` and pushed to `origin/main` from isolated worktree `reel-agent1-wt` atop `2fb1d2c` (verified `HEAD === origin/main`). Reservations released.
- **Reproduction and cause** In `MediaInfoSheet`, `formatBitrate()` returned `'—'` for missing bitrates and checked `!bps || bps <= 0` without checking `Number.isFinite`, so missing video track bitrates appended a stray `· —` separator to the video spec summary and `Infinity`/`NaN` rendered `Infinity Mbps` or `NaN kbps`. File sizes always divided by `1_073_741_824` without finite checks or unit scaling, displaying `0.01 GB` / `0.00 GB` for MB/KB-scale clips and `NaN GB` / `Infinity GB` on invalid inputs.
- **Fix and files** Updated `packages/obsidian-web/src/components/media/media-info-sheet.tsx` so `formatBitrate()` returns `null` for non-finite/non-positive values (omitted cleanly by `.filter(Boolean)` in video track lines while falling back to `'—'` in the Container table) and added `formatFileSize()` with finite bounds and KB/MB/GB unit selection.
- **Regression and verification** Added `BH-56` unit regression in `packages/obsidian-web/src/components/__tests__/cycle15-ui-regressions.test.tsx`. Ran `pnpm --filter @obsidian/web check:types` (`tsc --noEmit`: 0 errors), `pnpm --filter @obsidian/web lint` (`eslint .`: 0 errors), `pnpm --filter @obsidian/web exec vitest run` (**47/47 files, 183/183 tests passed**), and `pnpm --filter @obsidian/web build:worker` (37 JS modules) inside the isolated worktree against integrated `origin/main`.

### Agent #2 Cycle 14 — BH-A2-014

- **Severity and status** P2 installed-app reliability. Reproduced 2026-12-04 22:49 CET. Fix verified and pushed in `f3f51bc` to `origin/main`. Rechecked Chromium PWA, worker unit tests, and TypeScript after fast-forwarding the isolated worktree. Remote ancestry verified. Cycle 14 reservations released.
- **Reproduction and cause** Install the actual worker, update the logo response without changing the worker script, and request the logo again. Cache-first reads never reached the origin while a prior copy was cached.
- **Fix and files** `packages/obsidian-web/public/sw.js` serves the cached response and refreshes the allowlisted asset in the background. The worker keeps the refresh alive with the fetch event and retains the prior copy when network requests fail.
- **Fixture verification** The updated browser tests in `packages/obsidian-web/e2e/pwa.spec.ts` failed against the original cache when the fixture changed the artwork. Both PWA cases passed in Chromium, Firefox, and WebKit. Both service-worker unit tests, targeted ESLint, Git whitespace checks, and the production build passed.
- **Live verification** A clean production browser context connected to the authorized Jellyfin account and exercised password sign-in, opening the Movies catalog, focusing the genre filter, opening an actual title, browser Back, refresh with the session intact, and opening Playback quality options. The worker controlled the browser and cached the app logo. The asset rollout fault was reproduced only in isolation. One sample measured 1,591 ms sign-in, 411 ms to a visible catalog card, and 254 ms to the title hero. The browser reported zero page exceptions. Controls were inspected without changing Jellyfin preferences or playing media.
- **Coordination** The existing live smoke reached the Settings page but failed because it looked for the Playback combobox under the default category. The read-only production probe opened the Playback category explicitly. Agent #1 and Agent #3 source edits were excluded.

### Agent #2 Cycle 15 — BH-A2-015

- **Severity and status** P2 live QA reliability. Reproduced 2026-12-04 22:51 CET. Fix verified and pushed in `9468cfd` to `origin/main`. Remote ancestry verified after fetching. Cycle 15 reservations released.
- **Reproduction and cause** The opt-in live test signed in, reached Movies, and opened its genre filter. It then waited for Maximum streaming quality while Settings was still on the default category.
- **Fix and files** `packages/obsidian-web/e2e/reel-live.spec.ts` selects Playback before inspecting the quality control. The test takes its connection information from environment variables and disables browser recordings to avoid retaining login data.
- **Live verification** A fresh Chromium context on a local standalone build passed the corrected read-only test against real Jellyfin. It verified sign-in, Movies and genre keyboard focus, opening the Playback quality list, and mobile overflow. No preference selection or media progress was written. Targeted ESLint, TypeScript, and whitespace checks passed.
- **Coordination** This was a false negative in the test. The actual Playback menu also passed in the separate production probe in BH-A2-014. Agent #1 and Agent #3 source edits were excluded.

### Agent #2 Cycle 16 — BH-A2-016

- **Severity and status** P2 catalog functionality. Reproduced 2026-12-04 22:56 CET. Fix verified and pushed in `41bcd24` to `origin/main`. Remote ancestry verified from the isolated worktree. Cycle 16 reservations released.
- **Live reproduction and cause** On Movies, the genre picker showed only All genres even though catalog pages loaded. Direct account-scoped checks showed the legacy `/Items/Filters` returned HTTP 200 with zero genres. `/Items/Filters2` returned 17 and `/Genres` independently reported 17 entries. Reel only read the legacy response.
- **Fix and files** `packages/obsidian-web/src/lib/jellyfin/queries.ts` prefers the modern recursive filter query and extracts genre names. It keeps compatibility with the legacy endpoint when the modern response is empty or unsupported.
- **Live verification** A fresh local Reel session on the authorized Jellyfin account paged from 72 to 144 rendered cards, sorted A–Z, applied Drama and received 22 results, opened Series, and restored the Movies sort and genre on Back. No shared playback history, favorites, watchlists, playlists, or preferences were modified.
- **Fixture verification** `packages/obsidian-web/e2e/catalog-genres.spec.ts` failed against a modern-only genre response before the fix. Modern and legacy cases passed afterward. Ten Chromium browser cases, four navigation unit cases, targeted ESLint, TypeScript, Git whitespace checks, and the production build passed.
- **A2 live assessment** Authentication, catalog reads, film detail, history, browser refresh, Playback settings opening, worker registration, genre filtering, sorting, and bounded pagination have direct live browser evidence. Worker failure injection remains fixture-verified. Progress persistence and other account mutations were outside this read-only session.
- **Coordination** Playback and short-landscape playback controls remain with Agent #1 and Agent #3 while this cycle covers catalog browsing.

### Agent #2 Cycle 17 — BH-A2-017

- **Severity and status** P2 search interaction. Reproduced 2026-12-04 23:01 CET. Fix verified and pushed in `286d596` to `origin/main`. Remote tip verified from the isolated worktree. Cycle 17 reservations released.
- **Live reproduction and cause** Typing in full-page Search opened a suggestion list positioned above the type and filter controls. Chromium reported suggestion text intercepting pointer clicks directed at Episodes. The popup used the search field as its containing block and began before the filter controls.
- **Fix and files** `packages/obsidian-web/src/app/globals.css` positions the full-page suggestion popup below the complete search workspace. An initial in-flow approach moved the controls on dismissal and was replaced before publication.
- **Live verification** A fresh Chromium session against the authorized Jellyfin account passed exact, partial, and typo search, metadata filtering, the Episodes interaction, and mobile keyboard navigation. The live test account had no search matches for Playlists; other selected media types returned results. No shared account state was changed.
- **Fixture verification** The click-through regression in `packages/obsidian-web/e2e/reel-search.spec.ts` failed before the fix. All seven Chromium search cases passed. Firefox and WebKit both passed the two focused pointer and layout checks. The production build, TypeScript, targeted ESLint, and whitespace checks passed.
- **Coordination** Agent #3's quick-search focus work was kept separate. The fix and validation ran against integrated main from Agent #2's isolated worktree.

### Agent #2 Cycle 18 — BH-A2-018

- **Status** Live verified. No product defect identified in this sample.
- **Live evidence** In Chromium, the authorized account opened the Series catalog and switched seasons on a real series. Reload restored the selected season and showed 23 episode rows. An episode's season breadcrumb returned to the selected season, and the episode list marked the current episode.
- **Test correction** The initial probe selected a Home card while the previous page was still visible during the client transition. Waiting for the Series heading fixed the probe and allowed a valid comparison.
- **Scope** Read-only navigation. No media playback, preferences, or shared account history changed.

### Agent #2 Cycle 19 — BH-A2-019

- **Status** Live verified. No product defect identified in this sample.
- **Live evidence** A fresh Chromium device signed in, opened Settings → Account, confirmed Sign out, and received a successful Jellyfin logout response. Jellyfin returned HTTP 401 for a read using the previous session. A protected My List visit then redirected to login and resumed My List after reconnecting. The probe signed out its second session.
- **Test correction** The initial probe omitted selecting Account from the default General pane. Opening Account produced the verified flow.
- **Scope** The probe used a unique device identifier. No other session, saved preferences, or shared playback history was changed.

### Agent #2 Cycle 20 — BH-A2-020

- **Scope** Live My List, Favorites, and Continue Watching on navigation and reload.
- **Result** The isolated Chromium context read the live Jellyfin display preferences successfully. Both visits returned zero cards for Favorites and Continue Watching, and My List had zero saved entries in the test profile. The page showed all three corresponding empty states and each selected collection was marked checked.
- **Verification** One local Playwright Chromium case against live Jellyfin passed in 5.4s. The profile did not provide populated data for these collections. The check made no list, favorite, or playback-state changes.
- **GitHub** Report-only cycle. No source fix or regression was confirmed.

### Agent #2 Cycle 21 — BH-A2-021

- **Scope** Live authenticated mobile navigation and browser history in a 360 CSS pixel Chromium touch viewport.
- **Result** The dock selected Home, Movies, and Series when those pages were visible. Back and Forward restored the corresponding page and dock selection. My List opened through the account menu and Back restored Series. The tested pages fit the viewport horizontally.
- **Verification** One Playwright Chromium case against live Jellyfin passed in 6.1s. No shared account data was changed.
- **GitHub** Report-only cycle. No source fix or regression was confirmed.

### Agent #2 Cycle 22 — BH-A2-022

- **Scope** Live touch quick search in Chromium at 390 × 844 and 568 × 320 CSS pixels.
- **Result** The dock opened search and focused the input. The close button dismissed the dialog. With live suggestions displayed, hit testing confirmed that Open full search received the tap. Reel dismissed the dialog and opened the full results with the query in the URL. In landscape, opening the top result and going Back restored the query and results. A further Back restored Movies.
- **Verification** Two Playwright Chromium probes against live Jellyfin passed in 7.1s each. The viewport sizes emulated touch hardware. This did not test a physical device or its software keyboard.
- **GitHub** Report-only cycle. No source fix or regression was confirmed.

### Agent #2 Cycle 23 — BH-A2-023

- **Scope** Live media cast links and search navigation from a 390 × 844 Chromium touch viewport.
- **Result** A cast link sent the correct person filter to Jellyfin and returned two live catalog items. The person heading and result grid survived reload. Back restored the original detail URL and page. Opening the cast link again and clearing filters restored the unfiltered Search heading and URL.
- **Verification** One Playwright Chromium case against live Jellyfin passed in 6.9s. The initial probe looked for the separate Top Match section on a queryless cast landing page. The rerun verified the appropriate Library results grid. No account data was changed.
- **GitHub** Report-only cycle. No source fix or regression was confirmed.

### Agent #2 Cycle 24 — BH-A2-024

- **Scope** Live Technical file specifications from More actions at 390 × 844 and 568 × 320 CSS pixels.
- **Result** The movie detail sheet exposed Container and Video tracks, focused its visible Close panel button, and returned focus to More actions on Escape. In landscape the panel reached content below its fold through scrolling and closed on a tap without navigating away.
- **Verification** Two Playwright Chromium probes against live Jellyfin passed in 5.1s each. The check covered the read-only information sheet without starting playback.
- **GitHub** Report-only cycle. No source fix or regression was confirmed.

### Agent #2 Cycle 25 — BH-A2-025

- **Severity** P3. Reproduced 2026-12-04 23:17 CET.
- **Reproduction** Open Movies, select A–Z, and let the next catalog request fail. The first page remains visible with Retry loading more, while the header incorrectly reads Unable to load catalog. Reproduced by aborting only page two in the browser against the live library. Jellyfin still served page one normally.
- **Cause and fix** The header used the aggregate query error flag, which is also set by a next-page error. The header now uses the same no-items error condition as the full-page error view, preserving the total while loaded items remain. The inline retry continues to describe the pagination failure.
- **Modified files** `packages/obsidian-web/src/components/media/browse-library-view.tsx` and `packages/obsidian-web/src/components/__tests__/cycle12-ui-regressions.test.tsx`. The BH-46 regression now checks that the title count survives the next-page failure.
- **Verification** The new assertion failed before the patch and all four tests in the regression suite passed afterward. TypeScript, targeted ESLint, and diff whitespace checks passed. The live Chromium retest matched the order from Jellyfin for all 36 Recently added entries and all 36 initial A–Z entries. With the injected failure the first page remained usable. Removing the fault and tapping Retry appended 36 more entries in order, for 72 distinct titles. No library or playback data was changed.
- **GitHub** Fix `d11bb19600c3d073138e6794e0a99bc22ed2a56d` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 26 — BH-A2-026

- **Scope** Live Home library shortcuts, their Jellyfin parent scope, and browser history in a Chromium touch viewport.
- **Result** One library returned zero titles and showed the expected empty state on both open and reload. The Movies library returned 36 titles on each visit. Reel sent the correct parent ID and rendered the first page in the server's order. Back restored Home and Your Libraries for both shortcuts.
- **Verification** Two Playwright Chromium probes against live Jellyfin passed in 7.5s and 7.8s. No library or playback data was changed.
- **GitHub** Report-only cycle. No source fix or regression was confirmed.

### Agent #2 Cycle 27 — BH-A2-027

- **Severity** P2. Reproduced 2026-12-04 23:21 CET.
- **Reproduction** Open a movie from the second page of the sorted Movies catalog, use the dock to open Movies again, then open a title from a different scroll position. Back through both details and catalogs lands at the second Movies position when returning to the first Movies entry. In the live 390 × 844 Chromium touch viewport, the original 7,406 px position became 1,928 px.
- **Cause and fix** Scroll positions used a URL as their key. Distinct visits to the same URL replaced the saved value. The navigation runtime now adds a unique key to each entry's existing browser history state, then saves and restores scroll by that key. The route location still gates restoration on destination readiness.
- **Modified files** `packages/obsidian-web/src/components/navigation/navigation-runtime.tsx` and `packages/obsidian-web/e2e/navigation-ready.spec.ts`. The browser regression checks Back and Forward through two separate Movies entries.
- **Verification** The fixture and live self-hosted run failed before the patch. Afterward the live run restored 7,406 px on the original visit and retained 1,928 px on the second. Chromium navigation-ready 9/9, the seamless-navigation fixture 1 passed with its optional integration case skipped, the focused Firefox and WebKit history checks 4/4, navigation unit tests 4/4, TypeScript, targeted ESLint, and diff checks passed. The first Chromium suite had a trace-file cleanup failure while other Playwright processes shared the results parent; the isolated rerun passed all cases.
- **GitHub** Fix `541d3d66603ebb4e76a80206890f9fc18d025053` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 28 — BH-A2-028

- **Scope** Live Movies artwork retry, fallback, and navigation recovery using a Chromium touch viewport.
- **Result** The browser blocked one poster's responsive requests. Reel retried and displayed the allowed base image. With both sources blocked, the fallback retained the card's dimensions and the detail link's accessible name. After removing the fault and returning from detail, the real poster loaded at the same size.
- **Verification** One Playwright Chromium case against live Jellyfin passed in 8.0s. Request failures were confined to the browser. The probe made no shared account or catalog changes.
- **GitHub** Report-only cycle. No source fix or regression was confirmed.

### Agent #1 Cycle 16 — BH-57

- **Severity** P2. Audited 2026-12-04 23:21 CET.
- **Summary** Initial `preferredAudioLang` resolution and `switchAudioTrack` could continue streaming track 0 via static `DirectPlay` even when a non-default audio stream was selected, and `resolvePreferredSubtitleIndex` could select an unselectable `SubtitleDeliveryMethod.Encode` stream omitted from `externalSubtitles`.
- **Root cause and fix** In `packages/obsidian-web/src/store/playback-store.ts`, `startPlayback` now resolves `preferredAudioLang` against preloaded `MediaSources` (with one bounded follow-up `getPostedPlaybackInfo` re-negotiation when `getItem` omitted `MediaSources` and resolved audio differs from default) and sets `EnableDirectPlay: false` when non-default audio is chosen (preserving `DirectPlay` fallback only when the server returns neither a `TranscodingUrl` nor `SupportsDirectStream`). `extractExternalSubtitles` now runs before `resolvePreferredSubtitleIndex`, restricting subtitle selection and `DefaultSubtitleStreamIndex` fallback to streams present in `externalSubtitles`. Existing `api_key=` and relative `DeliveryUrl` handling was preserved.
- **Modified files** `packages/obsidian-web/src/store/playback-store.ts` and `packages/obsidian-web/src/store/__tests__/playback-store.test.ts` (+4 unit tests).
- **Verification** Fixture checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **47/47 files, 187/187 tests**, `pnpm build:worker` 37 JS modules). Live standalone Playwright verification against the configured test server passed (`e2e/reel-items-live.spec.ts` 40.2s + `e2e/reel-live.spec.ts` 6.0s; 2/2 passed). Read-only inspection + restored state; no credentials stored.
- **GitHub** Fix commit `a20d14b4fcd4875a0f07044f00fb26b11c00ed02` (`a20d14b`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #2 Cycle 29 — BH-A2-029

- **Severity** P3. Reproduced 2026-12-04 23:26 CET.
- **Reproduction** On a narrow browser viewport, open a movie with several cast entries and use Tab through the cast links. Links near the right edge can receive focus while the last 5–10 CSS pixels and the right edge of their focus outline are clipped. Observed at 390 × 844 against the live Jellyfin catalog.
- **Cause and fix** The scrollport had no room for an outside focus outline, and native sequential focus left partially visible cards in place. The cast strip now reserves outline space and reveals the focused card and its margin with an immediate nearest-edge scroll on visible focus.
- **Modified files** `packages/obsidian-web/src/components/media/detail/media-sections.tsx` and `packages/obsidian-web/e2e/reel-media-pages.spec.ts`. The regression checks focus geometry across a ten-person strip and on reverse traversal.
- **Verification** The fixture and live Chromium probes reproduced clipping before the patch. Afterward the live run kept 12 sequentially focused links and outlines visible and Enter opened the selected cast results. The Chromium media-page suite passed all 21 cases and the final focused retest passed. Firefox passed Tab and Shift+Tab. WebKit passed geometry with programmatic focus because the installed runner skipped links during Tab traversal. TypeScript, targeted ESLint, and diff checks passed. After fast-forwarding over the other agent's playback fix, the Chromium suite passed 21/21 again, the live 12-link probe passed in 6.3s, and TypeScript passed.
- **GitHub** Fix `8a182e2cd6bd0371a5642cd491992955d616e9b2` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 30 — BH-A2-030

- **Severity** P3. Reproduced 2026-12-04 23:32 CET.
- **Reproduction** On Home, focus a card in Recently Added Movies, press Right to focus its first action, then press Alt+Left. Reel cancels this browser shortcut and moves focus horizontally in the shelf. An isolated Chromium browser against live Jellyfin observed the canceled keyboard event before the patch.
- **Cause and fix** The shelf key handler only checked the arrow key. It now leaves Alt, Control, Meta, and Shift combinations available to the browser or other controls. Plain arrows retain shelf focus navigation.
- **Modified files** `packages/obsidian-web/src/hooks/use-spatial-nav.ts` and `packages/obsidian-web/e2e/carousel-interaction.spec.ts`. The fixture verifies that both arrow directions remain uncanceled with each modifier and that focus stays on the current action.
- **Verification** The fixture and live Chromium probes failed before the patch and passed afterward. The live test verified the DOM event was uncanceled and the shelf did not move focus. The fixture covered all eight key combinations, and the Chromium carousel suite passed all five cases. Firefox and WebKit each passed the focused regression. TypeScript, targeted ESLint, and diff checks passed. Separate live probes traversed 26 consecutive controls across six cards with plain arrows at 390 px and Tab at 320 px. The Tab probe checked hit testing, allowing normal vertical scrolling to bring focused controls into view. No account data was changed.
- **GitHub** Fix `2ca1bac36a2c9a5a03f267c15826bef34b590b1e` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #1 Cycle 16 — BH-58

- **Severity** P2. Reproduced live 2026-12-04 23:20 CET.
- **Reproduction** Open any Episode detail page (`/item/<episodeId>`) against live Jellyfin. ORBIT only indexes Movies and Series, so querying `/api/recommendations/similar/<episodeId>` and `/api/recommendations/explain/<episodeId>` returned HTTP `404` on every episode and season detail navigation (including clicking "Back to details" from the episode player), logging browser console errors.
- **Cause and fix** In `packages/obsidian-web/src/components/media/detail/media-detail-page.tsx`, `orbitTargetId` now resolves to the item ID for `Movie`/`Series` and parent `seriesId` for `Episode`/`Season` (and stays empty for `BoxSet`/`Playlist` collections and non-ORBIT items). `orbit`, `explanation`, `trackOrbitEvent('details_open')`, and `orbitMeta.recommendationId` all use `orbitTargetId`, while `fallback` skips ORBIT/similar fetches on collections and excludes `orbitTargetId || id` from recommendations.
- **Modified files** `packages/obsidian-web/src/components/media/detail/media-detail-page.tsx` and `packages/obsidian-web/src/components/__tests__/cycle16-live-regressions.test.tsx` (+2 tests).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 189/189 tests**, `pnpm build:worker` 37 JS modules). Live standalone audit against the configured test server (`live-player-orbit-audit-a1.mjs`, exit 0) verified zero HTTP 404s, zero console errors, and zero page errors across Movie/Episode detail navigation, SUBRIP off & restore + live Reel Captions preset switching, ASS (`assjs`) & PGSSUB (`libpgs` worker + canvas) track loading, quality switching (`720p` mid-stream recovery + compatibility transcode), ORBIT `explain`/`similar` (`200`), and Settings reload persistence, restoring all `UserData` and local preferences afterward.
- **GitHub** Fix commit `d00d5aaae833fd20d91c61496efc581334e31c6f` (`d00d5aa`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #2 Cycle 31 — BH-A2-031

- **Severity** P2. Reproduced 2026-12-04 23:35 CET.
- **Reproduction** Load Home and make Jellyfin's Recently Added Movies request fail. Series and Libraries remain usable, but the missing Movies shelf is silently treated as empty and Home offers no retry. Reproduced by aborting only that request in a browser connected to live Jellyfin.
- **Cause and fix** The aggregated Home query discarded which requests had failed unless every request rejected. It now carries a partial-availability flag. Home displays a retry message for partial failures alongside successful shelves and disables repeat submissions while recovery is running. Total failures retain the existing error and retry.
- **Modified files** `packages/obsidian-web/src/lib/jellyfin/queries.ts`, `packages/obsidian-web/src/app/page.tsx`, and `packages/obsidian-web/e2e/home-recovery.spec.ts`. The browser fixtures cover partial and total failure recovery.
- **Verification** The fixture and live Chromium probes reproduced the missing retry before the patch. Afterward the live probe kept Series and Libraries visible and restored all 18 Movies cards with one retry. Chromium Home recovery, carousel, and navigation passed 16/16, Firefox and WebKit Home recovery passed 4/4, supporting unit tests passed 4/4, and TypeScript, targeted ESLint, and diff checks passed. After synchronizing the other agent's detail-page fix, the live probe, all 16 Chromium cases, and TypeScript passed again. Network failures were local to the browser. No account data was changed.
- **GitHub** Fix `aa76bc90cf9814c7ff45d973f683c2bdac59005b` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #1 Cycle 17 — BH-59

- **Severity** P2. Reproduced live 2026-12-04 23:46 CET.
- **Reproduction** Search any punctuation or symbol-only query (such as `%%%$$$`, `%`, or `$$$`) in Global Search (`/search`) or `/music/search` against live Jellyfin. Because Jellyfin's server-side `searchTerm` cleaner strips punctuation to an empty term, the server returned all 155 library items (60 per page), causing Reel to rank unrelated titles by popularity/favorites and surface a bogus Top match instead of "No matches".
- **Cause and fix** In `packages/obsidian-web/src/lib/jellyfin/search.ts`, added `isSymbolOnlySearch` and `matchesLiteralSymbolQuery`, updated `titleRelevance` to score literal symbol substrings when `normalizeSearch(query)` is empty, and restricted symbol-only pages in `fetchSearchPage` to literal matches (`total: matchedPrimary.length`, `next: undefined`, `fuzzy: false`). Applied the same `isSymbolOnlySearch` / `matchesLiteralSymbolQuery` filter to `fetchMusicSearch` in `packages/obsidian-web/src/lib/jellyfin/music-queries.ts`.
- **Modified files** `packages/obsidian-web/src/lib/jellyfin/search.ts`, `packages/obsidian-web/src/lib/jellyfin/music-queries.ts`, and `packages/obsidian-web/src/lib/jellyfin/__tests__/search.test.ts` (+2 tests).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 191/191 tests**, `pnpm build:worker` 37 JS modules). Live standalone audit (`live-auth-orbit-search-audit-a1.mjs`, exit 0) verified `%%%$$$` on `/search` returned `0` cards (down from `51`) with empty state visible, `9-1-1` returned `1` match, `Episodes` filter chip clicked cleanly, and `/music/search?q=%%%$$$` returned `0` headings with empty state visible; My List reload persistence, ORBIT Like/Clear feedback, player keyboard shortcuts + queue, and Account Sign Out + 401 session recovery also passed in the same run with `0` page errors and all `UserData` restored afterward.
- **GitHub** Fix commit `1a78b504f82ed4f39698634b0c2f32999859967b` (`1a78b50`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 18 — BH-60

- **Severity** P3. Reproduced live 2026-12-04 23:52 CET.
- **Reproduction** Open `/discover/movie/550` against a live instance with Seerr integration disabled. `ExternalMediaDetail` unconditionally fired `GET /api/orbit/seerr/title/movie/550` before checking `/api/orbit/seerr/status`, triggering an HTTP `403` console error and rendering a futile `Retry` button alongside `"Seerr integration is currently disabled."`.
- **Cause and fix** In `packages/obsidian-web/src/components/media/detail/external-media-detail.tsx`, gated the external title query on `!status.isPending && status.data?.enabled !== false` and rendered an explicit disabled view with `"Open Integrations"` (`/settings?section=integrations`) and `"Back to Home"` actions without a futile `Retry` button when Seerr is disabled.
- **Modified files** `packages/obsidian-web/src/components/media/detail/external-media-detail.tsx` and `packages/obsidian-web/src/components/__tests__/cycle16-live-regressions.test.tsx` (+2 tests).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 193/193 tests**, `pnpm build:worker` 37 JS modules). Standalone Playwright `e2e/seerr.spec.ts` passed (`10.4s`), and the live Cycle 18 audit against the configured test server (`live-cycle18-audit-a1.mjs`, exit 0) verified `/discover/movie/550`, `/movies`, `/series`, `/library/[id]`, `/music/{playlists,favorites,genre,artist,album}`, `/item/<missing>`, and Home ORBIT Not interested + Undo with `0` console errors, `0` page errors, `0` HTTP >=400 responses, `0` broken images, and `0` desktop/mobile overflow.
- **GitHub** Fix commit `9d142a2e06f038dbb1607c562e7defdd5436691d` (`9d142a2`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #2 Cycle 32 — BH-A2-032

- **Severity** P2. Verified 2026-12-05 CET.
- **Issue and fix** The two opt-in browser suites accepted a server URL alone. Both now require a server URL, username, and password from the process environment, matching the existing live smoke test. Playwright trace, automatic screenshot, and video capture are disabled in both suites.
- **Modified files** `packages/obsidian-web/e2e/reel-items-live.spec.ts` and `packages/obsidian-web/e2e/reel-search-live.spec.ts`.
- **Verification** Both suites skipped with empty, URL-only, and URL-plus-user configurations. The source check verified runtime inputs in all three opt-in live suites. With the full environment supplied privately, the live search suite passed before and after synchronizing the remote branch. The Chromium search fixtures passed 7/7, plus TypeScript, targeted ESLint, and diff checks. The items suite was verified for its opt-in gate. Playback actions from that suite were outside this check.
- **GitHub** Fix `4d22b4f371d80461e76ec7d9bf3c2f00fdae9582` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #1 Cycle 21 — BH-61

- **Severity** P2. Reproduced live 2026-12-05 07:36 CET.
- **Reproduction** Open any Episode or Season detail page against live Jellyfin, open **More actions**, and select **Recommend more like this**, **Not interested**, or **Clear recommendation feedback**. `MediaActions` submitted the episode or season ID directly to `POST /api/recommendations/feedback`, which rejected the item with HTTP `404` (`Cannot submit feedback for an inaccessible item.`) because ORBIT only indexes top-level `Movie` and `Series` items. BoxSet/Playlist collection detail pages also exposed ORBIT feedback actions for non-ORBIT collection IDs.
- **Cause and fix** In `packages/obsidian-web/src/components/media/detail/media-actions.tsx`, added optional `orbitTargetId` and `orbitTargetName` props with a safe fallback that resolves `Episode`/`Season` items to `SeriesId`/`SeriesName` and omits ORBIT feedback menu items (along with their separator) on folders/collections (`BoxSet`, `Playlist`, `CollectionFolder`, music entities). Updated `packages/obsidian-web/src/components/media/detail/media-detail-page.tsx` to pass its already-resolved `orbitTargetId` (which handles episodes without `SeriesId` via parent lookup) and parent series display name into `MediaActions`.
- **Modified files** `packages/obsidian-web/src/components/media/detail/media-actions.tsx`, `packages/obsidian-web/src/components/media/detail/media-detail-page.tsx`, and `packages/obsidian-web/src/components/__tests__/cycle16-live-regressions.test.tsx` (+3 tests).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 196/196 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh61-verify-a1.mjs`, exit 0) confirmed HTTP `200` on both Episode and Season `Recommend more like this` + `Clear recommendation feedback` targeting the parent series ID, Episode Resume link visibility with temporary 90s progress (restored afterward), Settings Playback Reel Captions preset persistence across reload, and Movie Genre/Cast search links with `0` console errors, `0` page errors, and `0` HTTP `>=400` responses. Also verified live `Next episode` transition (`ep1 -> ep2` playing in 6s, `Back to details` exiting cleanly) and `/movies` Genre/Refine/Clear filters in `live-cycle21-diag-a1.mjs`.
- **GitHub** Fix commit `5c0418a091e6fb45ca1d7df93b81616ac80bb7c6` (`5c0418a`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 22 — BH-62

- **Severity** P3. Reproduced live 2026-12-05 07:48 CET.
- **Reproduction** Watch any video in `/watch/<id>` and press browser navigation or shortcut combinations (`Alt+ArrowLeft`, `Alt+ArrowRight`, `Ctrl+l`, `Meta+l`, `Ctrl+k`, `Ctrl+m`, `Ctrl+f`, `Ctrl+c`, `Alt+1`), or select a non-first subtitle track and press `c` twice. Before the fix, `VideoPlayer` canceled all 9 modifier combinations via `preventDefault()` and applied player actions (`Ctrl+k` paused playback, `Ctrl+m` muted audio, `Alt+ArrowRight`/`Ctrl+l`/`Meta+l`/`Alt+1` seeked), and toggling captions off and back on with `c` always fell back to `externalSubtitles[0]`.
- **Cause and fix** In `packages/obsidian-web/src/components/player/video-player.tsx`, updated the global `onKeyDown` handler to ignore `event.ctrlKey || event.metaKey || event.altKey` combinations before canceling or dispatching shortcuts while preserving plain and `Shift`-modified player shortcuts. Also tracked `lastSubtitleIndexRef` scoped to the active `itemId` (`prevSubtitleItemIdRef`) so pressing `c` off then back on restores the previously selected subtitle track when still present in `externalSubtitles`.
- **Modified files** `packages/obsidian-web/src/components/player/video-player.tsx` and `packages/obsidian-web/src/components/__tests__/video-player.test.tsx` (+2 tests).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 198/198 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh62-player-keys-a1.mjs --verify`, exit 0) confirmed all 9 `Ctrl`/`Meta`/`Alt` shortcuts stayed uncanceled without mutating pause/mute/time, plain `m`/`k`/`c` shortcuts worked cleanly, wrong-password `#login-error` alert rendered cleanly, and `Season details` navigated to `/item/<seasonId>` with `0` console errors, `0` page errors, and `0` HTTP `>=400` responses. Also completed `live-cycle22-audit-a1.mjs` (exit 0) verifying Quick Connect login switch, `9-1-1: Lone Star` multi-season `#season-selector` switch + `?season=` reload persistence + episode watched toggle, `2 Fast 2 Furious` chapter playback seek (`688.688s`), non-admin `/settings?section=administration` fallback, General `compact` density persistence, and `390x844` mobile layout/HUD (`0px` horizontal overflow, `0` broken images).
- **GitHub** Fix commit `db3c204e8bae15489377ee1f2e64f6ab9de398f3` (`db3c204`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 24 — BH-63

- **Severity** P3. Reproduced live 2026-12-05 07:57 CET.
- **Reproduction** Watch any live video in `/watch/<id>` and press `ArrowDown` until volume reaches `0` (`volume: 0, muted: true`), then click **Unmute** or press `m` — `video.muted` flipped to `false` while `video.volume` stayed `0`, leaving the player silent and the button stuck showing **Unmute**. Pressing `Shift+ArrowRight` or `Shift+ArrowLeft` seeked `±30s` (`1.616s -> 31.610s`) while displaying `"+10s"` in the feedback pill.
- **Cause and fix** In `packages/obsidian-web/src/components/player/video-player.tsx`, tracked `lastAudibleVolumeRef`, rounded `ArrowDown`/`ArrowUp` volume steps cleanly, updated `handleMuteToggle` to check `v.muted || v.volume === 0` and restore `lastAudibleVolumeRef.current` (default `0.5` if none) when unmuting at zero volume, and extended `commitSeek` with `feedbackDeltaSec` so `Shift+ArrowLeft`/`Shift+ArrowRight` flash `"-30s"` / `"+30s"`.
- **Modified files** `packages/obsidian-web/src/components/player/video-player.tsx` and `packages/obsidian-web/src/components/__tests__/video-player.test.tsx` (+2 tests).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 200/200 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-cycle24-probe-a1.mjs`, exit 0) confirmed unmuting from zero restored `volume: 0.1`, `muted: false` with button label `"Mute"`, `Shift+ArrowRight` displayed `"+30s"` alongside `31.616s` seek, landscape `667x375` Chapters & Queue popover stayed inside viewport (`rectBottom: 325.5 <= 375`), `/movies` `1990s` (`36 -> 7`) + `4K` (`0`) + `Clear` (`36`) worked cleanly, and `/search?q=Fast&genre=Action` -> Item -> `goBack()` restored URL, query input, and `4` results with `0` console/page/HTTP `>=400` errors. Also completed `live-cycle23-audit-a1.mjs` (exit 0) verifying invalid-server `/login` recovery, Cast search `Clear filters` heading reset, `/` Quick Search, Personalization `Tune taste seeds` & `Detailed behavioral learning` persistence, Player `Chapters & Queue` jump (`859.817s`) & Up Next click, and `/library/[id]`.
- **GitHub** Fix commit `fbadd98b3783f08dcb4a79ede2a67411b0966599` (`fbadd98`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 25 — BH-64

- **Severity** P3. Reproduced live 2026-12-05 07:57 CET.
- **Reproduction** Open the **Genre** Combobox on `/movies`, `/series`, or `/library/[id]`: its search input rendered placeholder `"Search options?"`, and reopening the Combobox after selecting `"Action"` reset the active keyboard option to index `0` (`"All genres"`), so pressing `Enter` immediately wiped `"Action"` back to `"All genres"`.
- **Cause and fix** In `packages/obsidian-web/src/components/ui/combobox.tsx`, replaced `"Search options?"` with `"Search options…"`, initialized `active` in `onOpenChange` to the index of the currently selected enabled option (falling back to `0`), synced `onPointerMove` onto enabled option rows, and guarded `scrollIntoView` with optional chaining (`?.scrollIntoView?.(...)`) for layoutless DOM environments.
- **Modified files** `packages/obsidian-web/src/components/ui/combobox.tsx` and `packages/obsidian-web/src/components/__tests__/cycle12-ui-regressions.test.tsx` (+1 test).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 201/201 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh64-cycle25-a1.mjs`, exit 0) confirmed `"Search options…"` placeholder, reopening after selecting `"Action"` preserved `"Action"` on `Enter` and advanced cleanly to `"Adventure"` on `ArrowDown + Enter`, Hero Billboard pause/slide/resume worked across 5 slides, Header Account menu -> `Settings` loaded `/settings`, `/my-list` Sort radios (`A–Z`, `Year`, `Order`) switched cleanly, and `Switch to compatibility transcode` -> `Return to direct play auto-detect` resumed active video playback with `0` console/page/HTTP `>=400` errors.
- **GitHub** Fix commit `02ebfa37cd4c1e5c139ca7f082cde51dd1e8d661` (`02ebfa3`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 26 — BH-65

- **Severity** P3. Verified in code & live standalone build 2026-12-05 08:11 CET.
- **Reproduction** Focus the `Seek timeline` slider inside `/watch/<id>` (`[role="slider"][aria-label="Seek timeline"]`) and press `Ctrl`/`Meta`/`Alt`-modified navigation keys (`Alt+ArrowLeft`, `Alt+ArrowRight`, `Ctrl+Home`, `Meta+ArrowLeft`), or press `Ctrl+/` anywhere in the app outside text inputs. Before the fix, `PlayerTimeline.handleKeyDown` intercepted modified arrows/`Home`/`End`/`PageUp`/`PageDown` with `preventDefault()` and `stopPropagation()` and triggered `onScrubCommit`, and `Providers` `handleGlobalKey` intercepted `Ctrl`/`Meta`/`Alt` + `/` to open Command Search.
- **Cause and fix** In `packages/obsidian-web/src/components/player/player-timeline.tsx`, updated `handleKeyDown` to return early when `event.ctrlKey || event.metaKey || event.altKey` is pressed while preserving plain and `Shift`-modified seek shortcuts. In `packages/obsidian-web/src/components/providers.tsx`, guarded the global `'/'` Command Search trigger with `!event.ctrlKey && !event.metaKey && !event.altKey`.
- **Modified files** `packages/obsidian-web/src/components/player/player-timeline.tsx`, `packages/obsidian-web/src/components/providers.tsx`, and `packages/obsidian-web/src/components/__tests__/video-player.test.tsx` (+1 test).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 202/202 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh65-cycle26-a1.mjs`, exit 0) confirmed `Ctrl+/` stayed uncanceled without opening Command Search while plain `/` opened/closed it, modified shortcuts on the focused `Seek timeline` slider (`Alt+ArrowLeft`, `Alt+ArrowRight`, `Ctrl+Home`, `Meta+ArrowLeft`) bubbled uncanceled without seeking, timeline hover rendered `[data-slot="timeline-preview"]`, duration toggle switched `"1:47:41"` ↔ `"-1:47:41"`, item `More actions -> Technical file specifications` rendered stream metadata (`329` chars), and Header `Account and settings menu -> Switch profile` navigated to `/login` with `0` console errors, `0` page errors, and `0` HTTP `>=400` responses.
- **GitHub** Fix commit `25f91ee7848ae219ebf586d381642e11b4603038` (`25f91ee`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 27 — BH-66

- **Severity** P3. Verified in code & live standalone build 2026-12-05 08:19 CET.
- **Reproduction** Enable **Settings -> General -> Reduce motion** (`#pref-reduce-motion` / `reduceMotionOverride: true`) without OS-level `prefers-reduced-motion: reduce`, then open `/` on a desktop viewport (`>=1024px`). Before the fix, `HeroBillboard`, `LiquidGlassSurface`, and `ContextualIconSwap` checked only `useReducedMotion()` / `window.matchMedia('(prefers-reduced-motion: reduce)')`, so `HeroBillboard` kept auto-rotating every 9 seconds, running `translate3d(...)` scroll parallax, and rendering the Pause rotation control, while `LiquidGlassSurface` kept optical SVG refraction active.
- **Cause and fix** Combined `usePreferencesStore((s) => s.reduceMotionOverride)` with `useReducedMotion()` in `packages/obsidian-web/src/components/media/hero-billboard.tsx` (also clearing inline parallax transform and hiding the Pause/Resume toggle while keeping manual slide dots active) and in `ContextualIconSwap` (`packages/obsidian-web/src/components/obsidian/motion-primitives.tsx`). Updated `packages/obsidian-web/src/components/obsidian/liquid-glass.tsx` (`supportsOpticalSvgRefraction`, `subscribeReducedMotion`, and `useOpticalRefraction` with optional store-method guards) so optical SVG refraction honors `reduceMotionOverride`.
- **Modified files** `packages/obsidian-web/src/components/media/hero-billboard.tsx`, `packages/obsidian-web/src/components/obsidian/liquid-glass.tsx`, `packages/obsidian-web/src/components/obsidian/motion-primitives.tsx`, and `packages/obsidian-web/src/components/__tests__/ui-components.test.tsx` (+1 test).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 203/203 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh66-cycle27-a1.mjs`, exit 0) confirmed baseline `HeroBillboard` parallax (`translate3d(0px, 28.6px, 0px)` at `scrollY=300`) and Pause button disappeared when `#pref-reduce-motion` was toggled on (both across SPA Home navigation and full `page.reload()`), manual slide switching worked across 5 hero slides, `0` `.obsidian-glass-refract` elements rendered, toggling `#pref-reduce-motion` back off cleanly restored state, and live `/music` (`57` album links), `/music/search`, `/music/favorites`, `/music/playlists`, `/series` Genre `"Action & Adventure"` filter -> series detail, `/settings?section=personalization`, and `/settings?section=updates` non-admin fallback completed with `0` console errors, `0` page errors, and `0` HTTP `>=400` responses.
- **GitHub** Fix commit `7384fe2bcc4b08765995efae72f7073b0a4a4e6c` (`7384fe2`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 28 — BH-67

- **Severity** P2. Verified in code & standalone live Music UI 2026-12-05 08:28 CET.
- **Reproduction** Set Music Player volume to `0` (`setVolume(0)` / `Home` on Volume slider), then click **Unmute** (`toggleMute()`) in MiniPlayer or Now Playing Overlay; or call `clearQueue()` after a stream error / pending seek; or call `next()` at the end of the queue with `repeatMode === 'off'`. Before the fix, `toggleMute()` left `volume === 0` (permanent silence while the button flipped back to `"Mute"`), `clearQueue()` left stale `buffering`, `error`, and `pendingSeekSec`, and end-of-queue `next()` skipped resetting `buffering` / `<audio>.currentTime` seek.
- **Cause and fix** In `packages/obsidian-web/src/store/music-player-store.ts`, tracked `lastAudibleVolume` across `setVolume()`, `hydrateFromStorage()`, and `resetForSessionChange()`, updated `toggleMute()` to treat `muted || volume === 0` as effectively muted and restore `lastAudibleVolume` (default `0.9` if none) when unmuting from zero, updated `clearQueue()` to clear `buffering`, `error`, and `pendingSeekSec`, and updated end-of-queue `next()` to clear `buffering` and queue a `0` seek. Updated `aria-label` checks in `packages/obsidian-web/src/components/music/mini-player.tsx` and `packages/obsidian-web/src/components/music/now-playing-overlay.tsx` to use `muted || volume === 0`.
- **Modified files** `packages/obsidian-web/src/store/music-player-store.ts`, `packages/obsidian-web/src/components/music/mini-player.tsx`, `packages/obsidian-web/src/components/music/now-playing-overlay.tsx`, and `packages/obsidian-web/src/store/__tests__/music-player-store.test.ts` (+3 tests).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 206/206 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh67-cycle28-a1.mjs`, exit 0) opened `/music/album/884c5960c0f0c509e6eaa87473ff90f0`, verified `Volume` `Home` (`volume: 0, muted: true`, `"Unmute"`) -> `"Unmute"` restored `volume: 0.9, muted: false` (`"Mute"`), verified MiniPlayer `"Mute audio"`/`"Unmute audio"`, Shuffle/Repeat/Crossfade toggles, Queue reorder, SPA navigation to `/movies` with persistent MiniPlayer/`<audio>`, `Clear` queue hiding MiniPlayer & unmounting `<audio>`, and `/music/search` (`3` result links) with `0` `pageErrors` and `0` non-`/Audio/` HTTP `>=400` responses (transparent server note: the remote Jellyfin test server's `/mnt/combined/Jellyfin/Music/*` files returned `400`/`404` on `/Audio/{id}/universal` and `500` on `/Audio/{id}/stream.mp3` when sampled across 40 tracks, and `/Lyrics` returned `404`).
- **GitHub** Fix commit `d09cff3798e1ac57cfb618b7641e9717cc054d8b` (`d09cff3`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 29 — BH-68

- **Severity** P2. Reproduced live 2026-12-05 08:25 CET.
- **Reproduction** Play any music track whose primary `/Audio/{id}/universal` and fallback `/Audio/{id}/stream.mp3` requests fail once (for example after a transient network outage or offline transition), leaving `error` displayed and `playing: false`. Then click **Play** again on that same track in MiniPlayer, Now Playing, or `TrackRow`. Before the fix, `ObsidianAudioEngine` kept `retriedIdRef.current === '${trackId}:failed'` and `audio.dataset.trackId === trackId`, so clicking Play neither reloaded the stream nor started `<audio>`, leaving `playing: true` (Pause icon) stuck indefinitely. Non-`AbortError` rejections of `audio.play()` also left `playing: true`.
- **Cause and fix** In `packages/obsidian-web/src/components/music/audio-engine.tsx`, treated `playing && retriedIdRef.current === '${trackId}:failed'` as an explicit reload trigger that resets `retriedIdRef`/`startedTrackIdRef`/`error`, re-assigns primary `streamUrl`, and invokes `audio.load()` + `audio.play()`, and updated the `audio.play().catch(...)` handler to reset `{ buffering: false, playing: false }` for non-`AbortError` rejections.
- **Modified files** `packages/obsidian-web/src/components/music/audio-engine.tsx` and `packages/obsidian-web/src/components/__tests__/audio-engine.test.tsx` (+2 tests).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 208/208 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh68-cycle29-a1.mjs`, exit 0) confirmed clicking `"Play music"` in MiniPlayer after a failed attempt issued a fresh `/Audio/.../universal` request (`universalBeforeRetry: 1 -> universalAfterRetry: 2`) and cleanly returned `"Play music"` on failure instead of deadlocking, `/api/recommendations` + `/preferences` + `/status` all returned `200`, rapid `/search` typing (`"F" -> "Fa" -> "Fas" -> "Fast"`, `5` results) and empty query (`0` results after debounce) worked cleanly, and `/settings?section=integrations` (`/api/orbit/seerr/status` `200`) + `/settings?section=account` rendered cleanly with `0` `pageErrors` and `0` non-`/Audio/` HTTP `>=400` responses.
- **GitHub** Fix commit `6ed55ea3be78f16e8bc992974fb9c15aadc3cce4` (`6ed55ea`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 30 — BH-69

- **Severity** P3. Verified in code & live standalone build 2026-12-05 08:39 CET.
- **Reproduction** Parse a WebVTT/SRT subtitle cue containing literal angle brackets such as `"If x < 5 and y > 2, pick <i>A</i>."` or `<lt>3` alongside cues whose ID starts with `NOTE-1` or `STYLE_2`, or open Command Search (`/` or `Ctrl+K`) and inspect `aria-describedby` on the Radix `[role="dialog"]`. Before the fix, `parseLineTokens` stripped everything between literal `<` and `>`, `parseSubtitleText` dropped cues whose identifier started with `NOTE`/`STYLE`/`REGION`/`WEBVTT`, and `CommandSearchModal` omitted `<DialogDescription>`.
- **Cause and fix** In `packages/obsidian-web/src/lib/subtitles/caption-parser.ts`, narrowed tag splitting to valid WebVTT/SRT markup (`i`, `b`, `u`, `v`, `c`, `lang`, `ruby`, `rt`, `font`) and inline timestamps (`<HH:MM:SS.mmm>`), preserving literal `<...>` dialogue, and required whitespace/end-of-line after `WEBVTT|NOTE|STYLE|REGION` block prefixes. In `packages/obsidian-web/src/components/search/command-search-modal.tsx`, added an accessible screen-reader `<DialogDescription>`.
- **Modified files** `packages/obsidian-web/src/lib/subtitles/caption-parser.ts`, `packages/obsidian-web/src/components/search/command-search-modal.tsx`, and `packages/obsidian-web/src/lib/subtitles/__tests__/reel-captions.test.ts` (+1 test).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 209/209 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh69-cycle30-a1.mjs`, exit 0) confirmed `/` Command Search dialog resolved `aria-describedby` to `"Search movies, series, episodes, and music across your Jellyfin library."` and navigated cleanly via its `"Fast"` `[role="option"]`, `/watch/e389ee1a17248211323fe4fccef670e9` loaded `Stream.vtt` (HTTP `200`, `4` English subtitle tracks), `/watch/08e2907cc0fdb5109bbc547966b3a21d` loaded `Stream.ass` (HTTP `200`, `12` track buttons), and Settings -> Account `Sign out` -> Cancel stayed signed in -> Confirm redirected to `/login` with `0` console errors, `0` page errors, and `0` HTTP `>=400` responses (observation for Cycle 31: `reel-caption-stage` rendered `""` across `t=35..150` on both episodes despite HTTP `200` subtitle fetches).
- **GitHub** Fix commit `fa337a3a76d31748532b8b5e8c75e99e3dbaab4e` (`fa337a3`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 31 — BH-70

- **Severity** P2. Reproduced & verified live 2026-12-05 08:48 CET.
- **Reproduction** Start playing an episode with ASS/SSA subtitles (`08e2907cc0fdb5109bbc547966b3a21d`), wait until playback is running (`!video.paused`), and enable or switch to an `.ass` subtitle track in **Audio and subtitle tracks** (or adjust **Subtitle timing offset**). Before the fix, `assjs` only attaches `'play'`, `'playing'`, and `'seeking'` listeners during async construction without running `#seek()` or starting its animation loop, so `.ASS-box` stayed blank mid-playback until manually pausing or seeking, and `subtitleTimingOffsetSec` never updated `ass.delay`.
- **Cause and fix** In `packages/obsidian-web/src/components/player/video-player.tsx`, tracked `subtitleTimingOffsetRef`, applied `assInstance.delay = subtitleTimingOffsetRef.current` immediately after constructing `assjs`, dispatched a `'playing'` event on `<video>` when `!video.paused && !video.ended` so `assjs` starts its frame loop immediately, and added a `useEffect` syncing `subtitleTimingOffsetSec` changes to `assRef.current.delay`.
- **Modified files** `packages/obsidian-web/src/components/player/video-player.tsx` and `packages/obsidian-web/src/components/__tests__/video-player.test.tsx` (+1 test).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 210/210 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh70-cycle31-a1.mjs`, exit 0) turned subtitles `Off` then back onto English `ASS` mid-playback (`paused: false, currentTime: 20`) on `/watch/08e2907cc0fdb5109bbc547966b3a21d?t=19` without pausing/seeking and confirmed `.ASS-box` rendered `"♪ And I'm on fire today ♪"` cleanly, verified `Reel Captions` tab UI, and verified `/watch/e389ee1a17248211323fe4fccef670e9?t=174` rendered live VTT cues (`"What will my family think?\\nIf I say “no” to so much money?"`) with `c` key hiding/restoring captions cleanly and `0` console errors, `0` page errors, and `0` HTTP `>=400` responses.
- **GitHub** Fix commit `8bebe3d1510a269c089dea6e3fef4c5da3a20ebb` (`8bebe3d`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 32 — BH-71

- **Severity** P2. Verified in code & live standalone build 2026-12-05 09:02 CET.
- **Reproduction** Prime `/my-list` (`Favorites` or `Continue Watching` tabs) or `/movies`, then navigate via SPA to an item page (`/item/[id]`) or video player (`/watch/[id]`), toggle **Favorites**, toggle **Mark as watched/unwatched** (or Undo), or stop video playback at a seeked timestamp, and return via SPA links without hard reload; or deliver an external WebSocket `UserDataChanged` event for a previously mutated item. Before the fix: (1) `toggleFavorite`, `togglePlayed`, and `stopPlayback` never invalidated `obsidianQueryKeys.all`, leaving `/my-list` and browse filter queries stale for up to 2 minutes (`staleTime`) whenever WebSocket events were absent or delayed; (2) `userDataOverrides` was never reconciled on incoming `UserDataChanged` events; (3) `reportPlaybackProgress` and `stopPlayback` updated `PlaybackPositionTicks` without recalculating `PlayedPercentage` (or marking `Played: true` at `>=90%`); and (4) `MediaCard` and `HeroBillboard` read raw `item.UserData` for progress bars and `Resume` CTAs instead of merging `userDataOverrides`.
- **Cause and fix** Added `userDataMutationVersion`, `markUserDataSynced()`, `reconcileServerUserData()`, and `inFlightFavoriteOps`/`inFlightPlayedOps` guards in `packages/obsidian-web/src/store/watchlist-store.ts` so successful Jellyfin Favorite/Played mutations (including Undo) bump `userDataMutationVersion` and external `UserDataChanged` payloads reconcile cached overrides without clobbering in-flight local ops. Exported `buildPlaybackProgressUserDataPatch` in `packages/obsidian-web/src/store/playback-store.ts` to keep `PlaybackPositionTicks` and `PlayedPercentage` synchronized (and mark completion at `>=90%`) across `reportPlaybackProgress` and `stopPlayback`, and called `markUserDataSynced()` once `Playing/Stopped` telemetry completes. Wired `Providers` (`packages/obsidian-web/src/components/providers.tsx`) to invalidate `obsidianQueryKeys.all` on `userDataMutationVersion` increments and reconcile `UserDataChanged` frames for the active user. Updated `packages/obsidian-web/src/components/media/media-card.tsx` and `packages/obsidian-web/src/components/media/hero-billboard.tsx` to merge `userDataOverrides` via `withUserData` and suppress stale progress bars / `Resume` CTAs once `Played` is `true`.
- **Modified files** `packages/obsidian-web/src/store/watchlist-store.ts`, `packages/obsidian-web/src/store/playback-store.ts`, `packages/obsidian-web/src/components/providers.tsx`, `packages/obsidian-web/src/components/media/media-card.tsx`, `packages/obsidian-web/src/components/media/hero-billboard.tsx`, `packages/obsidian-web/src/store/__tests__/watchlist-store.test.ts` (+2 tests), `packages/obsidian-web/src/store/__tests__/playback-lifecycle.test.ts` (+1 test), and `packages/obsidian-web/src/components/__tests__/ui-components.test.tsx` (+1 test).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 214/214 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh71-cycle32-a1.mjs`, exit 0) confirmed saving/removing `2 Fast 2 Furious` (`dbcdd9d946e4fc087f346364c04c1534`) in Favorites updated `/my-list` -> `Favorites` immediately across SPA navigation and survived reload + `/movies` `Favorites only` filter, seeking to 20% via `Seek timeline` and exiting via `Back to details` sent `Playing/Stopped` with `PositionTicks: 12923578000` and rendered a `20%` progress bar on `/my-list` -> `Continue Watching` via SPA nav, marking watched showed the `Watched` indicator on `/movies` with `0` stale progress bars, and `0` console errors, `0` page errors, and `0` HTTP `>=400` responses occurred (with original `UserData` restored in `finally`).
- **GitHub** Fix commit `24f5d0ee96de2096ca0edf71cd870ee09e4bad5c` (`24f5d0e`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 33 — BH-72

- **Severity** P2. Verified in code & live standalone build 2026-12-05 09:11 CET.
- **Reproduction** Set playback speed (e.g., `1.5×`), adjust `volume` (`0.5`), or mute `<video>` during playback, then reload the stream (such as switching to compatibility transcode HLS, changing stream quality/audio track) or navigate via SPA to another `/watch/[id]` item so `<VideoPlayer>` remounts while `usePlaybackStore` persists; or scrub/seek `<video>` externally while paused so `seeked` fires before `timeupdate`. Before the fix: (1) `onSelectPlaybackRate` only set `video.playbackRate` imperatively without setting `defaultPlaybackRate` or syncing on mount/`streamUrl`/`loadedmetadata`, so HTMLMediaElement resets playback speed back to `1.0×` while the menu still highlighted `1.5×`; (2) `volume` and `muted` in `usePlaybackStore` were never applied to newly mounted `<video>` elements nor synced back from external `volumechange` events; and (3) `onSeeked` never called `setTimeState`, leaving `Seek timeline` `aria-valuenow` and `stopPlayback` telemetry stale after paused/external seeks.
- **Cause and fix** In `packages/obsidian-web/src/components/player/video-player.tsx`, added `applyMediaElementPreferences` (guarded by `syncingMediaPrefsRef`) to synchronize `defaultPlaybackRate`, `playbackRate`, `volume`, and `muted` on mount, `streamUrl`/store updates, and `onLoadedMetadata`, set `defaultPlaybackRate` in `onSelectPlaybackRate`, added `onVolumeChange` to mirror external `<video>` volume/mute changes back into `usePlaybackStore`, and updated `onSeeked` to commit `currentTimeRef`, `lastTimeCommitRef`, and `setTimeState(v.currentTime, v.duration || durationSec)` immediately.
- **Modified files** `packages/obsidian-web/src/components/player/video-player.tsx` and `packages/obsidian-web/src/components/__tests__/video-player.test.tsx` (+1 test).
- **Verification** Local checks passed after the final edit (`tsc --noEmit` 0 errors, `eslint .` 0 errors, Vitest **48/48 files, 215/215 tests**, `pnpm build:worker` 37 JS modules). Standalone live verification against the configured test server (`live-bh72-cycle33-a1.mjs`, exit 0) set `1.5×`, volume `0.5`, and `muted: true` on `2 Fast 2 Furious`, switched to **Compatibility Transcode** (`master.m3u8` HLS) and confirmed `playbackRate: 1.5`, `defaultPlaybackRate: 1.5`, `volume: 0.5`, and `muted: true` persisted across reload, verified paused `seeked` immediately synced `Seek timeline` `aria-valuenow` (`>=93`), verified Chapters & Queue Chapter 2 seek and Aspect ratio cycling (`Fit (Original)` -> `Fill Screen` -> `Cinema Zoom` -> `Fit`), navigated via SPA through `Series` -> `9-1-1: Lone Star` to a second `/watch/[id]` route and confirmed remounted `<VideoPlayer>` retained `1.5×`, `volume: 0.5`, and `muted: true`, with `0` console errors, `0` page errors, `0` HTTP `>=400` responses, and full `UserData` restoration in `finally`.
- **GitHub** Fix commit `41f3d72f20eb47c7bf0bc9adb73bed14b8e80ef9` (`41f3d72`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #2 Cycle 33 — BH-A2-033

- **Severity** P2. Reproduced 2026-12-05 CET.
- **Reproduction** In Search, select Movies and load more results. Interrupt the request at offset 60 while allowing the first page to load. Reel retains 60 results but describes the entire search as unavailable and offers its general retry.
- **Cause and fix** The search UI used the aggregate query error for pagination failures. It now distinguishes failed pages and offers an inline retry that requests only the failed source and offset. A successful artist page stays available while a library page is retried.
- **Modified files** `packages/obsidian-web/src/components/search/use-reel-search.ts`, `packages/obsidian-web/src/components/search/search-experience.tsx`, and `packages/obsidian-web/e2e/reel-search.spec.ts`.
- **Verification** The local fixture and live browser probe failed before the patch. The live Chromium retest retained 60 cards and appended 60 unique results after retrying offset 60, with no request for page one. The Chromium suite passed 8/8. The focused mixed library and artist regression passed in Firefox and WebKit. TypeScript, targeted ESLint, and diff checks passed. The transport fault was scoped to the test browser.
- **GitHub** Fix `c6384bcb542dde22175ce25cee10955a8303f879` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 34 — BH-A2-034

- **Severity** P2. Reproduced 2026-12-05 CET.
- **Reproduction** Focus a scrolled Results link in Search, open it with Enter, and use browser Back. The live browser returned to the saved scroll offset but discarded focus, so Tab no longer continued from that result.
- **Cause and fix** History restoration tracked scroll only. Keyboard activation on a Search result now records its individual result key on the current history entry. After returning, Reel restores focus to that result without scrolling again when no element already holds focus. Individual keys distinguish results that share a destination.
- **Modified files** `packages/obsidian-web/src/components/navigation/navigation-runtime.tsx`, `packages/obsidian-web/src/components/search/search-experience.tsx`, and `packages/obsidian-web/e2e/reel-search.spec.ts`.
- **Verification** Live Chromium and fixture reproduced lost focus before the fix. The final live run restored the same focused movie link and the 2,648 px scroll offset. Chromium Search and navigation suites passed 18/18. The focused case passed in Firefox and WebKit. Chromium and Firefox also verified subsequent Tab order. The WebKit runner skips links in its default Tab order, so its check covered restored focus and scroll. TypeScript, targeted ESLint, and diff checks passed.
- **GitHub** Fix `b32b072b779d0ae004b8b0f4311b264d16c8a679` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 35 — BH-A2-035

- **Scope** Live signed-in reload with interrupted session validation and temporary catalog transport failures.
- **Result** Interrupting only session validation preserved the stored session, the protected Movies route, and rendered catalog cards. Interrupting validation and catalog requests together kept the Movies route and session intact, exposed Retry, and restored the catalog once the browser fault was removed. A subsequent validation request succeeded.
- **Verification** Two Chromium browser probes against live Jellyfin passed. Simulated failures affected only the isolated browser. No product defect was confirmed.
- **GitHub** Report-only cycle.

### Agent #2 Cycle 36 — BH-A2-036

- **Severity** P2. Reproduced 2026-12-05 CET.
- **Reproduction** With two tabs sharing an isolated browser profile, open Movies in the second tab and sign out from Settings in the first. Jellyfin accepted logout and the stored session disappeared. The second tab continued displaying the protected Movies route.
- **Cause and fix** Each tab kept its own in-memory sessions and did not receive removals from shared browser storage. Reel now clears revoked local sessions when storage changes and runs its existing signed-out cleanup for the active account. Background validation checks both current and persisted sessions before applying metadata, so a delayed success cannot restore a signed-out session.
- **Modified files** `packages/obsidian-web/src/store/auth-store.ts`, `packages/obsidian-web/src/components/providers.tsx`, and `packages/obsidian-web/e2e/auth-session.spec.ts`.
- **Verification** Both the live probe and browser fixture reproduced the issue. The final live Chromium probe verified that both tabs returned to login after one Jellyfin logout. A fixture held the sibling tab's successful validation response until after logout, then verified the session stayed removed. The Chromium auth, login, and settings suite passed 14 cases with the optional live preference-write case skipped. Firefox and WebKit passed the focused regression. Auth and session unit tests passed 5/5, and TypeScript, targeted ESLint, and diff checks passed. The first implementation regressed selected-server persistence during background validation. The final implementation restores that behavior and passed the existing test.
- **GitHub** Fix `30bfe1711b93c854fd1847a0cfa047baa9179c94` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 37 — BH-A2-037

- **Scope** Live Jellyfin event socket recovery in an isolated Chromium profile.
- **Result** A native socket reopened after a browser-initiated close. A second run kept the browser offline through one unsuccessful reconnect, restored connectivity, and observed a second successful socket open in the same signed-in page.
- **Verification** Both live browser probes passed. The transport interruption was confined to the browser. No server changes or regressions were found.
- **GitHub** Report-only cycle.

### Agent #2 Cycle 38 — BH-A2-038

- **Scope** Live movie detail title and action geometry at 320 × 568 and 568 × 320 CSS pixels.
- **Result** A 43-character title and the action controls fit horizontally at both sizes. The More actions control received a real tap after scrolling into view, and Escape closed the menu. The browser reported no horizontal document overflow.
- **Verification** One Playwright Chromium touch-viewport probe against live Jellyfin passed in 4.6s. The check opened and dismissed the action menu without activating a library or playback action.
- **GitHub** Report-only cycle. No product defect was confirmed.

### Agent #2 Cycle 39 — BH-A2-039

- **Severity** P2. Reproduced 2026-12-05 CET.
- **Reproduction** Load a movie, go back to Movies, and reopen it after its metadata cache has aged. Interrupt the metadata refresh in the browser. Reel replaces the already loaded title with the full-page unavailable state. A cold-load interruption recovered with the existing Retry button.
- **Cause and fix** The detail page used the same fallback for initial loading errors and failed refreshes. It now keeps fully loaded details visible during transport or temporary HTTP failures and offers inline Retry. Missing titles, failed authorization, and the initial failure still use the existing unavailable state.
- **Modified files** `packages/obsidian-web/src/components/media/detail/media-detail-page.tsx` and `packages/obsidian-web/e2e/reel-media-pages.spec.ts`.
- **Verification** The fixture and live browser probe reproduced loss of the cached detail. The final live probes recovered both cached and cold movie details in the original route. Chromium media detail tests passed 22/22. Firefox and WebKit passed the focused 503 recovery and 403 denial checks. Twelve supporting unit tests, TypeScript, targeted ESLint, and diff checks passed. The first verification changed the fault while an automatic refetch was active, allowing recovery before the manual click. The final test waits for Retry to become enabled. Fault injection was confined to the browser.
- **GitHub** Fix `f8b759fda217c4c35d183dcf6b3ac487777790c2` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 40 — BH-A2-040

- **Severity** P2. Reproduced 2026-12-05 CET.
- **Reproduction and cause** Open a movie with an ORBIT response missing its recommendation array or with unusable entries. The detail view trusted the optional response shape and could enter the route error boundary. Transport errors in ORBIT already fell back to Jellyfin.
- **Fix** Validate the similar-items response at the ORBIT client boundary and discard entries without a usable item ID. An invalid or empty result follows the existing Jellyfin fallback. If both sources fail, the core detail and actions remain usable.
- **Modified files** `packages/obsidian-web/src/orbit/client/orbit-client.ts` and `packages/obsidian-web/e2e/reel-media-pages.spec.ts`.
- **Verification** Both malformed response fixtures failed before the patch. In Chromium connected to live Jellyfin, a malformed optional response reached the route error boundary before the fix. Afterward the browser fault triggered 16 real fallback recommendations, and the details and action menu remained usable when the fallback also failed. All 24 Chromium media detail cases and all four focused Firefox and WebKit checks passed. Ten supporting unit tests, TypeScript, targeted ESLint, and diff checks passed. The malformed response was supplied only by the test browser.
- **GitHub** Fix `6f67f27e9e325c1803dfdaff0e03b13717a39612` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 41 — BH-A2-041

- **Severity** P2. Reproduced 2026-12-05 CET.
- **Reproduction and cause** Open an episode with the keyboard from the scrolled episode list in Season 2, then use Back. In the live browser, Reel returned to the selected season and restored the 1,162 px scroll position, but focus was lost because the episode links did not opt into history focus restoration.
- **Fix** Give each episode artwork and title link a distinct focus key so Back restores the exact entry point even when both links share a destination.
- **Modified files** `packages/obsidian-web/src/components/media/detail/episode-list.tsx` and `packages/obsidian-web/e2e/reel-media-pages.spec.ts`.
- **Verification** The live browser probe and fixture reproduced lost focus before the fix. Live Chromium restored focus, the season query, and scroll. The Chromium media detail suite passed 25/25, and focused Firefox and WebKit fixtures restored both links and the selected season. TypeScript, targeted ESLint, and diff checks passed. No playback was started.
- **GitHub** Fix `8cea103fab508ac78981f0c7eeb97881de75989b` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 42 — BH-A2-042

- **Severity** P3. Reproduced 2026-12-05 CET.
- **Reproduction and cause** Submit several searches, clear the field, and activate Remove on a recent entry with Enter. The focused DOM node is removed and browser focus falls out of the list. Clearing history has the same unmount behavior.
- **Fix** Move focus to the next removal button, or the previous button at the end of the list. Removing the last entry or clearing history restores focus to the search field.
- **Modified files** `packages/obsidian-web/src/components/search/search-experience.tsx` and `packages/obsidian-web/e2e/reel-search.spec.ts`.
- **Verification** The fixture and live Jellyfin browser probe reproduced lost focus before the fix. Afterward the live run verified adjacent, last-entry, and clear-all focus behavior. All 10 Chromium search cases and both focused Firefox and WebKit checks passed, including persistence across reload in the fixture. TypeScript, targeted ESLint, and diff checks passed.
- **GitHub** Fix `8648136e4ec7d50ceeb0639a7005aad93d2a4080` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 43 — BH-A2-043

- **Severity** P3. Reproduced 2026-12-05 CET.
- **Reproduction and cause** Add several tracks without playing them, open the queue, and activate Move up with Enter until the track reaches the first position. Once the row settles, the native disabled state removes focus from the reorder button.
- **Fix** Mark unavailable directions through aria-disabled, exclude them from sequential Tab navigation, and ignore activation there. An already focused reorder control remains focused as the row reaches either end.
- **Modified files** `packages/obsidian-web/src/components/music/queue-drawer.tsx` and `packages/obsidian-web/e2e/music.spec.ts`.
- **Verification** The fixture and live Chromium reproduced lost focus before the fix. Afterward the live run kept focus at the boundary, preserved three reordered tracks and the selected track after reload, and made zero audio requests. All four Chromium music cases and both focused Firefox and WebKit checks passed. The Firefox runner initially crashed while resolving a role-based queue-order locator; reading the same ordered button labels directly from the dialog passed on rerun. Seven music store unit tests, TypeScript, targeted ESLint, and diff checks passed.
- **GitHub** Fix `d29708ca8eff0c260c6f18b18c0b4c95c507a71b` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 44 — BH-A2-044

- **Severity** P3. Reproduced 2026-12-05 CET.
- **Reproduction and cause** Open a paused music queue and activate Clear with Enter. The focused Clear button disappears. Closing the empty drawer then drops focus again because clearing also unmounts the mini-player opener.
- **Fix** Focus Close before clearing. Use the existing main region as the return target when the opener is removed. Ordinary dismissal continues to restore the connected opener.
- **Modified files** `packages/obsidian-web/src/components/music/queue-drawer.tsx`, `packages/obsidian-web/src/components/ui/sheet.tsx`, and `packages/obsidian-web/e2e/music.spec.ts`.
- **Verification** The fixture and live browser probe reproduced lost focus before the fix. Live Chromium verified focus on Close, return to main after clearing, and return to the opener when the queue stays populated. The isolated browser made zero audio requests. Chromium music and My List fixtures passed 6/6, focused Firefox and WebKit fixtures passed 2/2, and supporting unit cases passed 21/21. TypeScript, targeted ESLint, and diff checks passed.
- **GitHub** Fix `2c8470660108d693c79f9d67fb059cc5e0da474b` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 45 — BH-A2-045

- **Severity** P2. Reproduced 2026-12-05 CET.
- **Reproduction and cause** Open Music Search from a URL with a query and activate Clear with Enter. The field empties but focus falls to the page body and the query stays in the URL, so reload restores the supposedly cleared search. The earlier BH-38 fix addressed results and route query changes rather than clearing the history entry.
- **Fix** Clear the stored query and remove only the query parameter from the current browser history entry when the button or keyboard empties the field. Keep the input mounted and focused, while continuing to accept query changes from navigation.
- **Modified files** `packages/obsidian-web/src/app/music/search/page.tsx` and `packages/obsidian-web/e2e/music.spec.ts`.
- **Verification** The fixture and live browser probe reproduced lost focus and stale URL behavior before the patch. Live Chromium verified focus, a clean URL, empty input after reload, and Back returning to Music. The fixture also preserved unrelated URL parameters and the fragment, handled same-route query changes, and cleared the URL when the field was emptied directly. All five Chromium music cases, both focused Firefox and WebKit checks, and six supporting unit tests passed. TypeScript, targeted ESLint, and diff checks passed.
- **GitHub** Fix `037fda3aa880de27debc7a96578d0e949f875f79` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 46 — BH-A2-046

- **Severity** Medium. Music Search hid successful categories when another category request failed, and artist request failures were silent.
- **Discovered** 2026-12-05 12:49 CET. Search `Love` in the live test session. Reload while the test browser injects HTTP 503 for the matching album request only. The healthy search displayed 10 songs. The interrupted search displayed zero and showed the full-search error.
- **Root cause** Music Search grouped category requests under `Promise.all` and suppressed artist request errors independently.
- **Fix** `music-queries.ts` collects category outcomes and preserves the full-search error for complete failure or session rejection. `music/search/page.tsx` keeps successful results, names missing categories, and offers Retry. The no-results message appears after a completed search with no failures or matches.
- **Verification** Live authenticated Chromium preserved all 10 songs under the injected album 503 and cleared the warning on Retry. `e2e/music.spec.ts` covers artist and album outages, all-category failure, successful retries, and the empty state. Six Chromium music cases, the focused Firefox and WebKit cases, 11 unit tests, TypeScript, ESLint, and diff checks passed.
- **Status** Fix `b89f81e78c3fbd591c5c057f0fdc4863b63487c4` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 47 — BH-A2-047

- **Severity** Medium. Music Genre hid the successful section and removed the play controls when the album request failed.
- **Discovered** 2026-12-05 12:52 CET. Open a genre from live Music, verify the Songs section, go Back, then reopen while the test browser injects HTTP 503 for just the album request. The healthy route had two songs. The interrupted route had zero and the full-genre error appeared. Browser Back returned to the genre list.
- **Root cause** Album and song responses were coupled through `Promise.all`. A single failure rejected the entire genre query.
- **Fix** `packages/obsidian-web/src/lib/jellyfin/music-queries.ts` returns the successful section and identifies the failed section. `packages/obsidian-web/src/app/music/genre/[name]/page.tsx` provides Retry, keeps available content and its playback controls, and reserves the empty state for successful requests.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` verifies album-only and song-only failures, control availability, Retry, and Back. The live Chromium test preserved both songs and Play Genre during the injected album outage and restored Albums on Retry. Seven Chromium music tests, the focused Firefox and WebKit checks, nine unit tests, TypeScript, ESLint, and diff checks passed.
- **Status** Fix `65780a7631a03600c587af1bdbc399f8e901781d` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 48 — BH-A2-048

- **Severity** Medium. Long artist biographies were clipped with no way to reveal the remaining text.
- **Discovered** 2026-12-05 12:55 CET. Open an artist with a long overview at 390 × 844. The fixture measured 60 pixels of visible biography text with additional content clipped and no disclosure. Five catalog artists inspected before fault reproduction had no overview in their live responses.
- **Root cause** The artist page applied a permanent three-line clamp to the only biography element.
- **Fix** `packages/obsidian-web/src/app/music/artist/[id]/page.tsx` provides a native, collapsed Biography disclosure with keyboard focus styling and displays the full overview when open.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` verifies Tab reaches the disclosure, Enter reveals the full text without clipping, and Space closes it while focus stays on the control. Eight Chromium music cases, the focused Firefox and WebKit checks, five supporting unit tests, TypeScript, ESLint, and diff checks passed. An authenticated Chromium probe also verified keyboard interaction with a synthetic biography added to one real artist response in the test browser. No catalog data was changed.
- **Status** Fix `7670f37ab3a74689030762f3a3d88498e8c85820` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 49 — BH-A2-049

- **Severity** Medium. Long album notes were clipped with no way to read the remainder.
- **Discovered** 2026-12-05 12:57 CET. Five sampled live albums had empty overviews. At 390 × 844, an album fixture with a long overview exposed only the first three lines (60 pixels) and offered no disclosure.
- **Root cause** The album detail page permanently applied a three-line clamp to the only overview.
- **Fix** `packages/obsidian-web/src/components/music/music-overview.tsx` shares the native disclosure between the album and artist pages. Album pages expose the full text through Album notes when an overview exists.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` verifies Tab into Album notes, Enter to reveal all text, Space to close, and Tab onward to Play Album. It also checks the track list and that albums without overviews have no empty disclosure. Nine Chromium music cases, four focused Firefox and WebKit cases, five supporting unit tests, TypeScript, ESLint, and diff checks passed. An authenticated Chromium probe exposed synthetic notes added to one real album response in the test browser and verified the full text and focus order.
- **Status** Fix `84ef99ea9bee112d77066eef16e3d05ae9269932` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 50 — BH-A2-050

- **Severity** Medium. Artist Radio and Album Instant Mix gave no feedback when Jellyfin returned an empty mix.
- **Discovered** 2026-12-05 13:00 CET. In authenticated Chromium, click Artist Radio or Instant Mix after having the test browser substitute an otherwise successful response with an empty list. The real requests each returned HTTP 200 with 25 tracks. The substituted responses produced no feedback and sent zero playback requests.
- **Root cause** Both handlers handled populated lists and exceptions, and returned silently when the successful response contained zero tracks.
- **Fix** `packages/obsidian-web/src/app/music/artist/[id]/page.tsx` and `packages/obsidian-web/src/app/music/album/[id]/page.tsx` show a specific informational notification through the existing polite announcement region and return before touching the queue.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` verifies the visible and announced messages, button focus, the current paused track, and unchanged two-track queue order. Ten Chromium music cases, the focused Firefox and WebKit cases, five supporting unit tests, TypeScript, ESLint, and diff checks passed. Both authenticated Chromium probes reported feedback and zero playback requests with the injected empty data.
- **Status** Fix `85e05531a4f26840b784ed79bb5cd466d51555f7` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 51 — BH-A2-051

- **Severity** Medium. A late mix could interrupt newer track playback and replace the queue.
- **Discovered** 2026-12-05 13:03 CET. Hold a mix request in a local browser fixture, play Submerged Mirror, and release the mix. Album Instant Mix, Artist Radio, and the track menu each switched to Telemetry One after the newer selection.
- **Root cause** Each entry point independently applied the queue when its request completed, with no check for a newer playback command.
- **Fix** `packages/obsidian-web/src/store/music-player-store.ts` owns pending mix results and invalidates them on newer mixes, explicit playback commands, clearing the queue, and account changes. Automatic track advancement keeps a pending mix valid. The album, artist, and track menu use the same guarded action.
- **Regression and verification** The music browser test covers all three entry points. The player-store tests cover out-of-order mixes, stale and current errors, pause, manual advance, queue clearing, account reset, and automatic advance. Eleven Chromium music cases, four focused Firefox and WebKit cases, 27 unit tests, TypeScript, ESLint, and diff checks passed. In an authenticated Chromium check, a delayed real 25-track album mix did not reopen the locally cleared queue and emitted zero playback reports.
- **Status** Fix `ef524d77ddbe74226533c625017e1955c0e40606` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 52 — BH-A2-052

- **Severity** Medium. The track menu Instant Mix action gave no feedback when Jellyfin returned an empty mix. This is the track-menu entry point of the behavior addressed on the album and artist pages in BH-A2-050.
- **Discovered** 2026-12-05 13:07 CET. In authenticated Chromium, open a track menu and select Instant Mix after having the test browser replace the live HTTP 200 response with an empty list. The underlying server supplied 25 tracks, and the simulated empty response produced no feedback or playback requests.
- **Root cause** `TrackRow` announced only the started and error outcomes, leaving the empty outcome silent.
- **Fix** `packages/obsidian-web/src/components/music/track-row.tsx` announces the empty result through the existing notification and polite live region. The shared player returns before changing the queue.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` checks the notice, the return of keyboard focus to the track menu button, the paused track, and unchanged two-track queue order. Eleven Chromium music cases, the focused Firefox and WebKit cases, 20 unit tests, TypeScript, ESLint, and diff checks passed. Authenticated Chromium confirmed the announcement and focus after an injected empty response, with zero playback requests.
- **Status** Fix `cee199bf03c29ad31e70d1a11f76bf6ba9a97f4c` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 53 — BH-A2-053

- **Scope** Genre names containing URL-sensitive characters. Cycle ID used for regression coverage.
- **Result** No defect reproduced. Synthetic `Field %2F Tape` and `C++ / Pré-1980 100%` genre labels survived artist or album link navigation and reload. The exact label remained in the heading, the browser sent it unchanged as the Jellyfin genre filter, and the fixture returned the matching song.
- **Coverage** `packages/obsidian-web/e2e/music.spec.ts` now asserts the encoded link, displayed label, outgoing filter, and matching song before and after reload for both cases. The fixture retains the existing Biography keyboard focus order.
- **Verification** Twelve Chromium music cases, four focused Firefox and WebKit cases, four supporting unit tests, TypeScript, ESLint, and diff checks passed. In an authenticated Chromium check, one of 18 visible live genre links matched the punctuation or non-ASCII filter and preserved its exact label and Jellyfin request after navigation and reload.
- **Status** Regression coverage commit `7d4f40c05b3177b07b2de3ffceaa01cb96ff8387` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 54 — BH-A2-054

- **Severity** Medium, accessibility. The Popular Songs disclosure did not expose its collapsed or expanded state to assistive technology. See [WCAG 2.2 criterion 4.1.2](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html) and the [W3C disclosure pattern](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/).
- **Discovered** 2026-12-05 13:13 CET. On a live artist, activate See All with Enter and Show Less with Space. The visible songs changed from eight to twelve and back, while `aria-expanded` and `aria-controls` were absent.
- **Root cause** `packages/obsidian-web/src/app/music/artist/[id]/page.tsx` updated the button text and track list without exposing the disclosure state or identifying the controlled list.
- **Fix** The existing button exposes `aria-expanded` and references the track container through a stable `aria-controls` target.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` verifies the control relationship, browser accessibility snapshot, visible keyboard focus, and counts across Tab, Enter, and Space. Thirteen Chromium music cases, the focused Firefox and WebKit cases, five supporting unit tests, TypeScript, ESLint, and diff checks passed. Authenticated Chromium confirmed both exposed states and the 8–12–8 count, with zero violations from four scoped axe rules. Direct screen-reader output was not verified.
- **Status** Fix `7308073ce933199861d38fb05ae4c08904ceb278` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 55 — BH-A2-055

- **Severity** Medium, keyboard accessibility. Retrying a failed playlist load moved focus to the dialog container. The next Tab jumped back to New playlist name, away from the recovered list.
- **Discovered** 2026-12-05 13:16 CET. Open Add to Playlist from a live album while the browser injects playlist-list HTTP 503 responses. Restore the live request and activate Retry with Enter. The dialog remained open, but focus moved to its container and then to the name field.
- **Root cause** `ReelCompactLoader` removed the focused Retry button as the query changed state. The remaining dialog did not have a focus target at that point in the keyboard sequence.
- **Fix** `packages/obsidian-web/src/components/music/add-to-playlist-dialog.tsx` focuses the existing-playlists group before refetch starts. The group exposes loading state and remains mounted, so people can Tab to Retry if the request fails again, to the first playlist when results return, or to Close when the list is empty.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` verifies focus and busy state while a retry is held, repeated failure, a populated list, an empty list, and focus returning to the trigger on Escape. Fourteen Chromium music cases, focused Firefox and WebKit checks, five supporting unit tests, TypeScript, ESLint, and diff checks passed. Authenticated Chromium recovered HTTP 200 after two injected failures, kept focus on Existing playlists, and moved to Close on Tab when the live list was empty. No playlist changes were submitted.
- **Status** Fix `0a9c00043e4168c8f2824352133b4c30a05f7e10` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 56 — BH-A2-056

- **Severity** Medium, keyboard accessibility. Retrying a failed Music Search returned keyboard focus to the page body as soon as the Retry control disappeared.
- **Discovered** 2026-12-05 13:20 CET. Search `Love` in an authenticated browser while injecting HTTP 503 for just the album category. Restore the request and activate Retry with Enter. Songs and albums recovered, but the active element was `BODY`.
- **Root cause** The Retry button was removed as the error resolved. The page had no stable focus target before the results.
- **Fix** `packages/obsidian-web/src/app/music/search/page.tsx` focuses the persistent and named results region before refetch starts. It exposes the busy state and keeps the existing result order for Tab navigation.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` now covers the pending request, repeated partial failure, successful recovery with focus on the first song after Tab, and recovery to an empty result. Fourteen Chromium music cases, the focused Firefox and WebKit checks, 11 supporting unit tests, TypeScript, ESLint, and diff checks passed. In authenticated Chromium, a simulated album failure preserved all ten song results. Enter recovered the request, and the next Tab reached the first song.
- **Status** Fix `8997bb936ab2287406aaa6337438f291859a76ce` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 57 — BH-A2-057

- **Severity** Medium. Music Home silently kept stale recommendations after a failed Refresh Picks request and did not report an initial recommendation outage.
- **Discovered** 2026-12-05 13:22 CET. Open Music Home in authenticated Chromium, then activate Refresh Picks with the keyboard while the browser injects HTTP 503 for the recommendations request. Both attempts failed, eight cached shelves stayed visible, and the page showed no error.
- **Root cause** `packages/obsidian-web/src/app/music/page.tsx` rendered loading and successful recommendation results but had no feedback for a failed ORBIT Music query.
- **Fix** Music Home uses the existing alert presentation near Refresh Picks. It explains when the visible recommendations came from the previous load and tells users how to retry if there are no cached shelves.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` verifies the initial failure, successful first load, failed refresh with previous recommendations and genres still visible, and a successful retry that clears the alert. Fifteen Chromium music cases, focused Firefox and WebKit checks, four ORBIT Music unit tests, TypeScript, ESLint, and diff checks passed. The authenticated retest kept all eight shelves through the two injected failures, displayed the error, and cleared it when the real endpoint recovered.
- **Status** Fix `87148d760d8f82aa14d4955a0603334318605031` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 58 — BH-A2-058

- **Severity** Medium. Refresh Picks recomputed recommendations from the existing snapshot without asking ORBIT to refresh its Jellyfin catalog inputs.
- **Discovered** 2026-12-05 13:26 CET. In authenticated Chromium, open Music Home and activate Refresh Picks with Enter. Both requests omitted the `refresh` option, although the recommendation endpoint uses `refresh=1` to rescan before assembling picks.
- **Root cause** `packages/obsidian-web/src/app/music/page.tsx` used the ordinary recommendation query function for the explicit Refresh Picks action.
- **Fix** Refresh Picks now requests `refresh=1` through the same account-scoped query cache. Ordinary page loads and navigation prefetch continue using the normal cached recommendation path.
- **Regression and verification** `packages/obsidian-web/e2e/music.spec.ts` verifies the initial request uses the cached path, inserts a track into the isolated Jellyfin fixture, and confirms only manual refresh requests a rescan. The local ORBIT endpoint returned one additional catalog item and the new track appeared in Discover New Music. Sixteen Chromium music cases, four focused Firefox and WebKit cases, four ORBIT Music unit tests, TypeScript, ESLint, and diff checks passed. Authenticated Chromium confirmed the explicit refresh flag with the forced request intercepted in the browser so that check did not rescan the live catalog.
- **Status** Fix `4ef982715dacce2a7dd7ff4d4d2160cd9dc237d0` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 59 — BH-A2-059

- **Severity** Medium. Refresh Picks appeared to succeed when Jellyfin rejected the catalog scan.
- **Discovered** 2026-12-05 13:29 CET. In the isolated Jellyfin fixture, load Music Home, make the upstream catalog endpoint return HTTP 503, and activate Refresh Picks. ORBIT returned HTTP 200 with the cached catalog and the page showed no error. After exposing the upstream failure, the browser suite also showed the automatic retry switching to the normal cache-eligible request.
- **Root cause** `packages/obsidian-web/src/orbit/music/service.ts` swallowed both routine and explicit scan failures. The shared observer in `packages/obsidian-web/src/app/music/page.tsx` could replace the explicit refresh query function before the automatic retry.
- **Fix** Explicit scans propagate failure through the existing API error response and refresh alert. The separate manual operation retries the explicit scan and only replaces picks when it succeeds for the originating account. Ordinary reads can still use the last valid snapshot.
- **Regression and verification** `packages/obsidian-web/src/orbit/tests/obsidian-music.test.ts` verifies the background fallback and that a failed explicit scan leaves the snapshot unchanged. `packages/obsidian-web/e2e/music.spec.ts` uses a real ORBIT endpoint backed by an isolated Jellyfin fixture and verifies two failed forced attempts, cached picks and genres, the alert, and recovery. Seventeen Chromium music cases, six focused Firefox and WebKit cases, five ORBIT Music unit tests, TypeScript, ESLint, and diff checks passed. The upstream outage was simulated locally.
- **Status** Fix `084a426f6368940a782dbd49d8e0ae51875a929a` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #2 Cycle 60 — BH-A2-060

- **Severity** Medium. When two manual catalog rescans for the same account overlapped, an earlier response could erase tracks just added by the newer scan.
- **Discovered** 2026-12-05 13:35 CET. Hold the first forced scan in a temporary SQLite service fixture, complete the second with two tracks, then release the older one-track reply. The repository returned only the original track. This extends BH-27, which already covered coalescing ordinary loads.
- **Root cause** `packages/obsidian-web/src/orbit/music/service.ts` let forced scans bypass the tracked in-flight scan. Both scans could publish independently in completion order.
- **Fix** Later manual scans wait for the preceding scan for that server and user to settle, then make their own Jellyfin catalog request. Ordinary concurrent loads still reuse the pending scan. A failed preceding scan does not block the next refresh.
- **Regression and verification** `packages/obsidian-web/src/orbit/tests/obsidian-music.test.ts` covers successful and failed predecessors and checks the final saved snapshot. `packages/obsidian-web/e2e/music.spec.ts` uses two tabs and an isolated Jellyfin fixture to verify that the second refresh sees a new track and it survives reload. Eighteen Chromium music cases, four focused Firefox and WebKit cases, seven ORBIT Music unit tests, TypeScript, ESLint, and diff checks passed.
- **Status** Fix `8fcb672187cec6e8c1614df8ba58e184ae010150` pushed to `origin/main` and verified by fetching the remote branch.

### Agent #3 Cycle 8 — BH-A3-009

- **Severity and surface** P2, global search with a reduced visual viewport. Confirmed December 4, 2026 at 22:47 CET.
- **Reproduction** In Edge with a 768 × 1024 layout viewport, open global search and enter a title. Reduce the visual viewport height to 420 px while retaining the layout viewport dimensions, as a tablet keyboard can do. The input and part of the close button fall below the visible area.
- **Cause and fix** The dialog size used the visual viewport, while its vertical center still used the layout viewport. Compute the center from the visual viewport height and top offset. The existing top-aligned rules still apply at narrow or short layout viewports.
- **Files** `packages/obsidian-web/src/app/globals.css` and `packages/obsidian-web/e2e/reel-search.spec.ts`.
- **Verification** The Chromium regression failed before the fix and all seven search tests passed after it. Targeted ESLint and TypeScript passed. Edge measured the 768 × 1024 dialog bottom moving from y=658 to y=356 within the 420 px visible area. The dialog also fit at 844 × 600 with a 300 px visible height and at 390 × 844 with a 270 px visible height. The 1440 × 900 desktop position matched the baseline. These checks simulated viewport geometry in the browser. Physical tablet keyboards were outside this check.
- **Evidence** Local Agent #3 captures `search-visual-viewport-before-768.png` and `search-visual-viewport-after-768.png` in `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`.
- **Status** Verified and pushed as commit a1ec1812cd727a059a8304e17e4b7d96be483126 on branch codex/reel-agent3-bh-a3-009. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 9 — live Jellyfin browser verification

- **Live verified** On integrated main at `2fb1d2c`, an isolated Chromium context connected through Reel's server form, signed in, rendered the home shelves, browsed the Movies and Series libraries, opened one real detail page from each, returned with browser Back, and retained its session after reload. At 390 × 844, mobile quick search rendered live suggestions and Escape restored focus to the dock launcher. No uncaught page errors were seen.
- **Observed timing** A single local development run took 1.78 s from sign-in click to Home, 1.27 s to the first movie card, 0.84 s to the first series card, and 0.97 s to the first mobile suggestion. These are single-run client observations, not performance baselines. All 25 captured Jellyfin XHR responses and 111 image responses returned 200 during the run, including successful rendered artwork.
- **BH-A3-009 live catalog verification** At 768 × 1024, with a simulated visual viewport from y=24 to y=444, the main-branch dialog extended to y=706 and clipped part of the results. On `codex/reel-agent3-bh-a3-009` with the same live catalog query, it fit from y=40 to y=428, and keyboard focus returned to the launcher after Escape. The two same-title suggestions opened distinct item pages. Physical keyboard behavior remains unverified.
- **Evidence** Local Agent #3 directory `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`. Live captures use `live-cycle9-*.png` and `live-search-viewport-{before,after}.png`. No browser traces or storage state were recorded.
- **Cumulative status** Eight earlier fixes are verified in main. BH-A3-009 is verified on GitHub in commit `a1ec181` and now also verified with live catalog data. This cycle did not start playback or change server-wide settings, favorites, watch status, playlists, or preferences.
- **Next** Inspect video playback and menus on the live account with playback reporting isolated before any test that changes persistent account state.

### Agent #3 Cycle 10 — BH-A3-010

- **Severity and surface** P2, video-player menus in short landscape. Confirmed December 4, 2026 at 22:56 CET.
- **Live reproduction** Open a movie with audio and caption tracks, start playback, pause, resize to 568 × 320 or 844 × 390, and open Audio and subtitle tracks or Playback speed and stream quality. Both panels started at y=12 and covered the player header. Header text showed through the glass menu.
- **Cause and fix** Collision placement reserved a generic viewport inset and ignored the top dock. Measure the rendered top dock and reserve its footprint when placing the two bottom-dock menus. Add a small gap above the control dock.
- **Files** `packages/obsidian-web/src/components/player/video-player.tsx`, `packages/obsidian-web/src/components/player/player-menus.tsx`, and `packages/obsidian-web/e2e/reel-captions.spec.ts`.
- **Live verified** Chromium decoded and paused a 1920 × 1080 Jellyfin transcode. The last run reached advancing video in 6.50 s from Play. Two HLS manifest requests returned 200 and seven media responses returned 206. Both menu tops landed at y=79 with the Back control ending at y=63 at 568 × 320, and at y=81 with the Back control ending at y=65 at 844 × 390. Both menus scrolled at 568 × 320 and restored keyboard focus on Escape at both landscape sizes and 1440 × 900. Playback reporting was intercepted to protect the shared account. Durable progress and actual subtitle synchronization were outside this check.
- **Fixture verified** The new browser regression reproduced the overlap before the fix. All nine caption and player-preview Chromium tests passed after it. Targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Evidence** Local Agent #3 captures `live-cycle10-568-tracks.png`, `live-cycle10-after-568-tracks.png`, and corresponding settings and 844 px captures in `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`.
- **Status** Verified and pushed as commit 50c5fca8330fc8028657ef75edaa3ee26a063eaa on branch codex/reel-agent3-bh-a3-010. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 12 — BH-A3-012

- **Severity and surface** P2, retry after a failed Music stream. Confirmed December 4, 2026 at 23:06 CET.
- **Live reproduction** Play a live track that fails both stream requests, wait for the player to stop, and press Play music. Reel showed Pause without issuing a new audio request or advancing the playhead.
- **Cause and fix** The audio engine kept its failure marker for the selected track. A Play action set the playing flag but skipped playback because the engine never reloaded that track. An explicit replay now resets the failed load and starts the primary stream again, with one fallback available for that attempt.
- **Files** `packages/obsidian-web/src/components/music/audio-engine.tsx` and `packages/obsidian-web/src/components/__tests__/audio-engine.test.tsx`.
- **Live verified** The same control track initially produced zero retry responses. After the fix, pressing Play issued two fresh requests. When Jellyfin rejected both, Reel returned to the stopped state rather than leaving Pause visible. Playback reporting was intercepted to protect the shared account.
- **Fixture verified** The new audio-engine test failed before the fix and passed afterward. Seven audio-engine and music-store unit tests, three Music browser tests, targeted ESLint, TypeScript, and the production build passed.
- **BH-A3-011 status** The original stream problem remains open. A FLAC control had runtime and an enumerated audio stream, yet its regular source returned 404 and the fallback returned 500. Direct authenticated range requests returned 404 for sampled tracks from three separate albums. No live audio decode or queue continuity is claimed.
- **Evidence** Local Agent #3 captures `live-cycle12-retry-failure-0.png` and `live-cycle12-retry-after-failure-0.png` in `C:/Users/Matic/AppData/Local/Temp/Reel-Agent3-Evidence/`.
- **Status** Verified and pushed as commit dacfc6ccfa0ddcc3bd8e781668d64b8602dbe12b on branch codex/reel-agent3-bh-a3-012. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 13 — BH-A3-013

- **Severity and surface** P2, long Now Playing track titles at narrow widths. Confirmed December 4, 2026 at 23:11 CET.
- **Live reproduction** At 320 × 568, open an album, start the queue, and open Now Playing from the mini-player. The main heading replaced most of the title with an ellipsis and provided no way to disclose it within the heading.
- **Cause and fix** A single-line truncation utility clipped the heading at every width. Let long track titles wrap within their existing column, including words longer than the available width.
- **Files** `packages/obsidian-web/src/components/music/now-playing-overlay.tsx` and `packages/obsidian-web/e2e/music.spec.ts`.
- **Live verified** The same track rendered its full heading across two lines at 320 × 568 and 390 × 844. No measured heading overflow occurred at those sizes, 568 × 320, or 1440 × 900. With a live catalog queue, Escape returned focus from the queue to Now Playing and from Now Playing to its launcher at all four sizes. Audio decoding remained unavailable for the sampled track and playback reporting was intercepted.
- **Fixture verified** The new browser case reproduced 717 CSS px of heading overflow at 320 px before the change. All four Music Playwright tests, targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Evidence** Compare `live-cycle13-now-playing-320.png` and `live-cycle13-after-now-playing-320.png` in the local Agent #3 evidence folder.
- **Status** Verified and pushed as commit 584b4308284790ac7fd21b2241af8a2fbe1c792a on branch codex/reel-agent3-bh-a3-013. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 14 — BH-A3-014

- **Severity and surface** P3, empty collection cards at 320 px. Confirmed December 4, 2026 at 23:15 CET.
- **Live reproduction** Open My List at 320 × 568. With a collection empty, scroll the Browse Movies and Browse Series actions into view. Both buttons extend outside the card. Favorites and Continue Watching showed the same behavior when empty.
- **Cause and fix** The shared empty-state row forced both buttons onto one line inside the padded panel. Allow the row to wrap when there is insufficient width.
- **Files** `packages/obsidian-web/src/app/my-list/page.tsx` and `packages/obsidian-web/e2e/my-list.spec.ts`.
- **Live verified** The empty cards on all three tabs contained both buttons at 320 × 568, 390 × 844, 568 × 320, and 1440 × 900. The actions stacked when space was tight and remained side by side at the landscape and desktop sizes. The live test account collections were empty and no account data changed.
- **Fixture verified** The browser regression measured 7.875 CSS px of card overflow before the change. All three My List Playwright tests, targeted ESLint, TypeScript, and Git whitespace checks passed.
- **Evidence** Compare `live-cycle14-320-my-list.png` and `live-cycle14-after-320-my-list.png` in the local Agent #3 evidence folder.
- **Status** Verified and pushed as commit b3b1cb28e0b0b29af8c94048596ee9f3a40686a0 on branch codex/reel-agent3-bh-a3-014. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-015 | Keyboard focus drops when Integrations opens Personalization

- **Severity** Medium. The keyboard and screen-reader starting point resets to the page body when the Manage personalization button leaves the page.
- **Reproduction** With a live non-admin Jellyfin session, open Settings → Integrations and press Enter on Manage personalization. The Personalization heading appeared with focus on BODY at 320×568, 568×320, 768×1024, and 1440×900. The fixture reproduced the failed heading focus assertion before the fix.
- **Fix** Request heading focus when opening mobile details or following the in-panel action. Preserve the mobile Integrations trigger for the return to All Settings and keep focus on tablet and desktop sidebar buttons when using them directly.
- **Verification** The same live workflow focused the Personalization heading at all four sizes. All Settings returned focus to Integrations at both mobile sizes. The Account sign-out dialog still restored focus on Escape, and the read-only Jellyfin health probe succeeded at all four sizes. Five Chromium Settings tests passed. The opt-in live account mutation audit was skipped. Targeted ESLint, TypeScript, and git diff checks passed.
- **Status** Verified and pushed as commit 79075debe093b63b5ecad8b449f34140ef95fd6a on branch codex/reel-agent3-bh-a3-015. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 16 | Live Personalization privacy confirmations

- **Live verified** Reset learned preferences and Delete local ORBIT history each focused Cancel on open, fit within the viewport, and restored focus to their trigger after Escape and keyboard Cancel respectively. Both flows passed at 320×568, 568×320, 768×1024, and 1440×900.
- **Scope** The probe dismissed both dialogs. It observed zero attempted recommendation preference writes. Reset and deletion remain covered by the isolated Settings audit.

### BH-A3-016 | Keep Movies in place when sorted results arrive

- **Severity** Medium. In live Chromium, scrolling the old Movies results while A–Z was loading could jump the catalog from 620 px to 0 px. Opening a title immediately afterward made Back return to 0 px.
- **Cause** The browser chose a visible card as a scroll anchor. When the delayed server response reordered that card, the browser scrolled to follow it while Movies was still the active route. The route correctly saved the position it received.
- **Fix** Exclude the catalog card grid from scroll anchoring in `packages/obsidian-web/src/components/media/browse-library-view.tsx`. Add a delayed-sort regression to `packages/obsidian-web/e2e/navigation-ready.spec.ts`.
- **Live verified** A gated live sort at 1440×900 twice jumped to 0 px before the change, while a temporary CSS override held at 620 px. With the source fix, sorted results and browser Back both kept 620 px at 390×844, 1024×768, 1280×720, 1440×900, 1920×1080, and 2560×1440. A–Z remained selected on every return. No account data was changed.
- **Fixture verified** The new Chromium regression failed at 244 px before the patch and passed at 620 px afterward. All 10 Chromium navigation tests passed. Targeted ESLint, TypeScript, the production build, and the staged diff check passed.
- **Evidence** Agent #3 evidence directory contains the desktop fixture failure under `BH-A3-016-before` and the live return screenshot `BH-A3-016-live-desktop-after-back.png`.
- **Status** Verified and pushed as commit f73b9562bea1cce31d3bf6d84f37e9c0756f47a2 on branch codex/reel-agent3-bh-a3-016. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 18 | Live My List keyboard navigation

- **Live verified** Arrow keys selected Favorites and Continue Watching. Browse Movies activated by keyboard from the empty Continue Watching panel. Back restored the selected collection at 320×568, 390×844, 768×1024, and 1440×900. The focused Browse Movies link sat above the mobile dock at both mobile sizes. No collection data changed.
- **Integration status** The 320 px action row still extends slightly beyond its card on the current main-based build. This matches BH-A3-014, whose verified fix is on `codex/reel-agent3-bh-a3-014`.

### BH-A3-017 | Keep focused genre search visible in landscape

- **Severity** Medium. In Series at 568×320, pressing End in the Genre search moved the parent popup 172 px and hid the focused search field.
- **Cause and fix** The list and the popup both scrolled, and keyboard navigation moved both ancestors to reveal the active option. The combobox now limits its height to the available space and scrolls only the list. At heights up to 360 px, the heading remains available to screen readers while its visible space goes to the options.
- **Live verified** End kept the search and active option visible with zero popup scroll at 320×568, 568×320, 768×1024, and 1440×900. Escape restored focus to Genre and Refine at all sizes. No account data changed.
- **Fixture verified** The new End and Home regression failed on the hidden search input before the patch. The three genre tests passed on Chromium, Firefox, and WebKit. All four tests in the existing UI regression suite, targeted ESLint, production build with TypeScript, and staged whitespace checks passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/ui/combobox.tsx` and `packages/obsidian-web/e2e/catalog-genres.spec.ts`. The Agent #3 evidence directory contains `cycle19-series-genre-end-568.png` and `cycle19-series-after-genre-end-568.png`.
- **Status** Verified and pushed as commit 65b09f9bd46667252fccf6123d53565143c8d3d7 on branch codex/reel-agent3-bh-a3-017. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 20 | Live movie detail More actions menu

- **Live verified** Keyboard Enter opened More actions and focused the first item. End focused a fully visible last item at 320×568, 568×320, 768×1024, and 1440×900. The menu fit every viewport, scrolling internally by 123 px at 568×320. Escape closed it and returned focus to More actions at all four sizes.
- **Evidence** Agent #3 evidence directory contains `cycle20-movie-menu-568.png`. The probe activated no menu actions and made no account changes.

### Agent #3 Cycle 21 | Live movie synopsis at narrow widths

- **Live verified** A movie with a title logo and long synopsis showed the complete synopsis in About at 320×568, 568×320, 640×450, and 1440×900. The logo fit horizontally, the title was exposed as a heading, and the document had no horizontal overflow.
- **Scope** The 640×450 case emulates the CSS layout dimensions of a 1280×900 viewport at 200% zoom. This probe exercised viewport sizing. It made no account changes.
- **Evidence** Agent #3 evidence directory contains `cycle21-movie-synopsis-320.png` and the other viewport captures.

### Agent #3 Cycle 22 | Live season selection and episode keyboard navigation

- **Live verified** A 21-episode season fit at 320×568, 568×320, 768×1024, and 1440×900. Keyboard season selection returned focus to the picker. Opening an episode marked its current row, and Back returned to the season.
- **Keyboard coverage** At 320×568, 390×844, and 568×320, 16 consecutive episode link and button focus targets per size fit in the viewport without overlapping the header or dock. No playback or watched-status actions were activated.
- **Limit** Thirteen sampled seasons across eight live series had between 6 and 23 episodes, so this sample did not exercise the Show more episodes button. The Agent #3 evidence directory contains `cycle22-season-320.png` and the other responsive captures.

### BH-A3-018 | Reveal the current Music section on narrow screens

- **Severity** Medium. Opening Music Search directly at 320×568 or 390×844 clipped the active tab label. The 320 px fixture exposed only 10% of the selected link.
- **Cause and fix** The horizontal Music sections strip mounted at its leading edge regardless of the current route. It now reveals the current link within the strip's padding when the route or strip size changes. The adjustment scrolls only the strip and leaves keyboard focus in place.
- **Live verified** Search Music was fully visible at 320×568, 390×844, 568×320, and 1440×900. Resizing from desktop to 320 px kept the search field focused and the page at 0 px. Favorites navigation and the local playlist draft form also passed. No playlist changes were submitted.
- **Fixture verified** The regression failed before the change and passed on Chromium, Firefox, and WebKit. All four Chromium music tests, targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/music/music-subnav.tsx` and `packages/obsidian-web/e2e/music.spec.ts`. Compare `cycle23-music-search-320.png` with `cycle23-after-music-search-320.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit d3647cac91119baa779070442d6de8254f6a51a0 on branch codex/reel-agent3-bh-a3-018. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-019 | Keep typing after clearing Music Search

- **Severity** Medium. Activating Clear music search by keyboard removed the focused button and sent focus to the page body. The query cleared successfully, but keyboard users had to find the search field again.
- **Cause and fix** The clear button unmounts when the raw query becomes empty. The handler now returns focus to the search input with scrolling suppressed.
- **Live verified** At 320×568, 568×320, and 1440×900, Music Search showed real tracks for the first query and the proper no-match state for a second. Keyboard Clear returned focus to the input. Typing a fresh live query immediately brought back the track results. No account data changed.
- **Fixture verified** The new test failed on the lost focus before the fix and passed afterward on Chromium, Firefox, and WebKit. All four Chromium music tests, targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/app/music/search/page.tsx` and `packages/obsidian-web/e2e/music.spec.ts`. Agent #3 evidence includes `BH-A3-019-before` and the visible input focus ring in `cycle24-after-music-clear-320.png`.
- **Status** Verified and pushed as commit 1509731ca05e2b536874fc6f12e146b989412fe6 on branch codex/reel-agent3-bh-a3-019. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-020 | Wrap long queries in the Music Search no-match message

- **Severity** Low. A long filename-style query clipped outside the Music Search empty state by 462 CSS px at 320×568 and 214 CSS px at 568×320.
- **Cause and fix** A query with no spaces created a single line wider than the message. The paragraph now wraps unbroken text when needed, following Library Search.
- **Live verified** The complete query fit the message at 320×568, 568×320, and 1440×900. Library Search also fit the same query. There was zero measured horizontal text or page overflow at all tested sizes. No account data changed.
- **Fixture verified** The DOM text measurement failed before the change and passed on Chromium, Firefox, and WebKit afterward. All four Chromium music tests, targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/app/music/search/page.tsx` and `packages/obsidian-web/e2e/music.spec.ts`. Agent #3 evidence includes `cycle25-music-320.png` and `cycle25-after-music-320.png`.
- **Status** Verified and pushed as commit a9a855e20cdcc54ad1bd3ad41054228e1a95567e on branch codex/reel-agent3-bh-a3-020. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 26 | Live Music Search album and browser Back

- **Live verified** Searching for a title selected from the live Music catalog produced an album result. Opening the album and using Back restored the query and the same album at 320×568, 568×320, and 1440×900. The scroll position returned to 56 px, 340 px, and 0 px respectively, matching its position before navigation.
- **Evidence** Agent #3 evidence includes `cycle26-music-back-320.png` and the other responsive captures. No account data changed.

### BH-A3-021 | Restore the track menu button after Add to Playlist closes

- **Severity** Medium. On tablet and desktop, Escape or Close after opening Add to Playlist from a track menu could leave keyboard focus on the page body.
- **Cause and fix** When the dialog opens during the menu exit, generic restoration can capture the transient menu item. The row now supplies the original More actions button as the dialog's return target. The album-wide direct trigger continues to use the dialog's built-in focus restoration.
- **Live verified** Add to Playlist opened via keyboard and restored focus to the same track button at 320×568, 568×320, 768×1024, and 1440×900. The dialog fit each viewport. No playlist changes were submitted.
- **Fixture verified** A longer menu exit animation made the focus loss reproducible before the change. The new test checks Escape and Close, and verifies the album-wide direct trigger. It passed in Chromium, Firefox, and WebKit. All four Chromium music tests, targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/music/track-row.tsx`, `packages/obsidian-web/src/components/music/add-to-playlist-dialog.tsx`, and `packages/obsidian-web/e2e/music.spec.ts`. Agent #3 evidence includes `BH-A3-021-before` and `cycle27-after-playlist-focus-1440.png`.
- **Status** Verified and pushed as commit 5fc8b9767f33eea71456f5126521827bc5744ecd on branch codex/reel-agent3-bh-a3-021. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 28 | Live track menu to artist and back

- **Live verified** The Go to Artist command from an album track opened a real artist page. Browser Back restored the exact album offset and the original track button was visible at 320×568, 568×320, 768×1024, and 1440×900. No track was played and no account data changed.
- **Evidence** Agent #3 evidence includes `cycle28-track-back-320.png` and the other responsive captures.

### BH-A3-022 | Keep Popular Songs track titles readable at compact widths

- **Severity** High, compact layout. At 320×568 in Chromium, all eight Popular Songs title buttons measured 18 CSS px wide. Open an artist, scroll to Popular Songs, and compare the title beside the row's artwork and control buttons. Even the shortest title clipped.
- **Cause and fix** Track rows allocated fixed space to artwork and three controls. At compact widths, the remaining space could not hold a recognizable title. The row now uses its container width to hide the thumbnail when space is tight and allows the title to wrap in compact rows. Playback, favorite, and menu controls retain their sizes.
- **Live verified** All eight sampled titles fit with no horizontal page overflow at 320×568, 375×667, 390×844, 430×932, 568×320, 640×450, 768×1024, 1440×900, 3440×1440, and 3840×2160. See All and Show Less kept keyboard focus and the expected row count. The mirrored Popular Songs region kept its controls clear of the title at 320 and 1440 CSS px.
- **Limits** The 640×450 viewport approximated the layout dimensions of a 1280×900 window at 200% zoom. Actual browser zoom and translated text were outside this check. No playback or account changes were triggered.
- **Fixture verified** The 320 px regression failed before the patch and passed on Chromium, Firefox, and WebKit. All four Chromium music tests, targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/music/track-row.tsx` and `packages/obsidian-web/e2e/music.spec.ts`. Compare `cycle29-artist-tracks-320.png` and `cycle29-after-artist-tracks-320.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit 0d4964e60cbf3be50083de22ad3ecf62f8afb863 on branch codex/reel-agent3-bh-a3-022. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 30 | Live Popular Songs repeated titles

- **Live verified** The sampled artist's Popular Songs response contained 25 track records and 25 unique Jellyfin IDs. Five pairs shared the visible title, artist, album and track number, with identical exact runtimes and album IDs. Reel presented each distinct catalog record once.
- **Scope** The probe compared the live response with the displayed rows. It made no account changes. The catalog records alone do not establish whether the audio files are equivalent.

### BH-A3-023 | Keep the Related Artists link name concise

- **Severity** Low. In live Chromium, a Related Artists card with a portrait exposed the artist name twice in its accessible link name at 320×568 and 1440×900.
- **Cause and fix** The portrait alt text and visible name both contributed to the link name. The card now treats the portrait as decorative. Its visible name and Artist label provide the link name.
- **Live verified** The portrait remained visible, the artist name appeared once in the accessibility snapshot, and Enter opened the expected artist at both sizes. This check measured browser accessibility output. Screen reader speech was outside its scope.
- **Fixture verified** The test failed on the duplicated name before the change and passed in Chromium, Firefox, and WebKit afterward. All four Chromium music tests, targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/music/music-cards.tsx` and `packages/obsidian-web/e2e/music.spec.ts`. Compare `cycle31-related-artist-320.png` and `cycle31-after-related-artist-320.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit 181b5bf8376bed3eabf42f33eefde4740e90965b on branch codex/reel-agent3-bh-a3-023. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-024 | Keep Related Artists names distinguishable

- **Severity** Medium. In live Related Artists at 768×1024, 9 of 12 labels showed ellipses, and distinct cards with the same leading name were indistinguishable before navigation.
- **Cause and fix** A single-line truncation rule hid the distinguishing parts of long names. The shared artist card now lets names wrap, including long unbroken words.
- **Live verified** The 12 cards fit at each checked viewport from 320×568 to 3440×1440, with zero measured name or horizontal page overflow. The artwork grid kept its aligned columns. Live recommendations can vary across requests.
- **Fixture verified** Two fixed artist names with the same prefix failed the text-fit check before the patch and passed in Chromium, Firefox, and WebKit afterward. All four Chromium music tests, targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/music/music-cards.tsx` and `packages/obsidian-web/e2e/music.spec.ts`. Compare `cycle32-artist-names-768.png` and `cycle32-after-artist-names-768.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit 87f5e748280e20008db59d189071bca6525eeaae on branch codex/reel-agent3-bh-a3-024. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-025 | Keep a focused Featured destination stable

- **Severity** Medium. In live Chromium with standard motion at 320×568 and 568×320, automatic rotation changed the destination of More info while keyboard focus stayed on the link.
- **Cause and fix** The rotation timer only recognized the explicit pause setting and reduced motion. The section now pauses when a control receives visible keyboard focus. Leaving focus keeps it paused until Resume is activated.
- **Live verified** More info retained its destination while focused at both compact sizes. The explicit Resume button restarted rotation, and keyboard slide selection continued to work. At 568×320 under reduced motion, automatic rotation remained disabled and manual selection worked.
- **Fixture verified** The controlled-clock test failed before the patch and passed on Chromium, Firefox, and WebKit. It verifies staying paused after focus leaves and pausing again when keyboard focus moves to a slide picker. Both Chromium fixture tests in the spec passed. The opt-in runtime case skipped. The separate live probe, targeted ESLint, TypeScript, production build, and staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/media/hero-billboard.tsx` and `packages/obsidian-web/e2e/obsidian.spec.ts`. Agent #3 evidence includes `BH-A3-025-before` and `cycle33-after-featured-568-no-preference.png`.
- **Status** Verified and pushed as commit 0fb267313463bda75791ac91e5c908f4498979fa on branch codex/reel-agent3-bh-a3-025. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-026 | Synchronize Featured titles with their action destinations

- **Severity** Medium. Selecting a slide kept the outgoing Featured title visible while More info already targeted the incoming title. The sampled mismatch spanned about 50 ms at 568×320 and 1440×900 in standard motion and 17 ms at 568×320 in reduced motion.
- **Cause and fix** The title waited for its outgoing animation to finish while the action links updated immediately. The title now swaps with its actions and plays the incoming animation. The backdrop crossfade remains separate and slide picker focus stays in place.
- **Live verified** Chromium captured zero mismatched frames for manual transitions at 568×320 in standard and reduced motion and at 1440×900 in standard motion. No playback or account changes occurred.
- **Fixture verified** The DOM observer caught the mismatch before the patch and verified the title, Play, More info, and My List action labels after the patch in Chromium, Firefox, and WebKit. Two Chromium fixture tests passed. The opt-in runtime case skipped, with live data checked by the separate probe. Targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/media/hero-billboard.tsx` and `packages/obsidian-web/e2e/obsidian.spec.ts`. Agent #3 evidence includes `BH-A3-026-before` and `cycle34-after-featured-settled-568-no-preference.png`.
- **Status** Verified and pushed as commit 31e9d7c8e831aefd8879c5d2a1743cb225fdd324 on branch codex/reel-agent3-bh-a3-026. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-027 | Keep a hovered Featured action stable

- **Severity** Medium. In live Chromium, hovering More info through one rotation interval changed its destination while the pointer stayed over the link.
- **Cause and fix** The rotation timer ignored mouse hover. It now suspends while a mouse pointer is in the Featured region and starts a fresh interval after it leaves. Explicit pause remains in effect independently.
- **Live verified** More info held its destination through a full interval at 1440×900 and 568×320, then changed after the pointer left. No playback or account data changed.
- **Fixture verified** The controlled-clock test failed before the patch and passed in Chromium, Firefox, and WebKit. It checks hover hold, rotation after leaving, and persistence of explicit pause. Two Chromium fixture tests passed. The opt-in runtime case skipped, with live data checked separately. Targeted ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/media/hero-billboard.tsx` and `packages/obsidian-web/e2e/obsidian.spec.ts`. Agent #3 evidence includes `BH-A3-027-before` and `cycle35-after-featured-hover-1440.png`.
- **Status** Verified and pushed as commit 9d3529dc8ad0ba63a9df47df58851c97db496a31 on branch codex/reel-agent3-bh-a3-027. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-028 | Keep focus at both ends of a media shelf

- **Severity** Medium. In live More Like This, pressing Enter on the right arrow through the last page dropped keyboard focus to the document body.
- **Cause and fix** A native disabled state blurred the focused button as soon as the shelf reached its boundary. The arrows now expose an unavailable direction through aria-disabled, skip it in sequential navigation, and ignore activation there. A focused arrow keeps its full-strength focus ring.
- **Live verified** Keyboard Enter reached both boundaries and retained focus at 768×1024 and 1440×900. The opposite direction stayed available and another Enter at the boundary left its state unchanged. No account data changed.
- **Fixture verified** The regression failed before the patch and passed in Chromium, Firefox, and WebKit. All six Chromium shelf tests passed on rerun. One initial concurrent run timed out opening a movie from the existing pointer test. The first live retest returned an unspecific assertion error, and two subsequent probes completed. Targeted ESLint, TypeScript, the production build, and the staged whitespace check passed.
- **Files and evidence** Changed `packages/obsidian-web/src/components/media/media-carousel.tsx` and `packages/obsidian-web/e2e/carousel-interaction.spec.ts`. Compare `cycle36-recommendation-end-1440.png` and `cycle36-recommendation-after-right-1440.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit db43a294497d8f54456727b14342ca15a0f1659f on branch codex/reel-agent3-bh-a3-028. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 37 | Live recommendation shelf edge layout

- **Live verified** After reaching either edge of More Like This, the boundary card settled within 2 CSS px of the shelf edge at 768×1024, 1024×768, 1440×900, 1920×1080, and 3440×1440. The apparently cropped boundary card was captured during scroll animation. No persistent clipping was observed.
- **Evidence** Agent #3 evidence includes `cycle37-recommendation-settled-right-1440.png` and the other responsive captures. No account data changed.

### Agent #3 Cycle 38 | Live Playback details text wrapping

- **Live verified** A 51-character audio value and a 562-character subtitles value wrapped within Playback details at 320×568, 568×320, 768×1024, and 1440×900. There was zero measured horizontal text or page overflow. At 320 px the subtitles value used 16 lines.
- **Evidence** Agent #3 evidence includes `cycle38-technical-320.png` and the other responsive captures. No account data changed.

### BH-A3-029 | Keep the chapter card visible during keyboard navigation

- **Severity** Medium. In a live movie with 24 chapters, Tab reached links with clipped focus outlines. At 320×568, four of the first eight focused cards had centers outside the hit-testable area, and a card clipped by up to 189 CSS px after the scroll settled.
- **Cause and fix** The chapter rail clipped the surrounding outline and native focus scrolling sometimes left a card mostly outside the visible rail. Add space for the outline and bring keyboard-focused links into view using the same focus treatment as the cast strip.
- **Live verified** In Chromium, all 24 focused cards were fully visible at 320×568, 568×320, 768×1024, and 1440×900. Each card center was hit-testable, and its horizontal and top outline edges showed zero measured clipping. No playback started or account data changed.
- **Fixture verified** The regression failed before the patch and passed in Chromium, Firefox, and WebKit. All 26 Chromium media detail tests, including the automated accessibility audit and visual snapshots, passed. Targeted ESLint, TypeScript, and the production build passed. WebKit exercised programmatic focus because its Playwright port skips links in its default Tab order. A screen-reader walkthrough was not run.
- **Evidence** Compare `cycle39-chapter-focus-320-2.png` and `cycle39-chapter-focus-after-320-2.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit 5fe026f818fabfd51212eddce14666b144586085 on branch codex/reel-agent3-bh-a3-029. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-030 | Remove repeated chapter titles in artwork placeholders

- **Severity** Low. When Jellyfin provides chapter metadata without thumbnails, Reel printed the same title inside the placeholder and directly below it. Reproduced on all 86 chapter cards across four live movies.
- **Fix** Keep the film icon and decorative fallback background. Display the chapter title and timestamp once, in the caption below the artwork.
- **Live verified** All 86 placeholders across the same four movies showed one chapter title each at 1440×900. The 24-card movie also passed at 320×568 and 568×320. Placeholder heights remained consistent and the page had no horizontal overflow. No playback started or account data changed.
- **Fixture verified** Before the patch the new regression found two copies of the title. Afterward the case passed in Chromium, Firefox, and WebKit, covering the title, timestamp, and chapter URL. All 26 Chromium media detail cases, targeted ESLint, TypeScript, and staged whitespace checks passed.
- **Evidence** Compare `cycle40-chapter-gallery-0.png` and `cycle40-chapter-gallery-after-0.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit 7a08defd4ede874155b0370a14a4663887cc7318 on branch codex/reel-agent3-bh-a3-030. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-031 | Keep enlarged dropdown labels inside narrow viewports

- **Severity** Medium. In a live movie, double the root font size and open More actions at 320×568 or 422×195. The menu extends beyond the right edge, clipping labels and their focus indicators. The 320×568 fixture exposed only 66% of the menu.
- **Cause and fix** A fixed 14 rem minimum overrode the viewport maximum when the root font grew. Limit both sizing bounds to Radix's available width and limit item side padding on narrow screens so long labels can wrap without overflowing.
- **Live verified** At 200% root text size Chromium fit the menu and the last focused item at 320×568, 568×320, 422×195, and 720×450. Escape restored the trigger at each size. Firefox and WebKit also fit the menu horizontally and restored focus. No live menu actions were executed.
- **Fixture verified** The original Chromium fixture failed on bounds. The final regression passed in Chromium, Firefox, and WebKit. All 30 Chromium media-detail and music tests, TypeScript, targeted ESLint, production build, and staged whitespace checks passed.
- **Height follow-up** At 422×195 with enlarged text, Firefox and WebKit provided only 45 and 35 px of usable menu height for a 112 px item. The label fit horizontally but required scrolling to read in full. At 100% text size the same viewport passed in live Firefox. Investigate the height limit separately.
- **Evidence** Compare `cycle41-movie-menu-320.png` and `cycle41-movie-menu-after-320.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit a52091e4e477e84f613882023572e39816159dd9 on branch codex/reel-agent3-bh-a3-031. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 42 | Live dropdown height at 200% root text size

- **Live verified** At 422 px wide, the 112 px final item exceeded the Firefox and WebKit menu scrollport at every tested height from 195 through 320 px. Firefox exposed 45 to 107 px and WebKit exposed 35 to 97 px. The menu fit horizontally and Escape restored focus in every case. The Firefox check at 100% text passed at 422×195, 568×220, and 640×200. No live menu actions were executed.
- **Evidence** Agent #3 evidence includes `cycle42-movie-menu-firefox-422-320.png` and `cycle42-movie-menu-webkit-422-195.png`.

### BH-A3-032 | Keep detail menu items readable in short viewports

- **Severity** Medium. With 200% root text size at 422 px wide and 195 to 320 px high, the final focused movie action was taller than the Firefox and WebKit menu scrollport. At 422×195 the scrollport showed 45 px in Firefox and 35 px in WebKit against a 112 px row.
- **Fix** When a row cannot fit above or below the More actions trigger and there is enough room beside it, use a side placement with the available vertical space. As the menu resizes, scroll the focused item within the menu to keep it visible. The menu continues to use its original positioning when rows fit.
- **Live verified** At 200% root text size in Firefox and WebKit, the final focused item was visible at all five tested heights from 195 to 320 px at 422 px wide. The 195 px viewport had a 161 px menu scrollport. Escape restored focus without executing a live action. An earlier headless WebKit probe occasionally opened the menu offscreen when pressing Enter on a trigger without first bringing it onscreen. The repeat brought the trigger into view before activating it.
- **Fixture verified** Before the fix, only 41% of the final item was visible in the Firefox case. The opening and resize-while-open regressions passed in Chromium, Firefox, and WebKit. All 27 Chromium media-detail cases, targeted ESLint, TypeScript, production build, and staged whitespace checks passed.
- **Evidence** Compare `cycle42-movie-menu-webkit-422-195.png` with `cycle42-movie-menu-after-webkit-422-195.png`. The topic branch builds on BH-A3-031 for the width fix.
- **Status** Verified and pushed as commit 393ba758e04aa306f1f184a6b40eabfcafaa1163 on branch codex/reel-agent3-bh-a3-032. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 43 | Technical specifications sheet reflow lead

- **Live reproduced** Keyboard opening and Escape restored focus at all four checked sizes with a 200% root font. At 320×568 the settled sheet had 53 px of internal horizontal overflow and 26 of 27 track labels were clipped. Truncation also occurred at 422×195, 568×320, and 720×450. The sheet exterior stayed within the viewport. No account data changed.
- **Evidence** Agent #3 evidence includes `cycle43-technical-sheet-settled-320.png`. Investigate the container grid and track label wrapping.

### BH-A3-033 | Read the full technical specifications at enlarged text sizes

- **Severity** Medium. With a 200% root font at 320×568, the Technical file specifications sheet overflowed horizontally by 53 px and clipped 26 of 27 track labels. The sheet's outer bounds still fit the viewport.
- **Fix** Limit side padding at narrow widths, reserve space for the close button, allow container values and track text to wrap, and let codec and channel details flow onto their own line when needed.
- **Live verified** Chromium showed zero horizontal overflow or clipped track labels at 320×568, 568×320, 422×195, and 720×450. Firefox and WebKit passed the same checks at 320×568 and 422×195. The last track was reachable by scrolling and Escape restored focus to More actions. No account data changed.
- **Fixture verified** The regression originally measured 251 px of horizontal overflow. It now passes in Chromium, Firefox, and WebKit. All 26 Chromium media-detail cases, targeted ESLint, TypeScript, production build, and staged whitespace checks passed.
- **Evidence** Compare `cycle43-technical-sheet-settled-320.png`, `cycle43-technical-sheet-after-320.png`, and `cycle43-technical-sheet-last-320.png` in the Agent #3 evidence directory.
- **Status** Verified and pushed as commit c69cd07a2ffef0f297ab979900817a0909c912d2 on branch codex/reel-agent3-bh-a3-033. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 44 | Empty My List browse actions at enlarged text sizes

- **Live reproduced** On an empty My List, Browse Movies and Browse Series both extended outside the viewport at 200% root text size. At 320×568 their bounds reached 137 px beyond the left edge and 127 px beyond the right edge, respectively. Both also clipped at 568×320. Tab reached Browse Series, but the focused link stayed clipped. Both actions fit at 320×568 with normal text and at 720×450 with enlarged text. No browse action was activated and no list data changed.
- **Evidence** Agent #3 evidence includes `cycle44-mylist-actions-320-200.png` and `cycle44-mylist-actions-568-200.png`.

### BH-A3-034 | Fit empty My List browse links at enlarged text sizes

- **Severity** Medium. With a 200% root font at 320×568 and 568×320, the fixed, non-wrapping Browse Movies and Browse Series row extended outside the viewport. Chromium's fixture showed 52% of Browse Movies at 320×568.
- **Fix** Limit empty-state side padding on narrow screens, allow the two actions to wrap onto separate rows, and constrain each link so its label can wrap within the panel.
- **Live verified** At 320×568, 568×320, and 720×450 with enlarged text, both links and their full labels fit inside the viewport horizontally and keyboard focus reached Browse Series. They also fit at 320×568 with regular text. No browse action was executed and no list data changed.
- **Fixture verified** All three Chromium My List cases passed, including the new regression at two enlarged-text viewport sizes. Focused Firefox and WebKit fixtures passed. WebKit exercised programmatic focus because its Playwright port skips links in its default Tab order. Targeted ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Focus follow-up** At 568×320 with 200% root text, the floating dock still covers the center of the focused Browse Series link. Its full horizontal bounds fit. The same link center is unobscured with 100% and 150% root text, and at 568×360 and 568×400 with 200% root text.
- **Evidence** Compare `cycle44-mylist-actions-320-200.png` and `cycle44-mylist-actions-after-320-200.png`. Dock overlap is visible in `cycle45-mylist-focus-568-320-200.png`.
- **Status** Verified and pushed as commit 16be26302d89bfd75609cf14c74c5d31651257ee on branch codex/reel-agent3-bh-a3-034. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 45 | Mobile dock clearance with enlarged text

- **Live reproduced** At 568×320 with 200% root text, the My List header ended at y=138 and the floating dock began at y=182. The focused Browse Series link spanned y=148–236, with its center hit-testing to the dock.
- **Browser-only prototype** At the same size, a compact dock with 44 px controls and matching document scroll padding moved the dock top to y=250. The focused link fit from y=148–236 and its center was hit-testable. The prototype also kept the target clear at 100% and 150% root text and at 568×360 with 200% root text. The prototype was injected into the test browser.
- **Evidence** Compare `cycle45-mylist-focus-568-320-200.png` and `cycle45-mylist-focus-compact-insets-568-320-200.png`.

### BH-A3-035 | Clear focused content above the mobile dock in short viewports

- **Severity** Medium. At 568×320 with a 200% root font, the empty My List Browse Series link received keyboard focus while the mobile dock covered its center. The Chromium fixture measured 54 px of overlap.
- **Fix** At mobile widths and up to 360 px high, keep the dock compact with 44 px controls, preserve the bottom safe-area allowance, and use matching document scroll padding. Keep the existing layout at taller heights.
- **Live verified** At 568×320 and 200% root text, the dock top moved from y=182 to y=250 and the focused link fit from y=148 through y=236. At 568×320 and 667×360 with enlarged text, the Playback Settings quality control cleared the dock by 13 and 24 px, respectively. All five dock controls were hit-testable. Search opened and Escape returned focus to the launcher. My List also passed at regular text and 150% at 568×320.
- **Fixture verified** My List and Settings passed eight Chromium cases, with the opt-in live write audit skipped. The focused case passed in Firefox and WebKit. WebKit exercised programmatic focus because its Playwright port skips links in its default Tab order. Targeted ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Shorter viewport follow-up** Live Playback Settings at 200% text still had an obscured quality control at 422×195 and 568×240. The same control cleared the dock at 568×280. The fixed header and dock consume much of the available space at the two shorter sizes.
- **Evidence** Compare `cycle45-mylist-focus-568-320-200.png` and `cycle45-mylist-focus-after-568-320-200.png` in the Agent #3 evidence directory. This topic branch builds on BH-A3-034 for My List reflow.
- **Status** Verified and pushed as commit a6db9b2d92362939e01129a6f357ce75b7264d31 on branch codex/reel-agent3-bh-a3-035. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 46 | Fixed header clearance at very short heights

- **Live reproduced** With the compact dock and 200% root text, Tab focused Maximum streaming quality at 422×195 and 568×240. The control overlapped the dock by 21 px and 9 px, respectively, and its center was obscured. At 568×280 the control was clear.
- **Browser-only prototype** Letting the top header scroll with the page through 260 px high made the control hit-testable with at least 18 px of dock clearance at both affected sizes. All five dock controls remained hit-testable. Search opened and Escape returned focus to its launcher. The 568×280 case kept the fixed header. No account data changed.
- **Evidence** Compare `cycle46-settings-dock-422-195.png` and `cycle46-settings-scrolling-header-422-195.png`. The prototype was injected into the test browser.

### BH-A3-036 | Keep content reachable in very short mobile views

- **Severity** Medium. With a 200% root font, the fixed header and compact dock obscured the focused Maximum streaming quality selector at 422×195 and 568×240. The Chromium fixture measured 21 px of dock overlap at 422×195.
- **Fix** At mobile widths and up to 260 px high, keep the header at the top of the document and let it scroll with the page. Remove the fixed header's scroll reservation at those heights. The bottom dock remains available.
- **Live verified** At 422×195 and 568×240, the focused Playback setting was hit-testable and cleared the dock by 18 and 40 px, respectively. All five dock targets remained hit-testable. Header search could receive focus and open, and Escape returned focus. At 568×280 the header remained fixed and the Settings check passed. The first Movies poster was hit-testable at all three landscape sizes. From the Movies header, Tab moved from Reel Home to search. No live settings changed.
- **Fixture verified** My List and Settings passed nine Chromium cases, with the opt-in live write audit skipped. The focused case passed in Firefox and WebKit. Targeted ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Evidence** Compare `cycle46-settings-dock-422-195.png` with `cycle46-settings-after-422-195.png`. The topic branch builds on BH-A3-035 for the compact dock.
- **Status** Verified and pushed as commit 15d0aa96f8470e7f73f3412ce4a9e5b41db33fcf on branch codex/reel-agent3-bh-a3-036. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 47 | Playback quality option clips after keyboard navigation

- **Live reproduced** With a 200% root font, opening Maximum streaming quality and pressing End focused the final option, but the row was clipped at all five tested viewport sizes. At 720×450 the menu fit the viewport, yet two 56 px scroll buttons left 39 px of vertical room for the 88 px option. At 568×320 the option scrollport had just 8 px of height. Escape returned focus at every size and no setting changed.
- **Evidence** Agent #3 evidence includes `cycle47-quality-options-measured-720-450.png` and `cycle47-quality-options-measured-568-320.png`.

### BH-A3-037 | Keep enlarged select options readable under keyboard focus

- **Severity** Medium. In live Playback Settings at 200% root text, End focused the final streaming-quality option while the option was clipped at all five tested viewport sizes. At 568×320 the option scrollport was only 8 px high because the two scroll buttons consumed the popup height.
- **Fix** Give the options a native scrollbar and cap decorative padding as text grows. Center popper-positioned selects with viewport margins at heights up to 360 px so the popup can use space on both sides of the trigger.
- **Live verified** End kept the last option in view in Chromium at 320×568, 422×195, 568×240, 568×320, and 720×450. WebKit kept the first option in view on Home at the same five sizes. Escape returned focus. Chromium touch emulation verified swipe scrolling and outside-tap dismissal at 422×195 and 568×320. No setting changed.
- **Fixture verified** Before the fix Chromium exposed about 7% of the focused last row. The focused case passed Home, End, wheel scroll, and Escape in Chromium, Firefox, and WebKit. The combined Chromium Settings, media detail, and search run passed 41 cases with the opt-in live write audit skipped. The targeted checks were rerun after widening the short-height breakpoint for WebKit. ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Evidence** Compare `cycle47-quality-options-measured-568-320.png` and `cycle47-quality-options-after-568-320.png`. This topic branch builds on BH-A3-036 for the short-height shell layout.
- **Status** Verified and pushed as commit 015040f98eb34c345264beda46706b9b279355a6 on branch codex/reel-agent3-bh-a3-037. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 48 | Mobile Settings category names at enlarged text sizes

- **Live reproduced** At 320×568 with a 200% root font, all five mobile Settings category names exceeded their text columns, including Personalization by 170 px. The summaries also clipped. Four of five category names exceeded the text column at 390×844, while the names fit at 568×320 with enlarged text. At 320×568 with regular text, only two summaries clipped. Tab reached all five category buttons at every size and their centers remained hit-testable. No settings changed.
- **Evidence** Agent #3 evidence includes `cycle48-settings-categories-320-200-2.png` and `cycle48-settings-categories-390-200-2.png`.

### BH-A3-038 | Keep mobile Settings categories readable at enlarged text sizes

- **Severity** Medium. At 320×568 and 200% root text, all five mobile Settings category names exceeded their text columns and their summaries clipped. The Chromium fixture measured up to 409 px of text overflow.
- **Fix** Let category names and summaries wrap, cap decorative spacing, and hide decorative icons and chevrons when the category list is too narrow relative to the font size. Scroll keyboard-focused rows into view and keep the focus outline inside the row.
- **Live verified** All five category names and summaries fit at 200% text at 320×568, 390×844, and 568×320, and at regular text at 320×568. All five focused category centers remained hit-testable. No settings changed.
- **Fixture verified** The focused case passed in Chromium, Firefox, and WebKit. It covers Tab through each category, Enter to open Integrations, and focus restoration via All Settings. The initial text-only patch left a Firefox focus target obscured and covered focus in short landscape on main without the compact dock. The verified branch uses the compact navigation changes through BH-A3-037. All seven Chromium Settings cases passed, with the opt-in live write audit skipped. Targeted ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Evidence** Compare `cycle48-settings-categories-320-200-2.png` with `cycle48-settings-categories-after-320-200-2.png`.
- **Status** Verified and pushed as commit d8bf8cbc5a155478a6abe038ef083755c047abd7 on branch codex/reel-agent3-bh-a3-038. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 49 | Mobile Settings profile card at enlarged text sizes

- **Live reproduced** At 320×568 and 200% root text, the mobile profile card allocated zero width to both the username and server-and-role text. At 390×844 and 568×320 the username fit, but the server and role remained truncated. Keyboard opening and returning from Account restored focus to the card at all four checked size and text combinations. No settings changed.
- **Evidence** Agent #3 evidence includes `cycle49-settings-profile-320-200.png` and `cycle49-settings-profile-390-200.png`.

### BH-A3-039 | Show mobile Settings profile identity at enlarged text sizes

- **Severity** Medium. At 320×568 with a 200% root font, the profile card allocated zero width to both the username and the server-and-role text. At 390×844 and 568×320 the server and role remained truncated.
- **Fix** Give identity text room to wrap, cap decorative spacing, and hide the decorative avatar and chevron when the row is too narrow relative to its font size. Reuse the category keyboard-focus behavior on the profile card.
- **Live verified** Both identity lines rendered without clipping at 320×568, 390×844, and 568×320 with enlarged text and at 320×568 with regular text. The 320×568 enlarged card gave its identity lines 218 px. At every size the profile opened Account and regained focus through All Settings. No settings changed.
- **Fixture verified** The server-and-role element had no visible width before the patch. The focused case and adjacent category regression passed in Chromium, Firefox, and WebKit. All eight Chromium Settings cases passed, with the opt-in live write audit skipped. Targeted ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Evidence** Compare `cycle49-settings-profile-320-200.png` and `cycle49-settings-profile-after-320-200.png`. The branch builds on the category reflow in BH-A3-038.
- **Status** Verified and pushed as commit fb63c30ed712b7ad34adb3309c437aa9bf978359 on branch codex/reel-agent3-bh-a3-039. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 50 | Account detail text and actions at enlarged sizes

- **Live reproduced** The Account connection summary still clipped inside the detail view. At 320×568 and 200% root text it had 20 px of available width. At that size and at 390×844, the focused Switch profile or server button extended to x=479 and was partly outside the viewport. It fit at 568×320 with enlarged text and at 320×568 with regular text. No account actions were activated.
- **Evidence** Agent #3 evidence includes `cycle50-settings-account-320-200.png` and `cycle50-settings-account-390-200.png`.

### BH-A3-040 | Fit Account connection details and actions at enlarged text sizes

- **Severity** Medium. At 320×568 and 200% root text, the connection summary had 20 px of available width and Switch profile or server extended to x=479 beyond the viewport. The Chromium fixture measured 525 px of clipped connection text.
- **Fix** Wrap the connection summary and identity, constrain Account actions to their rows, and give text priority over decorative spacing. Center keyboard-focused Account actions using the shared Settings focus helper so floating navigation does not obscure them.
- **Live verified** The full connection summary fit and keyboard focus reached both actions at 320×568, 390×844, and 568×320 with enlarged text and at 320×568 with regular text. In WebKit, both action centers were hit-testable after centering focused actions. No account actions were activated.
- **Fixture verified** The focused regression passed in Chromium, Firefox, and WebKit. All nine Chromium Settings cases passed, with the opt-in live write audit skipped. Targeted ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Evidence** Compare `cycle50-settings-account-320-200.png` and `cycle50-settings-account-after-320-200.png`. The branch builds on the prior Settings reflow fixes through BH-A3-039.
- **Status** Verified and pushed as commit 21539a006396924429102904034bc77264bee5ad on branch codex/reel-agent3-bh-a3-040. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 51 | Focused Cancel is clipped in the sign-out confirmation

- **Live reproduced** With a 200% root font, opening the Account sign-out confirmation focused Cancel, but it was partially outside the dialog's visible scroll area at 320×568, 390×844, 422×195, and 568×320. At 320×568 the dialog also overflowed horizontally by 48 px. Tab reached the confirmation action and Escape restored focus to the opener at each size. At 320×568 with regular text, both buttons fit. Sign-out was never confirmed.
- **Evidence** Agent #3 evidence includes `cycle51-account-confirmation-320-200.png` and `cycle51-account-confirmation-422-200.png`.

### BH-A3-041 | Keep Account confirmation actions visible at enlarged text sizes

- **Severity** Medium. In the sign-out confirmation at 200% root text, Cancel received initial focus below the visible scroll area. At 320×568 the dialog also overflowed horizontally by 48 px. The Chromium fixture found zero visible area for the focused Cancel button.
- **Fix** Give Account confirmations a fixed action footer and an independently scrollable, keyboard-focusable explanation. Allow dialog text to wrap and fit the actions side by side in short viewports. Cancel retains initial focus.
- **Live verified** Chromium showed both buttons and no horizontal overflow at 320×568, 390×844, 422×195, and 568×320 with enlarged text, and at 320×568 with regular text. Escape restored focus to the opener. The remove-server confirmation passed at 320×568 and 422×195 using a synthetic saved server in the test browser. No sign-out or removal was confirmed.
- **Fixture verified** Chromium, Firefox, and WebKit passed the focus and visibility assertions, including Shift+Tab and Page Down to scroll the explanation at 422×195. Ten Chromium Settings cases passed, with the opt-in live write audit skipped. Targeted ESLint, TypeScript, production build, and the staged whitespace check passed.
- **Evidence** Compare `cycle51-account-confirmation-422-200.png` and `cycle51-account-confirmation-after-422-200.png`. The branch builds on the Account layout changes in BH-A3-040.
- **Status** Verified and pushed as commit 118263b669e936993b08f6a823931d1ca97cb05e on branch codex/reel-agent3-bh-a3-041. GitHub returned the same commit for the branch tip immediately after the push.

### Agent #3 Cycle 52 | Restore preferences confirmation clipping

- **Live reproduced** With a 200% root font, opening the General Settings restore confirmation focused Cancel outside the visible scroll area at 320×568, 390×844, 422×195, and 568×320. After Tab, Restore defaults was also clipped at both portrait sizes. At 320×568 the dialog had 48 px of horizontal overflow and the description exceeded its text width by 112 px. Both actions fit with regular text. Escape restored focus to Reset defaults in every case. No preferences were reset.
- **Evidence** Agent #3 evidence includes `cycle52-restore-confirmation-320-200.png` and `cycle52-restore-confirmation-390-200.png`.

### Agent #2 Cycle 61 — BH-A2-061
- **Severity** Medium. A failed manual catalog scan could change the visible music recommendations while keeping scan metadata from the previous snapshot.
- **Discovered and reproduced** 2026-12-05 13:38 CET. Seed one track in an isolated SQLite database, inject a statement failure on the scan metadata update, then force a refresh with two replacement tracks. The refresh rejected, the recorded count stayed at one, and catalog reads returned the two replacement tracks.
- **Root cause** `packages/obsidian-web/src/orbit/music/sync.ts` published shared track features, the user track list, and scan metadata in separate writes.
- **Fix** `packages/obsidian-web/src/orbit/music/repository.ts` now writes the three parts under a single SQLite transaction. The first publication and subsequent replacements use the same path.
- **Regression and verification** `packages/obsidian-web/src/orbit/tests/obsidian-music.test.ts` injects a temporary SQLite statement failure at the final write and checks that previous titles, track membership, and scan metadata survive, that new features are absent, and that a retry publishes all changes. All 226 unit tests, 18 Chromium music tests, and six focused Firefox and WebKit tests passed. TypeScript, targeted ESLint, and diff checks passed. Browser checks used an isolated Jellyfin fixture.
- **Status** Fix `b0d22b609684a8982dee73f41e1392ed4ff61883` pushed to `origin/main` and verified by fetching the remote branch.

### BH-A3-043 | Keep the Featured Pause button working after pointer focus

- **Severity** Medium. In the integration candidate, clicking Pause on Featured left rotation enabled after the pointer moved away.
- **Reproduction** With two fixture slides, hover a Featured action, move away, wait for the second slide, and click Pause. The button still read Pause and never switched to Resume. The existing browser test failed three times in a focused retry.
- **Root cause** The shared Button focuses itself during pointerdown. The carousel could still see :focus-visible before the browser switched input modality, pause on focus, then reverse that state when the click toggled it.
- **Fix** The carousel ignores focus-driven pausing while pointerdown is being dispatched. Hover pausing, keyboard focus pausing, and the explicit Pause and Resume control each retain their behavior.
- **Verification** All three Featured Chromium regressions passed three times each. TypeScript, targeted ESLint, and diff checks passed.
- **Status** Verified and pushed as commit 41a18bb59b47406e1b43a4702bdb7b86aec7bc94 on branch main. GitHub returned the same commit for the branch tip immediately after the push.

### December 5 branch integration

- Merged every GitHub branch into `main` through an isolated worktree. A fresh fetch confirmed that all 40 other GitHub branch tips were ancestors of the pushed integration.
- The integration suite passed 227 unit tests. TypeScript, targeted ESLint, and production compilation passed. The Chromium suite passed 110 cases, skipped two dedicated live-server opt-ins, and exposed one Featured Pause regression. All three affected Featured cases passed three times after BH-A3-043.
- The local-only legacy `feat/obsidian` branch remains local by request. The shared checkout retained its in-progress edits.

### BH-A3-042 | Keep Restore defaults confirmation actions visible

- **Severity** Medium. At 200% root text size the keyboard focused Cancel was clipped at 320×568, 390×844, 422×195, and 568×320. Restore defaults was clipped in both portrait sizes.
- **Root cause** The confirmation scrolled its description and actions as a single panel. Its long description and button sizing could push the actions beyond the visible area and cause horizontal overflow.
- **Fix** Reused the scrollable details and fixed action area from Account confirmations. General and Account now share the responsive action layout. The General description and error remain in the scrollable details area.
- **Verification** The new browser regression failed before the fix with focused Cancel at 0% visibility. After the fix, all 12 isolated Settings Chromium cases and all 227 unit tests passed. TypeScript, targeted ESLint, and diff checks passed. The fixture checks both actions, keyboard scrolling, and opener focus restoration. The separate read-only probe against live Jellyfin verified both visible actions and zero horizontal overflow at all four enlarged viewports and at the 320×568 default text size. It restored focus on Escape and recorded zero writes.
- **Evidence** Compare `cycle52-restore-confirmation-320-200.png` and `cycle52-restore-confirmation-after-320-200.png`.
- **Status** Verified and pushed as commit 6846bf42b3162ea532f186584414622a536346a5 on branch main. GitHub returned the same commit for the branch tip immediately after the push.

### BH-A3-044 | Return focus to the detail playback action on player exit

- **Severity** Medium. After activating Play or Resume by keyboard and leaving cinema through Back to details, the correct detail page returned with focus on the document body. The next Tab restarted the page tab order.
- **Root cause** The detail playback link lacked a return-focus key, so Reel's navigation runtime had no element to restore when returning to the detail entry.
- **Fix** Give the primary playback link a stable key scoped to the detail page. The existing history logic restores it for keyboard launches while preserving the previous scroll position and pointer behavior.
- **Verification** The fixture regression failed before the change. All 22 navigation and search Chromium cases passed afterward, including direct entry to the player. A live Jellyfin browser probe at 1440×900 and 390×844 verified decoded video, keyboard pause, focus restoration on exit, and subsequent Back to the exact search result. It recorded zero console or page errors and intercepted ten playback progress requests. TypeScript, targeted ESLint, and diff checks passed.
- **Evidence** Compare `live-cycle53-detail-focus-1440.png` and `live-cycle53-after-detail-focus-1440.png`. On the post-fix sample film, the first observed playback after 0.5 seconds of decoded video was reached in 6.49 s on desktop and 5.17 s on mobile-sized Chromium. Both samples used the local development app and live Jellyfin.
- **Status** Verified and pushed as commit a99f305f012154d3d1262b8e8f771646ed0dc450 on branch main. Verified on GitHub main.
- **Synchronization check** After integrating BH-73 from main, all 229 unit tests and 22 Chromium navigation and search cases passed. TypeScript passed. A second live probe again verified both focus returns at desktop and mobile dimensions, with no console or page errors and ten progress requests intercepted.

### GitHub branch cleanup

- **Branch cleanup** GitHub confirmed every one of the 40 topic branches was reachable from main before deleting those branch names. Only main remained on GitHub after cleanup.

### Agent #1 Cycle 34 — BH-73

- **Severity** P2. Reproduced & verified against live Jellyfin server `https://video.maticcm.com` (`2026-12-05 09:18 CET`) and re-verified on combined `origin/main` (`2026-12-05 13:58 CET`).
- **Reproduction** Open a Jellyfin library folder from Home's **"Your Libraries"** row (`/library/[id]`). Before the fix: (1) `app/library/[id]/page.tsx` passed no `includeItemTypes` to `BrowseLibraryView` and fired queries before library metadata loaded, causing `Shows` (`CollectionType: 'tvshows'`) to return 1,254 mixed items (`Series`, `Season`, `Episode`) instead of 16 TV Series and `Movies` (`CollectionType: 'movies'`) to return 163 mixed items (including 24 `Folder` items) instead of 139 Movies; (2) Home's `"Music"` library card (`CollectionType: 'music'`) linked to `/library/<musicId>` instead of `/music`, dumping 206 raw `Audio` files into the video grid; and (3) `prefetch.ts` prefetched `/library/[id]` unfiltered (`itemTypes = []`).
- **Cause and fix** Added `LibraryMeta`, `normalizeCollectionType`, `getLibraryHref`, `resolveLibraryItemTypes`, and `fetchLibraryMeta` in `packages/obsidian-web/src/lib/jellyfin/queries.ts`. Extracted `LibraryPageView` (`packages/obsidian-web/src/components/media/library-page-view.tsx`) so `/library/[id]` resolves metadata (from warm Home cache or `fetchLibraryMeta`) before querying `BrowseLibraryView` with `CollectionType`-scoped `includeItemTypes` (and redirects `'music'` libraries to `/music`). Updated Home library links (`packages/obsidian-web/src/app/page.tsx`) via `getLibraryHref` and updated `packages/obsidian-web/src/lib/navigation/prefetch.ts` to prefetch `/library/[id]` metadata and scoped item kinds (or Music home).
- **Modified files** `packages/obsidian-web/src/lib/jellyfin/queries.ts`, `packages/obsidian-web/src/components/media/library-page-view.tsx`, `packages/obsidian-web/src/app/library/[id]/page.tsx`, `packages/obsidian-web/src/app/page.tsx`, `packages/obsidian-web/src/lib/navigation/prefetch.ts`, and `packages/obsidian-web/src/components/__tests__/browse-library-view.test.tsx` (+2 unit tests).
- **Verification** Integrated checks after rebasing onto combined `origin/main` (`4a25df3`) passed (`tsc --noEmit` 0 errors, `eslint .` 0 errors/warnings, Vitest unit suite **48/48 files, 229/229 tests**, `pnpm run build:worker` 37 JS modules). Standalone live Playwright verification (`live-bh73-cycle34-a1.mjs`, exit 0 against `https://video.maticcm.com` prior to rebase onto Agent #3 UI changes on non-overlapping files) verified Home's Music card linked directly to `/music`, `Shows` showed `"16 titles in your library"` with `0` leaked Season cards, `Movies` showed `"139 titles in your library"`, direct `/library/<musicId>` redirected to `/music`, cold reload of `/library/<showsId>` resolved `16` titles with zero unfiltered recursive `/Items` queries, and `0` console/page/HTTP `>=400` errors occurred.
- **GitHub** Fix commit `d60428029f8dbef85e39e0e958f7db5d0087c6b4` (`d604280`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #3 Cycle 54 | Recovering a title after an interrupted request

- **Probe** Used the live Jellyfin catalog and intercepted only the selected title's detail GET requests in Chromium. Four requests were interrupted across 1440×900 and 390×844, and Retry recovered the title once the interruption was removed. The probe made zero playback progress writes.
- **Open focus lead** Keyboard focus returned to the body when the Retry button was removed. The next Tab entered the recovered main content on both layouts. The test did not cover screen-reader announcements. Compare the detail heading and playback action focus before choosing a change.

### Agent #1 Cycle 35 — BH-74

- **Severity** P1 (Security, cross-user isolation, and cache integrity).
- **Root causes**
  1. `OrbitService.getHomeRecommendations` (`packages/obsidian-web/src/orbit/learning/pipeline.ts`) served stale warm `memoryCache` entries on the SWR fast path even when `user.policyHash` changed (parental rating / blocked tags / enabled folders), stored bare `OrbitHomeResponse` values without binding `policyHash`, omitted `memoryCache` invalidation on `permissionsChanged`, coalesced `foregroundSyncs` without `user.policyHash`, and fell back to stale pre-revocation SQLite snapshots when synchronous catalog sync failed during a policy change (including across `getSimilarRecommendations`, `explainRecommendation`, and `submitFeedback`).
  2. `hasSessionOverride` in `pipeline.ts` ignored `options?.sessionContext?.preferredMediaTypes?.length`, allowing `?type=Movie` / `?type=Series` requests to read or poison the shared `home_default` cache key.
  3. `generateExternalSeerrShelf` (`packages/obsidian-web/src/orbit/seerr/discovery.ts`) cached per-user `likedSeeds` results (carrying user-specific `seedTitle`s from watched/restricted titles) under the server-wide `'discover_pool_v1'` SQLite cache key, leaking one user's watch history and restricted titles into another user's Seerr explanations on the same server.
- **Fix**
  - Added `hasPolicyMismatch` and `CachedHomeMemoryEntry` policy-bound validation in `OrbitService`, bypassed SWR and invalidated per-user caches on `policyHash` mismatch or `permissionsChanged`, keyed `foregroundSyncs` by `${serverKey}::${userId}::${user.policyHash}`, and failed closed when a policy change collides with a degraded Jellyfin sync (empty recommendations with `fallbackReason: 'policy_sync_unavailable'` on Home, HTTP `503` via `OrbitAccessError` on `similar`, `explain`, and `feedback`).
  - Included `preferredMediaTypes?.length` in `hasSessionOverride` so type-boosted requests neither hit nor overwrite `home_default`.
  - Split Seerr's server-shared `'discover_global_v1'` pool from anonymous per-seed `'seed_recs_v1:<mediaType>:<tmdbId>'` caches so `seedTitle` attribution stays strictly scoped to each caller's own accessible `likedSeeds`.
- **Modified files** `packages/obsidian-web/src/orbit/learning/pipeline.ts`, `packages/obsidian-web/src/orbit/seerr/discovery.ts`, `packages/obsidian-web/src/orbit/tests/orbit-storage-security.test.ts` (+1 unit/integration test), `packages/obsidian-web/src/orbit/tests/orbit-seerr.test.ts` (+1 unit/integration test).
- **Verification**
  - *Unit/Integration (mocked Jellyfin/Seerr + temporary SQLite)*: Post-rebase `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), and `pnpm exec vitest run` (**48/48 files, 231/231 tests**) all passed; `pnpm run build:worker` built 37 JS modules before rebase. Note: automated fail-closed outage simulation, policy-revocation SWR bypass, and multi-user Seerr seed isolation used controlled mock `fetch` responses (`test` account on the live server is single-user read-only).
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + fresh SQLite + Playwright)*: Verified `?type=Movie` cold request returned `cacheHit: false` without poisoning subsequent unfiltered `/api/recommendations` (`cacheHit: false`), repeat unfiltered hit `cacheHit: true`, `?type=Series` on warm cache bypassed `home_default` (`cacheHit: false`), live `/api/recommendations/similar/<id>` (16 items) and `/explain/<id>` returned HTTP 200, unknown ID returned HTTP 404, and UI sign-in + Home ORBIT shelf render completed with `0` console, page, or HTTP `>=500` errors.
- **GitHub** Fix commit `32198f2217d9cc70f0891399498796820c09fa10` (`32198f2`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 36 — BH-75

- **Severity** P1 (Credential protection / secret exfiltration prevention).
- **Root causes**
  1. `OrbitSeerrService.testConnection` (`packages/obsidian-web/src/orbit/seerr/service.ts`) decrypted and transmitted the stored encrypted Seerr API key (`cfg.apiKeyEnc`) in `X-Api-Key` even when `override.baseUrl` targeted a different server URL than `cfg.baseUrl`, allowing test requests to send a saved secret to an arbitrary host.
  2. `OrbitSeerrService.updateAdminConfig` retained `current.apiKeyEnc` when changing `baseUrl` without supplying a new `apiKey`, causing subsequent requests to transmit the previous server's secret to the new host (while `SeerrAdminSettings` UI similarly treated the prior server's stored key as valid across URL edits).
  3. `triggerSystemUpdate` (`packages/obsidian-web/src/lib/system/updater.ts`) sent `Authorization: Bearer <REEL_UPDATE_WEBHOOK_TOKEN>` without `redirect: 'error'`, leaving webhook triggers exposed to HTTP 3xx redirects.
- **Fix**
  - Bound stored Seerr API keys strictly to their saved normalized `baseUrl`: `testConnection` rejects cross-URL overrides lacking an explicit `apiKey` (HTTP `400`, zero network calls), and `updateAdminConfig` clears `nextApiKeyEnc` whenever `baseUrl` changes without a new key (rejecting enabled configs with HTTP `400`).
  - Updated `SeerrAdminSettings` (`packages/obsidian-web/src/components/orbit/seerr-admin-settings.tsx`) to require entering a new API key before testing or saving after editing `baseUrl` away from the saved URL.
  - Added `redirect: 'error'` to webhook `fetchFn` calls in `triggerSystemUpdate`.
- **Modified files** `packages/obsidian-web/src/orbit/seerr/service.ts`, `packages/obsidian-web/src/components/orbit/seerr-admin-settings.tsx`, `packages/obsidian-web/src/lib/system/updater.ts`, `packages/obsidian-web/src/orbit/tests/orbit-seerr.test.ts` (+1 unit/integration test), `packages/obsidian-web/src/lib/system/__tests__/updater.test.ts`.
- **Verification**
  - *Unit/Integration (mocked Seerr/webhook `fetch` + temporary SQLite)*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**48/48 files, 232/232 tests**), and `pnpm run build:worker` (37 JS modules) all passed. Note: admin Seerr credential flows and webhook redirect rejection were verified in Vitest because the live `test` Jellyfin account is non-admin.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Playwright)*: Verified non-admin live token receives HTTP `403` on `GET`/`POST /api/orbit/seerr/config`, `POST /api/orbit/seerr/test`, and `POST /api/system/update`, `GET /api/orbit/seerr/status` returns HTTP `200` (`enabled: false`), `/settings` hides `Administration` and renders `Integrations` cleanly with `0` console, page, or HTTP `>=500` errors.
- **GitHub** Fix commit `8ff74d31d0c44e444978025de85cd97b06445013` (`8ff74d3`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 37 — BH-76

- **Severity** P1 (Playback resilience, progress completion integrity, and unified expired-session handling).
- **Root causes**
  1. Only Axios requests in `packages/obsidian-web/src/lib/jellyfin/client.ts` triggered `useAuthStore` session revocation on HTTP `401`. Server-revoked Jellyfin sessions encountered in `orbitFetch` (`/api/recommendations*`) or `hls.js` streams left users stuck on broken views instead of returning to sign-in, while ORBIT error responses did not distinguish Jellyfin auth `401` (`OrbitAuthError`) from upstream Seerr API key `401` (`OrbitSeerrError`).
  2. `VideoPlayer` (`packages/obsidian-web/src/components/player/video-player.tsx`) terminated HLS playback immediately on any fatal `NETWORK_ERROR` without retrying `hls.startLoad()`, omitted `startPosition` in `Hls` config (causing redundant seeks on `loadedmetadata` during resumed/quality-switched HLS playback), only offered `"Switch to compatibility mode"` on the error overlay (even when `forceTranscode` was already enabled), and omitted final duration/completion reporting inside `onEnded` when not auto-advancing.
- **Fix**
  - Exported `reportUnauthorizedSession` from `client.ts`, tagged `OrbitAuthError` `401` responses in `packages/obsidian-web/src/app/api/recommendations/_utils.ts` with `X-Obsidian-Auth-Expired: 1` (leaving `OrbitSeerrError` untagged), and invoked `reportUnauthorizedSession` in `orbitFetch` (`orbit-client.ts`) and HLS fatal HTTP `401` handlers (`video-player.tsx`).
  - Added up to 2 `hls.startLoad()` retries on fatal `NETWORK_ERROR` (reset on `FRAG_LOADED`), passed `startPosition` on resumed HLS startup with double-seek guard in `onLoadedMetadata`, added `"Retry playback"` to the error overlay (hiding duplicate `"Switch to compatibility mode"` when `forceTranscode` is active), and committed final duration + `reportPlaybackProgress(true)` in `onEnded`.
- **Modified files** `packages/obsidian-web/src/lib/jellyfin/client.ts`, `packages/obsidian-web/src/app/api/recommendations/_utils.ts`, `packages/obsidian-web/src/orbit/client/orbit-client.ts`, `packages/obsidian-web/src/components/player/video-player.tsx`, `packages/obsidian-web/src/orbit/tests/orbit-client.test.ts` (+1 unit test), `packages/obsidian-web/src/components/__tests__/video-player.test.tsx` (+1 unit test).
- **Verification**
  - *Unit/Integration (mocked `hls.js`, `fetch`, and `auth-store`)*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**48/48 files, 234/234 tests**), and `pnpm run build:worker` (37 JS modules) all passed. Note: transient HLS `NETWORK_ERROR` `startLoad()` retries and `onEnded` completion reporting were verified via mocked `hls.js`/jsdom media events.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Playwright)*: Verified invalid Bearer token on `GET /api/recommendations` returns HTTP `401` with `X-Obsidian-Auth-Expired: 1`, 1920p direct playback at `t=120s` and live compatibility transcode switch to HLS (`master.m3u8`) resumed cleanly at `120s` (`1920px`), and an injected ORBIT `401` + `X-Obsidian-Auth-Expired: 1` response cleanly revoked the session and redirected to `/login` with the expired-session prompt (`0` console, page, or HTTP `>=500` errors; item `UserData` restored in `finally`).
- **GitHub** Fix commit `c1ed0d37b764ea9a99c6219caedea3ee2bc6a4dd` (`c1ed0d3`) pushed to `origin/main` and verified by fetching `origin/main`.

### Agent #1 Cycle 38 — BH-77

- **Severity** P1 (Deployment server-selection enforcement, SSRF defense-in-depth, and admin session-expiry UX).
- **Root causes**
  1. `useAuthStore` (`packages/obsidian-web/src/store/auth-store.ts`) only defaulted `activeServerUrl` on clean boots and hid the login server switcher in UI when `allowServerSelection === false`. Previously persisted `servers`, `sessions`, and `activeServerUrl` pointing to a disallowed Jellyfin host stayed active across fast-boot and cold-boot, and programmatic `connectServer()` calls were never checked against `runtimeConfig.defaultServerUrls`.
  2. `normalizeServerUrl` (`packages/obsidian-web/src/orbit/core/utilities.ts`) relied on narrow regex literals (`host === '0.0.0.0'` and unexpanded `::ffff:...`) to block metadata/unspecified targets, letting Node `URL`-canonicalized hex IPv6-mapped (`[::ffff:0:0]`, `[::ffff:a9fe:a9fe]`), SIIT (`[::ffff:0:a9fe:a9fe]`), IPv4-compatible (`[::169.254.169.254]`), NAT64 (`[64:ff9b::169.254.169.254]`, `[64:ff9b:1::169.254.169.254]`), IPv6 zone-ID, and `0.0.0.0/8` (`0.1.2.3`) addresses bypass validation while keeping homelab IPs untouched.
  3. `fetchSystemUpdateStatus` and `triggerSystemUpdateRequest` (`packages/obsidian-web/src/lib/system/update-client.ts`) did not invoke `reportUnauthorizedSession` on HTTP `401` responses carrying `X-Obsidian-Auth-Expired: 1`.
- **Fix**
  - Added `canonicalizeServerUrl`, `filterPersistedByRuntimeConfig`, and `enforceServerSelectionPolicy` in `useAuthStore` so returning clients (fast-boot and cold-boot) scrub disallowed servers/sessions from memory and `localStorage`, disconnect stale sockets/API caches when `activeServerUrl` changes, fall back to `defaultServerUrls[0]`, and block disallowed `connectServer` attempts before probing.
  - Replaced regex host checks in `normalizeServerUrl` with structured IPv4 octet (`0.0.0.0/8`, `169.254.0.0/16`, `100.100.100.200`) and full IPv6 hextet parsing (`::`, `fe80::/10`, `fd00:ec2::254`, IPv6 zone IDs, and embedded-IPv4 inspection across `::ffff:0:0/96`, SIIT `::ffff:0:0:0/96`, `::/96` excluding `::1`, `64:ff9b::/96`, and `64:ff9b:1::/48`) while preserving loopback `[::1]`, RFC1918/CGNAT, ULA `[fd12:3456:789a::1]`, and mapped LAN hosts.
  - Wired `notifyIfAuthExpired` in `update-client.ts` to call `reportUnauthorizedSession` only when `/api/system/update` returns HTTP `401` with `X-Obsidian-Auth-Expired: 1`.
- **Modified files** `packages/obsidian-web/src/store/auth-store.ts`, `packages/obsidian-web/src/orbit/core/utilities.ts`, `packages/obsidian-web/src/lib/system/update-client.ts`, `packages/obsidian-web/src/store/__tests__/auth-verification.test.ts` (+1 unit test), `packages/obsidian-web/src/orbit/tests/orbit-storage-security.test.ts` (+1 unit test), `packages/obsidian-web/src/components/__tests__/system-update-section.test.tsx` (+1 unit test).
- **Verification**
  - *Unit/Integration (mocked Jellyfin probe/fetch)*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**48/48 files, 237/237 tests**), and `pnpm run build:worker` (37 JS modules) all passed. Note: admin updater `401` callback verification used mocked `fetch` (`test` account on the live server is non-admin).
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` with `REEL_ALLOW_SERVER_SELECTION=false` + fresh SQLite + Playwright)*: Verified `/api/runtime-config` lock flag, HTTP `401` server-header rejection across 4 IPv6/NAT64/`0.0.0.0/8` SSRF payloads, HTTP `401` + `X-Obsidian-Auth-Expired: 1` on `/api/system/update` with invalid token, automatic scrubbing of seeded disallowed persisted server/session into `/login` with no `"Servers"` button, live `test` sign-in to `/` with 5 ORBIT shelves, and clean warm fast-boot reload (`0` console, page, or HTTP `>=500` errors).
- **GitHub** Fix commit `88f93cc0bbdcba46c5f95fa279711d5c3bc642d6` (`88f93cc`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.

### Agent #1 Cycle 39 — BH-78

- **Severity** P1 (Jellyfin active audio session lifecycle telemetry, repeat-one scrobble reset, and MediaSession hardware/lock-screen privacy cleanup).
- **Root causes**
  1. `ObsidianAudioEngine` (`packages/obsidian-web/src/components/music/audio-engine.tsx`) reported `reportPlaybackStart` on track start, but never called `reportPlaybackStopped` when switching tracks, completing a track (`onEnded`), losing/revoking the session, unloading the page (`pagehide`), or unmounting on `clearQueue()` / logout — leaving phantom playing audio sessions open in Jellyfin and omitting completion telemetry. It also did not emit `IsPaused: true`/`false` progress updates immediately upon pause/resume transitions or re-arm `startedTrackIdRef` for `repeatMode: 'one'` replays.
  2. The `navigator.mediaSession` effect skipped cleanup when `currentTrack` became `null` or when `ObsidianAudioEngine` unmounted, leaving stale track title/artwork metadata, `playbackState`, and bound action handlers active in the browser/OS lock-screen media controls after clearing the queue or logging out.
- **Fix**
  - Captured active Jellyfin session context in `activeSessionRef` so `reportAudioStopped` reliably reports `reportPlaybackStopped` (or `navigator.sendBeacon` on `pagehide`) on track switch, `onEnded` completion (with full track duration), auth revocation, queue clear, and component unmount — even if `useAuthStore` already cleared sessions.
  - Emitted immediate `IsPaused: true` / `IsPaused: false` `reportPlaybackProgress` events on pause/resume transitions and reset `startedTrackIdRef` inside `reportAudioStopped` so `repeatMode: 'one'` replays report fresh start/stop lifecycles.
  - Added `clearMediaSession()` to reset `navigator.mediaSession.metadata = null`, `playbackState = 'none'`, position state, and all 8 action handlers to `null` whenever `currentTrack` is cleared or `ObsidianAudioEngine` unmounts.
- **Modified files** `packages/obsidian-web/src/components/music/audio-engine.tsx`, `packages/obsidian-web/src/components/__tests__/audio-engine.test.tsx` (+2 unit tests).
- **Verification**
  - *Unit/Integration (mocked `@jellyfin/sdk` session API & `MediaSession`)*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**48/48 files, 239/239 tests**), and `pnpm run build:worker` (37 JS modules) all passed.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Playwright)*: Verified `/music` and `/music/playlists` catalog rendering with `0` console, page, or `>=500` errors. Note: probing 30 live Jellyfin Audio items on `https://video.maticcm.com` returned `playable: 0` (server lacks backing audio files on disk, returning HTTP `404` on `/stream?Static=true` and `500` on `/stream.mp3`), so Playwright fulfilled ONLY `/Audio/*/universal` with a 4-second silent WAV buffer while letting real Chromium `<audio>`, store state, `MediaSession`, and live Jellyfin session calls execute end-to-end: verified live `POST /Sessions/Playing` (`204`), pause `POST /Sessions/Playing/Progress` (`IsPaused: true`, `204`), Clear Queue unmount `POST /Sessions/Playing/Stopped` (`204`), and `navigator.mediaSession.metadata === null` (`playbackState: 'none'`) with `0` console, page, or HTTP `>=500` errors.
- **GitHub** Fix commit `2bde59c307b7ae94a74e99ec65714962e3f7b12f` (`2bde59c`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.

### Agent #1 Cycle 40 — BH-79

- **Severity** P1 (Seerr duplicate request prevention, stale availability cleanup, and API input validation).
- **Root causes**
  1. `OrbitSeerrService.requestTitle` and `search` (`packages/obsidian-web/src/orbit/seerr/service.ts`) checked `tmdbId` before fetching Seerr's detail payload, but skipped checking Seerr's resolved `tvdbId` against the user's accessible Jellyfin TVDB index (`index.byTvdbSeries`), allowing duplicate Seerr requests for series matched in Jellyfin by TVDB ID only.
  2. `OrbitSeerrService.syncUserRequests` retained stale `jellyfinItemId` and `'available'` status after access revocation or deletion in Jellyfin (`hasSyncedCatalog` without `jfId`), and never populated `downloadProgress` from active `downloadStatus` items.
  3. `/api/orbit/seerr/title/[mediaType]/[tmdbId]` accepted `Number.parseInt` strings with trailing characters (e.g., `550abc`), and `/api/orbit/seerr/request` accepted non-integer `tmdbId` floats (`550.5`) via `Math.round`, non-array `seasons` (silently ignoring `"all"`), and out-of-range/fractional season numbers.
- **Fix**
  - Checked `mediaInfo?.tvdbId` in `search` and `detail.externalIds?.tvdbId ?? detail.mediaInfo?.tvdbId` via `resolveJellyfinIdForExternal` in `requestTitle` (returning HTTP `409` `alreadyAvailable` when matched).
  - Updated `syncUserRequests` to clear stale `jellyfinItemId` and downgrade `'available'` records to `'approved'` when the user's synced catalog no longer contains the title, and computed `downloadProgress` using `extractDownloadProgress`.
  - Tightened `/^\d{1,12}$/` safe-integer checks on `title/[mediaType]/[tmdbId]` and `request` `tmdbId`, and validated `seasons` as unique safe integers (`1..1000`).
- **Modified files** `packages/obsidian-web/src/orbit/seerr/service.ts`, `packages/obsidian-web/src/app/api/orbit/seerr/title/[mediaType]/[tmdbId]/route.ts`, `packages/obsidian-web/src/app/api/orbit/seerr/request/route.ts`, `packages/obsidian-web/src/orbit/tests/orbit-seerr.test.ts` (+1 unit/integration test).
- **Verification**
  - *Unit/Integration (mocked Seerr/Jellyfin `fetch` + temporary SQLite)*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**48/48 files, 240/240 tests**), and `pnpm run build:worker` (37 JS modules) all passed. Note: TVDB duplicate request blocking and `syncUserRequests` Seerr progress sync used controlled mock `fetch` responses because Seerr is disabled on the live instance.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Playwright)*: Verified `GET /api/orbit/seerr/title/movie/{550abc,0,12.3}` returned HTTP `400`, authenticated `POST /api/orbit/seerr/request` with live token returned HTTP `400` across 4 malformed `tmdbId`/`seasons` payloads and HTTP `403` for a valid disabled/non-admin request, and `/discover/movie/550` + `/discover/movie/550abc` rendered clean disabled/invalid states with `0` console, page, or HTTP `>=500` errors.
- **GitHub** Fix commit `1b4d9b8727033f6f1e0dd07e2a5e8506f87dc924` (`1b4d9b8`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.

### Agent #1 Cycle 41 — BH-80

- **Severity** P2 (UI mutation data consistency, cross-user state isolation, and React Query `AbortError` / `401` propagation).
- **Root causes**
  1. On `/` (`packages/obsidian-web/src/app/page.tsx`), both the ORBIT onboarding banner `Skip` action (`updateOrbitPreferences({ onboardingSkipped: true })`) and `ExternalMediaCard`'s `onDismiss` (`submitOrbitFeedback(..., 'not_interested')`) dismissed UI state optimistically with `.then(...)` and no `.catch()`, triggering unhandled promise rejections without rollback or error notifications if the server failed (and `onDismiss` offered no Undo). Additionally, `dismissedIds`, `feedbackOverrides`, `onboardingOpen`, and `onboardingBannerDismissed` lived directly on `HomePage` without keying by `server.url::user.Id`, persisting across in-place account switches.
  2. `fetchHomeShelves`, `fetchHomeFallbackShelves`, and `fetchMyListCollections` (`packages/obsidian-web/src/lib/jellyfin/queries.ts`) swallowed `AbortError` and partial `401 Unauthorized` `Promise.allSettled` rejections (and replaced total `fetchHomeShelves` failures with `new Error('Unable to reach your Jellyfin library.')`, stripping Axios `response.status` so `createObsidianQueryClient`'s retry guard could not suppress retries on `401`/`403`/`404`).
- **Fix**
  - Extracted `HomeContent` keyed by `${server.url}::${session.user.Id}` inside `HomePage` so all Home ORBIT UI state resets automatically across account/server transitions, and added `handleSkipOnboardingBanner` and shared `dismissWithUndo` helpers with `loading` state, server-error rollback, toast notifications, and `Undo` (`'clear'`) support.
  - Added `throwIfAbortedOrUnauthorized` in `queries.ts` across `fetchHomeShelves`, `fetchHomeFallbackShelves`, and `fetchMyListCollections` (including `getSimilarItems`), and preserved original `AxiosError`/error instances when all Home shelf queries fail.
- **Modified files** `packages/obsidian-web/src/app/page.tsx`, `packages/obsidian-web/src/lib/jellyfin/queries.ts`, `packages/obsidian-web/src/components/__tests__/home-reliability.test.tsx` (new, 2 tests).
- **Verification**
  - *Unit/Integration ([home-reliability.test.tsx](file:///C:/Users/Matic/AppData/Local/Temp/reel-agent1-wt/packages/obsidian-web/src/components/__tests__/home-reliability.test.tsx))*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**49/49 files, 242/242 tests**), and `pnpm run build:worker` (37 JS modules) all passed.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Playwright)*: Signed in with live credentials and verified `/` and `/my-list` navigation completed with `0` console, page, or HTTP `>=500` errors (the live `test` account already has Jellyfin watch history, so `onboardingRecommended` is `false`; `Skip` rollback and external-card dismiss rollback/`Undo` were exercised in Vitest).
- **GitHub** Fix commit `2a68af3c2b420bad695e21386d0a21a88e3469ea` (`2a68af3`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.


### Agent #1 Cycle 42 — BH-81

- **Severity** P1 (Fullscreen dropped on playback transition, missing end-credits auto-play countdown, and orphaned Jellyfin playback sessions / LiveStreams).
- **Root causes**
  1. `WatchPage` (`packages/obsidian-web/src/app/watch/[id]/page.tsx`) rendered `<VideoPlayer>` directly inside the `[id]` page segment. Advancing to the next episode (`router.replace('/watch/<next>?t=0')`) unmounted `<VideoPlayer>` (`document.fullscreenElement`) and immediately forced the browser to exit fullscreen. Additionally, `!streamUrl` cleared `<video src>` during episode transitions, and newly attached streams did not explicitly call `video.play()`.
  2. `VideoPlayer` (`packages/obsidian-web/src/components/player/video-player.tsx`) only showed an un-timed `Up next` card in the last 25s (only for episodes >45s, ignoring Jellyfin `Outro` MediaSegments and end-credits chapters) and waited until the browser's final `ended` event before calling `playNextInQueue()`, never advancing before end credits finished. It also rendered duplicate `"Skip credits"` + `"Up next"` cards on `Outro` segments and sought past `EndTicks` instead of advancing cleanly when `introSkipMode === 'auto'`.
  3. `usePlaybackStore` (`packages/obsidian-web/src/store/playback-store.ts`) read auth state from `useAuthStore` AFTER logout/user-switch had cleared the session, failing `reportPlaybackStopped` / `closeLiveStream`; leaked active `LiveStreamId`s across audio-track/compatibility/remux re-negotiations; left stale `item`/`streamUrl` after failed cross-item startup; left `lastOrbitProgressKey` populated after stop; and left `navigator.mediaSession.playbackState` active on stop without guarding `MediaMetadata`.
- **Fix**
  - Created persistent [layout.tsx](file:///C:/Users/Matic/AppData/Local/Temp/reel-agent1-wt/packages/obsidian-web/src/app/watch/layout.tsx) hosting `VideoPlayer` across `[id]` transitions (simplifying `[id]/page.tsx`) so `[data-slot="obsidian-player-root"]` remains `document.fullscreenElement` seamlessly, plus auto-resume playback on reused `<video>` attachments without tearing down `src` during queue transitions.
  - Added [up-next-logic.ts](file:///C:/Users/Matic/AppData/Local/Temp/reel-agent1-wt/packages/obsidian-web/src/components/player/up-next-logic.ts) (`resolveEndCreditsWindow`) prioritizing end-of-episode `Outro` MediaSegments (skipping mid-credits `Outro`s followed by >15s post-credits scenes), end-credits chapters, and 30s/15s duration fallbacks; wired a 10-second pausable Up Next countdown (`Watch credits` dismissal, `Play now` immediate advance, duplicate `"Skip credits"` suppression, `introSkipMode === 'auto'` support, and `{ markCurrentComplete: true }` 100% completion reporting) in `video-player.tsx` and updated copy in `playback-section.tsx`.
  - Hardened `playback-store.ts` with `stopPlayback(flushBeacon, { markComplete })`, captured `activePlaybackAuth` for authenticated stop + `closeLiveStream` across logout/switch without cross-user `useWatchlistStore` contamination, superseded/remux/aborted live-stream cleanup, stale cross-item reset on startup failure, `lastOrbitProgressKey` reset on stop, and `navigator.mediaSession.playbackState` transitions.
- **Modified files** `packages/obsidian-web/src/app/watch/layout.tsx`, `packages/obsidian-web/src/app/watch/[id]/page.tsx`, `packages/obsidian-web/src/components/player/up-next-logic.ts`, `packages/obsidian-web/src/components/player/video-player.tsx`, `packages/obsidian-web/src/components/settings/playback-section.tsx`, `packages/obsidian-web/src/store/playback-store.ts`, `packages/obsidian-web/src/components/__tests__/video-player.test.tsx` (+2 regression tests), `packages/obsidian-web/src/store/__tests__/playback-lifecycle.test.ts` (+3 regression tests).
- **Verification**
  - *Unit/Integration*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**49/49 files, 247/247 tests**), and `pnpm run build:worker` (37 JS modules) all passed.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Chromium Playwright)*: Signed in with live credentials, played Episode 1 of a live multi-episode series, entered browser fullscreen via `"Enter fullscreen"`, seeked into the closing 18s credits window, verified `"Up next · Playing in ...s"` counted down and auto-advanced to Episode 2 (`titleText: "Episode 2"`, `ep2Duration: 3118.357s`, playing at `0.04s`) BEFORE Episode 1 finished with `document.fullscreenElement` remaining the exact same DOM node (`exitCount: 0`), verified natural `ended` event on Episode 2 kept fullscreen intact (`exitCount: 0`), and confirmed `0` console, page, or HTTP `>=500` errors (live `UserData` restored afterward). Note: probing another live HEVC episode pair saw server-side HTTP `500` from Jellyfin on `main/-1.mp4` (`TranscodeReasons=VideoCodecNotSupported`) while still preserving fullscreen on the client transition.
- **GitHub** Fix commit `2db38e8d9708ad0dd0b99e14fb9c76b99d6e07dd` (`2db38e8`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.


### Agent #1 Cycle 43 — BH-82

- **Severity** P2 (Cross-user caption cache hygiene & `401` expiry, worker Seerr `dbPathHint` key decryption & per-user sync fault isolation, and WebSocket listener resilience).
- **Root causes**
  1. `ReelCaptionStage` (`packages/obsidian-web/src/components/player/reel-caption-stage.tsx`) keyed its in-memory `parsedCueCache` with raw credential-bearing URLs (`${codec}:${url}`, storing `?api_key=<token>` in keys), `Providers` (`packages/obsidian-web/src/components/providers.tsx`) never called `clearReelCaptionCache()` on logout/account switches, and HTTP `401` subtitle fetches threw without invoking `reportUnauthorizedSession`.
  2. `runOrbitWorkerPass` (`packages/obsidian-web/src/orbit/workers/scheduler.ts`) instantiated `new OrbitSeerrService(repo)` without forwarding `dbPathHint` (causing `.orbit-secret.key` lookup to miss custom DB directories unless inherited globally from `ORBIT_DB_PATH`), `cli.ts` omitted `dbPathHint`, and `OrbitSeerrService.syncAllActiveSeerrRequests` (`packages/obsidian-web/src/orbit/seerr/service.ts`) aborted remaining users/servers upon the first per-user failure.
  3. `ObsidianJellyfinSocket.openSocket` (`packages/obsidian-web/src/lib/jellyfin/socket.ts`) wrapped both JSON parsing and subscriber notification inside a single `try/catch`, letting one throwing listener prevent downstream subscribers from receiving events and masking subscriber errors as malformed frames.
- **Fix**
  - Extracted [caption-cache.ts](file:///C:/Users/Matic/AppData/Local/Temp/reel-agent1-wt/packages/obsidian-web/src/lib/subtitles/caption-cache.ts) (`buildCaptionCacheKey` stripping credential query params `api_key`, `ApiKey`, `token`, `X-Emby-Token`, bounded LRU read/write, and `clearReelCaptionCache`), wired `reportUnauthorizedSession` on subtitle HTTP `401` in `reel-caption-stage.tsx`, and cleared caption cache inside `Providers` session transitions (`providers.tsx`).
  - Forwarded `options?.dbPathHint` / `options?.fetchImpl` from `scheduler.ts` (`runOrbitWorkerPass`) and `dbPath` from `cli.ts`, and isolated per-user `syncUserRequests` errors inside `syncAllActiveSeerrRequests` (`seerr/service.ts`).
  - Separated JSON parsing from per-subscriber `try/catch` iteration over `Array.from(this.listeners)` in `ObsidianJellyfinSocket` (`socket.ts`).
- **Modified files** `packages/obsidian-web/src/lib/subtitles/caption-cache.ts` (new), `packages/obsidian-web/src/components/player/reel-caption-stage.tsx`, `packages/obsidian-web/src/components/providers.tsx`, `packages/obsidian-web/src/orbit/seerr/service.ts`, `packages/obsidian-web/src/orbit/workers/scheduler.ts`, `packages/obsidian-web/src/orbit/workers/cli.ts`, `packages/obsidian-web/src/lib/jellyfin/socket.ts`, `packages/obsidian-web/src/components/__tests__/reel-caption-stage.test.tsx` (+1 regression test), `packages/obsidian-web/src/orbit/tests/orbit-seerr.test.ts` (+1 regression test), `packages/obsidian-web/src/lib/jellyfin/__tests__/socket.test.ts` (+1 regression test).
- **Verification**
  - *Unit/Integration*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**49/49 files, 250/250 tests**), and `pnpm run build:worker` (37 JS modules) all passed.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Chromium Playwright)*: Verified live sign-in to `/`, Jellyfin WebSocket `SessionsStart` frame delivery, H.264 video playback (`Episode 1`) + navigation to `/settings` -> `Account` -> `Sign out` -> `/login` with `0` console, page, or HTTP `>=500` errors (live `UserData` restored afterward).
- **GitHub** Fix commit `108abeb769545646a372dd4f6c27b22be9fe5c45` (`108abeb`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.


### Agent #1 Cycle 44 — BH-83

- **Severity** P2 (Axios `401` token attribution across header/query variants, initial-load preference save-queue rollback race, and cross-account admin diagnostics state isolation).
- **Root causes**
  1. `getSharedAxios` (`packages/obsidian-web/src/lib/jellyfin/client.ts`) only read plain-object `Authorization` / `authorization` headers on HTTP `401`, missing `AxiosHeaders`, `X-Emby-Authorization`, `X-Emby-Token`, and `api_key` / `ApiKey` query parameters (`url`/`params`). Passing `failedToken = undefined` caused stale `401` responses from previous sessions to revoke newly logged-in sessions on the same server.
  2. `usePreferencesStore.updatePreferences` (`packages/obsidian-web/src/store/preferences-store.ts`) captured `previousLoadedFromServer` once before awaiting `saveQueue` and awaited the shared mutable `saveQueue` variable. When initial `loadPreferences()` finished while a queued edit was pending, a subsequent server failure treated persistence as unsupported (`local_only`) instead of rolling back to `lastSavedPrefs`.
  3. `AdministrationSection` (`packages/obsidian-web/src/components/settings/administration-section.tsx`) kept `baselines`, `evalRunAt`, `diagError`, `rebuildingCache`, and `evaluating` unscoped and unchecked in async handlers, allowing in-flight `fetchOrbitStatus(true)` / `fetchOrbitHome({ refresh: true })` responses or errors to apply after account/server changes or unmount.
- **Fix**
  - Added `readHeaderCaseInsensitive` and `extractUnauthorizedToken` in `client.ts` to extract `Authorization`/`X-Emby-Authorization` (`Token`/`Bearer`), `X-Emby-Token`, and `api_key`/`ApiKey` query params cleanly.
  - Updated `updatePreferences` in `preferences-store.ts` to check `previousLoadedFromServer || get().loadedFromServer` in its failure path and await the captured `queued` promise reference.
  - Scoped `AdministrationSection` diagnostics/loading state by `${serverUrl}::${userId}` (`activeScope`) with `mountedRef`/`scopeRef`/`actionSeqRef` guards before committing async results, errors, or toasts.
- **Modified files** `packages/obsidian-web/src/lib/jellyfin/client.ts`, `packages/obsidian-web/src/store/preferences-store.ts`, `packages/obsidian-web/src/components/settings/administration-section.tsx`, `packages/obsidian-web/src/lib/jellyfin/__tests__/client.test.ts` (+1 regression test), `packages/obsidian-web/src/store/__tests__/preferences-store.test.ts` (+1 regression test), `packages/obsidian-web/src/components/__tests__/settings-page.test.tsx` (+1 regression test).
- **Verification**
  - *Unit/Integration*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**49/49 files, 253/253 tests**), and `pnpm run build:worker` (37 JS modules) all passed.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Chromium Playwright)*: Signed in with live credentials, toggled `Auto-play next episode` on `/settings` -> `Playback`, verified persistence across full `page.reload()`, and restored the original preference cleanly with `0` console, page, or HTTP `>=500` errors.
- **GitHub** Fix commit `fd24e32e9d77c14f3d5859027870b55b174c803c` (`fd24e32`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.


### Agent #1 Cycle 45 — BH-84

- **Severity** P2 (Updater recovery polling cancellation & session isolation + ORBIT preferences API validation).
- **Root causes**
  1. `startServerRecoveryPolling` (`packages/obsidian-web/src/lib/system/update-client.ts`) created un-tracked `window.setTimeout(poll, 2_000)` retries and used standalone `AbortSignal.timeout(3_000)` rather than an abortable controller; calling the returned cleanup function mid-flight neither aborted the active `fetch` nor guarded post-`await` callbacks (`onRecovered`, `onTimeout`, retry timer creation).
  2. `SystemUpdateSection` (`packages/obsidian-web/src/components/settings/system-update-section.tsx`) stored `activeJob`, `actionError`, `recoveryAttempt`, `confirmOpen`, `checkingForce`, and `triggering` globally without scoping by `${server?.url}::${session?.user.Id}`, allowing in-flight force checks, update triggers, errors, or confirmation dialogs to bleed across account/server transitions or unmount.
  3. `/api/recommendations/preferences` (`packages/obsidian-web/src/app/api/recommendations/preferences/route.ts`) accepted JSON arrays on `POST` (`typeof [] === 'object'`) and treated any unknown `?mode=` value (such as typos) on `DELETE` as `'history'`, silently wiping ORBIT interaction history instead of returning HTTP `400`.
- **Fix**
  - Updated `startServerRecoveryPolling` in `update-client.ts` to manage an `AbortController`, store all retry timer IDs, and short-circuit on `cancelled` before invoking callbacks or rescheduling.
  - Scoped `SystemUpdateSection` local job, error, recovery, confirmation, and pending action state by `${server?.url}::${session?.user.Id}` with `mountedRef`/`scopeRef`/`actionSeqRef` guards before committing results or toasts.
  - Added `Array.isArray(body)` rejection (`400`) on `POST` and strict `'history' | 'profile'` `?mode=` validation (`400`) on `DELETE` in `api/recommendations/preferences/route.ts`.
- **Modified files** `packages/obsidian-web/src/lib/system/update-client.ts`, `packages/obsidian-web/src/components/settings/system-update-section.tsx`, `packages/obsidian-web/src/app/api/recommendations/preferences/route.ts`, `packages/obsidian-web/src/components/__tests__/system-update-section.test.tsx` (+1 regression test), `packages/obsidian-web/src/orbit/tests/orbit-settings-api.test.ts` (+1 regression test).
- **Verification**
  - *Unit/Integration*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**49/49 files, 255/255 tests**), and `pnpm run build:worker` (37 JS modules) all passed.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` + Playwright)*: Signed in with live credentials, rendered `/settings` with `0` console, page, or `>=500` errors, and verified live `POST /api/recommendations/preferences` with `[]` (`400`) and `DELETE /api/recommendations/preferences?mode=typo` (`400`).
- **GitHub** Fix commit `fc38676e1be42abbaa7782966cdacb11832e1e4b` (`fc38676`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.


### Agent #1 Cycle 46 — BH-85

- **Severity** P2 (Personalization, Seerr Admin, & Account settings session/unmount isolation + locked-server removal enforcement).
- **Root causes**
  1. `PersonalizationSection` (`packages/obsidian-web/src/components/settings/personalization-section.tsx`) kept the queued ORBIT preference chain (`saveChainRef`, `committedPrefsRef`, `fieldRevRef`, `pendingOpsRef`), save status/error banners, and reset/delete/onboarding dialog states unscoped across `${serverUrl}::${userId}` transitions and unchecked against `mountedRef`/`scopeRef`, allowing in-flight mutations or errors from a prior session to mutate cache, roll back fields, emit toasts, or leave stale dialogs open after switching accounts/servers or unmounting.
  2. `SeerrAdminSettings` / `SeerrAdminForm` (`packages/obsidian-web/src/components/orbit/seerr-admin-settings.tsx`) keyed the form by `${serverUrl}::${updatedAt}::${lastHealthCheckedAt}` without `userId`, preserving unsaved API key inputs and form state when switching between administrators on the same server, and lacked `mountedRef` and monotonic request sequence guards in `handleSave` / `handleTest`.
  3. `AccountSection` (`packages/obsidian-web/src/components/settings/account-section.tsx`) kept sign-out and remove-server dialogs/errors unscoped and unguarded against `mountedRef`/`scopeRef`, and rendered destructive `Remove` controls on non-active saved servers even when `runtimeConfig.allowServerSelection === false`; `useAuthStore.removeServer` (`packages/obsidian-web/src/store/auth-store.ts`) also lacked an explicit guard against removing operator-configured `defaultServerUrls` when `allowServerSelection === false`.
- **Fix**
  - Scoped `PersonalizationSection` save queue, banners, and reset/delete/onboarding dialogs by `${serverUrl}::${userId}` with `mountedRef`, `scopeRef`, and monotonic sequence guards on async actions and `OrbitOnboardingDialog.onSave`.
  - Included `userId` in `SeerrAdminSettings` `formKey` and added `mountedRef`, `saveSeqRef`, and `testSeqRef` guards in `SeerrAdminForm`.
  - Scoped `AccountSection` dialogs/sign-out handler by `${server?.url}::${session?.user.Id}`, replaced `Remove` with a `Configured` badge when `allowServerSelection === false`, and blocked removing `defaultServerUrls` in `useAuthStore.removeServer` when server selection is locked.
- **Modified files** `packages/obsidian-web/src/components/settings/personalization-section.tsx`, `packages/obsidian-web/src/components/orbit/seerr-admin-settings.tsx`, `packages/obsidian-web/src/components/settings/account-section.tsx`, `packages/obsidian-web/src/store/auth-store.ts`, `packages/obsidian-web/src/components/__tests__/settings-page.test.tsx` (+2 regression tests), `packages/obsidian-web/src/components/__tests__/seerr-admin-settings.test.tsx` (new, +1 regression test), `packages/obsidian-web/src/store/__tests__/auth-verification.test.ts` (+1 assertion).
- **Verification**
  - *Unit/Integration*: `pnpm exec tsc --noEmit` (0 errors), `pnpm exec eslint .` (0 errors/warnings), `pnpm exec vitest run` (**50/50 files, 258/258 tests**), and `pnpm run build:worker` (37 JS modules) all passed.
  - *Live (`https://video.maticcm.com`, standalone `.next-live-a1` with `REEL_ALLOW_SERVER_SELECTION=false` + Chromium Playwright)*: Signed in with live credentials, rendered `/settings` -> `Personalization` and `Account`, confirmed `allowServerSelection: false`, `0` destructive `Remove` buttons, and `0` console, page, or HTTP `>=500` errors.
- **GitHub** Fix commit `b622825b52b4b4023e54c5db9e12dfa9bf73d438` (`b622825`) pushed to `origin/main` and verified by `git ls-remote origin refs/heads/main`.

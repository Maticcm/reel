# Reel engineering verification report

**Review date** December 4, 2026

**Repository** `Maticcm/reel`, branch `main`

**Environment** Windows, Node 24.13.0, pnpm 12.15.0, Playwright, Next.js development server and standalone production server. The integration suites used isolated local fixtures and temporary SQLite databases.

## Active Work Lock (Live Agent Coordination)

> Live lock updated by each agent before claiming bugs, running tests, or committing. Any parallel agent should claim bug IDs starting at **Next free Bug ID** and avoid editing files listed under **Claimed files**.

- **Active agent**: `A1 — Antigravity (Main Loop)`
- **Current cycle**: `Cycle 25 — Live Integration Hunt (https://video.maticcm.com)`
- **Claimed Bug ID**: `None active`
- **Last completed bug IDs**: `BH-46`, `BH-47`, `BH-48`, `BH-49`, `BH-50`, `BH-51`, `BH-52`, `BH-53`, `BH-54`, `BH-55`, `BH-56`, `BH-57`, `BH-58`, `BH-59`, `BH-60`, `BH-61`, `BH-62`, `BH-63`, `BH-64`
- **Next free Bug ID for any agent**: `BH-65`
- **Git operation lock**: `Free` (mutex: `reel-bug-hunt-git.lock` in `git rev-parse --git-common-dir`)
- **Status**: `BH-64 fixed, verified (Vitest 48/48 files 201/201 tests + live Combobox/Hero/Settings menu/My List sort/Compatibility transcode round-trip 0 HTTP/console errors), and pushed (02ebfa3) to origin/main — ready for Cycle 26` (Updated `2026-12-05 08:08 CET`)
- **Claimed files**: `None active (BH-64 files released)`
- **Safe untouched surfaces for parallel agents**:
  - `packages/obsidian-web/src/components/player/player-menus.tsx`
  - `packages/obsidian-web/src/orbit/candidates/**`, `src/orbit/profiles/**`, `src/orbit/ranking/**`
  - `packages/obsidian-web/src/components/settings/{account,general,playback,personalization,administration}-section.tsx`
  - `packages/obsidian-web/src/lib/jellyfin/{images,items,media-detail,search}.ts`

### Agent #2 coordination

- **Cycle** Agent #2 Cycle 33
- **Claimed IDs** BH-A2-033 reserved pending reproduction
- **Stage** Investigating
- **Scope** Live search pagination and recovery after a later request fails
- **Reserved files** None. Read-only investigation.
- **Last updated** 2026-12-05 07:31:44 +01:00
- **Next** Check that a later-page transport failure leaves existing results usable and provides a working recovery path.
- **Shared Git lock** Open `reel-bug-hunt-git.lock` inside the directory returned by `git rev-parse --git-common-dir` using an exclusive Windows file handle (`FileMode.OpenOrCreate`, `FileShare.None`). Hold it across fetch, staging, staged-diff review, commit, push, and remote verification. Release by closing the handle.

### Agent #3 coordination

- **Cycle** Agent #3 Cycle 8
- **Claimed IDs** None
- **Stage** Main branch integration
- **Scope** Responsive global search overlay at small visual viewport heights
- **Reserved files** None
- **Last updated** 2026-12-04 22:45:56 +01:00
- **Next** Open the empty search overlay and resize to a keyboard-sized viewport, then check the close button and input.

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

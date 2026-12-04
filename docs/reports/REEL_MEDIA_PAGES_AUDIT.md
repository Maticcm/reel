# Reel `/item/[id]` audit and fixes

23 November 2026. Application: `packages/obsidian-web`.

## Findings and changes

The real Jellyfin item endpoint resolved accessible movie, series, season and episode IDs successfully. The failures were in lifecycle, missing-metadata, type-dispatch and navigation logic around that lookup; replacing the endpoint would not have fixed them.

| Root cause | Fix |
| --- | --- |
| Disabled queries still report `isPending`, so an orphaned season could display “Finding episode” forever. | Pending UI follows actively loading requests and requires a resolvable series. Missing parent metadata produces a stable unavailable/empty state. A missing user identity offers sign-in recovery. |
| Every detail page fetched every episode in the series, including media sources and stream metadata. | Episode rows fetch the selected season with minimal fields. Previous/Next uses Jellyfin's adjacent-episode endpoint. Playback's automatic queue also uses adjacent episodes rather than downloading the series. |
| Season-number matching could mix episodes with conflicting explicit parent IDs, while sparse season metadata could hide valid scoped results. | Explicit season IDs take precedence. Number matching is used when available; a server-scoped response can supply missing parent/number metadata without guessing the membership of a global continuation item. |
| A delayed startup could commit after leaving the player or selecting another item. A delayed stop report could clear a newer player session. | Each startup has an abort controller, consumed by item, episode, PlaybackInfo and segment requests. Aborted work cannot commit or report a false playback error. Stop releases captured state synchronously before awaiting reports. Lifecycle tests exercise out-of-order completions. |
| Queue changes updated the playback store without changing the watch URL. | Next/Previous and automatic continuation navigate to the real next watch ID. Compatibility retry, refresh and navigation now refer to the current route. |
| Completed files could retain stale resume ticks, and loaded metadata could seek using stale item data. | Completed/out-of-range positions start at zero. The video element uses the resolved playback position. Explicit source selection still reaches PlaybackInfo. |
| Player exit awaited stop telemetry, leaving a blank stage while the request finished. | Navigation returns immediately while stop reporting finishes independently. Direct watch visits have a detail-page fallback. Clearing a stream pauses and detaches the old video source. |
| Decoder errors and fatal HLS failures could leave a silent paused player or endless recovery loop. | Fatal failures expose the existing recovery screen with actionable text. Failed stream attachment is caught. |
| A late 401 or background profile verification could act on a newer session or persist the wrong active server for the next refresh. | Unauthorized responses are matched to the issuing server/token. Background verification cannot restore a logged-out/replaced session or overwrite the currently selected server. |
| Music containers and collections were treated as unavailable videos. | Albums, artists and audio playlists resolve to existing music views. Tracks use the persistent music player. Collections/folders/video playlists show paginated accessible children. Music item visits do not submit video ORBIT feedback or detail events. |
| New search-cache entries were not eligible as detail previews. | Safe previews now include the shared search cache, still scoped to the same server and user. Full detail requests remain authoritative, and mismatched/empty item responses are rejected. |
| Primary-only artwork disappeared, genre links searched genre names as titles, and dimensions displayed a question mark. | Added primary-art fallback, actual genre-filter links and correct dimensions. The route has a meaningful Suspense fallback instead of an empty container. |

The existing cinematic hero, shared controls, cast, chapters, technical details, watchlist, favorites, trailers, persistent music and independent ORBIT recommendations are retained. No route animation or result skeleton was introduced. Distinct item IDs remain distinct even when titles repeat.

## Real library verification

The test account was authenticated against the existing server and IDs were discovered from its accessible API results. These were not fabricated test IDs:

| Type | Title | ID |
| --- | --- | --- |
| Movie | 2 Fast 2 Furious | `dbcdd9d946e4fc087f346364c04c1534` |
| Series | 9-1-1: Lone Star | `75cf05617738a0585a511ac5662d93e9` |
| Season | Season 1 | `33d0daec22db93557ca348ed4ad599ee` |
| Episode | Pilot | `975571517ff3ff60f94c2397a3d3ee03` |
| Next episode | Discovered next episode | `67e4193025d56b03708bab7ed192a120` |
| Music album | Discovered accessible album | `884c5960c0f0c509e6eaa87473ff90f0` |
| Music artist | Discovered accessible artist | `fae08d2d2839fcc5f72edd266e5ad166` |
| Audio track | Discovered accessible track | `b64911bad4678c376e96f1093542afff` |

Live checks cover direct visits, refresh, season selection, browser Back/Forward, actual episode links, parent context, desktop/mobile overflow and music routing. Chromium verifies real decoding by requiring the movie and episode playback clocks to advance beyond their saved resume positions, then verifies the actual next episode advances too. Normal playback progress reports are expected on the test account; no favorites, watched flags or Seerr title requests are changed by the live detail test.

**Environment limit:** bundled headless Firefox on this Windows host reports `RemoteMediaManager is not available` when decoding video. It verifies real detail navigation and metadata, not successful native decoding. Windows WebKit also verifies real detail UI; it is not a Safari playback certification. Real playback is verified in Chromium, and the unavailable-decoder recovery state has a unit test. No browser preference workaround is shipped.

## Verification and artifacts

- TypeScript, ESLint and the isolated production build pass. The unit suite passes 95 tests across 29 files.
- Unit coverage includes startup cancellation, obsolete responses, delayed stop reports, completed-file restart, server/token ownership, sparse metadata, season membership, music routing and cached-preview isolation.
- Final dedicated production run: **51 Playwright checks passed** (48 fixture checks and three real-library checks) across Chromium, Firefox and WebKit. Fixtures cover unavailable/invalid items, malformed responses, retry, version/season URL persistence, accessible episode ordering, favorites rollback, collection contents, axe accessibility and desktop/portrait/landscape screenshots.
- **Nine broader regression checks passed** for the existing application, persistent music, ORBIT, Seerr and search flows. The application regression fixture now supplies a generated valid MP4 instead of zero-byte media; genuine decoder failures have explicit separate coverage.
- Visual baselines live in `packages/obsidian-web/e2e/reel-media-pages.spec.ts-snapshots/`. Real screenshots are generated under `packages/obsidian-web/test-results/item-live-*-desktop.png` and `item-live-*-mobile.png`.
- Build outputs and test reports are isolated and ignored. Live traces are disabled to avoid retaining authentication payloads.
- Intercepted fixtures include CORS/preflight headers and mocked WebSockets. Service workers are blocked for deterministic interception, and WebKit's speculative requests settle before tests force a document reload. These constraints belong to the test transport; actual client navigation is checked with real library items.

To reproduce, set `OBSIDIAN_E2E_URL` to a running Reel instance, set `REEL_LIVE_SERVER_URL` to the existing Jellyfin server, and run `playwright test --config=playwright.items.config.ts`. Without the live server variable, the three live cases skip. Use the configured `test` profile only.

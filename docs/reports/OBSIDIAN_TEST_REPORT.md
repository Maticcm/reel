# Obsidian Platform End-to-End Test & Audit Report

**Target**: `@obsidian/web` (`Next.js 16.4.6` Turbopack, React `19`, Tailwind CSS v4)  
**Environment**: Live Jellyfin test server (`homeserver · v12.4.0`, non-admin test account) + Mocked integration & Chromium E2E suites (`Node v24.13.0`, SQLite WAL via `node:sqlite`)  
**Audit Date**: 2026-11-22

---

## 1. Executive Summary

Obsidian was tested across **Authentication, Homepage & Carousels, Movies & Series Catalog, Search & Command Modal, Project ORBIT Recommendations, Opt-In Seerr Integration, Obsidian Music & Persistent Audio Engine, Video Player, Responsive Viewports (6 sizes), Performance, and Security**.

- **Zero unhandled runtime exceptions (`pageErrors = 0`)** and **zero React hydration mismatches (`hydrationWarnings = 0`)**, including page reloads with persisted authentication and active music queue state.
- **Project ORBIT** served **7** personalized video recommendation shelves on the live server with **p50 = `8.8 ms` / p95 = `11.1 ms`** warm `/api/recommendations` latency and **6** isolated music shelves in `/music`.
- **Seerr Integration** remained **disabled by default (`enabled: false`)**, enforced strict `403` admin gating against the live non-admin account, exposed no API keys, and verified full external discovery/request/status reconciliation in mocked integration + Playwright E2E suites.
- **Video playback** decoded and played live **Movies (`1280×720` HLS transcode, seek to `20.0s`, duration `5982s`, `error: null`)** and **Series Episodes (`1920×1080`, `readyState: 4`, `error: null`)**, automatically pausing active Obsidian Music on start.
- **Obsidian Music** verified **uninterrupted cross-route HTML5 audio playback** (`Music` -> `Movies` -> `Home` -> `Now Playing` -> `Queue`), multi-disc album rendering, lyrics overlay, and playlist creation in `e2e/music.spec.ts` using real PCM WAV audio streams, plus live Jellyfin discovery across albums, artists, normalized genres, search, and favorites.

---

## 2. Live Audit Results (`http://localhost:3000`, Live Non-Admin Account)

### Authentication & Session Security
- Unauthenticated visit to `/movies` redirected cleanly to `/login`: **PASS**
- Invalid credentials remained on `/login` with validation feedback (no crash): **PASS**
- Valid sign-in persisted across `page.reload()`: **PASS**
- Sign-out confirmation dialog cleared session and returned to `/login`: **PASS**

### Homepage, Catalog, Search & Navigation
- Initial homepage interactive load: **`811 ms`** (`40` local requests)
- Movies catalog (`/movies`): **`72`** cards loaded initially; `Top rated` sort tab verified; movie detail (`/item/...`) loaded (*Gepack*)
- Series catalog (`/series`): **`30`** series cards loaded; first series exposed **`22`** playable episode links
- Command Search (`Ctrl+K`) modal opened and accepted keyboard queries cleanly: **PASS**
- Multi-type `/search` rendered **`Music` tab** with **`84`** matching music links: **PASS**

### Project ORBIT (Video Domain)
- Warm `/api/recommendations` benchmark (`n = 15`): **`p50 = 8.8 ms`**, **`p95 = 11.1 ms`**
- Live personalized shelves returned (**7**): `top_picks: 16`, `because_you_watched: 12`, `your_kind_of_movies: 14`, `recently_into: 12`, `hidden_gems: 10`, `explore_something_different: 9`, `new_for_you: 12`
- Sample evidence-grounded explanation: *"Because you watched Moana 2 · Directed by David G. Derrick Jr."*
- Explicit feedback (`like`) and immediate undo cleanup (`clear`) both succeeded (`200 OK`): **PASS**

### Seerr Integration Security & Default State
- `GET /api/orbit/seerr/config` as non-admin user: **`403 Forbidden`**
- `GET /api/orbit/seerr/status`: **`200 OK`**, `enabled: false`, zero key fields (`apiKey` / `apiKeyEnc` absent)
- Homepage external discovery shelf hidden (`externalShelfVisible: false`): **PASS**
- Settings admin configuration panel hidden (`adminSectionHiddenInSettings: true`): **PASS**

### Obsidian Music (Live Server vs. Mocked Audio Integration)
- `/music` loaded in **`348 ms`**, rendering **`6` ORBIT Music shelves**, **`50` album cards**, and **`28` artist cards**
- Artist detail (`/music/artist/...`) rendered artist profile (*Zedd, Foxes*)
- `/music/favorites` and `/music/search` (**`39` live hits** on query `'a'`) rendered cleanly
- Playlist creation endpoint (`POST /Playlists`) probe returned **`200 OK`** (probe playlist immediately deleted cleanly)
- Mini-Player, Fullscreen Now Playing overlay, and Queue drawer opened and closed cleanly: **PASS**
- **Live Audio Streaming Note**: Probing `/Items/{id}/File?ApiKey=...` directly against the remote Jellyfin server showed **25/25 sampled tracks** under `/mnt/combined/Jellyfin/Music/*` returning HTTP `404` (`Error processing request`), whereas Movie file access returned `200 OK` (`4.92 GB`). Obsidian handled live missing audio cleanly (`errorCode: 4` -> paused with non-blocking error toast and zero reload retry loops). Real continuous audio decoding and cross-route uninterrupted playback were verified end-to-end in `e2e/music.spec.ts` using PCM WAV byte-range streams.

### Video Player & Playback Coordination
- **Music-to-Video Coordination**: Starting a Movie while music was active automatically paused the audio element (`musicPausedOnVideoStart: true`): **PASS**
- **Movie Stream** (`/watch/...`): Decoded at **`1280×720`** (HLS transcode), duration `5981.98 s`, `paused: false`, seek to `20.0 s` succeeded (`seekWorked: true`), `error: null`. Controls verified: Play/Pause, Rewind/Forward 10s, Mute, Aspect Cycle (`Fit`), Audio/Subtitles menu, Speed/Quality menu, Picture-in-Picture, Fullscreen, Chapters & Queue.
- **Series Episode Stream** (`/watch/3a4f0d911ec1c5673250e76732784ce3`): Decoded at **`1920×1080`**, `readyState: 4`, `error: null`: **PASS**

### Security Verification
- All **6 unauthenticated protected endpoints** returned HTTP **`401`**:
  - `/api/recommendations`, `/api/recommendations/status`, `/api/recommendations/music`
  - `/api/orbit/seerr/config`, `/api/orbit/seerr/status`, `/api/orbit/seerr/requests`
- Zero plaintext passwords or encrypted Seerr credentials (`apiKeyEnc`) in DOM markup or public status JSON: **PASS**

---

## 3. Six-Viewport Responsive Matrix

Measured across **4 routes × 6 viewports = 24 combinations** (`scrollWidth - clientWidth <= 0` required; negative values reflect standard 10px desktop/inner container fit without horizontal scrollbars):

| Viewport | Dimensions | `/` | `/movies` | `/music` | `/settings` |
| --- | --- | --- | --- | --- | --- |
| Mobile Portrait | `390×844` | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) |
| Mobile Landscape | `844×390` | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) |
| Tablet | `768×1024` | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) |
| Desktop | `1440×900` | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) |
| Ultrawide | `2560×1080` | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) |
| 4K / TV | `3840×2160` | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) | `-10px` (PASS) |

---

## 4. Issues Discovered & Fixed During Verification

1. **Toast / Mini-Player Mobile Overlap** (`src/components/obsidian/toast-provider.tsx`): Lifted `ToastViewport` dynamically (`bottom-[9.75rem] sm:bottom-24`) when active music is loaded so notifications stack above `MusicMiniPlayer`.
2. **Now Playing Header Alignment** (`src/components/music/now-playing-overlay.tsx`): Converted overlay header to balanced `grid-cols-[1fr_auto_1fr]` and clipped `scale-110` ambient blur backdrop inside `overflow-hidden`.
3. **Hydration Mismatch on Persisted Music Queue** (`src/store/music-player-store.ts`, `src/components/music/audio-engine.tsx`): Replaced synchronous `localStorage` store initialization at module import with post-mount `hydrateFromStorage()` inside `useEffect`, eliminating React hydration mismatches when reloading with a saved queue.
4. **Live Audio Auth Query Parameter & Compound Genre Tags** (`src/lib/jellyfin/music-queries.ts`): Switched `api_key` -> `ApiKey` and `AudioBitrate` -> `AudioBitRate` for Jellyfin stream URLs; added `normalizeMusicGenres()` to split semicolon/comma compound ID3 tags into clean genre chips; deferred `<audio>` loading until playback is started so paused reloads never pre-fetch media streams.

---

## 5. Automated Build & Test Suite Verification

Re-executed after all final code and documentation edits:

| Check | Scope & Command | Outcome |
| --- | --- | --- |
| TypeScript | `pnpm --filter @obsidian/web check:types` | Exit `0` (`0` errors) |
| ESLint | `pnpm --filter @obsidian/web lint` | Exit `0` (`0` errors / warnings) |
| Vitest Unit/Integration | `pnpm --filter @obsidian/web test` | `14` files passed (`28` tests) |
| Worker Bundle & One-Shot Pass | `build:worker` + `node dist-worker/workers/cli.js --once` | `36` ESM modules, exit `0` |
| Production Next Build | `NEXT_DIST_DIR=.next-verify pnpm --filter @obsidian/web build` | Exit `0` (all `37` routes built) |
| Playwright Chromium E2E | `OBSIDIAN_E2E_URL=http://127.0.0.1:3001 pnpm --filter @obsidian/web test:e2e` | `5 passed` (`music.spec.ts`, `obsidian.spec.ts` × 2, `orbit.spec.ts`, `seerr.spec.ts`) |

---

## 6. Untestable / Environment-Limited Items

- **Live Administrator Seerr Configuration & Acquisition Flows**: Because the live test account (`IsAdministrator: false`) correctly receives `403 Forbidden` on `/api/orbit/seerr/config` and `/api/orbit/seerr/test`, and real Sonarr/Radarr downloads must not be triggered against external production infrastructure, admin Seerr configuration, test connection, request approval state transitions, and Jellyfin import deduplication were verified instead via Vitest integration (`orbit-seerr.test.ts`) and Playwright E2E (`e2e/seerr.spec.ts`) against local mock Seerr + Jellyfin servers.
- **Live Remote Audio Byte Streaming**: While Jellyfin Music metadata, library counts (197 tracks, 6 albums, 150 artists), artwork, genres, ORBIT Music shelves, favorites, search, and playlist permissions were verified directly against the live server, the remote `/mnt/combined/Jellyfin/Music/*` media files returned HTTP `404` on `/Items/{id}/File` at test time. End-to-end audio decoding, byte-range buffering, and uninterrupted cross-route HTML5 `<audio>` playback were therefore verified in `e2e/music.spec.ts` using valid PCM WAV streams served locally.

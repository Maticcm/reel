# Reel Settings Audit, Root-Cause Fixes, & Redesign Summary

Comprehensive audit, bug-fix summary, architecture specification, and verification report for Reel's `/settings` experience (`packages/obsidian-web`).

---

## 1. Root-Cause Bugs Identified & Fixed

### State Persistence, Isolation & Hydration
1. **Unscoped `localStorage` causing cross-user/cross-server bleed (`obsidian-web`)**
   - **Root cause:** Preferences and music playback state persisted in flat global storage keys regardless of the active Jellyfin server URL or user ID, and stores did not reset when switching profiles or logging out.
   - **Fix:** Scoped preference storage per `(serverUrl, userId)` via `getScopedPrefsKey` (`obsidian.prefs.v2::...`) in [preferences-store.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/store/preferences-store.ts), scoped music persistence via `getScopedMusicStorageKey` (`obsidian.music.v2::...`) in [music-player-store.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/store/music-player-store.ts), and added `resetForSessionChange()` to preferences, music, and [watchlist-store.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/store/watchlist-store.ts). Updated [providers.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/providers.tsx) to depend on `[activeServerUrl, activeUserId]` rather than a boolean `hasSession`.
2. **SSR hydration mismatch in preferences**
   - **Root cause:** Initializing client preferences synchronously from `localStorage` caused server HTML vs. client initial render mismatches.
   - **Fix:** Initialized [preferences-store.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/store/preferences-store.ts) deterministically from `DEFAULT_PREFS`, added `sanitizePreferences`, and hydrated scoped preferences on mount/session sync.
3. **Rapid multi-toggle save races & stale session writes**
   - **Root cause:** Overlapping async writes could resolve out of order or commit into a newly switched user session; local-only mode also risked silent confusion when server DisplayPreferences were unavailable.
   - **Fix:** Added a serialized `saveQueue`, session epoch tracking (`preferenceSessionVersion`), canceled stale writes on session switches, tracked explicit `syncStatus` (`'idle' | 'loading' | 'saving' | 'synced' | 'local_only' | 'error'`), `lastSavedAt`, `lastError`, `pendingCount`, and added a single-shot local-only warning (`notifiedLocalOnlyScope`).

### Playback Language Matching & Controls
4. **`preferredAudioLang` and `preferredSubtitleLang` not honored cleanly during track selection**
   - **Root cause:** Audio/subtitle stream matching did not account consistently for ISO-639-1, ISO-639-2/B/T, and locale tags, nor did empty Radix `SelectItem` values (`""`) work without runtime errors.
   - **Fix:** Implemented `normalizeLanguageCode`, `languagesMatch`, and `LANGUAGE_DEFAULT_SENTINEL = '__default__'` in [registry.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/lib/settings/registry.ts). Exported `resolvePreferredAudioIndex` and `resolvePreferredSubtitleIndex` in [playback-store.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/store/playback-store.ts) so `preferredAudioLang` overrides `DefaultAudioStreamIndex` while skipping commentary tracks, and `preferredSubtitleLang` handles `'off'` (`null`) and non-forced tracks properly.

### ORBIT Personalization & Seerr Admin Bugs
5. **ORBIT retention edits not immediately pruning history & delete responses lacking counts**
   - **Root cause:** Updating `retentionDays` waited for background maintenance instead of enforcing retention immediately, and history deletion lacked verified remaining counts.
   - **Fix:** Updated [pipeline.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/orbit/learning/pipeline.ts) so `updatePreferences` immediately runs `applyRetentionPolicy` when `retentionDays` changes. Updated [route.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/app/api/recommendations/preferences/route.ts) `DELETE` to return `{ deleted: true, mode, remainingEvents, remainingFeedback }`.
6. **Personalization rapid-update races & onboarding prefill loss**
   - **Fix:** Added serialized revision-aware ORBIT preference save queueing and confirmed `AlertDialog` flows in [personalization-section.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/settings/personalization-section.tsx). Keyed `OrbitOnboardingForm` on `initialPreferences` in [orbit-onboarding-dialog.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/orbit/orbit-onboarding-dialog.tsx) so `mode="edit"` pre-populates genres, title seeds, and media types without `useEffect` `setState`, and added loading skeletons, error + retry UI, inline save error banner, and `Cancel`.
7. **Seerr admin infinite loader, stale health state, missing validation, & status loss on 401**
   - **Root cause:** Failed loads/errors on admin config left panels spinning indefinitely; editing Seerr URL/key left stale health indicators or clobbered saved health status when testing an unsaved override URL; `orbit-client.ts` dropped HTTP status codes.
   - **Fix:**
     - Exported `OrbitApiError` preserving HTTP status codes (`401`/`403`/5xx) in [orbit-client.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/orbit/client/orbit-client.ts).
     - Reset stale `lastHealthStatus`, `lastHealthCheckedAt`, and `lastError` on URL/key/enabled updates in [service.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/orbit/seerr/service.ts), measured `latencyMs` in `testConnection`, and avoided overwriting saved health status when probing an unsaved URL override.
     - Rebuilt [seerr-admin-settings.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/orbit/seerr-admin-settings.tsx) with loading skeleton (`isPending`), error + Retry banner, keyed form reset, URL scheme validation (`#seerr-url-error`), `Clear key` + undo support, stale test-result clearing on edit, `data-testid="seerr-test-result"` with latency badge, disabled sub-control explanations, daily quota / sync interval / cache TTL controls, `isDirty` tracking + Discard button, and button loading state.

### Dev Server / Mobile Overlay Quirks Discovered in E2E
8. **Dev server `127.0.0.1` WebSocket origin & mobile dev portal interception**
   - **Root cause:** Next.js 16 dev server rejected HMR WebSocket connections from `127.0.0.1`, preventing hydration under `http://127.0.0.1:3000`; Next dev indicator badge overlapped the 390px mobile bottom-nav `Home` link.
   - **Fix:** Added `'127.0.0.1'` to `allowedDevOrigins` and set `devIndicators: false` in [next.config.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/next.config.ts).

---

## 2. Settings Architecture

Defined and typed in [registry.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/lib/settings/registry.ts). All non-admin user/device settings automatically sync with optimistic feedback; form-based and destructive settings use explicit save or confirmation gates.

| Setting ID | Label | Category | Scope | Storage | Save Mode |
| --- | --- | --- | --- | --- | --- |
| `cardDensity` | Interface density | General | `user` | `jellyfin_display_prefs` | `auto` |
| `glassQuality` | Glass surface quality | General | `device` | `jellyfin_display_prefs` | `auto` |
| `showTechBadges` | Show technical badges | General | `user` | `jellyfin_display_prefs` | `auto` |
| `reduceMotionOverride` | Reduce motion | General | `device` | `jellyfin_display_prefs` | `auto` |
| `resetPreferences` | Restore default preferences | General | `user` | `jellyfin_display_prefs` | `confirmed_action` |
| `maxStreamingBitrate` | Maximum streaming quality | Playback | `user` | `jellyfin_display_prefs` | `auto` |
| `autoPlayNext` | Auto-play next episode | Playback | `user` | `jellyfin_display_prefs` | `auto` |
| `introSkipMode` | Intro & credits skipping | Playback | `user` | `jellyfin_display_prefs` | `auto` |
| `preferredAudioLang` | Preferred audio language | Playback | `user` | `jellyfin_display_prefs` | `auto` |
| `preferredSubtitleLang` | Preferred subtitle language | Playback | `user` | `jellyfin_display_prefs` | `auto` |
| `subtitleScale` | Subtitle text size | Playback | `user` | `jellyfin_display_prefs` | `auto` |
| `subtitleBackdrop` | Subtitle backdrop | Playback | `user` | `jellyfin_display_prefs` | `auto` |
| `musicCrossfadeSeconds` | Track crossfade | Playback | `device` | `device_local` | `auto` |
| `musicRepeatMode` | Repeat mode | Playback | `device` | `device_local` | `auto` |
| `musicShuffle` | Shuffle playback | Playback | `device` | `device_local` | `auto` |
| `musicVolume` | Default music volume | Playback | `device` | `device_local` | `auto` |
| `orbit.personalizationEnabled` | Enable ORBIT personalization | Personalization | `user` | `orbit_db` | `auto` |
| `orbit.detailedTrackingEnabled` | Learn from playback and browse activity | Personalization | `user` | `orbit_db` | `auto` |
| `orbit.explorationRatio` | Discovery exploration ratio | Personalization | `user` | `orbit_db` | `auto` |
| `orbit.retentionDays` | Interaction history retention | Personalization | `user` | `orbit_db` | `auto` |
| `orbit.tasteSeeds` | Taste seeds | Personalization | `user` | `orbit_db` | `manual_form` |
| `orbit.resetProfile` | Reset learned preferences | Personalization | `user` | `orbit_db` | `confirmed_action` |
| `orbit.deleteHistory` | Delete local ORBIT history | Personalization | `user` | `orbit_db` | `confirmed_action` |
| `auth.session` | Session management | Account | `device` | `auth_session` | `confirmed_action` |
| `seerr.adminConfig` | ORBIT -> Seerr Integration | Administration *(admin only)* | `server` | `seerr_admin_db` | `manual_form` |
| `orbit.rebuildCache` | Refresh Catalog & Rebuild Cache | Administration *(admin only)* | `server` | `orbit_db` | `confirmed_action` |

---

## 3. UI/UX Redesign, Responsiveness & Accessibility

- **Master-detail navigation & URL sync ([page.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/app/settings/page.tsx)):**
  - Six structured categories: `General`, `Playback`, `Personalization`, `Account`, `Integrations`, and admin-only `Administration` (dynamically imported with `ssr: false`).
  - Synced active category with `?section=` via `useSyncExternalStore` + `history.replaceState` and scroll-to-top, keeping route transitions instant with zero full-page reloads.
  - Responsive layout adapts cleanly across viewports: sticky sidebar on desktop, top strip on tablet, and native category list + detail back navigation on mobile.
- **Modular settings sections & accessible primitives:**
  - Built reusable primitives (`SettingsSection`, `SettingsRow` with `aria-describedby` and `inlineOnMobile`, `SettingsCategoryIcon`, `SettingsStatusBanner`, `SyncStatusBadge`, `SettingsSkeletonRows`, `SettingsMetricTile`) in [settings-primitives.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/settings/settings-primitives.tsx).
  - Split section views cleanly into [general-section.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/settings/general-section.tsx), [playback-section.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/settings/playback-section.tsx) (audio/subtitle language defaults, live caption preview, and music audio/queue controls), [personalization-section.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/settings/personalization-section.tsx), [account-section.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/settings/account-section.tsx), [integrations-section.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/settings/integrations-section.tsx) (read-only Jellyfin connectivity probe, ORBIT summary, Seerr availability), and [administration-section.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/settings/administration-section.tsx) (admin-only Seerr config, ORBIT cache rebuild, offline chronological evaluation with `data-testid="orbit-eval-result"`, runtime policy).

---

## 4. Verification Results

### Automated Checks (All Passing)
- **TypeScript (`pnpm --filter @obsidian/web check:types`):** Exit `0` (0 errors).
- **ESLint (`pnpm --filter @obsidian/web lint`):** Exit `0` (0 errors; 2 pre-existing unused-var warnings in `e2e/reel-media-pages.spec.ts`: `'MEDIA_SERVER'`, `'movie'`).
- **Vitest (`pnpm --filter @obsidian/web test`, v4.1.12):** `24` test files passed, `73` tests passed in `7.33s` (including [preferences-store.test.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/store/__tests__/preferences-store.test.ts), [playback-preferences.test.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/store/__tests__/playback-preferences.test.ts), [orbit-settings-api.test.ts](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/orbit/tests/orbit-settings-api.test.ts), and [settings-page.test.tsx](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/packages/obsidian-web/src/components/__tests__/settings-page.test.tsx)).
- **ORBIT Worker Build (`pnpm --filter @obsidian/web build:worker`):** Exit `0` (`Built ORBIT worker bundle cleanly (36 JS modules)`).
- **Production Next.js Build (`next build`, v16.4.6 Turbopack):** Exit `0`, compiled in `4.1s`, TypeScript check in `5.6s`, `15/15` static pages generated in `532ms`.
- **Playwright E2E (`settings`, `seerr`, `orbit`, `ui-polish-qa`, `navigation-seamless`, `music`):** `8 passed (1.3m)`:
  - `music.spec.ts` (`6.9s`)
  - `navigation-seamless.spec.ts:247` (`8.7s`)
  - `navigation-seamless.spec.ts:447` (`3.4s`)
  - `orbit.spec.ts` (`10.5s`)
  - `seerr.spec.ts` (`7.7s`)
  - `settings.spec.ts:330` live session test (`20.3s`)
  - `settings.spec.ts:601` isolated mock Jellyfin + Seerr test (`9.3s`)
  - `ui-polish-qa.spec.ts` (`9.6s`)

### Visual Inspection Outcomes
Reviewed rendered captures under `packages/obsidian-web/test-results/visual-settings/` across desktop, tablet, and mobile viewports:
- `desktop-general.png`, `desktop-playback.png`, `desktop-personalization.png`, `desktop-integrations.png`, `desktop-account.png`, `desktop-admin-seerr.png`
- `tablet-general.png`
- `mobile-category-list.png`, `mobile-playback-detail.png`

Confirmed zero horizontal overflow, balanced card/section spacing, legible status badges, clean mobile drill-down navigation, and zero bottom-nav overlap.

---

## 5. Remaining Limitations & Scope Boundaries

- **Device-local scope boundaries:** `glassQuality`, `reduceMotionOverride`, `auth.session`, and music playback preferences (`musicCrossfadeSeconds`, `musicRepeatMode`, `musicShuffle`, `musicVolume`) are device-scoped (`device`) and intentionally do not synchronize across different browsers/devices, though they are isolated per `(serverUrl, userId)`.
- **Offline fallback when DisplayPreferences fail:** When Jellyfin DisplayPreferences are unavailable or offline, Reel falls back cleanly to scoped browser storage with `syncStatus = 'local_only'` and surfaces a one-time notice rather than blocking UI changes; those edits remain local to that browser until server sync succeeds.
- **ORBIT / Seerr admin endpoints require session authentication:** Unauthenticated or non-admin requests receive explicit error feedback with Retry (`401`/`403`) rather than silent failure or admin panel leakage.

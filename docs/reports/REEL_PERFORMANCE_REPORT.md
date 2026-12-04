# Reel Performance, Mobile UX & Seamless Navigation Report

## Executive Summary

Reel (`@obsidian/web`, Next.js 16.4.6 App Router + Turbopack, React 19, TanStack Query v5) was audited and optimized across initial rendering, image delivery, Jellyfin/ORBIT request efficiency, responsive mobile ergonomics, Liquid Glass + ambient bloom visuals, and seamless client-side navigation.

Key measured improvements from production builds (`baseline-metrics.json` vs `after-metrics.json` and Lighthouse audits) plus seamless navigation end-to-end verification:

| Area | Metric | Baseline | After | Change |
|---|---|---:|---:|---:|
| Mobile Lighthouse (`/login`) | Performance Score | `64` | `98` | `+34` |
| Mobile Lighthouse (`/login`) | Largest Contentful Paint (LCP) | `7.0 s` | `1.1 s` | `-84.3%` |
| Mobile Lighthouse (`/login`) | Cumulative Layout Shift (CLS) | `0.236` | `0` | `-100%` |
| Desktop Lighthouse (`/login`) | Performance Score | `96` | `98` | `+2` |
| Desktop Lighthouse (`/login`) | LCP / CLS | `1.3 s` / `0.003` | `1.1 s` / `0` | `-15.4%` / `-100%` |
| Home Desktop (`/`) | Interactive Time | `987 ms` | `357 ms` | `-63.8%` |
| Home Desktop (`/`) | LCP | `820 ms` | `520 ms` | `-36.6%` |
| Home Desktop (`/`) | CLS | `0.0395` | `0` | `-100%` |
| Home Desktop (`/`) | Image Requests / Transfer | `74` / `6636 KB` | `23` / `1579 KB` | `-68.9%` / `-76.2%` |
| Home Mobile (`390×844`, 4× CPU + throttled network) | Interactive Time | `4316 ms` | `2240 ms` | `-48.1%` |
| Home Mobile (`390×844`, 4× CPU + throttled network) | LCP | `4204 ms` | `2244 ms` | `-46.6%` |
| Home Mobile (`390×844`, 4× CPU + throttled network) | Image Requests / Transfer | `25` / `2591 KB` | `14` / `1109 KB` | `-44.0%` / `-57.2%` |
| Home Mobile (`390×844`, 4× CPU + throttled network) | Command Search Open | `1187 ms` | `646 ms` | `-45.6%` |
| ORBIT Recommendations | Cold Refresh (`/api/recommendations?refresh=1`) | `5532 ms` | `2606 ms` | `-52.9%` |
| ORBIT Recommendations | Warm Cache Median (`3/3` hits) | `11 ms` | `10 ms` | `-9.1%` |
| Image Format Probe | Jellyfin Artwork Weight (`JPEG` -> `WebP`) | `45,988 B` | `19,134 B` | `-58.4%` |
| Bundle Architecture | GSAP Chunks Loaded Initially | `2` | `0` | Eliminated |

---

## 1. Performance & Mobile Optimization Changes

### Image Delivery, Decoding & CLS Elimination
- Defaulted artwork requests to WebP with responsive `srcSet`/`sizes` selection and priority-only BlurHash decoding (`packages/obsidian-web/src/lib/jellyfin/images.ts`, `packages/obsidian-web/src/components/obsidian/jellyfin-image.tsx`), cutting mobile home hero dimensions from `1920px` to `390px` (`maxWidth=1280&quality=90&format=Webp`) and cutting home image transfer by `76.2%` on desktop (`6636 KB` -> `1579 KB`) and `57.2%` on throttled mobile (`2591 KB` -> `1109 KB`).
- Stabilized `HeroBillboard` keys and reserved fixed logo container height (`packages/obsidian-web/src/components/media/hero-billboard.tsx`), eliminating Home CLS on desktop (`0.0395 -> 0`) and mobile login CLS (`0.236 -> 0`).

### API Request Deduplication, ORBIT SWR & Auth Efficiency
- Eliminated unnecessary `/Branding/Configuration` fetches in `packages/obsidian-web/src/lib/jellyfin/client.ts` and stripped `CustomCss` before persisting server branding in `packages/obsidian-web/src/store/auth-store.ts`.
- Added in-flight authentication deduplication (`packages/obsidian-web/src/orbit/ingestion/jellyfin-auth.ts`) and stale-while-revalidate serving in ORBIT (`packages/obsidian-web/src/orbit/learning/pipeline.ts`), halving cold refresh latency (`5532 ms -> 2606 ms`) while keeping warm cache responses at `10 ms`.
- Tuned TanStack Query caching defaults (`queries.ts`, `music-queries.ts`), removed unnecessary initial GSAP chunks (`2 -> 0` chunk matches), added idle prefetching for Command Search (`providers.tsx`), and registered a static-only service worker safely (`public/sw.js`, `src/components/brand/pwa-register.tsx`).

### Mobile Ergonomics, Video Player & Audio Engine Performance
- Isolated high-frequency time/seek state updates into dedicated subcomponents and improved safe-area bottom spacing on the music dock (`packages/obsidian-web/src/components/music/mini-player.tsx`).
- Optimized video player state throttling, HLS buffering behavior, iOS fullscreen handling, and mobile touch controls (`packages/obsidian-web/src/components/player/video-player.tsx`).
- Verified across a **14-viewport responsiveness matrix** (`320×568`, `375×812`, `390×844`, `430×932`, `768×1024`, `1024×768`, `1440×900`, `1920×1080`, `2560×1440`, `3440×1440`, `3840×2160`, plus mobile player portrait `390×844`, landscape `844×390`, and `320×568`): `0` horizontal overflows across all 14 viewports and `44px` minimum touch target heights verified on all 4 phone widths.

---

## 2. Visual System: `@zakisheriff/liquid-glass` & Ambient Blooms

- Integrated `@zakisheriff/liquid-glass@4.0.3` with `data-theme="dark"` in `packages/obsidian-web/src/app/layout.tsx`, dark `--lg-*` surface tokens and elevation tiers (`.lg-glass.lg-glass--host`, `.obsidian-glass-overlay`) in `packages/obsidian-web/src/app/globals.css`, idle-armed desktop refraction hooks in `packages/obsidian-web/src/components/obsidian/liquid-glass.tsx`, and quality synchronization (`setGlassQuality`) in `packages/obsidian-web/src/components/providers.tsx`.
- Replaced static dark slabs/grids below hero sections with subtle, reduced-motion-safe animated radial ambient blooms in `packages/obsidian-web/src/components/brand/reel-ambient-backdrop.tsx` (`[data-slot="reel-ambient-backdrop"]`) paired with soft bottom hero feathering (`.reel-hero-mask`) across `HeroBillboard`, `discover/[mediaType]/[tmdbId]`, and `login`.

---

## 3. Seamless, Invisible Page Transitions

Reel navigation was refactored so route changes behave like an in-memory native streaming UI rather than page reloads:

1. **Zero Subtree Remounts or Route Transition Animations**
   - Deleted `packages/obsidian-web/src/app/template.tsx` so Next.js App Router keeps pages and shell chrome cleanly intact across route changes.
   - Configured `experimental.staleTimes: { dynamic: 60, static: 300 }` in `packages/obsidian-web/next.config.ts` so revisited dynamic routes reuse cached RSC payloads immediately.
   - Removed `@keyframes obsidian-page-enter` and transition opacity/slide entrance wrappers (`globals.css`, `motion-primitives.tsx`).
   - Switched `JellyfinImage` (`jellyfin-image.tsx`) cache tracking (`markImageLoaded`) to `useIsomorphicLayoutEffect` so already-cached posters never flash transparent on route switches.

2. **Persistent Application Shell & Audio Playback**
   - `FloatingNav`, mobile bottom navigation dock, `ReelAmbientBackdrop`, `ObsidianAudioEngine` (`<audio data-obsidian-audio="true">`), and `MusicMiniPlayer` stay mounted in `packages/obsidian-web/src/components/providers.tsx`.
   - Non-blocking auth boot (`auth-store.ts`) unlocks cached authenticated routes immediately from persisted credentials while silently revalidating `/api/runtime-config` and `/Users/Me` in the background, alongside a quiet non-flashing `PageLoadingShell` (`auth-guard.tsx`).

3. **Intent & Idle Prefetching + Cache-Seeded Previews**
   - Built `packages/obsidian-web/src/lib/navigation/prefetch.ts` (`canPrefetchData` respecting `Save-Data` and `2g`/`slow-2g` connections, cooldown- and concurrency-bounded `prefetchRouteWithData`, and `useIntentPrefetch` with graceful `QueryClientContext` fallback).
   - Wired intent prefetching across `floating-nav.tsx`, `music-subnav.tsx`, `music-cards.tsx`, `media-card.tsx`, and `external-media-card.tsx`, plus idle warming of core routes (`/`, `/movies`, `/series`, `/music`, `/my-list`, `/search`, `/settings`) inside `NavigationRuntime`.
   - Seeded instant `placeholderData` previews on album, artist, playlist, and external discovery detail pages via `packages/obsidian-web/src/lib/jellyfin/music-cache.ts` (`album/[id]`, `artist/[id]`, `playlists/[id]`, `external-media-detail.tsx`).

4. **Preserved Scroll, Filter, Sort, Tab & Search State + Back/Forward Restoration**
   - Added `packages/obsidian-web/src/store/nav-state-store.ts` storing up to 50 recent route scroll positions plus scoped browse filters (`BrowseLibraryView`), My List tabs/sorts (`app/my-list/page.tsx`), Library Search (`app/search/page.tsx`), Music Search (`app/music/search/page.tsx`), and Command Search queries (`command-search-modal.tsx`), reset cleanly on `switchUser` / `logout`.
   - Added `packages/obsidian-web/src/components/navigation/navigation-runtime.tsx`:
     - Continuous `requestAnimationFrame` scroll tracking plus synchronous click-time scroll capture on outgoing internal link clicks (preventing route-commit scroll resets from overwriting departing scroll positions).
     - Multi-frame `popstate` scroll restoration (`requestAnimationFrame` × 2 + `100ms` fallback) that automatically yields if the user scrolls/touches/presses keys first.
     - Subtle `220ms`-debounced `2px` top progress hairline (`[data-slot="reel-nav-progress"]`), invisible on fast transitions and shown only when slow navigations exceed `220ms`.

---

## 4. Verification Summary (Latest Run After All Edits)

- **TypeScript (`pnpm --filter @obsidian/web check:types`)**: Passed (`0` errors).
- **ESLint (`pnpm --filter @obsidian/web lint`)**: Passed (`0` errors; `2` pre-existing unused-variable warnings in `packages/obsidian-web/e2e/reel-media-pages.spec.ts`).
- **Vitest (`pnpm --filter @obsidian/web test`)**: **21 test files passed (21), 56 tests passed (56)**, including `navigation-seamless.test.ts` (3 tests), `orbit-perf.test.ts` (2 tests), `images.test.ts` (2 tests), and `ui-components.test.tsx` (8 tests).
- **Worker & Production Build**: `pnpm --filter @obsidian/web build:worker` built cleanly (`36` JS modules) and `next build` compiled cleanly (`15/15` static routes plus all dynamic and API routes).
- **Playwright E2E against production build (`4 passed`, `20.7s`)**:
  - `e2e/music.spec.ts:507` (`6.6s`)
  - `e2e/navigation-seamless.spec.ts:247` (`6.2s`): zero document reloads across rapid desktop and mobile route loops, preserved `<header>` and `[data-slot="reel-ambient-backdrop"]` DOM identity, `animationName === 'none'` on `#obsidian-main` and child root, preserved `A–Z` sort filter and mid-page scroll position across `/movies -> /item/... -> Back`, preserved search query across `/search -> / -> Back`, mobile bottom dock navigation with `0` horizontal overflow, slow-network (`1.5 Mbps / 250ms RTT`) resilience, and `0` console/page/hydration errors.
  - `e2e/navigation-seamless.spec.ts:447` (`2.2s`): `<audio data-obsidian-audio="true">` DOM element identity and uninterrupted playback across `Music -> Artist -> Album -> Playlists -> Movies -> Series -> Home`.
  - `e2e/seerr.spec.ts:429` (`4.9s`).
  - Visual screenshot inspection (`packages/obsidian-web/test-results/visual-navigation/mobile-after-rapid-nav.png`) confirmed clean mobile layout, Liquid Glass dock rendering, ambient blooms, and `0` visual clipping/flashes.

---

## 5. Caveats & Recommendations

- **Benchmark Environment Scope**: Desktop/mobile performance and Lighthouse numbers were recorded against local Next.js production builds connected to the live test Jellyfin server under simulated CPU/network throttling (`4×` CPU slowdown and Chromium CDP network shaping); real iOS Safari / Android hardware timings and cellular tail latencies should still be spot-checked directly.
- **Playwright E2E Suite Scope**: Final verification ran the targeted navigation, music, and Seerr suites (`navigation-seamless.spec.ts`, `music.spec.ts`, `seerr.spec.ts`); unrelated concurrent E2E specs (`obsidian.spec.ts`, `orbit.spec.ts`, `reel-components.spec.ts`, `reel-live.spec.ts`, `reel-media-pages.spec.ts`) were not included in this verification run.
- **Client-Memory Navigation State**: `useNavStateStore` intentionally stores scroll and filter states in memory so client transitions and Back/Forward feel instantaneous without bloating `localStorage`; hard browser refreshes start fresh by design.
- **Follow-Up Opportunities**:
  1. Persist sort/filter preferences selectively into URL query parameters (`?sort=az&genre=...`) if deep-link shareability of filtered catalog views is desired later.
  2. Virtualize extremely large single-view grids/lists (>1,000 items loaded in a session) if users scroll deep into huge Jellyfin libraries on low-memory devices.
  3. Add Real User Monitoring (web-vitals reporting endpoint) if deploying behind multiple remote edge hops to track field INP/LCP over time.

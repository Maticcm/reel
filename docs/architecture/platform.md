# Obsidian Architecture

## Technology Stack
- **Application Package:** `@obsidian/web` (`packages/obsidian-web`, license `GPL-3.0-only`)
- **Framework:** Next.js `16.4.6` (App Router, `output: 'standalone'`, `allowedDevOrigins` configured in `next.config.ts`)
- **Runtime:** React `19.3.1`, TypeScript `6.0.3`
- **Styling:** Tailwind CSS `4.3.5` (`@tailwindcss/postcss`, `@theme inline` tokens and `.obsidian-type-*` scale in `src/app/globals.css`)
- **Data Fetching & Cache:** `@tanstack/react-query` `5.108.2` (`src/lib/jellyfin/queries.ts`) with Axios `AbortSignal` cancellation, infinite catalog pagination (`useInfiniteQuery`), and real-time WebSocket cache invalidation
- **Motion, Sequences & Carousels:** `motion` `14.14.0` (`motion/react`), `gsap` `3.15.1` + `@gsap/react` `2.1.2` (`ScrollTrigger` parallax & staggered Hero timeline), `embla-carousel-react` `8.6.0` + `embla-carousel-wheel-gestures` `8.1.0`, unified `radix-ui` `1.8.1`, `lucide-react` `1.77.0`, `class-variance-authority` `0.7.1`, `clsx` `2.1.1`, `tailwind-merge` `3.7.1`
- **State Management:** `zustand` `5.1.0` with pure reactive selectors (`selectActiveServer`, `selectActiveSession`)
- **Jellyfin & Playback Engine:** `@jellyfin/sdk` `1.0.2`, `axios` `1.20.0`, `hls.js` `1.7.3`, `assjs` `0.1.10`, `libpgs` `0.9.0` (with `/workers/libpgs.worker.js`), `blurhash` `2.0.5`, `uuid` `14.0.3`, `dompurify` `3.4.17`

## Application Structure (`packages/obsidian-web/src`)
- **App Router Routes (`src/app/`):**
  - `layout.tsx` & `template.tsx`: Loads variable `Inter` and `JetBrains_Mono` (`--font-inter`, `--font-jetbrains-mono`) via `next/font/google`, configures `viewportFit: 'cover'`, mounts SSR-hydration-safe CSS `.obsidian-page-enter` transitions (`template.tsx`), root skip link, and `<Providers>`.
  - `providers.tsx`: Mounts `QueryClientProvider` (`createObsidianQueryClient()`), `MotionConfig`, `TooltipProvider`, single WebSocket invalidation listener, global shortcuts (`Ctrl+K` / `/`), `FloatingNav`, `CommandSearchModal`, `MediaInfoSheet`, and `ToastViewport`.
  - `api/runtime-config/route.ts`: Force-dynamic route exposing runtime server defaults (`OBSIDIAN_DEV_SERVER_URL`, `OBSIDIAN_DEFAULT_SERVER_URLS`, `OBSIDIAN_ALLOW_SERVER_SELECTION`) with zero hardcoded server URLs in client bundles.
  - `login/page.tsx`: Apple TV-inspired Liquid Glass authentication stage featuring ambient GSAP light motion (`gsap.matchMedia()`), toggleable expandable Server Manager drawer, circular public Profile Selector, and smooth Password / Quick Connect switcher.
  - `page.tsx`: Home discovery view powered by TanStack Query aggregating Continue Watching, Next Up, My List, Recently Added Movies & Series, Because you watched `<Seed>`, deterministic Top Picks for You, and Library folders.
  - `movies/page.tsx`, `series/page.tsx`, `library/[id]/page.tsx`: Shared `BrowseLibraryView` backed by `useInfiniteQuery` + `useQuery` genre filters, memoized `Api` singleton, sticky sort tabs, refined Genre/Refine popovers, unwatched/favorites/4K/decade chips, error retry state, and IntersectionObserver infinite scroll.
  - `item/[id]/page.tsx`: Full cinema details page with backdrop artwork, logo/title, runtime & ends-at clock, technical badges, Play/Resume/My List/Favorite/Watched/Specs actions, season `SpringTabs`, episode cards, chapter cards, cast & crew links, and More Like This carousel.
  - `search/page.tsx`: Live debounced `useQuery` search across Movies, Series, Episodes, Collections, and People (`personId` filtering), removable recent local queries, and genre discovery pills.
  - `my-list/page.tsx`: Synced personal watchlist (`My List`), Favorites, and Continue Watching tabs with sorting and undoable removal.
  - `watch/[id]/page.tsx`: Dedicated full-bleed cinema playback viewport mounting `VideoPlayer` (`src/components/player/video-player.tsx`, `player-timeline.tsx`, `player-menus.tsx`, `player-types.ts`) with full-viewport scroll lock, fullscreen-portal-safe `PopoverContent` (`container` prop in `src/components/ui/popover.tsx`), and `.next-verify/**` ignored cleanly in `eslint.config.mjs`.
  - `settings/page.tsx`: Account/server switching, sign-out confirmation, Liquid Glass fidelity (`high` / `standard` / `reduced`), motion reduction override, card density, bitrate ceiling, skip segment policy, subtitle scale & legibility, and keyboard shortcuts guide.
- **Domain & Playback Layer (`src/lib/jellyfin/`):**
  - `client.ts`: Memoized `createJellyfinApi` instance cache (`clearJellyfinApiCache()`), persistent UUID device ID, Axios 401 unauthorized handler, non-401 Quick Connect capability probe (`GET /QuickConnect/Enabled`), and server probing via System/User/Branding endpoints.
  - `queries.ts`: Centralized TanStack Query client configuration, typed `obsidianQueryKeys`, home/browse/filter/genre fetchers with Axios `signal` cancellation.
  - `playback-profiles/`: Ported HTML5 codec/container/subtitle profile generation (`getDeviceProfile`).
  - `images.ts`, `items.ts`, `time.ts`, `media-badges.ts`: Pure deterministic Jellyfin image/avatar URL builders with BlurHash extraction, `Thumb -> Backdrop -> Primary` wide-card cascade, `.NET` tick conversion, and technical HDR/codec/audio badge parsing.
  - `recommendations.ts`: Deterministic taste profile (`buildTasteProfile`, `buildTopPicks`) computed from played & favorite history without custom server plugins.
  - `socket.ts`: WebSocket client (`ObsidianJellyfinSocket`) handling `ForceKeepAlive`, exponential reconnect backoff, `LibraryChanged`, and `UserDataChanged`.
- **Stores (`src/store/`):**
  - `auth-store.ts` (including pure selectors `selectActiveServer`, `selectActiveSession`), `preferences-store.ts`, `watchlist-store.ts`, `playback-store.ts`, `ui-store.ts`.

## Third-Party UI Library Vetting & GPL-3.0 Compliance
| Library / Ecosystem | Decision | License | Compatibility & Engineering Choice |
|---|---|---|---|
| **shadcn/ui** | Adopted (customized) | MIT | GPL-3.0 compatible. Built on unified `radix-ui` (`1.8.1`), Tailwind CSS v4 tokens, `collisionPadding={16}`, and GPU overlay/popover keyframes. |
| **Embla Carousel** | Adopted | MIT | `embla-carousel-react` + `embla-carousel-wheel-gestures` for 60 FPS free-drag & wheel carousels with reactive edge masks and D-pad focus sync. |
| **TanStack Query** | Adopted | MIT | Standardized async caching, infinite scrolling, deduplication, and request abort signals across all routes. |
| **GSAP & `@gsap/react`** | Adopted selectively | Standard GSAP License | Used for scrubbed desktop Hero parallax (`ScrollTrigger`), staggered editorial entrance, and ambient `/login` stage lighting under `gsap.matchMedia()`. |
| **InteractiveVector Icons (`InteractiveIcon`)** | Custom Motion SVG (with optional Rive `.riv` slot) | GPL-3.0 / Original | Avoided bundling ~567KB proprietary Rive WASM without designer `.riv` binaries; provides crisp Motion SVG vector state-machine transitions with an optional `riveSrc` slot. |
| **Magic UI & Smooth UI** | Adapted selectively | MIT | Adapted MIT `ProgressiveBlur`, `BorderBeam`, `SpringTabs`, `DynamicStatusPill`, and `ContextualIconSwap` (`motion/react`). |
| **Liquid Glass for React** | Custom GPU engine | Original / MIT concepts | Replaced per-frame SVG `feDisplacementMap` with multi-layer GPU blur + specular inset bevels so fixed scrolled headers maintain locked 60 FPS. |
| **React Bits / Aceternity UI** | Rejected (concepts re-implemented cleanly) | Mixed / Freemium | Authored clean GPL-compliant CSS pointer sheen, scroll-condensed `FloatingNav`, and TV 10-foot focus halo without third-party licensing conflicts. |

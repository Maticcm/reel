# Platform Architecture

Reel is a full-stack Next.js 16 + React 19 application located at `packages/obsidian-web`. It keeps media streaming directly between the user's browser and Jellyfin while running recommendation intelligence, encrypted Seerr credential proxying, and runtime administration on the Reel server.

```mermaid
flowchart LR
  Browser["Browser Client<br/>Next.js App Router + React 19"]
  NextServer["Reel Server (Node 24)<br/>API Routes + Updater"]
  SQLite[("ORBIT SQLite WAL<br/>/data/orbit/orbit.sqlite")]
  Worker["ORBIT Worker CLI<br/>dist-worker/workers/cli.js"]
  Jellyfin["Jellyfin Server<br/>Streams, Auth, WebSocket"]
  Seerr["Seerr / Ollama (Optional)"]

  Browser <-->|"Catalog, Images, HLS / Direct Play, WS"| Jellyfin
  Browser <-->|"ORBIT, Seerr Proxy, /api/system/update"| NextServer
  NextServer <-->|"node:sqlite"| SQLite
  Worker <-->|"Advisory Lease"| SQLite
  NextServer -.->|"Verified Admin Proxy / Embeddings"| Seerr
```

## Core Subsystems (`packages/obsidian-web/src`)

### 1. App Router & Seamless Navigation (`app/`, `components/navigation/`, `store/nav-state-store.ts`)
- The shell follows the route that has actually rendered. Navigation, ambient artwork, and the mini-player retain their identity in Cinema and become hidden and inert there. The audio engine stays independent of route rendering.
- The App Router retains the revealed page while essential destination data is prepared. The shell reports pathname and query commits separately, restores browser-history scroll after the destination commits, and applies short motion to browsing and detail route changes. Session loss replaces protected content with a neutral handoff, and sign-in can return viewers to a pending internal destination.

### 2. Jellyfin Data & State Layer (`lib/jellyfin/`, `store/`)
- **`lib/jellyfin/client.ts`**: Memoized `@jellyfin/sdk` API factory, persistent device IDs, unauthorized 401 session recovery, non-intrusive Quick Connect capability probing, and WebSocket (`socket.ts`) cache invalidation.
- **`lib/jellyfin/queries.ts` & `music-queries.ts`**: TanStack Query keys and fetchers with `AbortSignal` propagation and infinite pagination across Movies, Series, Libraries, Search, and Music.
- **`store/`**: Scoped Zustand stores (`auth-store.ts`, `preferences-store.ts`, `watchlist-store.ts`, `playback-store.ts`, `music-player-store.ts`, `nav-state-store.ts`) isolating local storage by active server URL and user ID, syncing preferences to Jellyfin `DisplayPreferences`.

### 3. Cinema Video Player (`components/player/`, `lib/subtitles/`)
- **Playback Strategy (`playback-store.ts`, `playback-profiles/`):** Chooses Direct Play or Direct Stream when compatible, with automatic fallback escalation and HLS streaming via `hls.js`. Supports quality caps, audio track switching, chapter navigation, intro/outro MediaSegments skipping, `Fit` / `Fill` / `Zoom` aspect modes, PiP, MediaSession, and touch/keyboard controls.
- **Reel Captions Engine (`lib/subtitles/`, `reel-caption-stage.tsx`, `reel-caption-display.tsx`, `reel-caption-preview.tsx`):**
  - Parses WebVTT and `.srt` cues into structured formatted tokens (zero unsafe HTML injection), supports `{\an8}` / VTT top placement, `<v>` / dialogue speaker markers (`#00A8E1` left cadence bar), Slovenian & Unicode entities, and timing sync offsets (`-10.0s` to `+10.0s`).
  - Uses `ResizeObserver` and video rect math (`video-bounds.ts`) to scale typography proportionally to displayed video dimensions, avoid letterbox/pillarbox overflow, clear the bottom HUD dock dynamically, and sync frame-accurately via `requestVideoFrameCallback`.
  - **Double-Subtitle Suppression:** Keeps active WebVTT `<track>` elements in `mode = 'hidden'` with CSS `::cue` opacity suppression, disables `hls.js` native cue rendering (`renderTextTracksNatively: false`, `subtitleDisplay = false`, `subtitleTrack = -1`), deduplicates overlapping cues, and cleans ASS (`assjs`) / PGS (`libpgs`) overlays on switch (falling back to native styled `::cue` only during iOS `webkitbeginfullscreen`).

### 4. Music Player (`components/music/`, `store/music-player-store.ts`)
- Dedicated music library views (`/music`, albums, artists, playlists, favorites, genre exploration, music search).
- Shared audio engine supports configurable crossfade, repeat/shuffle modes, live queue reordering, and full-screen Now Playing overlay without interrupting playback during navigation.

### 5. Runtime Update & Operations APIs (`app/api/`, `lib/system/`)
- `GET /api/runtime-config`: Exposes runtime Jellyfin defaults (`REEL_DEFAULT_SERVER_URLS`, `REEL_ALLOW_SERVER_SELECTION`) plus current build version and commit SHA without hardcoding URLs in client bundles.
- `GET` / `POST /api/system/update`: Admin-only GitHub release/commit inspection and automated update execution (`webhook`, `git-local`, or `manual`).

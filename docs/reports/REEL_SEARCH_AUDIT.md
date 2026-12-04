# Reel search redesign

Implemented 23 November 2026 in `packages/obsidian-web`.

## Experience

The search page and the Ctrl/Cmd+K dialog now share the same search engine and cache. The page uses Reel's existing colors, typography, glass controls, persistent navigation and music player. It has a large search field, separate media-type chips, real genre/year filters, favorites, a top match and responsive artwork. Artists use round portraits, music uses square covers and episodes use landscape images.

Autocomplete supports Up/Down, Enter, Escape, pointer selection and a valid `aria-activedescendant`. Composition input waits until composition ends. Native search input semantics, 16px minimum mobile text, touch targets, safe-area spacing and reduced-motion behavior are preserved. Suggestions stay within the workspace and do not cover filters. A delayed blur collapse lets a receiving filter finish its pointer click before layout moves.

No route animation, full reload or result skeleton was added. Previous results remain visible while another query resolves. Search terms and filters are written into the URL with native history integration; refresh, Back and opening a new query from quick search preserve the shell.

## Data, ranking and performance

- Search covers movies, series, seasons, episodes, artists, albums, tracks and playlists. Every Jellyfin request carries the active user's ID and authenticated API instance. Results explicitly denied by `PlayAccess` are excluded.
- Requests debounce for 180ms, pass TanStack Query's cancellation signal into Axios and deduplicate concurrent consumers. Page and quick search use identical keys. Keys include server, user, term and all filters; previous data is never carried across user/server boundaries.
- Search pages contain at most 60 items per source. Artists use Jellyfin's dedicated artist endpoint independently of other local media. Both sources support explicit pagination. There is no full-library download, per-result metadata fetch or media-stream payload in search.
- Search stays fresh for two minutes and inactive entries expire after ten minutes. Genre/year metadata is cached for ten minutes; ORBIT preferences for five minutes. Focus does not refetch every search.
- Exact title or original-title matches rank first, followed by prefixes, word matches, substrings, token prefixes and fuzzy matches. Favorite, play-count, rating and enabled ORBIT genre signals together contribute fewer than 20 points; title tiers are 100 points apart. Personalization cannot overtake a stronger text match.
- When the first page has zero direct matches, one extra request retrieves at most 60 candidates using a two-to-four-character prefix of the longest query token. Edit distance and token matching remove unrelated candidates. Direct matches never wait for this optional fallback.
- Recent searches are stored separately for each server/user, with eight entries maximum. Only submitting a term or opening a result records it; debounced typing fragments are not saved. History can be cleared or individually removed, and unavailable browser storage is harmless.
- Empty-query discovery uses twelve genuinely highly rated movies/series from the current user's library. It is labeled “Highly rated,” not fabricated trending content.
- Genre and year values come from Jellyfin's dedicated APIs. Live testing showed that the legacy filter endpoint returned empty lists for the test account; the redesign does not depend on it. Favorite, person, media type, genre and year filters are sent to Jellyfin rather than applied to a truncated local catalog.

## Seerr

External search is explicitly opt-in and independent of local requests. A new authenticated, rate-limited read endpoint uses Seerr's [documented title search API](https://docs.seerr.dev/api/search-for-movies-tv-shows-or-people/). It returns movies and series only, keeps the configured API key on the server and never creates a request when searching.

External cards show truthful availability or “View details” when requesting is not permitted. Requesting continues through the existing detail/confirmation flow and its server-side authorization. External results support title and movie/series filters; unsupported local metadata filters display an explanation instead of misleading results. Accessible local TMDB IDs are deduplicated using the current user's ORBIT index and returned local metadata. A title accessible to another account never yields that account's Jellyfin item ID.

## Reliability and limits

Network errors offer retry while keeping the search workspace available. Expired Jellyfin sessions use the existing session-clear/sign-in recovery. Optional artist, preference, facet or Seerr failures cannot prevent video results from appearing. No playback was started and no Seerr title requests were submitted during live search verification.

Fuzzy search is deliberately bounded. It can recover examples such as `Moanna` and `Interstelar`, but it is not a global spell checker: early-prefix errors, very short misspellings, or candidates beyond the bounded prefix response may not be found. Original titles can be ranked when Jellyfin returns them; Reel cannot search metadata the server has not indexed. Server response time still determines uncached network latency. Distinct Jellyfin IDs remain distinct even when two library copies have the same title.

## Validation

- TypeScript: `tsc --noEmit` passed.
- ESLint: passed without warnings or errors.
- Production build: `next build` passed using the isolated `.next-search-build` output.
- Unit suite: 26 files, 84 tests passed. Added coverage for ranking guarantees, alternate titles, permission filtering, music routes, bounded fallback, request signals and Seerr user isolation/read-only search.
- Existing music, application, ORBIT and Seerr integration flows: five Playwright tests passed, including persistent cross-route music playback.
- Search Playwright suite: twelve fixture checks and three live checks passed across Chromium, Firefox and WebKit. Covers ranking, every media type, real filters, typo fallback, retry, debouncing/shared cache, keyboard suggestions, history, independent Seerr results, pagination, composition input, URL restoration, expired sessions, axe checks and 320/390/844/1440px layouts. The live flow enters search through Reel's quick-search dialog and client navigation; it does not force a document reload while home requests are starting.
- Live `test` profile: exact `Moana 2`, partial `Moa`, typo `Moanna`, series `ted`, movie/episode type filters, year 2024, Adventure genre, keyboard selection and mobile layout verified. The account returned artists, albums, tracks and 57 seasons; it had zero visible playlists. Playlist search/navigation and Seerr behavior were verified with fixtures.

Screenshots are generated locally under `packages/obsidian-web/test-results/`: `search-live-desktop.png`, `search-live-mobile.png`, and fixture captures `search-320.png`, `search-390.png`, `search-844.png`, `search-1440.png`. Generated test artifacts and isolated builds are ignored by Git.

To rerun the dedicated suite, start the application, set `OBSIDIAN_E2E_URL` to its URL, then run `playwright test --config=playwright.search.config.ts`. Set `REEL_LIVE_SERVER_URL` to enable the live test account checks; otherwise those three cases skip. Live traces are disabled so authentication payloads are not retained.

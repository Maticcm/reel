# Reel engineering verification report

**Review date** December 4, 2026

**Repository** `Maticcm/reel`, branch `main`

**Environment** Windows, Node 24.13.0, pnpm 12.15.0, Playwright, Next.js development server and standalone production server. The integration suites used isolated local fixtures and temporary SQLite databases.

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
| `pnpm lint`, `pnpm check:types`, `pnpm test` | Passed. Vitest finished with 123 passing tests in 34 files. |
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

**Verdict.** The verified standalone build is suitable for a controlled self-hosted rollout. Production sign-off remains conditional on live Jellyfin and Seerr checks and the operator's Docker, proxy, and update configuration.

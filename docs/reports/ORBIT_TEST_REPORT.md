# ORBIT Test & Verification Report

This report summarizes verified tests executed across Project ORBIT (`@obsidian/web`, Node `v24.13.0`, SQLite WAL via `node:sqlite`).

## 1. Automated Unit & Integration Tests (`pnpm --filter @obsidian/web test`)

All **12 Vitest test files / 23 tests** passed, including three ORBIT-specific suites:

| Suite | Tests | Scope Verified |
| --- | --- | --- |
| `src/orbit/tests/orbit-core.test.ts` | 4 | L2 normalization; neutral `0.62` Bayesian quality prior for unrated titles; exponential decay; cross-genre semantic theme matching & IDF dampening; logarithmic series episode cap; technical error & autoplay preview exclusion; candidate generation, hybrid ranking, MMR collection cap (`<= 2`), evidence explanations, and non-empty cold-start shelves |
| `src/orbit/tests/orbit-storage-security.test.ts` | 2 | SSRF cloud-metadata blocking; media ID path-traversal rejection; `/Users/Me` auth verification; strict Alice vs. Bob catalog isolation (`404` on restricted `similar` & `explain`); immediate `not_interested` cache invalidation; event deduplication; `detailedTrackingEnabled` privacy toggle; background worker pass (`usersProcessed = 2`); `resetUserProfile` & `deleteUserHistory` |
| `src/orbit/tests/orbit-evaluation.test.ts` | 2 | QDR attribution excluding autoplay previews & playback errors; leak-free chronological train/holdout evaluation against 4 baselines on 250 synthetic items; warm API latency assertion (`p50 < 100ms`, `p95 < 300ms`) |

## 2. Production Build & Standalone Worker

- `pnpm --filter @obsidian/web check:types`: `0` TypeScript errors.
- `pnpm --filter @obsidian/web lint`: `0` ESLint errors/warnings.
- `pnpm --filter @obsidian/web build:worker`: Compiles `26` standalone ESM JS modules cleanly into `dist-worker/`.
- `OBSIDIAN_DIST_DIR=.next-verify pnpm --filter @obsidian/web build`: Production Next.js build completed cleanly across all 19 routes.

## 3. End-to-End Browser Verification (`pnpm --filter @obsidian/web test:e2e`)

Executed against the production `.next-verify` server on port `3001` (**3 passed**):
- `e2e/obsidian.spec.ts` (2 tests): Live runtime-config check + core Obsidian library/UI suite.
- `e2e/orbit.spec.ts` (1 multi-user E2E test):
  1. Login as **Alice** -> verified `"Top Picks for You"`, `"Because You Watched Solaris Echo"`, and evidence-grounded explanations.
  2. Triggered card **Like** feedback on *Chrono Paradox* -> verified toast confirmation and persistence.
  3. Opened Details -> verified `"More Like This"` -> navigated to `/watch/cand-sci-1` and dispatched playback progress event.
  4. Returned Home and clicked **Not Interested** on *Orbital Silence* -> verified immediate removal from all ORBIT shelves and persistence across reload.
  5. Visited `/settings` -> verified ORBIT telemetry summary and **Reset learned preferences** cold-start reset.
  6. Switched profile to restricted user **Bob** -> verified admin-only *Classified Admin Archive* never appeared and direct API calls to `/api/recommendations/explain/alice-secret-film` and `/similar/alice-secret-film` returned HTTP `404`.
  7. Visual screenshots (`orbit-home-desktop.png`, `orbit-home-mobile.png`, `orbit-settings-desktop.png`) inspected with zero overlapping text, clipping, or horizontal overflow.
  8. Asserted `0` React hydration errors, `0` console errors, and `0` uncaught page errors.

## 4. Live Jellyfin Runtime Check (Configured Test Server, Non-Admin Account)

- Verified React 19 hydration fix (`suppressHydrationWarning` on `<html>` and `<body>`) under simulated browser attribute injection (`__gcrremoteframetoken`) across `/login`, `/`, `/movies`, `/series`, `/my-list`, `/search`, `/settings`, and `/item/...` -> **`0` hydration errors, `0` console errors, `0` page errors**.
- Catalog sync indexed **`152`** accessible Movie/Series titles and generated **`152`** `orbit-local-semantic-v1` embeddings.
- Measured **20** consecutive warm calls to `GET /api/recommendations`: **`p50 = 7.36ms`**, **`p95 = 9.49ms`**.

> See [OBSIDIAN_TEST_REPORT.md](file:///d:/Projects/Jellyfin%20Obsidian%20Frontend/OBSIDIAN_TEST_REPORT.md) for the subsequent end-to-end platform test report covering Obsidian Core, ORBIT, opt-in Seerr integration, Obsidian Music, video playback, security, and 6 responsive viewports.

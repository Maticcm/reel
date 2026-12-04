# ORBIT Evaluation & Quality Measurement

ORBIT pairs online outcome tracking with a leak-free chronological offline benchmark in `src/orbit/learning/evaluation.ts`.

## 1. Online Metrics & Qualified Discovery Rate (QDR)

Online quality is tracked continuously in `orbit_recommendation_impressions` and `orbit_user_events`:

- **Qualified Discovery Rate (QDR)**: Fraction of attributed shelf impressions (`>= 50%` card visibility for `>= 1000ms` via IntersectionObserver) that convert into a **qualified play**:
  - `playback_complete` or `rewatch` (excluding technical errors & autoplay previews), OR
  - `playback_progress` with `positionSec >= 600` (10+ minutes watched) or `positionSec / durationSec >= 0.25` (for short items `<= 20 min`, requires `>= 50%` completion).
- **Click-Through Rate (CTR)** & **Recommendation-to-Play Conversion**: `clicked / impressions` and `played / impressions`.
- **Feedback Balance**: `positiveFeedbackRate` vs `negativeFeedbackRate`.
- **Intra-List Diversity (ILD)**: Average pairwise structured cosine distance (`1 - sim`) across Top Picks items.
- **Catalog Coverage & Repeat Fatigue**: Share of accessible catalog surfaced (`allShownIds / catalogSize`) and items shown `>= 3` times with zero clicks.
- **Warm API Latency**: Ring-buffer `p50Ms` and `p95Ms` measured on `getHomeRecommendations`.

## 2. Offline Chronological Evaluation & Baselines

`evaluateOfflineChronological` masks the user's most recent `30%` of chronologically ordered positive interactions as a holdout set (reconstructing features, user vectors, events, and feedback strictly prior to the split timestamp to prevent future leakage) and compares 5 rankers over top-10 predictions:

1. `orbit_hybrid` (6-generator hybrid score + MMR `lambda = 0.75`)
2. `recently_added` (`DateCreated DESC`)
3. `metadata_similarity` (pure structured TF-IDF cosine)
4. `simple_genre` (binary train-genre overlap count)
5. `confidence_rating` (Bayesian quality prior)

## 3. Observed Benchmark & Live Latency Results

### Live Connected Jellyfin Verification (`ORBIT_TEST_REPORT` Session)
- **Catalog synced**: `152` accessible items (`152` indexed, `152` locally embedded with `orbit-local-semantic-v1`).
- **Warm `/api/recommendations` latency** (`20` consecutive authenticated calls): **`p50 = 7.36ms`**, **`p95 = 9.49ms`** (target SLA `< 300ms`).

### Synthetic 250-Item Chronological Benchmark (`scratch/print-bench.mjs` / `orbit-evaluation.test.ts`)
- **Dataset**: 250 synthetic items across 5 genre clusters, simulated historical Sci-Fi/Thriller preference (`holdoutCount = 3`), warm latency check over 30 calls (`p95 < 300ms`, `p50 < 100ms` asserted in `orbit-evaluation.test.ts`).
- **Observed Baseline Diversity (ILD@10)**:
  - `orbit_hybrid` + MMR: **`0.865`**
  - `recently_added`: **`0.937`**
  - `confidence_rating`: **`0.553`**
  - `simple_genre`: **`0.514`**
  - `metadata_similarity`: **`0.377`**
- **Honest Benchmark Caveat**: On the small `holdoutCount = 3` slice of that synthetic fixture, `simple_genre` achieved higher recall (`1.0`) purely because its un-scored tie-breaker among equal-genre-overlap items matched the sequential fixture creation index, whereas `orbit_hybrid` intentionally applied recency weighting and MMR diversity across clusters. Accurate evaluation of personalization lift in production should combine online QDR (`orbit_recommendation_impressions`) with larger longitudinal real-user watch timelines rather than relying solely on synthetic holdout recall.

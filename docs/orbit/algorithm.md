# ORBIT Recommendation Algorithm

ORBIT implements a six-stage content-and-behavior hybrid pipeline (`orbit-hybrid-v1.0.0`) designed for homelab catalogs without requiring external training clusters or cloud LLMs.

## 1. Item Feature & Semantic Representations

1. **Structured Sparse TF-IDF Vectors** (`src/orbit/features/structured.ts`):
   - Extracts typed tokens across `genre` (1.50), `director` (1.65), `collection` (1.40), `tag` (1.10), `cast` (0.90), `studio` (0.75), `era` decade bucket (0.55), `type` (0.45), and `runtime` bucket (0.35).
   - Smooth bounded corpus IDF (`[0.55, 2.4]`) dampens high-frequency tags/genres (e.g., `Drama`) so specific creative and stylistic signals carry higher discriminative weight.
2. **CPU-Native Semantic Embeddings** (`src/orbit/features/semantic.ts`):
   - Default model `orbit-local-semantic-v1` generates L2-normalized **128-dimensional** dense vectors:
     - Dimensions `0..31`: Weighted narrative & thematic concepts (e.g., *Isolation & Confinement*, *Time & Reality Manipulation*, *Psychological Tension*, *Political Intrigue & Conspiracy*) supporting multilingual stems.
     - Dimensions `32..127`: Signed feature hashing over title/tag/overview unigrams, bigrams, and 4-character prefixes.
   - Embeddings are persisted keyed by `content_hash` so unchanged items are never recomputed. Optional `ollama` HTTP embedding generation is available via `ORBIT_SEMANTIC_PROVIDER=ollama` inside the background worker.

## 2. Multi-Horizon User Taste Modeling

`buildUserProfileSnapshot` (`src/orbit/profiles/taste-model.ts`) builds four normalized sparse vectors plus long-term and recent dense embeddings:

- **Long-Term Taste Vector**: Exponential decay with `180`-day half-life across favorites, likes, completions, rewatches, and library watch states. Series episode completions use a logarithmic cap (`min(2.6, 0.7 + 0.85 * ln(1 + completedEpisodes))`) so long-running sitcoms cannot overwhelm movie/series variety.
- **Recent Taste Vector**: Exponential decay with `21`-day half-life capturing emerging shifts in interest.
- **Session Context Vector**: Events within a `2`-hour window plus active search terms, genre filters, and media type preferences (kept isolated from the persistent long-term vector).
- **Negative Preference Vector**: Separate representation built from `dislike` (`2.4`), `not_interested` (`1.7`), Jellyfin negative `Likes`, explicit disliked seeds, and repeated multi-session early abandons (`< 8%` progress across `>= 2` distinct sessions).
- **Noise Guards**: `playback_error` events, records flagged `technicalError: true`, and `autoplay_preview` events are strictly excluded from both positive and negative preference updates.

### Confidence Estimation

`estimatePreferenceConfidence` (`src/orbit/profiles/confidence.ts`) scores profile maturity in `[0, 1]` using capped per-title weights (`<= 1.0` per item so rewatching one title 50 times stays bounded), unique interacted titles, signal recency (`45`-day tau), positive signal ratio, genre breadth, and metadata completeness:
- `cold_start`: `< 0.18`
- `emerging`: `0.18 - 0.439`
- `established`: `0.44 - 0.719`
- `strong`: `>= 0.72`

## 3. Six-Channel Candidate Generation

`generateCandidates` (`src/orbit/candidates/generators.ts`) excludes already-played items and explicit `not_interested` / `hide` / `dislike` feedback, then draws candidates from:
1. **`taste`**: Top unwatched matches against the long-term profile (or Bayesian quality prior during cold start).
2. **`similarity`**: Closest semantic + structured neighbors to up to 3 top liked/watched seed items (`similarity >= 0.14`).
3. **`recent`**: Matches to recent (`21d`) and active session (`2h`) vectors.
4. **`freshness`**: Recently added library items (`DateCreated`) weighted `0.60 * freshness + 0.40 * profileFit`.
5. **`hidden_gems`**: Under-exposed library titles (`1 / (1 + exposures + 2 * playCount)`) with Bayesian quality `>= 0.58`.
6. **`exploration`**: Cross-genre semantic bridges outside the user's top 2 dominant genres (`exposures < 3`).

## 4. Hybrid Scoring, Penalties & Cold-Start Gain

`scoreCandidateHybrid` (`src/orbit/ranking/hybrid-ranker.ts`) computes:

$$\text{rawScore} = 0.35(\text{taste} \cdot g) + 0.25(\text{likedSim} \cdot g) + 0.15 \cdot \text{context} + 0.10 \cdot \text{qualityPrior} + 0.10 \cdot \text{novelty} + 0.05 \cdot \text{freshness} - \text{penalties}$$

Where:
- `qualityPrior` uses a Bayesian shrinkage prior (defaulting missing ratings neutrally to `0.62` rather than penalizing unrated homelab entries).
- `g = 0.45 + 0.55 * confidence` scales personalization dominance smoothly during cold start.
- `penalties` incorporate explicit dislike/not-interested (`0.85`), negative vector similarity above `0.38`, `>= 2` ignored impressions, and `>= 4` repeated exposures.

## 5. MMR Diversity & Controlled Exploration

`rerankWithMmr` (`src/orbit/ranking/diversity.ts`) greedily selects items maximizing:

$$\text{MMR}(i) = \lambda \cdot \text{rawScore}(i) - (1 - \lambda) \cdot \max_{j \in S} \text{sim}(i, j), \quad \lambda = 0.75$$

Enforced hard caps limit consecutive concentration to `maxPerCollection = 2` and `maxPerPrimaryGenre = 5` (relaxed only if sparse). `assembleOrbitShelves` (`src/orbit/ranking/shelves.ts`) deduplicates primary items across shelves, injects controlled exploration (`explorationRatio` defaulting to `0.12`, user-configurable in `[0, 0.35]`), attaches strictly evidence-grounded explanations (`buildEvidenceExplanation`), and builds up to **8 non-empty shelves**:
1. `top_picks` (*Top Picks for You*)
2. `because_you_watched` (*Because You Watched \<Seed\>*)
3. `your_kind_of_movies` (*Your Kind of Movies*)
4. `recently_into` (*Recently Into \<Genre\>*)
5. `hidden_gems` (*Hidden Gems*)
6. `explore_something_different` (*Explore Something Different*)
7. `new_for_you` (*New for You*)
8. `worth_rewatching` (*Worth Rewatching* — strictly isolated from unwatched discovery shelves)

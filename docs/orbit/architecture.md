# ORBIT Architecture

**ORBIT** (**O**bsidian **R**ecommendation & **B**ehavioral **I**ntelligence **T**echnology) is a self-hosted, multi-stage hybrid recommendation engine built into **Reel** (`@obsidian/web`, `packages/obsidian-web`). It operates entirely inside Reel's Node.js runtime with persistent SQLite storage (`node:sqlite`), requiring no external cloud recommendation services or SaaS telemetry.

## System Topology

```
+-----------------------+       HTTPS / Bearer Token      +-------------------------------+
|    Reel Next.js UI    | ------------------------------> |  /api/recommendations/*       |
|  - Home shelves       |   X-Obsidian-Server header      |  (App Router, Node runtime)   |
|  - Card feedback      |                                 +---------------+---------------+
|  - Item detail & Play |                                                 |
|  - Settings / Privacy |                                                 v
+-----------------------+                                 +-------------------------------+
                                                          |   Jellyfin /Users/Me Auth     |
                                                          |   & Permission Policy Hash    |
                                                          +---------------+---------------+
                                                                          |
                                                                          v
+-----------------------+       Shared SQLite WAL         +-------------------------------+
|  Standalone Worker    | <-----------------------------> |      OrbitService Pipeline    |
|  dist-worker/workers  |       (advisory leases)         |  - Sync -> Features -> Embed  |
|  /cli.js              |                                 |  - Profile -> Candidates      |
+-----------------------+                                 |  - Hybrid Ranker -> MMR       |
                                                          |  - Explanations -> Shelves    |
                                                          +---------------+---------------+
                                                                          |
                                                          +---------------v---------------+
                                                          |   In-Process Warm LRU Cache   |
                                                          |   + SQLite Recommendation Cache|
                                                          +-------------------------------+
```

## Module Layout (`packages/obsidian-web/src/orbit/`)

- **`core/`** (`config.ts`, `types.ts`, `normalization.ts`, `similarity.ts`, `utilities.ts`)
  Ranking weights (`orbit-hybrid-v1.0.0`), L2 normalization, Bayesian quality priors, exponential temporal decay, multi-signal item similarity, SSRF server URL validation, and sliding-window rate limiting.
- **`storage/`** (`db.ts`, `migrations.ts`, `repositories.ts`)
  Versioned SQLite schema using Node 24's built-in `node:sqlite` (`DatabaseSync` with WAL mode, `busy_timeout = 5000`, foreign keys enabled). All user data is partitioned by `(server_key, user_id)`.
- **`ingestion/`** (`jellyfin-auth.ts`, `jellyfin-sync.ts`, `events.ts`)
  Server-side verification against Jellyfin `/Users/Me` (never trusting client-supplied `userId`), paginated `Movie` and `Series` library ingestion, episode-to-parent-series rollup, and validated/deduplicated interaction event ingestion with technical error and autoplay preview guards.
- **`features/`** (`metadata.ts`, `structured.ts`, `semantic.ts`)
  Field normalization, smooth corpus IDF and TF-IDF structured vectors, and deterministic CPU-native 128-dimensional local semantic embeddings (`orbit-local-semantic-v1`) with optional Ollama embedding endpoint support (`ORBIT_SEMANTIC_PROVIDER=ollama`).
- **`profiles/`** (`taste-model.ts`, `confidence.ts`)
  Multi-horizon user taste representation (long-term 180-day half-life, recent 21-day half-life, 2-hour session context, separate negative vector) and bounded confidence estimator (`cold_start`, `emerging`, `established`, `strong`).
- **`candidates/`** (`generators.ts`)
  Six candidate generators (`taste`, `similarity`, `recent`, `freshness`, `hidden_gems`, `exploration`) plus an opt-in `CollaborativeCandidateProvider` extension interface (disabled by default).
- **`ranking/`** (`hybrid-ranker.ts`, `diversity.ts`, `explanations.ts`, `shelves.ts`)
  Multi-signal hybrid scoring formula, penalty model, Maximal Marginal Relevance (`lambda = 0.75`) re-ranking with collection and primary-genre caps, strictly evidence-grounded explanations, and 8 separate discovery/rewatch shelves.
- **`learning/`** (`pipeline.ts`, `evaluation.ts`)
  Orchestrates `OrbitService`, Qualified Discovery Rate (QDR) online tracking, latency ring summaries, and leak-free chronological train/holdout evaluation against 4 baselines.
- **`cache/` & `workers/`** (`memory-cache.ts`, `scheduler.ts`, `cli.ts`)
  In-process LRU cache for single-digit-millisecond warm reads and a standalone worker loop with advisory sync leases, retention cleanup, incremental embeddings, profile snapshots, and offline evaluation refreshes.
- **`client/`** (`orbit-client.ts`)
  Browser client helper sending auth headers, IntersectionObserver viewability impressions (`>= 50%` visible for `>= 1000ms`), and debounced event batches with 45-minute playback attribution.
- **`seerr/`** (`client.ts`, `crypto.ts`, `discovery.ts`, `service.ts`, `types.ts`)
  Optional, **disabled-by-default** Seerr external discovery and request module. Encrypts Seerr API keys server-side with AES-256-GCM, deduplicates external TMDB/TVDB candidates against the user's accessible Jellyfin library, ranks unavailable titles using ORBIT's hybrid profile + MMR diversity, enforces administrator-configured request policies (`mapped_user_only` vs `admin_managed_proxy`), and reconciles availability when Jellyfin imports requested content.
- **`music/`** (`types.ts`, `repository.ts`, `sync.ts`, `ranker.ts`, `service.ts`)
  Isolated ORBIT Music recommendation domain (`domain: 'music'`). Maintains dedicated SQLite feature/event/profile tables separate from video (`Movie`/`Series`) profiles, never queries Seerr, and serves personalized artist-diversified music shelves across `Audio`, `MusicAlbum`, and `MusicArtist` items.

## Explicit Design Boundaries & Extension Points

- **No Direct Jellyfin DB Access**: ORBIT communicates strictly via supported Jellyfin HTTP endpoints (`Authorization: MediaBrowser ..., Token="..."` and `X-Emby-Token`).
- **Extension Interfaces**: `CollaborativeCandidateProvider`, `LearningToRankModel`, and `ContextualBanditPolicy` are typed extension hooks ready for future optional providers without coupling default homelab operation to extra dependencies.
- **Permission Safety**: Recommendations, "More Like This", and explanation endpoints check `orbit_user_accessible_items` (rebuilt per user from Jellyfin) and `policy_hash` before returning any item.

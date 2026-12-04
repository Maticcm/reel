# ORBIT Recommendations & Seerr Integration

**ORBIT** is Reel's self-hosted, privacy-preserving hybrid recommendation engine running inside the Next.js Node 24 server using built-in `node:sqlite`.

---

## Recommendation Architecture

### Hybrid Ranking Signals (`src/orbit/core/config.ts`)
ORBIT (`orbit-hybrid-v1.0.0`) blends six weighted relevance signals alongside penalty controls and Maximal Marginal Relevance (MMR) re-ranking (`lambda = 0.75`):

- **Taste similarity (`0.35`) & Liked content similarity (`0.25`)** built from play counts, completion ratios (qualified plays `>= 600s` or `>= 25%` progress), favorites, ratings, and taste seeds with long-term (`180d`) and recent (`21d`) exponential decay half-lives.
- **Contextual relevance (`0.15`)**, **Quality prior (`0.10`)**, **Novelty (`0.10`)**, and **Freshness (`0.05`)**.
- **Anti-fatigue penalties** for explicit dislikes (`0.85`), repeated franchises (`0.08`), genre clustering (`0.06`), ignored impressions (`0.07`), and excess exposure (`0.05`).
- Configurable **exploration ratio** (default `12%`) and **offline evaluation** (`Recall@10`, `NDCG@10`, intra-list diversity) inspectable in **Settings → Administration**.

### Storage & Concurrency (`src/orbit/storage/`)
- Backed by SQLite in **WAL mode** (`ORBIT_DB_PATH`, defaulting to `.orbit-data/orbit.sqlite` or `/data/orbit/orbit.sqlite` in Docker).
- All catalog features, embeddings, accessible user state, events, and preferences are strictly partitioned by `server_key` and `user_id` so multi-user and multi-server instances stay isolated.
- Versioned migrations manage schema evolution cleanly across upgrades.

### Companion Background Worker (`dist-worker/workers/cli.js`)
For large libraries, the companion worker performs background catalog feature enrichment, retention purges (`retentionDays`), semantic vector generation, and offline evaluations using advisory SQLite leases so it never blocks interactive web traffic.

```bash
# Build worker bundle
pnpm build:worker

# Execute one maintenance pass and exit
node packages/obsidian-web/dist-worker/workers/cli.js --once

# Run continuous background scheduler
pnpm orbit:worker
```

---

## Semantic Providers

Configured via `ORBIT_SEMANTIC_PROVIDER`:

| Value | Behavior |
| --- | --- |
| `local-hybrid` (default) | Zero-dependency CPU-native 128-dim semantic embeddings (`orbit-local-semantic-v1`). |
| `ollama` | Calls your configured Ollama instance (`ORBIT_EMBEDDING_ENDPOINT`, `ORBIT_EMBEDDING_MODEL`). |
| `transformers` | Local transformer embedding pipeline when configured. |
| `disabled` | Relies exclusively on structured metadata & behavioral collaborative signals. |

---

## API Endpoints

Every recommendation endpoint validates the user's Jellyfin token and server URL via `verifyJellyfinRequestAuth` and enforces sliding-window per-user rate limits:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/recommendations` | Personalized home shelves (with optional `?refresh=1`, `?genre=`, `?search=`). |
| `GET /api/recommendations/similar/[id]` | Item-to-item hybrid similarity recommendations. |
| `GET /api/recommendations/explain/[id]` | Human-readable score breakdown & factor attribution. |
| `POST /api/recommendations/events` | Records playback, click, impression, and dismissal attribution. |
| `POST /api/recommendations/feedback` | Explicit like/dislike/seed signals. |
| `GET / POST / DELETE /api/recommendations/preferences` | Personalization opt-in, detailed tracking toggle, exploration slider, and retention cleanup. |
| `GET /api/recommendations/status` | Admin index counts, latency percentiles (`p50` / `p95`), CTR, and optional baseline evaluation. |
| `GET /api/recommendations/music` (+ `events` / `feedback`) | Dedicated ORBIT music shelf ranking and feedback loop. |

---

## Seerr Integration (`src/orbit/seerr/`)

Use the final Jellyfin and Seerr base URLs, including any base paths. ORBIT requires direct responses to requests carrying credentials.

Administrators can connect a self-hosted **Seerr** (Overseerr / Jellyseerr) instance under **Settings → Administration**:

- **Credential Encryption (`seerr/crypto.ts`):** Seerr API keys are encrypted at rest with **AES-256-GCM** using a key derived from `ORBIT_SECRET_KEY` (or an auto-generated `0600` `.orbit-secret.key` beside the SQLite DB). Credentials are never returned to the browser.
- **Discovery & Requests:** Users can browse external recommendations (`/discover/[mediaType]/[tmdbId]`) and submit requests subject to admin request policies (`admin_managed_proxy` vs `mapped_user_only`, plus daily auto-request quotas).
- **Seerr API Routes:** `/api/orbit/seerr/config`, `/test`, `/status`, `/search`, `/title/[mediaType]/[tmdbId]`, `/request`, and `/requests`.

# ORBIT Data Model

ORBIT stores all state in a normalized SQLite database (`ORBIT_DB_PATH`, defaulting to `.orbit-data/orbit.sqlite` locally and `/data/orbit/orbit.sqlite` in Docker), opened via Node 24's built-in `node:sqlite` (`DatabaseSync`) with `WAL` journal mode, `synchronous = NORMAL`, `foreign_keys = ON`, and `busy_timeout = 5000`.

Schema versioning is tracked in `orbit_schema_migrations` (`packages/obsidian-web/src/orbit/storage/migrations.ts`).

## Tables

| Table | Primary Key | Purpose & Isolation Scope |
| --- | --- | --- |
| `orbit_schema_migrations` | `version` | Applied schema migration ledger |
| `orbit_model_versions` | `model_version` | Active ranking model configuration (`orbit-hybrid-v1.0.0`, feature version `orbit-features-v1.0.0`, JSON hyper-parameters) |
| `orbit_media_features` | `(server_key, item_id)` | Normalized Jellyfin `Movie`/`Series` metadata (genres, tags, directors, cast, studios, collection, year, runtime, ratings, `content_hash`, soft delete flag) |
| `orbit_media_embeddings` | `(server_key, item_id, model_version)` | Cached dense semantic embedding vectors (`dimensions = 128` for `orbit-local-semantic-v1`), invalidated only when `content_hash` changes |
| `orbit_user_accessible_items` | `(server_key, user_id, item_id)` | Per-user permission snapshot & Jellyfin state (`played`, `is_favorite`, `likes`, `play_count`, `last_played_ms`, `completed_episode_count`, `in_progress_episode_count`) |
| `orbit_user_events` | `(server_key, user_id, event_id)` | Validated behavioral events (`impression`, `click`, `details_open`, `playback_start`, `playback_progress`, `playback_complete`, `rewatch`, feedback, `search_query`, etc.) |
| `orbit_user_preferences` | `(server_key, user_id)` | User privacy & discovery controls (`personalizationEnabled`, `detailedTrackingEnabled`, `explorationRatio`, `retentionDays`, onboarding seeds) |
| `orbit_user_profiles` | `(server_key, user_id)` | Serialized multi-horizon taste snapshot (`longTermVector`, `recentVector`, `sessionVector`, `negativeVector`, dense embeddings, `confidence`) |
| `orbit_user_feedback` | `(server_key, user_id, item_id)` | Explicit feedback (`like`, `dislike`, `not_interested`, `hide`) |
| `orbit_recommendation_cache` | `(server_key, user_id, cache_key)` | Persistent warm payload keyed by `(model_version, policy_hash, expires_at)` |
| `orbit_recommendation_impressions` | `(server_key, user_id, impression_id)` | Attribution ledger joining shelf impressions with `clicked`, `played`, and `qualified_play` outcomes for QDR calculation |
| `orbit_sync_state` | `(server_key, user_id)` | Sync timestamps, `policy_hash`, accessible item count, status (`ok`/`degraded`), and background worker advisory leases (`lease_owner`, `lease_expires_at`) |
| `orbit_evaluation_results` | `id` (autoincrement) | Time-stamped online metrics (QDR, CTR, ILD, coverage) and offline chronological baseline comparisons |

## Key Indexes & Isolation Invariants

- Every user-specific table keys on `(server_key, user_id)`, where `server_key` is a SHA-256 hash of `serverId::normalizedServerUrl`.
- `orbit_user_accessible_items` enforces `ON DELETE CASCADE` against `orbit_media_features` and is atomically replaced per sync snapshot, preventing deleted or newly restricted library items from appearing in cached or fresh responses.
- `orbit_recommendation_cache` binds cached home payloads to both `model_version` and `policy_hash` (SHA-256 of the user's Jellyfin policy flags + sorted accessible item IDs), forcing immediate invalidation whenever permissions change.
- Secondary indexes cover `(server_key, is_deleted, date_created_ms DESC)` on `orbit_media_features`, `(server_key, user_id, timestamp DESC)` and `(server_key, user_id, item_id, event_type)` on `orbit_user_events`, and `(server_key, user_id, created_at DESC)` on `orbit_recommendation_impressions`.

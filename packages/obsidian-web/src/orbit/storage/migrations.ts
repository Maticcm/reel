import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_MODEL_VERSION, DEFAULT_RANKING_CONFIG, FEATURE_REPRESENTATION_VERSION } from '../core/config';

interface MigrationStep {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: MigrationStep[] = [
  {
    version: 1,
    name: 'initial_orbit_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS orbit_model_versions (
        model_version TEXT PRIMARY KEY,
        feature_version TEXT NOT NULL,
        config_json TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS orbit_media_features (
        server_key TEXT NOT NULL,
        item_id TEXT NOT NULL,
        media_type TEXT NOT NULL CHECK (media_type IN ('Movie', 'Series')),
        title TEXT NOT NULL,
        overview TEXT NOT NULL DEFAULT '',
        genres_json TEXT NOT NULL DEFAULT '[]',
        tags_json TEXT NOT NULL DEFAULT '[]',
        directors_json TEXT NOT NULL DEFAULT '[]',
        cast_json TEXT NOT NULL DEFAULT '[]',
        studios_json TEXT NOT NULL DEFAULT '[]',
        collection_id TEXT,
        collection_name TEXT,
        production_year INTEGER,
        premiere_date TEXT,
        decade INTEGER,
        runtime_minutes INTEGER,
        community_rating REAL,
        critic_rating REAL,
        official_rating TEXT,
        date_created_ms INTEGER NOT NULL DEFAULT 0,
        has_primary_image INTEGER NOT NULL DEFAULT 0,
        has_backdrop_image INTEGER NOT NULL DEFAULT 0,
        has_thumb_image INTEGER NOT NULL DEFAULT 0,
        completeness REAL NOT NULL DEFAULT 0,
        content_hash TEXT NOT NULL,
        raw_summary_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        is_deleted INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (server_key, item_id)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_features_active
        ON orbit_media_features (server_key, is_deleted, media_type);
      CREATE INDEX IF NOT EXISTS idx_orbit_features_created
        ON orbit_media_features (server_key, is_deleted, date_created_ms DESC);

      CREATE TABLE IF NOT EXISTS orbit_media_embeddings (
        server_key TEXT NOT NULL,
        item_id TEXT NOT NULL,
        model_version TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        dimensions INTEGER NOT NULL,
        vector_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, item_id, model_version),
        FOREIGN KEY (server_key, item_id)
          REFERENCES orbit_media_features(server_key, item_id)
          ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS orbit_user_accessible_items (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        played INTEGER NOT NULL DEFAULT 0,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        likes INTEGER,
        play_count INTEGER NOT NULL DEFAULT 0,
        last_played_ms INTEGER,
        playback_position_ticks INTEGER NOT NULL DEFAULT 0,
        completed_episode_count INTEGER NOT NULL DEFAULT 0,
        in_progress_episode_count INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id, item_id),
        FOREIGN KEY (server_key, item_id)
          REFERENCES orbit_media_features(server_key, item_id)
          ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_access_user
        ON orbit_user_accessible_items (server_key, user_id, played, is_favorite);

      CREATE TABLE IF NOT EXISTS orbit_user_events (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        item_id TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        recommendation_id TEXT,
        shelf_id TEXT,
        position INTEGER,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        PRIMARY KEY (server_key, user_id, event_id)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_events_user_ts
        ON orbit_user_events (server_key, user_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_orbit_events_user_item
        ON orbit_user_events (server_key, user_id, item_id, event_type);

      CREATE TABLE IF NOT EXISTS orbit_user_preferences (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        prefs_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id)
      );

      CREATE TABLE IF NOT EXISTS orbit_user_profiles (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        model_version TEXT NOT NULL,
        profile_json TEXT NOT NULL,
        confidence_score REAL NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id)
      );

      CREATE TABLE IF NOT EXISTS orbit_user_feedback (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        feedback_type TEXT NOT NULL CHECK (feedback_type IN ('like', 'dislike', 'not_interested', 'hide')),
        reason TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id, item_id)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_feedback_user
        ON orbit_user_feedback (server_key, user_id, feedback_type);

      CREATE TABLE IF NOT EXISTS orbit_recommendation_cache (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        cache_key TEXT NOT NULL,
        model_version TEXT NOT NULL,
        policy_hash TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        generated_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id, cache_key)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_rec_cache_exp
        ON orbit_recommendation_cache (expires_at);

      CREATE TABLE IF NOT EXISTS orbit_recommendation_impressions (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        impression_id TEXT NOT NULL,
        recommendation_id TEXT NOT NULL,
        shelf_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        is_exploration INTEGER NOT NULL DEFAULT 0,
        model_version TEXT NOT NULL,
        clicked INTEGER NOT NULL DEFAULT 0,
        played INTEGER NOT NULL DEFAULT 0,
        qualified_play INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id, impression_id)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_impressions_user_ts
        ON orbit_recommendation_impressions (server_key, user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orbit_impressions_item
        ON orbit_recommendation_impressions (server_key, user_id, item_id);

      CREATE TABLE IF NOT EXISTS orbit_sync_state (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        last_sync_at INTEGER,
        last_full_sync_at INTEGER,
        last_worker_run_at INTEGER,
        policy_hash TEXT NOT NULL DEFAULT '',
        item_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'idle',
        last_error TEXT,
        lease_owner TEXT,
        lease_expires_at INTEGER,
        PRIMARY KEY (server_key, user_id)
      );

      CREATE TABLE IF NOT EXISTS orbit_evaluation_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        model_version TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        baseline_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_eval_user_ts
        ON orbit_evaluation_results (server_key, user_id, created_at DESC);
    `
  },
  {
    version: 2,
    name: 'seerr_integration_and_provider_ids',
    sql: `
      ALTER TABLE orbit_media_features ADD COLUMN tmdb_id INTEGER;
      ALTER TABLE orbit_media_features ADD COLUMN tvdb_id INTEGER;

      CREATE INDEX IF NOT EXISTS idx_orbit_features_provider
        ON orbit_media_features (server_key, media_type, tmdb_id, tvdb_id);

      CREATE TABLE IF NOT EXISTS orbit_seerr_config (
        server_key TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 0,
        base_url TEXT NOT NULL DEFAULT '',
        api_key_enc TEXT,
        external_recs_enabled INTEGER NOT NULL DEFAULT 0,
        mix_in_existing_shelves INTEGER NOT NULL DEFAULT 0,
        external_quota_ratio REAL NOT NULL DEFAULT 0.2,
        request_policy TEXT NOT NULL DEFAULT 'mapped_user_only'
          CHECK (request_policy IN ('mapped_user_only', 'admin_managed_proxy')),
        allow_non_admin_requests INTEGER NOT NULL DEFAULT 1,
        auto_request_enabled INTEGER NOT NULL DEFAULT 0,
        auto_request_quota_daily INTEGER NOT NULL DEFAULT 2,
        sync_interval_minutes INTEGER NOT NULL DEFAULT 15,
        cache_ttl_minutes INTEGER NOT NULL DEFAULT 30,
        last_health_status TEXT,
        last_health_checked_at INTEGER,
        last_error TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS orbit_seerr_requests (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'tv')),
        tmdb_id INTEGER NOT NULL,
        seasons_key TEXT NOT NULL DEFAULT 'movie',
        seerr_request_id INTEGER,
        seerr_media_id INTEGER,
        title TEXT NOT NULL DEFAULT '',
        seasons_json TEXT NOT NULL DEFAULT '[]',
        request_status TEXT NOT NULL DEFAULT 'requested',
        media_status INTEGER,
        is_downloading INTEGER NOT NULL DEFAULT 0,
        download_progress REAL,
        jellyfin_item_id TEXT,
        is_auto_requested INTEGER NOT NULL DEFAULT 0,
        requested_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id, media_type, tmdb_id, seasons_key)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_seerr_requests_sync
        ON orbit_seerr_requests (server_key, request_status, updated_at DESC);

      CREATE TABLE IF NOT EXISTS orbit_seerr_cache (
        server_key TEXT NOT NULL,
        cache_key TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, cache_key)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_seerr_cache_exp
        ON orbit_seerr_cache (expires_at);
    `
  },
  {
    version: 3,
    name: 'orbit_music_domain',
    sql: `
      CREATE TABLE IF NOT EXISTS orbit_music_features (
        server_key TEXT NOT NULL,
        item_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('Audio', 'MusicAlbum', 'MusicArtist')),
        title TEXT NOT NULL,
        artist_names_json TEXT NOT NULL DEFAULT '[]',
        artist_ids_json TEXT NOT NULL DEFAULT '[]',
        album_id TEXT,
        album_name TEXT,
        genres_json TEXT NOT NULL DEFAULT '[]',
        production_year INTEGER,
        track_number INTEGER,
        disc_number INTEGER,
        runtime_ticks INTEGER,
        date_created_ms INTEGER NOT NULL DEFAULT 0,
        raw_dto_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, item_id)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_music_feat_kind
        ON orbit_music_features (server_key, kind, date_created_ms DESC);

      CREATE TABLE IF NOT EXISTS orbit_music_user_items (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        played INTEGER NOT NULL DEFAULT 0,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        play_count INTEGER NOT NULL DEFAULT 0,
        last_played_ms INTEGER,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id, item_id),
        FOREIGN KEY (server_key, item_id)
          REFERENCES orbit_music_features(server_key, item_id)
          ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS orbit_music_events (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        item_id TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        PRIMARY KEY (server_key, user_id, event_id)
      );

      CREATE INDEX IF NOT EXISTS idx_orbit_music_events_ts
        ON orbit_music_events (server_key, user_id, timestamp DESC);

      CREATE TABLE IF NOT EXISTS orbit_music_feedback (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        feedback_type TEXT NOT NULL CHECK (feedback_type IN ('like', 'dislike', 'not_interested')),
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id, item_id)
      );

      CREATE TABLE IF NOT EXISTS orbit_music_profiles (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        profile_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_key, user_id)
      );

      CREATE TABLE IF NOT EXISTS orbit_music_sync_state (
        server_key TEXT NOT NULL,
        user_id TEXT NOT NULL,
        last_sync_at INTEGER NOT NULL,
        item_count INTEGER NOT NULL DEFAULT 0,
        policy_hash TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (server_key, user_id)
      );
    `
  }
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS orbit_schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM orbit_schema_migrations')
    .all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((row) => row.version));

  const insertMigration = db.prepare(
    'INSERT INTO orbit_schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const step of MIGRATIONS) {
    if (applied.has(step.version)) {
      continue;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(step.sql);
      insertMigration.run(step.version, step.name, Date.now());
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // Ensure the active hybrid ranker configuration version is registered
  db.prepare(`
    INSERT OR IGNORE INTO orbit_model_versions (
      model_version, feature_version, config_json, is_active, created_at
    ) VALUES (?, ?, ?, 1, ?)
  `).run(
    DEFAULT_MODEL_VERSION,
    FEATURE_REPRESENTATION_VERSION,
    JSON.stringify(DEFAULT_RANKING_CONFIG),
    Date.now()
  );
}

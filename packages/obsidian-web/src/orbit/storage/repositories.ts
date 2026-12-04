import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { DEFAULT_MODEL_VERSION, DEFAULT_USER_PREFERENCES } from '../core/config';
import { clamp } from '../core/normalization';
import { sha256Hex } from '../core/utilities';
import type {
  EvaluationMetrics,
  BaselineComparisonResult,
  MediaEmbeddingRecord,
  MediaFeatureRecord,
  OrbitEvent,
  OrbitFeedbackRecord,
  OrbitFeedbackType,
  OrbitUserPreferences,
  UserAccessibleItemState,
  UserProfileSnapshot
} from '../core/types';
import type { SeerrConfigRecord, SeerrMediaType, SeerrRequestPolicy, SeerrRequestRecord } from '../seerr/types';

export interface SyncStateRow {
  serverKey: string;
  userId: string;
  lastSyncAt: number | null;
  lastFullSyncAt: number | null;
  lastWorkerRunAt: number | null;
  policyHash: string;
  itemCount: number;
  status: string;
  lastError: string | null;
}

export interface CachedRecommendationRow {
  cacheKey: string;
  modelVersion: string;
  policyHash: string;
  payloadJson: string;
  generatedAt: number;
  expiresAt: number;
}

export interface ImpressionRow {
  impressionId: string;
  recommendationId: string;
  shelfId: string;
  itemId: string;
  position: number;
  isExploration: boolean;
  modelVersion: string;
  clicked: boolean;
  played: boolean;
  qualifiedPlay: boolean;
  createdAt: number;
  updatedAt: number;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapMediaFeatureRow(row: Record<string, unknown>): MediaFeatureRecord {
  return {
    itemId: String(row.item_id),
    serverKey: String(row.server_key),
    mediaType: row.media_type === 'Series' ? 'Series' : 'Movie',
    title: String(row.title ?? 'Untitled'),
    overview: String(row.overview ?? ''),
    genres: safeJsonParse<string[]>(String(row.genres_json ?? '[]'), []),
    tags: safeJsonParse<string[]>(String(row.tags_json ?? '[]'), []),
    directors: safeJsonParse<string[]>(String(row.directors_json ?? '[]'), []),
    cast: safeJsonParse<string[]>(String(row.cast_json ?? '[]'), []),
    studios: safeJsonParse<string[]>(String(row.studios_json ?? '[]'), []),
    collectionId: row.collection_id ? String(row.collection_id) : null,
    collectionName: row.collection_name ? String(row.collection_name) : null,
    tmdbId: typeof row.tmdb_id === 'number' ? row.tmdb_id : null,
    tvdbId: typeof row.tvdb_id === 'number' ? row.tvdb_id : null,
    productionYear: typeof row.production_year === 'number' ? row.production_year : null,
    premiereDate: row.premiere_date ? String(row.premiere_date) : null,
    decade: typeof row.decade === 'number' ? row.decade : null,
    runtimeMinutes: typeof row.runtime_minutes === 'number' ? row.runtime_minutes : null,
    communityRating: typeof row.community_rating === 'number' ? row.community_rating : null,
    criticRating: typeof row.critic_rating === 'number' ? row.critic_rating : null,
    officialRating: row.official_rating ? String(row.official_rating) : null,
    dateCreatedMs: typeof row.date_created_ms === 'number' ? row.date_created_ms : 0,
    hasPrimaryImage: row.has_primary_image === 1,
    hasBackdropImage: row.has_backdrop_image === 1,
    hasThumbImage: row.has_thumb_image === 1,
    completeness: typeof row.completeness === 'number' ? row.completeness : 0,
    contentHash: String(row.content_hash ?? ''),
    rawSummaryJson: String(row.raw_summary_json ?? '{}'),
    updatedAt: typeof row.updated_at === 'number' ? row.updated_at : 0,
    isDeleted: row.is_deleted === 1
  };
}

export class OrbitRepository {
  constructor(private readonly db: DatabaseSync) {}

  runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  upsertMediaFeatures(features: MediaFeatureRecord[]): number {
    if (features.length === 0) return 0;

    const selectHash = this.db.prepare(
      'SELECT content_hash, is_deleted FROM orbit_media_features WHERE server_key = ? AND item_id = ?'
    );
    const upsert = this.db.prepare(`
      INSERT INTO orbit_media_features (
        server_key, item_id, media_type, title, overview, genres_json, tags_json,
        directors_json, cast_json, studios_json, collection_id, collection_name,
        tmdb_id, tvdb_id,
        production_year, premiere_date, decade, runtime_minutes, community_rating,
        critic_rating, official_rating, date_created_ms, has_primary_image,
        has_backdrop_image, has_thumb_image, completeness, content_hash,
        raw_summary_json, updated_at, is_deleted
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
      ON CONFLICT(server_key, item_id) DO UPDATE SET
        media_type = excluded.media_type,
        title = excluded.title,
        overview = excluded.overview,
        genres_json = excluded.genres_json,
        tags_json = excluded.tags_json,
        directors_json = excluded.directors_json,
        cast_json = excluded.cast_json,
        studios_json = excluded.studios_json,
        collection_id = excluded.collection_id,
        collection_name = excluded.collection_name,
        tmdb_id = excluded.tmdb_id,
        tvdb_id = excluded.tvdb_id,
        production_year = excluded.production_year,
        premiere_date = excluded.premiere_date,
        decade = excluded.decade,
        runtime_minutes = excluded.runtime_minutes,
        community_rating = excluded.community_rating,
        critic_rating = excluded.critic_rating,
        official_rating = excluded.official_rating,
        date_created_ms = excluded.date_created_ms,
        has_primary_image = excluded.has_primary_image,
        has_backdrop_image = excluded.has_backdrop_image,
        has_thumb_image = excluded.has_thumb_image,
        completeness = excluded.completeness,
        content_hash = excluded.content_hash,
        raw_summary_json = excluded.raw_summary_json,
        updated_at = excluded.updated_at,
        is_deleted = excluded.is_deleted
    `);

    let changed = 0;
    this.runInTransaction(() => {
      for (const f of features) {
        const prev = selectHash.get(f.serverKey, f.itemId) as
          | { content_hash: string; is_deleted: number }
          | undefined;
        if (prev && prev.content_hash === f.contentHash && prev.is_deleted === Number(f.isDeleted)) {
          continue;
        }
        changed += 1;
        upsert.run(
          f.serverKey,
          f.itemId,
          f.mediaType,
          f.title,
          f.overview,
          JSON.stringify(f.genres),
          JSON.stringify(f.tags),
          JSON.stringify(f.directors),
          JSON.stringify(f.cast),
          JSON.stringify(f.studios),
          f.collectionId,
          f.collectionName,
          f.tmdbId,
          f.tvdbId,
          f.productionYear,
          f.premiereDate,
          f.decade,
          f.runtimeMinutes,
          f.communityRating,
          f.criticRating,
          f.officialRating,
          f.dateCreatedMs,
          f.hasPrimaryImage ? 1 : 0,
          f.hasBackdropImage ? 1 : 0,
          f.hasThumbImage ? 1 : 0,
          f.completeness,
          f.contentHash,
          f.rawSummaryJson,
          f.updatedAt,
          f.isDeleted ? 1 : 0
        );
      }
    });
    return changed;
  }

  replaceUserAccessibleSnapshot(
    serverKey: string,
    userId: string,
    states: UserAccessibleItemState[]
  ): { accessibleHash: string; count: number } {
    const upsert = this.db.prepare(`
      INSERT INTO orbit_user_accessible_items (
        server_key, user_id, item_id, played, is_favorite, likes, play_count,
        last_played_ms, playback_position_ticks, completed_episode_count,
        in_progress_episode_count, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id, item_id) DO UPDATE SET
        played = excluded.played,
        is_favorite = excluded.is_favorite,
        likes = excluded.likes,
        play_count = excluded.play_count,
        last_played_ms = excluded.last_played_ms,
        playback_position_ticks = excluded.playback_position_ticks,
        completed_episode_count = excluded.completed_episode_count,
        in_progress_episode_count = excluded.in_progress_episode_count,
        updated_at = excluded.updated_at
    `);

    const existingRows = this.db
      .prepare('SELECT item_id FROM orbit_user_accessible_items WHERE server_key = ? AND user_id = ?')
      .all(serverKey, userId) as Array<{ item_id: string }>;
    const incomingIds = new Set(states.map((s) => s.itemId));
    const delStmt = this.db.prepare(
      'DELETE FROM orbit_user_accessible_items WHERE server_key = ? AND user_id = ? AND item_id = ?'
    );

    this.runInTransaction(() => {
      for (const row of existingRows) {
        if (!incomingIds.has(row.item_id)) {
          delStmt.run(serverKey, userId, row.item_id);
        }
      }
      for (const s of states) {
        upsert.run(
          serverKey,
          userId,
          s.itemId,
          s.played ? 1 : 0,
          s.isFavorite ? 1 : 0,
          s.likes === null ? null : s.likes ? 1 : 0,
          s.playCount,
          s.lastPlayedMs,
          s.playbackPositionTicks,
          s.completedEpisodeCount,
          s.inProgressEpisodeCount,
          s.updatedAt
        );
      }
    });

    const sortedIds = [...incomingIds].sort();
    const accessibleHash = sha256Hex(sortedIds.join('|')).slice(0, 24);
    return { accessibleHash, count: sortedIds.length };
  }

  getAccessibleCatalog(
    serverKey: string,
    userId: string
  ): Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }> {
    const rows = this.db.prepare(`
      SELECT
        f.*,
        a.played AS u_played,
        a.is_favorite AS u_fav,
        a.likes AS u_likes,
        a.play_count AS u_play_count,
        a.last_played_ms AS u_last_played,
        a.playback_position_ticks AS u_pos_ticks,
        a.completed_episode_count AS u_ep_done,
        a.in_progress_episode_count AS u_ep_prog,
        a.updated_at AS u_updated
      FROM orbit_user_accessible_items a
      JOIN orbit_media_features f
        ON f.server_key = a.server_key AND f.item_id = a.item_id
      WHERE a.server_key = ? AND a.user_id = ? AND f.is_deleted = 0
    `).all(serverKey, userId) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      feature: mapMediaFeatureRow(row),
      userState: {
        itemId: String(row.item_id),
        played: row.u_played === 1,
        isFavorite: row.u_fav === 1,
        likes: row.u_likes === null || row.u_likes === undefined ? null : row.u_likes === 1,
        playCount: typeof row.u_play_count === 'number' ? row.u_play_count : 0,
        lastPlayedMs: typeof row.u_last_played === 'number' ? row.u_last_played : null,
        playbackPositionTicks: typeof row.u_pos_ticks === 'number' ? row.u_pos_ticks : 0,
        completedEpisodeCount: typeof row.u_ep_done === 'number' ? row.u_ep_done : 0,
        inProgressEpisodeCount: typeof row.u_ep_prog === 'number' ? row.u_ep_prog : 0,
        updatedAt: typeof row.u_updated === 'number' ? row.u_updated : 0
      }
    }));
  }

  hasUserAccessToItem(serverKey: string, userId: string, itemId: string): boolean {
    const row = this.db.prepare(`
      SELECT 1 AS ok
      FROM orbit_user_accessible_items a
      JOIN orbit_media_features f
        ON f.server_key = a.server_key AND f.item_id = a.item_id
      WHERE a.server_key = ? AND a.user_id = ? AND a.item_id = ? AND f.is_deleted = 0
      LIMIT 1
    `).get(serverKey, userId, itemId) as { ok?: number } | undefined;
    return row?.ok === 1;
  }

  getEmbeddingsForServer(
    serverKey: string,
    modelVersion: string
  ): Map<string, MediaEmbeddingRecord> {
    const rows = this.db.prepare(`
      SELECT item_id, server_key, model_version, content_hash, dimensions, vector_json, updated_at
      FROM orbit_media_embeddings
      WHERE server_key = ? AND model_version = ?
    `).all(serverKey, modelVersion) as Array<Record<string, unknown>>;

    const map = new Map<string, MediaEmbeddingRecord>();
    for (const row of rows) {
      const itemId = String(row.item_id);
      map.set(itemId, {
        itemId,
        serverKey: String(row.server_key),
        modelVersion: String(row.model_version),
        contentHash: String(row.content_hash),
        dimensions: typeof row.dimensions === 'number' ? row.dimensions : 0,
        vector: safeJsonParse<number[]>(String(row.vector_json ?? '[]'), []),
        updatedAt: typeof row.updated_at === 'number' ? row.updated_at : 0
      });
    }
    return map;
  }

  upsertEmbeddings(records: MediaEmbeddingRecord[]): number {
    if (records.length === 0) return 0;
    const stmt = this.db.prepare(`
      INSERT INTO orbit_media_embeddings (
        server_key, item_id, model_version, content_hash, dimensions, vector_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, item_id, model_version) DO UPDATE SET
        content_hash = excluded.content_hash,
        dimensions = excluded.dimensions,
        vector_json = excluded.vector_json,
        updated_at = excluded.updated_at
    `);
    this.runInTransaction(() => {
      for (const r of records) {
        stmt.run(
          r.serverKey,
          r.itemId,
          r.modelVersion,
          r.contentHash,
          r.dimensions,
          JSON.stringify(r.vector),
          r.updatedAt
        );
      }
    });
    return records.length;
  }

  insertEvents(events: OrbitEvent[]): {
    inserted: number;
    deduplicated: number;
    insertedEvents: OrbitEvent[];
  } {
    if (events.length === 0) return { inserted: 0, deduplicated: 0, insertedEvents: [] };
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO orbit_user_events (
        server_key, user_id, event_id, session_id, event_type, item_id,
        timestamp, recommendation_id, shelf_id, position, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertedEvents: OrbitEvent[] = [];
    this.runInTransaction(() => {
      for (const ev of events) {
        const res = stmt.run(
          ev.serverKey,
          ev.userId,
          ev.eventId,
          ev.sessionId,
          ev.eventType,
          ev.itemId,
          ev.timestamp,
          ev.recommendationId ?? null,
          ev.shelfId ?? null,
          typeof ev.position === 'number' ? ev.position : null,
          JSON.stringify(ev.metadata ?? {})
        );
        if (Number(res.changes ?? 0) > 0) {
          insertedEvents.push(ev);
        }
      }
    });
    return {
      inserted: insertedEvents.length,
      deduplicated: events.length - insertedEvents.length,
      insertedEvents
    };
  }

  getUserEvents(
    serverKey: string,
    userId: string,
    options?: { limit?: number; sinceMs?: number }
  ): OrbitEvent[] {
    const limit = Math.max(1, Math.min(options?.limit ?? 2000, 10_000));
    const since = options?.sinceMs ?? 0;
    const rows = this.db.prepare(`
      SELECT * FROM orbit_user_events
      WHERE server_key = ? AND user_id = ? AND timestamp >= ?
      ORDER BY timestamp DESC
      LIMIT ?
    `).all(serverKey, userId, since, limit) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      eventId: String(row.event_id),
      serverKey: String(row.server_key),
      userId: String(row.user_id),
      sessionId: String(row.session_id),
      eventType: String(row.event_type) as OrbitEvent['eventType'],
      itemId: String(row.item_id),
      timestamp: typeof row.timestamp === 'number' ? row.timestamp : 0,
      recommendationId: row.recommendation_id ? String(row.recommendation_id) : undefined,
      shelfId: row.shelf_id ? String(row.shelf_id) : undefined,
      position: typeof row.position === 'number' ? row.position : undefined,
      metadata: safeJsonParse<Record<string, unknown>>(String(row.metadata_json ?? '{}'), {})
    }));
  }

  upsertImpressionOutcome(input: {
    serverKey: string;
    userId: string;
    impressionId: string;
    recommendationId: string;
    shelfId: string;
    itemId: string;
    position: number;
    isExploration: boolean;
    modelVersion: string;
    now: number;
  }): void {
    this.db.prepare(`
      INSERT OR IGNORE INTO orbit_recommendation_impressions (
        server_key, user_id, impression_id, recommendation_id, shelf_id, item_id,
        position, is_exploration, model_version, clicked, played, qualified_play,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
    `).run(
      input.serverKey,
      input.userId,
      input.impressionId,
      input.recommendationId,
      input.shelfId,
      input.itemId,
      input.position,
      input.isExploration ? 1 : 0,
      input.modelVersion,
      input.now,
      input.now
    );
  }

  markImpressionAttribution(input: {
    serverKey: string;
    userId: string;
    itemId: string;
    recommendationId?: string;
    clicked?: boolean;
    played?: boolean;
    qualifiedPlay?: boolean;
    now: number;
  }): void {
    const sets: string[] = ['updated_at = ?'];
    const params: SQLInputValue[] = [input.now];

    if (input.clicked) sets.push('clicked = 1');
    if (input.played) sets.push('played = 1');
    if (input.qualifiedPlay) sets.push('qualified_play = 1');
    if (sets.length === 1) return;

    if (input.recommendationId) {
      this.db.prepare(`
        UPDATE orbit_recommendation_impressions
        SET ${sets.join(', ')}
        WHERE server_key = ? AND user_id = ? AND item_id = ? AND recommendation_id = ?
      `).run(...params, input.serverKey, input.userId, input.itemId, input.recommendationId);
      return;
    }

    // Fallback to most recent impression for this item within 45 minutes
    const cutoff = input.now - 45 * 60 * 1000;
    const recent = this.db.prepare(`
      SELECT impression_id FROM orbit_recommendation_impressions
      WHERE server_key = ? AND user_id = ? AND item_id = ? AND created_at >= ?
      ORDER BY created_at DESC
      LIMIT 1
    `).get(input.serverKey, input.userId, input.itemId, cutoff) as { impression_id?: string } | undefined;

    if (recent?.impression_id) {
      this.db.prepare(`
        UPDATE orbit_recommendation_impressions
        SET ${sets.join(', ')}
        WHERE server_key = ? AND user_id = ? AND impression_id = ?
      `).run(...params, input.serverKey, input.userId, recent.impression_id);
    }
  }

  getImpressions(serverKey: string, userId: string, limit = 5000): ImpressionRow[] {
    const rows = this.db.prepare(`
      SELECT * FROM orbit_recommendation_impressions
      WHERE server_key = ? AND user_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(serverKey, userId, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      impressionId: String(r.impression_id),
      recommendationId: String(r.recommendation_id),
      shelfId: String(r.shelf_id),
      itemId: String(r.item_id),
      position: typeof r.position === 'number' ? r.position : 0,
      isExploration: r.is_exploration === 1,
      modelVersion: String(r.model_version),
      clicked: r.clicked === 1,
      played: r.played === 1,
      qualifiedPlay: r.qualified_play === 1,
      createdAt: typeof r.created_at === 'number' ? r.created_at : 0,
      updatedAt: typeof r.updated_at === 'number' ? r.updated_at : 0
    }));
  }

  upsertFeedback(record: OrbitFeedbackRecord): void {
    this.db.prepare(`
      INSERT INTO orbit_user_feedback (
        server_key, user_id, item_id, feedback_type, reason, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id, item_id) DO UPDATE SET
        feedback_type = excluded.feedback_type,
        reason = excluded.reason,
        updated_at = excluded.updated_at
    `).run(
      record.serverKey,
      record.userId,
      record.itemId,
      record.feedbackType,
      record.reason ?? null,
      record.updatedAt
    );
  }

  deleteFeedback(serverKey: string, userId: string, itemId: string): void {
    this.db.prepare(
      'DELETE FROM orbit_user_feedback WHERE server_key = ? AND user_id = ? AND item_id = ?'
    ).run(serverKey, userId, itemId);
  }

  getUserFeedback(serverKey: string, userId: string): OrbitFeedbackRecord[] {
    const rows = this.db.prepare(
      'SELECT * FROM orbit_user_feedback WHERE server_key = ? AND user_id = ?'
    ).all(serverKey, userId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      serverKey: String(r.server_key),
      userId: String(r.user_id),
      itemId: String(r.item_id),
      feedbackType: String(r.feedback_type) as OrbitFeedbackType,
      reason: r.reason ? String(r.reason) : undefined,
      updatedAt: typeof r.updated_at === 'number' ? r.updated_at : 0
    }));
  }

  getPreferences(serverKey: string, userId: string): OrbitUserPreferences {
    const row = this.db.prepare(
      'SELECT prefs_json, updated_at FROM orbit_user_preferences WHERE server_key = ? AND user_id = ?'
    ).get(serverKey, userId) as { prefs_json?: string; updated_at?: number } | undefined;

    if (!row?.prefs_json) {
      return { ...DEFAULT_USER_PREFERENCES };
    }
    const parsed = safeJsonParse<Partial<OrbitUserPreferences>>(row.prefs_json, {});
    return {
      ...DEFAULT_USER_PREFERENCES,
      ...parsed,
      explorationRatio: clamp(
        typeof parsed.explorationRatio === 'number'
          ? parsed.explorationRatio
          : DEFAULT_USER_PREFERENCES.explorationRatio,
        0,
        0.35
      ),
      retentionDays: Math.max(
        7,
        Math.min(
          730,
          typeof parsed.retentionDays === 'number'
            ? parsed.retentionDays
            : DEFAULT_USER_PREFERENCES.retentionDays
        )
      ),
      updatedAt: row.updated_at ?? parsed.updatedAt ?? 0
    };
  }

  savePreferences(
    serverKey: string,
    userId: string,
    prefs: OrbitUserPreferences
  ): OrbitUserPreferences {
    const now = Date.now();
    const stored: OrbitUserPreferences = {
      ...prefs,
      explorationRatio: clamp(prefs.explorationRatio, 0, 0.35),
      retentionDays: Math.max(7, Math.min(730, Math.round(prefs.retentionDays))),
      updatedAt: now
    };
    this.db.prepare(`
      INSERT INTO orbit_user_preferences (server_key, user_id, prefs_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(server_key, user_id) DO UPDATE SET
        prefs_json = excluded.prefs_json,
        updated_at = excluded.updated_at
    `).run(serverKey, userId, JSON.stringify(stored), now);
    return stored;
  }

  saveProfileSnapshot(profile: UserProfileSnapshot): void {
    this.db.prepare(`
      INSERT INTO orbit_user_profiles (
        server_key, user_id, model_version, profile_json, confidence_score, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id) DO UPDATE SET
        model_version = excluded.model_version,
        profile_json = excluded.profile_json,
        confidence_score = excluded.confidence_score,
        updated_at = excluded.updated_at
    `).run(
      profile.serverKey,
      profile.userId,
      profile.modelVersion,
      JSON.stringify(profile),
      profile.confidence.score,
      profile.updatedAt
    );
  }

  getProfileSnapshot(serverKey: string, userId: string): UserProfileSnapshot | null {
    const row = this.db.prepare(
      'SELECT profile_json FROM orbit_user_profiles WHERE server_key = ? AND user_id = ?'
    ).get(serverKey, userId) as { profile_json?: string } | undefined;
    if (!row?.profile_json) return null;
    return safeJsonParse<UserProfileSnapshot | null>(row.profile_json, null);
  }

  getRecommendationCache(
    serverKey: string,
    userId: string,
    cacheKey: string
  ): CachedRecommendationRow | null {
    const row = this.db.prepare(`
      SELECT * FROM orbit_recommendation_cache
      WHERE server_key = ? AND user_id = ? AND cache_key = ?
    `).get(serverKey, userId, cacheKey) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      cacheKey: String(row.cache_key),
      modelVersion: String(row.model_version),
      policyHash: String(row.policy_hash),
      payloadJson: String(row.payload_json),
      generatedAt: typeof row.generated_at === 'number' ? row.generated_at : 0,
      expiresAt: typeof row.expires_at === 'number' ? row.expires_at : 0
    };
  }

  saveRecommendationCache(input: {
    serverKey: string;
    userId: string;
    cacheKey: string;
    modelVersion: string;
    policyHash: string;
    payloadJson: string;
    generatedAt: number;
    expiresAt: number;
  }): void {
    this.db.prepare(`
      INSERT INTO orbit_recommendation_cache (
        server_key, user_id, cache_key, model_version, policy_hash,
        payload_json, generated_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id, cache_key) DO UPDATE SET
        model_version = excluded.model_version,
        policy_hash = excluded.policy_hash,
        payload_json = excluded.payload_json,
        generated_at = excluded.generated_at,
        expires_at = excluded.expires_at
    `).run(
      input.serverKey,
      input.userId,
      input.cacheKey,
      input.modelVersion,
      input.policyHash,
      input.payloadJson,
      input.generatedAt,
      input.expiresAt
    );
  }

  invalidateRecommendationCache(serverKey: string, userId?: string): void {
    if (userId) {
      this.db.prepare(
        'DELETE FROM orbit_recommendation_cache WHERE server_key = ? AND user_id = ?'
      ).run(serverKey, userId);
    } else {
      this.db.prepare(
        'DELETE FROM orbit_recommendation_cache WHERE server_key = ?'
      ).run(serverKey);
    }
  }

  getSyncState(serverKey: string, userId: string): SyncStateRow | null {
    const row = this.db.prepare(
      'SELECT * FROM orbit_sync_state WHERE server_key = ? AND user_id = ?'
    ).get(serverKey, userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      serverKey: String(row.server_key),
      userId: String(row.user_id),
      lastSyncAt: typeof row.last_sync_at === 'number' ? row.last_sync_at : null,
      lastFullSyncAt: typeof row.last_full_sync_at === 'number' ? row.last_full_sync_at : null,
      lastWorkerRunAt: typeof row.last_worker_run_at === 'number' ? row.last_worker_run_at : null,
      policyHash: String(row.policy_hash ?? ''),
      itemCount: typeof row.item_count === 'number' ? row.item_count : 0,
      status: String(row.status ?? 'idle'),
      lastError: row.last_error ? String(row.last_error) : null
    };
  }

  upsertSyncState(state: SyncStateRow): void {
    this.db.prepare(`
      INSERT INTO orbit_sync_state (
        server_key, user_id, last_sync_at, last_full_sync_at, last_worker_run_at,
        policy_hash, item_count, status, last_error
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id) DO UPDATE SET
        last_sync_at = excluded.last_sync_at,
        last_full_sync_at = excluded.last_full_sync_at,
        last_worker_run_at = COALESCE(excluded.last_worker_run_at, orbit_sync_state.last_worker_run_at),
        policy_hash = excluded.policy_hash,
        item_count = excluded.item_count,
        status = excluded.status,
        last_error = excluded.last_error
    `).run(
      state.serverKey,
      state.userId,
      state.lastSyncAt,
      state.lastFullSyncAt,
      state.lastWorkerRunAt,
      state.policyHash,
      state.itemCount,
      state.status,
      state.lastError
    );
  }

  tryAcquireSyncLease(
    serverKey: string,
    userId: string,
    ownerId: string,
    ttlMs = 120_000,
    now = Date.now()
  ): boolean {
    this.db.prepare(`
      INSERT OR IGNORE INTO orbit_sync_state (
        server_key, user_id, status
      ) VALUES (?, ?, 'idle')
    `).run(serverKey, userId);

    const res = this.db.prepare(`
      UPDATE orbit_sync_state
      SET lease_owner = ?, lease_expires_at = ?
      WHERE server_key = ? AND user_id = ?
        AND (lease_owner IS NULL OR lease_owner = ? OR lease_expires_at IS NULL OR lease_expires_at < ?)
    `).run(ownerId, now + ttlMs, serverKey, userId, ownerId, now);

    return Number(res.changes ?? 0) > 0;
  }

  releaseSyncLease(serverKey: string, userId: string, ownerId: string): void {
    this.db.prepare(`
      UPDATE orbit_sync_state
      SET lease_owner = NULL, lease_expires_at = NULL
      WHERE server_key = ? AND user_id = ? AND lease_owner = ?
    `).run(serverKey, userId, ownerId);
  }

  saveEvaluationResult(
    serverKey: string,
    userId: string,
    metrics: EvaluationMetrics,
    baselines: BaselineComparisonResult[]
  ): void {
    this.db.prepare(`
      INSERT INTO orbit_evaluation_results (
        server_key, user_id, model_version, metrics_json, baseline_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      serverKey,
      userId,
      metrics.modelVersion,
      JSON.stringify(metrics),
      JSON.stringify(baselines),
      metrics.evaluatedAt
    );
  }

  getLatestEvaluationResult(
    serverKey: string,
    userId: string
  ): { metrics: EvaluationMetrics; baselines: BaselineComparisonResult[] } | null {
    const row = this.db.prepare(`
      SELECT metrics_json, baseline_json FROM orbit_evaluation_results
      WHERE server_key = ? AND user_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    `).get(serverKey, userId) as { metrics_json?: string; baseline_json?: string } | undefined;

    if (!row?.metrics_json) return null;
    const metrics = safeJsonParse<EvaluationMetrics | null>(row.metrics_json, null);
    if (!metrics) return null;
    const baselines = safeJsonParse<BaselineComparisonResult[]>(row.baseline_json ?? '[]', []);
    return { metrics, baselines };
  }

  getUserCounts(serverKey: string, userId: string): {
    indexedItems: number;
    accessibleItems: number;
    embeddedItems: number;
    eventCount: number;
    feedbackCount: number;
  } {
    const indexed = (this.db.prepare(
      'SELECT COUNT(*) AS n FROM orbit_media_features WHERE server_key = ? AND is_deleted = 0'
    ).get(serverKey) as { n?: number })?.n ?? 0;

    const accessible = (this.db.prepare(
      'SELECT COUNT(*) AS n FROM orbit_user_accessible_items WHERE server_key = ? AND user_id = ?'
    ).get(serverKey, userId) as { n?: number })?.n ?? 0;

    const embedded = (this.db.prepare(
      'SELECT COUNT(*) AS n FROM orbit_media_embeddings WHERE server_key = ?'
    ).get(serverKey) as { n?: number })?.n ?? 0;

    const events = (this.db.prepare(
      'SELECT COUNT(*) AS n FROM orbit_user_events WHERE server_key = ? AND user_id = ?'
    ).get(serverKey, userId) as { n?: number })?.n ?? 0;

    const feedback = (this.db.prepare(
      'SELECT COUNT(*) AS n FROM orbit_user_feedback WHERE server_key = ? AND user_id = ?'
    ).get(serverKey, userId) as { n?: number })?.n ?? 0;

    return {
      indexedItems: indexed,
      accessibleItems: accessible,
      embeddedItems: embedded,
      eventCount: events,
      feedbackCount: feedback
    };
  }

  getAllSyncedUserPairs(): Array<{ serverKey: string; userId: string }> {
    const rows = this.db.prepare(
      'SELECT DISTINCT server_key, user_id FROM orbit_sync_state'
    ).all() as Array<{ server_key: string; user_id: string }>;
    return rows.map((r) => ({ serverKey: r.server_key, userId: r.user_id }));
  }

  applyRetentionPolicy(serverKey: string, userId: string, retentionDays: number, now = Date.now()): {
    deletedEvents: number;
    deletedImpressions: number;
    deletedExpiredCaches: number;
  } {
    const cutoff = now - Math.max(7, retentionDays) * 24 * 60 * 60 * 1000;
    const evRes = this.db.prepare(
      'DELETE FROM orbit_user_events WHERE server_key = ? AND user_id = ? AND timestamp < ?'
    ).run(serverKey, userId, cutoff);
    const impRes = this.db.prepare(
      'DELETE FROM orbit_recommendation_impressions WHERE server_key = ? AND user_id = ? AND created_at < ?'
    ).run(serverKey, userId, cutoff);
    const cacheRes = this.db.prepare(
      'DELETE FROM orbit_recommendation_cache WHERE expires_at < ?'
    ).run(now);
    return {
      deletedEvents: Number(evRes.changes ?? 0),
      deletedImpressions: Number(impRes.changes ?? 0),
      deletedExpiredCaches: Number(cacheRes.changes ?? 0)
    };
  }

  resetUserPersonalization(serverKey: string, userId: string): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM orbit_user_profiles WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
      this.db.prepare('DELETE FROM orbit_user_feedback WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
      this.db.prepare('DELETE FROM orbit_recommendation_cache WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
      const currentPrefs = this.getPreferences(serverKey, userId);
      const resetPrefs: OrbitUserPreferences = {
        ...DEFAULT_USER_PREFERENCES,
        personalizationEnabled: currentPrefs.personalizationEnabled,
        detailedTrackingEnabled: currentPrefs.detailedTrackingEnabled,
        retentionDays: currentPrefs.retentionDays,
        explorationRatio: currentPrefs.explorationRatio,
        updatedAt: Date.now()
      };
      this.db.prepare(`
        INSERT INTO orbit_user_preferences (server_key, user_id, prefs_json, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(server_key, user_id) DO UPDATE SET
          prefs_json = excluded.prefs_json,
          updated_at = excluded.updated_at
      `).run(serverKey, userId, JSON.stringify(resetPrefs), resetPrefs.updatedAt);
    });
  }

  deleteUserHistory(serverKey: string, userId: string): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM orbit_user_events WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
      this.db.prepare('DELETE FROM orbit_recommendation_impressions WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
      this.db.prepare('DELETE FROM orbit_user_profiles WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
      this.db.prepare('DELETE FROM orbit_user_feedback WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
      this.db.prepare('DELETE FROM orbit_recommendation_cache WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
      this.db.prepare('DELETE FROM orbit_evaluation_results WHERE server_key = ? AND user_id = ?').run(serverKey, userId);
    });
  }

  getActiveModelVersion(): string {
    const row = this.db.prepare(
      'SELECT model_version FROM orbit_model_versions WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1'
    ).get() as { model_version?: string } | undefined;
    return row?.model_version ?? DEFAULT_MODEL_VERSION;
  }

  getAccessibleExternalIdIndex(serverKey: string, userId: string): {
    byTmdbMovie: Map<number, string>;
    byTmdbSeries: Map<number, string>;
    byTvdbSeries: Map<number, string>;
  } {
    const rows = this.db.prepare(`
      SELECT f.item_id, f.media_type, f.tmdb_id, f.tvdb_id
      FROM orbit_user_accessible_items a
      JOIN orbit_media_features f
        ON f.server_key = a.server_key AND f.item_id = a.item_id
      WHERE a.server_key = ? AND a.user_id = ? AND f.is_deleted = 0
        AND (f.tmdb_id IS NOT NULL OR f.tvdb_id IS NOT NULL)
    `).all(serverKey, userId) as Array<{
      item_id: string;
      media_type: string;
      tmdb_id: number | null;
      tvdb_id: number | null;
    }>;

    const byTmdbMovie = new Map<number, string>();
    const byTmdbSeries = new Map<number, string>();
    const byTvdbSeries = new Map<number, string>();
    for (const r of rows) {
      if (r.media_type === 'Movie' && typeof r.tmdb_id === 'number') {
        byTmdbMovie.set(r.tmdb_id, r.item_id);
      } else if (r.media_type === 'Series') {
        if (typeof r.tmdb_id === 'number') byTmdbSeries.set(r.tmdb_id, r.item_id);
        if (typeof r.tvdb_id === 'number') byTvdbSeries.set(r.tvdb_id, r.item_id);
      }
    }
    return { byTmdbMovie, byTmdbSeries, byTvdbSeries };
  }

  getSeerrConfig(serverKey: string): SeerrConfigRecord {
    const row = this.db.prepare(
      'SELECT * FROM orbit_seerr_config WHERE server_key = ?'
    ).get(serverKey) as Record<string, unknown> | undefined;
    if (!row) {
      return {
        serverKey,
        enabled: false,
        baseUrl: '',
        apiKeyEnc: null,
        externalRecsEnabled: false,
        mixInExistingShelves: false,
        externalQuotaRatio: 0.2,
        requestPolicy: 'mapped_user_only',
        allowNonAdminRequests: true,
        autoRequestEnabled: false,
        autoRequestQuotaDaily: 2,
        syncIntervalMinutes: 15,
        cacheTtlMinutes: 30,
        lastHealthStatus: null,
        lastHealthCheckedAt: null,
        lastError: null,
        updatedAt: 0
      };
    }
    return {
      serverKey: String(row.server_key),
      enabled: row.enabled === 1,
      baseUrl: String(row.base_url ?? ''),
      apiKeyEnc: row.api_key_enc ? String(row.api_key_enc) : null,
      externalRecsEnabled: row.external_recs_enabled === 1,
      mixInExistingShelves: row.mix_in_existing_shelves === 1,
      externalQuotaRatio: clamp(
        typeof row.external_quota_ratio === 'number' ? row.external_quota_ratio : 0.2,
        0.05,
        0.5
      ),
      requestPolicy:
        row.request_policy === 'admin_managed_proxy' ? 'admin_managed_proxy' : 'mapped_user_only',
      allowNonAdminRequests: row.allow_non_admin_requests === 1,
      autoRequestEnabled: row.auto_request_enabled === 1,
      autoRequestQuotaDaily: Math.max(0, Math.min(20, Number(row.auto_request_quota_daily ?? 2))),
      syncIntervalMinutes: Math.max(5, Math.min(240, Number(row.sync_interval_minutes ?? 15))),
      cacheTtlMinutes: Math.max(5, Math.min(240, Number(row.cache_ttl_minutes ?? 30))),
      lastHealthStatus: row.last_health_status ? String(row.last_health_status) : null,
      lastHealthCheckedAt:
        typeof row.last_health_checked_at === 'number' ? row.last_health_checked_at : null,
      lastError: row.last_error ? String(row.last_error) : null,
      updatedAt: typeof row.updated_at === 'number' ? row.updated_at : 0
    };
  }

  saveSeerrConfig(cfg: SeerrConfigRecord): void {
    this.db.prepare(`
      INSERT INTO orbit_seerr_config (
        server_key, enabled, base_url, api_key_enc, external_recs_enabled,
        mix_in_existing_shelves, external_quota_ratio, request_policy,
        allow_non_admin_requests, auto_request_enabled, auto_request_quota_daily,
        sync_interval_minutes, cache_ttl_minutes, last_health_status,
        last_health_checked_at, last_error, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key) DO UPDATE SET
        enabled = excluded.enabled,
        base_url = excluded.base_url,
        api_key_enc = excluded.api_key_enc,
        external_recs_enabled = excluded.external_recs_enabled,
        mix_in_existing_shelves = excluded.mix_in_existing_shelves,
        external_quota_ratio = excluded.external_quota_ratio,
        request_policy = excluded.request_policy,
        allow_non_admin_requests = excluded.allow_non_admin_requests,
        auto_request_enabled = excluded.auto_request_enabled,
        auto_request_quota_daily = excluded.auto_request_quota_daily,
        sync_interval_minutes = excluded.sync_interval_minutes,
        cache_ttl_minutes = excluded.cache_ttl_minutes,
        last_health_status = excluded.last_health_status,
        last_health_checked_at = excluded.last_health_checked_at,
        last_error = excluded.last_error,
        updated_at = excluded.updated_at
    `).run(
      cfg.serverKey,
      cfg.enabled ? 1 : 0,
      cfg.baseUrl,
      cfg.apiKeyEnc,
      cfg.externalRecsEnabled ? 1 : 0,
      cfg.mixInExistingShelves ? 1 : 0,
      clamp(cfg.externalQuotaRatio, 0.05, 0.5),
      cfg.requestPolicy as SeerrRequestPolicy,
      cfg.allowNonAdminRequests ? 1 : 0,
      cfg.autoRequestEnabled ? 1 : 0,
      Math.max(0, Math.min(20, Math.round(cfg.autoRequestQuotaDaily))),
      Math.max(5, Math.min(240, Math.round(cfg.syncIntervalMinutes))),
      Math.max(5, Math.min(240, Math.round(cfg.cacheTtlMinutes))),
      cfg.lastHealthStatus,
      cfg.lastHealthCheckedAt,
      cfg.lastError,
      cfg.updatedAt
    );
  }

  getEnabledSeerrServerKeys(): string[] {
    const rows = this.db.prepare(
      "SELECT server_key FROM orbit_seerr_config WHERE enabled = 1 AND base_url != ''"
    ).all() as Array<{ server_key: string }>;
    return rows.map((r) => r.server_key);
  }

  private mapSeerrRequestRow(r: Record<string, unknown>): SeerrRequestRecord {
    return {
      serverKey: String(r.server_key),
      userId: String(r.user_id),
      mediaType: r.media_type === 'tv' ? 'tv' : 'movie',
      tmdbId: Number(r.tmdb_id),
      seasonsKey: String(r.seasons_key ?? 'movie'),
      seerrRequestId: typeof r.seerr_request_id === 'number' ? r.seerr_request_id : null,
      seerrMediaId: typeof r.seerr_media_id === 'number' ? r.seerr_media_id : null,
      title: String(r.title ?? ''),
      seasons: safeJsonParse<number[]>(String(r.seasons_json ?? '[]'), []),
      requestStatus: String(r.request_status ?? 'requested') as SeerrRequestRecord['requestStatus'],
      mediaStatus: typeof r.media_status === 'number' ? r.media_status : null,
      isDownloading: r.is_downloading === 1,
      downloadProgress: typeof r.download_progress === 'number' ? r.download_progress : null,
      jellyfinItemId: r.jellyfin_item_id ? String(r.jellyfin_item_id) : null,
      isAutoRequested: r.is_auto_requested === 1,
      requestedAt: typeof r.requested_at === 'number' ? r.requested_at : 0,
      updatedAt: typeof r.updated_at === 'number' ? r.updated_at : 0
    };
  }

  upsertSeerrRequest(rec: SeerrRequestRecord): void {
    this.db.prepare(`
      INSERT INTO orbit_seerr_requests (
        server_key, user_id, media_type, tmdb_id, seasons_key,
        seerr_request_id, seerr_media_id, title, seasons_json,
        request_status, media_status, is_downloading, download_progress,
        jellyfin_item_id, is_auto_requested, requested_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id, media_type, tmdb_id, seasons_key) DO UPDATE SET
        seerr_request_id = COALESCE(excluded.seerr_request_id, orbit_seerr_requests.seerr_request_id),
        seerr_media_id = COALESCE(excluded.seerr_media_id, orbit_seerr_requests.seerr_media_id),
        title = excluded.title,
        seasons_json = excluded.seasons_json,
        request_status = excluded.request_status,
        media_status = excluded.media_status,
        is_downloading = excluded.is_downloading,
        download_progress = excluded.download_progress,
        jellyfin_item_id = COALESCE(excluded.jellyfin_item_id, orbit_seerr_requests.jellyfin_item_id),
        updated_at = excluded.updated_at
    `).run(
      rec.serverKey,
      rec.userId,
      rec.mediaType,
      rec.tmdbId,
      rec.seasonsKey,
      rec.seerrRequestId,
      rec.seerrMediaId,
      rec.title,
      JSON.stringify(rec.seasons),
      rec.requestStatus,
      rec.mediaStatus,
      rec.isDownloading ? 1 : 0,
      rec.downloadProgress,
      rec.jellyfinItemId,
      rec.isAutoRequested ? 1 : 0,
      rec.requestedAt,
      rec.updatedAt
    );
  }

  getSeerrRequestsForUser(serverKey: string, userId: string): SeerrRequestRecord[] {
    const rows = this.db.prepare(`
      SELECT * FROM orbit_seerr_requests
      WHERE server_key = ? AND user_id = ?
      ORDER BY requested_at DESC
    `).all(serverKey, userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapSeerrRequestRow(r));
  }

  getSeerrRequestsForTitle(
    serverKey: string,
    mediaType: SeerrMediaType,
    tmdbId: number
  ): SeerrRequestRecord[] {
    const rows = this.db.prepare(`
      SELECT * FROM orbit_seerr_requests
      WHERE server_key = ? AND media_type = ? AND tmdb_id = ?
    `).all(serverKey, mediaType, tmdbId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapSeerrRequestRow(r));
  }

  countAutoRequestsSince(serverKey: string, userId: string, sinceMs: number): number {
    const row = this.db.prepare(`
      SELECT COUNT(*) AS n FROM orbit_seerr_requests
      WHERE server_key = ? AND user_id = ? AND is_auto_requested = 1 AND requested_at >= ?
    `).get(serverKey, userId, sinceMs) as { n?: number } | undefined;
    return row?.n ?? 0;
  }

  getSeerrCache<T>(serverKey: string, cacheKey: string, now = Date.now()): T | null {
    const row = this.db.prepare(
      'SELECT payload_json, expires_at FROM orbit_seerr_cache WHERE server_key = ? AND cache_key = ?'
    ).get(serverKey, cacheKey) as { payload_json?: string; expires_at?: number } | undefined;
    if (!row?.payload_json || typeof row.expires_at !== 'number' || row.expires_at <= now) {
      return null;
    }
    return safeJsonParse<T | null>(row.payload_json, null);
  }

  saveSeerrCache(serverKey: string, cacheKey: string, payload: unknown, ttlMs: number, now = Date.now()): void {
    this.db.prepare(`
      INSERT INTO orbit_seerr_cache (server_key, cache_key, payload_json, expires_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(server_key, cache_key) DO UPDATE SET
        payload_json = excluded.payload_json,
        expires_at = excluded.expires_at
    `).run(serverKey, cacheKey, JSON.stringify(payload), now + Math.max(30_000, ttlMs));
  }

  clearSeerrCache(serverKey: string): void {
    this.db.prepare('DELETE FROM orbit_seerr_cache WHERE server_key = ?').run(serverKey);
  }
}

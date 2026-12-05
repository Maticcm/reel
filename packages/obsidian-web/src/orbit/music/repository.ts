import type { DatabaseSync } from 'node:sqlite';
import { sha256Hex } from '../core/utilities';
import type {
  MusicFeatureRecord,
  MusicTasteProfile,
  MusicUserItemState,
  OrbitMusicEventType,
  OrbitMusicFeedbackType,
  OrbitMusicKind
} from './types';

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class OrbitMusicRepository {
  constructor(private readonly db: DatabaseSync) {}

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  saveCatalogSnapshot(input: {
    serverKey: string;
    userId: string;
    policyHash: string;
    syncedAt: number;
    features: MusicFeatureRecord[];
    userItems: MusicUserItemState[];
  }): { itemCount: number; policyHash: string } {
    const { serverKey, userId, features, userItems, syncedAt } = input;
    return this.runInTransaction(() => {
      this.upsertMusicFeatures(features);
      const { count, accessibleHash } = this.replaceUserMusicSnapshot(serverKey, userId, userItems);
      const policyHash = `${input.policyHash}:${accessibleHash}`;
      this.saveSyncState(serverKey, userId, syncedAt, count, policyHash);
      return { itemCount: count, policyHash };
    });
  }

  private upsertMusicFeatures(records: MusicFeatureRecord[]): void {
    if (records.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT INTO orbit_music_features (
        server_key, item_id, kind, title, artist_names_json, artist_ids_json,
        album_id, album_name, genres_json, production_year, track_number, disc_number,
        runtime_ticks, date_created_ms, raw_dto_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, item_id) DO UPDATE SET
        kind = excluded.kind,
        title = excluded.title,
        artist_names_json = excluded.artist_names_json,
        artist_ids_json = excluded.artist_ids_json,
        album_id = excluded.album_id,
        album_name = excluded.album_name,
        genres_json = excluded.genres_json,
        production_year = excluded.production_year,
        track_number = excluded.track_number,
        disc_number = excluded.disc_number,
        runtime_ticks = excluded.runtime_ticks,
        date_created_ms = excluded.date_created_ms,
        raw_dto_json = excluded.raw_dto_json,
        updated_at = excluded.updated_at
    `);
    for (const r of records) {
      stmt.run(
        r.serverKey,
        r.itemId,
        r.kind,
        r.title,
        JSON.stringify(r.artistNames),
        JSON.stringify(r.artistIds),
        r.albumId,
        r.albumName,
        JSON.stringify(r.genres),
        r.productionYear,
        r.trackNumber,
        r.discNumber,
        r.runtimeTicks,
        r.dateCreatedMs,
        r.rawDtoJson,
        r.updatedAt
      );
    }
  }

  private replaceUserMusicSnapshot(
    serverKey: string,
    userId: string,
    states: MusicUserItemState[]
  ): { accessibleHash: string; count: number } {
    const existingRows = this.db
      .prepare('SELECT item_id FROM orbit_music_user_items WHERE server_key = ? AND user_id = ?')
      .all(serverKey, userId) as Array<{ item_id: string }>;
    const incoming = new Set(states.map((s) => s.itemId));
    const delStmt = this.db.prepare(
      'DELETE FROM orbit_music_user_items WHERE server_key = ? AND user_id = ? AND item_id = ?'
    );
    const upsertStmt = this.db.prepare(`
      INSERT INTO orbit_music_user_items (
        server_key, user_id, item_id, played, is_favorite, play_count, last_played_ms, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id, item_id) DO UPDATE SET
        played = excluded.played,
        is_favorite = excluded.is_favorite,
        play_count = excluded.play_count,
        last_played_ms = excluded.last_played_ms,
        updated_at = excluded.updated_at
    `);

    for (const r of existingRows) {
      if (!incoming.has(r.item_id)) delStmt.run(serverKey, userId, r.item_id);
    }
    for (const s of states) {
      upsertStmt.run(
        serverKey,
        userId,
        s.itemId,
        s.played ? 1 : 0,
        s.isFavorite ? 1 : 0,
        s.playCount,
        s.lastPlayedMs,
        s.updatedAt
      );
    }

    const hash = sha256Hex([...incoming].sort().join('|')).slice(0, 24);
    return { accessibleHash: hash, count: incoming.size };
  }

  getAccessibleMusicCatalog(
    serverKey: string,
    userId: string
  ): Array<{ feature: MusicFeatureRecord; userState: MusicUserItemState }> {
    const rows = this.db.prepare(`
      SELECT f.*, u.played AS u_played, u.is_favorite AS u_fav, u.play_count AS u_pc,
             u.last_played_ms AS u_lp, u.updated_at AS u_upd
      FROM orbit_music_user_items u
      JOIN orbit_music_features f
        ON f.server_key = u.server_key AND f.item_id = u.item_id
      WHERE u.server_key = ? AND u.user_id = ?
    `).all(serverKey, userId) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      feature: {
        serverKey: String(row.server_key),
        itemId: String(row.item_id),
        kind: String(row.kind) as OrbitMusicKind,
        title: String(row.title ?? 'Untitled'),
        artistNames: parseJson<string[]>(String(row.artist_names_json ?? '[]'), []),
        artistIds: parseJson<string[]>(String(row.artist_ids_json ?? '[]'), []),
        albumId: row.album_id ? String(row.album_id) : null,
        albumName: row.album_name ? String(row.album_name) : null,
        genres: parseJson<string[]>(String(row.genres_json ?? '[]'), []),
        productionYear: typeof row.production_year === 'number' ? row.production_year : null,
        trackNumber: typeof row.track_number === 'number' ? row.track_number : null,
        discNumber: typeof row.disc_number === 'number' ? row.disc_number : null,
        runtimeTicks: typeof row.runtime_ticks === 'number' ? row.runtime_ticks : null,
        dateCreatedMs: typeof row.date_created_ms === 'number' ? row.date_created_ms : 0,
        rawDtoJson: String(row.raw_dto_json ?? '{}'),
        updatedAt: typeof row.updated_at === 'number' ? row.updated_at : 0
      },
      userState: {
        itemId: String(row.item_id),
        played: row.u_played === 1,
        isFavorite: row.u_fav === 1,
        playCount: typeof row.u_pc === 'number' ? row.u_pc : 0,
        lastPlayedMs: typeof row.u_lp === 'number' ? row.u_lp : null,
        updatedAt: typeof row.u_upd === 'number' ? row.u_upd : 0
      }
    }));
  }

  getSyncState(serverKey: string, userId: string): { lastSyncAt: number; policyHash: string; itemCount: number } | null {
    const row = this.db.prepare(
      'SELECT last_sync_at, policy_hash, item_count FROM orbit_music_sync_state WHERE server_key = ? AND user_id = ?'
    ).get(serverKey, userId) as { last_sync_at?: number; policy_hash?: string; item_count?: number } | undefined;
    if (!row || typeof row.last_sync_at !== 'number') return null;
    return {
      lastSyncAt: row.last_sync_at,
      policyHash: String(row.policy_hash ?? ''),
      itemCount: Number(row.item_count ?? 0)
    };
  }

  saveSyncState(serverKey: string, userId: string, lastSyncAt: number, itemCount: number, policyHash: string): void {
    this.db.prepare(`
      INSERT INTO orbit_music_sync_state (server_key, user_id, last_sync_at, item_count, policy_hash)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id) DO UPDATE SET
        last_sync_at = excluded.last_sync_at,
        item_count = excluded.item_count,
        policy_hash = excluded.policy_hash
    `).run(serverKey, userId, lastSyncAt, itemCount, policyHash);
  }

  insertMusicEvent(input: {
    serverKey: string;
    userId: string;
    eventId: string;
    eventType: OrbitMusicEventType;
    itemId: string;
    timestamp: number;
    metadata?: Record<string, unknown>;
  }): void {
    this.db.prepare(`
      INSERT OR IGNORE INTO orbit_music_events (
        server_key, user_id, event_id, event_type, item_id, timestamp, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.serverKey,
      input.userId,
      input.eventId,
      input.eventType,
      input.itemId,
      input.timestamp,
      JSON.stringify(input.metadata ?? {})
    );
  }

  getMusicEvents(serverKey: string, userId: string, limit = 1000): Array<{
    eventId: string;
    eventType: OrbitMusicEventType;
    itemId: string;
    timestamp: number;
    metadata: Record<string, unknown>;
  }> {
    const rows = this.db.prepare(`
      SELECT * FROM orbit_music_events
      WHERE server_key = ? AND user_id = ?
      ORDER BY timestamp DESC
      LIMIT ?
    `).all(serverKey, userId, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      eventId: String(r.event_id),
      eventType: String(r.event_type) as OrbitMusicEventType,
      itemId: String(r.item_id),
      timestamp: Number(r.timestamp ?? 0),
      metadata: parseJson<Record<string, unknown>>(String(r.metadata_json ?? '{}'), {})
    }));
  }

  upsertMusicFeedback(
    serverKey: string,
    userId: string,
    itemId: string,
    feedbackType: OrbitMusicFeedbackType | 'clear',
    now = Date.now()
  ): void {
    if (feedbackType === 'clear') {
      this.db.prepare(
        'DELETE FROM orbit_music_feedback WHERE server_key = ? AND user_id = ? AND item_id = ?'
      ).run(serverKey, userId, itemId);
      return;
    }
    this.db.prepare(`
      INSERT INTO orbit_music_feedback (server_key, user_id, item_id, feedback_type, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(server_key, user_id, item_id) DO UPDATE SET
        feedback_type = excluded.feedback_type,
        updated_at = excluded.updated_at
    `).run(serverKey, userId, itemId, feedbackType, now);
  }

  getMusicFeedback(serverKey: string, userId: string): Map<string, OrbitMusicFeedbackType> {
    const rows = this.db.prepare(
      'SELECT item_id, feedback_type FROM orbit_music_feedback WHERE server_key = ? AND user_id = ?'
    ).all(serverKey, userId) as Array<{ item_id: string; feedback_type: OrbitMusicFeedbackType }>;
    return new Map(rows.map((r) => [r.item_id, r.feedback_type]));
  }

  saveMusicProfile(profile: MusicTasteProfile): void {
    this.db.prepare(`
      INSERT INTO orbit_music_profiles (server_key, user_id, profile_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(server_key, user_id) DO UPDATE SET
        profile_json = excluded.profile_json,
        updated_at = excluded.updated_at
    `).run(profile.serverKey, profile.userId, JSON.stringify(profile), profile.updatedAt);
  }

  getMusicProfile(serverKey: string, userId: string): MusicTasteProfile | null {
    const row = this.db.prepare(
      'SELECT profile_json FROM orbit_music_profiles WHERE server_key = ? AND user_id = ?'
    ).get(serverKey, userId) as { profile_json?: string } | undefined;
    if (!row?.profile_json) return null;
    return parseJson<MusicTasteProfile | null>(row.profile_json, null);
  }
}

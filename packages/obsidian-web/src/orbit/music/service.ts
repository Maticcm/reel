import { randomUUID } from 'node:crypto';
import { getOrbitDbPath } from '../core/config';
import type { VerifiedJellyfinUser } from '../core/types';
import { OrbitAuthError } from '../ingestion/jellyfin-auth';
import { getOrbitDbGeneration, openOrbitDb } from '../storage/db';
import { OrbitMusicRepository } from './repository';
import { assembleMusicShelves, buildMusicTasteProfile } from './ranker';
import { syncUserMusicCatalog } from './sync';
import type { OrbitMusicEventType, OrbitMusicFeedbackType, OrbitMusicHomeResponse } from './types';

const MUSIC_SYNC_TTL_MS = 10 * 60_000;

export class OrbitMusicService {
  private readonly inFlightSyncs = new Map<string, Promise<void>>();

  constructor(public readonly repo: OrbitMusicRepository) {}

  private async ensureMusicSynced(
    user: VerifiedJellyfinUser,
    accessToken: string,
    options?: { forceRefresh?: boolean; fetchImpl?: typeof fetch }
  ): Promise<void> {
    const syncKey = `${user.serverKey}::${user.userId}`;
    const pending = this.inFlightSyncs.get(syncKey);
    if (pending && !options?.forceRefresh) return pending;

    const runSync = async () => {
      await syncUserMusicCatalog(this.repo, user, accessToken, { fetchImpl: options?.fetchImpl });
    };
    // A manual refresh performs its own scan after the preceding one settles.
    const job = pending ? pending.then(runSync, runSync) : runSync();
    this.inFlightSyncs.set(syncKey, job);
    try {
      await job;
    } finally {
      if (this.inFlightSyncs.get(syncKey) === job) {
        this.inFlightSyncs.delete(syncKey);
      }
    }
  }

  async getMusicRecommendations(
    user: VerifiedJellyfinUser,
    accessToken: string,
    options?: { forceRefresh?: boolean; fetchImpl?: typeof fetch }
  ): Promise<OrbitMusicHomeResponse> {
    const now = Date.now();
    const syncState = this.repo.getSyncState(user.serverKey, user.userId);
    const stale =
      options?.forceRefresh
      || !syncState
      || now - syncState.lastSyncAt > MUSIC_SYNC_TTL_MS
      || !syncState.policyHash.startsWith(`${user.policyHash}:`);

    if (stale) {
      try {
        await this.ensureMusicSynced(user, accessToken, options);
      } catch (err) {
        if (err instanceof OrbitAuthError) {
          throw err;
        }
        if (options?.forceRefresh) {
          throw new Error('Jellyfin music catalog refresh failed.', { cause: err });
        }
        // Ordinary loads can continue with the last successful catalog snapshot.
      }
    }

    const catalog = this.repo.getAccessibleMusicCatalog(user.serverKey, user.userId);
    const events = this.repo.getMusicEvents(user.serverKey, user.userId, 1000);
    const feedback = this.repo.getMusicFeedback(user.serverKey, user.userId);

    const { profile, vectors } = buildMusicTasteProfile({
      serverKey: user.serverKey,
      userId: user.userId,
      catalog,
      events,
      feedback,
      now
    });

    this.repo.saveMusicProfile(profile);

    const shelves = assembleMusicShelves({
      catalog,
      profile,
      vectors,
      feedback,
      now
    });

    return {
      domain: 'music',
      generatedAt: now,
      itemCount: catalog.length,
      shelves
    };
  }

  recordEvent(
    user: VerifiedJellyfinUser,
    input: {
      eventId?: string;
      eventType: OrbitMusicEventType;
      itemId: string;
      timestamp?: number;
      metadata?: Record<string, unknown>;
    }
  ): void {
    this.repo.insertMusicEvent({
      serverKey: user.serverKey,
      userId: user.userId,
      eventId: input.eventId || randomUUID(),
      eventType: input.eventType,
      itemId: input.itemId,
      timestamp: input.timestamp ?? Date.now(),
      metadata: input.metadata
    });
  }

  submitFeedback(
    user: VerifiedJellyfinUser,
    itemId: string,
    feedbackType: OrbitMusicFeedbackType | 'clear'
  ): void {
    this.repo.upsertMusicFeedback(user.serverKey, user.userId, itemId, feedbackType, Date.now());
  }
}

const musicServiceInstances = new Map<string, { service: OrbitMusicService; generation: number }>();

export function getOrbitMusicService(explicitDbPath?: string): OrbitMusicService {
  const resolved = explicitDbPath ?? getOrbitDbPath();
  const generation = getOrbitDbGeneration();
  const existing = musicServiceInstances.get(resolved);
  if (existing && existing.generation === generation) {
    return existing.service;
  }

  const db = openOrbitDb(explicitDbPath);
  const service = new OrbitMusicService(new OrbitMusicRepository(db));
  musicServiceInstances.set(resolved, { service, generation });
  return service;
}

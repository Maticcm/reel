import { randomUUID } from 'node:crypto';
import { DEFAULT_RANKING_CONFIG } from '../core/config';
import { isValidMediaId, sanitizeMetadata } from '../core/utilities';
import type {
  OrbitEvent,
  OrbitEventInput,
  OrbitEventType,
  RankingConfig,
  VerifiedJellyfinUser
} from '../core/types';
import type { OrbitRepository } from '../storage/repositories';

const VALID_EVENT_TYPES = new Set<OrbitEventType>([
  'impression',
  'click',
  'details_open',
  'playback_start',
  'playback_progress',
  'playback_complete',
  'rewatch',
  'favorite',
  'unfavorite',
  'dislike',
  'not_interested',
  'hide',
  'watchlist_add',
  'watchlist_remove',
  'search_query',
  'search_to_play',
  'autoplay_preview',
  'playback_error'
]);

const EXPLICIT_PRIVACY_EXEMPT_EVENTS = new Set<OrbitEventType>([
  'favorite',
  'unfavorite',
  'dislike',
  'not_interested',
  'hide'
]);

export function parseAndValidateEvents(body: unknown): OrbitEventInput[] {
  const rawList: unknown[] = Array.isArray(body)
    ? body
    : Array.isArray((body as { events?: unknown })?.events)
      ? ((body as { events: unknown[] }).events)
      : [body];

  if (rawList.length === 0 || rawList.length > 50) {
    throw new Error('Event batch must contain between 1 and 50 events.');
  }

  const parsed: OrbitEventInput[] = [];
  const now = Date.now();

  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Invalid event payload item.');
    }
    const obj = raw as Record<string, unknown>;
    const eventType = String(obj.eventType ?? '') as OrbitEventType;
    if (!VALID_EVENT_TYPES.has(eventType)) {
      throw new Error(`Unsupported eventType: ${eventType}`);
    }

    const sessionId = typeof obj.sessionId === 'string' ? obj.sessionId.trim() : '';
    if (!sessionId || sessionId.length > 128) {
      throw new Error('Valid sessionId is required.');
    }

    const itemId = typeof obj.itemId === 'string' ? obj.itemId.trim() : '';
    if (eventType !== 'search_query' && !isValidMediaId(itemId)) {
      throw new Error('Valid itemId is required for item events.');
    }

    const rawTs = typeof obj.timestamp === 'number' && Number.isFinite(obj.timestamp) ? obj.timestamp : now;
    const timestamp = Math.min(now + 60_000, Math.max(now - 30 * 24 * 3600_000, rawTs));

    parsed.push({
      eventId: typeof obj.eventId === 'string' && obj.eventId.trim().length >= 4
        ? obj.eventId.trim().slice(0, 128)
        : randomUUID(),
      sessionId,
      eventType,
      itemId: itemId || '__search__',
      timestamp,
      recommendationId: typeof obj.recommendationId === 'string' ? obj.recommendationId.slice(0, 128) : undefined,
      shelfId: typeof obj.shelfId === 'string' ? obj.shelfId.slice(0, 64) : undefined,
      position: typeof obj.position === 'number' && Number.isFinite(obj.position) ? Math.max(0, Math.round(obj.position)) : undefined,
      metadata: sanitizeMetadata(obj.metadata)
    });
  }

  return parsed;
}

export function isQualifiedPlay(
  eventType: OrbitEventType,
  metadata: Record<string, unknown>,
  config: RankingConfig = DEFAULT_RANKING_CONFIG
): boolean {
  if (eventType === 'playback_complete' || eventType === 'rewatch') {
    return !metadata.technicalError && !metadata.isAutoplayPreview;
  }
  if (eventType !== 'playback_progress') {
    return false;
  }
  if (metadata.technicalError === true || metadata.isAutoplayPreview === true) {
    return false;
  }

  const positionSec = typeof metadata.positionSec === 'number' ? metadata.positionSec : 0;
  const durationSec = typeof metadata.durationSec === 'number' ? metadata.durationSec : 0;

  if (durationSec > 0 && durationSec <= config.shortContentMaxMinutes * 60) {
    return positionSec / durationSec >= 0.5;
  }

  if (positionSec >= config.qualifiedPlayMinSeconds) {
    return true;
  }
  if (durationSec > 0 && positionSec / durationSec >= config.qualifiedPlayMinRatio) {
    return true;
  }
  return false;
}

export function ingestUserEvents(
  repo: OrbitRepository,
  user: VerifiedJellyfinUser,
  inputs: OrbitEventInput[],
  config: RankingConfig = DEFAULT_RANKING_CONFIG
): { accepted: number; deduplicated: number; droppedByPrivacy: number; cacheInvalidated: boolean } {
  const prefs = repo.getPreferences(user.serverKey, user.userId);
  const now = Date.now();
  const toInsert: OrbitEvent[] = [];
  let droppedByPrivacy = 0;

  for (const input of inputs) {
    if (!prefs.detailedTrackingEnabled && !EXPLICIT_PRIVACY_EXEMPT_EVENTS.has(input.eventType)) {
      droppedByPrivacy += 1;
      continue;
    }

    // Enforce server-verified user access when item-scoped
    if (
      input.itemId !== '__search__'
      && input.eventType !== 'search_query'
      && repo.getUserCounts(user.serverKey, user.userId).accessibleItems > 0
      && !repo.hasUserAccessToItem(user.serverKey, user.userId, input.itemId)
    ) {
      continue;
    }

    toInsert.push({
      eventId: input.eventId ?? randomUUID(),
      serverKey: user.serverKey,
      userId: user.userId,
      sessionId: input.sessionId,
      eventType: input.eventType,
      itemId: input.itemId,
      timestamp: input.timestamp ?? now,
      recommendationId: input.recommendationId,
      shelfId: input.shelfId,
      position: input.position,
      metadata: input.metadata ?? {}
    });
  }

  const { inserted, deduplicated, insertedEvents } = repo.insertEvents(toInsert);
  let cacheInvalidated = false;

  for (const ev of insertedEvents) {
    if (ev.eventType === 'impression' && ev.recommendationId) {
      repo.upsertImpressionOutcome({
        serverKey: user.serverKey,
        userId: user.userId,
        impressionId: `${ev.recommendationId}:${ev.itemId}:${ev.sessionId}`.slice(0, 128),
        recommendationId: ev.recommendationId,
        shelfId: ev.shelfId ?? 'top_picks',
        itemId: ev.itemId,
        position: ev.position ?? 0,
        isExploration: ev.metadata.isExploration === true,
        modelVersion: config.modelVersion,
        now: ev.timestamp
      });
    } else if (ev.eventType === 'click' || ev.eventType === 'details_open') {
      repo.markImpressionAttribution({
        serverKey: user.serverKey,
        userId: user.userId,
        itemId: ev.itemId,
        recommendationId: ev.recommendationId,
        clicked: true,
        now: ev.timestamp
      });
    } else if (ev.eventType === 'playback_start' && ev.metadata.isAutoplayPreview !== true) {
      repo.markImpressionAttribution({
        serverKey: user.serverKey,
        userId: user.userId,
        itemId: ev.itemId,
        recommendationId: ev.recommendationId,
        played: true,
        now: ev.timestamp
      });
    } else if (
      (ev.eventType === 'playback_progress' || ev.eventType === 'playback_complete' || ev.eventType === 'rewatch')
      && isQualifiedPlay(ev.eventType, ev.metadata, config)
    ) {
      repo.markImpressionAttribution({
        serverKey: user.serverKey,
        userId: user.userId,
        itemId: ev.itemId,
        recommendationId: ev.recommendationId,
        played: true,
        qualifiedPlay: true,
        now: ev.timestamp
      });
      if (ev.eventType === 'playback_complete') {
        cacheInvalidated = true;
      }
    } else if (ev.eventType === 'favorite' || ev.eventType === 'dislike' || ev.eventType === 'not_interested' || ev.eventType === 'hide') {
      cacheInvalidated = true;
    }
  }

  if (cacheInvalidated) {
    repo.invalidateRecommendationCache(user.serverKey, user.userId);
  }

  return {
    accepted: inserted,
    deduplicated,
    droppedByPrivacy,
    cacheInvalidated
  };
}

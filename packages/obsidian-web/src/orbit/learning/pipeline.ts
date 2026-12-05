import { getEmbeddingModelName, getSemanticProviderMode } from '../core/config';
import { CACHE_TTL_MS, DEFAULT_RANKING_CONFIG } from '../core/config';
import { isExternalMediaId, percentile } from '../core/utilities';
import type {
  OrbitEventInput,
  OrbitFeedbackType,
  OrbitHomeResponse,
  OrbitRecommendedItem,
  OrbitSessionContext,
  OrbitSimilarResponse,
  OrbitStatusResponse,
  OrbitUserPreferences,
  RankedRecommendation,
  RankingConfig,
  SparseFeatureVector,
  VerifiedJellyfinUser,
  OrbitExplanation,
  ScoreBreakdown
} from '../core/types';
import { getOrbitDbGeneration, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { OrbitMemoryCache } from '../cache/memory-cache';
import { syncUserJellyfinCatalog } from '../ingestion/jellyfin-sync';
import { ingestUserEvents } from '../ingestion/events';
import { buildCorpusIdf, buildStructuredFeatureVector } from '../features/structured';
import { syncMissingEmbeddings } from '../features/semantic';
import { materializeItemDto } from '../features/metadata';
import { buildUserProfileSnapshot } from '../profiles/taste-model';
import {
  generateCandidates,
  generateSimilarCandidatesForItem,
  getExcludedFeedbackSet
} from '../candidates/generators';
import { scoreCandidateHybrid } from '../ranking/hybrid-ranker';
import { buildEvidenceExplanation } from '../ranking/explanations';
import { assembleOrbitShelves } from '../ranking/shelves';
import { generateExternalSeerrShelf } from '../seerr/discovery';
import { OrbitSeerrService } from '../seerr/service';
import type { OrbitExternalShelf } from '../seerr/types';
import { computeOnlineEvaluationMetrics, evaluateOfflineChronological } from './evaluation';

export class OrbitAccessError extends Error {
  constructor(message: string, public readonly statusCode: 403 | 404 | 503 = 404) {
    super(message);
    this.name = 'OrbitAccessError';
  }
}

interface CachedHomeMemoryEntry {
  policyHash: string;
  response: OrbitHomeResponse;
}

export class OrbitService {
  private readonly latencyRing: number[] = [];
  private readonly backgroundSyncs = new Map<string, Promise<void>>();
  private readonly foregroundSyncs = new Map<string, Promise<{ policyHash: string; degraded: boolean }>>();
  public readonly seerr: OrbitSeerrService;

  constructor(
    public readonly repo: OrbitRepository,
    public readonly memoryCache: OrbitMemoryCache = new OrbitMemoryCache(),
    private readonly config: RankingConfig = DEFAULT_RANKING_CONFIG,
    dbPathHint?: string
  ) {
    this.seerr = new OrbitSeerrService(repo, dbPathHint, fetch, (serverKey, userId) => {
      if (userId) {
        this.memoryCache.invalidateUser(serverKey, userId);
      } else {
        this.memoryCache.invalidateServer(serverKey);
      }
    });
  }

  private recordLatency(ms: number): void {
    this.latencyRing.push(ms);
    if (this.latencyRing.length > 200) {
      this.latencyRing.shift();
    }
  }

  getLatencySummary(): { p50Ms: number; p95Ms: number; sampleCount: number } {
    const sorted = [...this.latencyRing].sort((a, b) => a - b);
    return {
      p50Ms: percentile(sorted, 50),
      p95Ms: percentile(sorted, 95),
      sampleCount: sorted.length
    };
  }

  private hasPolicyMismatch(storedPolicyHash: string | null | undefined, userPolicyHash: string): boolean {
    return Boolean(
      storedPolicyHash
      && storedPolicyHash !== userPolicyHash
      && !storedPolicyHash.startsWith(`${userPolicyHash}:`)
    );
  }

  private readMemoryHomeCache(
    serverKey: string,
    userId: string,
    cacheKey: string,
    now = Date.now()
  ): CachedHomeMemoryEntry | null {
    const raw = this.memoryCache.get<CachedHomeMemoryEntry | OrbitHomeResponse>(
      serverKey,
      userId,
      cacheKey,
      now
    );
    if (
      raw
      && typeof raw === 'object'
      && 'response' in raw
      && 'policyHash' in raw
      && typeof raw.policyHash === 'string'
    ) {
      return raw;
    }
    return null;
  }

  private async ensureSynced(
    user: VerifiedJellyfinUser,
    accessToken: string,
    forceRefresh = false,
    fetchImpl?: typeof fetch
  ): Promise<{ policyHash: string; degraded: boolean }> {
    const syncState = this.repo.getSyncState(user.serverKey, user.userId);
    const now = Date.now();
    const policyPrefixMismatch = this.hasPolicyMismatch(syncState?.policyHash, user.policyHash);
    if (policyPrefixMismatch) {
      this.memoryCache.invalidateUser(user.serverKey, user.userId);
    }
    const isStale =
      forceRefresh
      || !syncState?.lastSyncAt
      || now - syncState.lastSyncAt > CACHE_TTL_MS.syncFreshnessMs
      || policyPrefixMismatch;

    if (!isStale && syncState) {
      return { policyHash: syncState.policyHash || user.policyHash, degraded: syncState.status === 'degraded' };
    }

    const syncKey = `${user.serverKey}::${user.userId}::${user.policyHash}`;
    if (!forceRefresh) {
      const pending = this.foregroundSyncs.get(syncKey);
      if (pending) {
        return pending;
      }
    }

    const job = (async () => {
      const res = await syncUserJellyfinCatalog(this.repo, user, accessToken, { fetchImpl });
      if (res.permissionsChanged) {
        this.memoryCache.invalidateUser(user.serverKey, user.userId);
      }
      return { policyHash: res.policyHash, degraded: res.degraded };
    })();

    this.foregroundSyncs.set(syncKey, job);
    try {
      return await job;
    } finally {
      if (this.foregroundSyncs.get(syncKey) === job) {
        this.foregroundSyncs.delete(syncKey);
      }
    }
  }

  private filterCachedHomeResponse(
    cached: OrbitHomeResponse,
    serverKey: string,
    userId: string,
    accessibleIds: Set<string>,
    excludedIds: Set<string>
  ): OrbitHomeResponse {
    const feedback = this.repo.getUserFeedback(serverKey, userId);
    const fbMap = new Map(feedback.map((f) => [f.itemId, f.feedbackType]));
    const seerrCfg = this.repo.getSeerrConfig(serverKey);
    const externalIndex = this.repo.getAccessibleExternalIdIndex(serverKey, userId);
    const reqs = this.repo.getSeerrRequestsForUser(serverKey, userId);
    const reqByExt = new Map(reqs.map((r) => [`ext:${r.mediaType}:${r.tmdbId}`, r]));

    const filteredShelves = cached.shelves
      .map((shelf) => ({
        ...shelf,
        items: shelf.items
          .filter(
            (entry) =>
              entry.item.Id
              && accessibleIds.has(entry.item.Id)
              && !excludedIds.has(entry.item.Id)
          )
          .map((entry, idx) => ({
            ...entry,
            position: idx,
            userFeedback: entry.item.Id ? (fbMap.get(entry.item.Id) ?? null) : null
          }))
      }))
      .filter((shelf) => shelf.items.length > 0);

    const externalShelves =
      seerrCfg.enabled && seerrCfg.externalRecsEnabled
        ? (cached.externalShelves ?? [])
            .map((shelf) => ({
              ...shelf,
              items: shelf.items
                .filter((ext) => !excludedIds.has(ext.externalId))
                .map((ext, idx) => {
                  const jfId =
                    ext.mediaType === 'movie'
                      ? (externalIndex.byTmdbMovie.get(ext.tmdbId) ?? null)
                      : (externalIndex.byTmdbSeries.get(ext.tmdbId)
                          ?? (ext.tvdbId ? externalIndex.byTvdbSeries.get(ext.tvdbId) ?? null : null));
                  const req = reqByExt.get(ext.externalId);
                  const nextAvail = jfId
                    ? 'available'
                    : req?.isDownloading
                      ? 'downloading'
                      : req?.requestStatus === 'pending_approval'
                        ? 'pending_approval'
                        : req?.requestStatus === 'approved'
                          ? 'requested'
                          : ext.availability;
                  return {
                    ...ext,
                    position: idx,
                    availability: nextAvail,
                    jellyfinItemId: jfId,
                    userFeedback: fbMap.get(ext.externalId) ?? null
                  };
                })
            }))
            .filter((shelf) => shelf.items.length > 0)
        : [];

    return {
      ...cached,
      shelves: filteredShelves,
      externalShelves,
      seerrEnabled: seerrCfg.enabled,
      excludedIds: [...excludedIds]
    };
  }

  private isSyncStale(serverKey: string, userId: string, userPolicyHash: string, now = Date.now()): boolean {
    const syncState = this.repo.getSyncState(serverKey, userId);
    const policyPrefixMismatch = this.hasPolicyMismatch(syncState?.policyHash, userPolicyHash);
    return (
      !syncState?.lastSyncAt
      || now - syncState.lastSyncAt > CACHE_TTL_MS.syncFreshnessMs
      || policyPrefixMismatch
    );
  }

  private scheduleBackgroundSync(
    user: VerifiedJellyfinUser,
    accessToken: string,
    fetchImpl?: typeof fetch
  ): void {
    const syncKey = `${user.serverKey}::${user.userId}`;
    if (this.backgroundSyncs.has(syncKey)) {
      return;
    }

    let job: Promise<void> | null = null;
    job = (async () => {
      await Promise.resolve();
      try {
        await syncUserJellyfinCatalog(this.repo, user, accessToken, { fetchImpl });
        this.memoryCache.invalidateUser(user.serverKey, user.userId);
      } catch {
        // Non-fatal background refresh failure preserves last known snapshot cleanly.
      } finally {
        if (this.backgroundSyncs.get(syncKey) === job) {
          this.backgroundSyncs.delete(syncKey);
        }
      }
    })();

    this.backgroundSyncs.set(syncKey, job);
  }

  async getHomeRecommendations(
    user: VerifiedJellyfinUser,
    accessToken: string,
    options?: {
      forceRefresh?: boolean;
      sessionContext?: OrbitSessionContext;
      fetchImpl?: typeof fetch;
    }
  ): Promise<OrbitHomeResponse> {
    const startedAt = performance.now();
    const now = Date.now();
    const prefs = this.repo.getPreferences(user.serverKey, user.userId);

    if (!prefs.personalizationEnabled) {
      const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
      this.recordLatency(latencyMs);
      return {
        modelVersion: this.config.modelVersion,
        generatedAt: now,
        cacheHit: false,
        latencyMs,
        coldStart: false,
        onboardingRecommended: false,
        confidence: {
          score: 0,
          tier: 'cold_start',
          uniqueTitles: 0,
          signalStrength: 0,
          recency: 0,
          consistency: 0,
          diversity: 0,
          metadataCompleteness: 0
        },
        shelves: [],
        excludedIds: [],
        fallbackReason: 'personalization_disabled'
      };
    }

    const hasSessionOverride = Boolean(
      options?.sessionContext?.selectedGenre
      || options?.sessionContext?.recentSearchTerms?.length
      || options?.sessionContext?.preferredMediaTypes?.length
      || options?.sessionContext?.maxRuntimeMinutes
    );

    const cacheKey = 'home_default';

    // Stale-while-revalidate fast path: check per-user LRU and SQLite snapshot BEFORE blocking on network sync
    if (!options?.forceRefresh && !hasSessionOverride) {
      const syncState = this.repo.getSyncState(user.serverKey, user.userId);
      const policyMismatch = this.hasPolicyMismatch(syncState?.policyHash, user.policyHash);
      if (policyMismatch) {
        this.memoryCache.invalidateUser(user.serverKey, user.userId);
      } else {
        const cachedCatalog = this.repo.getAccessibleCatalog(user.serverKey, user.userId);
        if (cachedCatalog.length > 0) {
          const cachedAccessibleIds = new Set(cachedCatalog.map((c) => c.feature.itemId));
          const cachedFeedback = this.repo.getUserFeedback(user.serverKey, user.userId);
          const { hardExcluded: cachedExcluded } = getExcludedFeedbackSet(cachedFeedback);
          const stale = this.isSyncStale(user.serverKey, user.userId, user.policyHash, now);

          const memHit = this.readMemoryHomeCache(user.serverKey, user.userId, cacheKey, now);
          if (memHit && memHit.policyHash.startsWith(`${user.policyHash}:`)) {
            if (stale) {
              this.scheduleBackgroundSync(user, accessToken, options?.fetchImpl);
            }
            const sanitized = this.filterCachedHomeResponse(
              memHit.response,
              user.serverKey,
              user.userId,
              cachedAccessibleIds,
              cachedExcluded
            );
            const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
            this.recordLatency(latencyMs);
            return { ...sanitized, cacheHit: true, latencyMs };
          }

          const dbHit = this.repo.getRecommendationCache(user.serverKey, user.userId, cacheKey);
          if (
            dbHit
            && dbHit.policyHash.startsWith(`${user.policyHash}:`)
            && dbHit.modelVersion === this.config.modelVersion
            && dbHit.expiresAt > now
          ) {
            try {
              const parsed = JSON.parse(dbHit.payloadJson) as OrbitHomeResponse;
              this.memoryCache.set<CachedHomeMemoryEntry>(
                user.serverKey,
                user.userId,
                cacheKey,
                { policyHash: dbHit.policyHash, response: parsed },
                CACHE_TTL_MS.homeRecommendationsMs,
                now
              );
              if (stale) {
                this.scheduleBackgroundSync(user, accessToken, options?.fetchImpl);
              }
              const sanitized = this.filterCachedHomeResponse(
                parsed,
                user.serverKey,
                user.userId,
                cachedAccessibleIds,
                cachedExcluded
              );
              const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
              this.recordLatency(latencyMs);
              return { ...sanitized, cacheHit: true, latencyMs };
            } catch {
              // Fall through cleanly on corrupted JSON cache row.
            }
          }
        }
      }
    }

    const { policyHash, degraded } = await this.ensureSynced(
      user,
      accessToken,
      options?.forceRefresh,
      options?.fetchImpl
    );

    if (degraded && this.hasPolicyMismatch(policyHash, user.policyHash)) {
      this.memoryCache.invalidateUser(user.serverKey, user.userId);
      this.repo.invalidateRecommendationCache(user.serverKey, user.userId);
      const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
      this.recordLatency(latencyMs);
      return {
        modelVersion: this.config.modelVersion,
        generatedAt: now,
        cacheHit: false,
        latencyMs,
        coldStart: true,
        onboardingRecommended: false,
        confidence: {
          score: 0,
          tier: 'cold_start',
          uniqueTitles: 0,
          signalStrength: 0,
          recency: 0,
          consistency: 0,
          diversity: 0,
          metadataCompleteness: 0
        },
        shelves: [],
        externalShelves: [],
        seerrEnabled: this.repo.getSeerrConfig(user.serverKey).enabled,
        excludedIds: [],
        fallbackReason: 'policy_sync_unavailable'
      };
    }

    const catalog = this.repo.getAccessibleCatalog(user.serverKey, user.userId);
    const accessibleIds = new Set(catalog.map((c) => c.feature.itemId));
    const feedback = this.repo.getUserFeedback(user.serverKey, user.userId);
    const { hardExcluded } = getExcludedFeedbackSet(feedback);

    // Check caches after sync as well (covers post-sync cold hit with session/DB policy check)
    if (!options?.forceRefresh && !hasSessionOverride) {
      const memHit = this.readMemoryHomeCache(user.serverKey, user.userId, cacheKey, now);
      if (memHit && memHit.policyHash === policyHash) {
        const sanitized = this.filterCachedHomeResponse(
          memHit.response,
          user.serverKey,
          user.userId,
          accessibleIds,
          hardExcluded
        );
        const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
        this.recordLatency(latencyMs);
        return { ...sanitized, cacheHit: true, latencyMs };
      }

      const dbHit = this.repo.getRecommendationCache(user.serverKey, user.userId, cacheKey);
      if (dbHit && dbHit.policyHash === policyHash && dbHit.modelVersion === this.config.modelVersion && dbHit.expiresAt > now) {
        try {
          const parsed = JSON.parse(dbHit.payloadJson) as OrbitHomeResponse;
          this.memoryCache.set<CachedHomeMemoryEntry>(
            user.serverKey,
            user.userId,
            cacheKey,
            { policyHash: dbHit.policyHash, response: parsed },
            CACHE_TTL_MS.homeRecommendationsMs,
            now
          );
          const sanitized = this.filterCachedHomeResponse(
            parsed,
            user.serverKey,
            user.userId,
            accessibleIds,
            hardExcluded
          );
          const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
          this.recordLatency(latencyMs);
          return { ...sanitized, cacheHit: true, latencyMs };
        } catch {
          // Corrupted cache entry: recompute cleanly below.
        }
      }
    }

    // 3. Build features & incremental local embeddings (strictly non-blocking)
    const features = catalog.map((c) => c.feature);
    const idf = buildCorpusIdf(features);
    const featureVectors = new Map<string, SparseFeatureVector>();
    for (const f of features) {
      featureVectors.set(f.itemId, buildStructuredFeatureVector(f, idf));
    }

    const embeddings = await syncMissingEmbeddings(
      this.repo,
      user.serverKey,
      features,
      { batchLimit: 80, allowExternalProvider: false }
    );

    const events = this.repo.getUserEvents(user.serverKey, user.userId, { limit: 1500 });
    const impressions = this.repo.getImpressions(user.serverKey, user.userId, 2000);

    const exposureCounts = new Map<string, number>();
    const ignoredCounts = new Map<string, number>();
    for (const imp of impressions) {
      exposureCounts.set(imp.itemId, (exposureCounts.get(imp.itemId) ?? 0) + 1);
      if (!imp.clicked && !imp.played) {
        ignoredCounts.set(imp.itemId, (ignoredCounts.get(imp.itemId) ?? 0) + 1);
      }
    }

    const profile = buildUserProfileSnapshot({
      serverKey: user.serverKey,
      userId: user.userId,
      catalog,
      featureVectors,
      embeddings,
      events,
      feedback,
      preferences: prefs,
      sessionContext: options?.sessionContext,
      config: this.config,
      now
    });

    this.repo.saveProfileSnapshot(profile);

    const candidates = await generateCandidates({
      catalog,
      featureVectors,
      embeddings,
      profile,
      feedback,
      impressionExposureCounts: exposureCounts,
      config: this.config,
      now
    });

    const rankedCandidates: RankedRecommendation[] = candidates.map((candidate) => {
      const breakdown = scoreCandidateHybrid(candidate, {
        profile,
        featureVectors,
        embeddings,
        feedback,
        ignoredCounts,
        exposureCounts,
        config: this.config,
        now
      });
      const rec: RankedRecommendation = {
        itemId: candidate.itemId,
        candidate,
        breakdown,
        explanation: buildEvidenceExplanation(
          { candidate, breakdown, isExploration: Boolean(candidate.isExploration) },
          profile
        ),
        isExploration: Boolean(candidate.isExploration)
      };
      return rec;
    });

    const shelves = assembleOrbitShelves({
      rankedCandidates,
      catalog,
      featureVectors,
      embeddings,
      profile,
      feedback,
      config: this.config,
      explorationRatioOverride: prefs.explorationRatio,
      now
    });

    const seerrCfg = this.repo.getSeerrConfig(user.serverKey);
    let externalShelves: OrbitExternalShelf[] = [];
    if (seerrCfg.enabled && seerrCfg.externalRecsEnabled) {
      try {
        const client = this.seerr.createClient(user.serverKey, options?.fetchImpl);
        if (client) {
          let timerId: ReturnType<typeof setTimeout> | null = null;
          const timeoutPromise = new Promise<null>((resolve) => {
            timerId = setTimeout(() => resolve(null), 4000);
          });
          const extRes = await Promise.race([
            generateExternalSeerrShelf({
              repo: this.repo,
              config: seerrCfg,
              client,
              serverKey: user.serverKey,
              userId: user.userId,
              profile,
              catalog,
              idf,
              feedback,
              now
            }),
            timeoutPromise
          ]);
          if (timerId) clearTimeout(timerId);
          if (extRes?.shelf) {
            externalShelves = [extRes.shelf];
          }
        }
      } catch {
        // Seerr downtime or misconfiguration must never break local Jellyfin ORBIT shelves.
      }
    }

    const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
    this.recordLatency(latencyMs);

    const response: OrbitHomeResponse = {
      modelVersion: this.config.modelVersion,
      generatedAt: now,
      cacheHit: false,
      latencyMs,
      coldStart: profile.confidence.tier === 'cold_start',
      onboardingRecommended:
        profile.confidence.tier === 'cold_start'
        && !prefs.onboardingCompleted
        && !prefs.onboardingSkipped
        && catalog.length > 0,
      confidence: profile.confidence,
      shelves,
      externalShelves,
      seerrEnabled: seerrCfg.enabled,
      excludedIds: [...hardExcluded],
      ...(degraded ? { fallbackReason: 'sync_degraded_using_snapshot' } : {})
    };

    if (!hasSessionOverride && catalog.length > 0) {
      this.memoryCache.set<CachedHomeMemoryEntry>(
        user.serverKey,
        user.userId,
        cacheKey,
        { policyHash, response },
        CACHE_TTL_MS.homeRecommendationsMs,
        now
      );
      this.repo.saveRecommendationCache({
        serverKey: user.serverKey,
        userId: user.userId,
        cacheKey,
        modelVersion: this.config.modelVersion,
        policyHash,
        payloadJson: JSON.stringify(response),
        generatedAt: now,
        expiresAt: now + CACHE_TTL_MS.homeRecommendationsMs
      });
    }

    return response;
  }

  async getSimilarRecommendations(
    user: VerifiedJellyfinUser,
    accessToken: string,
    seedItemId: string,
    limit = 16,
    fetchImpl?: typeof fetch
  ): Promise<OrbitSimilarResponse> {
    const { policyHash, degraded } = await this.ensureSynced(user, accessToken, false, fetchImpl);
    if (degraded && this.hasPolicyMismatch(policyHash, user.policyHash)) {
      this.memoryCache.invalidateUser(user.serverKey, user.userId);
      this.repo.invalidateRecommendationCache(user.serverKey, user.userId);
      throw new OrbitAccessError('Unable to verify updated library permissions with Jellyfin.', 503);
    }

    if (!this.repo.hasUserAccessToItem(user.serverKey, user.userId, seedItemId)) {
      throw new OrbitAccessError('Media item is unavailable or outside user permissions.', 404);
    }

    const catalog = this.repo.getAccessibleCatalog(user.serverKey, user.userId);
    const seedEntry = catalog.find((c) => c.feature.itemId === seedItemId);
    if (!seedEntry) {
      throw new OrbitAccessError('Seed item not found in user library.', 404);
    }

    const features = catalog.map((c) => c.feature);
    const idf = buildCorpusIdf(features);
    const featureVectors = new Map<string, SparseFeatureVector>();
    for (const f of features) {
      featureVectors.set(f.itemId, buildStructuredFeatureVector(f, idf));
    }

    const embeddings = await syncMissingEmbeddings(
      this.repo,
      user.serverKey,
      features,
      { batchLimit: 40, allowExternalProvider: false }
    );
    const feedback = this.repo.getUserFeedback(user.serverKey, user.userId);
    const fbMap = new Map(feedback.map((f) => [f.itemId, f.feedbackType]));
    const now = Date.now();
    const prefs = this.repo.getPreferences(user.serverKey, user.userId);
    const profile =
      this.repo.getProfileSnapshot(user.serverKey, user.userId)
      ?? buildUserProfileSnapshot({
        serverKey: user.serverKey,
        userId: user.userId,
        catalog,
        featureVectors,
        embeddings,
        events: [],
        feedback,
        preferences: prefs,
        config: this.config,
        now
      });

    const simCandidates = generateSimilarCandidatesForItem({
      seedId: seedItemId,
      catalog,
      featureVectors,
      embeddings,
      feedback,
      limit
    });

    const recommendationId = `orbit-sim-${seedItemId.slice(0, 8)}`;
    const items: OrbitRecommendedItem[] = simCandidates.map((cand, idx) => {
      const breakdown = scoreCandidateHybrid(cand, {
        profile,
        featureVectors,
        embeddings,
        feedback,
        ignoredCounts: new Map(),
        exposureCounts: new Map(),
        config: this.config,
        now
      });
      return {
        item: materializeItemDto(cand.feature, cand.userState),
        recommendationId,
        shelfId: 'because_you_watched',
        position: idx,
        explanation: buildEvidenceExplanation(
          { candidate: cand, breakdown, isExploration: false },
          profile
        ),
        isExploration: false,
        userFeedback: fbMap.get(cand.itemId) ?? null
      };
    });

    return {
      seedItemId,
      seedTitle: seedEntry.feature.title,
      modelVersion: this.config.modelVersion,
      generatedAt: now,
      items
    };
  }

  async explainRecommendation(
    user: VerifiedJellyfinUser,
    accessToken: string,
    itemId: string,
    fetchImpl?: typeof fetch
  ): Promise<{
    itemId: string;
    title: string;
    explanation: OrbitExplanation;
    breakdown: ScoreBreakdown;
    topGenres: Array<{ name: string; weight: number }>;
  }> {
    const { policyHash, degraded } = await this.ensureSynced(user, accessToken, false, fetchImpl);
    if (degraded && this.hasPolicyMismatch(policyHash, user.policyHash)) {
      this.memoryCache.invalidateUser(user.serverKey, user.userId);
      this.repo.invalidateRecommendationCache(user.serverKey, user.userId);
      throw new OrbitAccessError('Unable to verify updated library permissions with Jellyfin.', 503);
    }

    if (!this.repo.hasUserAccessToItem(user.serverKey, user.userId, itemId)) {
      throw new OrbitAccessError('Media item is unavailable or outside user permissions.', 404);
    }

    const catalog = this.repo.getAccessibleCatalog(user.serverKey, user.userId);
    const target = catalog.find((c) => c.feature.itemId === itemId);
    if (!target) {
      throw new OrbitAccessError('Item not found.', 404);
    }

    const features = catalog.map((c) => c.feature);
    const idf = buildCorpusIdf(features);
    const featureVectors = new Map<string, SparseFeatureVector>();
    for (const f of features) {
      featureVectors.set(f.itemId, buildStructuredFeatureVector(f, idf));
    }

    const embeddings = await syncMissingEmbeddings(
      this.repo,
      user.serverKey,
      features,
      { batchLimit: 20, allowExternalProvider: false }
    );
    const events = this.repo.getUserEvents(user.serverKey, user.userId, { limit: 1000 });
    const feedback = this.repo.getUserFeedback(user.serverKey, user.userId);
    const prefs = this.repo.getPreferences(user.serverKey, user.userId);

    const profile = buildUserProfileSnapshot({
      serverKey: user.serverKey,
      userId: user.userId,
      catalog,
      featureVectors,
      embeddings,
      events,
      feedback,
      preferences: prefs,
      config: this.config
    });

    const simFromBestSeed = profile.likedSeedIds[0]
      ? generateSimilarCandidatesForItem({
          seedId: profile.likedSeedIds[0],
          catalog,
          featureVectors,
          embeddings,
          feedback: [],
          limit: catalog.length
        }).find((c) => c.itemId === itemId)
      : undefined;

    const candidate = simFromBestSeed ?? {
      itemId: target.feature.itemId,
      feature: target.feature,
      userState: target.userState,
      sources: ['taste'] as const,
      sourceScores: { taste: 0.5 }
    };

    const breakdown = scoreCandidateHybrid(
      {
        ...candidate,
        sources: [...candidate.sources]
      },
      {
        profile,
        featureVectors,
        embeddings,
        feedback,
        ignoredCounts: new Map(),
        exposureCounts: new Map(),
        config: this.config
      }
    );

    const explanation = buildEvidenceExplanation(
      { candidate: { ...candidate, sources: [...candidate.sources] }, breakdown, isExploration: false },
      profile
    );

    return {
      itemId,
      title: target.feature.title,
      explanation,
      breakdown,
      topGenres: profile.topGenres
    };
  }

  ingestEvents(
    user: VerifiedJellyfinUser,
    inputs: OrbitEventInput[]
  ): { accepted: number; deduplicated: number; droppedByPrivacy: number; cacheInvalidated: boolean } {
    const res = ingestUserEvents(this.repo, user, inputs, this.config);
    if (res.cacheInvalidated) {
      this.memoryCache.invalidateUser(user.serverKey, user.userId);
    }
    return res;
  }

  async submitFeedback(
    user: VerifiedJellyfinUser,
    accessToken: string,
    input: { itemId: string; feedbackType: OrbitFeedbackType | 'clear'; reason?: string },
    fetchImpl?: typeof fetch
  ): Promise<{ updated: boolean; feedbackType: OrbitFeedbackType | null }> {
    const { policyHash, degraded } = await this.ensureSynced(user, accessToken, false, fetchImpl);
    if (degraded && this.hasPolicyMismatch(policyHash, user.policyHash)) {
      this.memoryCache.invalidateUser(user.serverKey, user.userId);
      this.repo.invalidateRecommendationCache(user.serverKey, user.userId);
      throw new OrbitAccessError('Unable to verify updated library permissions with Jellyfin.', 503);
    }

    if (
      !isExternalMediaId(input.itemId)
      && this.repo.getUserCounts(user.serverKey, user.userId).accessibleItems > 0
      && !this.repo.hasUserAccessToItem(user.serverKey, user.userId, input.itemId)
    ) {
      throw new OrbitAccessError('Cannot submit feedback for an inaccessible item.', 404);
    }

    const now = Date.now();
    if (input.feedbackType === 'clear') {
      this.repo.deleteFeedback(user.serverKey, user.userId, input.itemId);
    } else {
      this.repo.upsertFeedback({
        serverKey: user.serverKey,
        userId: user.userId,
        itemId: input.itemId,
        feedbackType: input.feedbackType,
        reason: input.reason?.slice(0, 120),
        updatedAt: now
      });

      const prefs = this.repo.getPreferences(user.serverKey, user.userId);
      if (prefs.detailedTrackingEnabled && input.feedbackType !== 'like') {
        this.repo.insertEvents([
          {
            eventId: `fb:${input.feedbackType}:${input.itemId}:${now}`,
            serverKey: user.serverKey,
            userId: user.userId,
            sessionId: 'feedback',
            eventType: input.feedbackType,
            itemId: input.itemId,
            timestamp: now,
            metadata: input.reason ? { reason: input.reason.slice(0, 120) } : {}
          }
        ]);
      }
    }

    this.repo.invalidateRecommendationCache(user.serverKey, user.userId);
    this.memoryCache.invalidateUser(user.serverKey, user.userId);

    return {
      updated: true,
      feedbackType: input.feedbackType === 'clear' ? null : input.feedbackType
    };
  }

  updatePreferences(
    user: VerifiedJellyfinUser,
    patch: Partial<OrbitUserPreferences>
  ): OrbitUserPreferences {
    const current = this.repo.getPreferences(user.serverKey, user.userId);
    const merged: OrbitUserPreferences = {
      ...current,
      ...patch,
      updatedAt: Date.now()
    };
    const saved = this.repo.savePreferences(user.serverKey, user.userId, merged);
    if (typeof patch.retentionDays === 'number') {
      this.repo.applyRetentionPolicy(user.serverKey, user.userId, saved.retentionDays);
    }
    this.repo.invalidateRecommendationCache(user.serverKey, user.userId);
    this.memoryCache.invalidateUser(user.serverKey, user.userId);
    return saved;
  }

  resetUserProfile(user: VerifiedJellyfinUser): void {
    this.repo.resetUserPersonalization(user.serverKey, user.userId);
    this.memoryCache.invalidateUser(user.serverKey, user.userId);
  }

  deleteUserHistory(user: VerifiedJellyfinUser): void {
    this.repo.deleteUserHistory(user.serverKey, user.userId);
    this.memoryCache.invalidateUser(user.serverKey, user.userId);
  }

  async getStatus(
    user: VerifiedJellyfinUser,
    accessToken: string,
    options?: { runEval?: boolean; fetchImpl?: typeof fetch }
  ): Promise<OrbitStatusResponse & {
    preferences: OrbitUserPreferences;
    profileSummary: {
      topGenres: Array<{ name: string; weight: number }>;
      topDirectors: Array<{ name: string; weight: number }>;
      topThemes: Array<{ name: string; weight: number }>;
    } | null;
    baselines?: Awaited<ReturnType<typeof evaluateOfflineChronological>>['baselines'];
  }> {
    await this.ensureSynced(user, accessToken, false, options?.fetchImpl);

    const counts = this.repo.getUserCounts(user.serverKey, user.userId);
    const syncState = this.repo.getSyncState(user.serverKey, user.userId);
    const prefs = this.repo.getPreferences(user.serverKey, user.userId);
    const profile = this.repo.getProfileSnapshot(user.serverKey, user.userId);
    const latency = this.getLatencySummary();

    let latestEval = this.repo.getLatestEvaluationResult(user.serverKey, user.userId);
    if (options?.runEval || !latestEval) {
      const catalog = this.repo.getAccessibleCatalog(user.serverKey, user.userId);
      const features = catalog.map((c) => c.feature);
      const idf = buildCorpusIdf(features);
      const featureVectors = new Map<string, SparseFeatureVector>();
      for (const f of features) {
        featureVectors.set(f.itemId, buildStructuredFeatureVector(f, idf));
      }
      const embeddings = this.repo.getEmbeddingsForServer(user.serverKey, getEmbeddingModelName());
      const events = this.repo.getUserEvents(user.serverKey, user.userId, { limit: 1500 });
      const feedback = this.repo.getUserFeedback(user.serverKey, user.userId);
      const impressions = this.repo.getImpressions(user.serverKey, user.userId, 2000);
      const exposureCounts = new Map<string, number>();
      for (const imp of impressions) {
        exposureCounts.set(imp.itemId, (exposureCounts.get(imp.itemId) ?? 0) + 1);
      }

      const cachedHome = this.readMemoryHomeCache(user.serverKey, user.userId, 'home_default')?.response;
      const online = computeOnlineEvaluationMetrics({
        modelVersion: this.config.modelVersion,
        impressions,
        events,
        feedback,
        accessibleCatalogSize: catalog.length,
        shelves: cachedHome?.shelves ?? [],
        featureVectors,
        latencySamplesMs: this.latencyRing
      });

      const offline = await evaluateOfflineChronological({
        serverKey: user.serverKey,
        userId: user.userId,
        catalog,
        featureVectors,
        embeddings,
        events,
        feedback,
        preferences: prefs,
        exposureCounts,
        config: this.config
      });

      const orbitBaseline = offline.baselines.find((b) => b.name === 'orbit_hybrid');
      const mergedMetrics = {
        ...online,
        offlineRecallAt10: orbitBaseline?.recallAt10 ?? null,
        offlineNdcgAt10: orbitBaseline?.ndcgAt10 ?? null
      };

      this.repo.saveEvaluationResult(user.serverKey, user.userId, mergedMetrics, offline.baselines);
      latestEval = { metrics: mergedMetrics, baselines: offline.baselines };
    }

    return {
      healthy: true,
      modelVersion: this.repo.getActiveModelVersion(),
      semanticProvider: getSemanticProviderMode(),
      indexedItems: counts.indexedItems,
      accessibleItems: counts.accessibleItems,
      embeddedItems: counts.embeddedItems,
      eventCount: counts.eventCount,
      feedbackCount: counts.feedbackCount,
      lastSyncAt: syncState?.lastSyncAt ?? null,
      lastWorkerRunAt: syncState?.lastWorkerRunAt ?? null,
      confidence: profile?.confidence ?? null,
      metrics: latestEval.metrics,
      baselines: latestEval.baselines,
      latency,
      preferences: prefs,
      profileSummary: profile
        ? {
            topGenres: profile.topGenres,
            topDirectors: profile.topDirectors,
            topThemes: profile.topThemes
          }
        : null
    };
  }
}

const serviceInstances = new Map<string, { service: OrbitService; generation: number }>();

export function getOrbitService(explicitDbPath?: string): OrbitService {
  const key = explicitDbPath ?? process.env.ORBIT_DB_PATH ?? '__default__';
  const currentGeneration = getOrbitDbGeneration();
  const existing = serviceInstances.get(key);
  if (existing && existing.generation === currentGeneration) {
    return existing.service;
  }

  const db = openOrbitDb(explicitDbPath);
  const service = new OrbitService(new OrbitRepository(db), new OrbitMemoryCache(), DEFAULT_RANKING_CONFIG, explicitDbPath);
  serviceInstances.set(key, { service, generation: currentGeneration });
  return service;
}

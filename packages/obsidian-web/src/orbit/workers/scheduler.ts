import { randomUUID } from 'node:crypto';
import {
  DEFAULT_LOCAL_EMBEDDING_MODEL,
  DEFAULT_RANKING_CONFIG,
  getEmbeddingModelName,
  getSemanticProviderMode
} from '../core/config';
import type { RankingConfig, SparseFeatureVector } from '../core/types';
import { buildCorpusIdf, buildStructuredFeatureVector } from '../features/structured';
import { syncMissingEmbeddings } from '../features/semantic';
import { buildUserProfileSnapshot } from '../profiles/taste-model';
import type { OrbitRepository } from '../storage/repositories';
import type { OrbitMemoryCache } from '../cache/memory-cache';
import { computeOnlineEvaluationMetrics, evaluateOfflineChronological } from '../learning/evaluation';
import { OrbitSeerrService } from '../seerr/service';

export interface WorkerPassReport {
  usersProcessed: number;
  embeddingsGenerated: number;
  eventsPurged: number;
  errors: string[];
  finishedAt: number;
}

export async function runOrbitWorkerPass(
  repo: OrbitRepository,
  memoryCache?: OrbitMemoryCache,
  options?: {
    workerId?: string;
    embeddingBatchLimit?: number;
    config?: RankingConfig;
    dbPathHint?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<WorkerPassReport> {
  const workerId = options?.workerId ?? `worker-${randomUUID().slice(0, 8)}`;
  const cfg = options?.config ?? DEFAULT_RANKING_CONFIG;
  const userPairs = repo.getAllSyncedUserPairs();
  const allowExternal = getSemanticProviderMode() === 'ollama';

  let usersProcessed = 0;
  let embeddingsGenerated = 0;
  let eventsPurged = 0;
  const errors: string[] = [];

  for (const { serverKey, userId } of userPairs) {
    const acquired = repo.tryAcquireSyncLease(serverKey, userId, workerId, 120_000);
    if (!acquired) {
      continue;
    }

    try {
      const now = Date.now();
      const prefs = repo.getPreferences(serverKey, userId);

      // 1. Retention cleanup per user preference
      const retention = repo.applyRetentionPolicy(serverKey, userId, prefs.retentionDays, now);
      eventsPurged += retention.deletedEvents;

      // 2. Refresh structured IDF & incremental semantic embeddings (low CPU footprint)
      const catalog = repo.getAccessibleCatalog(serverKey, userId);
      const features = catalog.map((c) => c.feature);
      const idf = buildCorpusIdf(features);
      const featureVectors = new Map<string, SparseFeatureVector>();
      for (const f of features) {
        featureVectors.set(f.itemId, buildStructuredFeatureVector(f, idf));
      }

      const activeModel = allowExternal
        ? `ollama:${getEmbeddingModelName()}`
        : DEFAULT_LOCAL_EMBEDDING_MODEL;
      const prevEmbeddedCount = repo.getEmbeddingsForServer(serverKey, activeModel).size;
      const embeddings = await syncMissingEmbeddings(repo, serverKey, features, {
        batchLimit: options?.embeddingBatchLimit ?? 120,
        allowExternalProvider: allowExternal
      });
      const postEmbeddedCount = repo.getEmbeddingsForServer(serverKey, activeModel).size;
      embeddingsGenerated += Math.max(0, postEmbeddedCount - prevEmbeddedCount);

      // 3. Rebuild user preference profile snapshot
      const events = repo.getUserEvents(serverKey, userId, { limit: 2000 });
      const feedback = repo.getUserFeedback(serverKey, userId);
      const impressions = repo.getImpressions(serverKey, userId, 2000);

      const profile = buildUserProfileSnapshot({
        serverKey,
        userId,
        catalog,
        featureVectors,
        embeddings,
        events,
        feedback,
        preferences: prefs,
        config: cfg,
        now
      });
      repo.saveProfileSnapshot(profile);

      // 4. Refresh evaluation metrics & baselines
      const exposureCounts = new Map<string, number>();
      for (const imp of impressions) {
        exposureCounts.set(imp.itemId, (exposureCounts.get(imp.itemId) ?? 0) + 1);
      }

      const online = computeOnlineEvaluationMetrics({
        modelVersion: cfg.modelVersion,
        impressions,
        events,
        feedback,
        accessibleCatalogSize: catalog.length,
        shelves: [],
        featureVectors,
        latencySamplesMs: []
      });
      const offline = await evaluateOfflineChronological({
        serverKey,
        userId,
        catalog,
        featureVectors,
        embeddings,
        events,
        feedback,
        preferences: prefs,
        exposureCounts,
        config: cfg
      });
      const orbitBaseline = offline.baselines.find((b) => b.name === 'orbit_hybrid');
      repo.saveEvaluationResult(
        serverKey,
        userId,
        {
          ...online,
          offlineRecallAt10: orbitBaseline?.recallAt10 ?? null,
          offlineNdcgAt10: orbitBaseline?.ndcgAt10 ?? null
        },
        offline.baselines
      );

      // 5. Mark worker run timestamp and clear expired/stale in-memory entries
      const prevSync = repo.getSyncState(serverKey, userId);
      if (prevSync) {
        repo.upsertSyncState({
          ...prevSync,
          lastWorkerRunAt: now
        });
      }
      memoryCache?.invalidateUser(serverKey, userId);
      usersProcessed += 1;
    } catch (err) {
      errors.push(`${userId}: ${err instanceof Error ? err.message : 'Worker failure'}`);
    } finally {
      repo.releaseSyncLease(serverKey, userId, workerId);
    }
  }

  try {
    await new OrbitSeerrService(repo, options?.dbPathHint, options?.fetchImpl).syncAllActiveSeerrRequests(
      options?.fetchImpl,
      (err, ctx) => {
        errors.push(`seerr:${ctx.userId}: ${err instanceof Error ? err.message : 'Seerr sync failed'}`);
      }
    );
  } catch (err) {
    errors.push(`seerr: ${err instanceof Error ? err.message : 'Seerr sync failed'}`);
  }

  return {
    usersProcessed,
    embeddingsGenerated,
    eventsPurged,
    errors,
    finishedAt: Date.now()
  };
}

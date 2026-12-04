import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { DEFAULT_RANKING_CONFIG, DEFAULT_USER_PREFERENCES } from '../core/config';
import { percentile } from '../core/utilities';
import { normalizeJellyfinItem, extractUserItemState } from '../features/metadata';
import { buildCorpusIdf, buildStructuredFeatureVector } from '../features/structured';
import { computeLocalSemanticVector } from '../features/semantic';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { OrbitMemoryCache } from '../cache/memory-cache';
import { OrbitService } from '../learning/pipeline';
import { computeOnlineEvaluationMetrics, evaluateOfflineChronological } from '../learning/evaluation';
import { ingestUserEvents, isQualifiedPlay } from '../ingestion/events';
import type {
  MediaEmbeddingRecord,
  MediaFeatureRecord,
  SparseFeatureVector,
  UserAccessibleItemState,
  VerifiedJellyfinUser
} from '../core/types';

const tempDirs: string[] = [];

afterEach(() => {
  closeOrbitDb();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ORBIT evaluation framework, QDR metrics, chronological split & latency SLA', () => {
  it('computes Qualified Discovery Rate accurately excluding autoplay previews and playback errors', () => {
    expect(isQualifiedPlay('playback_progress', { positionSec: 650, durationSec: 5400 })).toBe(true);
    expect(isQualifiedPlay('playback_progress', { positionSec: 120, durationSec: 600 })).toBe(false);
    expect(isQualifiedPlay('playback_progress', { positionSec: 360, durationSec: 600 })).toBe(true); // >= 50% short runtime
    expect(isQualifiedPlay('playback_progress', { positionSec: 1200, durationSec: 5400, technicalError: true })).toBe(false);
    expect(isQualifiedPlay('playback_complete', { isAutoplayPreview: true })).toBe(false);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-qdr-'));
    tempDirs.push(dir);
    const db = openOrbitDb(path.join(dir, 'orbit.sqlite'));
    const repo = new OrbitRepository(db);
    const user: VerifiedJellyfinUser = {
      serverUrl: 'https://eval.local',
      serverKey: 'srv-eval',
      serverId: 'srv-eval',
      serverName: 'Eval',
      userId: 'u-eval',
      username: 'EvalUser',
      isAdmin: false,
      policyHash: 'pol1'
    };

    const now = Date.now();
    ingestUserEvents(repo, user, [
      { sessionId: 's1', eventType: 'impression', itemId: 'item-1', recommendationId: 'rec-1', shelfId: 'top_picks', position: 0 },
      { sessionId: 's1', eventType: 'impression', itemId: 'item-2', recommendationId: 'rec-1', shelfId: 'top_picks', position: 1 },
      { sessionId: 's1', eventType: 'click', itemId: 'item-1', recommendationId: 'rec-1' },
      { sessionId: 's1', eventType: 'playback_start', itemId: 'item-1', recommendationId: 'rec-1' },
      { sessionId: 's1', eventType: 'playback_progress', itemId: 'item-1', recommendationId: 'rec-1', metadata: { positionSec: 900, durationSec: 5400 } },
      { sessionId: 's1', eventType: 'playback_error', itemId: 'item-2', recommendationId: 'rec-1', metadata: { technicalError: true } }
    ]);

    const metrics = computeOnlineEvaluationMetrics({
      impressions: repo.getImpressions(user.serverKey, user.userId),
      events: repo.getUserEvents(user.serverKey, user.userId),
      feedback: [],
      accessibleCatalogSize: 20,
      shelves: [],
      featureVectors: new Map(),
      latencySamplesMs: [8, 12, 18, 22],
      now
    });

    expect(metrics.sampleImpressions).toBe(2);
    expect(metrics.qualifiedDiscoveryRate).toBeCloseTo(0.5, 3);
    expect(metrics.clickThroughRate).toBeCloseTo(0.5, 3);
  });

  it('performs leak-free chronological train/holdout evaluation against 4 baselines and hits warm latency < 300ms on 250 titles', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-bench-'));
    tempDirs.push(dir);
    const db = openOrbitDb(path.join(dir, 'orbit.sqlite'));
    const repo = new OrbitRepository(db);

    const genresPool = [
      ['Sci-Fi', 'Thriller'],
      ['Comedy', 'Romance'],
      ['Mystery', 'Crime'],
      ['Documentary', 'History'],
      ['Horror', 'Supernatural']
    ];

    const now = Date.now();
    const catalog: Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }> = [];
    const features: MediaFeatureRecord[] = [];

    for (let i = 0; i < 250; i += 1) {
      const gIdx = i % genresPool.length;
      const isWatchedUserHistory = i < 40 && gIdx === 0; // Strong historical preference for Sci-Fi Thriller cluster 0
      const dto: BaseItemDto = {
        Id: `item-${i}`,
        Name: `Catalog Title ${i}`,
        Type: i % 5 === 0 ? 'Series' : 'Movie',
        Genres: genresPool[gIdx],
        Overview:
          gIdx === 0
            ? 'Deep space astronaut confronts paranoia, isolation and a time paradox.'
            : `Storyline number ${i} exploring interpersonal drama.`,
        ProductionYear: 2005 + (i % 20),
        CommunityRating: 6.2 + ((i * 7) % 30) / 10,
        DateCreated: new Date(now - (250 - i) * 86_400_000).toISOString(),
        People: [{ Name: `Director ${i % 12}`, Type: 'Director' }],
        UserData: {
          Key: `item-${i}`,
          Played: isWatchedUserHistory,
          IsFavorite: isWatchedUserHistory && i < 15,
          LastPlayedDate: isWatchedUserHistory
            ? new Date(now - (45 - i) * 86_400_000).toISOString()
            : undefined
        }
      };

      const feat = normalizeJellyfinItem('srv-bench', dto, now)!;
      const state = extractUserItemState(dto, undefined, now)!;
      features.push(feat);
      catalog.push({ feature: feat, userState: state });
    }

    repo.upsertMediaFeatures(features);
    const { accessibleHash } = repo.replaceUserAccessibleSnapshot(
      'srv-bench',
      'u-bench',
      catalog.map((c) => c.userState)
    );
    repo.upsertSyncState({
      serverKey: 'srv-bench',
      userId: 'u-bench',
      lastSyncAt: now,
      lastFullSyncAt: now,
      lastWorkerRunAt: now,
      policyHash: `pol-bench:${accessibleHash}`,
      itemCount: catalog.length,
      status: 'ok',
      lastError: null
    });

    const idf = buildCorpusIdf(features);
    const vectors = new Map<string, SparseFeatureVector>();
    const embeddings = new Map<string, MediaEmbeddingRecord>();
    for (const f of features) {
      vectors.set(f.itemId, buildStructuredFeatureVector(f, idf));
      const vec = computeLocalSemanticVector(f);
      embeddings.set(f.itemId, {
        itemId: f.itemId,
        serverKey: 'srv-bench',
        modelVersion: 'orbit-local-semantic-v1',
        contentHash: f.contentHash,
        dimensions: vec.length,
        vector: vec,
        updatedAt: now
      });
    }

    const offline = await evaluateOfflineChronological({
      serverKey: 'srv-bench',
      userId: 'u-bench',
      catalog,
      featureVectors: vectors,
      embeddings,
      events: [],
      feedback: [],
      preferences: DEFAULT_USER_PREFERENCES,
      exposureCounts: new Map(),
      config: DEFAULT_RANKING_CONFIG
    });

    expect(offline.holdoutCount).toBeGreaterThan(0);
    expect(offline.baselines).toHaveLength(5);
    const orbitRes = offline.baselines.find((b) => b.name === 'orbit_hybrid')!;
    const recentRes = offline.baselines.find((b) => b.name === 'recently_added')!;
    expect(orbitRes.recallAt10).toBeGreaterThanOrEqual(recentRes.recallAt10);

    // Measure actual warm API service p50 & p95 across 30 consecutive calls on 250-item catalog
    const service = new OrbitService(repo, new OrbitMemoryCache());
    const benchUser: VerifiedJellyfinUser = {
      serverUrl: 'https://bench.local',
      serverKey: 'srv-bench',
      serverId: 'srv-bench',
      serverName: 'Bench',
      userId: 'u-bench',
      username: 'BenchUser',
      isAdmin: false,
      policyHash: 'pol-bench'
    };

    const coldRes = await service.getHomeRecommendations(benchUser, 'tok');
    expect(coldRes.shelves.length).toBeGreaterThanOrEqual(4);

    const warmLatencies: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      const t0 = performance.now();
      const res = await service.getHomeRecommendations(benchUser, 'tok');
      const dt = performance.now() - t0;
      expect(res.cacheHit).toBe(true);
      warmLatencies.push(dt);
    }
    warmLatencies.sort((a, b) => a - b);
    const p50 = percentile(warmLatencies, 50);
    const p95 = percentile(warmLatencies, 95);
    expect(p95).toBeLessThan(300);
    expect(p50).toBeLessThan(100);
  });
});

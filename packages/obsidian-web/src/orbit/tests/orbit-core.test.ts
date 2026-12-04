import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { DEFAULT_LOCAL_EMBEDDING_MODEL, DEFAULT_RANKING_CONFIG, DEFAULT_USER_PREFERENCES } from '../core/config';
import { SlidingWindowRateLimiter } from '../core/utilities';
import { ingestUserEvents } from '../ingestion/events';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { runOrbitWorkerPass } from '../workers/scheduler';
import {
  computeBayesianQualityPrior,
  cosineSparseVectors,
  exponentialDecay,
  normalizeSparseVector
} from '../core/normalization';
import { computeItemSimilarity } from '../core/similarity';
import { extractUserItemState, normalizeJellyfinItem } from '../features/metadata';
import { buildCorpusIdf, buildStructuredFeatureVector } from '../features/structured';
import { computeLocalSemanticVector, generateFeatureEmbedding } from '../features/semantic';
import { buildUserProfileSnapshot } from '../profiles/taste-model';
import { estimatePreferenceConfidence } from '../profiles/confidence';
import { generateCandidates } from '../candidates/generators';
import { scoreCandidateHybrid } from '../ranking/hybrid-ranker';
import { rerankWithMmr } from '../ranking/diversity';
import { buildEvidenceExplanation } from '../ranking/explanations';
import { assembleOrbitShelves } from '../ranking/shelves';
import type {
  MediaEmbeddingRecord,
  MediaFeatureRecord,
  OrbitEvent,
  OrbitFeedbackRecord,
  RankedRecommendation,
  SparseFeatureVector,
  UserAccessibleItemState
} from '../core/types';

function makeFeature(
  id: string,
  title: string,
  opts: Partial<BaseItemDto> & { genres?: string[]; tags?: string[]; overview?: string; year?: number }
): { feature: MediaFeatureRecord; userState: UserAccessibleItemState } {
  const dto: BaseItemDto = {
    Id: id,
    Name: title,
    Type: opts.Type ?? 'Movie',
    Genres: opts.genres ?? ['Drama'],
    Tags: opts.tags ?? [],
    Overview: opts.overview ?? '',
    ProductionYear: opts.year ?? 2022,
    RunTimeTicks: opts.RunTimeTicks ?? 66_000_000_000,
    CommunityRating: opts.CommunityRating,
    CriticRating: opts.CriticRating,
    DateCreated: opts.DateCreated ?? new Date().toISOString(),
    ParentId: opts.ParentId,
    People: opts.People,
    Studios: opts.Studios,
    UserData: opts.UserData
  };
  const feature = normalizeJellyfinItem('srv1', dto)!;
  const userState = extractUserItemState(dto)!;
  return { feature, userState };
}

describe('ORBIT core ML, similarity, user modeling, ranking, MMR & explanations', () => {
  it('computes L2 normalization, Bayesian quality prior without penalizing unrated items, and temporal decay', () => {
    const norm = normalizeSparseVector({ a: 3, b: 4 });
    expect(norm.a).toBeCloseTo(0.6, 5);
    expect(norm.b).toBeCloseTo(0.8, 5);
    expect(cosineSparseVectors(norm, { a: 3, b: 4 })).toBeCloseTo(1, 5);

    const missingPrior = computeBayesianQualityPrior(null, null);
    const highPrior = computeBayesianQualityPrior(8.8, 92);
    expect(missingPrior).toBeCloseTo(0.62, 2);
    expect(highPrior).toBeGreaterThan(missingPrior);

    expect(exponentialDecay(0, 30)).toBeCloseTo(1, 5);
    expect(exponentialDecay(30 * 86_400_000, 30)).toBeCloseTo(0.5, 5);
  });

  it('captures thematic cross-genre semantic similarity beyond raw genre tags and dampens common genres via IDF', () => {
    const a = makeFeature('m1', 'Moon Base Zero', {
      genres: ['Sci-Fi', 'Drama'],
      year: 2019,
      overview: 'An astronaut is stranded and isolated on an orbital outpost struggling with paranoia and survival.'
    });
    const b = makeFeature('m2', 'Winter Cabin 1988', {
      genres: ['Thriller', 'Mystery'],
      year: 2020,
      overview: 'During a freezing storm, a researcher trapped alone in an isolated station confronts paranoia and survival.'
    });
    const c = makeFeature('m3', 'Beach Comedy', {
      genres: ['Comedy', 'Drama'],
      year: 2024,
      overview: 'Friends organize an absurd slapstick wedding weekend in sunny California.'
    });

    const idf = buildCorpusIdf([a.feature, b.feature, c.feature]);
    expect(idf.get('genre:drama')).toBeLessThan(idf.get('genre:thriller') ?? 99);

    const vecA = buildStructuredFeatureVector(a.feature, idf);
    const vecB = buildStructuredFeatureVector(b.feature, idf);
    const vecC = buildStructuredFeatureVector(c.feature, idf);

    const embA = computeLocalSemanticVector(a.feature);
    const embB = computeLocalSemanticVector(b.feature);
    const embC = computeLocalSemanticVector(c.feature);

    const simAB = computeItemSimilarity({ a: a.feature, b: b.feature, vecA, vecB, embA, embB });
    const simAC = computeItemSimilarity({
      a: a.feature,
      b: c.feature,
      vecA,
      vecB: vecC,
      embA,
      embB: embC
    });

    expect(simAB.semanticCosine).toBeGreaterThan(simAC.semanticCosine);
    expect(simAB.sharedThemes).toContain('Isolation & Confinement');
    expect(simAB.overall).toBeGreaterThan(simAC.overall);
  });

  it('prevents series episode explosion, ignores technical errors & autoplay previews, and bounds confidence per item', () => {
    const sciFiMovie = makeFeature('m1', 'Arrival Point', {
      genres: ['Sci-Fi', 'Mystery'],
      People: [{ Name: 'Denis V', Type: 'Director' }],
      UserData: { Key: 'm1', Played: true, IsFavorite: true, PlayCount: 2, LastPlayedDate: new Date().toISOString() }
    });
    const hugeSitcom = makeFeature('s1', 'Long Sitcom', {
      Type: 'Series',
      genres: ['Comedy'],
      UserData: { Key: 's1', Played: true, PlayCount: 1 }
    });
    hugeSitcom.userState.completedEpisodeCount = 240;

    const failedItem = makeFeature('m2', 'Buffered Mystery', {
      genres: ['Horror'],
      UserData: { Key: 'm2', Played: false }
    });

    const catalog = [sciFiMovie, hugeSitcom, failedItem];
    const vectors = new Map<string, SparseFeatureVector>();
    const idf = buildCorpusIdf(catalog.map((c) => c.feature));
    for (const item of catalog) {
      vectors.set(item.feature.itemId, buildStructuredFeatureVector(item.feature, idf));
    }

    const now = Date.now();
    const events: OrbitEvent[] = [
      {
        eventId: 'e1',
        serverKey: 'srv1',
        userId: 'u1',
        sessionId: 'sess1',
        eventType: 'playback_error',
        itemId: 'm2',
        timestamp: now - 1000,
        metadata: { technicalError: true }
      },
      {
        eventId: 'e2',
        serverKey: 'srv1',
        userId: 'u1',
        sessionId: 'sess1',
        eventType: 'autoplay_preview',
        itemId: 'm2',
        timestamp: now - 500,
        metadata: { isAutoplayPreview: true }
      },
      {
        eventId: 'e3',
        serverKey: 'srv1',
        userId: 'u1',
        sessionId: 'sess1',
        eventType: 'playback_progress',
        itemId: 'm2',
        timestamp: now - 200,
        metadata: { positionSec: 20, durationSec: 5000, technicalError: true }
      }
    ];

    const profile = buildUserProfileSnapshot({
      serverKey: 'srv1',
      userId: 'u1',
      catalog,
      featureVectors: vectors,
      embeddings: new Map(),
      events,
      feedback: [],
      preferences: DEFAULT_USER_PREFERENCES,
      now
    });

    // Technical failures and autoplay previews must NOT pollute negativeVector
    expect(Object.keys(profile.negativeVector)).toHaveLength(0);
    // Favorite + rewatched movie must remain competitive against 240 episodes
    expect(profile.longTermVector['genre:sci_fi']).toBeGreaterThan(0);

    // Repeating same title 50 times gives bounded confidence vs 12 diverse titles
    const singleTitleMap = new Map<string, number>([['m1', 150]]);
    const singleConf = estimatePreferenceConfidence({
      itemInteractionWeights: singleTitleMap,
      mostRecentSignalAgeDays: 1,
      genresTouchedCount: 1,
      positiveSignalRatio: 1,
      avgCompleteness: 0.8,
      hasOnboardingPrefs: false
    });
    expect(singleConf.score).toBeLessThan(0.55);
  });

  it('runs candidate generation, hybrid ranking, MMR diversity, evidence explanations, and cold-start shelves', async () => {
    const now = Date.now();
    const liked = makeFeature('liked-1', 'Blade Echo', {
      genres: ['Sci-Fi', 'Thriller'],
      overview: 'A detective hunts rogue androids inside a neon dystopia.',
      People: [{ Name: 'R. Scott', Type: 'Director' }],
      CommunityRating: 8.5,
      UserData: { Key: 'liked-1', Played: true, IsFavorite: true, LastPlayedDate: new Date(now - 3 * 86_400_000).toISOString() }
    });
    const franchise1 = makeFeature('c1', 'Blade Runner Two', {
      genres: ['Sci-Fi', 'Thriller'],
      ParentId: 'col-blade',
      CommunityRating: 8.3,
      overview: 'Androids and conspiracy inside a dystopian metropolis.'
    });
    const franchise2 = makeFeature('c2', 'Blade Runner Three', {
      genres: ['Sci-Fi', 'Thriller'],
      ParentId: 'col-blade',
      CommunityRating: 8.2,
      overview: 'Another cyberpunk detective hunts replicants in neon streets.'
    });
    const franchise3 = makeFeature('c3', 'Blade Runner Four', {
      genres: ['Sci-Fi', 'Thriller'],
      ParentId: 'col-blade',
      CommunityRating: 8.1,
      overview: 'Final cyberpunk replicant hunt across rain-soaked rooftops.'
    });
    const diverseMatch = makeFeature('c4', 'Time Fracture', {
      genres: ['Sci-Fi', 'Mystery'],
      People: [{ Name: 'R. Scott', Type: 'Director' }],
      CommunityRating: 8.4,
      overview: 'An astrophysicist solves a temporal paradox and psychological conspiracy.'
    });
    const exploreBridge = makeFeature('c5', 'Polar Outpost', {
      genres: ['Adventure', 'Horror'],
      CommunityRating: 7.9,
      overview: 'Trapped researchers confront paranoia and isolation at an Antarctic station.'
    });
    const disliked = makeFeature('c6', 'Disliked Slapstick', {
      genres: ['Comedy'],
      CommunityRating: 6.5
    });

    const catalog = [liked, franchise1, franchise2, franchise3, diverseMatch, exploreBridge, disliked];
    const idf = buildCorpusIdf(catalog.map((c) => c.feature));
    const vectors = new Map<string, SparseFeatureVector>();
    const embeddings = new Map<string, MediaEmbeddingRecord>();
    for (const c of catalog) {
      vectors.set(c.feature.itemId, buildStructuredFeatureVector(c.feature, idf));
      const vec = computeLocalSemanticVector(c.feature);
      embeddings.set(c.feature.itemId, {
        itemId: c.feature.itemId,
        serverKey: 'srv1',
        modelVersion: 'orbit-local-semantic-v1',
        contentHash: c.feature.contentHash,
        dimensions: vec.length,
        vector: vec,
        updatedAt: now
      });
    }

    const feedback: OrbitFeedbackRecord[] = [
      { serverKey: 'srv1', userId: 'u1', itemId: 'c6', feedbackType: 'not_interested', updatedAt: now }
    ];

    const profile = buildUserProfileSnapshot({
      serverKey: 'srv1',
      userId: 'u1',
      catalog,
      featureVectors: vectors,
      embeddings,
      events: [],
      feedback,
      preferences: DEFAULT_USER_PREFERENCES,
      now
    });

    const candidates = await generateCandidates({
      catalog,
      featureVectors: vectors,
      embeddings,
      profile,
      feedback,
      impressionExposureCounts: new Map(),
      config: DEFAULT_RANKING_CONFIG,
      now
    });

    // Disliked / Not Interested item must NEVER enter eligible discovery candidates
    expect(candidates.some((c) => c.itemId === 'c6')).toBe(false);

    const ranked: RankedRecommendation[] = candidates.map((cand) => {
      const breakdown = scoreCandidateHybrid(cand, {
        profile,
        featureVectors: vectors,
        embeddings,
        feedback,
        ignoredCounts: new Map(),
        exposureCounts: new Map(),
        config: DEFAULT_RANKING_CONFIG,
        now
      });
      return {
        itemId: cand.itemId,
        candidate: cand,
        breakdown,
        explanation: buildEvidenceExplanation({ candidate: cand, breakdown, isExploration: Boolean(cand.isExploration) }, profile),
        isExploration: Boolean(cand.isExploration)
      };
    });

    const mmr = rerankWithMmr(ranked, {
      lambda: 0.75,
      limit: 4,
      maxPerCollection: 2,
      featureVectors: vectors,
      embeddings
    });

    // Collection cap enforces max 2 from col-blade so diverseMatch gets promoted cleanly
    const bladeCount = mmr.filter((m) => m.candidate.feature.collectionId === 'col-blade').length;
    expect(bladeCount).toBeLessThanOrEqual(2);
    expect(mmr[0]?.explanation.summary.length).toBeGreaterThan(8);

    // Cold-start user fallback with empty history still produces non-empty shelves
    const emptyProfile = buildUserProfileSnapshot({
      serverKey: 'srv1',
      userId: 'cold',
      catalog: catalog.map((c) => ({ ...c, userState: { ...c.userState, played: false, isFavorite: false } })),
      featureVectors: vectors,
      embeddings,
      events: [],
      feedback: [],
      preferences: DEFAULT_USER_PREFERENCES,
      now
    });
    const coldShelves = assembleOrbitShelves({
      rankedCandidates: ranked,
      catalog,
      featureVectors: vectors,
      embeddings,
      profile: emptyProfile,
      feedback: [],
      config: DEFAULT_RANKING_CONFIG,
      now
    });
    expect(coldShelves.length).toBeGreaterThan(0);
    expect(coldShelves[0]!.items[0]!.explanation.reasonCode).not.toBe('rewatch');
  });

  it('bounds SlidingWindowRateLimiter keys via LRU eviction under key bursts (BH-21)', () => {
    const limiter = new SlidingWindowRateLimiter(2, 60_000, 3);
    const now = 1_000_000;

    expect(limiter.allow('hot', now)).toBe(true);
    expect(limiter.allow('cold-1', now + 1)).toBe(true);
    expect(limiter.allow('cold-2', now + 2)).toBe(true);
    // Touch 'hot' so it remains more recent than 'cold-1' and hits max 2/window limit
    expect(limiter.allow('hot', now + 3)).toBe(true);
    // Adding 'cold-3' evicts oldest ('cold-1'), keeping size <= 3 and keeping 'hot' enforced
    expect(limiter.allow('cold-3', now + 4)).toBe(true);
    expect(limiter.allow('hot', now + 5)).toBe(false);
    // 'cold-1' was evicted so its window starts fresh
    expect(limiter.allow('cold-1', now + 6)).toBe(true);
  });

  it('does not invalidate recommendation cache when ingesting duplicate events (BH-23)', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-dedup-'));
    try {
      const db = openOrbitDb(path.join(tmpDir, 'orbit.sqlite'));
      const repo = new OrbitRepository(db);
      const user = {
        serverUrl: 'https://jf.local',
        serverKey: 'srv-dedup',
        serverId: 'srv-dedup',
        serverName: 'Test',
        userId: 'u-dedup',
        username: 'u-dedup',
        isAdmin: false,
        policyHash: ''
      };

      const first = ingestUserEvents(repo, user, [
        {
          eventId: 'evt-complete-1',
          sessionId: 'sess-1',
          eventType: 'playback_complete',
          itemId: 'item-42',
          timestamp: Date.now()
        }
      ]);
      expect(first.accepted).toBe(1);
      expect(first.deduplicated).toBe(0);
      expect(first.cacheInvalidated).toBe(true);

      const retry = ingestUserEvents(repo, user, [
        {
          eventId: 'evt-complete-1',
          sessionId: 'sess-1',
          eventType: 'playback_complete',
          itemId: 'item-42',
          timestamp: Date.now()
        }
      ]);
      expect(retry.accepted).toBe(0);
      expect(retry.deduplicated).toBe(1);
      expect(retry.cacheInvalidated).toBe(false);
    } finally {
      closeOrbitDb();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces maxPerCollection strictly and avoids mutating input breakdown mmrScore in rerankWithMmr (BH-33)', () => {
    const mk = (id: string, score: number, collectionId?: string) => {
      const f = makeFeature(id, `Title ${id}`, { genres: ['Sci-Fi'] });
      f.feature.collectionId = collectionId ?? null;
      return {
        feat: f,
        rec: {
          itemId: id,
          candidate: {
            itemId: id,
            feature: f.feature,
            userState: f.userState,
            sources: ['taste'] as Array<'taste'>,
            sourceScores: { taste: score }
          },
          breakdown: {
            tasteSimilarity: score,
            likedContentSimilarity: 0,
            contextualRelevance: 0,
            qualityPrior: 0,
            novelty: 0,
            freshness: 0,
            penalties: 0,
            penaltyReasons: [],
            rawScore: score,
            mmrScore: score,
            modelVersion: 'test'
          },
          explanation: { summary: 'test', reasonCode: 'taste_match' as const, evidenceTags: [], confidenceLabel: 'moderate' as const },
          isExploration: false
        }
      };
    };

    const items = [mk('c1', 0.9, 'saga'), mk('c2', 0.85, 'saga'), mk('c3', 0.8, 'saga'), mk('other', 0.4, 'other-col')];
    const vectors = new Map<string, SparseFeatureVector>(items.map((x) => [x.rec.itemId, { 'genre:sci-fi': 1 }]));
    const recs = items.map((x) => x.rec);

    const reranked = rerankWithMmr(recs, {
      limit: 4,
      maxPerCollection: 2,
      featureVectors: vectors,
      embeddings: new Map()
    });

    expect(reranked.map((r) => r.itemId)).toEqual(['c1', 'c2', 'other']);
    // Input candidates remain unmutated
    expect(recs[3]!.breakdown.mmrScore).toBe(0.4);
  });

  it('guards external embedding fetches against SSRF/redirects/NaN vectors (BH-35) and counts worker embeddings accurately (BH-36)', async () => {
    const prevMode = process.env.ORBIT_SEMANTIC_PROVIDER;
    const prevEndpoint = process.env.ORBIT_EMBEDDING_ENDPOINT;
    const sample = makeFeature('m-emb', 'Orbital Glass', {
      genres: ['Sci-Fi'],
      overview: 'Astronaut trapped in isolated orbital station'
    }).feature;

    try {
      process.env.ORBIT_SEMANTIC_PROVIDER = 'ollama';
      process.env.ORBIT_EMBEDDING_ENDPOINT = 'http://169.254.169.254/latest/meta-data';
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const ssrfBlocked = await generateFeatureEmbedding(sample, { allowExternalProvider: true });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(ssrfBlocked?.modelVersion).toBe(DEFAULT_LOCAL_EMBEDDING_MODEL);

      process.env.ORBIT_EMBEDDING_ENDPOINT = 'https://ollama.internal.test';
      // Still wait: *.internal is blocked by SSRF guard! Use a valid host for NaN vector fallback test:
      process.env.ORBIT_EMBEDDING_ENDPOINT = 'https://ollama.example.test';
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ embedding: [Number.NaN, ...Array.from({ length: 15 }, () => 1)] }),
          { status: 200 }
        )
      );
      const nanFallback = await generateFeatureEmbedding(sample, { allowExternalProvider: true });
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://ollama.example.test/api/embeddings',
        expect.objectContaining({ redirect: 'error' })
      );
      expect(nanFallback?.modelVersion).toBe(DEFAULT_LOCAL_EMBEDDING_MODEL);
      expect(nanFallback?.vector.every((n) => Number.isFinite(n))).toBe(true);
      fetchSpy.mockRestore();
    } finally {
      if (prevMode === undefined) delete process.env.ORBIT_SEMANTIC_PROVIDER;
      else process.env.ORBIT_SEMANTIC_PROVIDER = prevMode;
      if (prevEndpoint === undefined) delete process.env.ORBIT_EMBEDDING_ENDPOINT;
      else process.env.ORBIT_EMBEDDING_ENDPOINT = prevEndpoint;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-worker-bh36-'));
    try {
      const db = openOrbitDb(path.join(tmpDir, 'orbit.sqlite'));
      const repo = new OrbitRepository(db);
      const f1 = makeFeature('w1', 'First Film', { genres: ['Drama'], overview: 'Family drama' });
      const f2 = makeFeature('w2', 'Second Film', { genres: ['Sci-Fi'], overview: 'Space survival' });
      repo.upsertMediaFeatures([
        { ...f1.feature, serverKey: 'srv-w' },
        { ...f2.feature, serverKey: 'srv-w' }
      ]);
      repo.replaceUserAccessibleSnapshot('srv-w', 'u-w', [f1.userState, f2.userState]);
      repo.upsertSyncState({
        serverKey: 'srv-w',
        userId: 'u-w',
        lastSyncAt: Date.now(),
        lastFullSyncAt: Date.now(),
        lastWorkerRunAt: null,
        policyHash: 'pol-w',
        itemCount: 2,
        status: 'ok',
        lastError: null
      });

      const report = await runOrbitWorkerPass(repo, undefined, { workerId: 'w-test' });
      expect(report.usersProcessed).toBe(1);
      expect(report.embeddingsGenerated).toBe(2);
      expect(report.errors).toEqual([]);
      // Lease is released cleanly after worker pass
      expect(repo.tryAcquireSyncLease('srv-w', 'u-w', 'w-other', 60_000)).toBe(true);
    } finally {
      closeOrbitDb();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

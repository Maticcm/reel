import { DEFAULT_MODEL_VERSION, DEFAULT_RANKING_CONFIG } from '../core/config';
import {
  clamp,
  computeBayesianQualityPrior,
  cosineSparseVectors
} from '../core/normalization';
import { percentile } from '../core/utilities';
import type {
  BaselineComparisonResult,
  EvaluationMetrics,
  MediaEmbeddingRecord,
  MediaFeatureRecord,
  OrbitEvent,
  OrbitFeedbackRecord,
  OrbitShelf,
  OrbitUserPreferences,
  RankingConfig,
  SparseFeatureVector,
  UserAccessibleItemState
} from '../core/types';
import type { ImpressionRow } from '../storage/repositories';
import { buildUserProfileSnapshot } from '../profiles/taste-model';
import { generateCandidates } from '../candidates/generators';
import { scoreCandidateHybrid } from '../ranking/hybrid-ranker';
import { rerankWithMmr } from '../ranking/diversity';

function computeListDiversity(
  itemIds: string[],
  featureVectors: Map<string, SparseFeatureVector>
): number {
  if (itemIds.length < 2) return 0;
  let simSum = 0;
  let pairs = 0;
  for (let i = 0; i < itemIds.length; i += 1) {
    for (let j = i + 1; j < itemIds.length; j += 1) {
      const a = featureVectors.get(itemIds[i]!) ?? {};
      const b = featureVectors.get(itemIds[j]!) ?? {};
      simSum += clamp(cosineSparseVectors(a, b), 0, 1);
      pairs += 1;
    }
  }
  return pairs === 0 ? 0 : Math.round((1 - simSum / pairs) * 1000) / 1000;
}

export function computeOnlineEvaluationMetrics(input: {
  modelVersion?: string;
  impressions: ImpressionRow[];
  events: OrbitEvent[];
  feedback: OrbitFeedbackRecord[];
  accessibleCatalogSize: number;
  shelves: OrbitShelf[];
  featureVectors: Map<string, SparseFeatureVector>;
  latencySamplesMs: number[];
  now?: number;
}): EvaluationMetrics {
  const now = input.now ?? Date.now();
  const impCount = input.impressions.length;
  const clicks = input.impressions.filter((i) => i.clicked).length;
  const plays = input.impressions.filter((i) => i.played).length;
  const qualified = input.impressions.filter((i) => i.qualifiedPlay).length;

  const fbTotal = input.feedback.length;
  const fbPos = input.feedback.filter((f) => f.feedbackType === 'like').length;
  const fbNeg = input.feedback.filter(
    (f) => f.feedbackType === 'dislike' || f.feedbackType === 'not_interested'
  ).length;

  const shownByItem = new Map<string, { shown: number; clicked: number }>();
  for (const imp of input.impressions) {
    const curr = shownByItem.get(imp.itemId) ?? { shown: 0, clicked: 0 };
    curr.shown += 1;
    if (imp.clicked) curr.clicked += 1;
    shownByItem.set(imp.itemId, curr);
  }

  let fatiguedItems = 0;
  for (const s of shownByItem.values()) {
    if (s.shown >= 3 && s.clicked === 0) fatiguedItems += 1;
  }

  const allShownIds = new Set<string>();
  for (const shelf of input.shelves) {
    for (const entry of shelf.items) {
      if (entry.item.Id) allShownIds.add(entry.item.Id);
    }
  }
  const topIds = (input.shelves[0]?.items ?? [])
    .map((e) => e.item.Id)
    .filter((id): id is string => Boolean(id));

  const sortedLat = [...input.latencySamplesMs].sort((a, b) => a - b);

  return {
    modelVersion: input.modelVersion ?? DEFAULT_MODEL_VERSION,
    evaluatedAt: now,
    qualifiedDiscoveryRate: impCount > 0 ? Math.round((qualified / impCount) * 1000) / 1000 : 0,
    clickThroughRate: impCount > 0 ? Math.round((clicks / impCount) * 1000) / 1000 : 0,
    recToPlayConversion: impCount > 0 ? Math.round((plays / impCount) * 1000) / 1000 : 0,
    positiveFeedbackRate: fbTotal > 0 ? Math.round((fbPos / fbTotal) * 1000) / 1000 : 0,
    negativeFeedbackRate: fbTotal > 0 ? Math.round((fbNeg / fbTotal) * 1000) / 1000 : 0,
    intraListDiversity: computeListDiversity(topIds, input.featureVectors),
    catalogCoverage:
      input.accessibleCatalogSize > 0
        ? Math.round((allShownIds.size / input.accessibleCatalogSize) * 1000) / 1000
        : 0,
    repeatFatigueRate:
      shownByItem.size > 0
        ? Math.round((fatiguedItems / shownByItem.size) * 1000) / 1000
        : 0,
    offlineRecallAt10: null,
    offlineNdcgAt10: null,
    latencyP50Ms: percentile(sortedLat, 50),
    latencyP95Ms: percentile(sortedLat, 95),
    sampleImpressions: impCount,
    sampleInteractions: input.events.length
  };
}

function scoreRankList(
  predictedIds: string[],
  holdoutSet: Set<string>,
  featureVectors: Map<string, SparseFeatureVector>,
  exposureCounts: Map<string, number>,
  catalogSize: number
): { recallAt10: number; ndcgAt10: number; ild: number; novelty: number; coverage: number } {
  const top10 = predictedIds.slice(0, 10);
  const hits = top10.filter((id) => holdoutSet.has(id)).length;
  const recallAt10 = holdoutSet.size > 0 ? hits / holdoutSet.size : 0;

  let dcg = 0;
  for (let i = 0; i < top10.length; i += 1) {
    if (holdoutSet.has(top10[i]!)) {
      dcg += 1 / Math.log2(i + 2);
    }
  }
  let idcg = 0;
  for (let i = 0; i < Math.min(10, holdoutSet.size); i += 1) {
    idcg += 1 / Math.log2(i + 2);
  }
  const ndcgAt10 = idcg > 0 ? dcg / idcg : 0;

  const ild = computeListDiversity(top10, featureVectors);
  let noveltySum = 0;
  for (const id of top10) {
    noveltySum += 1 / (1 + (exposureCounts.get(id) ?? 0));
  }
  const novelty = top10.length > 0 ? noveltySum / top10.length : 0;
  const coverage = catalogSize > 0 ? top10.length / catalogSize : 0;

  return {
    recallAt10: Math.round(recallAt10 * 1000) / 1000,
    ndcgAt10: Math.round(ndcgAt10 * 1000) / 1000,
    ild: Math.round(ild * 1000) / 1000,
    novelty: Math.round(novelty * 1000) / 1000,
    coverage: Math.round(coverage * 1000) / 1000
  };
}

/**
 * Strictly chronological train/holdout offline benchmark avoiding future leakage.
 * Compares ORBIT Hybrid+MMR against Recently Added, Metadata Similarity, Simple Genre,
 * and Confidence-Adjusted Ratings baselines.
 */
export async function evaluateOfflineChronological(input: {
  serverKey: string;
  userId: string;
  catalog: Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }>;
  featureVectors: Map<string, SparseFeatureVector>;
  embeddings: Map<string, MediaEmbeddingRecord>;
  events: OrbitEvent[];
  feedback: OrbitFeedbackRecord[];
  preferences: OrbitUserPreferences;
  exposureCounts: Map<string, number>;
  config?: RankingConfig;
}): Promise<{
  holdoutCount: number;
  baselines: BaselineComparisonResult[];
}> {
  const cfg = input.config ?? DEFAULT_RANKING_CONFIG;

  // Gather chronologically ordered positive items
  const positiveTimeline: Array<{ itemId: string; ts: number }> = [];
  const seenPos = new Set<string>();

  for (const c of input.catalog) {
    if (c.userState.played || c.userState.isFavorite || c.userState.likes === true) {
      const ts = c.userState.lastPlayedMs ?? c.feature.dateCreatedMs ?? 1;
      positiveTimeline.push({ itemId: c.feature.itemId, ts });
      seenPos.add(c.feature.itemId);
    }
  }
  for (const ev of input.events) {
    if (
      (ev.eventType === 'playback_complete' || ev.eventType === 'rewatch')
      && !seenPos.has(ev.itemId)
    ) {
      positiveTimeline.push({ itemId: ev.itemId, ts: ev.timestamp });
      seenPos.add(ev.itemId);
    }
  }

  positiveTimeline.sort((a, b) => a.ts - b.ts);
  if (positiveTimeline.length < 4) {
    return { holdoutCount: 0, baselines: [] };
  }

  const splitIdx = Math.max(2, Math.floor(positiveTimeline.length * 0.7));
  const trainSet = new Set(positiveTimeline.slice(0, splitIdx).map((p) => p.itemId));
  const holdoutSet = new Set(positiveTimeline.slice(splitIdx).map((p) => p.itemId));
  const splitTimestamp = positiveTimeline[splitIdx]!.ts;

  // Build masked training catalog (pretend holdout titles are unwatched)
  const trainCatalog = input.catalog.map((entry) => {
    const isTrain = trainSet.has(entry.feature.itemId);
    if (isTrain) return entry;
    return {
      feature: entry.feature,
      userState: {
        ...entry.userState,
        played: false,
        isFavorite: false,
        likes: null,
        playCount: 0,
        lastPlayedMs: null
      }
    };
  });

  const trainEvents = input.events.filter((e) => e.timestamp < splitTimestamp);
  const trainFeedback = input.feedback.filter((f) => !holdoutSet.has(f.itemId));

  const trainProfile = buildUserProfileSnapshot({
    serverKey: input.serverKey,
    userId: input.userId,
    catalog: trainCatalog,
    featureVectors: input.featureVectors,
    embeddings: input.embeddings,
    events: trainEvents,
    feedback: trainFeedback,
    preferences: input.preferences,
    config: cfg,
    now: splitTimestamp
  });

  // 1. ORBIT Hybrid + MMR
  const candidates = await generateCandidates({
    catalog: trainCatalog,
    featureVectors: input.featureVectors,
    embeddings: input.embeddings,
    profile: trainProfile,
    feedback: trainFeedback,
    impressionExposureCounts: input.exposureCounts,
    config: cfg,
    now: splitTimestamp
  });

  const ranked = rerankWithMmr(
    candidates.map((cand) => ({
      itemId: cand.itemId,
      candidate: cand,
      breakdown: scoreCandidateHybrid(cand, {
        profile: trainProfile,
        featureVectors: input.featureVectors,
        embeddings: input.embeddings,
        feedback: trainFeedback,
        ignoredCounts: new Map(),
        exposureCounts: input.exposureCounts,
        config: cfg,
        now: splitTimestamp
      }),
      explanation: {
        summary: '',
        reasonCode: 'taste_match',
        evidenceTags: [],
        confidenceLabel: 'moderate'
      },
      isExploration: Boolean(cand.isExploration)
    })),
    {
      lambda: cfg.mmrLambda,
      limit: 10,
      featureVectors: input.featureVectors,
      embeddings: input.embeddings
    }
  ).map((r) => r.itemId);

  const unwatchedEvalPool = trainCatalog.filter((c) => !trainSet.has(c.feature.itemId));

  // Baseline 1: Recently Added
  const recentBaseline = [...unwatchedEvalPool]
    .sort((a, b) => b.feature.dateCreatedMs - a.feature.dateCreatedMs)
    .slice(0, 10)
    .map((c) => c.feature.itemId);

  // Baseline 2: Simple Genre Matching
  const trainGenres = new Set(
    trainCatalog
      .filter((c) => trainSet.has(c.feature.itemId))
      .flatMap((c) => c.feature.genres.map((g) => g.toLowerCase()))
  );
  const genreBaseline = [...unwatchedEvalPool]
    .sort((a, b) => {
      const ga = a.feature.genres.filter((g) => trainGenres.has(g.toLowerCase())).length;
      const gb = b.feature.genres.filter((g) => trainGenres.has(g.toLowerCase())).length;
      return gb - ga;
    })
    .slice(0, 10)
    .map((c) => c.feature.itemId);

  // Baseline 3: Pure Metadata Cosine Similarity
  const metadataBaseline = [...unwatchedEvalPool]
    .sort((a, b) => {
      const sa = cosineSparseVectors(
        input.featureVectors.get(a.feature.itemId) ?? {},
        trainProfile.longTermVector
      );
      const sb = cosineSparseVectors(
        input.featureVectors.get(b.feature.itemId) ?? {},
        trainProfile.longTermVector
      );
      return sb - sa;
    })
    .slice(0, 10)
    .map((c) => c.feature.itemId);

  // Baseline 4: Confidence-Adjusted Quality Ratings
  const ratingBaseline = [...unwatchedEvalPool]
    .sort((a, b) => {
      const ra = computeBayesianQualityPrior(a.feature.communityRating, a.feature.criticRating);
      const rb = computeBayesianQualityPrior(b.feature.communityRating, b.feature.criticRating);
      return rb - ra;
    })
    .slice(0, 10)
    .map((c) => c.feature.itemId);

  const catalogSize = Math.max(1, unwatchedEvalPool.length);
  const evaluateList = (
    name: BaselineComparisonResult['name'],
    list: string[]
  ): BaselineComparisonResult => {
    const m = scoreRankList(list, holdoutSet, input.featureVectors, input.exposureCounts, catalogSize);
    return {
      name,
      recallAt10: m.recallAt10,
      ndcgAt10: m.ndcgAt10,
      coverage: m.coverage,
      intraListDiversity: m.ild,
      novelty: m.novelty
    };
  };

  return {
    holdoutCount: holdoutSet.size,
    baselines: [
      evaluateList('orbit_hybrid', ranked),
      evaluateList('recently_added', recentBaseline),
      evaluateList('metadata_similarity', metadataBaseline),
      evaluateList('simple_genre', genreBaseline),
      evaluateList('confidence_rating', ratingBaseline)
    ]
  };
}

import {
  clamp,
  computeBayesianQualityPrior,
  cosineDenseVectors,
  cosineSparseVectors,
  exponentialDecay
} from '../core/normalization';
import { computeItemSimilarity } from '../core/similarity';
import type {
  CandidateItem,
  CandidateSource,
  MediaEmbeddingRecord,
  MediaFeatureRecord,
  OrbitFeedbackRecord,
  RankingConfig,
  SimilarityEvidence,
  SparseFeatureVector,
  UserAccessibleItemState,
  UserProfileSnapshot
} from '../core/types';

export interface CollaborativeCandidateProvider {
  readonly enabled: boolean;
  generateCandidates(userId: string, limit: number): Promise<Array<{ itemId: string; score: number }>>;
}

export interface CandidateGenerationInput {
  catalog: Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }>;
  featureVectors: Map<string, SparseFeatureVector>;
  embeddings: Map<string, MediaEmbeddingRecord>;
  profile: UserProfileSnapshot;
  feedback: OrbitFeedbackRecord[];
  impressionExposureCounts: Map<string, number>;
  config: RankingConfig;
  collaborativeProvider?: CollaborativeCandidateProvider;
  now?: number;
}

export function getExcludedFeedbackSet(feedback: OrbitFeedbackRecord[]): {
  hardExcluded: Set<string>;
  disliked: Set<string>;
} {
  const hardExcluded = new Set<string>();
  const disliked = new Set<string>();

  for (const fb of feedback) {
    if (fb.feedbackType === 'not_interested' || fb.feedbackType === 'hide') {
      hardExcluded.add(fb.itemId);
    } else if (fb.feedbackType === 'dislike') {
      hardExcluded.add(fb.itemId);
      disliked.add(fb.itemId);
    }
  }
  return { hardExcluded, disliked };
}

function recordCandidate(
  pool: Map<string, CandidateItem>,
  entry: { feature: MediaFeatureRecord; userState: UserAccessibleItemState },
  source: CandidateSource,
  score: number,
  extra?: {
    seedItemId?: string;
    seedTitle?: string;
    similarityEvidence?: SimilarityEvidence;
    isExploration?: boolean;
  }
): void {
  const id = entry.feature.itemId;
  const existing = pool.get(id);
  if (!existing) {
    pool.set(id, {
      itemId: id,
      feature: entry.feature,
      userState: entry.userState,
      sources: [source],
      sourceScores: { [source]: score },
      seedItemId: extra?.seedItemId,
      seedTitle: extra?.seedTitle,
      similarityEvidence: extra?.similarityEvidence,
      isExploration: extra?.isExploration
    });
    return;
  }

  if (!existing.sources.includes(source)) {
    existing.sources.push(source);
  }
  existing.sourceScores[source] = Math.max(existing.sourceScores[source] ?? 0, score);

  if (
    extra?.similarityEvidence
    && (!existing.similarityEvidence || extra.similarityEvidence.overall > existing.similarityEvidence.overall)
  ) {
    existing.seedItemId = extra.seedItemId;
    existing.seedTitle = extra.seedTitle;
    existing.similarityEvidence = extra.similarityEvidence;
  }
  if (extra?.isExploration && existing.sources.length === 1) {
    existing.isExploration = true;
  } else if (source !== 'exploration') {
    existing.isExploration = false;
  }
}

function scoreProfileFit(
  featureVec: SparseFeatureVector,
  itemEmb: number[] | undefined,
  profileVec: SparseFeatureVector,
  profileEmb: number[]
): number {
  const sparseSim = clamp(cosineSparseVectors(featureVec, profileVec), 0, 1);
  if (itemEmb && profileEmb.length > 0 && itemEmb.length === profileEmb.length) {
    const embSim = clamp((cosineDenseVectors(itemEmb, profileEmb) + 0.15) / 1.15, 0, 1);
    return 0.65 * sparseSim + 0.35 * embSim;
  }
  return sparseSim;
}

export async function generateCandidates(
  input: CandidateGenerationInput
): Promise<CandidateItem[]> {
  const now = input.now ?? Date.now();
  const { hardExcluded } = getExcludedFeedbackSet(input.feedback);
  const catalogById = new Map(input.catalog.map((c) => [c.feature.itemId, c]));

  const eligible = input.catalog.filter(
    ({ feature, userState }) => !userState.played && !hardExcluded.has(feature.itemId)
  );

  const pool = new Map<string, CandidateItem>();
  const isColdStart =
    Object.keys(input.profile.longTermVector).length === 0
    && Object.keys(input.profile.recentVector).length === 0;

  // Generator A: Long-term Taste Matches
  const tasteScored = eligible
    .map((entry) => {
      const vec = input.featureVectors.get(entry.feature.itemId) ?? {};
      const emb = input.embeddings.get(entry.feature.itemId)?.vector;
      const fit = isColdStart
        ? computeBayesianQualityPrior(entry.feature.communityRating, entry.feature.criticRating)
        : scoreProfileFit(vec, emb, input.profile.longTermVector, input.profile.longTermEmbedding);
      return { entry, score: fit };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 60);

  for (const { entry, score } of tasteScored) {
    recordCandidate(pool, entry, 'taste', score);
  }

  // Generator B: Similar Content to Strongly Liked Seeds
  const seedIds = input.profile.likedSeedIds.slice(0, 3);
  const simBest = new Map<string, {
    entry: { feature: MediaFeatureRecord; userState: UserAccessibleItemState };
    evidence: SimilarityEvidence;
    seedId: string;
    seedTitle: string;
  }>();

  for (const seedId of seedIds) {
    const seedEntry = catalogById.get(seedId);
    const seedVec = input.featureVectors.get(seedId);
    if (!seedEntry || !seedVec) continue;
    const seedEmb = input.embeddings.get(seedId)?.vector;

    for (const candidateEntry of eligible) {
      if (candidateEntry.feature.itemId === seedId) continue;
      const candVec = input.featureVectors.get(candidateEntry.feature.itemId) ?? {};
      const candEmb = input.embeddings.get(candidateEntry.feature.itemId)?.vector;
      const evidence = computeItemSimilarity({
        a: seedEntry.feature,
        b: candidateEntry.feature,
        vecA: seedVec,
        vecB: candVec,
        embA: seedEmb,
        embB: candEmb
      });
      if (evidence.overall < 0.14) continue;
      const prev = simBest.get(candidateEntry.feature.itemId);
      if (!prev || evidence.overall > prev.evidence.overall) {
        simBest.set(candidateEntry.feature.itemId, {
          entry: candidateEntry,
          evidence,
          seedId,
          seedTitle: seedEntry.feature.title
        });
      }
    }
  }

  for (const sim of [...simBest.values()].sort((a, b) => b.evidence.overall - a.evidence.overall).slice(0, 50)) {
    recordCandidate(pool, sim.entry, 'similarity', sim.evidence.overall, {
      seedItemId: sim.seedId,
      seedTitle: sim.seedTitle,
      similarityEvidence: sim.evidence
    });
  }

  // Generator C: Recent & Session Interests
  const activeRecentVec =
    Object.keys(input.profile.sessionVector).length > 0
      ? input.profile.sessionVector
      : input.profile.recentVector;

  if (Object.keys(activeRecentVec).length > 0) {
    const recentScored = eligible
      .map((entry) => {
        const vec = input.featureVectors.get(entry.feature.itemId) ?? {};
        const emb = input.embeddings.get(entry.feature.itemId)?.vector;
        const recentFit = scoreProfileFit(
          vec,
          emb,
          input.profile.recentVector,
          input.profile.recentEmbedding
        );
        const sessionFit = clamp(cosineSparseVectors(vec, input.profile.sessionVector), 0, 1);
        return {
          entry,
          score: Object.keys(input.profile.sessionVector).length > 0
            ? 0.55 * recentFit + 0.45 * sessionFit
            : recentFit
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 45);

    for (const { entry, score } of recentScored) {
      if (score > 0.05) {
        recordCandidate(pool, entry, 'recent', score);
      }
    }
  }

  // Generator D: New in Library (library DateCreated freshness combined with user fit)
  const freshScored = eligible
    .filter(({ feature }) => feature.dateCreatedMs > 0)
    .map((entry) => {
      const ageMs = Math.max(0, now - entry.feature.dateCreatedMs);
      const freshness = exponentialDecay(ageMs, input.config.freshnessHalfLifeDays);
      const vec = input.featureVectors.get(entry.feature.itemId) ?? {};
      const emb = input.embeddings.get(entry.feature.itemId)?.vector;
      const fit = isColdStart
        ? computeBayesianQualityPrior(entry.feature.communityRating, entry.feature.criticRating)
        : scoreProfileFit(vec, emb, input.profile.longTermVector, input.profile.longTermEmbedding);
      return {
        entry,
        score: 0.6 * freshness + 0.4 * fit
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 40);

  for (const { entry, score } of freshScored) {
    recordCandidate(pool, entry, 'freshness', score);
  }

  // Generator E: Hidden Gems (low exposure paired with strong taste fit + quality prior)
  const hiddenGemScored = eligible
    .map((entry) => {
      const exposures = input.impressionExposureCounts.get(entry.feature.itemId) ?? 0;
      const underExposedScore = 1 / (1 + exposures + entry.userState.playCount * 2);
      const quality = computeBayesianQualityPrior(
        entry.feature.communityRating,
        entry.feature.criticRating
      );
      const vec = input.featureVectors.get(entry.feature.itemId) ?? {};
      const emb = input.embeddings.get(entry.feature.itemId)?.vector;
      const fit = isColdStart
        ? 0.5
        : scoreProfileFit(vec, emb, input.profile.longTermVector, input.profile.longTermEmbedding);
      const negSim = clamp(cosineSparseVectors(vec, input.profile.negativeVector), 0, 1);

      // Must combine low exposure with quality AND reasonable user relevance (never quality=low junk)
      const score = underExposedScore * (0.55 * quality + 0.45 * fit) * (1 - negSim * 0.7);
      return { entry, score, quality };
    })
    .filter((x) => x.quality >= 0.58)
    .sort((a, b) => b.score - a.score)
    .slice(0, 35);

  for (const { entry, score } of hiddenGemScored) {
    recordCandidate(pool, entry, 'hidden_gems', score);
  }

  // Generator F: Controlled Exploration (adjacent thematic/semantic fit outside dominant top genre)
  const dominantGenres = new Set(
    input.profile.topGenres.slice(0, 2).map((g) => g.name.toLowerCase())
  );
  const explorationScored = eligible
    .filter(({ feature }) => {
      const exposures = input.impressionExposureCounts.get(feature.itemId) ?? 0;
      return exposures < 3;
    })
    .map((entry) => {
      const vec = input.featureVectors.get(entry.feature.itemId) ?? {};
      const emb = input.embeddings.get(entry.feature.itemId)?.vector;
      const sharesDominantGenre = entry.feature.genres.some((g) => dominantGenres.has(g.toLowerCase()));
      const semanticBridge =
        emb && input.profile.longTermEmbedding.length === emb.length
          ? clamp((cosineDenseVectors(emb, input.profile.longTermEmbedding) + 0.15) / 1.15, 0, 1)
          : 0;
      const quality = computeBayesianQualityPrior(
        entry.feature.communityRating,
        entry.feature.criticRating
      );
      const negSim = clamp(cosineSparseVectors(vec, input.profile.negativeVector), 0, 1);
      const noveltyBoost = sharesDominantGenre ? 0.45 : 1.0;
      const score =
        noveltyBoost * (0.45 * semanticBridge + 0.40 * quality + 0.15 * entry.feature.completeness) * (1 - negSim);
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);

  for (const { entry, score } of explorationScored) {
    recordCandidate(pool, entry, 'exploration', score, { isExploration: true });
  }

  // Future Extension Point — Opt-In Collaborative Filtering (off by default)
  if (input.collaborativeProvider?.enabled) {
    try {
      const collabItems = await input.collaborativeProvider.generateCandidates(
        input.profile.userId,
        25
      );
      for (const c of collabItems) {
        const entry = catalogById.get(c.itemId);
        if (entry && !entry.userState.played && !hardExcluded.has(entry.feature.itemId)) {
          recordCandidate(pool, entry, 'collaborative', clamp(c.score, 0, 1));
        }
      }
    } catch {
      // Collaborative provider is strictly optional.
    }
  }

  return [...pool.values()];
}

export function generateSimilarCandidatesForItem(input: {
  seedId: string;
  catalog: Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }>;
  featureVectors: Map<string, SparseFeatureVector>;
  embeddings: Map<string, MediaEmbeddingRecord>;
  feedback: OrbitFeedbackRecord[];
  limit?: number;
}): CandidateItem[] {
  const seedEntry = input.catalog.find((c) => c.feature.itemId === input.seedId);
  if (!seedEntry) return [];

  const { hardExcluded } = getExcludedFeedbackSet(input.feedback);
  const seedVec = input.featureVectors.get(input.seedId) ?? {};
  const seedEmb = input.embeddings.get(input.seedId)?.vector;

  const matches: Array<{ item: CandidateItem; sim: number }> = [];
  for (const entry of input.catalog) {
    if (entry.feature.itemId === input.seedId) continue;
    if (hardExcluded.has(entry.feature.itemId)) continue;

    const evidence = computeItemSimilarity({
      a: seedEntry.feature,
      b: entry.feature,
      vecA: seedVec,
      vecB: input.featureVectors.get(entry.feature.itemId) ?? {},
      embA: seedEmb,
      embB: input.embeddings.get(entry.feature.itemId)?.vector
    });

    if (evidence.overall <= 0.05) continue;

    matches.push({
      sim: evidence.overall,
      item: {
        itemId: entry.feature.itemId,
        feature: entry.feature,
        userState: entry.userState,
        sources: ['similarity'],
        sourceScores: { similarity: evidence.overall },
        seedItemId: seedEntry.feature.itemId,
        seedTitle: seedEntry.feature.title,
        similarityEvidence: evidence
      }
    });
  }

  matches.sort((a, b) => b.sim - a.sim);
  return matches.slice(0, input.limit ?? 18).map((m) => m.item);
}

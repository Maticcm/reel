import { DEFAULT_RANKING_CONFIG } from '../core/config';
import {
  clamp,
  computeBayesianQualityPrior,
  cosineDenseVectors,
  cosineSparseVectors,
  exponentialDecay
} from '../core/normalization';
import type {
  CandidateItem,
  MediaEmbeddingRecord,
  OrbitFeedbackRecord,
  RankingConfig,
  ScoreBreakdown,
  SparseFeatureVector,
  UserProfileSnapshot
} from '../core/types';

export interface LearningToRankModel {
  readonly modelId: string;
  readonly isReady: boolean;
  scoreCandidate(breakdown: ScoreBreakdown, candidate: CandidateItem): number;
}

export interface ContextualBanditPolicy {
  readonly enabled: boolean;
  selectStrategyWeights(confidenceScore: number): Record<string, number>;
}

export interface HybridRankingContext {
  profile: UserProfileSnapshot;
  featureVectors: Map<string, SparseFeatureVector>;
  embeddings: Map<string, MediaEmbeddingRecord>;
  feedback: OrbitFeedbackRecord[];
  ignoredCounts: Map<string, number>;
  exposureCounts: Map<string, number>;
  config?: RankingConfig;
  ltrModel?: LearningToRankModel;
  now?: number;
}

export function scoreCandidateHybrid(
  candidate: CandidateItem,
  ctx: HybridRankingContext
): ScoreBreakdown {
  const cfg = ctx.config ?? DEFAULT_RANKING_CONFIG;
  const now = ctx.now ?? Date.now();
  const { feature, userState } = candidate;

  const vec = ctx.featureVectors.get(feature.itemId) ?? {};
  const emb = ctx.embeddings.get(feature.itemId)?.vector;

  const isColdStart = Object.keys(ctx.profile.longTermVector).length === 0;

  // 1. Taste Similarity (long-term structured + semantic)
  const sparseTaste = isColdStart ? 0.45 : clamp(cosineSparseVectors(vec, ctx.profile.longTermVector), 0, 1);
  const embTaste =
    !isColdStart && emb && ctx.profile.longTermEmbedding.length === emb.length
      ? clamp((cosineDenseVectors(emb, ctx.profile.longTermEmbedding) + 0.15) / 1.15, 0, 1)
      : 0;
  const tasteSimilarity = embTaste > 0 ? 0.65 * sparseTaste + 0.35 * embTaste : sparseTaste;

  // 2. Liked Content Similarity (direct item-to-liked-seed proximity)
  const likedContentSimilarity = clamp(
    candidate.similarityEvidence?.overall ?? candidate.sourceScores.similarity ?? tasteSimilarity * 0.6,
    0,
    1
  );

  // 3. Contextual Relevance (recent + active session signals)
  const hasSession = Object.keys(ctx.profile.sessionVector).length > 0;
  const sparseRecent = clamp(cosineSparseVectors(vec, ctx.profile.recentVector), 0, 1);
  const sparseSession = hasSession ? clamp(cosineSparseVectors(vec, ctx.profile.sessionVector), 0, 1) : 0;
  const embRecent =
    emb && ctx.profile.recentEmbedding.length === emb.length
      ? clamp((cosineDenseVectors(emb, ctx.profile.recentEmbedding) + 0.15) / 1.15, 0, 1)
      : 0;
  const combinedRecent = embRecent > 0 ? 0.65 * sparseRecent + 0.35 * embRecent : sparseRecent;
  const contextualRelevance = isColdStart
    ? 0.4
    : hasSession
      ? 0.55 * combinedRecent + 0.45 * sparseSession
      : combinedRecent;

  // 4. Bayesian Quality Prior (missing ratings smoothly default to 0.62 — never penalized)
  const qualityPrior = computeBayesianQualityPrior(
    feature.communityRating,
    feature.criticRating
  );

  // 5. Novelty (inverse exposure + exploration distance)
  const exposures = ctx.exposureCounts.get(feature.itemId) ?? 0;
  const novelty = clamp(
    (1 / (1 + exposures * 0.45)) * (candidate.isExploration ? 1.0 : 0.72),
    0,
    1
  );

  // 6. Library Freshness (time since DateCreated in Jellyfin, NOT release decade)
  const ageMs = feature.dateCreatedMs > 0 ? Math.max(0, now - feature.dateCreatedMs) : 365 * 86_400_000;
  const freshness = clamp(exponentialDecay(ageMs, cfg.freshnessHalfLifeDays), 0, 1);

  // Confidence-aware blend adjustment for cold-start safety
  const conf = ctx.profile.confidence.score;
  const personalizationGain = 0.45 + 0.55 * conf;

  // Penalties (strictly targeted to negative preference & repetition fatigue)
  const penaltyReasons: string[] = [];
  let penalties = 0;

  const feedbackRecord = ctx.feedback.find((f) => f.itemId === feature.itemId);
  if (feedbackRecord?.feedbackType === 'dislike' || feedbackRecord?.feedbackType === 'not_interested') {
    penalties += cfg.penalties.explicitDislike;
    penaltyReasons.push(`explicit_${feedbackRecord.feedbackType}`);
  } else {
    const negSim = clamp(cosineSparseVectors(vec, ctx.profile.negativeVector), 0, 1);
    if (negSim > 0.38) {
      const p = (negSim - 0.38) * 0.42;
      penalties += p;
      penaltyReasons.push('negative_profile_similarity');
    }
  }

  const ignored = ctx.ignoredCounts.get(feature.itemId) ?? 0;
  if (ignored >= 2) {
    const p = Math.min(0.28, (ignored - 1) * cfg.penalties.ignoredImpressionsWeight);
    penalties += p;
    penaltyReasons.push('repeated_ignored_impressions');
  }

  if (exposures >= 4) {
    const p = Math.min(0.2, (exposures - 3) * cfg.penalties.excessExposureWeight);
    penalties += p;
    penaltyReasons.push('excessive_exposure');
  }

  // Slight tie-breaker for incomplete/in-progress series doesn't over-penalize anything
  if (userState.played) {
    penalties += 0.1;
    penaltyReasons.push('already_played');
  }

  const w = cfg.weights;
  const rawScore =
    w.tasteSimilarity * (tasteSimilarity * personalizationGain)
    + w.likedContentSimilarity * (likedContentSimilarity * personalizationGain)
    + w.contextualRelevance * contextualRelevance
    + w.qualityPrior * qualityPrior
    + w.novelty * novelty
    + w.freshness * freshness
    - penalties;

  const breakdown: ScoreBreakdown = {
    tasteSimilarity: Math.round(tasteSimilarity * 1000) / 1000,
    likedContentSimilarity: Math.round(likedContentSimilarity * 1000) / 1000,
    contextualRelevance: Math.round(contextualRelevance * 1000) / 1000,
    qualityPrior: Math.round(qualityPrior * 1000) / 1000,
    novelty: Math.round(novelty * 1000) / 1000,
    freshness: Math.round(freshness * 1000) / 1000,
    penalties: Math.round(penalties * 1000) / 1000,
    penaltyReasons,
    rawScore: Math.round(rawScore * 10000) / 10000,
    modelVersion: cfg.modelVersion
  };

  if (ctx.ltrModel?.isReady) {
    breakdown.rawScore = ctx.ltrModel.scoreCandidate(breakdown, candidate);
  }

  return breakdown;
}

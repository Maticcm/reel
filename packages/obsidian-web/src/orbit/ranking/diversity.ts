import { clamp, cosineDenseVectors, cosineSparseVectors } from '../core/normalization';
import type {
  MediaEmbeddingRecord,
  RankedRecommendation,
  SparseFeatureVector
} from '../core/types';

export interface MmrOptions {
  lambda?: number;
  limit?: number;
  maxPerCollection?: number;
  maxPerPrimaryGenre?: number;
  featureVectors: Map<string, SparseFeatureVector>;
  embeddings: Map<string, MediaEmbeddingRecord>;
}

function itemPairSimilarity(
  a: RankedRecommendation,
  b: RankedRecommendation,
  featureVectors: Map<string, SparseFeatureVector>,
  embeddings: Map<string, MediaEmbeddingRecord>
): number {
  const vecA = featureVectors.get(a.itemId) ?? {};
  const vecB = featureVectors.get(b.itemId) ?? {};
  const sparseSim = clamp(cosineSparseVectors(vecA, vecB), 0, 1);

  const embA = embeddings.get(a.itemId)?.vector;
  const embB = embeddings.get(b.itemId)?.vector;
  const denseSim =
    embA && embB && embA.length === embB.length
      ? clamp((cosineDenseVectors(embA, embB) + 0.15) / 1.15, 0, 1)
      : 0;

  const sameCollection =
    a.candidate.feature.collectionId
    && b.candidate.feature.collectionId
    && a.candidate.feature.collectionId === b.candidate.feature.collectionId
      ? 0.25
      : 0;

  const base = denseSim > 0 ? 0.65 * sparseSim + 0.35 * denseSim : sparseSim;
  return clamp(base + sameCollection, 0, 1);
}

/**
 * Maximal Marginal Relevance:
 *   MMR(item) = lambda * relevanceScore(item) - (1 - lambda) * maxSimilarity(item, selected)
 * combined with collection/franchise & dominant-genre caps.
 */
export function rerankWithMmr(
  candidates: RankedRecommendation[],
  options: MmrOptions
): RankedRecommendation[] {
  const lambda = clamp(options.lambda ?? 0.75, 0.2, 1.0);
  const limit = Math.max(1, options.limit ?? 16);
  const maxPerCollection = Math.max(1, options.maxPerCollection ?? 2);
  const maxPerPrimaryGenre = Math.max(2, options.maxPerPrimaryGenre ?? 5);

  if (candidates.length === 0) return [];

  const remaining = [...candidates].sort((a, b) => b.breakdown.rawScore - a.breakdown.rawScore);
  const selected: RankedRecommendation[] = [];
  const collectionCounts = new Map<string, number>();
  const primaryGenreCounts = new Map<string, number>();

  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = -1;
    let bestMmr = Number.NEGATIVE_INFINITY;

    const findBest = (enforceGenreCap: boolean) => {
      for (let i = 0; i < remaining.length; i += 1) {
        const cand = remaining[i]!;
        const colId = cand.candidate.feature.collectionId;
        if (colId && (collectionCounts.get(colId) ?? 0) >= maxPerCollection) {
          continue;
        }

        const primaryGenre = cand.candidate.feature.genres[0]?.toLowerCase() ?? '';
        if (
          enforceGenreCap
          && primaryGenre
          && (primaryGenreCounts.get(primaryGenre) ?? 0) >= maxPerPrimaryGenre
          && remaining.length > limit - selected.length
        ) {
          continue;
        }

        let maxSim = 0;
        for (const picked of selected) {
          const sim = itemPairSimilarity(cand, picked, options.featureVectors, options.embeddings);
          if (sim > maxSim) maxSim = sim;
        }

        const mmrScore = lambda * cand.breakdown.rawScore - (1 - lambda) * maxSim;
        if (mmrScore > bestMmr) {
          bestMmr = mmrScore;
          bestIdx = i;
        }
      }
    };

    findBest(true);

    // Relax only dominant-genre cap if needed, while preserving maxPerCollection when items exist
    if (bestIdx === -1) {
      findBest(false);
    }

    if (bestIdx === -1) {
      if (selected.length > 0) break;
      bestIdx = 0;
      bestMmr = remaining[0]!.breakdown.rawScore;
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    if (!chosen) break;

    selected.push({
      ...chosen,
      breakdown: {
        ...chosen.breakdown,
        mmrScore: Math.round(bestMmr * 10000) / 10000
      }
    });

    const colId = chosen.candidate.feature.collectionId;
    if (colId) {
      collectionCounts.set(colId, (collectionCounts.get(colId) ?? 0) + 1);
    }
    const primaryGenre = chosen.candidate.feature.genres[0]?.toLowerCase() ?? '';
    if (primaryGenre) {
      primaryGenreCounts.set(primaryGenre, (primaryGenreCounts.get(primaryGenre) ?? 0) + 1);
    }
  }

  return selected;
}

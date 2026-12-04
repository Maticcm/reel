import { randomUUID } from 'node:crypto';
import { computeBayesianQualityPrior, clamp } from '../core/normalization';
import type {
  CandidateItem,
  MediaEmbeddingRecord,
  OrbitFeedbackRecord,
  OrbitRecommendedItem,
  OrbitShelf,
  OrbitShelfId,
  RankedRecommendation,
  RankingConfig,
  SparseFeatureVector,
  UserAccessibleItemState,
  UserProfileSnapshot,
  MediaFeatureRecord
} from '../core/types';
import { materializeItemDto } from '../features/metadata';
import { rerankWithMmr } from './diversity';
import { buildEvidenceExplanation } from './explanations';
import { getExcludedFeedbackSet } from '../candidates/generators';

export interface ShelfAssemblyInput {
  rankedCandidates: RankedRecommendation[];
  catalog: Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }>;
  featureVectors: Map<string, SparseFeatureVector>;
  embeddings: Map<string, MediaEmbeddingRecord>;
  profile: UserProfileSnapshot;
  feedback: OrbitFeedbackRecord[];
  config: RankingConfig;
  explorationRatioOverride?: number;
  now?: number;
}

function toPublicItems(
  recs: RankedRecommendation[],
  shelfId: OrbitShelfId,
  recommendationId: string,
  feedbackByItem: Map<string, OrbitFeedbackRecord>
): OrbitRecommendedItem[] {
  return recs.map((r, position) => ({
    item: materializeItemDto(r.candidate.feature, r.candidate.userState),
    recommendationId,
    shelfId,
    position,
    explanation: r.explanation,
    isExploration: r.isExploration,
    userFeedback: feedbackByItem.get(r.itemId)?.feedbackType ?? null
  }));
}

function buildRewatchShelf(input: {
  catalog: Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }>;
  hardExcluded: Set<string>;
  feedbackByItem: Map<string, OrbitFeedbackRecord>;
  now: number;
}): OrbitShelf | null {
  const candidates = input.catalog
    .filter(
      ({ feature, userState }) =>
        userState.played
        && !input.hardExcluded.has(feature.itemId)
        && (userState.isFavorite || userState.likes === true || userState.playCount >= 1)
    )
    .map(({ feature, userState }) => {
      const fb = input.feedbackByItem.get(feature.itemId);
      const favBoost = userState.isFavorite || fb?.feedbackType === 'like' ? 0.35 : 0;
      const ageDays = userState.lastPlayedMs
        ? Math.max(0, (input.now - userState.lastPlayedMs) / 86_400_000)
        : 60;
      // Titles watched >21 days ago make better rewatch suggestions than yesterday's finish
      const cooldownScore = clamp(ageDays / 45, 0.15, 1.0);
      const qual = computeBayesianQualityPrior(feature.communityRating, feature.criticRating);
      return {
        feature,
        userState,
        score: favBoost + 0.35 * cooldownScore + 0.30 * qual
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 14);

  if (candidates.length < 2) {
    return null;
  }

  const recId = `orbit-${randomUUID().slice(0, 12)}`;
  return {
    id: 'worth_rewatching',
    title: 'Worth Rewatching',
    subtitle: 'Favorites and past completions ready for another watch',
    recommendationId: recId,
    strategy: 'rewatch_ranker',
    items: candidates.map((entry, idx) => ({
      item: materializeItemDto(entry.feature, entry.userState),
      recommendationId: recId,
      shelfId: 'worth_rewatching',
      position: idx,
      explanation: {
        summary: entry.userState.isFavorite
          ? 'One of your favorited titles to revisit'
          : 'A previously enjoyed watch worth revisiting',
        reasonCode: 'rewatch',
        evidenceTags: entry.feature.genres.slice(0, 3),
        confidenceLabel: 'high'
      },
      isExploration: false,
      userFeedback: input.feedbackByItem.get(entry.feature.itemId)?.feedbackType ?? null
    }))
  };
}

/**
 * Generates up to 8 distinct ORBIT shelves with cross-shelf deduplication,
 * controlled 10-15% exploration injection, MMR diversity, and zero empty shelves.
 */
export function assembleOrbitShelves(input: ShelfAssemblyInput): OrbitShelf[] {
  const now = input.now ?? Date.now();
  const feedbackByItem = new Map(input.feedback.map((f) => [f.itemId, f]));
  const { hardExcluded } = getExcludedFeedbackSet(input.feedback);

  const shelves: OrbitShelf[] = [];
  const usedAcrossPrimaryShelves = new Set<string>();

  const takeDistinctMmr = (
    pool: RankedRecommendation[],
    limit: number,
    allowReuseIfSparse = false
  ): RankedRecommendation[] => {
    const freshPool = pool.filter((r) => !usedAcrossPrimaryShelves.has(r.itemId));
    const source = freshPool.length >= Math.min(3, limit) || !allowReuseIfSparse
      ? freshPool
      : pool;

    const picked = rerankWithMmr(source, {
      lambda: input.config.mmrLambda,
      limit,
      featureVectors: input.featureVectors,
      embeddings: input.embeddings
    });

    for (const r of picked) {
      usedAcrossPrimaryShelves.add(r.itemId);
    }
    return picked;
  };

  // 1. Top Picks for You — interleave ~10-15% controlled exploration when confident
  const explorationRatio = clamp(
    input.explorationRatioOverride ?? input.config.explorationRatio,
    0,
    0.35
  );
  const topPool = input.rankedCandidates.filter((r) => !r.isExploration);
  const explorePool = input.rankedCandidates.filter((r) => r.isExploration);

  const coreTop = takeDistinctMmr(topPool, 14);
  const targetExploreCount = Math.min(
    explorePool.length,
    Math.max(1, Math.round(coreTop.length * explorationRatio))
  );
  const explorePicks = takeDistinctMmr(explorePool, targetExploreCount);

  const topCombined: RankedRecommendation[] = [];
  let eIdx = 0;
  for (let i = 0; i < coreTop.length; i += 1) {
    topCombined.push(coreTop[i]!);
    if ((i + 1) % 5 === 0 && eIdx < explorePicks.length) {
      topCombined.push(explorePicks[eIdx]!);
      eIdx += 1;
    }
  }
  while (eIdx < explorePicks.length) {
    topCombined.push(explorePicks[eIdx]!);
    eIdx += 1;
  }

  if (topCombined.length > 0) {
    const recId = `orbit-${randomUUID().slice(0, 12)}`;
    const hydrated = topCombined.map((r) => ({
      ...r,
      explanation: buildEvidenceExplanation(r, input.profile)
    }));
    shelves.push({
      id: 'top_picks',
      title: 'Top Picks for You',
      subtitle:
        input.profile.confidence.tier === 'cold_start'
          ? 'Curated starting selection from your accessible library'
          : 'Hybrid ranking blending your long-term taste, recent interests & controlled discovery',
      recommendationId: recId,
      strategy: 'hybrid_mmr',
      items: toPublicItems(hydrated, 'top_picks', recId, feedbackByItem)
    });
  }

  // 2. Because You Watched <Seed>
  const seedCounts = new Map<string, { title: string; items: RankedRecommendation[] }>();
  for (const r of input.rankedCandidates) {
    if (r.candidate.seedItemId && r.candidate.seedTitle && r.candidate.similarityEvidence && r.candidate.similarityEvidence.overall >= 0.16) {
      const bucket = seedCounts.get(r.candidate.seedItemId) ?? {
        title: r.candidate.seedTitle,
        items: []
      };
      bucket.items.push(r);
      seedCounts.set(r.candidate.seedItemId, bucket);
    }
  }
  const bestSeedEntry = [...seedCounts.entries()].sort((a, b) => b[1].items.length - a[1].items.length)[0];
  if (bestSeedEntry && bestSeedEntry[1].items.length >= 2) {
    const picked = takeDistinctMmr(bestSeedEntry[1].items, 12, true);
    if (picked.length >= 2) {
      const recId = `orbit-${randomUUID().slice(0, 12)}`;
      const hydrated = picked.map((r) => ({
        ...r,
        explanation: buildEvidenceExplanation(r, input.profile)
      }));
      shelves.push({
        id: 'because_you_watched',
        title: `Because You Watched ${bestSeedEntry[1].title}`,
        subtitle: 'Matched by themes, directors, genres, and narrative tone',
        recommendationId: recId,
        strategy: 'seed_similarity',
        items: toPublicItems(hydrated, 'because_you_watched', recId, feedbackByItem)
      });
    }
  }

  // 3. Your Kind of Movies
  const moviePool = input.rankedCandidates.filter((r) => r.candidate.feature.mediaType === 'Movie');
  const moviePicks = takeDistinctMmr(moviePool, 14, true);
  if (moviePicks.length >= 3) {
    const recId = `orbit-${randomUUID().slice(0, 12)}`;
    const hydrated = moviePicks.map((r) => ({
      ...r,
      explanation: buildEvidenceExplanation(r, input.profile)
    }));
    shelves.push({
      id: 'your_kind_of_movies',
      title: 'Your Kind of Movies',
      subtitle: 'Feature films tuned to your taste profile',
      recommendationId: recId,
      strategy: 'movie_taste_mmr',
      items: toPublicItems(hydrated, 'your_kind_of_movies', recId, feedbackByItem)
    });
  }

  // 4. Recently Into…
  const recentPool = input.rankedCandidates
    .filter((r) => r.candidate.sources.includes('recent') && r.breakdown.contextualRelevance >= 0.16)
    .sort((a, b) => b.breakdown.contextualRelevance - a.breakdown.contextualRelevance);
  const recentPicks = takeDistinctMmr(recentPool, 12);
  if (recentPicks.length >= 2) {
    const leadGenre = input.profile.topGenres[0]?.name;
    const recId = `orbit-${randomUUID().slice(0, 12)}`;
    const hydrated = recentPicks.map((r) => ({
      ...r,
      explanation: buildEvidenceExplanation(r, input.profile)
    }));
    shelves.push({
      id: 'recently_into',
      title: leadGenre ? `Recently Into ${leadGenre}` : 'Recently Into…',
      subtitle: 'Adapting to your recent watches and searches',
      recommendationId: recId,
      strategy: 'recent_session_context',
      items: toPublicItems(hydrated, 'recently_into', recId, feedbackByItem)
    });
  }

  // 5. Hidden Gems
  const gemPool = input.rankedCandidates
    .filter((r) => r.candidate.sources.includes('hidden_gems'))
    .sort((a, b) => (b.candidate.sourceScores.hidden_gems ?? 0) - (a.candidate.sourceScores.hidden_gems ?? 0));
  const gemPicks = takeDistinctMmr(gemPool, 12);
  if (gemPicks.length >= 2) {
    const recId = `orbit-${randomUUID().slice(0, 12)}`;
    const hydrated = gemPicks.map((r) => ({
      ...r,
      explanation: buildEvidenceExplanation(r, input.profile)
    }));
    shelves.push({
      id: 'hidden_gems',
      title: 'Hidden Gems',
      subtitle: 'Quality titles in your library with low exposure so far',
      recommendationId: recId,
      strategy: 'hidden_gems',
      items: toPublicItems(hydrated, 'hidden_gems', recId, feedbackByItem)
    });
  }

  // 6. Explore Something Different
  const exploreShelfPicks = takeDistinctMmr(explorePool, 12);
  if (exploreShelfPicks.length >= 2) {
    const recId = `orbit-${randomUUID().slice(0, 12)}`;
    const hydrated = exploreShelfPicks.map((r) => ({
      ...r,
      isExploration: true,
      explanation: buildEvidenceExplanation({ ...r, isExploration: true }, input.profile)
    }));
    shelves.push({
      id: 'explore_something_different',
      title: 'Explore Something Different',
      subtitle: 'Intentional thematic bridges outside your routine genres',
      recommendationId: recId,
      strategy: 'controlled_exploration',
      items: toPublicItems(hydrated, 'explore_something_different', recId, feedbackByItem)
    });
  }

  // 7. New for You
  const newPool = input.rankedCandidates
    .filter((r) => r.candidate.sources.includes('freshness') && r.breakdown.freshness >= 0.25)
    .sort((a, b) => b.breakdown.freshness - a.breakdown.freshness);
  const newPicks = takeDistinctMmr(newPool, 12, true);
  if (newPicks.length >= 2) {
    const recId = `orbit-${randomUUID().slice(0, 12)}`;
    const hydrated = newPicks.map((r) => ({
      ...r,
      explanation: buildEvidenceExplanation(r, input.profile)
    }));
    shelves.push({
      id: 'new_for_you',
      title: 'New for You',
      subtitle: 'Recent library additions matched to what you enjoy',
      recommendationId: recId,
      strategy: 'freshness_ranked',
      items: toPublicItems(hydrated, 'new_for_you', recId, feedbackByItem)
    });
  }

  // 8. Worth Rewatching (kept strictly separate from unwatched discovery shelves)
  const rewatchShelf = buildRewatchShelf({
    catalog: input.catalog,
    hardExcluded,
    feedbackByItem,
    now
  });
  if (rewatchShelf) {
    shelves.push(rewatchShelf);
  }

  return shelves;
}

export type CandidateSourceList = CandidateItem[];

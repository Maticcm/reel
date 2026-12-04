import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';

export interface RecommendationSeedRow {
  seedItem: BaseItemDto;
  items: BaseItemDto[];
}

export interface TasteProfile {
  genreWeights: Map<string, number>;
  studioWeights: Map<string, number>;
  decadeWeights: Map<number, number>;
  seedItems: BaseItemDto[];
  excludedIds: Set<string>;
}

function getDecade(year?: number | null): number | null {
  if (!year || year < 1900) {
    return null;
  }

  return Math.floor(year / 10) * 10;
}

/**
 * Computes a deterministic personal taste profile from watched and favorite items
 * without touching any Jellyfin server plugin or database.
 */
export function buildTasteProfile(historyItems: BaseItemDto[]): TasteProfile {
  const genreWeights = new Map<string, number>();
  const studioWeights = new Map<string, number>();
  const decadeWeights = new Map<number, number>();
  const excludedIds = new Set<string>();

  const sortedHistory = [...historyItems].sort((a, b) => {
    const favScore = Number(Boolean(b.UserData?.IsFavorite)) - Number(Boolean(a.UserData?.IsFavorite));

    if (favScore !== 0) {
      return favScore;
    }

    const aDate = a.UserData?.LastPlayedDate ? Date.parse(a.UserData.LastPlayedDate) : 0;
    const bDate = b.UserData?.LastPlayedDate ? Date.parse(b.UserData.LastPlayedDate) : 0;

    return bDate - aDate;
  });

  for (const item of sortedHistory) {
    if (item.Id) {
      excludedIds.add(item.Id);
    }

    const weight =
      (item.UserData?.IsFavorite ? 2.5 : 0)
      + (item.UserData?.Played ? 1.5 : 0.75);

    for (const genre of item.Genres ?? []) {
      genreWeights.set(genre, (genreWeights.get(genre) ?? 0) + weight);
    }

    for (const studio of item.Studios ?? []) {
      if (studio.Name) {
        studioWeights.set(studio.Name, (studioWeights.get(studio.Name) ?? 0) + weight * 0.6);
      }
    }

    const decade = getDecade(item.ProductionYear);

    if (decade !== null) {
      decadeWeights.set(decade, (decadeWeights.get(decade) ?? 0) + weight * 0.4);
    }
  }

  return {
    genreWeights,
    studioWeights,
    decadeWeights,
    seedItems: sortedHistory.slice(0, 3),
    excludedIds
  };
}

export function scoreCandidateForProfile(
  item: BaseItemDto,
  profile: TasteProfile
): number {
  let score = 0;

  for (const genre of item.Genres ?? []) {
    score += profile.genreWeights.get(genre) ?? 0;
  }

  for (const studio of item.Studios ?? []) {
    if (studio.Name) {
      score += profile.studioWeights.get(studio.Name) ?? 0;
    }
  }

  const decade = getDecade(item.ProductionYear);

  if (decade !== null) {
    score += profile.decadeWeights.get(decade) ?? 0;
  }

  if (typeof item.CommunityRating === 'number' && Number.isFinite(item.CommunityRating)) {
    score += item.CommunityRating * 0.35;
  }

  if (typeof item.CriticRating === 'number' && Number.isFinite(item.CriticRating)) {
    score += (item.CriticRating / 100) * 1.25;
  }

  return score;
}

/**
 * Ranks unwatched candidates using the deterministic taste profile and
 * deduplicates against items already displayed in hero/above-the-fold rails.
 */
export function buildTopPicks(
  candidates: BaseItemDto[],
  historyItems: BaseItemDto[],
  alreadyShownIds: Set<string> = new Set(),
  limit = 18
): BaseItemDto[] {
  const profile = buildTasteProfile(historyItems);
  const seen = new Set<string>(alreadyShownIds);

  const scored: Array<{ item: BaseItemDto; score: number }> = [];

  for (const item of candidates) {
    if (!item.Id || seen.has(item.Id) || profile.excludedIds.has(item.Id) || item.UserData?.Played) {
      continue;
    }

    seen.add(item.Id);
    scored.push({
      item,
      score: scoreCandidateForProfile(item, profile)
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }

    return (a.item.Name ?? '').localeCompare(b.item.Name ?? '');
  });

  return scored.slice(0, limit).map((entry) => entry.item);
}

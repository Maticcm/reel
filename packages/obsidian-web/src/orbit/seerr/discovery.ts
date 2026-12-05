import {
  clamp,
  computeBayesianQualityPrior,
  cosineDenseVectors,
  cosineSparseVectors,
  exponentialDecay
} from '../core/normalization';
import type {
  MediaFeatureRecord,
  OrbitExplanation,
  OrbitFeedbackRecord,
  SparseFeatureVector,
  UserAccessibleItemState,
  UserProfileSnapshot
} from '../core/types';
import { buildStructuredFeatureVector, type CorpusIdfMap } from '../features/structured';
import { computeLocalSemanticVector, extractSemanticThemes } from '../features/semantic';
import type { OrbitRepository } from '../storage/repositories';
import {
  mapSeerrAvailability,
  resolveTmdbImageUrl,
  type SeerrClient,
  type SeerrDiscoverItemDto
} from './client';
import type {
  OrbitExternalShelf,
  SeerrConfigRecord,
  SeerrExternalItem,
  SeerrMediaType,
  SeerrRequestRecord
} from './types';

const TMDB_GENRE_NAMES: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10765: 'Sci-Fi & Fantasy',
  10768: 'War & Politics'
};

interface ScoredExternalCandidate {
  dto: SeerrDiscoverItemDto;
  mediaType: SeerrMediaType;
  externalId: string;
  genres: string[];
  syntheticFeature: MediaFeatureRecord;
  structuredVec: SparseFeatureVector;
  semanticVec: number[];
  rawScore: number;
  seedTitle?: string;
  explanation: OrbitExplanation;
  availability: ReturnType<typeof mapSeerrAvailability>;
}

function buildSyntheticFeature(
  serverKey: string,
  dto: SeerrDiscoverItemDto,
  mediaType: SeerrMediaType,
  genres: string[]
): MediaFeatureRecord {
  const title = (dto.title || dto.name || dto.originalTitle || dto.originalName || 'Untitled').trim();
  const dateStr = dto.releaseDate || dto.firstAirDate || null;
  const year = dateStr ? Number.parseInt(dateStr.slice(0, 4), 10) || null : null;
  const dateMs = dateStr ? Date.parse(dateStr) || Date.now() : Date.now();
  return {
    itemId: `ext:${mediaType}:${dto.id}`,
    serverKey,
    mediaType: mediaType === 'tv' ? 'Series' : 'Movie',
    title,
    overview: (dto.overview ?? '').trim(),
    genres,
    tags: [],
    directors: [],
    cast: [],
    studios: [],
    collectionId: null,
    collectionName: null,
    tmdbId: dto.id,
    tvdbId: dto.mediaInfo?.tvdbId ?? null,
    productionYear: year,
    premiereDate: dateStr,
    decade: year ? Math.floor(year / 10) * 10 : null,
    runtimeMinutes: null,
    communityRating: typeof dto.voteAverage === 'number' ? dto.voteAverage : null,
    criticRating: null,
    officialRating: null,
    dateCreatedMs: dateMs,
    hasPrimaryImage: Boolean(dto.posterPath),
    hasBackdropImage: Boolean(dto.backdropPath),
    hasThumbImage: false,
    completeness: dto.overview ? 0.75 : 0.45,
    contentHash: `ext-${dto.id}`,
    rawSummaryJson: '{}',
    updatedAt: Date.now(),
    isDeleted: false
  };
}

export async function generateExternalSeerrShelf(input: {
  repo: OrbitRepository;
  config: SeerrConfigRecord;
  client: SeerrClient;
  serverKey: string;
  userId: string;
  profile: UserProfileSnapshot;
  catalog: Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }>;
  idf: CorpusIdfMap;
  feedback: OrbitFeedbackRecord[];
  now?: number;
}): Promise<{ shelf: OrbitExternalShelf | null; candidates: SeerrExternalItem[] }> {
  const now = input.now ?? Date.now();
  const ttlMs = input.config.cacheTtlMinutes * 60_000;
  const accessibleIds = input.repo.getAccessibleExternalIdIndex(input.serverKey, input.userId);
  const localRequests = input.repo.getSeerrRequestsForUser(input.serverKey, input.userId);
  const requestByKey = new Map<string, SeerrRequestRecord[]>();
  for (const r of localRequests) {
    const key = `${r.mediaType}:${r.tmdbId}`;
    const list = requestByKey.get(key) ?? [];
    list.push(r);
    requestByKey.set(key, list);
  }

  const fbByExtId = new Map<string, OrbitFeedbackRecord>();
  const hiddenExtIds = new Set<string>();
  for (const fb of input.feedback) {
    if (fb.itemId.startsWith('ext:')) {
      fbByExtId.set(fb.itemId, fb);
      if (fb.feedbackType === 'not_interested' || fb.feedbackType === 'hide' || fb.feedbackType === 'dislike') {
        hiddenExtIds.add(fb.itemId);
      }
    }
  }

  const catalogById = new Map(input.catalog.map((c) => [c.feature.itemId, c.feature]));
  const likedSeeds = input.profile.likedSeedIds
    .map((id) => catalogById.get(id))
    .filter((f): f is MediaFeatureRecord => Boolean(f && f.tmdbId))
    .slice(0, 2);

  // Pull user-agnostic global discovery pool vs per-seed recommendations separately so one user's
  // watched or restricted titles never leak into another user's Seerr discovery explanations.
  const loadGlobalPool = async (): Promise<SeerrDiscoverItemDto[]> => {
    const cached = input.repo.getSeerrCache<SeerrDiscoverItemDto[]>(
      input.serverKey,
      'discover_global_v1',
      now
    );
    if (cached) {
      return cached;
    }

    const globalItems: SeerrDiscoverItemDto[] = [];
    const results = await Promise.allSettled([
      input.client.getTrending(1),
      input.client.discoverMovies(1),
      input.client.discoverTv(1)
    ]);
    for (const res of results) {
      if (res.status !== 'fulfilled') continue;
      globalItems.push(...res.value);
    }
    if (globalItems.length > 0) {
      input.repo.saveSeerrCache(input.serverKey, 'discover_global_v1', globalItems, ttlMs, now);
    }
    return globalItems;
  };

  const loadSeedPool = async (): Promise<Array<{ dto: SeerrDiscoverItemDto; seedTitle?: string }>> => {
    if (likedSeeds.length === 0) {
      return [];
    }

    const perSeedLists = await Promise.all(
      likedSeeds.map(async (seed) => {
        const seedMediaType: SeerrMediaType = seed.mediaType === 'Series' ? 'tv' : 'movie';
        const seedCacheKey = `seed_recs_v1:${seedMediaType}:${seed.tmdbId}`;
        let seedDtos = input.repo.getSeerrCache<SeerrDiscoverItemDto[]>(
          input.serverKey,
          seedCacheKey,
          now
        );
        if (!seedDtos) {
          try {
            seedDtos = await input.client.getRecommendationsForSeed(seedMediaType, seed.tmdbId!);
            if (seedDtos.length > 0) {
              input.repo.saveSeerrCache(input.serverKey, seedCacheKey, seedDtos, ttlMs, now);
            }
          } catch {
            seedDtos = [];
          }
        }
        return seedDtos.map((dto) => ({ dto, seedTitle: seed.title }));
      })
    );

    return perSeedLists.flat();
  };

  const [globalPool, seedPool] = await Promise.all([loadGlobalPool(), loadSeedPool()]);
  const pool: Array<{ dto: SeerrDiscoverItemDto; seedTitle?: string }> = [
    ...globalPool.map((dto) => ({ dto })),
    ...seedPool
  ];

  const deduped = new Map<string, { dto: SeerrDiscoverItemDto; seedTitle?: string; mediaType: SeerrMediaType }>();
  for (const entry of pool) {
    const { dto } = entry;
    if (!dto?.id) continue;
    const mediaType: SeerrMediaType =
      dto.mediaType === 'tv' || (!dto.title && Boolean(dto.name)) ? 'tv' : 'movie';
    const extId = `ext:${mediaType}:${dto.id}`;

    // Strictly exclude hidden/dismissed titles and anything already in the user's Jellyfin library
    if (hiddenExtIds.has(extId)) continue;
    if (mediaType === 'movie' && accessibleIds.byTmdbMovie.has(dto.id)) continue;
    if (mediaType === 'tv') {
      if (accessibleIds.byTmdbSeries.has(dto.id)) continue;
      if (dto.mediaInfo?.tvdbId && accessibleIds.byTvdbSeries.has(dto.mediaInfo.tvdbId)) continue;
    }

    // Do not clog recommendations with already-requested or fully available titles
    const mStatus = dto.mediaInfo?.status;
    if (mStatus === 5) continue;

    const existing = deduped.get(extId);
    if (!existing || (!existing.seedTitle && entry.seedTitle)) {
      deduped.set(extId, { dto, seedTitle: entry.seedTitle, mediaType });
    }
  }

  const isColdStart = Object.keys(input.profile.longTermVector).length === 0;
  const scored: ScoredExternalCandidate[] = [];

  for (const [extId, entry] of deduped.entries()) {
    const { dto, mediaType, seedTitle } = entry;
    const genres = (dto.genreIds ?? [])
      .map((gid) => TMDB_GENRE_NAMES[gid])
      .filter((name): name is string => Boolean(name));

    const syntheticFeature = buildSyntheticFeature(input.serverKey, dto, mediaType, genres);
    const structuredVec = buildStructuredFeatureVector(syntheticFeature, input.idf);
    const semanticVec = computeLocalSemanticVector(syntheticFeature);

    const sparseTaste = isColdStart
      ? 0.4
      : clamp(cosineSparseVectors(structuredVec, input.profile.longTermVector), 0, 1);
    const denseTaste =
      !isColdStart && input.profile.longTermEmbedding.length === semanticVec.length
        ? clamp((cosineDenseVectors(semanticVec, input.profile.longTermEmbedding) + 0.15) / 1.15, 0, 1)
        : 0;
    const tasteScore = denseTaste > 0 ? 0.6 * sparseTaste + 0.4 * denseTaste : sparseTaste;

    const recentFit = isColdStart
      ? 0.35
      : clamp(cosineSparseVectors(structuredVec, input.profile.recentVector), 0, 1);
    const quality = computeBayesianQualityPrior(
      typeof dto.voteAverage === 'number' && dto.voteAverage > 0 ? dto.voteAverage : null,
      null
    );
    const freshness = syntheticFeature.dateCreatedMs > 0
      ? exponentialDecay(Math.max(0, now - syntheticFeature.dateCreatedMs), 180)
      : 0.4;
    const negPenalty = Math.max(
      0,
      cosineSparseVectors(structuredVec, input.profile.negativeVector) - 0.35
    ) * 0.5;
    const seedBonus = seedTitle ? 0.14 : 0;

    const rawScore =
      0.42 * tasteScore
      + 0.18 * recentFit
      + 0.18 * quality
      + 0.08 * freshness
      + seedBonus
      - negPenalty;

    const availability = mapSeerrAvailability({
      jellyfinItemId: null,
      mediaInfo: dto.mediaInfo,
      localRequests: requestByKey.get(`${mediaType}:${dto.id}`)
    });

    const themes = extractSemanticThemes(syntheticFeature);
    const matchedGenre = genres.find((g) =>
      input.profile.topGenres.some((pg) => pg.name.toLowerCase() === g.toLowerCase())
    );

    const explanation: OrbitExplanation = seedTitle
      ? {
          summary: `Because you watched ${seedTitle}${matchedGenre ? ` · ${matchedGenre}` : ''}`,
          reasonCode: 'similar_to_liked',
          seedTitle,
          evidenceTags: genres.slice(0, 3),
          confidenceLabel: 'high'
        }
      : matchedGenre
        ? {
            summary: `Outside your library · fits your ${matchedGenre} taste`,
            reasonCode: 'taste_match',
            evidenceTags: [...genres.slice(0, 2), ...themes.slice(0, 1)].slice(0, 3),
            confidenceLabel: tasteScore >= 0.3 ? 'high' : 'moderate'
          }
        : {
            summary: dto.voteAverage && dto.voteAverage >= 7.5
              ? `Highly rated (${dto.voteAverage.toFixed(1)}★) beyond your library`
              : 'Recommended discovery outside your library',
            reasonCode: 'cold_start',
            evidenceTags: genres.slice(0, 3),
            confidenceLabel: 'exploratory'
          };

    scored.push({
      dto,
      mediaType,
      externalId: extId,
      genres,
      syntheticFeature,
      structuredVec,
      semanticVec,
      rawScore,
      seedTitle,
      explanation,
      availability
    });
  }

  // MMR Diversity re-ranking (lambda = 0.75) to avoid uniform TMDB genres clustering together
  const remaining = [...scored].sort((a, b) => b.rawScore - a.rawScore);
  const selected: ScoredExternalCandidate[] = [];
  const limit = Math.max(4, Math.min(16, Math.round(24 * input.config.externalQuotaRatio + 4)));
  const lambda = 0.75;

  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < remaining.length; i += 1) {
      const cand = remaining[i]!;
      let maxSim = 0;
      for (const picked of selected) {
        const s =
          0.6 * clamp(cosineSparseVectors(cand.structuredVec, picked.structuredVec), 0, 1)
          + 0.4 * clamp((cosineDenseVectors(cand.semanticVec, picked.semanticVec) + 0.15) / 1.15, 0, 1);
        if (s > maxSim) maxSim = s;
      }
      const mmr = lambda * cand.rawScore - (1 - lambda) * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }
    const [chosen] = remaining.splice(bestIdx, 1);
    if (chosen) selected.push(chosen);
  }

  const recommendationId = `orbit-seerr-${now.toString(36)}`;
  const items: SeerrExternalItem[] = selected.map((c, idx) => ({
    externalId: c.externalId,
    mediaType: c.mediaType,
    tmdbId: c.dto.id,
    tvdbId: c.dto.mediaInfo?.tvdbId ?? null,
    title: c.syntheticFeature.title,
    overview: c.syntheticFeature.overview,
    releaseYear: c.syntheticFeature.productionYear,
    rating: c.syntheticFeature.communityRating,
    genres: c.genres,
    posterUrl: resolveTmdbImageUrl(c.dto.posterPath, 'w780'),
    backdropUrl: resolveTmdbImageUrl(c.dto.backdropPath, 'w1280'),
    availability: c.availability.state,
    jellyfinItemId: null,
    downloadProgress: c.availability.downloadProgress,
    explanation: c.explanation,
    position: idx,
    shelfId: 'discover_beyond_library',
    recommendationId,
    userFeedback: fbByExtId.get(c.externalId)?.feedbackType ?? null
  }));

  if (items.length === 0) {
    return { shelf: null, candidates: [] };
  }

  return {
    shelf: {
      id: 'discover_beyond_library',
      title: 'Discover Beyond Your Library',
      subtitle: 'Personalized movies & series outside Jellyfin — request via Seerr',
      recommendationId,
      strategy: 'seerr_hybrid_mmr',
      items
    },
    candidates: items
  };
}

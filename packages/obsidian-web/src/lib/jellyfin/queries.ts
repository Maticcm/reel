import { QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import type { Api } from '@jellyfin/sdk';
import {
  BaseItemKind,
  ItemFields,
  ItemFilter,
  ItemSortBy,
  SortOrder,
  type BaseItemDto
} from '@jellyfin/sdk/lib/generated-client';
import { getFilterApi } from '@jellyfin/sdk/lib/utils/api/filter-api';
import { getGenreApi } from '@jellyfin/sdk/lib/utils/api/genre-api';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api';
import { getUserViewApi } from '@jellyfin/sdk/lib/utils/api/user-view-api';
import { buildTasteProfile, type RecommendationSeedRow } from './recommendations';

export type BrowseSortId = 'latest' | 'az' | 'rating' | 'year';

export const BROWSE_SORT_MAP: Record<
  BrowseSortId,
  { sortBy: ItemSortBy[]; sortOrder: SortOrder[] }
> = {
  latest: {
    sortBy: [ItemSortBy.DateCreated, ItemSortBy.SortName],
    sortOrder: [SortOrder.Descending, SortOrder.Ascending]
  },
  az: {
    sortBy: [ItemSortBy.SortName],
    sortOrder: [SortOrder.Ascending]
  },
  rating: {
    sortBy: [ItemSortBy.CommunityRating, ItemSortBy.SortName],
    sortOrder: [SortOrder.Descending, SortOrder.Ascending]
  },
  year: {
    sortBy: [ItemSortBy.PremiereDate, ItemSortBy.SortName],
    sortOrder: [SortOrder.Descending, SortOrder.Ascending]
  }
};

export const BROWSE_PAGE_SIZE = 36;

export const COMMON_MEDIA_FIELDS: ItemFields[] = [
  ItemFields.Overview,
  ItemFields.Genres,
  ItemFields.Studios,
  ItemFields.MediaSources,
  ItemFields.MediaStreams
];

export const CARD_MEDIA_FIELDS: ItemFields[] = [
  ItemFields.Overview,
  ItemFields.Genres,
  ItemFields.MediaSources
];

export function createObsidianQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 2 * 60_000,
        gcTime: 15 * 60_000,
        refetchOnWindowFocus: false,
        // A failed navigation preparation should reveal the destination's error
        // state instead of starting a second loading cycle when it mounts.
        retryOnMount: false,
        retry: (failureCount, err) => {
          const status = (err as { response?: { status?: number }; status?: number } | null)?.response?.status
            ?? (err as { status?: number } | null)?.status;
          if (status === 401 || status === 403 || status === 404) {
            return false;
          }
          return failureCount < 1;
        }
      }
    }
  });
}

export const obsidianQueryKeys = {
  all: ['obsidian'] as const,
  home: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'home', serverUrl ?? '', userId ?? ''] as const,
  myListItems: (serverUrl?: string, userId?: string, idsKey?: string) =>
    ['obsidian', 'myListItems', serverUrl ?? '', userId ?? '', idsKey ?? ''] as const,
  myListPage: (serverUrl?: string, userId?: string, idsKey?: string) =>
    ['obsidian', 'myListPage', serverUrl ?? '', userId ?? '', idsKey ?? ''] as const,
  browseFilters: (
    serverUrl?: string,
    userId?: string,
    parentId?: string,
    typesKey?: string
  ) =>
    [
      'obsidian',
      'browseFilters',
      serverUrl ?? '',
      userId ?? '',
      parentId ?? '',
      typesKey ?? ''
    ] as const,
  browseCatalog: (
    serverUrl: string | undefined,
    userId: string | undefined,
    params: {
      parentId?: string;
      typesKey: string;
      sortId: BrowseSortId;
      selectedGenre: string | null;
      onlyUnwatched: boolean;
      onlyFavorites: boolean;
      only4K: boolean;
      decade: number | null;
    }
  ) =>
    [
      'obsidian',
      'browseCatalog',
      serverUrl ?? '',
      userId ?? '',
      params.parentId ?? '',
      params.typesKey,
      params.sortId,
      params.selectedGenre ?? '',
      params.onlyUnwatched,
      params.onlyFavorites,
      params.only4K,
      params.decade ?? 0
    ] as const,
  itemDetail: (serverUrl?: string, userId?: string, itemId?: string) =>
    ['obsidian', 'itemDetail', serverUrl ?? '', userId ?? '', itemId ?? ''] as const,
  episodes: (serverUrl?: string, userId?: string, seriesId?: string, seasonId?: string) =>
    [
      'obsidian',
      'episodes',
      serverUrl ?? '',
      userId ?? '',
      seriesId ?? '',
      seasonId ?? ''
    ] as const,
  libraryMeta: (serverUrl?: string, userId?: string, libraryId?: string) =>
    ['obsidian', 'libraryMeta', serverUrl ?? '', userId ?? '', libraryId ?? ''] as const,
  genres: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'genres', serverUrl ?? '', userId ?? ''] as const,
  search: (
    serverUrl: string | undefined,
    userId: string | undefined,
    term: string,
    typeTab: string,
    personId: string | null
  ) =>
    [
      'obsidian',
      'search',
      serverUrl ?? '',
      userId ?? '',
      term,
      typeTab,
      personId ?? ''
    ] as const,
  commandSearch: (serverUrl?: string, userId?: string, term?: string) =>
    ['obsidian', 'commandSearch', serverUrl ?? '', userId ?? '', term ?? ''] as const
};

export interface HomeShelvesPayload {
  hasUnavailableShelves: boolean;
  libraries: BaseItemDto[];
  resumeItems: BaseItemDto[];
  nextUpItems: BaseItemDto[];
  latestMovies: BaseItemDto[];
  latestSeries: BaseItemDto[];
  catalogPool: BaseItemDto[];
  historyItems: BaseItemDto[];
  becauseYouWatched: RecommendationSeedRow | null;
}

function throwIfAbortedOrUnauthorized(
  results: PromiseSettledResult<unknown>[],
  signal?: AbortSignal
): void {
  signal?.throwIfAborted();
  for (const result of results) {
    if (
      result.status === 'rejected' &&
      isAxiosError(result.reason) &&
      result.reason.response?.status === 401
    ) {
      throw result.reason;
    }
  }
}

export async function fetchHomeShelves(
  api: Api,
  userId: string,
  signal?: AbortSignal
): Promise<HomeShelvesPayload> {
  const libraryApi = getLibraryApi(api);
  const showApi = getShowApi(api);
  const viewApi = getUserViewApi(api);
  const requestOpts = signal ? { signal } : undefined;

  const shelves = await Promise.allSettled([
    viewApi.getUserViews({ userId }, requestOpts),
    libraryApi.getResumeItems({ userId, limit: 14, fields: CARD_MEDIA_FIELDS }, requestOpts),
    showApi.getNextUp({ userId, limit: 14, fields: CARD_MEDIA_FIELDS }, requestOpts),
    libraryApi.getLatestMedia(
      {
        userId,
        includeItemTypes: [BaseItemKind.Movie],
        limit: 18,
        fields: CARD_MEDIA_FIELDS
      },
      requestOpts
    ),
    libraryApi.getLatestMedia(
      {
        userId,
        includeItemTypes: [BaseItemKind.Series],
        limit: 18,
        fields: CARD_MEDIA_FIELDS
      },
      requestOpts
    )
  ]);

  throwIfAbortedOrUnauthorized(shelves, signal);
  if (shelves.every((result) => result.status === 'rejected')) {
    const firstRejected = shelves.find((result) => result.status === 'rejected');
    throw firstRejected?.reason instanceof Error
      ? firstRejected.reason
      : new Error('Unable to reach your Jellyfin library.');
  }

  const [viewsRes, resumeRes, nextUpRes, moviesRes, seriesRes] = shelves;
  return {
    hasUnavailableShelves: shelves.some((result) => result.status === 'rejected'),
    libraries: viewsRes.status === 'fulfilled' ? (viewsRes.value.data.Items ?? []) : [],
    resumeItems: resumeRes.status === 'fulfilled' ? (resumeRes.value.data.Items ?? []) : [],
    nextUpItems: nextUpRes.status === 'fulfilled' ? (nextUpRes.value.data.Items ?? []) : [],
    latestMovies: moviesRes.status === 'fulfilled' ? moviesRes.value.data : [],
    latestSeries: seriesRes.status === 'fulfilled' ? seriesRes.value.data : [],
    catalogPool: [],
    historyItems: [],
    becauseYouWatched: null
  };
}

export async function fetchHomeFallbackShelves(
  api: Api,
  userId: string,
  signal?: AbortSignal
): Promise<{
  catalogPool: BaseItemDto[];
  historyItems: BaseItemDto[];
  becauseYouWatched: RecommendationSeedRow | null;
}> {
  const libraryApi = getLibraryApi(api);
  const requestOpts = signal ? { signal } : undefined;

  const [historyRes, poolRes] = await Promise.allSettled([
    libraryApi.getItems(
      {
        userId,
        recursive: true,
        limit: 30,
        isPlayed: true,
        includeItemTypes: [BaseItemKind.Movie, BaseItemKind.Series],
        sortBy: [ItemSortBy.DatePlayed],
        sortOrder: [SortOrder.Descending],
        fields: CARD_MEDIA_FIELDS
      },
      requestOpts
    ),
    libraryApi.getItems(
      {
        userId,
        recursive: true,
        limit: 48,
        includeItemTypes: [BaseItemKind.Movie, BaseItemKind.Series],
        sortBy: [ItemSortBy.CommunityRating],
        sortOrder: [SortOrder.Descending],
        fields: CARD_MEDIA_FIELDS
      },
      requestOpts
    )
  ]);

  throwIfAbortedOrUnauthorized([historyRes, poolRes], signal);

  const historyItems =
    historyRes.status === 'fulfilled' ? (historyRes.value.data.Items ?? []) : [];
  const profile = buildTasteProfile(historyItems);
  const seedCandidate = profile.seedItems[0];
  let becauseYouWatched: RecommendationSeedRow | null = null;

  if (seedCandidate?.Id) {
    try {
      const similarRes = await libraryApi.getSimilarItems(
        {
          itemId: seedCandidate.Id,
          userId,
          limit: 14,
          fields: CARD_MEDIA_FIELDS
        },
        requestOpts
      );
      const simItems = similarRes.data.Items ?? [];
      if (simItems.length > 0) {
        becauseYouWatched = { seedItem: seedCandidate, items: simItems };
      }
    } catch (err) {
      signal?.throwIfAborted();
      if (isAxiosError(err) && err.response?.status === 401) {
        throw err;
      }
      becauseYouWatched = null;
    }
  }

  return {
    catalogPool: poolRes.status === 'fulfilled' ? (poolRes.value.data.Items ?? []) : [],
    historyItems,
    becauseYouWatched
  };
}

export async function fetchBrowseGenres(
  api: Api,
  userId: string,
  options: {
    parentId?: string;
    includeItemTypes?: BaseItemKind[];
    signal?: AbortSignal;
  }
): Promise<string[]> {
  const filters = getFilterApi(api);
  const scope = {
    userId,
    parentId: options.parentId,
    includeItemTypes: options.includeItemTypes
  };
  const request = options.signal ? { signal: options.signal } : undefined;

  try {
    const { data } = await filters.getQueryFilters({ ...scope, recursive: true }, request);
    const genres = (data.Genres ?? []).flatMap(({ Name }) => Name ? [Name] : []);
    if (genres.length > 0) return genres;
  } catch (error) {
    options.signal?.throwIfAborted();
    const status = (error as { response?: { status?: number } } | null)?.response?.status;
    if (status === 401 || status === 403) return [];
  }

  try {
    const { data } = await filters.getQueryFiltersLegacy(scope, request);
    return (data.Genres ?? []).filter(Boolean);
  } catch {
    options.signal?.throwIfAborted();
    return [];
  }
}

export interface BrowsePageResult {
  items: BaseItemDto[];
  totalCount: number;
  startIndex: number;
}

export async function fetchBrowsePage(
  api: Api,
  userId: string,
  options: {
    parentId?: string;
    includeItemTypes?: BaseItemKind[];
    sortId: BrowseSortId;
    selectedGenre: string | null;
    onlyUnwatched: boolean;
    onlyFavorites: boolean;
    only4K: boolean;
    decade: number | null;
    startIndex: number;
    limit?: number;
    signal?: AbortSignal;
  }
): Promise<BrowsePageResult> {
  const sortSpec = BROWSE_SORT_MAP[options.sortId];
  const filters: ItemFilter[] = [];
  if (options.onlyUnwatched) filters.push(ItemFilter.IsUnplayed);
  if (options.onlyFavorites) filters.push(ItemFilter.IsFavorite);

  const years =
    options.decade !== null
      ? Array.from({ length: 10 }, (_, idx) => (options.decade as number) + idx)
      : undefined;

  const res = await getLibraryApi(api).getItems(
    {
      userId,
      parentId: options.parentId,
      includeItemTypes: options.includeItemTypes,
      recursive: true,
      startIndex: options.startIndex,
      limit: options.limit ?? BROWSE_PAGE_SIZE,
      sortBy: sortSpec.sortBy,
      sortOrder: sortSpec.sortOrder,
      genres: options.selectedGenre ? [options.selectedGenre] : undefined,
      filters: filters.length > 0 ? filters : undefined,
      is4K: options.only4K ? true : undefined,
      years,
      fields: [
        ItemFields.Overview,
        ItemFields.Genres,
        ItemFields.MediaSources
      ]
    },
    options.signal ? { signal: options.signal } : undefined
  );

  const fetched = res.data.Items ?? [];
  return {
    items: fetched,
    totalCount: res.data.TotalRecordCount ?? fetched.length,
    startIndex: options.startIndex
  };
}

export async function fetchOrderedItemsByIds(
  api: Api,
  userId: string,
  ids: string[],
  signal?: AbortSignal
): Promise<BaseItemDto[]> {
  if (ids.length === 0) {
    return [];
  }

  const res = await getLibraryApi(api).getItems(
    {
      userId,
      ids,
      fields: [ItemFields.Overview, ItemFields.MediaSources]
    },
    signal ? { signal } : undefined
  );

  const byId = new Map((res.data.Items ?? []).map((item) => [item.Id, item]));
  return ids
    .map((id) => byId.get(id))
    .filter((item): item is BaseItemDto => Boolean(item));
}

export async function fetchMyListCollections(
  api: Api,
  userId: string,
  myListIds: string[],
  signal: AbortSignal
) {
  const libraryApi = getLibraryApi(api);
  const fields = [ItemFields.Overview, ItemFields.MediaSources, ItemFields.MediaStreams];
  const [myList, favorites, resume] = await Promise.allSettled([
    fetchOrderedItemsByIds(api, userId, myListIds, signal),
    libraryApi.getItems(
      {
        userId,
        recursive: true,
        filters: [ItemFilter.IsFavorite],
        includeItemTypes: [BaseItemKind.Movie, BaseItemKind.Series, BaseItemKind.Episode],
        limit: 48,
        fields
      },
      { signal }
    ),
    libraryApi.getResumeItems({ userId, limit: 36, fields }, { signal })
  ]);

  const requests = myListIds.length > 0 ? [myList, favorites, resume] : [favorites, resume];
  throwIfAbortedOrUnauthorized(requests, signal);
  if (requests.every((request) => request.status === 'rejected')) {
    const reason = requests[0]?.reason;
    throw reason instanceof Error ? reason : new Error('Unable to load collections from Jellyfin.');
  }

  return {
    myListItems: myList.status === 'fulfilled' ? myList.value : [],
    favoriteItems: favorites.status === 'fulfilled' ? (favorites.value.data.Items ?? []) : [],
    continueItems: resume.status === 'fulfilled' ? (resume.value.data.Items ?? []) : [],
    failedTabs: {
      'my-list': myList.status === 'rejected',
      favorites: favorites.status === 'rejected',
      continue: resume.status === 'rejected'
    }
  };
}

export interface LibraryMeta {
  name: string;
  collectionType: string | null;
}

export function normalizeCollectionType(collectionType?: string | null): string | null {
  const normalized = collectionType?.trim().toLowerCase();
  return normalized || null;
}

export function getLibraryHref(lib: Pick<BaseItemDto, 'Id' | 'CollectionType'>): string {
  if (normalizeCollectionType(lib.CollectionType) === 'music') {
    return '/music';
  }
  return `/library/${encodeURIComponent(lib.Id ?? '')}`;
}

export function resolveLibraryItemTypes(collectionType?: string | null): BaseItemKind[] {
  switch (normalizeCollectionType(collectionType)) {
    case 'movies':
      return [BaseItemKind.Movie];
    case 'tvshows':
      return [BaseItemKind.Series];
    case 'boxsets':
      return [BaseItemKind.BoxSet];
    case 'musicvideos':
      return [BaseItemKind.MusicVideo];
    case 'homevideos':
      return [BaseItemKind.Video];
    case 'playlists':
      return [BaseItemKind.Playlist];
    case 'livetv':
      return [BaseItemKind.LiveTvChannel];
    case 'music':
      return [BaseItemKind.MusicAlbum];
    default:
      return [
        BaseItemKind.Movie,
        BaseItemKind.Series,
        BaseItemKind.BoxSet,
        BaseItemKind.Video,
        BaseItemKind.MusicVideo
      ];
  }
}

export async function fetchLibraryMeta(
  api: Api,
  userId: string,
  libraryId: string,
  signal?: AbortSignal
): Promise<LibraryMeta> {
  const res = await getLibraryApi(api).getItem(
    { itemId: libraryId, userId },
    signal ? { signal } : undefined
  );
  return {
    name: res.data.Name ?? 'Library',
    collectionType: normalizeCollectionType(res.data.CollectionType)
  };
}

export async function fetchAllGenres(
  api: Api,
  userId: string,
  signal?: AbortSignal
): Promise<string[]> {
  const res = await getGenreApi(api).getGenres(
    { userId, limit: 16 },
    signal ? { signal } : undefined
  );

  return (res.data.Items ?? [])
    .map((g) => g.Name)
    .filter((name): name is string => Boolean(name));
}

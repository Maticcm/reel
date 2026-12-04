import type { Api } from '@jellyfin/sdk';
import {
  BaseItemKind,
  ItemFields,
  ItemSortBy,
  SortOrder,
  type BaseItemDto
} from '@jellyfin/sdk/lib/generated-client';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getArtistApi } from '@jellyfin/sdk/lib/utils/api/artist-api';

export const SEARCH_TYPES = [
  ['all', 'All'],
  ['Movie', 'Movies'],
  ['Series', 'Series'],
  ['Season', 'Seasons'],
  ['Episode', 'Episodes'],
  ['MusicArtist', 'Artists'],
  ['MusicAlbum', 'Albums'],
  ['Audio', 'Tracks'],
  ['Playlist', 'Playlists']
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number][0];
export interface SearchFilters {
  type: SearchType;
  genre: string;
  year: string;
  favorites: boolean;
  personId?: string;
}
export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  type: 'all',
  genre: '',
  year: '',
  favorites: false
};
export const SEARCH_LIMIT = 60;
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
export function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = old;
    }
  }
  return row[b.length]!;
}
export function isSymbolOnlySearch(query: string): boolean {
  const trimmed = query.trim();
  return Boolean(trimmed) && normalizeSearch(trimmed) === '';
}

export function matchesLiteralSymbolQuery(item: BaseItemDto, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return false;
  const fields = [
    item.Name,
    item.OriginalTitle,
    item.SeriesName,
    item.Album,
    item.AlbumArtist,
    ...(item.Artists ?? [])
  ];
  return fields.some(
    (value) => typeof value === 'string' && value.toLocaleLowerCase().includes(needle)
  );
}

// Text tiers are separated by 100 points. Every preference and quality signal combined
// is capped below 20, so a favorite can never displace a stronger title match.
export function titleRelevance(title: string | null | undefined, query: string): number {
  const name = normalizeSearch(title ?? '');
  const q = normalizeSearch(query);
  if (!q) {
    const rawQuery = query.trim().toLocaleLowerCase();
    const rawTitle = (title ?? '').trim().toLocaleLowerCase();
    if (!rawQuery || !rawTitle) return 0;
    if (rawTitle === rawQuery) return 700;
    if (rawTitle.startsWith(rawQuery)) return 600;
    if (rawTitle.includes(rawQuery)) return 400;
    return 0;
  }
  if (!name) return 0;
  if (name === q) return 700;
  if (name.startsWith(q)) return 600;
  if (name.split(' ').some((word) => word === q)) return 500;
  if (name.includes(q)) return 400;
  const words = name.split(' ');
  const terms = q.split(' ');
  if (terms.every((term) => words.some((word) => word.startsWith(term)))) return 300;
  if (
    terms.every((term) =>
      words.some(
        (word) => term.length >= 4 && editDistance(term, word) <= (term.length >= 8 ? 2 : 1)
      )
    )
  )
    return 200;
  return 0;
}
export function rankSearchItems(
  items: BaseItemDto[],
  query: string,
  preferredGenres: string[] = []
): BaseItemDto[] {
  const seen = new Set<string>();
  const genres = new Set(preferredGenres.map(normalizeSearch));
  return items
    .filter((item) => {
      if (!item.Id || item.PlayAccess === 'None' || seen.has(item.Id)) return false;
      seen.add(item.Id);
      return true;
    })
    .map((item, index) => {
      const text = Math.max(
        titleRelevance(item.Name, query),
        titleRelevance(item.OriginalTitle, query)
      );
      const boost = Math.min(
        19,
        (item.UserData?.IsFavorite ? 5 : 0) +
          Math.min(5, item.UserData?.PlayCount ?? 0) +
          (item.Genres?.some((g) => genres.has(normalizeSearch(g))) ? 5 : 0) +
          Math.min(4, (item.CommunityRating ?? 0) * 0.4)
      );
      return { item, score: text + boost, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ item }) => item);
}
export function searchItemHref(item: BaseItemDto): string {
  const id = encodeURIComponent(item.Id ?? '');
  if (item.Type === 'MusicArtist') return `/music/artist/${id}`;
  if (item.Type === 'MusicAlbum') return `/music/album/${id}`;
  if (item.Type === 'Playlist') return `/music/playlists/${id}`;
  if (item.Type === 'Audio')
    return item.AlbumId
      ? `/music/album/${encodeURIComponent(item.AlbumId)}`
      : `/music/search?q=${encodeURIComponent(item.Name ?? '')}`;
  return `/item/${id}`;
}
export function searchTypeLabel(item: BaseItemDto): string {
  return (
    (
      {
        Movie: 'Movie',
        Series: 'Series',
        Season: 'Season',
        Episode: 'Episode',
        MusicArtist: 'Artist',
        MusicAlbum: 'Album',
        Audio: 'Track',
        Playlist: 'Playlist'
      } as Record<string, string>
    )[item.Type ?? ''] ??
    item.Type ??
    'Title'
  );
}
export const searchKey = (
  server: string | undefined,
  user: string | undefined,
  query: string,
  filters: SearchFilters
) =>
  [
    'reel',
    'search',
    server ?? '',
    user ?? '',
    query.trim().replace(/\s+/g, ' ').toLocaleLowerCase(),
    filters
  ] as const;

export async function fetchSearchPage(
  api: Api,
  userId: string,
  query: string,
  filters: SearchFilters,
  startIndex: number,
  signal: AbortSignal
) {
  const types =
    filters.type === 'all'
      ? SEARCH_TYPES.slice(1).map(([type]) => type as BaseItemKind)
      : [filters.type as BaseItemKind];
  const args = {
    userId,
    recursive: true,
    searchTerm: query.trim() || undefined,
    startIndex,
    limit: SEARCH_LIMIT,
    includeItemTypes: types,
    genres: filters.genre ? [filters.genre] : undefined,
    years: /^\d{4}$/.test(filters.year) ? [Number(filters.year)] : undefined,
    isFavorite: filters.favorites || undefined,
    personIds: filters.personId ? [filters.personId] : undefined,
    fields: [
      ItemFields.Genres,
      ItemFields.OriginalTitle,
      ItemFields.PrimaryImageAspectRatio,
      ItemFields.ProviderIds
    ],
    enableUserData: true,
    imageTypeLimit: 1,
    enableTotalRecordCount: true,
    ...(!query.trim()
      ? {
          sortBy: [ItemSortBy.CommunityRating, ItemSortBy.SortName],
          sortOrder: [SortOrder.Descending]
        }
      : {})
  };
  const request = (parameters: typeof args) =>
    filters.type === 'MusicArtist'
      ? getArtistApi(api).getArtists({ ...parameters, includeItemTypes: undefined }, { signal })
      : getLibraryApi(api).getItems(parameters, { signal });
  const { data } = await request(args);
  const primary = data.Items ?? [];

  if (isSymbolOnlySearch(query)) {
    const matchedPrimary = primary.filter((item) => matchesLiteralSymbolQuery(item, query));
    return {
      items: rankSearchItems(matchedPrimary, query),
      total: matchedPrimary.length,
      next: undefined,
      fuzzy: false
    };
  }

  let alternatives: BaseItemDto[] = [];
  // Jellyfin does substring search, not typo correction. Only empty first pages get
  // one bounded candidate request; never scan or download the user's library.
  const token =
    normalizeSearch(query)
      .split(' ')
      .sort((a, b) => b.length - a.length)[0] ?? '';
  if (startIndex === 0 && primary.length === 0 && token.length >= 4 && token.length <= 64) {
    try {
      const fallback = await request({
        ...args,
        searchTerm: token.slice(0, Math.max(2, Math.min(4, token.length - 2))),
        limit: SEARCH_LIMIT,
        enableTotalRecordCount: false
      });
      alternatives = (fallback.data.Items ?? []).filter(
        (item) =>
          Math.max(titleRelevance(item.Name, query), titleRelevance(item.OriginalTitle, query)) >=
          200
      );
    } catch (error) {
      if (signal.aborted) throw error; /* Exact results survive optional fallback failure. */
    }
  }
  return {
    items: rankSearchItems([...primary, ...alternatives], query),
    total: data.TotalRecordCount ?? primary.length,
    next:
      primary.length === SEARCH_LIMIT &&
      startIndex + primary.length < (data.TotalRecordCount ?? Infinity)
        ? startIndex + SEARCH_LIMIT
        : undefined,
    fuzzy: alternatives.some((item) => !primary.some((other) => other.Id === item.Id))
  };
}

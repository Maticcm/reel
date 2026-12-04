import type { Api } from '@jellyfin/sdk';
import {
  BaseItemKind,
  ItemFields,
  type BaseItemDto,
  type UserItemDataDto
} from '@jellyfin/sdk/lib/generated-client';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { getResumePositionTicks } from './items';

const DETAIL_FIELDS = [ItemFields.Overview, ItemFields.MediaSources, ItemFields.MediaStreams];
const PLAYABLE_TYPES = new Set<string>([
  BaseItemKind.Movie,
  BaseItemKind.Episode,
  BaseItemKind.Video,
  BaseItemKind.MusicVideo,
  BaseItemKind.Trailer
]);
export function canonicalMediaHref(item?: BaseItemDto | null): string | null {
  if (!item?.Id) return null;
  const id = encodeURIComponent(item.Id);
  if (item.Type === 'MusicAlbum') return `/music/album/${id}`;
  if (item.Type === 'MusicArtist') return `/music/artist/${id}`;
  if (item.Type === 'Playlist' && item.MediaType !== 'Video') return `/music/playlists/${id}`;
  return null;
}

export function belongsToSeason(
  item: BaseItemDto,
  season?: BaseItemDto | null,
  serverScoped = false
): boolean {
  if (!season?.Id) return true;
  // An explicit parent ID wins over a coincidentally repeated season number.
  if (item.SeasonId) return item.SeasonId === season.Id;
  if (item.ParentId && item.ParentId !== item.SeriesId) return item.ParentId === season.Id;
  if (typeof item.ParentIndexNumber === 'number' && typeof season.IndexNumber === 'number')
    return item.ParentIndexNumber === season.IndexNumber;
  return serverScoped;
}
export const mediaDetailKeys = {
  item: (server: string | undefined, user: string | undefined, id: string) =>
    ['obsidian', 'media-detail', server ?? '', user ?? '', 'item', id] as const,
  seasons: (server: string | undefined, user: string | undefined, series: string) =>
    ['obsidian', 'media-detail', server ?? '', user ?? '', 'seasons', series] as const,
  episodes: (
    server: string | undefined,
    user: string | undefined,
    series: string,
    season?: string
  ) =>
    [
      'obsidian',
      'media-detail',
      server ?? '',
      user ?? '',
      'episodes',
      series,
      season ?? 'all'
    ] as const,
  next: (server: string | undefined, user: string | undefined, series: string) =>
    ['obsidian', 'media-detail', server ?? '', user ?? '', 'next', series] as const
};

/** Containers navigate to their detail page. Only actual, accessible files get direct-play actions. */
export function isPlayableVideo(item?: BaseItemDto | null): boolean {
  return Boolean(
    item?.Id &&
    item.PlayAccess !== 'None' &&
    !item.IsPlaceHolder &&
    !['Virtual', 'Offline'].includes(item.LocationType ?? '') &&
    (PLAYABLE_TYPES.has(item.Type ?? '') ||
      (!item.IsFolder &&
        item.MediaType === 'Video' &&
        item.Type !== BaseItemKind.Series &&
        item.Type !== BaseItemKind.Season))
  );
}

export function uniqueItems(items: BaseItemDto[], exclude?: string): BaseItemDto[] {
  const seen = new Set<string>();
  return items.filter(
    (item) =>
      Boolean(item.Id) &&
      item.Id !== exclude &&
      item.PlayAccess !== 'None' &&
      !seen.has(item.Id!) &&
      Boolean(seen.add(item.Id!))
  );
}

export function orderEpisodes(items: BaseItemDto[]): BaseItemDto[] {
  return uniqueItems(items).sort(
    (a, b) =>
      (a.ParentIndexNumber ?? Number.MAX_SAFE_INTEGER) -
        (b.ParentIndexNumber ?? Number.MAX_SAFE_INTEGER) ||
      (a.IndexNumber ?? Number.MAX_SAFE_INTEGER) - (b.IndexNumber ?? Number.MAX_SAFE_INTEGER) ||
      (a.PremiereDate ?? '').localeCompare(b.PremiereDate ?? '') ||
      (a.Id ?? '').localeCompare(b.Id ?? '')
  );
}

export function playbackLabel(item: BaseItemDto, continuation = false): string {
  if (item.UserData?.Played) return 'Watch Again';
  if (
    getResumePositionTicks(item) > 0 &&
    (!item.RunTimeTicks || getResumePositionTicks(item) < item.RunTimeTicks)
  )
    return 'Resume';
  return continuation ? 'Play next' : 'Play';
}

export function playbackHref(item: BaseItemDto, sourceId?: string): string {
  const query = new URLSearchParams();
  // Explicit zero prevents stale resume positions from restarting a completed title near its credits.
  if (item.UserData?.Played || getResumePositionTicks(item) > 0)
    query.set('t', String(playbackLabel(item) === 'Resume' ? getResumePositionTicks(item) : 0));
  if (sourceId) query.set('source', sourceId);
  return `/watch/${encodeURIComponent(item.Id!)}${query.size ? `?${query}` : ''}`;
}

export function episodeCode(item: BaseItemDto): string {
  const season =
    typeof item.ParentIndexNumber === 'number'
      ? item.ParentIndexNumber === 0
        ? 'Specials'
        : `S${item.ParentIndexNumber}`
      : '';
  const number =
    typeof item.IndexNumber === 'number'
      ? `E${item.IndexNumber}${item.IndexNumberEnd && item.IndexNumberEnd > item.IndexNumber ? `-${item.IndexNumberEnd}` : ''}`
      : '';
  return [season, number].filter(Boolean).join(' ');
}

export function formatMediaDate(value?: string | null): string {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(new Date(value));
}

export function chooseContinuation(
  resume: BaseItemDto[],
  next: BaseItemDto[],
  episodes: BaseItemDto[],
  seriesId?: string
): BaseItemDto | null {
  const belongs = (item: BaseItemDto) =>
    isPlayableVideo(item) &&
    (!seriesId || !item.SeriesId || item.SeriesId === seriesId) &&
    item.Type === BaseItemKind.Episode;
  return (
    resume.find((item) => belongs(item) && playbackLabel(item) === 'Resume') ??
    next.find((item) => belongs(item) && !item.UserData?.Played) ??
    episodes.find((item) => belongs(item) && playbackLabel(item) === 'Resume') ??
    episodes.find(
      (item) => belongs(item) && item.ParentIndexNumber !== 0 && !item.UserData?.Played
    ) ??
    episodes.find((item) => belongs(item) && !item.UserData?.Played) ??
    episodes.find(belongs) ??
    null
  );
}

export function detailItemOptions(
  api: Api | null,
  server: string | undefined,
  user: string | undefined,
  id: string
) {
  return queryOptions({
    queryKey: mediaDetailKeys.item(server, user, id),
    enabled: Boolean(api && user && id),
    queryFn: async ({ signal }) => {
      const { data } = await getLibraryApi(api!).getItem({ itemId: id, userId: user! }, { signal });
      if (
        !data.Id ||
        data.Id.replaceAll('-', '').toLowerCase() !== id.replaceAll('-', '').toLowerCase()
      )
        throw new Error('The server returned an invalid item response.');
      return data;
    },
    retry: (count, error) =>
      ![400, 401, 403, 404].includes(
        (error as { response?: { status?: number } }).response?.status ?? 0
      ) && count < 1,
    staleTime: 60_000
  });
}

/** Reuse visible catalog metadata during the single full-detail request, without treating it as fresh detail data. */
export function cachedMediaPreview(
  client: QueryClient,
  server: string,
  user: string,
  id: string
): BaseItemDto | undefined {
  for (const query of client.getQueryCache().getAll()) {
    if (
      query.queryKey[0] !== 'obsidian' &&
      !(query.queryKey[0] === 'reel' && query.queryKey[1] === 'search')
    )
      continue;
    if (!query.queryKey.includes(server) || !query.queryKey.includes(user)) continue;
    const find = (value: unknown, depth: number): BaseItemDto | undefined => {
      if (!value || typeof value !== 'object' || depth > 4) return;
      if ('Id' in value && value.Id === id && 'Type' in value) return value as BaseItemDto;
      for (const child of Array.isArray(value) ? value : Object.values(value)) {
        const match = find(child, depth + 1);
        if (match) return match;
      }
    };
    const match = find(query.state.data, 0);
    if (match) return match;
  }
}

export async function fetchDetailEpisodes(
  api: Api,
  userId: string,
  seriesId: string,
  signal?: AbortSignal,
  seasonId?: string
): Promise<BaseItemDto[]> {
  const result: BaseItemDto[] = [];
  const pageSize = 200;
  let startIndex = 0;
  // Page the API instead of truncating long-running series at a server default page size.
  while (true) {
    signal?.throwIfAborted();
    const { data } = await getShowApi(api).getEpisodes(
      {
        userId,
        seriesId,
        seasonId,
        isMissing: false,
        fields: [ItemFields.Overview],
        startIndex,
        limit: pageSize,
        enableUserData: true
      },
      { signal }
    );
    const items = data.Items ?? [];
    const previousCount = result.length;
    const seen = new Set(result.map((item) => item.Id));
    result.push(
      ...items.filter(
        (item) => Boolean(item.Id) && !seen.has(item.Id) && Boolean(seen.add(item.Id))
      )
    );
    startIndex += items.length;
    const reachedEnd = data.TotalRecordCount === undefined
      ? items.length < pageSize
      : startIndex >= data.TotalRecordCount;
    if (reachedEnd || result.length === previousCount) break;
  }
  return orderEpisodes(result);
}

export async function fetchContinuation(
  api: Api,
  userId: string,
  seriesId: string,
  signal?: AbortSignal
) {
  const [resume, next] = await Promise.allSettled([
    getLibraryApi(api).getResumeItems(
      {
        userId,
        parentId: seriesId,
        includeItemTypes: [BaseItemKind.Episode],
        fields: DETAIL_FIELDS,
        limit: 8
      },
      { signal }
    ),
    getShowApi(api).getNextUp(
      { userId, seriesId, enableResumable: true, fields: DETAIL_FIELDS, limit: 1 },
      { signal }
    )
  ]);
  if (signal?.aborted) throw signal.reason;
  return {
    resume:
      resume.status === 'fulfilled'
        ? (resume.value.data.Items ?? []).filter((item) => item.SeriesId === seriesId)
        : [],
    next:
      next.status === 'fulfilled'
        ? (next.value.data.Items ?? []).filter(
            (item) => !item.SeriesId || item.SeriesId === seriesId
          )
        : []
  };
}

export function safeTrailerUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function withUserData(item: BaseItemDto, override?: Partial<UserItemDataDto>): BaseItemDto {
  return override
    ? { ...item, UserData: { Key: item.UserData?.Key ?? '', ...item.UserData, ...override } }
    : item;
}

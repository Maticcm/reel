'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { BaseItemKind, ImageType, ItemFields } from '@jellyfin/sdk/lib/generated-client';
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { ArrowLeft, ArrowRight, ChevronRight, Play, Star } from 'lucide-react';
import { useRequireAuth } from '@/components/auth/auth-guard';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { MediaCarousel } from '@/components/media/media-carousel';
import { MediaCard } from '@/components/media/media-card';
import { extractMediaBadges } from '@/lib/jellyfin/media-badges';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { getWatchedProgressPercent } from '@/lib/jellyfin/items';
import { formatClock, formatRuntime, ticksToSeconds } from '@/lib/jellyfin/time';
import {
  orderEpisodes as orderEpisodesForNavigation,
  belongsToSeason,
  canonicalMediaHref,
  withUserData,
  cachedMediaPreview,
  chooseContinuation,
  detailItemOptions,
  episodeCode,
  fetchContinuation,
  fetchDetailEpisodes,
  formatMediaDate,
  isPlayableVideo,
  mediaDetailKeys,
  playbackHref,
  playbackLabel,
  uniqueItems
} from '@/lib/jellyfin/media-detail';
import { useWatchlistStore } from '@/store/watchlist-store';
import { useAuthStore } from '@/store/auth-store';
import {
  fetchOrbitExplanation,
  fetchOrbitSimilar,
  orbitQueryKeys,
  trackOrbitEvent
} from '@/orbit/client/orbit-client';
import { CinematicHero, DetailPending } from './cinematic-hero';
import { MediaActions } from './media-actions';
import { EpisodeList } from './episode-list';
import { ChapterList, MediaAbout, PlaybackDetails } from './media-sections';
import { useMusicPlayerStore } from '@/store/music-player-store';

export function MediaDetailPage({ id }: { id: string }) {
  const { initialized, authenticated, api, server, session } = useRequireAuth();
  const client = useQueryClient();
  const router = useRouter();
  const params = useSearchParams();
  const userId = session?.user.Id;
  const serverUrl = server?.url;
  const itemQuery = useQuery({
    ...detailItemOptions(api, serverUrl, userId, id),
    enabled: Boolean(authenticated && api && userId && id),
    placeholderData: () =>
      serverUrl && userId ? cachedMediaPreview(client, serverUrl, userId, id) : undefined
  });
  const rawItem = itemQuery.data;
  const overrides = useWatchlistStore((state) => state.userDataOverrides);
  const override = overrides[id];
  const item = rawItem ? withUserData(rawItem, override) : null;
  const series = item?.Type === BaseItemKind.Series;
  const season = item?.Type === BaseItemKind.Season;
  const episode = item?.Type === BaseItemKind.Episode;
  const audio = item?.Type === BaseItemKind.Audio;
  const canonicalHref = canonicalMediaHref(item);
  const collection = Boolean(
    (item?.IsFolder || item?.Type === 'BoxSet' || item?.Type === 'Playlist') &&
    !series &&
    !season &&
    !canonicalHref
  );
  const episodeParentId = episode ? (item.SeasonId ?? item.ParentId ?? '') : '';
  const episodeParent = useQuery({
    ...detailItemOptions(api, serverUrl, userId, episodeParentId),
    enabled: Boolean(authenticated && episode && episodeParentId && !item?.SeriesId)
  });
  const parentSeriesId = episodeParent.data?.Type === 'Series'
    ? episodeParent.data.Id
    : (episodeParent.data?.SeriesId ?? episodeParent.data?.ParentId);
  const seriesId = series
    ? id
    : (item?.SeriesId ?? (season ? item?.ParentId : parentSeriesId) ?? '');
  const seasonsQuery = useQuery({
    queryKey: mediaDetailKeys.seasons(serverUrl, userId, seriesId),
    enabled: Boolean(authenticated && api && userId && seriesId),
    queryFn: async ({ signal }) => {
      const result = await getShowApi(api!).getSeasons(
        { seriesId, userId: userId!, fields: [ItemFields.Overview], enableUserData: true },
        { signal }
      );
      return uniqueItems(result.data.Items ?? []).sort(
        (a, b) => (a.IndexNumber ?? 9999) - (b.IndexNumber ?? 9999)
      );
    }
  });
  const continuationQuery = useQuery({
    queryKey: mediaDetailKeys.next(serverUrl, userId, seriesId),
    enabled: Boolean(authenticated && api && userId && seriesId && (series || season)),
    queryFn: ({ signal }) => fetchContinuation(api!, userId!, seriesId, signal),
    staleTime: 30_000
  });
  const seasons = seasonsQuery.data ?? [];
  const requestedSeason = params.get('season');
  const knownEpisodeSeason = episodeParentId !== seriesId ? episodeParentId : '';
  const activeSeason = season
    ? item
    : episode
      ? seasons.find((entry) => knownEpisodeSeason
        ? entry.Id === knownEpisodeSeason
        : typeof item.ParentIndexNumber === 'number' && entry.IndexNumber === item.ParentIndexNumber)
      : (seasons.find((entry) => entry.Id === requestedSeason) ??
        seasons.find((entry) => (entry.IndexNumber ?? 1) > 0) ??
        seasons[0]);
  const seasonId = episode ? (activeSeason?.Id ?? knownEpisodeSeason) : '';
  const episodeScope = season ? id : episode ? seasonId : activeSeason?.Id;
  const episodesEnabled = Boolean(
    authenticated && api && userId && seriesId && (episodeScope || seasonsQuery.isFetched)
  );
  const episodesQuery = useQuery({
    queryKey: mediaDetailKeys.episodes(serverUrl, userId, seriesId, episodeScope),
    enabled: episodesEnabled,
    queryFn: ({ signal }) => fetchDetailEpisodes(api!, userId!, seriesId, signal, episodeScope)
  });
  const adjacent = useQuery({
    queryKey: ['obsidian', 'media-adjacent', serverUrl, userId, id],
    enabled: Boolean(authenticated && api && userId && episode && seriesId),
    queryFn: async ({ signal }) =>
      orderEpisodesForNavigation(
        (
          await getShowApi(api!).getEpisodes(
            {
              userId: userId!,
              seriesId,
              adjacentTo: id,
              isMissing: false,
              fields: [ItemFields.Overview]
            },
            { signal }
          )
        ).data.Items ?? []
      ),
    staleTime: 60_000
  });
  const allEpisodes = (episodesQuery.data ?? []).map((entry) =>
    withUserData(entry.SeriesId ? entry : { ...entry, SeriesId: seriesId }, overrides[entry.Id ?? ''])
  );
  const visibleEpisodes = activeSeason?.Id
    ? allEpisodes.filter((entry) => belongsToSeason(entry, activeSeason, Boolean(episodeScope)))
    : episodeScope
      ? allEpisodes.filter((entry) =>
          belongsToSeason(entry, { Id: episodeScope, IndexNumber: item?.ParentIndexNumber })
        )
      : allEpisodes;
  const [episodeWindow, setEpisodeWindow] = useState({ scope: episodeScope, limit: 24 });
  const visibleCount = episodeWindow.scope === episodeScope ? episodeWindow.limit : 24;
  const scopedResume = (continuationQuery.data?.resume ?? [])
    .map((entry) => withUserData(entry, overrides[entry.Id ?? '']))
    .filter((entry) => !season || belongsToSeason(entry, item));
  const scopedNext = (continuationQuery.data?.next ?? [])
    .map((entry) => withUserData(entry, overrides[entry.Id ?? '']))
    .filter((entry) => !season || belongsToSeason(entry, item));
  const continuation = chooseContinuation(
    scopedResume,
    scopedNext,
    season ? visibleEpisodes : allEpisodes,
    seriesId
  );
  const primaryItem = series || season ? continuation : isPlayableVideo(item) ? item : null;
  const primaryOverride = useWatchlistStore(
    (state) => state.userDataOverrides[primaryItem?.Id ?? '']
  );
  const primary = primaryItem ? withUserData(primaryItem, primaryOverride) : null;
  const sourceId = item?.MediaSources?.some((source) => source.Id === params.get('version'))
    ? params.get('version')!
    : (item?.MediaSources?.[0]?.Id ?? undefined);
  const playbackSourceId = (item?.MediaSources?.length ?? 0) > 1 ? sourceId : undefined;
  const playbackPending = Boolean(
    (series || season) &&
    seriesId &&
    !primary &&
    (seasonsQuery.isLoading || episodesQuery.isLoading || continuationQuery.isLoading)
  );
  const children = useInfiniteQuery({
    queryKey: ['obsidian', 'media-children', serverUrl, userId, id],
    initialPageParam: 0,
    enabled: Boolean(authenticated && api && userId && collection),
    queryFn: async ({ signal, pageParam }) =>
      (
        await getLibraryApi(api!).getItems(
          {
            userId: userId!,
            parentId: id,
            recursive: false,
            startIndex: pageParam,
            limit: 36,
            enableUserData: true,
            fields: [ItemFields.Overview]
          },
          { signal }
        )
      ).data,
    getNextPageParam: (page, _pages, start) =>
      (page.Items?.length ?? 0) === 36 && start + 36 < (page.TotalRecordCount ?? Infinity)
        ? start + 36
        : undefined
  });
  const childItems = uniqueItems(
    children.data?.pages.flatMap((page) => page.Items ?? []) ?? [],
    id
  );
  const orbitTargetId =
    item?.Type === BaseItemKind.Movie || item?.Type === BaseItemKind.Series
      ? (item.Id ?? '')
      : (episode || season) && seriesId
        ? seriesId
        : '';
  const orbit = useQuery({
    queryKey: orbitQueryKeys.similar(serverUrl, userId, orbitTargetId),
    enabled: Boolean(authenticated && orbitTargetId && !canonicalHref && !audio),
    queryFn: ({ signal }) => fetchOrbitSimilar(orbitTargetId, 16, signal),
    retry: 0
  });
  const explanation = useQuery({
    queryKey: orbitQueryKeys.explain(serverUrl, userId, orbitTargetId),
    enabled: Boolean(authenticated && orbitTargetId && !canonicalHref && !audio),
    queryFn: ({ signal }) => fetchOrbitExplanation(orbitTargetId, signal),
    retry: 0
  });
  const fallback = useQuery({
    queryKey: ['obsidian', 'media-detail', serverUrl, userId, 'similar', orbitTargetId || id],
    enabled: Boolean(
      authenticated &&
      api &&
      item?.Id &&
      !canonicalHref &&
      !audio &&
      !collection &&
      (!orbitTargetId || (orbit.isFetched && !orbit.data?.items.length))
    ),
    queryFn: async ({ signal }) =>
      (
        await getLibraryApi(api!).getSimilarItems(
          {
            itemId: orbitTargetId || id,
            userId: userId!,
            limit: 16,
            fields: [ItemFields.Overview, ItemFields.MediaSources]
          },
          { signal }
        )
      ).data.Items ?? [],
    retry: 0
  });

  useEffect(() => {
    if (authenticated && orbitTargetId && !canonicalHref && !audio)
      trackOrbitEvent({ eventType: 'details_open', itemId: orbitTargetId });
  }, [authenticated, orbitTargetId, canonicalHref, audio]);
  useEffect(() => {
    if (rawItem?.Name) document.title = `${rawItem.Name} | Reel`;
  }, [rawItem?.Name]);
  useEffect(() => {
    if (canonicalHref && !itemQuery.isPlaceholderData && !itemQuery.isError)
      router.replace(canonicalHref, { scroll: false });
  }, [canonicalHref, itemQuery.isPlaceholderData, itemQuery.isError, router]);

  const changeQuery = (key: string, value: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set(key, value);
    window.history.pushState(null, '', `${url.pathname}${url.search}${url.hash}`);
  };
  if (!initialized || !authenticated) return <DetailPending />;
  if (!userId)
    return (
      <div className="reel-detail-container pt-32">
        <h1 className="reel-detail-heading">Your profile could not be restored</h1>
        <Button className="mt-6" onClick={() => useAuthStore.getState().switchUser()}>
          Sign in again
        </Button>
      </div>
    );
  if (itemQuery.isLoading && !item) return <DetailPending />;
  const status = (itemQuery.error as { response?: { status?: number } } | null)?.response?.status;
  const refreshFailed = itemQuery.isRefetchError && !canonicalHref &&
    (status === undefined || status === 408 || status === 429 || status >= 500);
  if (!item || (itemQuery.isError && !refreshFailed)) {
    return (
      <div className="reel-detail-container flex min-h-[60dvh] flex-col justify-center pt-24">
        <h1 className="text-3xl font-semibold">
          {status === 401 ? 'Your session has expired' : 'Title unavailable'}
        </h1>
        <p className="mt-3 max-w-lg text-text-secondary">
          {status === 401
            ? 'Sign in again to continue browsing your library.'
            : status === 403 || status === 404
              ? 'This title is missing or is not available to your profile.'
              : 'The server could not load this title. Check your connection and try again.'}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {status === 401 ? (
            <Button onClick={() => useAuthStore.getState().switchUser()}>Sign in again</Button>
          ) : (
            <Button onClick={() => void itemQuery.refetch()}>Retry</Button>
          )}
          <Button variant="secondary" asChild>
            <Link href="/">Back to Home</Link>
          </Button>
        </div>
      </div>
    );
  }
  if (canonicalHref) return <DetailPending />;
  const backdrop = getItemImageUrl(serverUrl, session?.accessToken, item, ImageType.Backdrop, {
    maxWidth: 3840,
    quality: 92
  });
  const thumbnail = getItemImageUrl(
    serverUrl,
    session?.accessToken,
    item,
    episode ? ImageType.Primary : ImageType.Thumb,
    { maxWidth: 1920, quality: 92 }
  );
  const logo =
    !episode && !season
      ? getItemImageUrl(serverUrl, session?.accessToken, item, ImageType.Logo, {
          maxWidth: 1000,
          quality: 95
        })
      : null;
  const poster = getItemImageUrl(serverUrl, session?.accessToken, item, ImageType.Primary, {
    maxWidth: 1920,
    quality: 92
  });
  const art =
    episode && thumbnail.url
      ? thumbnail
      : backdrop.url
        ? backdrop
        : thumbnail.url
          ? thumbnail
          : poster;
  const badges = extractMediaBadges(item);
  const label = primary ? playbackLabel(primary, series || season) : 'Play';
  const progress = primary
    ? primary.UserData?.Played
      ? 100
      : getWatchedProgressPercent(primary)
    : 0;
  const navigableEpisodes = orderEpisodesForNavigation([
    ...(adjacent.data ?? allEpisodes),
    ...(episode ? [item] : [])
  ]).filter(isPlayableVideo);
  const currentIndex = navigableEpisodes.findIndex((entry) => entry.Id === id);
  const neighbors =
    episode && currentIndex >= 0
      ? [navigableEpisodes[currentIndex - 1], navigableEpisodes[currentIndex + 1]]
      : [];
  const title = season ? (item.Name ?? 'Season') : (item.Name ?? 'Untitled');
  const date = episode ? formatMediaDate(item.PremiereDate) : '';
  const recommendations = uniqueItems(
    orbit.data?.items.length
      ? orbit.data.items.map((entry) => entry.item)
      : (fallback.data ?? []),
    orbitTargetId || id
  ).filter((entry) => !entry.IsPlaceHolder && entry.LocationType !== 'Virtual');
  const seasonProgress = visibleEpisodes.length
    ? Math.round(
        (visibleEpisodes.filter((entry) => entry.UserData?.Played).length /
          visibleEpisodes.length) *
          100
      )
    : 0;
  return (
    <article className="reel-detail-page" data-testid="media-detail-page">
      <CinematicHero
        title={title}
        backdrop={art.url}
        srcSet={art.srcSet}
        blurhash={art.blurhash}
        logo={logo?.url}
        synopsis={item.Overview}
        context={
          (season || episode) && seriesId ? (
            <>
              <Link href={`/item/${seriesId}`} className="hover:text-text-primary">
                {item.SeriesName ?? 'Back to series'}
              </Link>
              <ChevronRight className="size-3" aria-hidden="true" />
              {episode && seasonId ? (
                <Link href={`/item/${seasonId}`} className="hover:text-text-primary">
                  {item.SeasonName ??
                    (item.ParentIndexNumber === 0
                      ? 'Specials'
                      : typeof item.ParentIndexNumber === 'number'
                        ? `Season ${item.ParentIndexNumber}`
                        : 'Season')}
                </Link>
              ) : (
                <span>{item.Name}</span>
              )}
            </>
          ) : undefined
        }
        metadata={
          <>
            {episode && episodeCode(item) && (
              <span className="font-medium text-text-primary">{episodeCode(item)}</span>
            )}
            {item.ProductionYear && !episode ? (
              <span>
                {item.ProductionYear}
                {series && item.EndDate && formatMediaDate(item.EndDate)
                  ? ` - ${new Date(item.EndDate).getUTCFullYear()}`
                  : ''}
              </span>
            ) : null}
            {series && item.Status && <span>{item.Status}</span>}
            {date && <time dateTime={item.PremiereDate!}>{date}</time>}
            {item.OfficialRating && (
              <span className="rounded border border-white/30 px-1.5 py-0.5 text-xs">
                {item.OfficialRating}
              </span>
            )}
            {!series && !season && formatRuntime(item.RunTimeTicks) && (
              <span>{formatRuntime(item.RunTimeTicks)}</span>
            )}
            {typeof item.CommunityRating === 'number' &&
              Number.isFinite(item.CommunityRating) &&
              item.CommunityRating > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Star className="size-3.5 text-warning" fill="currentColor" aria-hidden="true" />
                  <span className="sr-only">Community rating </span>
                  {item.CommunityRating.toFixed(1)}
                  <span className="sr-only"> out of 10</span>
                </span>
              )}
            {item.Genres?.slice(0, 2).map((genre) => (
              <Link
                key={genre}
                href={`/search?genre=${encodeURIComponent(genre)}`}
                className="hover:text-text-primary"
              >
                {genre}
              </Link>
            ))}
            {[badges.resolution, badges.hdr, badges.audioBadge].filter(Boolean).map((badge) => (
              <span key={badge} className="text-xs font-medium text-text-primary">
                {badge}
              </span>
            ))}
            {season && !episodesQuery.isPending && (
              <span>
                {visibleEpisodes.length} {visibleEpisodes.length === 1 ? 'episode' : 'episodes'}
              </span>
            )}
          </>
        }
        actions={
          <>
            {audio ? (
              <Button
                size="lg"
                disabled={
                  item.PlayAccess === 'None' ||
                  item.IsPlaceHolder ||
                  ['Virtual', 'Offline'].includes(item.LocationType ?? '')
                }
                onClick={() => useMusicPlayerStore.getState().playTrack(item)}
              >
                <Play className="size-4" fill="currentColor" aria-hidden="true" />
                Play track
              </Button>
            ) : canonicalHref ? (
              <Button asChild size="lg">
                <Link href={canonicalHref}>Open music details</Link>
              </Button>
            ) : primary ? (
              <Button asChild size="lg" className="min-w-36">
                <Link
                  data-reel-return-focus={`detail-playback:${id}`}
                  href={playbackHref(primary, primary.Id === id ? playbackSourceId : undefined)}
                >
                  <Play className="size-4" fill="currentColor" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              </Button>
            ) : (
              !collection && (
                <Button size="lg" className="min-w-36" disabled loading={playbackPending}>
                  {playbackPending
                    ? 'Finding episode'
                    : series || season
                      ? 'No playable episodes'
                      : 'Unavailable'}
                </Button>
              )
            )}
            {!audio && (
              <MediaActions
                item={item}
                orbitTargetId={orbitTargetId}
                orbitTargetName={
                  episode || season
                    ? (item.SeriesName ?? item.Name ?? undefined)
                    : (item.Name ?? undefined)
                }
              />
            )}
            {audio && item.AlbumId && (
              <Button variant="secondary" asChild>
                <Link href={`/music/album/${encodeURIComponent(item.AlbumId)}`}>Open album</Link>
              </Button>
            )}
          </>
        }
        progress={
          primary && label === 'Resume' ? (
            <>
              <div
                className="h-1 overflow-hidden rounded-full bg-white/20"
                role="progressbar"
                aria-label="Watched progress"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="h-full bg-accent" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-2 text-xs text-text-secondary tabular-nums">
                {formatClock(ticksToSeconds(primary.UserData?.PlaybackPositionTicks))} watched
                {primary.RunTimeTicks ? ` / ${formatRuntime(primary.RunTimeTicks)}` : ''}
                {(series || season) && (
                  <span className="ml-2">
                    {episodeCode(primary)} {primary.Name}
                  </span>
                )}
              </p>
            </>
          ) : primary?.UserData?.Played ? (
            <p className="text-sm text-text-secondary">Watched</p>
          ) : (series || season) && primary ? (
            <p className="text-sm text-text-secondary">
              {episodeCode(primary)} {primary.Name}
            </p>
          ) : undefined
        }
      />
      {refreshFailed && (
        <div className="reel-detail-container my-4">
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-error/35 bg-error/10 px-4 py-3 text-sm text-text-primary"
          >
            <p>Couldn’t refresh these details.</p>
            <Button variant="secondary" size="sm" loading={itemQuery.isFetching} onClick={() => void itemQuery.refetch()}>
              Retry
            </Button>
          </div>
        </div>
      )}
      {episode && neighbors.some(Boolean) && (
        <nav
          aria-label="Episode navigation"
          className="reel-detail-container flex flex-wrap items-stretch justify-between gap-4 pb-4"
        >
          {neighbors.map((neighbor, index) =>
            neighbor ? (
              <Link
                key={neighbor.Id}
                href={`/item/${neighbor.Id}`}
                className="flex min-h-14 max-w-[48%] items-center gap-3 text-sm hover:text-accent"
              >
                {index === 0 && <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />}
                <span className="min-w-0">
                  <span className="block text-xs text-text-secondary">
                    {index === 0 ? 'Previous episode' : 'Next episode'}
                  </span>
                  <span className="mt-1 block truncate">
                    {episodeCode(neighbor)} {neighbor.Name}
                  </span>
                </span>
                {index === 1 && <ArrowRight className="size-4 shrink-0" aria-hidden="true" />}
              </Link>
            ) : (
              <span key={index} />
            )
          )}
        </nav>
      )}
      {(series || season || episode) && seriesId && (
        <section className="reel-detail-container" aria-label="Episodes">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <h2 className="reel-detail-heading">Episodes</h2>
              {season && visibleEpisodes.length > 0 && (
                <p className="mt-2 text-sm text-text-secondary">
                  {visibleEpisodes.filter((entry) => entry.UserData?.Played).length} of{' '}
                  {visibleEpisodes.length} watched ({seasonProgress}%)
                </p>
              )}
            </div>
            {series && seasons.length > 0 && (
              <div className="w-full sm:w-72">
                <label htmlFor="season-selector" className="sr-only">
                  Season
                </label>
                <Select
                  value={activeSeason?.Id ?? ''}
                  onValueChange={(value) => changeQuery('season', value)}
                >
                  <SelectTrigger id="season-selector">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {seasons.map((entry) => (
                      <SelectItem key={entry.Id} value={entry.Id!}>
                        {entry.Name ??
                          (entry.IndexNumber === 0
                            ? 'Specials'
                            : `Season ${entry.IndexNumber ?? ''}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          {series && activeSeason?.Id && !episodesQuery.isPending && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-text-secondary">
              <span>
                {visibleEpisodes.length} {visibleEpisodes.length === 1 ? 'episode' : 'episodes'}
              </span>
              <Link
                href={`/item/${activeSeason.Id}`}
                className="min-h-11 content-center hover:text-accent"
              >
                Season details
              </Link>
            </div>
          )}
          {episodesQuery.isLoading || seasonsQuery.isLoading ? (
            <p role="status" className="py-8 text-sm text-text-secondary">
              Loading episodes...
            </p>
          ) : episodesQuery.isError ? (
            <div role="alert" className="py-8">
              <p className="mb-3 text-text-secondary">
                Episodes could not be loaded. Your title details are still available.
              </p>
              <Button variant="secondary" onClick={() => void episodesQuery.refetch()}>
                Retry episodes
              </Button>
            </div>
          ) : visibleEpisodes.length ? (
            <>
              <EpisodeList
                episodes={visibleEpisodes.slice(0, visibleCount)}
                serverUrl={serverUrl}
                token={session?.accessToken}
                currentId={episode ? id : undefined}
              />
              {visibleCount < visibleEpisodes.length && (
                <Button
                  variant="secondary"
                  className="mt-5"
                  onClick={() =>
                    setEpisodeWindow({ scope: episodeScope, limit: visibleCount + 24 })
                  }
                >
                  Show more episodes
                </Button>
              )}
            </>
          ) : (
            <p className="py-8 text-sm text-text-secondary">
              No episodes are available to your profile{activeSeason ? ' in this season' : ''}.
            </p>
          )}
          {seasonsQuery.isError && (
            <p role="status" className="mt-3 text-sm text-text-secondary">
              Season names could not be loaded. Showing the accessible episode list.
            </p>
          )}
        </section>
      )}
      {collection && (
        <section className="reel-detail-container" aria-label="Collection contents">
          <h2 className="reel-detail-heading">Titles</h2>
          {children.isLoading ? (
            <p role="status" className="py-6 text-text-secondary">
              Loading titles…
            </p>
          ) : children.isError && childItems.length === 0 ? (
            <div className="py-6">
              <p className="text-text-secondary">Titles could not be loaded.</p>
              <Button variant="secondary" onClick={() => void children.refetch()}>
                Retry titles
              </Button>
            </div>
          ) : (
            <>
              <div className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">
                {childItems.map((child) => (
                  <MediaCard key={child.Id} item={child} variant="grid" />
                ))}
              </div>
              {!childItems.length && (
                <p className="py-6 text-text-secondary">
                  No titles are available to your profile in this collection.
                </p>
              )}
              {children.isFetchNextPageError ? (
                <div role="alert" className="mt-6 flex flex-wrap items-center gap-3">
                  <p className="text-sm text-text-secondary">Could not load more titles.</p>
                  <Button
                    variant="secondary"
                    disabled={children.isFetchingNextPage}
                    onClick={() => void children.fetchNextPage()}
                  >
                    Retry loading more
                  </Button>
                </div>
              ) : children.hasNextPage ? (
                <Button
                  variant="secondary"
                  className="mt-6"
                  disabled={children.isFetchingNextPage}
                  onClick={() => void children.fetchNextPage()}
                >
                  Show more titles
                </Button>
              ) : null}
            </>
          )}
        </section>
      )}
      <MediaAbout
        item={item}
        serverUrl={serverUrl}
        token={session?.accessToken}
        explanation={explanation.data?.explanation?.summary}
      />
      <PlaybackDetails
        item={item}
        sourceId={sourceId}
        onSourceChange={(value) => changeQuery('version', value)}
      />
      {isPlayableVideo(item) && (
        <ChapterList
          item={item}
          sourceId={sourceId}
          serverUrl={serverUrl}
          token={session?.accessToken}
        />
      )}
      {recommendations.length > 0 && (
        <div className="pt-2">
          <MediaCarousel
            title="More Like This"
            items={recommendations}
            orbitMeta={
              orbit.data?.items.length && orbitTargetId
                ? {
                    recommendationId: `orbit-sim-${orbitTargetId}`,
                    shelfId: 'because_you_watched',
                    entriesById: new Map(
                      orbit.data.items
                        .filter((entry) => entry.item.Id && entry.item.Id !== orbitTargetId)
                        .map((entry) => [entry.item.Id!, entry])
                    )
                  }
                : undefined
            }
          />
        </div>
      )}
    </article>
  );
}

'use client';

import { useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import type { Api } from '@jellyfin/sdk';
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client';
import {
  fetchBrowseGenres,
  fetchBrowsePage,
  fetchHomeShelves,
  fetchLibraryMeta,
  fetchMyListCollections,
  normalizeCollectionType,
  obsidianQueryKeys,
  resolveLibraryItemTypes,
  type HomeShelvesPayload,
  type LibraryMeta
} from '@/lib/jellyfin/queries';
import { detailItemOptions } from '@/lib/jellyfin/media-detail';
import {
  fetchAlbumDetail,
  fetchArtistDetail,
  fetchMusicFavorites,
  fetchMusicGenreDetail,
  fetchMusicHome,
  fetchMusicPlaylists,
  fetchPlaylistDetail,
  musicQueryKeys
} from '@/lib/jellyfin/music-queries';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import {
  fetchOrbitHome,
  fetchOrbitMusicHome,
  fetchOrbitStatus,
  fetchSeerrTitleDetail,
  orbitQueryKeys
} from '@/orbit/client/orbit-client';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useNavStateStore } from '@/store/nav-state-store';
import { useWatchlistStore } from '@/store/watchlist-store';

const PREFETCH_COOLDOWN_MS = 30_000;
const MAX_CONCURRENT_PREFETCH = 2;

const lastPrefetchByHref = new Map<string, number>();
let activeDataPrefetches = 0;

export function clearPrefetchHistory(): void {
  lastPrefetchByHref.clear();
  activeDataPrefetches = 0;
}

export function canPrefetchData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const conn = nav.connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
    return false;
  }
  return true;
}

function trackBoundedPrefetch(fn: () => Promise<unknown>): boolean {
  if (activeDataPrefetches >= MAX_CONCURRENT_PREFETCH) return false;
  activeDataPrefetches += 1;
  void fn()
    .catch(() => undefined)
    .finally(() => {
      activeDataPrefetches = Math.max(0, activeDataPrefetches - 1);
    });
  return true;
}

export interface PrefetchRouteParams {
  href: string;
  router: Pick<ReturnType<typeof useRouter>, 'prefetch'>;
  queryClient?: QueryClient | null;
  api: Api | null;
  serverUrl?: string;
  userId?: string;
  myListIds?: string[];
}

type RouteDataParams = Omit<PrefetchRouteParams, 'router'>;
type ScheduleData = (task: () => Promise<unknown>, optional?: boolean) => void;

function decodeRouteSegment(value: string): string | null {
  try { return decodeURIComponent(value); } catch { return null; }
}

export function prefetchRouteWithData(params: PrefetchRouteParams): void {
  const { href, router } = params;
  if (!href.startsWith('/') || href.startsWith('//')) return;
  const key = JSON.stringify([params.serverUrl, params.userId, href]);
  const now = Date.now();
  const prevAt = lastPrefetchByHref.get(key);
  if (prevAt && now - prevAt < PREFETCH_COOLDOWN_MS) return;
  try { router.prefetch(href); } catch { /* Router mocks may not implement prefetch. */ }

  if (canPrefetchData() && params.api && params.userId) {
    let queued = false;
    scheduleRouteData(params, (task) => { if (trackBoundedPrefetch(task)) queued = true; });
    // Another visible card can consume both slots. A later hover or focus may retry.
    if (!queued && activeDataPrefetches >= MAX_CONCURRENT_PREFETCH) return;
  }
  lastPrefetchByHref.set(key, now);
  if (lastPrefetchByHref.size > 160) {
    const oldest = lastPrefetchByHref.keys().next().value;
    if (oldest) lastPrefetchByHref.delete(oldest);
  }
}

/** Explicit navigation always prepares its essential data, even when speculative work is busy. */
export async function prepareRouteData(params: RouteDataParams): Promise<void> {
  const pending: Promise<unknown>[] = [];
  scheduleRouteData(params, (task, optional) => {
    if (!optional) pending.push(task());
  });
  // Failed queries stay in the query cache so the destination can render its own error state.
  await Promise.allSettled(pending);
}

function scheduleRouteData({ href, queryClient, api, serverUrl, userId, myListIds = [] }: RouteDataParams,
  schedule: ScheduleData): void {
  if (!queryClient || !api || !serverUrl || !userId) return;
  // Keep the destination's error state available for its explicit Retry action.
  // Late hover or focus events can also arrive after preparation has settled.
  const prefetchQuery: QueryClient['prefetchQuery'] = (options) =>
    queryClient.getQueryState(options.queryKey)?.status === 'error'
      ? Promise.resolve() : queryClient.prefetchQuery(options);
  const prefetchInfiniteQuery: QueryClient['prefetchInfiniteQuery'] = (options) =>
    queryClient.getQueryState(options.queryKey)?.status === 'error'
      ? Promise.resolve() : queryClient.prefetchInfiniteQuery(options);
  const pathname = href.split('?')[0]?.split('#')[0] ?? href;

  if (pathname === '/') {
    schedule(() =>
      prefetchQuery({
        queryKey: obsidianQueryKeys.home(serverUrl, userId),
        queryFn: ({ signal }) => fetchHomeShelves(api, userId, signal)
      })
    );
    schedule(() =>
      prefetchQuery({
        queryKey: orbitQueryKeys.home(serverUrl, userId),
        queryFn: ({ signal }) => fetchOrbitHome({ signal })
      }),
      true
    );
    return;
  }

  const scheduleBrowseCatalog = (parentId: string | undefined, itemTypes: BaseItemKind[]) => {
    const typesKey = itemTypes.join(',');
    const navBrowse = useNavStateStore.getState().getBrowseState(parentId ? `library:${parentId}` : typesKey);

    schedule(
      () =>
        prefetchQuery({
          queryKey: obsidianQueryKeys.browseFilters(serverUrl, userId, parentId, typesKey),
          queryFn: ({ signal }) =>
            fetchBrowseGenres(api, userId, { parentId, includeItemTypes: itemTypes, signal }),
          staleTime: 10 * 60_000
        }),
      true
    );
    schedule(() =>
      prefetchInfiniteQuery({
        queryKey: obsidianQueryKeys.browseCatalog(serverUrl, userId, {
          parentId,
          typesKey,
          sortId: navBrowse.sortId,
          selectedGenre: navBrowse.selectedGenre,
          onlyUnwatched: navBrowse.onlyUnwatched,
          onlyFavorites: navBrowse.onlyFavorites,
          only4K: navBrowse.only4K,
          decade: navBrowse.decade
        }),
        initialPageParam: 0 as number,
        getNextPageParam: () => undefined as number | undefined,
        queryFn: ({ pageParam, signal }) =>
          fetchBrowsePage(api, userId, {
            parentId,
            includeItemTypes: itemTypes,
            sortId: navBrowse.sortId,
            selectedGenre: navBrowse.selectedGenre,
            onlyUnwatched: navBrowse.onlyUnwatched,
            onlyFavorites: navBrowse.onlyFavorites,
            only4K: navBrowse.only4K,
            decade: navBrowse.decade,
            startIndex: typeof pageParam === 'number' ? pageParam : 0,
            signal
          })
      })
    );
  };

  if (pathname.startsWith('/library/')) {
    const parentId = decodeRouteSegment(pathname.slice('/library/'.length)) ?? undefined;
    if (!parentId) return;

    const cachedHomeLib = queryClient
      .getQueryData<HomeShelvesPayload>(obsidianQueryKeys.home(serverUrl, userId))
      ?.libraries.find((entry) => entry.Id === parentId);
    const cachedMeta: LibraryMeta | undefined =
      queryClient.getQueryData<LibraryMeta>(obsidianQueryKeys.libraryMeta(serverUrl, userId, parentId))
      ?? (cachedHomeLib
        ? {
            name: cachedHomeLib.Name ?? 'Library',
            collectionType: normalizeCollectionType(cachedHomeLib.CollectionType)
          }
        : undefined);

    if (cachedMeta) {
      queryClient.setQueryData(obsidianQueryKeys.libraryMeta(serverUrl, userId, parentId), cachedMeta);
      if (cachedMeta.collectionType === 'music') {
        schedule(() =>
          prefetchQuery({
            queryKey: musicQueryKeys.home(serverUrl, userId),
            queryFn: ({ signal }) => fetchMusicHome(api, userId, signal)
          })
        );
        return;
      }

      scheduleBrowseCatalog(parentId, resolveLibraryItemTypes(cachedMeta.collectionType));
      return;
    }

    schedule(async () => {
      const metaKey = obsidianQueryKeys.libraryMeta(serverUrl, userId, parentId);
      if (queryClient.getQueryState(metaKey)?.status === 'error') {
        return;
      }
      const meta = await queryClient.fetchQuery({
        queryKey: metaKey,
        queryFn: ({ signal }) => fetchLibraryMeta(api, userId, parentId, signal)
      });
      if (meta.collectionType === 'music') {
        await prefetchQuery({
          queryKey: musicQueryKeys.home(serverUrl, userId),
          queryFn: ({ signal }) => fetchMusicHome(api, userId, signal)
        });
        return;
      }
      const itemTypes = resolveLibraryItemTypes(meta.collectionType);
      const typesKey = itemTypes.join(',');
      const navBrowse = useNavStateStore.getState().getBrowseState(`library:${parentId}`);
      await prefetchInfiniteQuery({
        queryKey: obsidianQueryKeys.browseCatalog(serverUrl, userId, {
          parentId,
          typesKey,
          sortId: navBrowse.sortId,
          selectedGenre: navBrowse.selectedGenre,
          onlyUnwatched: navBrowse.onlyUnwatched,
          onlyFavorites: navBrowse.onlyFavorites,
          only4K: navBrowse.only4K,
          decade: navBrowse.decade
        }),
        initialPageParam: 0 as number,
        getNextPageParam: () => undefined as number | undefined,
        queryFn: ({ pageParam, signal }) =>
          fetchBrowsePage(api, userId, {
            parentId,
            includeItemTypes: itemTypes,
            sortId: navBrowse.sortId,
            selectedGenre: navBrowse.selectedGenre,
            onlyUnwatched: navBrowse.onlyUnwatched,
            onlyFavorites: navBrowse.onlyFavorites,
            only4K: navBrowse.only4K,
            decade: navBrowse.decade,
            startIndex: typeof pageParam === 'number' ? pageParam : 0,
            signal
          })
      });
    });
    return;
  }

  if (pathname === '/movies' || pathname === '/series') {
    const isSeries = pathname === '/series';
    scheduleBrowseCatalog(undefined, [isSeries ? BaseItemKind.Series : BaseItemKind.Movie]);
    return;
  }

  if (pathname === '/music') {
    schedule(() =>
      prefetchQuery({
        queryKey: musicQueryKeys.home(serverUrl, userId),
        queryFn: ({ signal }) => fetchMusicHome(api, userId, signal)
      })
    );
    schedule(() =>
      prefetchQuery({
        queryKey: orbitQueryKeys.musicHome(serverUrl, userId),
        queryFn: ({ signal }) => fetchOrbitMusicHome(false, signal)
      }),
      true
    );
    return;
  }

  if (pathname === '/music/favorites') {
    schedule(() =>
      prefetchQuery({
        queryKey: musicQueryKeys.favorites(serverUrl, userId),
        queryFn: ({ signal }) => fetchMusicFavorites(api, userId, signal)
      })
    );
    return;
  }

  if (pathname === '/music/playlists') {
    schedule(() =>
      prefetchQuery({
        queryKey: musicQueryKeys.playlists(serverUrl, userId),
        queryFn: ({ signal }) => fetchMusicPlaylists(api, userId, signal)
      })
    );
    return;
  }

  if (pathname === '/my-list') {
    const myListIdsKey = myListIds.join(',');
    schedule(() =>
      prefetchQuery({
        queryKey: obsidianQueryKeys.myListPage(serverUrl, userId, myListIdsKey),
        queryFn: ({ signal }) => fetchMyListCollections(api, userId, myListIds, signal)
      })
    );
    return;
  }

  if (pathname === '/settings') {
    schedule(() =>
      prefetchQuery({
        queryKey: orbitQueryKeys.status(serverUrl, userId),
        queryFn: ({ signal }) => fetchOrbitStatus(false, signal)
      }),
      true
    );
    return;
  }

  if (pathname.startsWith('/item/')) {
    const id = pathname.slice('/item/'.length).split('/')[0];
    if (id) {
      schedule(() => prefetchQuery(detailItemOptions(api, serverUrl, userId, id)));
    }
    return;
  }

  if (pathname.startsWith('/music/album/')) {
    const id = pathname.slice('/music/album/'.length).split('/')[0];
    if (id) {
      schedule(() =>
        prefetchQuery({
          queryKey: musicQueryKeys.album(serverUrl, userId, id),
          queryFn: ({ signal }) => fetchAlbumDetail(api, userId, id, signal)
        })
      );
    }
    return;
  }

  if (pathname.startsWith('/music/artist/')) {
    const id = pathname.slice('/music/artist/'.length).split('/')[0];
    if (id) {
      schedule(() =>
        prefetchQuery({
          queryKey: musicQueryKeys.artist(serverUrl, userId, id),
          queryFn: ({ signal }) => fetchArtistDetail(api, userId, id, signal)
        })
      );
    }
    return;
  }

  if (pathname.startsWith('/music/playlists/')) {
    const id = pathname.slice('/music/playlists/'.length).split('/')[0];
    if (id) {
      schedule(() =>
        prefetchQuery({
          queryKey: musicQueryKeys.playlistDetail(serverUrl, userId, id),
          queryFn: ({ signal }) => fetchPlaylistDetail(api, userId, id, signal)
        })
      );
    }
    return;
  }

  if (pathname.startsWith('/music/genre/')) {
    const rawName = pathname.slice('/music/genre/'.length).split('/')[0];
    if (rawName) {
      const genreName = decodeRouteSegment(rawName);
      if (!genreName) return;
      schedule(() =>
        prefetchQuery({
          queryKey: musicQueryKeys.genre(serverUrl, userId, genreName),
          queryFn: ({ signal }) => fetchMusicGenreDetail(api, userId, genreName, signal)
        })
      );
    }
    return;
  }

  if (pathname.startsWith('/discover/')) {
    const parts = pathname.slice('/discover/'.length).split('/');
    const mediaType = parts[0];
    const tmdbId = Number(parts[1]);
    if ((mediaType === 'movie' || mediaType === 'tv') && Number.isFinite(tmdbId) && tmdbId > 0) {
      schedule(() =>
        prefetchQuery({
          queryKey: orbitQueryKeys.seerrTitle(serverUrl, userId, mediaType, tmdbId),
          queryFn: ({ signal }) => fetchSeerrTitleDetail(mediaType, tmdbId, signal)
        })
      );
    }
  }
}

export function useIntentPrefetch(href: string | null | undefined, delayMs = 80) {
  const router = useRouter();
  const queryClient = useContext(QueryClientContext) ?? null;
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const myListIds = useWatchlistStore((s) => s.myListIds);

  const serverUrl = server?.url;
  const accessToken = session?.accessToken;
  const userId = session?.user.Id;
  const api = useMemo(
    () => (serverUrl ? createJellyfinApi(serverUrl, accessToken) : null),
    [serverUrl, accessToken]
  );

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const trigger = useCallback(() => {
    if (!href) return;
    prefetchRouteWithData({
      href,
      router,
      queryClient,
      api,
      serverUrl,
      userId,
      myListIds
    });
  }, [href, router, queryClient, api, serverUrl, userId, myListIds]);

  const onMouseEnter = useCallback(() => {
    if (!href) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      trigger();
    }, delayMs);
  }, [href, delayMs, trigger]);

  const onMouseLeave = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const onFocus = useCallback(() => {
    trigger();
  }, [trigger]);

  const onTouchStart = useCallback(() => {
    trigger();
  }, [trigger]);

  return {
    trigger,
    handlers: {
      onMouseEnter,
      onMouseLeave,
      onFocus,
      onTouchStart
    }
  };
}

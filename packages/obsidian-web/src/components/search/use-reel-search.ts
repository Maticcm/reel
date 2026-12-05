'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import {
  fetchSearchPage,
  normalizeSearch,
  rankSearchItems,
  searchKey,
  type SearchFilters
} from '@/lib/jellyfin/search';
import { fetchOrbitPreferences, orbitQueryKeys } from '@/orbit/client/orbit-client';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';

const EMPTY: string[] = [];
const cache = new Map<string, { raw: string; values: string[] }>();
function readRecent(key: string): string[] {
  try {
    const raw = localStorage.getItem(key) ?? '[]';
    const cached = cache.get(key);
    if (cached?.raw === raw) return cached.values;
    const value: unknown = JSON.parse(raw);
    const values = Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string' && v.length <= 160).slice(0, 8)
      : EMPTY;
    cache.set(key, { raw, values });
    return values;
  } catch {
    return EMPTY;
  }
}
function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('reel-search-history', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('reel-search-history', callback);
  };
}
export function useSearchHistory(server?: string, user?: string) {
  const key = `reel.search.v2:${encodeURIComponent(server ?? '')}:${user ?? ''}`;
  const values = useSyncExternalStore(
    subscribe,
    () => readRecent(key),
    () => EMPTY
  );
  const save = (next: string[]) => {
    if (!server || !user) return;
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event('reel-search-history'));
    } catch {
      /* Storage is optional. */
    }
  };
  return {
    values,
    remember: (term: string) => {
      const q = term.trim().slice(0, 160);
      if (q)
        save(
          [q, ...readRecent(key).filter((v) => normalizeSearch(v) !== normalizeSearch(q))].slice(
            0,
            8
          )
        );
    },
    remove: (term: string) => save(readRecent(key).filter((v) => v !== term)),
    clear: () => save([])
  };
}
export function useReelSearch(
  query: string,
  filters: SearchFilters,
  enabled = true,
  composing = false
) {
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const url = server?.url;
  const token = session?.accessToken;
  const userId = session?.user.Id;
  const api = useMemo(() => (url && token ? createJellyfinApi(url, token) : null), [url, token]);
  const [settled, setSettled] = useState(query.trim());
  useEffect(() => {
    if (composing) return;
    const timer = setTimeout(() => setSettled(query.trim()), query.trim() ? 180 : 0);
    return () => clearTimeout(timer);
  }, [query, composing]);
  const preferences = useQuery({
    queryKey: orbitQueryKeys.preferences(url, userId),
    queryFn: ({ signal }) => fetchOrbitPreferences(signal),
    enabled: enabled && Boolean(api && userId),
    staleTime: 5 * 60_000,
    retry: false
  });
  const hasCriteria = Boolean(
    settled ||
    filters.personId ||
    filters.genre ||
    filters.year ||
    filters.favorites ||
    filters.type !== 'all'
  );
  const result = useInfiniteQuery({
    queryKey: searchKey(url, userId, settled, filters),
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      fetchSearchPage(api!, userId!, settled, filters, pageParam, signal),
    getNextPageParam: (page) => page.next,
    enabled: enabled && !composing && Boolean(api && userId && hasCriteria),
    staleTime: 2 * 60_000,
    gcTime: 10 * 60_000,
    retry: 1,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === (url ?? '') && previousQuery.queryKey[3] === (userId ?? '')
        ? keepPreviousData(previous)
        : undefined,
    refetchOnWindowFocus: false
  });
  const preferredGenres =
    preferences.data?.preferences.personalizationEnabled === false
      ? undefined
      : preferences.data?.profileSummary?.topGenres;
  // Jellyfin exposes artists through a dedicated API. Keep it independent so a
  // slow music index cannot hold up movie/episode results in the unified view.
  const artistFilters = { ...filters, type: 'MusicArtist' as const };
  const artists = useInfiniteQuery({
    queryKey: searchKey(url, userId, settled, artistFilters),
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      fetchSearchPage(api!, userId!, settled, artistFilters, pageParam, signal),
    getNextPageParam: (page) => page.next,
    enabled:
      enabled && !composing && hasCriteria && filters.type === 'all' && Boolean(api && userId),
    staleTime: 2 * 60_000,
    gcTime: 10 * 60_000,
    retry: false,
    refetchOnWindowFocus: false
  });
  const items = useMemo(
    () =>
      rankSearchItems(
        [
          ...(result.data?.pages.flatMap((page) => page.items) ?? []),
          ...(filters.type === 'all'
            ? (artists.data?.pages.flatMap((page) => page.items) ?? [])
            : [])
        ],
        settled,
        preferredGenres
          ?.filter((g) => g.weight > 0)
          .slice(0, 5)
          .map((g) => g.name)
      ),
    [result.data, artists.data, settled, preferredGenres, filters.type]
  );
  const hasArtistPage = filters.type === 'all' && artists.hasNextPage;
  const artistPageFailed = filters.type === 'all' && artists.isFetchNextPageError;
  const nextPageFailed = result.isFetchNextPageError || artistPageFailed;

  return {
    ...result,
    isSearchError: result.isError && !result.isFetchNextPageError,
    isFetchNextPageError: nextPageFailed,
    hasNextPage: result.hasNextPage || hasArtistPage,
    isFetchingNextPage:
      result.isFetchingNextPage || (filters.type === 'all' && artists.isFetchingNextPage),
    fetchNextPage: () =>
      Promise.all([
        ...(result.hasNextPage && (!nextPageFailed || result.isFetchNextPageError)
          ? [result.fetchNextPage()] : []),
        ...(hasArtistPage && (!nextPageFailed || artistPageFailed) ? [artists.fetchNextPage()] : [])
      ]),
    items: hasCriteria ? items : EMPTY_ITEMS,
    hasCriteria,
    settled,
    updating:
      result.isFetching ||
      (filters.type === 'all' && artists.isFetching && items.length === 0) ||
      query.trim() !== settled ||
      composing,
    api,
    server,
    session,
    userId,
    fuzzy: Boolean(
      result.data?.pages.some((page) => page.fuzzy) ||
      (filters.type === 'all' && artists.data?.pages.some((page) => page.fuzzy))
    )
  };
}
const EMPTY_ITEMS: import('@jellyfin/sdk/lib/generated-client').BaseItemDto[] = [];

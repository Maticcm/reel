'use client';

import { useEffect, useMemo, useRef } from 'react';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { BaseItemKind, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { PageLoadingShell, useRequireAuth } from '@/components/auth/auth-guard';
import { ReelButtonLoader } from '@/components/brand/reel-loader';
import { MediaCard } from '@/components/media/media-card';
import { SpringTabs } from '@/components/obsidian/motion-primitives';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import {
  fetchBrowseGenres,
  fetchBrowsePage,
  obsidianQueryKeys,
  type BrowseSortId
} from '@/lib/jellyfin/queries';
import { DEFAULT_BROWSE_FILTER_STATE, useNavStateStore } from '@/store/nav-state-store';
import { useDelayedLoading } from '@/lib/loading/use-delayed-loading';
import { cn } from '@/lib/utils';

export interface BrowseLibraryViewProps {
  title: string;
  includeItemTypes?: BaseItemKind[];
  parentId?: string;
}

const SORT_TABS: Array<{ id: BrowseSortId; label: string }> = [
  { id: 'latest', label: 'Recently added' },
  { id: 'az', label: 'A–Z' },
  { id: 'rating', label: 'Top rated' },
  { id: 'year', label: 'Release date' }
];

function parseTypesKey(typesKey: string): BaseItemKind[] | undefined {
  return typesKey ? (typesKey.split(',') as BaseItemKind[]) : undefined;
}

export function BrowseLibraryView({ title, includeItemTypes, parentId }: BrowseLibraryViewProps) {
  const { initialized, authenticated, api, server, session } = useRequireAuth();
  const userId = session?.user.Id;
  const serverUrl = server?.url;

  const typesKey = (includeItemTypes ?? []).join(',');
  const scopeKey = parentId ? `library:${parentId}` : (typesKey || 'all');

  const savedFilters = useNavStateStore(
    (s) => s.browseStates[scopeKey] ?? DEFAULT_BROWSE_FILTER_STATE
  );
  const setBrowseState = useNavStateStore((s) => s.setBrowseState);

  const {
    sortId,
    selectedGenre,
    onlyUnwatched,
    onlyFavorites,
    only4K,
    decade
  } = savedFilters;

  const setSortId = (next: BrowseSortId) => setBrowseState(scopeKey, { sortId: next });
  const setSelectedGenre = (next: string | null) => setBrowseState(scopeKey, { selectedGenre: next });
  const setOnlyUnwatched = (next: boolean | ((prev: boolean) => boolean)) =>
    setBrowseState(scopeKey, { onlyUnwatched: typeof next === 'function' ? next(onlyUnwatched) : next });
  const setOnlyFavorites = (next: boolean | ((prev: boolean) => boolean)) =>
    setBrowseState(scopeKey, { onlyFavorites: typeof next === 'function' ? next(onlyFavorites) : next });
  const setOnly4K = (next: boolean | ((prev: boolean) => boolean)) =>
    setBrowseState(scopeKey, { only4K: typeof next === 'function' ? next(only4K) : next });
  const setDecade = (next: number | null | ((prev: number | null) => number | null)) =>
    setBrowseState(scopeKey, { decade: typeof next === 'function' ? next(decade) : next });

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const genresQuery = useQuery({
    queryKey: obsidianQueryKeys.browseFilters(serverUrl, userId, parentId, typesKey),
    queryFn: ({ signal }) =>
      fetchBrowseGenres(api!, userId!, {
        parentId,
        includeItemTypes: parseTypesKey(typesKey),
        signal
      }),
    enabled: Boolean(authenticated && api && userId),
    staleTime: 10 * 60_000
  });

  const catalogQuery = useInfiniteQuery({
    queryKey: obsidianQueryKeys.browseCatalog(serverUrl, userId, {
      parentId,
      typesKey,
      sortId,
      selectedGenre,
      onlyUnwatched,
      onlyFavorites,
      only4K,
      decade
    }),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      fetchBrowsePage(api!, userId!, {
        parentId,
        includeItemTypes: parseTypesKey(typesKey),
        sortId,
        selectedGenre,
        onlyUnwatched,
        onlyFavorites,
        only4K,
        decade,
        startIndex: pageParam,
        signal
      }),
    getNextPageParam: (lastPage, allPages) => {
      const loadedCount = allPages.reduce((sum, page) => sum + page.items.length, 0);
      if (loadedCount < lastPage.totalCount && lastPage.items.length > 0) {
        return loadedCount;
      }
      return undefined;
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(authenticated && api && userId)
  });

  const genres = genresQuery.data ?? [];

  const items = useMemo(() => {
    const pages = catalogQuery.data?.pages ?? [];
    const seen = new Set<string>();
    const deduped: BaseItemDto[] = [];

    for (const page of pages) {
      for (const item of page.items) {
        if (item.Id) {
          if (seen.has(item.Id)) continue;
          seen.add(item.Id);
        }
        deduped.push(item);
      }
    }

    return deduped;
  }, [catalogQuery.data]);

  const totalCount = catalogQuery.data?.pages[0]?.totalCount ?? items.length;
  const initialLoading = catalogQuery.isPending;
  const catalogUnavailable = catalogQuery.isError && items.length === 0;
  const isUpdatingFilter = catalogQuery.isFetching && catalogQuery.isPlaceholderData;
  const showUpdatingFilter = useDelayedLoading(isUpdatingFilter, 180);
  const hasMore = Boolean(catalogQuery.hasNextPage);
  const { isFetchingNextPage, isFetchNextPageError, fetchNextPage } = catalogQuery;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || isFetchingNextPage || isFetchNextPageError || initialLoading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void fetchNextPage();
        }
      },
      { rootMargin: '300px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isFetchingNextPage, isFetchNextPageError, initialLoading, fetchNextPage]);

  if (!initialized || !authenticated) {
    return <PageLoadingShell />;
  }

  const activeRefineCount =
    (onlyUnwatched ? 1 : 0) +
    (onlyFavorites ? 1 : 0) +
    (only4K ? 1 : 0) +
    (decade !== null ? 1 : 0);
  const hasActiveFilters = Boolean(selectedGenre || activeRefineCount > 0);

  const clearFilters = () => {
    setSelectedGenre(null);
    setOnlyUnwatched(false);
    setOnlyFavorites(false);
    setOnly4K(false);
    setDecade(null);
  };

  return (
    <div className="mx-auto min-h-dvh max-w-[1680px] 2xl:max-w-[1920px] px-4 pt-24 pb-12 sm:px-8 lg:px-12">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="obsidian-type-page text-text-primary text-balance">{title}</h1>
          <div className="mt-1.5 flex items-center gap-2 obsidian-type-meta text-text-secondary">
            <span>
              {initialLoading
                ? 'Loading titles…'
                : catalogUnavailable
                  ? 'Unable to load catalog'
                  : `${totalCount} ${totalCount === 1 ? 'title' : 'titles'} in your library`}
            </span>
            {showUpdatingFilter ? (
              <span className="inline-flex items-center gap-1.5 text-accent">
                <ReelButtonLoader tone="brand" className="size-3.5" />
                <span>Updating…</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SpringTabs
            layoutId={`obsidian-sort-${title}`}
            activeId={sortId}
            onChange={(id) => setSortId(id as BrowseSortId)}
            items={SORT_TABS}
          />

          <Combobox
            label="Genre"
            heading="Filter by genre"
            placeholder="Genre"
            value={selectedGenre ?? '__all'}
            onValueChange={(value) => setSelectedGenre(value === '__all' ? null : value)}
            options={[
              { value: '__all', label: 'All genres' },
              ...genres.map((genre) => ({ value: genre, label: genre }))
            ]}
            className="w-auto min-w-32 max-w-64"
          />

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={activeRefineCount > 0 ? 'glass' : 'secondary'}
                size="sm"
                className={activeRefineCount > 0 ? 'border-accent/45 text-text-primary' : undefined}
              >
                <SlidersHorizontal className="size-3.5 text-accent" aria-hidden="true" />
                <span>Refine</span>
                {activeRefineCount > 0 ? (
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-accent-ink tabular-nums">
                    {activeRefineCount}
                  </span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 space-y-2 p-2.5">
              <div className="px-1.5 pt-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                Playback & quality
              </div>
              {[
                {
                  label: 'Unwatched only',
                  active: onlyUnwatched,
                  toggle: () => setOnlyUnwatched((v) => !v)
                },
                {
                  label: 'Favorites only',
                  active: onlyFavorites,
                  toggle: () => setOnlyFavorites((v) => !v)
                },
                { label: '4K resolution', active: only4K, toggle: () => setOnly4K((v) => !v) }
              ].map((opt) => (
                <label
                  key={opt.label}
                  className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-control)] px-3 py-2 text-sm text-text-primary hover:bg-white/8"
                >
                  <span>{opt.label}</span>
                  <Checkbox checked={opt.active} onCheckedChange={opt.toggle} />
                </label>
              ))}

              <div className="pt-2 border-t border-white/10">
                <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                  Decade
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[2020, 2010, 2000, 1990, 1980].map((d) => (
                    <Button
                      variant="bare"
                      size="custom"
                      key={d}
                      type="button"
                      aria-pressed={decade === d}
                      onClick={() => setDecade((prev) => (prev === d ? null : d))}
                      className={cn(
                        'min-h-8 rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-medium tabular-nums cursor-pointer transition-colors',
                        decade === d
                          ? 'border-accent bg-accent/18 text-accent'
                          : 'border-white/12 bg-white/[0.04] text-text-secondary hover:border-white/25 hover:text-text-primary'
                      )}
                    >
                      {d}s
                    </Button>
                  ))}
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {hasActiveFilters ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {selectedGenre ? (
            <Button
              variant="bare"
              size="custom"
              type="button"
              onClick={() => setSelectedGenre(null)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 bg-elevated px-3 py-1 text-xs text-text-primary transition-colors hover:border-white/30 cursor-pointer"
            >
              <span>Genre: {selectedGenre}</span>
              <X className="size-3" aria-hidden="true" />
            </Button>
          ) : null}
          {onlyUnwatched ? (
            <Button
              variant="bare"
              size="custom"
              type="button"
              onClick={() => setOnlyUnwatched(false)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 bg-elevated px-3 py-1 text-xs text-text-primary transition-colors hover:border-white/30 cursor-pointer"
            >
              <span>Unwatched</span>
              <X className="size-3" aria-hidden="true" />
            </Button>
          ) : null}
          {onlyFavorites ? (
            <Button
              variant="bare"
              size="custom"
              type="button"
              onClick={() => setOnlyFavorites(false)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 bg-elevated px-3 py-1 text-xs text-text-primary transition-colors hover:border-white/30 cursor-pointer"
            >
              <span>Favorites</span>
              <X className="size-3" aria-hidden="true" />
            </Button>
          ) : null}
          {only4K ? (
            <Button
              variant="bare"
              size="custom"
              type="button"
              onClick={() => setOnly4K(false)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 bg-elevated px-3 py-1 text-xs text-text-primary transition-colors hover:border-white/30 cursor-pointer"
            >
              <span>4K</span>
              <X className="size-3" aria-hidden="true" />
            </Button>
          ) : null}
          {decade !== null ? (
            <Button
              variant="bare"
              size="custom"
              type="button"
              onClick={() => setDecade(null)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 bg-elevated px-3 py-1 text-xs text-text-primary transition-colors hover:border-white/30 cursor-pointer"
            >
              <span>{decade}s</span>
              <X className="size-3" aria-hidden="true" />
            </Button>
          ) : null}

          <Button
            variant="bare"
            size="custom"
            type="button"
            onClick={clearFilters}
            className="px-2 py-1 text-xs font-medium text-accent hover:underline cursor-pointer"
          >
            Clear filters
          </Button>
        </div>
      ) : null}

      {initialLoading ? (
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5">
          {Array.from({ length: 14 }).map((_, idx) => (
            <Skeleton key={idx} className="aspect-[2/3] w-full" />
          ))}
        </div>
      ) : catalogUnavailable ? (
        <div
          role="alert"
          className="mt-14 flex flex-col items-center justify-center rounded-[var(--radius-panel)] border border-error/35 bg-error/10 px-6 py-12 text-center"
        >
          <p className="text-lg font-semibold text-text-primary">Unable to load {title}</p>
          <p className="mt-1.5 max-w-md text-sm text-text-secondary">
            Could not reach your Jellyfin library. Check your connection or try refreshing this
            catalog.
          </p>
          <Button onClick={() => void catalogQuery.refetch()} className="mt-5">
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-14 flex flex-col items-center justify-center rounded-[var(--radius-panel)] border border-white/10 bg-surface/60 px-6 py-14 text-center">
          <p className="text-lg font-semibold text-text-primary">No matching titles in {title}</p>
          <p className="mt-1.5 max-w-md text-sm text-text-secondary">
            {hasActiveFilters
              ? 'Try removing one or more filters to browse your full catalog.'
              : 'This library currently has no indexed items.'}
          </p>
          {hasActiveFilters ? (
            <Button onClick={clearFilters} className="mt-5">
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div
            className={cn(
              'mt-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5 [overflow-anchor:none] transition-opacity duration-150',
              isUpdatingFilter && 'opacity-75'
            )}
          >
            {items.map((item, idx) => (
              <div key={item.Id ?? idx} className="reel-grid-item min-w-0">
                <MediaCard item={item} variant="grid" priority={idx < 7} />
              </div>
            ))}
          </div>

          <div ref={sentinelRef} className="mt-10 flex flex-col items-center gap-3">
            {isFetchNextPageError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-center gap-3 rounded-[var(--radius-panel)] border border-error/35 bg-error/10 px-4 py-2.5 text-sm text-text-primary"
              >
                <span>Unable to load more titles.</span>
                <Button variant="secondary" size="sm" onClick={() => void fetchNextPage()}>
                  Retry loading more
                </Button>
              </div>
            ) : hasMore ? (
              <Button
                variant="secondary"
                loading={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
              >
                Load more
              </Button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

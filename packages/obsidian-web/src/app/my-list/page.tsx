'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  BaseItemKind,
  ItemFields,
  ItemFilter,
  type BaseItemDto
} from '@jellyfin/sdk/lib/generated-client';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { RefreshCw } from 'lucide-react';
import { PageLoadingShell, useRequireAuth } from '@/components/auth/auth-guard';
import { MediaCard } from '@/components/media/media-card';
import { SpringTabs } from '@/components/obsidian/motion-primitives';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchOrderedItemsByIds, obsidianQueryKeys } from '@/lib/jellyfin/queries';
import {
  useNavStateStore,
  type MyListCollectionTab,
  type MyListSortOrder
} from '@/store/nav-state-store';
import { useWatchlistStore } from '@/store/watchlist-store';

interface MyListPayload {
  myListItems: BaseItemDto[];
  favoriteItems: BaseItemDto[];
  continueItems: BaseItemDto[];
  failedTabs: Record<MyListCollectionTab, boolean>;
}

export default function MyListPage() {
  const { initialized, authenticated, api, server, session } = useRequireAuth();
  const userId = session?.user.Id;
  const serverUrl = server?.url;
  const myListIds = useWatchlistStore((s) => s.myListIds);
  const myListIdsKey = myListIds.join(',');

  const tab = useNavStateStore((s) => s.myListState.tab);
  const sort = useNavStateStore((s) => s.myListState.sort);
  const setMyListState = useNavStateStore((s) => s.setMyListState);
  const setTab = (next: MyListCollectionTab) => setMyListState({ tab: next });
  const setSort = (next: MyListSortOrder) => setMyListState({ sort: next });

  const listQuery = useQuery<MyListPayload>({
    queryKey: obsidianQueryKeys.myListPage(serverUrl, userId, myListIdsKey),
    enabled: Boolean(authenticated && api && userId),
    queryFn: async ({ signal }) => {
      const libraryApi = getLibraryApi(api!);
      const fields = [ItemFields.Overview, ItemFields.MediaSources, ItemFields.MediaStreams];
      const reqOpts = { signal };

      const [myListItems, favRes, resumeRes] = await Promise.allSettled([
        myListIds.length > 0
          ? fetchOrderedItemsByIds(api!, userId!, myListIds, signal)
          : Promise.resolve([] as BaseItemDto[]),
        libraryApi.getItems(
          {
            userId: userId!,
            recursive: true,
            filters: [ItemFilter.IsFavorite],
            includeItemTypes: [BaseItemKind.Movie, BaseItemKind.Series, BaseItemKind.Episode],
            limit: 48,
            fields
          },
          reqOpts
        ),
        libraryApi.getResumeItems({ userId: userId!, limit: 36, fields }, reqOpts)
      ]);

      const executed = [
        myListIds.length > 0 ? myListItems : null,
        favRes,
        resumeRes
      ].filter((r): r is NonNullable<typeof r> => r !== null);

      if (executed.length > 0 && executed.every((r) => r.status === 'rejected')) {
        const firstRejected = executed.find(
          (r): r is PromiseRejectedResult => r.status === 'rejected'
        );
        throw firstRejected?.reason instanceof Error
          ? firstRejected.reason
          : new Error('Unable to load collections from Jellyfin.');
      }

      return {
        myListItems: myListItems.status === 'fulfilled' ? myListItems.value : [],
        favoriteItems: favRes.status === 'fulfilled' ? (favRes.value.data.Items ?? []) : [],
        continueItems: resumeRes.status === 'fulfilled' ? (resumeRes.value.data.Items ?? []) : [],
        failedTabs: {
          'my-list': myListIds.length > 0 && myListItems.status === 'rejected',
          favorites: favRes.status === 'rejected',
          continue: resumeRes.status === 'rejected'
        }
      };
    }
  });

  const activeItems = useMemo(() => {
    const data = listQuery.data;
    if (!data) return [];

    const raw =
      tab === 'my-list'
        ? data.myListItems
        : tab === 'favorites'
          ? data.favoriteItems
          : data.continueItems;

    if (sort === 'az') {
      return [...raw].sort((a, b) => (a.Name ?? '').localeCompare(b.Name ?? ''));
    }

    if (sort === 'year') {
      return [...raw].sort((a, b) => (b.ProductionYear ?? 0) - (a.ProductionYear ?? 0));
    }

    return raw;
  }, [tab, sort, listQuery.data]);

  const activeTabFailed = Boolean(listQuery.data?.failedTabs[tab]);

  if (!initialized || !authenticated) {
    return <PageLoadingShell />;
  }

  return (
    <div className="mx-auto min-h-dvh max-w-[1680px] 2xl:max-w-[1920px] px-4 pt-24 pb-12 sm:px-8 lg:px-12">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="obsidian-type-page text-text-primary">
            My List
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            Synced across your Reel sessions via Jellyfin display preferences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SpringTabs
            layoutId="obsidian-mylist-tabs"
            activeId={tab}
            onChange={(id) => setTab(id as MyListCollectionTab)}
            items={[
              { id: 'my-list', label: 'My List', count: listQuery.data?.myListItems.length ?? 0 },
              { id: 'favorites', label: 'Favorites', count: listQuery.data?.favoriteItems.length ?? 0 },
              { id: 'continue', label: 'Continue Watching', count: listQuery.data?.continueItems.length ?? 0 }
            ]}
          />

          <SpringTabs
            layoutId="obsidian-mylist-sort"
            activeId={sort}
            onChange={(id) => setSort(id as MyListSortOrder)}
            items={[
              { id: 'added', label: 'Order' },
              { id: 'az', label: 'A–Z' },
              { id: 'year', label: 'Year' }
            ]}
          />
        </div>
      </div>

      {listQuery.isPending ? (
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5">
          {Array.from({ length: 14 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[2/3] w-full" />
          ))}
        </div>
      ) : listQuery.isError || activeTabFailed ? (
        <div
          role="alert"
          className="mt-12 flex flex-col items-center rounded-[var(--radius-panel)] border border-error/35 bg-error/10 p-10 text-center"
        >
          <p className="text-lg font-semibold text-text-primary">Unable to load collections</p>
          <Button onClick={() => void listQuery.refetch()} className="mt-4">
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      ) : activeItems.length === 0 ? (
        <div className="mt-14 rounded-[var(--radius-panel)] border border-white/10 bg-surface/65 p-12 text-center">
          <p className="text-lg font-semibold text-text-primary">
            {tab === 'my-list'
              ? 'Your My List is empty'
              : tab === 'favorites'
                ? 'No Favorites saved yet'
                : 'Nothing currently in progress'}
          </p>
          <p className="mt-1.5 text-sm text-text-secondary">
            Add movies or series from anywhere in Reel to keep a personal queue ready to watch.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button asChild>
              <Link href="/movies">Browse Movies</Link>
            </Button>
            <Button variant="secondary" asChild>
              <Link href="/series">Browse Series</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5">
          {activeItems.map((item, idx) => (
            <MediaCard key={item.Id ?? idx} item={item} variant="grid" />
          ))}
        </div>
      )}
    </div>
  );
}

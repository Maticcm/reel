'use client';

import { useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageLoadingShell, useRequireAuth } from '@/components/auth/auth-guard';
import { BrowseLibraryView } from '@/components/media/browse-library-view';
import {
  fetchLibraryMeta,
  normalizeCollectionType,
  obsidianQueryKeys,
  resolveLibraryItemTypes,
  type HomeShelvesPayload,
  type LibraryMeta
} from '@/lib/jellyfin/queries';

export function LibraryPageView({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { initialized, authenticated, api, server, session } = useRequireAuth();
  const userId = session?.user.Id;
  const serverUrl = server?.url;

  const cachedHomeLib = queryClient
    .getQueryData<HomeShelvesPayload>(obsidianQueryKeys.home(serverUrl, userId))
    ?.libraries.find((entry) => entry.Id === id);

  const initialMeta: LibraryMeta | undefined = cachedHomeLib
    ? {
        name: cachedHomeLib.Name ?? 'Library',
        collectionType: normalizeCollectionType(cachedHomeLib.CollectionType)
      }
    : undefined;

  const metaQuery = useQuery({
    queryKey: obsidianQueryKeys.libraryMeta(serverUrl, userId, id),
    queryFn: ({ signal }) => fetchLibraryMeta(api!, userId!, id, signal),
    enabled: Boolean(authenticated && api && userId && id),
    initialData: initialMeta
  });

  const collectionType = metaQuery.data?.collectionType ?? null;
  const isMusicLibrary = collectionType === 'music';

  useEffect(() => {
    if (authenticated && isMusicLibrary) {
      router.replace('/music');
    }
  }, [authenticated, isMusicLibrary, router]);

  const includeItemTypes = useMemo(
    () => resolveLibraryItemTypes(collectionType),
    [collectionType]
  );

  if (!initialized || !authenticated || metaQuery.isPending || isMusicLibrary) {
    return <PageLoadingShell />;
  }

  return (
    <BrowseLibraryView
      title={metaQuery.data?.name ?? 'Library'}
      parentId={id}
      includeItemTypes={includeItemTypes}
    />
  );
}

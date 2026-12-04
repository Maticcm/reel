'use client';

import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { useRequireAuth, PageLoadingShell } from '@/components/auth/auth-guard';
import { BrowseLibraryView } from '@/components/media/browse-library-view';
import { obsidianQueryKeys } from '@/lib/jellyfin/queries';

export default function LibraryPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { initialized, authenticated, api, server, session } = useRequireAuth();
  const userId = session?.user.Id;

  const metaQuery = useQuery({
    queryKey: obsidianQueryKeys.libraryMeta(server?.url, userId, id),
    queryFn: async ({ signal }) => {
      const res = await getLibraryApi(api!).getItem(
        { itemId: id, userId: userId! },
        { signal }
      );
      return res.data.Name ?? 'Library';
    },
    enabled: Boolean(authenticated && api && userId)
  });

  if (!initialized || !authenticated) {
    return <PageLoadingShell />;
  }

  return <BrowseLibraryView title={metaQuery.data ?? 'Library'} parentId={id} />;
}

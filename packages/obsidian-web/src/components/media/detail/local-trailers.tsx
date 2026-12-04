'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useRequireAuth } from '@/components/auth/auth-guard';
import { isPlayableVideo } from '@/lib/jellyfin/media-detail';

export function LocalTrailers({ item }: { item: BaseItemDto }) {
  const [open, setOpen] = useState(false);
  const { api, server, session } = useRequireAuth();
  const query = useQuery({ queryKey: ['obsidian', 'media-trailers', server?.url, session?.user.Id, item.Id], enabled: Boolean(open && api && session?.user.Id && item.Id), queryFn: async ({ signal }) => (await getLibraryApi(api!).getLocalTrailers({ itemId: item.Id!, userId: session!.user.Id! }, { signal })).data });
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="ghost">Trailer</Button></DialogTrigger><DialogContent><DialogTitle>Trailers for {item.Name}</DialogTitle><DialogDescription>Choose a trailer from your Jellyfin library.</DialogDescription><div className="mt-6 flex flex-col gap-3">
    {query.isPending ? <p role="status" className="text-sm text-text-secondary">Loading trailers...</p> : query.isError ? <><p role="alert" className="text-sm text-text-secondary">Trailers could not be loaded.</p><Button variant="secondary" onClick={() => void query.refetch()}>Retry trailers</Button></> : (query.data ?? []).filter(isPlayableVideo).length ? query.data!.filter(isPlayableVideo).map((trailer) => <Button key={trailer.Id} variant="secondary" asChild><Link href={`/watch/${trailer.Id}?t=0`}>{trailer.Name ?? 'Play trailer'}</Link></Button>) : <p className="text-sm text-text-secondary">No playable trailers are available to your profile.</p>}
  </div></DialogContent></Dialog>;
}

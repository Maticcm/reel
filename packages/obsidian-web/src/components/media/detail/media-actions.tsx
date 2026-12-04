'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Check, EyeOff, Heart, Info, MoreHorizontal, Plus, ThumbsUp } from 'lucide-react';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { notify } from '@/components/obsidian/toast-provider';
import { orbitQueryKeys, submitOrbitFeedback } from '@/orbit/client/orbit-client';
import { useWatchlistStore } from '@/store/watchlist-store';
import { useUiStore } from '@/store/ui-store';
import { LocalTrailers } from './local-trailers';
import { withUserData, safeTrailerUrl } from '@/lib/jellyfin/media-detail';

export function MediaActions({ item }: { item: BaseItemDto }) {
  const client = useQueryClient();
  const saved = useWatchlistStore((state) => state.isInMyList(item.Id));
  const override = useWatchlistStore((state) => state.userDataOverrides[item.Id ?? '']);
  const toggleMyList = useWatchlistStore((state) => state.toggleMyList);
  const toggleFavorite = useWatchlistStore((state) => state.toggleFavorite);
  const togglePlayed = useWatchlistStore((state) => state.togglePlayed);
  const openQuickInfo = useUiStore((state) => state.openQuickInfo);
  const [busy, setBusy] = useState<string | null>(null);
  const effective = withUserData(item, override);
  const favorite = Boolean(effective.UserData?.IsFavorite);
  const played = Boolean(effective.UserData?.Played);
  const trailer = item.RemoteTrailers?.map((entry) => safeTrailerUrl(entry.Url)).find(Boolean);
  const feedback = useMutation({
    mutationFn: (value: 'like' | 'clear' | 'not_interested') =>
      submitOrbitFeedback(item.Id!, value),
    onSuccess: (_response, value) => {
      void client.invalidateQueries({ queryKey: orbitQueryKeys.root });
      notify(
        value === 'like'
          ? `ORBIT noted your interest in "${item.Name}"`
          : value === 'clear'
            ? 'Recommendation feedback cleared'
            : `Hidden "${item.Name}" from ORBIT recommendations`,
        {
          tone: 'success',
          persistent: value === 'not_interested',
          ...(value === 'not_interested'
            ? { actionLabel: 'Undo', onAction: () => feedback.mutate('clear') }
            : {})
        }
      );
    },
    onError: () => notify('Unable to update recommendation feedback. Try again.', { tone: 'error' })
  });
  const perform = async (key: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        loading={busy === 'list'}
        disabled={Boolean(busy)}
        aria-pressed={saved}
        onClick={() => void perform('list', () => toggleMyList(item))}
      >
        {saved ? (
          <Bookmark className="size-4" fill="currentColor" aria-hidden="true" />
        ) : (
          <Plus className="size-4" aria-hidden="true" />
        )}
        <span>{saved ? 'In My List' : 'My List'}</span>
      </Button>
      <Button
        variant="icon"
        size="icon"
        aria-label={favorite ? 'Remove from Favorites' : 'Save to Favorites'}
        aria-pressed={favorite}
        disabled={Boolean(busy)}
        onClick={() => void perform('favorite', () => toggleFavorite(effective))}
      >
        <Heart
          className={favorite ? 'size-5 text-error' : 'size-5'}
          fill={favorite ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
      </Button>
      {trailer && (
        <Button asChild variant="ghost">
          <Link href={trailer} target="_blank" rel="noopener noreferrer">
            Trailer<span className="sr-only"> (opens in a new tab)</span>
          </Link>
        </Button>
      )}
      {!trailer && (item.LocalTrailerCount ?? 0) > 0 && <LocalTrailers item={item} />}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="icon" size="icon" aria-label="More actions">
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem
            disabled={Boolean(busy)}
            onSelect={() => void perform('played', () => togglePlayed(effective))}
          >
            <Check className="size-4" aria-hidden="true" />
            {played ? 'Mark as unwatched' : 'Mark as watched'}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openQuickInfo(item)}>
            <Info className="size-4" aria-hidden="true" />
            Technical file specifications
          </DropdownMenuItem>
          <DropdownMenuSeparator className="my-1 h-px bg-white/10" />
          <DropdownMenuItem disabled={feedback.isPending} onSelect={() => feedback.mutate('like')}>
            <ThumbsUp className="size-4" aria-hidden="true" />
            Recommend more like this
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={feedback.isPending}
            onSelect={() => feedback.mutate('not_interested')}
          >
            <EyeOff className="size-4" aria-hidden="true" />
            Not interested
          </DropdownMenuItem>
          <DropdownMenuItem disabled={feedback.isPending} onSelect={() => feedback.mutate('clear')}>
            Clear recommendation feedback
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

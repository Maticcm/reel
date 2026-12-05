'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Check, EyeOff, Heart, Info, MoreHorizontal, Plus, ThumbsUp } from 'lucide-react';
import { BaseItemKind, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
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

const menuCollisionPadding = 16;
const menuSideOffset = 10;

export function MediaActions({
  item,
  orbitTargetId,
  orbitTargetName
}: {
  item: BaseItemDto;
  orbitTargetId?: string;
  orbitTargetName?: string;
}) {
  const client = useQueryClient();
  const saved = useWatchlistStore((state) => state.isInMyList(item.Id));
  const override = useWatchlistStore((state) => state.userDataOverrides[item.Id ?? '']);
  const toggleMyList = useWatchlistStore((state) => state.toggleMyList);
  const toggleFavorite = useWatchlistStore((state) => state.toggleFavorite);
  const togglePlayed = useWatchlistStore((state) => state.togglePlayed);
  const openQuickInfo = useUiStore((state) => state.openQuickInfo);
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [menuSide, setMenuSide] = useState<'bottom' | 'left' | 'right'>('bottom');
  const besideTrigger = menuSide !== 'bottom';
  const observeMenu = useCallback((menu: HTMLDivElement | null) => {
    if (!menu) return;

    const observer = new ResizeObserver(() => {
      const trigger = menuTrigger.current;
      if (!trigger || !menu.clientHeight) return;

      const placedVertically = menu.dataset.side === 'top' || menu.dataset.side === 'bottom';
      const hasClippedItem = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'))
        .some((item) => item.offsetHeight > menu.clientHeight);
      if (placedVertically && hasClippedItem) {
        const viewport = window.visualViewport;
        const bounds = trigger.getBoundingClientRect();
        const left = bounds.left - (viewport?.offsetLeft ?? 0);
        const right = (viewport?.width ?? window.innerWidth) - (bounds.width + left);
        const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const sideRoom = Math.max(left, right) - menuCollisionPadding - menuSideOffset;
        // A narrow side panel can wrap labels into even taller rows.
        if (sideRoom >= 8 * rootFontSize) {
          setMenuSide(right >= left ? 'right' : 'left');
          return;
        }
      }

      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused.matches('[role="menuitem"]') && menu.contains(focused)) {
        const itemBounds = focused.getBoundingClientRect();
        const visibleTop = menu.getBoundingClientRect().top + menu.clientTop;
        const visibleBottom = visibleTop + menu.clientHeight;
        const clippedTop = itemBounds.top - visibleTop;
        const clippedBottom = itemBounds.bottom - visibleBottom;
        if (clippedTop < 0) menu.scrollTop += clippedTop;
        else if (clippedBottom > 0) menu.scrollTop += clippedBottom;
      }
    });
    observer.observe(menu);
    return () => observer.disconnect();
  }, []);
  const effective = withUserData(item, override);
  const resolvedOrbitTargetId =
    orbitTargetId !== undefined
      ? orbitTargetId
      : item.Type === BaseItemKind.Episode || item.Type === BaseItemKind.Season
        ? (item.SeriesId ?? '')
        : item.IsFolder ||
            item.Type === BaseItemKind.BoxSet ||
            item.Type === BaseItemKind.Playlist ||
            item.Type === BaseItemKind.CollectionFolder ||
            item.Type === BaseItemKind.MusicAlbum ||
            item.Type === BaseItemKind.MusicArtist ||
            item.Type === BaseItemKind.Audio
          ? ''
          : (item.Id ?? '');
  const resolvedOrbitTargetName =
    orbitTargetName ??
    (item.Type === BaseItemKind.Episode || item.Type === BaseItemKind.Season
      ? (item.SeriesName ?? item.Name ?? 'Title')
      : (item.Name ?? 'Title'));
  const favorite = Boolean(effective.UserData?.IsFavorite);
  const played = Boolean(effective.UserData?.Played);
  const trailer = item.RemoteTrailers?.map((entry) => safeTrailerUrl(entry.Url)).find(Boolean);
  const feedback = useMutation({
    mutationFn: (vars: { itemId: string; itemName: string; value: 'like' | 'clear' | 'not_interested' }) =>
      submitOrbitFeedback(vars.itemId, vars.value),
    onSuccess: (_response, vars) => {
      void client.invalidateQueries({ queryKey: orbitQueryKeys.root });
      notify(
        vars.value === 'like'
          ? `ORBIT noted your interest in "${vars.itemName}"`
          : vars.value === 'clear'
            ? 'Recommendation feedback cleared'
            : `Hidden "${vars.itemName}" from ORBIT recommendations`,
        {
          tone: 'success',
          persistent: vars.value === 'not_interested',
          ...(vars.value === 'not_interested'
            ? {
                actionLabel: 'Undo',
                onAction: () =>
                  feedback.mutate({
                    itemId: vars.itemId,
                    itemName: vars.itemName,
                    value: 'clear'
                  })
              }
            : {})
        }
      );
    },
    onError: () => notify('Unable to update recommendation feedback. Try again.', { tone: 'error' })
  });
  const perform = async (key: string, action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(key);
    try {
      await action();
    } finally {
      busyRef.current = false;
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
      <DropdownMenu onOpenChange={(open) => { if (open) setMenuSide('bottom'); }}>
        <DropdownMenuTrigger asChild>
          <Button ref={menuTrigger} variant="icon" size="icon" aria-label="More actions">
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          ref={observeMenu}
          side={menuSide}
          sideOffset={menuSideOffset}
          collisionPadding={menuCollisionPadding}
          align={besideTrigger ? 'center' : 'end'}
          sticky={besideTrigger ? 'always' : 'partial'}
          style={besideTrigger ? { maxHeight: 'var(--radix-dropdown-menu-content-available-height)' } : undefined}
        >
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
          {resolvedOrbitTargetId ? (
            <>
              <DropdownMenuSeparator className="my-1 h-px bg-white/10" />
              <DropdownMenuItem
                disabled={feedback.isPending}
                onSelect={() =>
                  feedback.mutate({
                    itemId: resolvedOrbitTargetId,
                    itemName: resolvedOrbitTargetName,
                    value: 'like'
                  })
                }
              >
                <ThumbsUp className="size-4" aria-hidden="true" />
                Recommend more like this
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={feedback.isPending}
                onSelect={() =>
                  feedback.mutate({
                    itemId: resolvedOrbitTargetId,
                    itemName: resolvedOrbitTargetName,
                    value: 'not_interested'
                  })
                }
              >
                <EyeOff className="size-4" aria-hidden="true" />
                Not interested
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={feedback.isPending}
                onSelect={() =>
                  feedback.mutate({
                    itemId: resolvedOrbitTargetId,
                    itemName: resolvedOrbitTargetName,
                    value: 'clear'
                  })
                }
              >
                Clear recommendation feedback
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

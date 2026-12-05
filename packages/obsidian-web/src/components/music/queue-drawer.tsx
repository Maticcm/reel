'use client';

import { useLayoutEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, AudioLines, Play, Trash2, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { getTrackArtistLabel } from '@/lib/jellyfin/music-queries';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { cn } from '@/lib/utils';

export function MusicQueueDrawer() {
  const reducedMotion = useReducedMotion();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);

  const open = useMusicPlayerStore((s) => s.queueOpen);
  const queue = useMusicPlayerStore((s) => s.queue);
  const currentIndex = useMusicPlayerStore((s) => s.currentIndex);
  const setQueueOpen = useMusicPlayerStore((s) => s.setQueueOpen);
  const playTrack = useMusicPlayerStore((s) => s.playTrack);
  const reorderQueue = useMusicPlayerStore((s) => s.reorderQueue);
  const removeFromQueue = useMusicPlayerStore((s) => s.removeFromQueue);
  const clearQueue = useMusicPlayerStore((s) => s.clearQueue);
  const queueListRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const removedIndexWithFocus = useRef<number | null>(null);

  useLayoutEffect(() => {
    const index = removedIndexWithFocus.current;
    if (index === null) return;
    removedIndexWithFocus.current = null;

    const removeButtons = queueListRef.current?.querySelectorAll<HTMLButtonElement>('[data-queue-remove]');
    const nextButton = removeButtons?.[Math.min(index, queue.length - 1)];
    (nextButton ?? closeButtonRef.current)?.focus();
  }, [queue]);

  const keyCounts = new Map<string, number>();

  return (
    <Sheet open={open} onOpenChange={setQueueOpen}>
      <SheetContent
        hideCloseButton
        aria-label="Up Next Queue"
        className="flex flex-col !p-0"
        getFallbackFocus={() => document.getElementById('obsidian-main')}
      >
        <SheetTitle className="sr-only">Up Next Queue</SheetTitle>
        <SheetDescription className="sr-only">
          Play, reorder, and remove queued tracks.
        </SheetDescription>
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Play Queue</h2>
            <p className="text-xs text-text-muted tabular-nums">
              {queue.length} {queue.length === 1 ? 'track' : 'tracks'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {queue.length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  closeButtonRef.current?.focus();
                  clearQueue();
                }}
              >
                Clear
              </Button>
            ) : null}
            <Button
              ref={closeButtonRef}
              variant="ghost"
              size="icon"
              type="button"
              aria-label="Close queue"
              onClick={() => setQueueOpen(false)}
              className="text-text-secondary hover:bg-white/10 hover:text-text-primary"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div ref={queueListRef} className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-1.5">
          {queue.length === 0 ? (
            <p className="py-12 text-center text-sm text-text-muted">Your music queue is empty.</p>
          ) : (
            queue.map((track, idx) => {
              const baseId = track.Id ?? `idx-${idx}`;
              const occ = keyCounts.get(baseId) ?? 0;
              keyCounts.set(baseId, occ + 1);
              const stableKey = `${baseId}#${occ}`;
              const active = idx === currentIndex;
              const canMoveUp = idx > 0;
              const canMoveDown = idx < queue.length - 1;
              const art = getItemImageUrl(server?.url, session?.accessToken, track, undefined, {
                maxWidth: 256
              });
              return (
                <motion.div
                  key={stableKey}
                  layout={reducedMotion ? undefined : 'position'}
                  transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                  className={cn(
                    'flex items-center gap-2.5 rounded-[var(--radius-control)] border p-2 transition-colors duration-150',
                    active ? 'border-accent/45 bg-accent/12' : 'border-white/8 bg-surface/65 hover:border-white/15'
                  )}
                >
                  <Button
                    variant="bare"
                    size="custom"
                    type="button"
                    onClick={() => playTrack(track, queue, idx)}
                    aria-label={`Play ${track.Name} from queue`}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition-transform duration-150 active:scale-[0.985] cursor-pointer"
                  >
                    <div className="relative size-10 shrink-0 overflow-hidden rounded bg-elevated obsidian-img-outline">
                      <JellyfinImage src={art.url} alt="" fallbackKind="music" className="size-full" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'flex items-center gap-1.5 truncate text-xs font-semibold',
                          active ? 'text-accent' : 'text-text-primary'
                        )}
                      >
                        {active ? (
                          <AudioLines className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                        ) : null}
                        <span className="truncate">{track.Name}</span>
                      </p>
                      <p className="truncate text-[11px] text-text-muted">
                        {getTrackArtistLabel(track)}
                      </p>
                    </div>
                  </Button>

                  <div className="flex items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      aria-label={`Move ${track.Name} up`}
                      aria-disabled={!canMoveUp}
                      tabIndex={canMoveUp ? undefined : -1}
                      onClick={() => {
                        if (canMoveUp) reorderQueue(idx, idx - 1);
                      }}
                      className="group rounded text-text-muted hover:text-text-primary"
                    >
                      <ArrowUp className="size-3.5 group-aria-disabled:opacity-30" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      aria-label={`Move ${track.Name} down`}
                      aria-disabled={!canMoveDown}
                      tabIndex={canMoveDown ? undefined : -1}
                      onClick={() => {
                        if (canMoveDown) reorderQueue(idx, idx + 1);
                      }}
                      className="group rounded text-text-muted hover:text-text-primary"
                    >
                      <ArrowDown className="size-3.5 group-aria-disabled:opacity-30" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      aria-label={`Remove ${track.Name} from queue`}
                      data-queue-remove
                      onClick={(event) => {
                        if (document.activeElement === event.currentTarget) {
                          removedIndexWithFocus.current = idx;
                        }
                        removeFromQueue(idx);
                      }}
                      className="rounded text-text-muted hover:text-error"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </motion.div>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export { Play };

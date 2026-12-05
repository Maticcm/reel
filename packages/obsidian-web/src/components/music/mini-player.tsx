'use client';

import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ListMusic,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX
} from 'lucide-react';
import { ReelBufferingIndicator } from '@/components/brand/reel-loader';
import { InteractiveIcon } from '@/components/obsidian/interactive-icon';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { ContextualIconSwap } from '@/components/obsidian/motion-primitives';
import { notify } from '@/components/obsidian/toast-provider';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import {
  getTrackArtistLabel,
  musicQueryKeys,
  toggleMusicFavorite
} from '@/lib/jellyfin/music-queries';
import { formatClock } from '@/lib/jellyfin/time';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { useQueryClient } from '@tanstack/react-query';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';

function MiniPlayerSeekBar() {
  const currentTimeSec = useMusicPlayerStore((s) => s.currentTimeSec);
  const durationSec = useMusicPlayerStore((s) => s.durationSec);
  const seek = useMusicPlayerStore((s) => s.seek);

  return (
    <Slider
      aria-label="Mini player seek"
      min={0}
      max={Math.max(1, durationSec)}
      step={1}
      value={[Math.min(currentTimeSec, Math.max(1, durationSec))]}
      disabled={durationSec <= 0}
      aria-valuetext={`${formatClock(currentTimeSec)} of ${formatClock(durationSec)}`}
      onValueChange={([seconds]) => {
        if (seconds !== undefined) seek(seconds);
      }}
      className="h-6"
    />
  );
}

function MiniPlayerTimeLabel() {
  const currentTimeSec = useMusicPlayerStore((s) => s.currentTimeSec);
  const durationSec = useMusicPlayerStore((s) => s.durationSec);

  if (durationSec <= 0) {
    return null;
  }

  return (
    <span className="tabular-nums">
      {` · ${formatClock(currentTimeSec)} / ${formatClock(durationSec)}`}
    </span>
  );
}

export function MusicMiniPlayer({ hidden = false }: { hidden?: boolean }) {
  const reducedMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const api = useAuthStore((s) => s.getApi());

  const queue = useMusicPlayerStore((s) => s.queue);
  const currentIndex = useMusicPlayerStore((s) => s.currentIndex);
  const playing = useMusicPlayerStore((s) => s.playing);
  const buffering = useMusicPlayerStore((s) => s.buffering);
  const musicError = useMusicPlayerStore((s) => s.error);
  const volume = useMusicPlayerStore((s) => s.volume);
  const muted = useMusicPlayerStore((s) => s.muted);
  const queueOpen = useMusicPlayerStore((s) => s.queueOpen);

  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);
  const next = useMusicPlayerStore((s) => s.next);
  const previous = useMusicPlayerStore((s) => s.previous);
  const setVolume = useMusicPlayerStore((s) => s.setVolume);
  const toggleMute = useMusicPlayerStore((s) => s.toggleMute);
  const setNowPlayingOpen = useMusicPlayerStore((s) => s.setNowPlayingOpen);
  const setQueueOpen = useMusicPlayerStore((s) => s.setQueueOpen);
  const setTrackFavorite = useMusicPlayerStore((s) => s.setTrackFavorite);

  const [favBusyTrackId, setFavBusyTrackId] = useState<string | null>(null);

  const track = currentIndex >= 0 ? (queue[currentIndex] ?? null) : null;
  const visible = !hidden && Boolean(track);
  const trackId = track?.Id ?? '';
  const isFav = Boolean(track?.UserData?.IsFavorite);
  const favBusy = Boolean(trackId && favBusyTrackId === trackId);
  const art = track
    ? getItemImageUrl(server?.url, session?.accessToken, track, undefined, { maxWidth: 256 })
    : { url: null, blurhash: null };

  return (
    <AnimatePresence initial={false}>
      {visible && track ? (
        <motion.div
          key="music-mini-player-dock"
          data-testid="music-mini-player"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={
            reducedMotion
              ? { opacity: 0, transition: { duration: 0.1 } }
              : { opacity: 0, y: 12, scale: 0.98, transition: { duration: 0.16, ease: 'easeOut' } }
          }
          transition={
            reducedMotion
              ? { duration: 0.1 }
              : { type: 'spring', stiffness: 420, damping: 34, mass: 0.85 }
          }
          className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 px-3 sm:px-6 md:bottom-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none"
        >
          <LiquidGlassSurface
            tier="prominent"
            glassQuality={glassQuality}
            className="pointer-events-auto relative mx-auto max-w-4xl overflow-hidden rounded-[var(--radius-panel)] px-3.5 py-2.5 shadow-[var(--shadow-obsidian-focus)]"
          >
            <MiniPlayerSeekBar />

            <div className="flex items-center justify-between gap-3 pt-0.5">
              <Button
                variant="bare"
                size="custom"
                type="button"
                onClick={() => setNowPlayingOpen(true)}
                aria-label="Open Now Playing"
                className="flex min-w-0 flex-1 items-center gap-3 text-left transition-transform duration-150 ease-out active:scale-[0.985] cursor-pointer group"
              >
                <div className="size-11 shrink-0 overflow-hidden rounded-lg bg-surface shadow-sm">
                  <JellyfinImage
                    src={art.url}
                    blurhash={art.blurhash}
                    alt={track.Name ?? 'Album art'}
                    fallbackKind="music"
                    className="size-full"
                    imgClassName="transition-transform duration-200 ease-out group-hover:scale-[1.04]"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-text-primary transition-colors group-hover:text-accent">
                    {track.Name}
                  </p>
                  <div className="flex min-w-0 items-center gap-2 text-xs text-text-muted">
                    <p className="min-w-0 truncate">
                      {getTrackArtistLabel(track)}
                      <MiniPlayerTimeLabel />
                    </p>
                    <ReelBufferingIndicator
                      surface="music"
                      active={buffering && !musicError}
                      delayMs={280}
                      label="Buffering"
                      dataTestId="music-mini-buffering"
                      className="shrink-0"
                    />
                  </div>
                </div>
              </Button>

              <div className="flex items-center gap-1 sm:gap-1.5">
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label="Previous track"
                  onClick={() => previous()}
                  className="hidden sm:inline-flex text-text-secondary hover:bg-white/10 hover:text-text-primary"
                >
                  <SkipBack className="size-4" fill="currentColor" aria-hidden="true" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label={playing ? 'Pause music' : 'Play music'}
                  onClick={() => togglePlay()}
                  className="bg-accent text-accent-ink hover:bg-accent-hover shadow-[0_1px_0_0_rgba(255,255,255,0.28)_inset]"
                >
                  <ContextualIconSwap stateKey={playing ? 'pause' : 'play'}>
                    {playing ? (
                      <Pause className="size-4" fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Play className="size-4 translate-x-[1px]" fill="currentColor" aria-hidden="true" />
                    )}
                  </ContextualIconSwap>
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label="Next track"
                  onClick={() => next(false)}
                  className="text-text-secondary hover:bg-white/10 hover:text-text-primary"
                >
                  <SkipForward className="size-4" fill="currentColor" aria-hidden="true" />
                </Button>

                <Button
                  variant="bare"
                  size="custom"
                  type="button"
                  disabled={favBusy}
                  aria-label={
                    isFav ? 'Remove current track from Favorites' : 'Save current track to Favorites'
                  }
                  aria-pressed={isFav}
                  onClick={async () => {
                    if (!api || !session?.user.Id || !track.Id || favBusy) return;
                    const targetTrackId = track.Id;
                    const prevFav = isFav;
                    const nextFav = !isFav;
                    const startScope = useMusicPlayerStore.getState().activeStorageKey;
                    setFavBusyTrackId(targetTrackId);
                    setTrackFavorite(targetTrackId, nextFav);
                    try {
                      await toggleMusicFavorite(api, session.user.Id, targetTrackId, nextFav);
                      void queryClient.invalidateQueries({ queryKey: musicQueryKeys.all });
                      notify(nextFav ? `Saved "${track.Name}" to Favorites` : 'Removed from Favorites', {
                        tone: 'success',
                        persistent: false
                      });
                    } catch {
                      if (useMusicPlayerStore.getState().activeStorageKey === startScope) {
                        setTrackFavorite(targetTrackId, prevFav);
                      }
                      notify('Unable to update Favorites right now.', { tone: 'error', persistent: false });
                    } finally {
                      setFavBusyTrackId((curr) => (curr === targetTrackId ? null : curr));
                    }
                  }}
                  className={cn(
                    'hidden sm:inline-flex size-10 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:bg-white/10 cursor-pointer',
                    isFav ? 'text-error' : 'text-text-secondary hover:text-text-primary'
                  )}
                >
                  <InteractiveIcon kind="heart" active={isFav} />
                </Button>

                <div className="hidden lg:flex items-center gap-1.5 pl-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    type="button"
                    aria-label={muted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
                    onClick={() => toggleMute()}
                    className="text-text-secondary hover:text-text-primary"
                  >
                    <ContextualIconSwap stateKey={muted || volume === 0 ? 'muted' : 'unmuted'}>
                      {muted || volume === 0 ? (
                        <VolumeX className="size-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="size-4" aria-hidden="true" />
                      )}
                    </ContextualIconSwap>
                  </Button>
                  <Slider
                    aria-label="Audio volume"
                    min={0}
                    max={1}
                    step={0.02}
                    value={[muted ? 0 : volume]}
                    onValueChange={([nextVol]) => {
                      if (nextVol !== undefined) setVolume(nextVol);
                    }}
                    className="w-20 cursor-pointer"
                  />
                </div>

                <Button
                  variant="bare"
                  size="custom"
                  type="button"
                  aria-label="Open music queue"
                  aria-expanded={queueOpen}
                  onClick={() => setQueueOpen(!queueOpen)}
                  className={cn(
                    'inline-flex size-10 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:bg-white/10 cursor-pointer',
                    queueOpen
                      ? 'text-accent bg-white/10'
                      : 'text-text-secondary hover:text-text-primary'
                  )}
                >
                  <ListMusic className="size-4" aria-hidden="true" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label="Expand Now Playing"
                  onClick={() => setNowPlayingOpen(true)}
                  className="hidden sm:inline-flex text-text-secondary hover:bg-white/10 hover:text-text-primary"
                >
                  <Maximize2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </LiquidGlassSurface>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

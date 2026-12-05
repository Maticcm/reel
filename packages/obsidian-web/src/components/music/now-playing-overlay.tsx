'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronDown,
  ListMusic,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX
} from 'lucide-react';
import { ReelBufferingIndicator, ReelCompactLoader } from '@/components/brand/reel-loader';
import { InteractiveIcon } from '@/components/obsidian/interactive-icon';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { ContextualIconSwap } from '@/components/obsidian/motion-primitives';
import { notify } from '@/components/obsidian/toast-provider';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import {
  fetchTrackLyrics,
  getTrackArtistLabel,
  musicQueryKeys,
  toggleMusicFavorite
} from '@/lib/jellyfin/music-queries';
import { formatClock } from '@/lib/jellyfin/time';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { cn } from '@/lib/utils';

export function NowPlayingOverlay() {
  const reducedMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const api = useAuthStore((s) => s.getApi());

  const open = useMusicPlayerStore((s) => s.nowPlayingOpen);
  const queue = useMusicPlayerStore((s) => s.queue);
  const currentIndex = useMusicPlayerStore((s) => s.currentIndex);
  const playing = useMusicPlayerStore((s) => s.playing);
  const buffering = useMusicPlayerStore((s) => s.buffering);
  const currentTimeSec = useMusicPlayerStore((s) => s.currentTimeSec);
  const durationSec = useMusicPlayerStore((s) => s.durationSec);
  const volume = useMusicPlayerStore((s) => s.volume);
  const muted = useMusicPlayerStore((s) => s.muted);
  const shuffle = useMusicPlayerStore((s) => s.shuffle);
  const repeatMode = useMusicPlayerStore((s) => s.repeatMode);
  const crossfadeSeconds = useMusicPlayerStore((s) => s.crossfadeSeconds);
  const error = useMusicPlayerStore((s) => s.error);

  const setNowPlayingOpen = useMusicPlayerStore((s) => s.setNowPlayingOpen);
  const setQueueOpen = useMusicPlayerStore((s) => s.setQueueOpen);
  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);
  const next = useMusicPlayerStore((s) => s.next);
  const previous = useMusicPlayerStore((s) => s.previous);
  const seek = useMusicPlayerStore((s) => s.seek);
  const setVolume = useMusicPlayerStore((s) => s.setVolume);
  const toggleMute = useMusicPlayerStore((s) => s.toggleMute);
  const toggleShuffle = useMusicPlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = useMusicPlayerStore((s) => s.cycleRepeat);
  const setCrossfadeSeconds = useMusicPlayerStore((s) => s.setCrossfadeSeconds);
  const setTrackFavorite = useMusicPlayerStore((s) => s.setTrackFavorite);

  const [showLyrics, setShowLyrics] = useState(false);
  const [favBusyTrackId, setFavBusyTrackId] = useState<string | null>(null);

  const track = currentIndex >= 0 ? (queue[currentIndex] ?? null) : null;
  const trackId = track?.Id;
  const favBusy = Boolean(trackId && favBusyTrackId === trackId);

  const lyricsQuery = useQuery({
    queryKey: ['obsidian', 'music', 'lyrics', server?.url, trackId ?? ''],
    enabled: Boolean(open && showLyrics && api && trackId),
    queryFn: ({ signal }) => fetchTrackLyrics(api!, trackId!, signal),
    retry: 0
  });

  if (!track) return null;

  const art = getItemImageUrl(server?.url, session?.accessToken, track, undefined, {
    maxWidth: 1200
  });
  const isFav = Boolean(track.UserData?.IsFavorite);
  const artistName = getTrackArtistLabel(track);
  const artistId = track.ArtistItems?.[0]?.Id ?? track.AlbumArtists?.[0]?.Id;

  return (
    <Dialog open={open} onOpenChange={setNowPlayingOpen}>
      <DialogContent
        hideCloseButton
        aria-label="Now Playing"
        className="!inset-0 !left-0 !top-0 !max-h-none !h-dvh !w-full !max-w-none !translate-x-0 !translate-y-0 !rounded-none !p-0 !border-0 obsidian-anim-sheet-bottom"
      >
        <DialogTitle className="sr-only">Now Playing</DialogTitle>
        <DialogDescription className="sr-only">
          Playback, lyrics, volume, and queue controls for the current track.
        </DialogDescription>
        <div
          data-testid="now-playing-overlay"
          className="relative min-h-dvh flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-canvas/95 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] backdrop-blur-2xl"
        >
          {art.url ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden"
            >
              <div
                className={cn(
                  'absolute inset-0 blur-3xl scale-110 transition-opacity duration-500',
                  playing ? 'opacity-28' : 'opacity-18'
                )}
                style={{
                  backgroundImage: `url(${art.url})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center'
                }}
              />
            </div>
          ) : null}

          <header className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-5 sm:px-10">
            <div className="flex justify-start">
              <Button
                variant="glass"
                size="sm"
                onClick={() => setNowPlayingOpen(false)}
                aria-label="Minimize Now Playing"
              >
                <ChevronDown className="size-4" aria-hidden="true" />
                <span>Back</span>
              </Button>
            </div>

            <p className="hidden sm:block text-center text-xs font-semibold uppercase tracking-widest text-text-secondary">
              Now Playing
            </p>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant={showLyrics ? 'primary' : 'glass'}
                size="sm"
                aria-label="Lyrics"
                aria-pressed={showLyrics}
                onClick={() => setShowLyrics((v) => !v)}
              >
                <Mic2 className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Lyrics</span>
              </Button>
              <Button variant="glass" size="sm" onClick={() => setQueueOpen(true)}>
                <ListMusic className="size-3.5" aria-hidden="true" />
                <span className="tabular-nums">Queue ({queue.length})</span>
              </Button>
            </div>
          </header>

          <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center gap-8 px-6 pb-10 pt-2 md:flex-row md:gap-12">
            <motion.div
              animate={reducedMotion ? undefined : { scale: playing ? 1 : 0.94 }}
              transition={{ type: 'spring', stiffness: 300, damping: 28 }}
              className="w-64 sm:w-80 md:w-96 shrink-0 aspect-square overflow-hidden rounded-[22px] bg-surface shadow-[var(--shadow-obsidian-focus)] ring-1 ring-white/15"
            >
              <JellyfinImage
                src={art.url}
                srcSet={art.srcSet}
                sizes="(max-width: 640px) 256px, (max-width: 768px) 320px, 384px"
                blurhash={art.blurhash}
                alt={track.Name ?? 'Album cover'}
                fallbackKind="music"
                fallbackLabel={track.Album ?? track.Name ?? undefined}
                priority
                className="size-full"
              />
            </motion.div>

            <div className="w-full max-w-md space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h1 className="text-2xl sm:text-3xl font-bold text-text-primary wrap-anywhere">
                    {track.Name}
                  </h1>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-text-secondary">
                    {artistId ? (
                      <Link
                        href={`/music/artist/${artistId}`}
                        onClick={() => setNowPlayingOpen(false)}
                        className="hover:text-accent hover:underline"
                      >
                        {artistName}
                      </Link>
                    ) : (
                      <span>{artistName}</span>
                    )}
                    {track.Album ? (
                      <>
                        <span>·</span>
                        {track.AlbumId ? (
                          <Link
                            href={`/music/album/${track.AlbumId}`}
                            onClick={() => setNowPlayingOpen(false)}
                            className="truncate hover:text-accent hover:underline"
                          >
                            {track.Album}
                          </Link>
                        ) : (
                          <span className="truncate">{track.Album}</span>
                        )}
                      </>
                    ) : null}
                  </div>
                </div>

                <Button
                  variant="bare"
                  size="custom"
                  type="button"
                  disabled={favBusy}
                  aria-label={isFav ? 'Remove from Favorites' : 'Save to Favorites'}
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
                      notify('Unable to update Favorites right now.', {
                        tone: 'error',
                        persistent: false
                      });
                    } finally {
                      setFavBusyTrackId((curr) => (curr === targetTrackId ? null : curr));
                    }
                  }}
                  className={cn(
                    'inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:bg-white/12 cursor-pointer',
                    isFav ? 'text-error' : 'text-text-secondary hover:text-text-primary'
                  )}
                >
                  <InteractiveIcon kind="heart" active={isFav} className="size-5" />
                </Button>
              </div>

              <AnimatePresence initial={false}>
                {showLyrics ? (
                  <motion.div
                    key="lyrics-drawer"
                    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      reducedMotion
                        ? { opacity: 0, transition: { duration: 0.08 } }
                        : { opacity: 0, y: -4, transition: { duration: 0.14, ease: 'easeOut' } }
                    }
                    transition={{ duration: reducedMotion ? 0.1 : 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="h-44 overflow-y-auto overscroll-contain rounded-[var(--radius-panel)] border border-white/10 bg-black/35 p-4 text-sm leading-relaxed text-text-primary/90"
                  >
                    {lyricsQuery.isPending || (lyricsQuery.isFetching && !lyricsQuery.data) ? (
                      <ReelCompactLoader
                        layout="inline"
                        size="sm"
                        active
                        delayMs={180}
                        label="Checking lyrics…"
                      />
                    ) : lyricsQuery.data?.Lyrics?.length ? (
                      <div className="space-y-1.5 text-pretty">
                        {lyricsQuery.data.Lyrics.map((line, i) => (
                          <p key={i}>{line.Text || ' '}</p>
                        ))}
                      </div>
                    ) : lyricsQuery.isError ? (
                      <div className="space-y-2">
                        <p role="alert" className="text-text-muted">Unable to load lyrics.</p>
                        <Button variant="glass" size="sm" onClick={() => void lyricsQuery.refetch()}>
                          Retry lyrics
                        </Button>
                      </div>
                    ) : (
                      <p className="text-text-muted">
                        Synchronized lyrics are not available for this track on Jellyfin.
                      </p>
                    )}
                  </motion.div>
                ) : null}
              </AnimatePresence>

              {error ? (
                <p
                  role="alert"
                  className="rounded-lg border border-error/40 bg-error/15 px-3 py-2 text-xs text-error"
                >
                  {error}
                </p>
              ) : null}

              {/* Interactive Timeline */}
              <div className="space-y-1.5">
                <Slider
                  aria-label="Audio playback progress"
                  min={0}
                  max={Math.max(1, durationSec)}
                  step={1}
                  value={[Math.min(currentTimeSec, Math.max(1, durationSec))]}
                  disabled={durationSec <= 0}
                  aria-valuetext={`${formatClock(currentTimeSec)} of ${formatClock(durationSec)}`}
                  onValueChange={([seconds]) => {
                    if (seconds !== undefined) seek(seconds);
                  }}
                />
                <div className="flex items-center justify-between gap-2 text-xs text-text-muted tabular-nums">
                  <span>{formatClock(currentTimeSec)}</span>
                  <ReelBufferingIndicator
                    surface="music"
                    active={buffering && !error}
                    delayMs={280}
                    label="Buffering…"
                    dataTestId="now-playing-buffering"
                  />
                  <span>{durationSec > 0 ? formatClock(durationSec) : '--:--'}</span>
                </div>
              </div>

              {/* Primary Transport */}
              <div className="flex items-center justify-between">
                <Button
                  variant="bare"
                  size="custom"
                  type="button"
                  aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                  aria-pressed={shuffle}
                  onClick={() => toggleShuffle()}
                  className={cn(
                    'inline-flex size-11 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:bg-white/10 cursor-pointer',
                    shuffle ? 'text-accent bg-accent/12' : 'text-text-secondary'
                  )}
                >
                  <Shuffle className="size-4" aria-hidden="true" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label="Previous track"
                  onClick={() => previous()}
                  className="size-12 text-text-primary hover:bg-white/10"
                >
                  <SkipBack className="size-6" fill="currentColor" aria-hidden="true" />
                </Button>

                <Button
                  variant="ghost"
                  size="custom"
                  type="button"
                  aria-label={playing ? 'Pause playback' : 'Resume playback'}
                  onClick={() => togglePlay()}
                  className="size-14 sm:size-15 rounded-full bg-accent text-accent-ink shadow-[0_1px_0_0_rgba(255,255,255,0.28)_inset,0_12px_28px_-10px_rgba(0,168,225,0.75)] hover:bg-accent-hover"
                >
                  <ContextualIconSwap stateKey={playing ? 'pause' : 'play'}>
                    {playing ? (
                      <Pause className="size-7" fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Play
                        className="size-7 translate-x-[2px]"
                        fill="currentColor"
                        aria-hidden="true"
                      />
                    )}
                  </ContextualIconSwap>
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label="Next track"
                  onClick={() => next(false)}
                  className="size-12 text-text-primary hover:bg-white/10"
                >
                  <SkipForward className="size-6" fill="currentColor" aria-hidden="true" />
                </Button>

                <Button
                  variant="bare"
                  size="custom"
                  type="button"
                  aria-label={`Repeat mode: ${repeatMode}`}
                  onClick={() => cycleRepeat()}
                  className={cn(
                    'inline-flex size-11 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:bg-white/10 cursor-pointer',
                    repeatMode === 'off' ? 'text-text-secondary' : 'text-accent bg-accent/12'
                  )}
                >
                  <ContextualIconSwap stateKey={repeatMode}>
                    {repeatMode === 'one' ? (
                      <Repeat1 className="size-4" aria-hidden="true" />
                    ) : (
                      <Repeat className="size-4" aria-hidden="true" />
                    )}
                  </ContextualIconSwap>
                </Button>
              </div>

              {/* Volume + Optional Crossfade */}
              <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-3">
                <div className="flex items-center gap-2 flex-1">
                  <Button
                    variant="bare"
                    size="custom"
                    type="button"
                    aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                    onClick={() => toggleMute()}
                    className="inline-flex size-9 items-center justify-center rounded-full text-text-secondary transition-[background-color,color,transform] duration-150 enabled:active:scale-[0.96] hover:bg-white/10 hover:text-text-primary cursor-pointer"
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
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.02}
                    value={[muted ? 0 : volume]}
                    onValueChange={([nextVol]) => {
                      if (nextVol !== undefined) setVolume(nextVol);
                    }}
                    className="w-full max-w-44 cursor-pointer"
                  />
                </div>

                <Button
                  variant="bare"
                  size="custom"
                  type="button"
                  onClick={() => {
                    const nextCf: Record<0 | 2 | 4 | 6, 0 | 2 | 4 | 6> = { 0: 2, 2: 4, 4: 6, 6: 0 };
                    setCrossfadeSeconds(nextCf[crossfadeSeconds]);
                  }}
                  className="min-h-9 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1 text-[11px] font-medium tabular-nums text-text-secondary transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:bg-white/12 hover:text-text-primary cursor-pointer"
                >
                  Crossfade: {crossfadeSeconds === 0 ? 'Off' : `${crossfadeSeconds}s`}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

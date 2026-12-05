'use client';

import { Button } from '@/components/ui/button';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import {
  Disc3,
  ListEnd,
  ListPlus,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  Trash2,
  User
} from 'lucide-react';
import { InteractiveIcon } from '@/components/obsidian/interactive-icon';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { notify } from '@/components/obsidian/toast-provider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import {
  fetchInstantMix,
  getTrackArtistLabel,
  musicQueryKeys,
  toggleMusicFavorite
} from '@/lib/jellyfin/music-queries';
import { formatClock, ticksToSeconds } from '@/lib/jellyfin/time';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { AddToPlaylistDialog } from './add-to-playlist-dialog';
import { cn } from '@/lib/utils';

export function TrackRow({
  track,
  index,
  queueContext,
  showArtwork = true,
  onRemoveFromPlaylist
}: {
  track: BaseItemDto;
  index: number;
  queueContext?: BaseItemDto[];
  showArtwork?: boolean;
  onRemoveFromPlaylist?: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const api = useAuthStore((s) => s.getApi());

  const currentTrack = useMusicPlayerStore((s) =>
    s.currentIndex >= 0 ? s.queue[s.currentIndex] : null
  );
  const queuedFavorite = useMusicPlayerStore((s) =>
    track.Id ? s.queue.find((q) => q.Id === track.Id)?.UserData?.IsFavorite : undefined
  );
  const playing = useMusicPlayerStore((s) => s.playing);
  const playTrack = useMusicPlayerStore((s) => s.playTrack);
  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);
  const addToQueue = useMusicPlayerStore((s) => s.addToQueue);
  const playNext = useMusicPlayerStore((s) => s.playNext);
  const playMix = useMusicPlayerStore((s) => s.playMix);
  const setTrackFavorite = useMusicPlayerStore((s) => s.setTrackFavorite);

  const [playlistOpen, setPlaylistOpen] = useState(false);
  const moreActionsRef = useRef<HTMLButtonElement>(null);
  const [favOverride, setFavOverride] = useState<{
    id: string;
    base: boolean;
    value: boolean;
  } | null>(null);
  const [favBusyTrackId, setFavBusyTrackId] = useState<string | null>(null);

  const isActive = Boolean(track.Id && currentTrack?.Id === track.Id);
  const baseFav =
    typeof queuedFavorite === 'boolean' ? queuedFavorite : Boolean(track.UserData?.IsFavorite);
  const isFav =
    favOverride && favOverride.id === (track.Id ?? '') && favOverride.base === baseFav
      ? favOverride.value
      : baseFav;
  const favBusy = Boolean(track.Id && favBusyTrackId === track.Id);
  const artistName = getTrackArtistLabel(track);
  const primaryArtistId = track.ArtistItems?.[0]?.Id ?? track.AlbumArtists?.[0]?.Id ?? null;
  const art = showArtwork
    ? getItemImageUrl(server?.url, session?.accessToken, track, undefined, { maxWidth: 256 })
    : { url: null, blurhash: null };
  const durationSec = ticksToSeconds(track.RunTimeTicks);

  const handleRowPlay = () => {
    if (isActive) {
      togglePlay();
    } else {
      playTrack(track, queueContext ?? [track], queueContext ? index : 0);
    }
  };

  const handleToggleFav = async () => {
    if (!api || !session?.user.Id || !track.Id || favBusy) return;
    const targetTrackId = track.Id;
    const prevBaseFav = baseFav;
    const nextVal = !isFav;
    const startScope = useMusicPlayerStore.getState().activeStorageKey;
    setFavBusyTrackId(targetTrackId);
    setFavOverride({ id: targetTrackId, base: prevBaseFav, value: nextVal });
    setTrackFavorite(targetTrackId, nextVal);
    try {
      await toggleMusicFavorite(api, session.user.Id, targetTrackId, nextVal);
      void queryClient.invalidateQueries({ queryKey: musicQueryKeys.all });
      notify(nextVal ? `Saved "${track.Name}" to Favorite Songs` : `Removed from Favorites`, {
        tone: 'success',
        persistent: false
      });
    } catch {
      if (useMusicPlayerStore.getState().activeStorageKey === startScope) {
        setTrackFavorite(targetTrackId, prevBaseFav);
      }
      setFavOverride((curr) => (curr?.id === targetTrackId ? null : curr));
      notify('Unable to update Favorites right now.', { tone: 'error', persistent: false });
    } finally {
      setFavBusyTrackId((curr) => (curr === targetTrackId ? null : curr));
    }
  };

  const handleInstantMix = async () => {
    const itemId = track.Id;
    const userId = session?.user.Id;
    if (!api || !userId || !itemId) return;
    try {
      const result = await playMix(async () => {
        const mix = await fetchInstantMix(api, userId, itemId);
        return mix.length > 0 ? [track, ...mix.filter((item) => item.Id !== itemId)] : [];
      });
      if (result === 'empty') {
        notify('No tracks available for a mix from this song.');
      } else if (result === 'started') {
        notify(`Started Instant Mix from "${track.Name}"`, { tone: 'info', persistent: false });
      }
    } catch {
      notify('Unable to create Instant Mix for this track', { tone: 'error', persistent: false });
    }
  };

  return (
    <>
      <div
        className={cn(
          '@container group flex items-center gap-2 rounded-[var(--radius-control)] border px-2 py-2 transition-colors duration-150 sm:gap-3 sm:px-3',
          isActive
            ? 'border-accent/40 bg-accent/12'
            : 'border-transparent hover:border-white/10 hover:bg-white/[0.05]'
        )}
      >
        <Button
          variant="ghost"
          size="icon"
          type="button"
          onClick={handleRowPlay}
          aria-label={isActive && playing ? `Pause ${track.Name}` : `Play ${track.Name}`}
          className="flex shrink-0 text-xs font-medium text-text-secondary hover:bg-white/12 hover:text-text-primary"
        >
          {isActive && playing ? (
            <Pause className="size-4 text-accent" fill="currentColor" aria-hidden="true" />
          ) : isActive ? (
            <Play
              className="size-4 text-accent translate-x-[1px]"
              fill="currentColor"
              aria-hidden="true"
            />
          ) : (
            <>
              <span className="group-hover:hidden tabular-nums [@media(hover:none)]:hidden">
                {track.IndexNumber ?? index + 1}
              </span>
              <Play
                className="hidden size-3.5 group-hover:block [@media(hover:none)]:block translate-x-[1px]"
                fill="currentColor"
                aria-hidden="true"
              />
            </>
          )}
        </Button>

        {showArtwork ? (
          <div className="hidden size-10 shrink-0 overflow-hidden rounded-md bg-surface obsidian-img-outline @[19rem]:block">
            <JellyfinImage
              src={art.url}
              blurhash={art.blurhash}
              alt={track.Name ?? 'Track'}
              fallbackKind="music"
              className="size-full"
            />
          </div>
        ) : null}

        <div className="min-w-0 flex-1">
          <Button
            variant="bare"
            size="custom"
            type="button"
            onClick={handleRowPlay}
            className={cn(
              'block max-w-full whitespace-normal text-start text-sm font-medium [overflow-wrap:anywhere] transition-colors active:scale-[0.99] cursor-pointer @[24rem]:truncate',
              isActive ? 'text-accent' : 'text-text-primary hover:text-accent'
            )}
          >
            {track.Name}
          </Button>
          <p className="truncate text-xs text-text-muted">
            {artistName}
            {track.Album ? ` · ${track.Album}` : ''}
          </p>
        </div>

        <Button
          variant="bare"
          size="custom"
          type="button"
          disabled={favBusy}
          aria-label={isFav ? `Unfavorite ${track.Name}` : `Favorite ${track.Name}`}
          aria-pressed={isFav}
          onClick={() => void handleToggleFav()}
          className={cn(
            'inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:bg-white/10 cursor-pointer',
            isFav ? 'text-error' : 'text-text-muted hover:text-text-primary'
          )}
        >
          <InteractiveIcon kind="heart" active={isFav} />
        </Button>

        <span className="hidden sm:inline-block w-12 text-right text-xs text-text-muted tabular-nums">
          {durationSec > 0 ? formatClock(durationSec) : '--:--'}
        </span>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              ref={moreActionsRef}
              aria-label={`More actions for ${track.Name}`}
              className="shrink-0 text-text-secondary hover:bg-white/10 hover:text-text-primary"
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => {
                playNext(track);
                notify(`"${track.Name}" will play next`, { tone: 'info', persistent: false });
              }}
            >
              <ListEnd className="size-4 text-text-secondary" aria-hidden="true" />
              <span>Play Next</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                addToQueue(track);
                notify(`Added "${track.Name}" to queue`, { tone: 'info', persistent: false });
              }}
            >
              <ListPlus className="size-4 text-text-secondary" aria-hidden="true" />
              <span>Add to Queue</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setPlaylistOpen(true)}>
              <PlusIcon />
              <span>Add to Playlist…</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void handleInstantMix()}>
              <Radio className="size-4 text-text-secondary" aria-hidden="true" />
              <span>Instant Mix</span>
            </DropdownMenuItem>
            {track.AlbumId || primaryArtistId ? (
              <DropdownMenuSeparator className="my-1 h-px bg-white/10" />
            ) : null}
            {track.AlbumId ? (
              <DropdownMenuItem onSelect={() => router.push(`/music/album/${track.AlbumId}`)}>
                <Disc3 className="size-4 text-text-secondary" aria-hidden="true" />
                <span>Go to Album</span>
              </DropdownMenuItem>
            ) : null}
            {primaryArtistId ? (
              <DropdownMenuItem onSelect={() => router.push(`/music/artist/${primaryArtistId}`)}>
                <User className="size-4 text-text-secondary" aria-hidden="true" />
                <span>Go to Artist</span>
              </DropdownMenuItem>
            ) : null}
            {onRemoveFromPlaylist ? (
              <>
                <DropdownMenuSeparator className="my-1 h-px bg-white/10" />
                <DropdownMenuItem
                  className="text-error data-[highlighted]:bg-error/18 data-[highlighted]:text-error"
                  onSelect={onRemoveFromPlaylist}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span>Remove from Playlist</span>
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {track.Id ? (
        <AddToPlaylistDialog
          open={playlistOpen}
          onOpenChange={setPlaylistOpen}
          trackIds={[track.Id]}
          trackLabel={track.Name ?? undefined}
          returnFocusRef={moreActionsRef}
        />
      ) : null}
    </>
  );
}

function PlusIcon() {
  return <ListPlus className="size-4 text-accent" aria-hidden="true" />;
}

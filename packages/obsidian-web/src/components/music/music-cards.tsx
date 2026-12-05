'use client';

import { Button } from '@/components/ui/button';
import { useState } from 'react';
import Link from 'next/link';
import { EyeOff, ListMusic, Pause, Play, ThumbsUp, User } from 'lucide-react';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { notify } from '@/components/obsidian/toast-provider';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { fetchAlbumDetail, getTrackArtistLabel } from '@/lib/jellyfin/music-queries';
import { useIntentPrefetch } from '@/lib/navigation/prefetch';
import { formatClock, ticksToSeconds } from '@/lib/jellyfin/time';
import { submitOrbitMusicFeedback } from '@/orbit/client/orbit-client';
import type { OrbitMusicFeedbackType } from '@/orbit/music/types';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { cn } from '@/lib/utils';

export function MusicAlbumCard({
  album,
  reason,
  userFeedback,
  onFeedbackChange
}: {
  album: BaseItemDto;
  reason?: string;
  userFeedback?: OrbitMusicFeedbackType | null;
  onFeedbackChange?: () => void;
}) {
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const api = useAuthStore((s) => s.getApi());
  const playQueue = useMusicPlayerStore((s) => s.playQueue);
  const [busyPlay, setBusyPlay] = useState(false);
  const [feedback, setFeedback] = useState<OrbitMusicFeedbackType | null>(userFeedback ?? null);
  const { handlers: albumPrefetch } = useIntentPrefetch(album.Id ? `/music/album/${album.Id}` : null);

  if (!album.Id) return null;

  const art = getItemImageUrl(server?.url, session?.accessToken, album, undefined, {
    maxWidth: 720
  });
  const artist = getTrackArtistLabel(album);

  const handlePlayAlbum = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!api || !session?.user.Id || !album.Id || busyPlay) return;
    setBusyPlay(true);
    try {
      const detail = await fetchAlbumDetail(api, session.user.Id, album.Id);
      if (detail.tracks.length > 0) {
        playQueue(detail.tracks, 0);
      } else {
        notify(`"${album.Name}" has no playable tracks.`, { tone: 'info', persistent: false });
      }
    } catch {
      notify('Unable to load album tracks right now.', { tone: 'error', persistent: false });
    } finally {
      setBusyPlay(false);
    }
  };

  const handleFeedback = async (e: React.MouseEvent, type: OrbitMusicFeedbackType) => {
    e.preventDefault();
    e.stopPropagation();
    if (!album.Id) return;
    const nextType = feedback === type ? 'clear' : type;
    try {
      await submitOrbitMusicFeedback(album.Id, nextType);
      setFeedback(nextType === 'clear' ? null : nextType);
      onFeedbackChange?.();
    } catch {
      notify('Unable to save music preference right now.', { tone: 'error', persistent: false });
    }
  };

  return (
    <div className="group relative flex flex-col gap-2">
      <div className="relative aspect-square w-full overflow-hidden rounded-[var(--radius-panel)] border border-white/10 bg-surface shadow-[var(--shadow-obsidian-card)] transition-[transform,border-color,box-shadow] duration-200 ease-out group-hover:-translate-y-1 group-hover:border-accent/40 group-hover:shadow-[var(--shadow-obsidian-focus)] group-focus-within:-translate-y-1 group-focus-within:ring-2 group-focus-within:ring-accent">
        <Link
          href={`/music/album/${album.Id}`}
          aria-label={album.Name ?? 'Open album'}
          {...albumPrefetch}
          className="block size-full transition-transform duration-150 ease-out active:scale-[0.985] focus-visible:outline-none"
        >
          <JellyfinImage
            src={art.url}
            srcSet={art.srcSet}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 240px"
            blurhash={art.blurhash}
            alt={album.Name ?? 'Album artwork'}
            fallbackKind="music"
            className="size-full"
            imgClassName="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        </Link>

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-90" />

        <Button
          variant="ghost"
          size="icon"
          type="button"
          loading={busyPlay}
          aria-label={`Play album ${album.Name}`}
          onClick={(e) => void handlePlayAlbum(e)}
          className="absolute bottom-2.5 right-2.5 z-20 bg-accent text-accent-ink shadow-lg opacity-0 translate-y-1 transition-[opacity,transform,background-color] duration-200 ease-out group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:translate-y-0 hover:bg-accent-hover"
        >
          <Play className="size-4 translate-x-[1px]" fill="currentColor" aria-hidden="true" />
        </Button>

        {reason ? (
          <div
            data-reel-media-actions="true"
            className="absolute right-2.5 top-2.5 z-20 flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100"
          >
            <Button
              variant="bare"
              size="custom"
              type="button"
              aria-label={`Like ${album.Name}`}
              aria-pressed={feedback === 'like'}
              onClick={(e) => void handleFeedback(e, 'like')}
              className={cn(
                'inline-flex size-9 items-center justify-center rounded-full bg-black/70 backdrop-blur-md text-white/85 transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:text-white cursor-pointer',
                feedback === 'like' && 'bg-accent text-accent-ink'
              )}
            >
              <ThumbsUp className="size-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="bare"
              size="custom"
              type="button"
              aria-label={`Not interested in ${album.Name}`}
              onClick={(e) => void handleFeedback(e, 'not_interested')}
              className={cn(
                'inline-flex size-9 items-center justify-center rounded-full bg-black/70 backdrop-blur-md text-white/85 transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96] hover:text-white cursor-pointer',
                feedback === 'not_interested' && 'bg-error text-white'
              )}
            >
              <EyeOff className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>

      <div className="min-w-0 px-0.5">
        <Link
          href={`/music/album/${album.Id}`}
          className="block truncate text-sm font-semibold text-text-primary transition-colors hover:text-accent"
        >
          {album.Name ?? 'Untitled Album'}
        </Link>
        <p className="truncate text-xs text-text-muted">
          {artist}
          {album.ProductionYear ? ` · ${album.ProductionYear}` : ''}
        </p>
      </div>
    </div>
  );
}

export function MusicArtistCard({ artist }: { artist: BaseItemDto; reason?: string }) {
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const { handlers: artistPrefetch } = useIntentPrefetch(artist.Id ? `/music/artist/${artist.Id}` : null);
  if (!artist.Id) return null;

  const art = getItemImageUrl(server?.url, session?.accessToken, artist, undefined, {
    maxWidth: 720
  });

  return (
    <Link
      href={`/music/artist/${artist.Id}`}
      {...artistPrefetch}
      className="group flex flex-col items-center gap-2.5 text-center transition-transform duration-150 ease-out active:scale-[0.985]"
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-full border border-white/12 bg-surface shadow-[var(--shadow-obsidian-card)] transition-[transform,border-color,box-shadow] duration-200 ease-out group-hover:-translate-y-1 group-hover:border-accent/45 group-hover:shadow-[var(--shadow-obsidian-focus)]">
        {art.url ? (
          <JellyfinImage
            src={art.url}
            srcSet={art.srcSet}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 240px"
            blurhash={art.blurhash}
            alt={artist.Name ?? 'Artist'}
            fallbackKind="music"
            className="size-full"
            imgClassName="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-white/8 to-accent/15 text-text-secondary">
            <User className="size-10" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="min-w-0 w-full">
        <p className="text-sm font-semibold text-text-primary [overflow-wrap:anywhere] transition-colors group-hover:text-accent">
          {artist.Name ?? 'Unknown Artist'}
        </p>
        <p className="truncate text-xs text-text-muted">Artist</p>
      </div>
    </Link>
  );
}

export function MusicTrackCard({
  track,
  queueContext,
  index = 0
}: {
  track: BaseItemDto;
  queueContext?: BaseItemDto[];
  index?: number;
  reason?: string;
}) {
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const currentTrack = useMusicPlayerStore((s) =>
    s.currentIndex >= 0 ? s.queue[s.currentIndex] : null
  );
  const playing = useMusicPlayerStore((s) => s.playing);
  const playTrack = useMusicPlayerStore((s) => s.playTrack);
  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);
  const { handlers: albumTitlePrefetch } = useIntentPrefetch(
    track.AlbumId ? `/music/album/${track.AlbumId}` : null
  );

  if (!track.Id) return null;

  const isActive = currentTrack?.Id === track.Id;
  const art = getItemImageUrl(server?.url, session?.accessToken, track, undefined, {
    maxWidth: 720
  });
  const durationSec = ticksToSeconds(track.RunTimeTicks);

  return (
    <div className="group flex flex-col gap-2">
      <Button
        variant="bare"
        size="custom"
        type="button"
        onClick={() => {
          if (isActive) {
            togglePlay();
          } else {
            playTrack(track, queueContext ?? [track], queueContext ? index : 0);
          }
        }}
        aria-label={isActive && playing ? `Pause ${track.Name}` : `Play ${track.Name}`}
        className={cn(
          'relative aspect-square w-full overflow-hidden rounded-[var(--radius-panel)] border bg-surface text-left shadow-[var(--shadow-obsidian-card)] transition-[transform,border-color,box-shadow] duration-200 ease-out group-hover:-translate-y-1 group-hover:shadow-[var(--shadow-obsidian-focus)] enabled:active:scale-[0.985] cursor-pointer',
          isActive
            ? 'border-accent/60 ring-2 ring-accent/35'
            : 'border-white/10 group-hover:border-accent/40'
        )}
      >
        <JellyfinImage
          src={art.url}
          srcSet={art.srcSet}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 240px"
          blurhash={art.blurhash}
          alt={track.Name ?? 'Track art'}
          fallbackKind="music"
          className="size-full"
          imgClassName="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
        <span className="absolute bottom-2.5 right-2.5 inline-flex size-10 items-center justify-center rounded-full bg-accent text-accent-ink shadow-lg transition-transform duration-200 ease-out group-hover:scale-105">
          {isActive && playing ? (
            <Pause className="size-4" fill="currentColor" aria-hidden="true" />
          ) : (
            <Play className="size-4 translate-x-[1px]" fill="currentColor" aria-hidden="true" />
          )}
        </span>
        {durationSec > 0 ? (
          <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums backdrop-blur-sm">
            {formatClock(durationSec)}
          </span>
        ) : null}
      </Button>

      <div className="min-w-0 px-0.5">
        {track.AlbumId ? (
          <Link
            href={`/music/album/${track.AlbumId}`}
            {...albumTitlePrefetch}
            className="block truncate text-sm font-semibold text-text-primary transition-colors hover:text-accent"
          >
            {track.Name ?? 'Untitled Track'}
          </Link>
        ) : (
          <p className="truncate text-sm font-semibold text-text-primary">
            {track.Name ?? 'Untitled Track'}
          </p>
        )}
        <p className="truncate text-xs text-text-muted">{getTrackArtistLabel(track)}</p>
      </div>
    </div>
  );
}

export function MusicPlaylistCard({ playlist }: { playlist: BaseItemDto }) {
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const { handlers: playlistPrefetch } = useIntentPrefetch(
    playlist.Id ? `/music/playlists/${playlist.Id}` : null
  );
  if (!playlist.Id) return null;

  const art = getItemImageUrl(server?.url, session?.accessToken, playlist, undefined, {
    maxWidth: 720
  });

  return (
    <Link
      href={`/music/playlists/${playlist.Id}`}
      {...playlistPrefetch}
      className="group flex flex-col gap-2 transition-transform duration-150 ease-out active:scale-[0.985]"
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-[var(--radius-panel)] border border-white/10 bg-surface shadow-[var(--shadow-obsidian-card)] transition-[transform,border-color,box-shadow] duration-200 ease-out group-hover:-translate-y-1 group-hover:border-accent/40 group-hover:shadow-[var(--shadow-obsidian-focus)]">
        {art.url ? (
          <JellyfinImage
            src={art.url}
            srcSet={art.srcSet}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 240px"
            blurhash={art.blurhash}
            alt={playlist.Name ?? 'Playlist'}
            fallbackKind="music"
            className="size-full"
            imgClassName="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-accent/20 via-surface to-white/5 text-accent">
            <ListMusic className="size-10" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="min-w-0 px-0.5">
        <p className="truncate text-sm font-semibold text-text-primary transition-colors group-hover:text-accent">
          {playlist.Name ?? 'Untitled Playlist'}
        </p>
        <p className="truncate text-xs text-text-muted tabular-nums">
          {typeof playlist.ChildCount === 'number' ? `${playlist.ChildCount} tracks` : 'Playlist'}
        </p>
      </div>
    </Link>
  );
}

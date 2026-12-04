'use client';

import { use, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ArrowDown, ArrowLeft, ArrowUp, ListMusic, Play, Shuffle } from 'lucide-react';
import { AuthGuard } from '@/components/auth/auth-guard';
import { MusicSubnav } from '@/components/music/music-subnav';
import { TrackRow } from '@/components/music/track-row';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { notify } from '@/components/obsidian/toast-provider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { getCachedPlaylistPreview } from '@/lib/jellyfin/music-cache';
import {
  fetchPlaylistDetail,
  movePlaylistTrack,
  musicQueryKeys,
  removeTracksFromPlaylist
} from '@/lib/jellyfin/music-queries';
import { formatRuntime } from '@/lib/jellyfin/time';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';

export default function PlaylistDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <AuthGuard>
      <PlaylistDetailContent key={id} playlistId={id} />
    </AuthGuard>
  );
}

function PlaylistDetailContent({ playlistId }: { playlistId: string }) {
  const queryClient = useQueryClient();
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const playQueue = useMusicPlayerStore((s) => s.playQueue);
  const setShuffle = useMusicPlayerStore((s) => s.setShuffle);
  const [editing, setEditing] = useState(false);
  const editInFlight = useRef(false);

  const userId = session?.user.Id;

  const detailQuery = useQuery({
    queryKey: musicQueryKeys.playlistDetail(server?.url, userId, playlistId),
    enabled: Boolean(api && userId && playlistId),
    queryFn: ({ signal }) => fetchPlaylistDetail(api!, userId!, playlistId, signal),
    placeholderData: getCachedPlaylistPreview(queryClient, server?.url, userId, playlistId)
  });

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/music/playlists" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to Playlists</span>
          </Link>
          <MusicSubnav />
        </div>
        <Skeleton className="h-56 w-full rounded-[var(--radius-panel)]" />
        <Skeleton className="h-80 w-full rounded-[var(--radius-panel)]" />
      </div>
    );
  }

  const data = detailQuery.data;
  if (!data) {
    const error = detailQuery.error;
    const missing = isAxiosError(error) && error.response?.status === 404;
    return (
      <div className="mx-auto max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-4">
        <Link href="/music/playlists" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Playlists</span>
        </Link>
        {detailQuery.isError && !missing ? (
          <div className="space-y-3">
            <p role="alert" className="text-text-muted">Unable to load playlist.</p>
            <Button
              variant="secondary"
              onClick={() => void detailQuery.refetch()}
              disabled={detailQuery.isFetching}
            >
              Retry
            </Button>
          </div>
        ) : (
          <p className="text-text-muted">Playlist not found.</p>
        )}
      </div>
    );
  }

  const { playlist, tracks } = data;
  const art = getItemImageUrl(server?.url, session?.accessToken, playlist, undefined, { maxWidth: 960 });
  const totalTicks = tracks.reduce((sum, t) => sum + (t.RunTimeTicks ?? 0), 0);
  const runtime = formatRuntime(totalTicks);

  const handleRemove = async (entryId: string, name?: string | null) => {
    if (!api || editInFlight.current) return;
    editInFlight.current = true;
    setEditing(true);
    try {
      await removeTracksFromPlaylist(api, playlistId, [entryId]);
      await queryClient.invalidateQueries({ queryKey: musicQueryKeys.all });
      notify(`Removed "${name ?? 'track'}" from playlist`, { tone: 'success', persistent: false });
    } catch {
      notify('Unable to remove track — check Jellyfin playlist permissions.', { tone: 'error' });
    } finally {
      editInFlight.current = false;
      setEditing(false);
    }
  };

  const handleMove = async (entryId: string, newIndex: number) => {
    if (!api || editInFlight.current) return;
    editInFlight.current = true;
    setEditing(true);
    try {
      await movePlaylistTrack(api, playlistId, entryId, newIndex);
      await queryClient.invalidateQueries({ queryKey: musicQueryKeys.playlistDetail(server?.url, userId, playlistId) });
    } catch {
      notify('Unable to reorder track — check Jellyfin playlist permissions.', { tone: 'error' });
    } finally {
      editInFlight.current = false;
      setEditing(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/music/playlists" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Playlists</span>
        </Link>
        <MusicSubnav />
      </div>

      <LiquidGlassSurface
        tier="medium"
        glassQuality={glassQuality}
        className="rounded-[var(--radius-panel)] p-6 sm:p-8"
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
          <div className="size-44 shrink-0 overflow-hidden rounded-[var(--radius-panel)] border border-white/15 bg-surface shadow-[var(--shadow-obsidian-focus)]">
            {art.url ? (
              <JellyfinImage
                src={art.url}
                srcSet={art.srcSet}
                sizes="(max-width: 640px) 192px, 224px"
                blurhash={art.blurhash}
                alt={playlist.Name ?? 'Playlist'}
                fallbackLabel="PL"
                className="size-full"
              />
            ) : (
              <div className="flex size-full items-center justify-center bg-gradient-to-br from-accent/25 via-surface to-white/5 text-accent">
                <ListMusic className="size-12" aria-hidden="true" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">Playlist</p>
            <h1 className="text-3xl font-bold text-text-primary sm:text-4xl">
              {playlist.Name ?? 'Untitled Playlist'}
            </h1>
            <p className="text-sm text-text-muted">
              {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
              {runtime ? ` · ${runtime}` : ''}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                disabled={tracks.length === 0}
                onClick={() => {
                  setShuffle(false);
                  playQueue(tracks, 0);
                }}
              >
                <Play className="size-4" fill="currentColor" aria-hidden="true" />
                <span>Play Playlist</span>
              </Button>
              <Button
                variant="glass"
                disabled={tracks.length === 0}
                onClick={() => {
                  setShuffle(true);
                  playQueue(tracks, Math.floor(Math.random() * tracks.length));
                }}
              >
                <Shuffle className="size-4" aria-hidden="true" />
                <span>Shuffle</span>
              </Button>
            </div>
          </div>
        </div>
      </LiquidGlassSurface>

      {tracks.length === 0 ? (
        <LiquidGlassSurface tier="subtle" glassQuality={glassQuality} className="rounded-[var(--radius-panel)] p-8 text-center">
          <p className="text-base font-medium text-text-primary">This playlist is empty</p>
          <p className="mt-1 text-sm text-text-muted">
            Add tracks from any album, artist, or Music Search menu.
          </p>
        </LiquidGlassSurface>
      ) : (
        <LiquidGlassSurface tier="subtle" glassQuality={glassQuality} className="rounded-[var(--radius-panel)] p-2 sm:p-3 space-y-1">
          {tracks.map((track, idx) => {
            const entryId = track.PlaylistItemId ?? track.Id ?? String(idx);
            return (
              <div key={`${entryId}-${idx}`} className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <TrackRow
                    track={track}
                    index={idx}
                    queueContext={tracks}
                    onRemoveFromPlaylist={editing ? undefined : () => void handleRemove(entryId, track.Name)}
                  />
                </div>
                <div className="hidden sm:flex items-center gap-0.5 pr-1">
                  <Button variant="ghost" size="icon"
                    type="button"
                    aria-label={`Move ${track.Name} earlier in playlist`}
                    disabled={idx === 0 || editing}
                    onClick={() => void handleMove(entryId, idx - 1)}
                    className="rounded text-text-muted hover:text-text-primary disabled:opacity-30"
                  >
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon"
                    type="button"
                    aria-label={`Move ${track.Name} later in playlist`}
                    disabled={idx === tracks.length - 1 || editing}
                    onClick={() => void handleMove(entryId, idx + 1)}
                    className="rounded text-text-muted hover:text-text-primary disabled:opacity-30"
                  >
                    <ArrowDown className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </LiquidGlassSurface>
      )}
    </div>
  );
}

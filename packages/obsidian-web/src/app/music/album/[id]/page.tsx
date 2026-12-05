'use client';

import { use, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Heart, ListPlus, Play, Radio, Shuffle } from 'lucide-react';
import { AuthGuard } from '@/components/auth/auth-guard';
import { AddToPlaylistDialog } from '@/components/music/add-to-playlist-dialog';
import { MusicAlbumCard } from '@/components/music/music-cards';
import { MusicOverview } from '@/components/music/music-overview';
import { MusicSubnav } from '@/components/music/music-subnav';
import { TrackRow } from '@/components/music/track-row';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { notify } from '@/components/obsidian/toast-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { getCachedAlbumPreview } from '@/lib/jellyfin/music-cache';
import {
  fetchAlbumDetail,
  fetchInstantMix,
  getTrackArtistLabel,
  groupTracksByDisc,
  musicQueryKeys,
  toggleMusicFavorite
} from '@/lib/jellyfin/music-queries';
import { formatRuntime, ticksToSeconds } from '@/lib/jellyfin/time';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';

export default function AlbumDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <AuthGuard>
      <AlbumDetailContent key={id} albumId={id} />
    </AuthGuard>
  );
}

function AlbumDetailContent({ albumId }: { albumId: string }) {
  const queryClient = useQueryClient();
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const playQueue = useMusicPlayerStore((s) => s.playQueue);
  const playMix = useMusicPlayerStore((s) => s.playMix);
  const setShuffle = useMusicPlayerStore((s) => s.setShuffle);

  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [favOverride, setFavOverride] = useState<{
    id: string;
    base: boolean;
    value: boolean;
  } | null>(null);
  const [favBusy, setFavBusy] = useState(false);
  const favBusyRef = useRef(false);

  const userId = session?.user.Id;

  const albumQuery = useQuery({
    queryKey: musicQueryKeys.album(server?.url, userId, albumId),
    enabled: Boolean(api && userId && albumId),
    queryFn: ({ signal }) => fetchAlbumDetail(api!, userId!, albumId, signal),
    placeholderData: getCachedAlbumPreview(queryClient, server?.url, userId, albumId)
  });

  if (albumQuery.isLoading) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/music" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to Music</span>
          </Link>
          <MusicSubnav />
        </div>
        <Skeleton className="h-64 w-full rounded-[var(--radius-panel)]" />
        <Skeleton className="h-96 w-full rounded-[var(--radius-panel)]" />
      </div>
    );
  }

  const data = albumQuery.data;
  if (!data) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-4">
        <Link href="/music" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Music</span>
        </Link>
        <p className="text-text-muted">Album not found or inaccessible.</p>
      </div>
    );
  }

  const { album, tracks, artistId, moreByArtist } = data;
  const art = getItemImageUrl(server?.url, session?.accessToken, album, undefined, { maxWidth: 960 });
  const artistName = getTrackArtistLabel(album);
  const discGroups = groupTracksByDisc(tracks);
  const orderedTracks = discGroups.flatMap((group) => group.tracks);
  const multiDisc = discGroups.length > 1;
  const totalTicks = orderedTracks.reduce((sum, t) => sum + (t.RunTimeTicks ?? 0), 0);
  const totalRuntime = formatRuntime(totalTicks || album.RunTimeTicks);
  const baseFav = Boolean(album.UserData?.IsFavorite);
  const isFav =
    favOverride && favOverride.id === (album.Id ?? '') && favOverride.base === baseFav
      ? favOverride.value
      : baseFav;
  const trackIds = orderedTracks.map((t) => t.Id).filter((tid): tid is string => Boolean(tid));

  const handleToggleFav = async () => {
    if (!api || !userId || !album.Id || favBusyRef.current) return;
    const targetId = album.Id;
    const nextVal = !isFav;
    favBusyRef.current = true;
    setFavBusy(true);
    setFavOverride({ id: targetId, base: baseFav, value: nextVal });
    try {
      await toggleMusicFavorite(api, userId, targetId, nextVal);
      void queryClient.invalidateQueries({ queryKey: musicQueryKeys.all });
      notify(nextVal ? `Saved "${album.Name}" to Favorite Albums` : 'Removed album from Favorites', {
        tone: 'success',
        persistent: false
      });
    } catch {
      setFavOverride((curr) => (curr?.id === targetId ? null : curr));
      notify('Unable to update Favorites right now.', { tone: 'error', persistent: false });
    } finally {
      favBusyRef.current = false;
      setFavBusy(false);
    }
  };

  const handleInstantMix = async () => {
    const itemId = album.Id;
    if (!api || !userId || !itemId) return;
    try {
      const result = await playMix(() => fetchInstantMix(api, userId, itemId));
      if (result === 'superseded') return;
      if (result === 'empty') {
        notify('No tracks available for this Instant Mix.');
        return;
      }
      notify(`Started Instant Mix from "${album.Name}"`, { tone: 'info', persistent: false });
    } catch {
      notify('Unable to create Instant Mix for this album.', { tone: 'error', persistent: false });
    }
  };

  let runningIndex = 0;

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/music" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Music</span>
        </Link>
        <MusicSubnav />
      </div>

      <LiquidGlassSurface
        tier="medium"
        glassQuality={glassQuality}
        className="rounded-[var(--radius-panel)] p-6 sm:p-8"
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
          <div className="size-48 sm:size-56 shrink-0 overflow-hidden rounded-[var(--radius-panel)] border border-white/15 bg-surface shadow-[var(--shadow-obsidian-focus)]">
            <JellyfinImage
              src={art.url}
              srcSet={art.srcSet}
              sizes="(max-width: 640px) 192px, 224px"
              blurhash={art.blurhash}
              alt={album.Name ?? 'Album cover'}
              fallbackLabel={album.Name?.slice(0, 2) ?? '♪'}
              priority
              className="size-full"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Album</Badge>
              {album.ProductionYear ? <Badge>{album.ProductionYear}</Badge> : null}
              {(album.Genres ?? []).slice(0, 3).map((genre) => (
                <Link key={genre} href={`/music/genre/${encodeURIComponent(genre)}`}>
                  <Badge className="hover:border-accent/50 hover:text-accent">{genre}</Badge>
                </Link>
              ))}
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
              {album.Name ?? 'Untitled Album'}
            </h1>

            <p className="text-sm text-text-secondary">
              {artistId ? (
                <Link href={`/music/artist/${artistId}`} className="font-semibold text-text-primary hover:text-accent">
                  {artistName}
                </Link>
              ) : (
                <span className="font-semibold text-text-primary">{artistName}</span>
              )}
              {' · '}
              {orderedTracks.length} {orderedTracks.length === 1 ? 'track' : 'tracks'}
              {totalRuntime ? ` · ${totalRuntime}` : ''}
              {multiDisc ? ` · ${discGroups.length} discs` : ''}
            </p>

            <MusicOverview label="Album notes" text={album.Overview} />

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Button
                disabled={orderedTracks.length === 0}
                onClick={() => {
                  setShuffle(false);
                  playQueue(orderedTracks, 0);
                }}
              >
                <Play className="size-4" fill="currentColor" aria-hidden="true" />
                <span>Play Album</span>
              </Button>
              <Button
                variant="glass"
                disabled={orderedTracks.length === 0}
                onClick={() => {
                  setShuffle(true);
                  playQueue(orderedTracks, Math.floor(Math.random() * orderedTracks.length));
                }}
              >
                <Shuffle className="size-4" aria-hidden="true" />
                <span>Shuffle</span>
              </Button>
              <Button
                variant="secondary"
                disabled={favBusy}
                aria-pressed={isFav}
                onClick={() => void handleToggleFav()}
              >
                <Heart
                  className={isFav ? 'size-4 text-error' : 'size-4'}
                  fill={isFav ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
                <span>{isFav ? 'Favorited' : 'Favorite'}</span>
              </Button>
              {trackIds.length > 0 ? (
                <Button variant="secondary" onClick={() => setPlaylistOpen(true)}>
                  <ListPlus className="size-4" aria-hidden="true" />
                  <span>Add to Playlist</span>
                </Button>
              ) : null}
              <Button variant="ghost" onClick={() => void handleInstantMix()}>
                <Radio className="size-4" aria-hidden="true" />
                <span>Instant Mix</span>
              </Button>
            </div>
          </div>
        </div>
      </LiquidGlassSurface>

      {/* Tracklist (Multi-Disc Aware) */}
      <section aria-label="Tracklist" className="space-y-6">
        {discGroups.map((group) => (
          <div key={group.discNumber} className="space-y-2">
            {multiDisc ? (
              <h2 className="px-2 text-xs font-semibold uppercase tracking-widest text-text-muted">
                {group.label} · {group.tracks.length} tracks ·{' '}
                {Math.round(group.tracks.reduce((acc, t) => acc + ticksToSeconds(t.RunTimeTicks), 0) / 60)} min
              </h2>
            ) : null}
            <LiquidGlassSurface tier="subtle" glassQuality={glassQuality} className="rounded-[var(--radius-panel)] p-2 sm:p-3 space-y-1">
              {group.tracks.map((track) => {
                const idx = runningIndex++;
                return (
                  <TrackRow
                    key={track.Id ?? idx}
                    track={track}
                    index={idx}
                    queueContext={orderedTracks}
                    showArtwork={false}
                  />
                );
              })}
            </LiquidGlassSurface>
          </div>
        ))}
      </section>

      {moreByArtist.length > 0 ? (
        <section aria-label="More by this Artist" className="space-y-4">
          <h2 className="text-xl font-bold text-text-primary">More by {artistName}</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {moreByArtist.map((other) => (
              <MusicAlbumCard key={other.Id} album={other} />
            ))}
          </div>
        </section>
      ) : null}

      <AddToPlaylistDialog
        open={playlistOpen}
        onOpenChange={setPlaylistOpen}
        trackIds={trackIds}
        trackLabel={album.Name ?? undefined}
      />
    </div>
  );
}

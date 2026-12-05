'use client';

import { use, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Heart, Play, Radio, Shuffle, User } from 'lucide-react';
import { AuthGuard } from '@/components/auth/auth-guard';
import { MusicAlbumCard, MusicArtistCard } from '@/components/music/music-cards';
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
import { getCachedArtistPreview } from '@/lib/jellyfin/music-cache';
import {
  fetchArtistDetail,
  fetchInstantMix,
  musicQueryKeys,
  toggleMusicFavorite
} from '@/lib/jellyfin/music-queries';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';

export default function ArtistDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <AuthGuard>
      <ArtistDetailContent key={id} artistId={id} />
    </AuthGuard>
  );
}

function ArtistDetailContent({ artistId }: { artistId: string }) {
  const queryClient = useQueryClient();
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const playQueue = useMusicPlayerStore((s) => s.playQueue);
  const playMix = useMusicPlayerStore((s) => s.playMix);
  const setShuffle = useMusicPlayerStore((s) => s.setShuffle);

  const popularTrackListId = useId();
  const [showAllTracks, setShowAllTracks] = useState(false);
  const [favOverride, setFavOverride] = useState<{
    id: string;
    base: boolean;
    value: boolean;
  } | null>(null);
  const [favBusy, setFavBusy] = useState(false);
  const favBusyRef = useRef(false);

  const userId = session?.user.Id;

  const artistQuery = useQuery({
    queryKey: musicQueryKeys.artist(server?.url, userId, artistId),
    enabled: Boolean(api && userId && artistId),
    queryFn: ({ signal }) => fetchArtistDetail(api!, userId!, artistId, signal),
    placeholderData: getCachedArtistPreview(queryClient, server?.url, userId, artistId)
  });

  if (artistQuery.isLoading) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/music" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to Music</span>
          </Link>
          <MusicSubnav />
        </div>
        <Skeleton className="h-56 w-full rounded-[var(--radius-panel)]" />
        <Skeleton className="h-80 w-full rounded-[var(--radius-panel)]" />
      </div>
    );
  }

  const data = artistQuery.data;
  if (!data) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-4">
        <Link href="/music" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Music</span>
        </Link>
        <p className="text-text-muted">Artist not found.</p>
      </div>
    );
  }

  const { artist, topTracks, albums, similarArtists } = data;
  const art = getItemImageUrl(server?.url, session?.accessToken, artist, undefined, { maxWidth: 960 });
  const visibleTracks = showAllTracks ? topTracks : topTracks.slice(0, 8);
  const baseFav = Boolean(artist.UserData?.IsFavorite);
  const isFav =
    favOverride && favOverride.id === (artist.Id ?? '') && favOverride.base === baseFav
      ? favOverride.value
      : baseFav;

  const handleToggleFav = async () => {
    if (!api || !userId || !artist.Id || favBusyRef.current) return;
    const targetId = artist.Id;
    const nextVal = !isFav;
    favBusyRef.current = true;
    setFavBusy(true);
    setFavOverride({ id: targetId, base: baseFav, value: nextVal });
    try {
      await toggleMusicFavorite(api, userId, targetId, nextVal);
      void queryClient.invalidateQueries({ queryKey: musicQueryKeys.all });
      notify(nextVal ? `Saved "${artist.Name}" to Favorite Artists` : 'Removed artist from Favorites', {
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
    const itemId = artist.Id;
    if (!api || !userId || !itemId) return;
    try {
      const result = await playMix(() => fetchInstantMix(api, userId, itemId));
      if (result === 'superseded') return;
      if (result === 'empty') {
        notify('No tracks available for Artist Radio.');
        return;
      }
      notify(`Started ${artist.Name} Radio`, { tone: 'info', persistent: false });
    } catch {
      notify('Unable to start artist radio right now.', { tone: 'error', persistent: false });
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-10">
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
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="size-36 sm:size-44 shrink-0 overflow-hidden rounded-full border border-white/15 bg-surface shadow-[var(--shadow-obsidian-focus)]">
            {art.url ? (
              <JellyfinImage
                src={art.url}
                srcSet={art.srcSet}
                sizes="(max-width: 640px) 192px, 224px"
                blurhash={art.blurhash}
                alt={artist.Name ?? 'Artist portrait'}
                fallbackLabel={artist.Name?.slice(0, 2) ?? '♪'}
                priority
                className="size-full"
              />
            ) : (
              <div className="flex size-full items-center justify-center bg-gradient-to-br from-white/10 to-accent/15 text-text-secondary">
                <User className="size-12" aria-hidden="true" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Artist</Badge>
              {(artist.Genres ?? []).slice(0, 3).map((genre) => (
                <Link key={genre} href={`/music/genre/${encodeURIComponent(genre)}`}>
                  <Badge className="hover:border-accent/50 hover:text-accent">{genre}</Badge>
                </Link>
              ))}
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
              {artist.Name ?? 'Unknown Artist'}
            </h1>

            <MusicOverview label="Biography" text={artist.Overview} />

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                disabled={topTracks.length === 0}
                onClick={() => {
                  setShuffle(false);
                  playQueue(topTracks, 0);
                }}
              >
                <Play className="size-4" fill="currentColor" aria-hidden="true" />
                <span>Play Popular</span>
              </Button>
              <Button
                variant="glass"
                disabled={topTracks.length === 0}
                onClick={() => {
                  setShuffle(true);
                  playQueue(topTracks, Math.floor(Math.random() * topTracks.length));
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
              <Button variant="ghost" onClick={() => void handleInstantMix()}>
                <Radio className="size-4" aria-hidden="true" />
                <span>Artist Radio</span>
              </Button>
            </div>
          </div>
        </div>
      </LiquidGlassSurface>

      {topTracks.length > 0 ? (
        <section aria-label="Popular Tracks" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-text-primary">Popular Songs</h2>
            {topTracks.length > 8 ? (
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showAllTracks}
                aria-controls={popularTrackListId}
                onClick={() => setShowAllTracks((visible) => !visible)}
              >
                {showAllTracks ? 'Show Less' : `See All (${topTracks.length})`}
              </Button>
            ) : null}
          </div>
          <LiquidGlassSurface
            id={popularTrackListId}
            tier="subtle"
            glassQuality={glassQuality}
            className="rounded-[var(--radius-panel)] p-2 sm:p-3 space-y-1"
          >
            {visibleTracks.map((track, idx) => (
              <TrackRow key={track.Id ?? idx} track={track} index={idx} queueContext={topTracks} />
            ))}
          </LiquidGlassSurface>
        </section>
      ) : null}

      {albums.length > 0 ? (
        <section aria-label="Albums" className="space-y-4">
          <h2 className="text-xl font-bold text-text-primary">Albums</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {albums.map((album) => (
              <MusicAlbumCard key={album.Id} album={album} />
            ))}
          </div>
        </section>
      ) : null}

      {similarArtists.length > 0 ? (
        <section aria-label="Related Artists" className="space-y-4">
          <h2 className="text-xl font-bold text-text-primary">Related Artists</h2>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {similarArtists.map((sim) => (
              <MusicArtistCard key={sim.Id} artist={sim} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

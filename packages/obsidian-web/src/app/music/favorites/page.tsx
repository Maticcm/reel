'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Heart, Play, Shuffle } from 'lucide-react';
import { AuthGuard } from '@/components/auth/auth-guard';
import { MusicAlbumCard, MusicArtistCard } from '@/components/music/music-cards';
import { MusicSubnav } from '@/components/music/music-subnav';
import { TrackRow } from '@/components/music/track-row';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchMusicFavorites, musicQueryKeys } from '@/lib/jellyfin/music-queries';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { cn } from '@/lib/utils';

type FavTab = 'all' | 'tracks' | 'albums' | 'artists';

export default function MusicFavoritesPage() {
  return (
    <AuthGuard>
      <MusicFavoritesContent />
    </AuthGuard>
  );
}

function MusicFavoritesContent() {
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const playQueue = useMusicPlayerStore((s) => s.playQueue);
  const setShuffle = useMusicPlayerStore((s) => s.setShuffle);
  const [tab, setTab] = useState<FavTab>('all');

  const userId = session?.user.Id;

  const favQuery = useQuery({
    queryKey: musicQueryKeys.favorites(server?.url, userId),
    enabled: Boolean(api && userId),
    queryFn: ({ signal }) => fetchMusicFavorites(api!, userId!, signal)
  });

  const data = favQuery.data;
  const totalCount =
    (data?.tracks.length ?? 0) + (data?.albums.length ?? 0) + (data?.artists.length ?? 0);
  const visibleCount =
    tab === 'all'
      ? totalCount
      : tab === 'tracks'
        ? (data?.tracks.length ?? 0)
        : tab === 'albums'
          ? (data?.albums.length ?? 0)
          : (data?.artists.length ?? 0);
  const emptyHeading =
    tab === 'tracks'
      ? 'No favorite songs yet'
      : tab === 'albums'
        ? 'No favorite albums yet'
        : tab === 'artists'
          ? 'No favorite artists yet'
          : 'No favorite songs, albums, or artists yet';

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/music"
          className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Music</span>
        </Link>
        <MusicSubnav />
      </div>

      <LiquidGlassSurface
        tier="medium"
        glassQuality={glassQuality}
        className="rounded-[var(--radius-panel)] p-6 sm:p-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-error">
            <Heart className="size-3.5" fill="currentColor" aria-hidden="true" />
            <span>Favorites</span>
          </p>
          <h1 className="mt-1 text-3xl font-bold text-text-primary sm:text-4xl">Saved Music</h1>
          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                ['all', `All (${totalCount})`],
                ['tracks', `Songs (${data?.tracks.length ?? 0})`],
                ['albums', `Albums (${data?.albums.length ?? 0})`],
                ['artists', `Artists (${data?.artists.length ?? 0})`]
              ] as Array<[FavTab, string]>
            ).map(([id, label]) => (
              <Button
                variant="bare"
                size="custom"
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  'rounded-full border px-3.5 py-1 text-xs font-medium cursor-pointer transition-colors',
                  tab === id
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-white/12 bg-white/[0.04] text-text-secondary hover:text-text-primary'
                )}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        {data && data.tracks.length > 0 ? (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                setShuffle(false);
                playQueue(data.tracks, 0);
              }}
            >
              <Play className="size-4" fill="currentColor" aria-hidden="true" />
              <span>Play Favorites</span>
            </Button>
            <Button
              variant="glass"
              size="sm"
              onClick={() => {
                setShuffle(true);
                playQueue(data.tracks, Math.floor(Math.random() * data.tracks.length));
              }}
            >
              <Shuffle className="size-4" aria-hidden="true" />
              <span>Shuffle</span>
            </Button>
          </div>
        ) : null}
      </LiquidGlassSurface>

      {favQuery.isLoading ? (
        <Skeleton className="h-64 w-full rounded-[var(--radius-panel)]" />
      ) : favQuery.isError && !favQuery.isFetching ? (
        <LiquidGlassSurface
          tier="subtle"
          glassQuality={glassQuality}
          role="alert"
          className="rounded-[var(--radius-panel)] border border-error/35 p-8 text-center space-y-3"
        >
          <p className="text-base font-medium text-error">Unable to load your saved music</p>
          <p className="text-sm text-text-muted">
            {favQuery.error instanceof Error
              ? favQuery.error.message
              : 'Check your Jellyfin connection and try again.'}
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={() => void favQuery.refetch()}>
            Retry
          </Button>
        </LiquidGlassSurface>
      ) : null}

      {!favQuery.isLoading && !favQuery.isError && visibleCount === 0 ? (
        <LiquidGlassSurface
          tier="subtle"
          glassQuality={glassQuality}
          className="rounded-[var(--radius-panel)] p-8 text-center"
        >
          <p className="text-base font-medium text-text-primary">
            {emptyHeading}
          </p>
          <p className="mt-1 text-sm text-text-muted">
            Click the heart icon on any track, album, or artist to build your collection.
          </p>
        </LiquidGlassSurface>
      ) : null}

      {data && (tab === 'all' || tab === 'tracks') && data.tracks.length > 0 ? (
        <section aria-label="Favorite Songs" className="space-y-3">
          <h2 className="text-xl font-bold text-text-primary">Favorite Songs</h2>
          <LiquidGlassSurface
            tier="subtle"
            glassQuality={glassQuality}
            className="rounded-[var(--radius-panel)] p-2 sm:p-3 space-y-1"
          >
            {data.tracks.map((track, idx) => (
              <TrackRow
                key={track.Id ?? idx}
                track={track}
                index={idx}
                queueContext={data.tracks}
              />
            ))}
          </LiquidGlassSurface>
        </section>
      ) : null}

      {data && (tab === 'all' || tab === 'albums') && data.albums.length > 0 ? (
        <section aria-label="Favorite Albums" className="space-y-4">
          <h2 className="text-xl font-bold text-text-primary">Favorite Albums</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {data.albums.map((album) => (
              <MusicAlbumCard key={album.Id} album={album} />
            ))}
          </div>
        </section>
      ) : null}

      {data && (tab === 'all' || tab === 'artists') && data.artists.length > 0 ? (
        <section aria-label="Favorite Artists" className="space-y-4">
          <h2 className="text-xl font-bold text-text-primary">Favorite Artists</h2>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {data.artists.map((artist) => (
              <MusicArtistCard key={artist.Id} artist={artist} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

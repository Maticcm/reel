'use client';

import Link from 'next/link';
import { CancelledError, isCancelledError, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Disc3, ListMusic, Music2, Play, RefreshCw, Shuffle, Sparkles } from 'lucide-react';
import { AuthGuard } from '@/components/auth/auth-guard';
import { ReelCompactLoader } from '@/components/brand/reel-loader';
import {
  MusicAlbumCard,
  MusicArtistCard,
  MusicPlaylistCard,
  MusicTrackCard
} from '@/components/music/music-cards';
import { MusicSubnav } from '@/components/music/music-subnav';
import { TrackRow } from '@/components/music/track-row';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchMusicHome, musicQueryKeys } from '@/lib/jellyfin/music-queries';
import { fetchOrbitMusicHome, orbitQueryKeys } from '@/orbit/client/orbit-client';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';

export default function MusicHomePage() {
  return (
    <AuthGuard>
      <MusicHomeContent />
    </AuthGuard>
  );
}

function MusicHomeContent() {
  const queryClient = useQueryClient();
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const playQueue = useMusicPlayerStore((s) => s.playQueue);
  const setShuffle = useMusicPlayerStore((s) => s.setShuffle);

  const userId = session?.user.Id;

  const homeQuery = useQuery({
    queryKey: musicQueryKeys.home(server?.url, userId),
    enabled: Boolean(api && userId),
    queryFn: ({ signal }) => fetchMusicHome(api!, userId!, signal),
    staleTime: 2 * 60_000
  });

  const orbitMusicKey = orbitQueryKeys.musicHome(server?.url, userId);
  const orbitMusicQuery = useQuery({
    queryKey: orbitMusicKey,
    enabled: Boolean(server?.url && userId),
    queryFn: ({ signal }) => fetchOrbitMusicHome(false, signal),
    staleTime: 2 * 60_000,
    retry: 1
  });

  const refreshPicks = useMutation({
    mutationKey: [...orbitMusicKey, 'refresh'],
    mutationFn: async ({ serverUrl, userId }: { serverUrl: string; userId: string }) => {
      const auth = useAuthStore.getState();
      if (auth.getActiveServer()?.url !== serverUrl || auth.getActiveSession()?.user.Id !== userId) {
        throw new CancelledError();
      }
      return fetchOrbitMusicHome(true);
    },
    retry: (count, error) => !isCancelledError(error) && count < 1,
    onSuccess: async (picks, { serverUrl, userId }) => {
      const queryKey = orbitQueryKeys.musicHome(serverUrl, userId);
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData(queryKey, picks);
    }
  });

  const home = homeQuery.data;
  const orbitShelves = (orbitMusicQuery.data?.shelves ?? []).filter((s) => s.items.length > 0);
  const allMixTracks = home?.frequentTracks.length
    ? home.frequentTracks
    : (orbitShelves.flatMap((s) => s.items).filter((e) => e.kind === 'Audio').map((e) => e.item));

  const isEmpty =
    !homeQuery.isLoading &&
    !orbitMusicQuery.isLoading &&
    (home?.recentAlbums.length ?? 0) === 0 &&
    (home?.frequentTracks.length ?? 0) === 0 &&
    orbitShelves.length === 0;

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-10">
      <LiquidGlassSurface
        tier="medium"
        glassQuality={glassQuality}
        className="rounded-[var(--radius-panel)] p-6 sm:p-8"
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/12 px-3 py-1 text-xs font-semibold text-accent">
              <Music2 className="size-3.5" aria-hidden="true" />
              <span>Reel Music</span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
              Listen Now
            </h1>
            <p className="max-w-2xl text-sm text-text-secondary">
              Hi-res personal discovery powered by your Jellyfin music library and ORBIT&apos;s
              isolated acoustic taste engine.
            </p>
            <MusicSubnav />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {allMixTracks.length > 0 ? (
              <>
                <Button
                  size="sm"
                  onClick={() => {
                    setShuffle(false);
                    playQueue(allMixTracks, 0);
                  }}
                >
                  <Play className="size-4" fill="currentColor" aria-hidden="true" />
                  <span>Play Mix</span>
                </Button>
                <Button
                  variant="glass"
                  size="sm"
                  onClick={() => {
                    setShuffle(true);
                    const start = Math.floor(Math.random() * allMixTracks.length);
                    playQueue(allMixTracks, start);
                  }}
                >
                  <Shuffle className="size-4" aria-hidden="true" />
                  <span>Shuffle All</span>
                </Button>
              </>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              loading={orbitMusicQuery.isFetching || refreshPicks.isPending}
              onClick={() => {
                if (server?.url && userId) refreshPicks.mutate({ serverUrl: server.url, userId });
              }}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Refresh Picks</span>
            </Button>
          </div>
        </div>
        {orbitMusicQuery.isError || refreshPicks.isError ? (
          <ReelCompactLoader
            layout="inline"
            className="mt-4"
            error={orbitShelves.length > 0
              ? 'Unable to refresh music picks. Showing your previous picks.'
              : 'Unable to load music picks. Use Refresh Picks to try again.'}
          />
        ) : null}
      </LiquidGlassSurface>

      {homeQuery.isError && !home ? (
        <ReelCompactLoader
          error="Unable to load your Jellyfin music library. Check your connection and retry."
          onRetry={() => void homeQuery.refetch()}
        />
      ) : null}

      {isEmpty ? (
        <LiquidGlassSurface tier="subtle" glassQuality={glassQuality} className="rounded-[var(--radius-panel)] p-8 text-center">
          <Disc3 className="mx-auto size-10 text-text-muted" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-text-primary">
            No accessible music found in this Jellyfin account
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-text-muted">
            Add a Music library in Jellyfin or grant this user access to an existing music folder to
            unlock personalized mixes, albums, and playlists.
          </p>
          <div className="mt-5 flex justify-center">
            <Button asChild variant="glass" size="sm">
              <Link href="/">Back to Home</Link>
            </Button>
          </div>
        </LiquidGlassSurface>
      ) : null}

      {/* Genre Discovery Chips */}
      {home && home.genres.length > 0 ? (
        <section aria-label="Browse Music Genres" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-text-primary">Browse Genres</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {home.genres.map((genre) => (
              <Link
                key={genre}
                href={`/music/genre/${encodeURIComponent(genre)}`}
                className="rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent/50 hover:bg-accent/12 hover:text-text-primary"
              >
                {genre}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* ORBIT Music Personalized Shelves */}
      {orbitMusicQuery.isLoading ? (
        <div className="space-y-5">
          <ReelCompactLoader
            layout="inline"
            size="sm"
            active
            delayMs={200}
            label="Personalizing your music shelves…"
          />
          <Skeleton className="h-6 w-52" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="aspect-square w-full rounded-[var(--radius-panel)]" />
            ))}
          </div>
        </div>
      ) : (
        orbitShelves.map((shelf) => {
          const trackEntries = shelf.items.filter((e) => e.kind === 'Audio');
          const trackContext = trackEntries.map((e) => e.item);
          return (
            <section
              key={shelf.id}
              data-testid={`orbit-music-shelf-${shelf.id}`}
              aria-label={shelf.title}
              className="space-y-4"
            >
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <h2 className="flex items-center gap-2 text-xl font-bold text-text-primary">
                    <Sparkles className="size-4 text-accent" aria-hidden="true" />
                    <span>{shelf.title}</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-text-muted">{shelf.subtitle}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {shelf.items.slice(0, 12).map((entry) => {
                  const id = entry.item.Id ?? '';
                  if (entry.kind === 'MusicArtist') {
                    return <MusicArtistCard key={id} artist={entry.item} reason={entry.reason} />;
                  }
                  if (entry.kind === 'MusicAlbum') {
                    return (
                      <MusicAlbumCard
                        key={id}
                        album={entry.item}
                        reason={entry.reason}
                        userFeedback={entry.userFeedback}
                        onFeedbackChange={() => void orbitMusicQuery.refetch()}
                      />
                    );
                  }
                  const tIdx = trackContext.findIndex((t) => t.Id === id);
                  return (
                    <MusicTrackCard
                      key={id}
                      track={entry.item}
                      queueContext={trackContext}
                      index={tIdx >= 0 ? tIdx : 0}
                      reason={entry.reason}
                    />
                  );
                })}
              </div>
            </section>
          );
        })
      )}

      {/* Recent Albums */}
      {home && home.recentAlbums.length > 0 ? (
        <section aria-label="Albums in Your Library" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-text-primary">Albums</h2>
            <span className="text-xs text-text-muted">{home.totalAlbumCount} albums</span>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {home.recentAlbums.slice(0, 12).map((album) => (
              <MusicAlbumCard key={album.Id} album={album} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Top Songs / Quick Queue */}
      {home && home.frequentTracks.length > 0 ? (
        <section aria-label="Songs for Quick Listening" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-text-primary">Quick Picks</h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => playQueue(home.frequentTracks, 0)}
            >
              Play All
            </Button>
          </div>
          <LiquidGlassSurface tier="subtle" glassQuality={glassQuality} className="rounded-[var(--radius-panel)] p-2 sm:p-3 space-y-1">
            {home.frequentTracks.slice(0, 10).map((track, idx) => (
              <TrackRow
                key={track.Id ?? idx}
                track={track}
                index={idx}
                queueContext={home.frequentTracks}
              />
            ))}
          </LiquidGlassSurface>
        </section>
      ) : null}

      {/* Artists */}
      {home && home.artists.length > 0 ? (
        <section aria-label="Artists" className="space-y-4">
          <h2 className="text-xl font-bold text-text-primary">Artists</h2>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {home.artists.slice(0, 16).map((artist) => (
              <MusicArtistCard key={artist.Id} artist={artist} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Playlists */}
      {home ? (
        <section aria-label="Music Playlists" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xl font-bold text-text-primary">
              <ListMusic className="size-4 text-accent" aria-hidden="true" />
              <span>Your Playlists</span>
            </h2>
            <Button asChild variant="glass" size="sm">
              <Link href="/music/playlists">Manage Playlists</Link>
            </Button>
          </div>
          {home.playlists.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {home.playlists.map((pl) => (
                <MusicPlaylistCard key={pl.Id} playlist={pl} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-text-muted">
              No audio playlists created yet. Use any track menu or{' '}
              <Link href="/music/playlists" className="text-accent hover:underline">
                Playlists
              </Link>{' '}
              to create your first collection.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}

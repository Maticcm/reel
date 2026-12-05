'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Play, Shuffle } from 'lucide-react';
import { AuthGuard } from '@/components/auth/auth-guard';
import { MusicAlbumCard } from '@/components/music/music-cards';
import { MusicSubnav } from '@/components/music/music-subnav';
import { TrackRow } from '@/components/music/track-row';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchMusicGenreDetail, musicQueryKeys } from '@/lib/jellyfin/music-queries';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';

function safeDecodeGenre(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export default function MusicGenrePage({
  params
}: {
  params: Promise<{ name: string }>;
}) {
  const { name } = use(params);
  const genreName = safeDecodeGenre(name);

  return (
    <AuthGuard>
      <MusicGenreContent key={genreName} genreName={genreName} />
    </AuthGuard>
  );
}

function MusicGenreContent({ genreName }: { genreName: string }) {
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const playQueue = useMusicPlayerStore((s) => s.playQueue);
  const setShuffle = useMusicPlayerStore((s) => s.setShuffle);

  const userId = session?.user.Id;

  const genreQuery = useQuery({
    queryKey: musicQueryKeys.genre(server?.url, userId, genreName),
    enabled: Boolean(api && userId && genreName),
    queryFn: ({ signal }) => fetchMusicGenreDetail(api!, userId!, genreName, signal)
  });

  const data = genreQuery.data;
  const failedCategory = !genreQuery.isError ? data?.failedCategory : null;

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-8">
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
        className="rounded-[var(--radius-panel)] p-6 sm:p-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">Music Genre</p>
          <h1 className="mt-1 text-3xl font-bold text-text-primary sm:text-4xl">{genreName}</h1>
        </div>
        {data && data.tracks.length > 0 ? (
          <div className="flex items-center gap-2.5">
            <Button
              size="sm"
              onClick={() => {
                setShuffle(false);
                playQueue(data.tracks, 0);
              }}
            >
              <Play className="size-4" fill="currentColor" aria-hidden="true" />
              <span>Play Genre</span>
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

      {genreQuery.isLoading ? (
        <Skeleton className="h-64 w-full rounded-[var(--radius-panel)]" />
      ) : null}

      {genreQuery.isError || failedCategory ? (
        <LiquidGlassSurface
          tier="subtle"
          glassQuality={glassQuality}
          role="alert"
          className="rounded-[var(--radius-panel)] border border-error/30 p-6 sm:p-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-text-primary">
              {failedCategory ? 'Some genre results are unavailable' : <>Unable to load {genreName}</>}
            </h2>
            <p className="text-sm text-text-secondary">
              {failedCategory ? (
                <>Could not load {failedCategory}.</>
              ) : genreQuery.error instanceof Error ? (
                genreQuery.error.message
              ) : (
                'Unable to load this music genre right now.'
              )}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={genreQuery.isFetching}
            onClick={() => void genreQuery.refetch()}
          >
            Retry
          </Button>
        </LiquidGlassSurface>
      ) : null}

      {!genreQuery.isLoading &&
      !genreQuery.isError &&
      !failedCategory &&
      data &&
      data.albums.length === 0 &&
      data.tracks.length === 0 ? (
        <LiquidGlassSurface
          tier="subtle"
          glassQuality={glassQuality}
          className="rounded-[var(--radius-panel)] p-6 sm:p-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-text-primary">
              No albums or songs found in this genre.
            </h2>
            <p className="text-sm text-text-secondary">
              Nothing in your music library matches &ldquo;{genreName}&rdquo; yet.
            </p>
          </div>
          <Link
            href="/music"
            className="inline-flex h-9 items-center justify-center rounded-[var(--radius-button)] border border-white/15 bg-white/8 px-4 text-xs font-medium text-text-primary hover:bg-white/15"
          >
            Browse Music
          </Link>
        </LiquidGlassSurface>
      ) : null}

      {data && data.albums.length > 0 ? (
        <section aria-label="Albums" className="space-y-4">
          <h2 className="text-xl font-bold text-text-primary">Albums</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {data.albums.map((album) => (
              <MusicAlbumCard key={album.Id} album={album} />
            ))}
          </div>
        </section>
      ) : null}

      {data && data.tracks.length > 0 ? (
        <section aria-label="Songs" className="space-y-3">
          <h2 className="text-xl font-bold text-text-primary">Songs</h2>
          <LiquidGlassSurface tier="subtle" glassQuality={glassQuality} className="rounded-[var(--radius-panel)] p-2 sm:p-3 space-y-1">
            {data.tracks.map((track, idx) => (
              <TrackRow key={track.Id ?? idx} track={track} index={idx} queueContext={data.tracks} />
            ))}
          </LiquidGlassSurface>
        </section>
      ) : null}
    </div>
  );
}

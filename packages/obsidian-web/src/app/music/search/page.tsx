'use client';

import { Button } from '@/components/ui/button';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Search, X } from 'lucide-react';
import { AuthGuard } from '@/components/auth/auth-guard';
import { MusicAlbumCard, MusicArtistCard, MusicPlaylistCard } from '@/components/music/music-cards';
import { MusicSubnav } from '@/components/music/music-subnav';
import { TrackRow } from '@/components/music/track-row';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchMusicSearch, musicQueryKeys } from '@/lib/jellyfin/music-queries';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useNavStateStore } from '@/store/nav-state-store';
import { usePreferencesStore } from '@/store/preferences-store';

export default function MusicSearchPage() {
  return (
    <AuthGuard>
      <Suspense fallback={null}>
        <MusicSearchRouteParams />
      </Suspense>
    </AuthGuard>
  );
}

function MusicSearchRouteParams() {
  const searchParams = useSearchParams();
  const initialParam = searchParams.get('q') ?? '';
  return <MusicSearchContent initialParam={initialParam} />;
}

function MusicSearchContent({ initialParam }: { initialParam: string }) {
  const storedQuery = useNavStateStore((s) => s.musicSearchQuery);
  const setMusicSearchQuery = useNavStateStore((s) => s.setMusicSearchQuery);
  const initial = initialParam || storedQuery;
  const [rawQuery, setRawQuery] = useState(initial);
  const [debounced, setDebounced] = useState(initial.trim());

  const [lastParam, setLastParam] = useState(initialParam);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLElement>(null);

  if (initialParam !== lastParam) {
    setLastParam(initialParam);
    setRawQuery(initial);
    setDebounced(initial.trim());
  }

  const clearSearch = () => {
    setRawQuery('');
    setDebounced('');
    setMusicSearchQuery('');
    const url = new URL(window.location.href);
    if (url.searchParams.has('q')) {
      url.searchParams.delete('q');
      window.history.replaceState(null, '', url);
    }
    inputRef.current?.focus({ preventScroll: true });
  };

  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const userId = session?.user.Id;

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(rawQuery.trim()), 220);
    return () => window.clearTimeout(t);
  }, [rawQuery]);

  const searchQuery = useQuery({
    queryKey: musicQueryKeys.search(server?.url, userId, debounced),
    enabled: Boolean(api && userId && debounced.length >= 1),
    placeholderData: debounced.length >= 1 ? keepPreviousData : undefined,
    queryFn: ({ signal }) => fetchMusicSearch(api!, userId!, debounced, signal)
  });

  const data = debounced.length >= 1 && !searchQuery.isError ? searchQuery.data : undefined;
  const failedCategories = searchQuery.isPlaceholderData ? [] : data?.failedCategories ?? [];
  const hasPartialFailure = failedCategories.length > 0;
  const showSearchError = debounced && searchQuery.isError && !searchQuery.isFetching;
  const hasResults =
    (data?.tracks.length ?? 0) > 0 ||
    (data?.albums.length ?? 0) > 0 ||
    (data?.artists.length ?? 0) > 0 ||
    (data?.playlists.length ?? 0) > 0;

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
        className="rounded-[var(--radius-panel)] p-6 sm:p-8 space-y-4"
      >
        <h1 className="text-2xl font-bold text-text-primary sm:text-3xl">Search Music</h1>
        <div className="relative max-w-xl">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <Input
            ref={inputRef}
            value={rawQuery}
            onChange={(event) => {
              const query = event.target.value;
              if (!query) {
                clearSearch();
                return;
              }
              setRawQuery(query);
              setMusicSearchQuery(query);
            }}
            placeholder="Search songs, albums, artists, playlists…"
            aria-label="Search music library"
            className="pl-10 pr-10"
          />
          {rawQuery ? (
            <Button
              variant="bare"
              size="custom"
              type="button"
              aria-label="Clear music search"
              onClick={clearSearch}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-text-muted hover:text-text-primary cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </LiquidGlassSurface>

      {debounced ? (
        <section
          ref={resultsRef}
          aria-label="Music search results"
          aria-busy={searchQuery.isFetching}
          tabIndex={-1}
          className="space-y-8 rounded-[var(--radius-panel)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          {searchQuery.isLoading ? (
            <Skeleton className="h-64 w-full rounded-[var(--radius-panel)]" />
          ) : null}

          {showSearchError || hasPartialFailure ? (
            <LiquidGlassSurface
              tier="subtle"
              glassQuality={glassQuality}
              role="alert"
              className="rounded-[var(--radius-panel)] border border-error/35 p-8 text-center space-y-3"
            >
              <p className="text-base font-medium text-error">
                {hasPartialFailure ? 'Some music results are unavailable' : 'Unable to search your music library'}
              </p>
              <p className="text-sm text-text-muted">
                {hasPartialFailure ? (
                  <>Could not load {failedCategories.join(', ')}.</>
                ) : searchQuery.error instanceof Error ? (
                  searchQuery.error.message
                ) : (
                  'Check your Jellyfin connection and try again.'
                )}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={searchQuery.isFetching}
                onClick={() => {
                  resultsRef.current?.focus({ preventScroll: true });
                  void searchQuery.refetch();
                }}
              >
                Retry
              </Button>
            </LiquidGlassSurface>
          ) : null}

          {debounced && !searchQuery.isLoading && !searchQuery.isError && !searchQuery.isPlaceholderData && !hasPartialFailure && !hasResults ? (
            <LiquidGlassSurface
              tier="subtle"
              glassQuality={glassQuality}
              className="rounded-[var(--radius-panel)] p-8 text-center"
            >
              <p className="text-base font-medium text-text-primary [overflow-wrap:anywhere]">
                No music matches &ldquo;{debounced}&rdquo;
              </p>
              <p className="mt-1 text-sm text-text-muted">
                Try another track title, artist, or album name.
              </p>
            </LiquidGlassSurface>
          ) : null}

          {data && data.tracks.length > 0 ? (
            <section aria-label="Songs" className="space-y-3">
              <h2 className="text-xl font-bold text-text-primary">Songs</h2>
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

          {data && data.artists.length > 0 ? (
            <section aria-label="Artists" className="space-y-4">
              <h2 className="text-xl font-bold text-text-primary">Artists</h2>
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                {data.artists.map((artist) => (
                  <MusicArtistCard key={artist.Id} artist={artist} />
                ))}
              </div>
            </section>
          ) : null}

          {data && data.playlists.length > 0 ? (
            <section aria-label="Playlists" className="space-y-4">
              <h2 className="text-xl font-bold text-text-primary">Playlists</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {data.playlists.map((pl) => (
                  <MusicPlaylistCard key={pl.Id} playlist={pl} />
                ))}
              </div>
            </section>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

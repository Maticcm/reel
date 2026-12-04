import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImageType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import {
  getCachedAlbumPreview,
  getCachedArtistPreview,
  getCachedExternalPreview,
  getCachedPlaylistPreview
} from '@/lib/jellyfin/music-cache';
import { musicQueryKeys } from '@/lib/jellyfin/music-queries';
import { canPrefetchData, clearPrefetchHistory } from '@/lib/navigation/prefetch';
import { isRouteReturnPath, routeLocationKey } from '@/lib/navigation/route-location';
import { orbitQueryKeys } from '@/orbit/client/orbit-client';
import { useNavStateStore } from '@/store/nav-state-store';

afterEach(() => {
  useNavStateStore.getState().resetNavigationState();
  clearPrefetchHistory();
  vi.unstubAllGlobals();
});

describe('Seamless navigation store, cache previews & prefetch guards', () => {
  it('only resumes internal protected routes and normalizes query history keys', () => {
    expect(isRouteReturnPath('/item/film?version=theatrical#details')).toBe(true);
    expect(isRouteReturnPath('/login')).toBe(false);
    expect(isRouteReturnPath('https://example.test/movies')).toBe(false);
    expect(isRouteReturnPath('//example.test/movies')).toBe(false);
    expect(routeLocationKey('/search', '?q=Night%20Crossing')).toBe('/search?q=Night+Crossing');
  });

  it('persists scroll positions (capped at 50), browse filters, and resets cleanly on sign-out', () => {
    const store = useNavStateStore.getState();

    for (let i = 0; i < 60; i += 1) {
      store.saveScrollPosition(`/route-${i}`, i * 100);
    }

    const afterCap = useNavStateStore.getState();
    expect(afterCap.scrollOrder.length).toBe(50);
    expect(afterCap.getScrollPosition('/route-0')).toBeNull();
    expect(afterCap.getScrollPosition('/route-59')).toBe(5900);

    afterCap.setBrowseState('Movie', { sortId: 'az', selectedGenre: 'Sci-Fi', only4K: true });
    expect(useNavStateStore.getState().getBrowseState('Movie')).toMatchObject({
      sortId: 'az',
      selectedGenre: 'Sci-Fi',
      only4K: true
    });

    afterCap.setSearchState({ query: 'Interstellar', typeTab: 'Movie' });
    afterCap.setMusicSearchQuery('ambient');
    afterCap.setCommandSearchQuery('blade runner');
    expect(useNavStateStore.getState().searchState).toEqual({
      query: 'Interstellar',
      typeTab: 'Movie'
    });

    afterCap.resetNavigationState();
    const reset = useNavStateStore.getState();
    expect(reset.scrollOrder).toEqual([]);
    expect(reset.browseStates).toEqual({});
    expect(reset.searchState).toEqual({ query: '', typeTab: 'all' });
    expect(reset.musicSearchQuery).toBe('');
    expect(reset.commandSearchQuery).toBe('');
  });

  it('respects NetworkInformation Save-Data and slow 2G connections when gating prefetch', () => {
    vi.stubGlobal('navigator', { connection: { saveData: false, effectiveType: '4g' } });
    expect(canPrefetchData()).toBe(true);

    vi.stubGlobal('navigator', { connection: { saveData: true, effectiveType: '4g' } });
    expect(canPrefetchData()).toBe(false);

    vi.stubGlobal('navigator', { connection: { saveData: false, effectiveType: '2g' } });
    expect(canPrefetchData()).toBe(false);
  });

  it('hydrates instant hero previews for albums, artists, playlists, and external titles from warm cache', () => {
    const client = new QueryClient();
    const serverUrl = 'https://jf.local';
    const userId = 'u-1';

    const album: BaseItemDto = { Id: 'alb-1', Name: 'Mezzanine', AlbumArtist: 'Massive Attack' };
    const artist: BaseItemDto = { Id: 'art-1', Name: 'Massive Attack' };
    const playlist: BaseItemDto = { Id: 'pl-1', Name: 'Night Drive', ChildCount: 12 };

    client.setQueryData(musicQueryKeys.home(serverUrl, userId), {
      musicLibraryId: 'lib-m',
      recentAlbums: [album],
      frequentTracks: [],
      recentlyPlayedTracks: [],
      artists: [artist],
      genres: ['Trip Hop'],
      playlists: [playlist],
      totalAlbumCount: 1
    });

    client.setQueryData(orbitQueryKeys.home(serverUrl, userId), {
      modelVersion: '1',
      generatedAt: Date.now(),
      cacheHit: true,
      latencyMs: 5,
      coldStart: false,
      onboardingRecommended: false,
      confidence: {
        score: 0.9,
        tier: 'established',
        uniqueTitles: 10,
        signalStrength: 1,
        recency: 1,
        consistency: 1,
        diversity: 1,
        metadataCompleteness: 1
      },
      shelves: [],
      excludedIds: [],
      externalShelves: [
        {
          id: 'seerr_rec',
          title: 'Recommended',
          subtitle: 'Via Seerr',
          items: [
            {
              externalId: 'ext:movie:157336',
              tmdbId: 157336,
              tvdbId: null,
              mediaType: 'movie',
              title: 'Interstellar',
              overview: 'Explorers travel through a wormhole.',
              genres: ['Sci-Fi'],
              releaseYear: 2014,
              rating: 8.7,
              posterUrl: 'https://img.local/poster.jpg',
              backdropUrl: 'https://img.local/backdrop.jpg',
              availability: 'requestable',
              jellyfinItemId: null,
              position: 0,
              explanation: {
                summary: 'Sci-Fi epic',
                reasonCode: 'genre_match',
                evidenceTags: ['Sci-Fi'],
                confidenceLabel: 'high'
              }
            }
          ]
        }
      ]
    });

    expect(getCachedAlbumPreview(client, serverUrl, userId, 'alb-1')?.album.Name).toBe('Mezzanine');
    expect(getCachedArtistPreview(client, serverUrl, userId, 'art-1')?.artist.Name).toBe('Massive Attack');
    expect(getCachedPlaylistPreview(client, serverUrl, userId, 'pl-1')?.playlist.Name).toBe('Night Drive');

    const ext = getCachedExternalPreview(client, serverUrl, userId, 'movie', 157336);
    expect(ext?.title).toBe('Interstellar');
    expect(ext?.releaseYear).toBe(2014);
    expect(ImageType.Primary).toBe('Primary');
  });
});

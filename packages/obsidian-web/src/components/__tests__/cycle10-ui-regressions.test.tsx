import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedFns = vi.hoisted(() => ({
  fetchSeerrTitleDetail: vi.fn(),
  submitSeerrRequest: vi.fn(),
  fetchOrbitStatus: vi.fn(),
  fetchSeerrStatus: vi.fn(),
  fetchMusicSearch: vi.fn(),
  toggleMusicFavorite: vi.fn(),
  probeJellyfinServer: vi.fn(),
  searchParamsGet: vi.fn(() => ''),
  routerPush: vi.fn()
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockedFns.routerPush,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn()
  }),
  usePathname: () => '/music/search',
  useSearchParams: () => ({
    get: mockedFns.searchParamsGet
  })
}));

vi.mock('@/orbit/client/orbit-client', async () => {
  const actual = await vi.importActual<typeof import('@/orbit/client/orbit-client')>(
    '@/orbit/client/orbit-client'
  );
  return {
    ...actual,
    fetchSeerrTitleDetail: mockedFns.fetchSeerrTitleDetail,
    submitSeerrRequest: mockedFns.submitSeerrRequest,
    fetchOrbitStatus: mockedFns.fetchOrbitStatus,
    fetchSeerrStatus: mockedFns.fetchSeerrStatus
  };
});

vi.mock('@/lib/jellyfin/music-queries', async () => {
  const actual = await vi.importActual<typeof import('@/lib/jellyfin/music-queries')>(
    '@/lib/jellyfin/music-queries'
  );
  return {
    ...actual,
    fetchMusicSearch: mockedFns.fetchMusicSearch,
    toggleMusicFavorite: mockedFns.toggleMusicFavorite
  };
});

vi.mock('@/lib/jellyfin/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/jellyfin/client')>(
    '@/lib/jellyfin/client'
  );
  return {
    ...actual,
    probeJellyfinServer: mockedFns.probeJellyfinServer
  };
});

import MusicSearchPage from '@/app/music/search/page';
import { MusicMiniPlayer } from '@/components/music/mini-player';
import { NowPlayingOverlay } from '@/components/music/now-playing-overlay';
import { TrackRow } from '@/components/music/track-row';
import { ExternalMediaCard } from '@/components/orbit/external-media-card';
import { OrbitOnboardingDialog } from '@/components/orbit/orbit-onboarding-dialog';
import { SeerrRequestDialog } from '@/components/orbit/seerr-request-dialog';
import { IntegrationsSection } from '@/components/settings/integrations-section';
import { useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { useNavStateStore } from '@/store/nav-state-store';
import type { SeerrExternalItem } from '@/orbit/seerr/types';

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function seedAuth(serverUrl = 'https://jf-a.local', serverName = 'Server Alpha') {
  const entry = {
    id: `srv-${serverUrl}`,
    name: serverName,
    url: serverUrl,
    version: '10.10.1',
    startupWizardCompleted: true,
    quickConnectEnabled: false,
    branding: {},
    publicUsers: []
  };
  useAuthStore.setState({
    initialized: true,
    initializing: false,
    servers: [entry],
    activeServerUrl: serverUrl,
    sessions: {
      [serverUrl]: {
        accessToken: 'tok-cycle10',
        user: {
          Id: 'user-c10',
          Name: 'Cycle10Tester',
          Policy: {
            IsAdministrator: false,
            AuthenticationProviderId: 'default',
            PasswordResetProviderId: 'default'
          }
        }
      }
    }
  });
}

describe('Cycle 10 UI & state regressions (BH-37..BH-41)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    mockedFns.searchParamsGet.mockReturnValue('');
    mockedFns.fetchOrbitStatus.mockResolvedValue({
      accessibleItems: 10,
      embeddedItems: 10,
      indexedItems: 10,
      semanticProvider: 'local',
      modelVersion: '1.0',
      eventCount: 0,
      feedbackCount: 0,
      latency: { p50Ms: 5, p95Ms: 12, sampleCount: 1 },
      metrics: { clickThroughRate: 0, qualifiedDiscoveryRate: 0, catalogCoverage: 1 },
      confidence: { tier: 'cold_start', score: 0 },
      preferences: {
        personalizationEnabled: true,
        detailedTrackingEnabled: true,
        explorationRatio: 0.12,
        retentionDays: 180,
        onboardingCompleted: true,
        onboardingSkipped: false,
        favoriteGenres: [],
        seedItemIds: [],
        preferredMediaTypes: ['Movie', 'Series']
      }
    });
    mockedFns.fetchSeerrStatus.mockResolvedValue({
      enabled: false,
      healthy: false,
      externalRecsEnabled: false,
      canRequest: false
    });
    useNavStateStore.setState({ musicSearchQuery: '' });
    useMusicPlayerStore.getState().resetForSessionChange();
    seedAuth();
  });

  it('BH-37: SeerrRequestDialog renders provided TV initialSeasons immediately without spinning forever and prevents duplicate submit', async () => {
    let resolveSubmit: ((v: { availability: 'requested'; pendingApproval: boolean }) => void) | null =
      null;
    mockedFns.submitSeerrRequest.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve;
        })
    );

    const onOpenChange = vi.fn();
    renderWithQuery(
      <SeerrRequestDialog
        open
        onOpenChange={onOpenChange}
        mediaType="tv"
        tmdbId={4242}
        title="Dark Matter"
        releaseYear={2024}
        initialSeasons={[
          {
            seasonNumber: 1,
            name: 'Season 1',
            episodeCount: 9,
            airDate: null,
            posterUrl: null,
            overview: '',
            status: 'requestable'
          },
          {
            seasonNumber: 2,
            name: 'Season 2',
            episodeCount: 8,
            airDate: null,
            posterUrl: null,
            overview: '',
            status: 'available'
          }
        ]}
      />
    );

    expect(screen.queryByText(/Loading season availability from Seerr/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Season 1')).toBeInTheDocument();
    expect(mockedFns.fetchSeerrTitleDetail).not.toHaveBeenCalled();

    const submitBtn = screen.getByRole('button', { name: /Request 1 Season/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(mockedFns.submitSeerrRequest).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSubmit?.({ availability: 'requested', pendingApproval: false });
    });

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it('BH-38: MusicSearchPage drops cleared placeholder results and shows Retry error banner on failure', async () => {
    const track: BaseItemDto = { Id: 'trk-daft', Name: 'Voyager', Album: 'Discovery' };
    mockedFns.fetchMusicSearch
      .mockResolvedValueOnce({
        tracks: [track],
        albums: [],
        artists: [],
        playlists: []
      })
      .mockRejectedValueOnce(new Error('Music index offline'));

    renderWithQuery(<MusicSearchPage />);

    const input = screen.getByLabelText('Search music library');
    fireEvent.change(input, { target: { value: 'daft' } });

    await waitFor(() => {
      expect(screen.getByText('Voyager')).toBeInTheDocument();
    });

    const clearBtn = screen.getByRole('button', { name: 'Clear music search' });
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(screen.queryByText('Voyager')).not.toBeInTheDocument();
    });

    fireEvent.change(input, { target: { value: 'errorcase' } });
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to search your music library/i);
    });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('BH-39: syncs music favorite toggles across TrackRow, MusicMiniPlayer, and NowPlayingOverlay, survives Next/Previous, and rolls back on failure', async () => {
    mockedFns.toggleMusicFavorite.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('500'));

    const trackA: BaseItemDto = {
      Id: 'trk-a',
      Name: 'Track Alpha',
      Artists: ['Artist One'],
      RunTimeTicks: 180 * 10_000_000,
      UserData: { Key: 'trk-a', IsFavorite: false }
    };
    const trackB: BaseItemDto = {
      Id: 'trk-b',
      Name: 'Track Beta',
      Artists: ['Artist Two'],
      RunTimeTicks: 200 * 10_000_000,
      UserData: { Key: 'trk-b', IsFavorite: false }
    };

    const store = useMusicPlayerStore.getState();
    store.playTrack(trackA, [trackA, trackB], 0);

    renderWithQuery(
      <>
        <TrackRow track={trackA} index={0} queueContext={[trackA, trackB]} />
        <MusicMiniPlayer />
        <NowPlayingOverlay />
      </>
    );

    const miniFavBtn = screen.getByRole('button', { name: 'Save current track to Favorites' });
    fireEvent.click(miniFavBtn);

    await waitFor(() => {
      expect(mockedFns.toggleMusicFavorite).toHaveBeenCalledWith(
        expect.anything(),
        'user-c10',
        'trk-a',
        true
      );
    });

    // TrackRow immediately reflects the favorited state from MusicMiniPlayer
    expect(screen.getByRole('button', { name: 'Unfavorite Track Alpha' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Open NowPlayingOverlay and verify state
    act(() => {
      useMusicPlayerStore.getState().setNowPlayingOpen(true);
    });
    expect(screen.getByRole('button', { name: 'Remove from Favorites' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Advance to Track Beta and back to Track Alpha: favorite state persists in store
    act(() => {
      useMusicPlayerStore.getState().next(false);
    });
    expect(useMusicPlayerStore.getState().currentIndex).toBe(1);
    expect(screen.getByRole('button', { name: 'Save to Favorites' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );

    act(() => {
      useMusicPlayerStore.getState().previous();
    });
    expect(useMusicPlayerStore.getState().currentIndex).toBe(0);
    const removeFavBtn = screen.getByRole('button', { name: 'Remove from Favorites' });
    expect(removeFavBtn).toHaveAttribute('aria-pressed', 'true');

    // Second toggle fails -> rolls back cleanly to true across NowPlaying, store, MiniPlayer, and TrackRow
    fireEvent.click(removeFavBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove from Favorites' })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    });
    expect(useMusicPlayerStore.getState().queue[0]?.UserData?.IsFavorite).toBe(true);

    act(() => {
      useMusicPlayerStore.getState().setNowPlayingOpen(false);
    });
    expect(screen.getByRole('button', { name: 'Remove current track from Favorites' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Unfavorite Track Alpha' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('BH-40: ExternalMediaCard updates on upstream availability refetches and clamps downloadProgress', () => {
    const baseItem: SeerrExternalItem = {
      externalId: 'ext:movie:550',
      mediaType: 'movie',
      tmdbId: 550,
      tvdbId: null,
      title: 'Fight Club',
      overview: 'An insomniac office worker and a devil-may-care soapmaker.',
      releaseYear: 1999,
      rating: 8.4,
      genres: ['Drama', 'Thriller'],
      posterUrl: null,
      backdropUrl: null,
      availability: 'requestable',
      jellyfinItemId: null,
      downloadProgress: null,
      explanation: {
        summary: 'Because you like thrillers',
        reasonCode: 'taste_match',
        evidenceTags: ['Thriller'],
        confidenceLabel: 'high'
      },
      position: 0,
      shelfId: 'discover_beyond_library',
      recommendationId: 'rec-550',
      userFeedback: null
    };

    const { rerender } = renderWithQuery(<ExternalMediaCard item={baseItem} canRequest />);
    expect(screen.getByRole('button', { name: 'Request Fight Club' })).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ExternalMediaCard
          item={{ ...baseItem, availability: 'downloading', downloadProgress: 145 }}
          canRequest
        />
      </QueryClientProvider>
    );
    expect(screen.getByText('Downloading 100%')).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ExternalMediaCard
          item={{ ...baseItem, availability: 'available', jellyfinItemId: 'jf-550' }}
          canRequest
        />
      </QueryClientProvider>
    );
    expect(screen.getByRole('button', { name: 'Play Fight Club' })).toBeInTheDocument();
    expect(screen.getAllByText('In Library').length).toBeGreaterThanOrEqual(1);
  });

  it('BH-41a: OrbitOnboardingDialog enables Save preferences when library returns no seed choices', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    render(
      <OrbitOnboardingDialog
        open
        onOpenChange={onOpenChange}
        availableItems={[]}
        availableGenres={[]}
        mode="onboarding"
        onSave={onSave}
      />
    );

    const saveBtn = screen.getByRole('button', { name: 'Save preferences' });
    expect(saveBtn).toBeEnabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        favoriteGenres: [],
        seedItemIds: [],
        preferredMediaTypes: ['Movie', 'Series']
      });
    });
  });

  it('BH-41b: IntegrationsSection discards stale probeJellyfinServer result after active server switch', async () => {
    let resolveProbeA: ((v: { id: string; name: string; url: string; version: string; startupWizardCompleted: boolean; quickConnectEnabled: boolean; branding: Record<string, never>; publicUsers: never[] }) => void) | null =
      null;
    mockedFns.probeJellyfinServer.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveProbeA = resolve;
        })
    );

    renderWithQuery(<IntegrationsSection isAdmin={false} onNavigateSection={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Check connection' }));
    expect(mockedFns.probeJellyfinServer).toHaveBeenCalledWith('https://jf-a.local');

    act(() => {
      seedAuth('https://jf-b.local', 'Server Beta');
    });

    await act(async () => {
      resolveProbeA?.({
        id: 'srv-a',
        name: 'Server Alpha',
        url: 'https://jf-a.local',
        version: '10.9.99-stale',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      });
    });

    expect(screen.queryByText(/10\.9\.99-stale/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Reachable · Jellyfin v10\.9\.99-stale/)).not.toBeInTheDocument();
  });
});

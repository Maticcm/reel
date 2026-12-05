import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { BaseItemKind, PlayMethod } from '@jellyfin/sdk/lib/generated-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedFns = vi.hoisted(() => ({
  getItems: vi.fn(),
  getQueryFiltersLegacy: vi.fn(),
  fetchHomeShelves: vi.fn(),
  fetchHomeFallbackShelves: vi.fn(),
  fetchOrbitHome: vi.fn(),
  fetchSeerrStatus: vi.fn(),
  submitOrbitFeedback: vi.fn(),
  notify: vi.fn(),
  routerPush: vi.fn()
}));

vi.mock('next/dynamic', async () => {
  const { ExternalMediaCard } = await import('@/components/orbit/external-media-card');
  return {
    default: () => ExternalMediaCard
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockedFns.routerPush,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn()
  })
}));

vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({
  getLibraryApi: () => ({
    getItems: mockedFns.getItems
  })
}));

vi.mock('@jellyfin/sdk/lib/utils/api/filter-api', () => ({
  getFilterApi: () => ({
    getQueryFiltersLegacy: mockedFns.getQueryFiltersLegacy
  })
}));

vi.mock('@/lib/jellyfin/queries', async () => {
  const actual = await vi.importActual<typeof import('@/lib/jellyfin/queries')>(
    '@/lib/jellyfin/queries'
  );
  return {
    ...actual,
    fetchHomeShelves: mockedFns.fetchHomeShelves,
    fetchHomeFallbackShelves: mockedFns.fetchHomeFallbackShelves
  };
});

vi.mock('@/orbit/client/orbit-client', async () => {
  const actual = await vi.importActual<typeof import('@/orbit/client/orbit-client')>(
    '@/orbit/client/orbit-client'
  );
  return {
    ...actual,
    fetchOrbitHome: mockedFns.fetchOrbitHome,
    fetchSeerrStatus: mockedFns.fetchSeerrStatus,
    submitOrbitFeedback: mockedFns.submitOrbitFeedback
  };
});

vi.mock('@/components/obsidian/toast-provider', () => ({
  notify: mockedFns.notify
}));

import HomePage from '@/app/page';
import { BrowseLibraryView } from '@/components/media/browse-library-view';
import { VideoPlayer } from '@/components/player/video-player';
import { useSearchHistory } from '@/components/search/use-reel-search';
import { Combobox } from '@/components/ui/combobox';
import { useAuthStore } from '@/store/auth-store';
import { DEFAULT_BROWSE_FILTER_STATE, useNavStateStore } from '@/store/nav-state-store';
import { usePlaybackStore } from '@/store/playback-store';
import { useWatchlistStore } from '@/store/watchlist-store';

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function seedAuth() {
  const serverUrl = 'https://jf-c12.local';
  useAuthStore.setState({
    initialized: true,
    initializing: false,
    servers: [
      {
        id: 'srv-c12',
        name: 'Cycle 12 JF',
        url: serverUrl,
        version: '10.10.1',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      }
    ],
    activeServerUrl: serverUrl,
    sessions: {
      [serverUrl]: {
        accessToken: 'tok-c12',
        user: {
          Id: 'user-c12',
          Name: 'C12Tester',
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

describe('Cycle 12 UI, playback, and search regressions (BH-46..BH-49)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    seedAuth();
    useWatchlistStore.setState({ myListIds: [], userDataOverrides: {} });
    useNavStateStore.setState({
      browseStates: { Movie: DEFAULT_BROWSE_FILTER_STATE }
    });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });

  it('BH-46: BrowseLibraryView keeps loaded page 1 titles visible when Load more pagination fails', async () => {
    const page1Items = Array.from({ length: 36 }, (_, idx) => ({
      Id: `mov-${idx + 1}`,
      Name: `Loaded Film ${idx + 1}`,
      Type: BaseItemKind.Movie,
      ProductionYear: 2024
    }));

    mockedFns.getQueryFiltersLegacy.mockResolvedValue({ data: { Genres: ['Sci-Fi'] } });
    mockedFns.getItems
      .mockResolvedValueOnce({
        data: { Items: page1Items, TotalRecordCount: 72 }
      })
      .mockRejectedValueOnce(new Error('Page 2 network timeout'));

    renderWithQuery(
      <BrowseLibraryView title="Movies" includeItemTypes={[BaseItemKind.Movie]} />
    );

    await waitFor(() => {
      expect(screen.getByText('72 titles in your library')).toBeInTheDocument();
    });
    expect(screen.getAllByRole('link', { name: 'Loaded Film 1' }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to load more titles/i);
    });
    expect(screen.getByRole('button', { name: 'Retry loading more' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Loaded Film 1' }).length).toBeGreaterThan(0);
    expect(screen.queryByText('Unable to load Movies')).not.toBeInTheDocument();
    expect(screen.getByText('72 titles in your library')).toBeInTheDocument();
  });

  it('BH-47: HomePage keeps Seerr requests locked when disabled/pending and rolls back failed ORBIT feedback overrides', async () => {
    mockedFns.fetchHomeShelves.mockResolvedValue({
      libraries: [],
      resumeItems: [],
      nextUpItems: [],
      latestMovies: [{ Id: 'm-1', Name: 'Latest Film', Type: 'Movie' }],
      latestSeries: [],
      catalogPool: [],
      historyItems: [],
      becauseYouWatched: null
    });
    mockedFns.fetchHomeFallbackShelves.mockResolvedValue({
      catalogPool: [],
      historyItems: [],
      becauseYouWatched: null
    });
    mockedFns.fetchSeerrStatus.mockResolvedValue({
      enabled: false,
      externalRecsEnabled: false,
      mixInExistingShelves: false,
      canRequest: false,
      requestPolicy: 'mapped_user_only',
      healthy: false,
      lastHealthCheckedAt: null,
      lastError: null
    });
    mockedFns.fetchOrbitHome.mockResolvedValue({
      generatedAt: Date.now(),
      coldStart: false,
      confidence: { tier: 'moderate', score: 0.6, signalCount: 5 },
      fallbackReason: null,
      onboardingRecommended: false,
      seerrEnabled: true,
      shelves: [
        {
          id: 'top_picks',
          title: 'Top Picks for You',
          subtitle: 'Personal picks',
          recommendationId: 'rec-top-1',
          items: [
            {
              item: { Id: 'm-orbit-1', Name: 'Orbit Choice', Type: 'Movie' },
              explanation: {
                summary: 'Matches Sci-Fi',
                reasonCode: 'taste_match',
                evidenceTags: ['Sci-Fi'],
                confidenceLabel: 'high'
              },
              isExploration: false,
              userFeedback: null
            }
          ]
        }
      ],
      externalShelves: [
        {
          id: 'discover_beyond_library',
          title: 'Discover Beyond Your Library',
          subtitle: 'Via Seerr',
          items: [
            {
              externalId: 'ext:movie:901',
              mediaType: 'movie',
              tmdbId: 901,
              tvdbId: null,
              title: 'Locked Seerr Movie',
              overview: 'Cannot request without permission.',
              releaseYear: 2026,
              rating: 8.1,
              genres: ['Sci-Fi'],
              posterUrl: null,
              backdropUrl: null,
              availability: 'requestable',
              jellyfinItemId: null,
              downloadProgress: null,
              explanation: {
                summary: 'Taste match',
                reasonCode: 'taste_match',
                evidenceTags: ['Sci-Fi'],
                confidenceLabel: 'high'
              },
              position: 0,
              shelfId: 'discover_beyond_library',
              recommendationId: 'rec-ext-901',
              userFeedback: null
            }
          ]
        }
      ]
    });
    mockedFns.submitOrbitFeedback.mockRejectedValue(new Error('ORBIT unavailable'));

    renderWithQuery(<HomePage />);

    const likeBtn = await screen.findByRole('button', { name: 'Like Orbit Choice' });
    expect(likeBtn).toHaveAttribute('aria-pressed', 'false');

    // ExternalMediaCard loads dynamically; wait for it to render and confirm Request button is hidden
    await waitFor(() => {
      expect(screen.getAllByRole('link', { name: 'Locked Seerr Movie' }).length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('button', { name: 'Request Locked Seerr Movie' })).not.toBeInTheDocument();

    fireEvent.click(likeBtn);

    await waitFor(() => {
      expect(mockedFns.notify).toHaveBeenCalledWith(
        'Unable to update recommendation feedback. Try again.',
        { tone: 'error', persistent: false }
      );
    });
    expect(likeBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('BH-48: VideoPlayer preserves activeSubtitleIndex=null and currentTime across error fallback and compatibility mode', () => {
    const startPlaybackMock = vi.fn().mockResolvedValue(undefined);
    usePlaybackStore.setState({
      loading: false,
      error: null,
      item: { Id: 'mov-48', Name: 'Fallback Test', RunTimeTicks: 3000 * 10_000_000 },
      mediaSource: {
        Id: 'src-48',
        SupportsDirectPlay: true,
        SupportsDirectStream: true,
        SupportsTranscoding: true
      },
      streamUrl: null,
      playMethod: PlayMethod.DirectPlay,
      audioStreams: [],
      subtitleStreams: [],
      externalSubtitles: [],
      activeAudioIndex: 1,
      activeSubtitleIndex: null,
      chapters: [],
      segments: [],
      queue: [{ Id: 'mov-48', Name: 'Fallback Test' }],
      queueIndex: 0,
      currentTimeSec: 125,
      durationSec: 300,
      paused: false,
      buffering: false,
      playbackRate: 1,
      volume: 1,
      muted: false,
      forceTranscode: false,
      startPlayback: startPlaybackMock,
      stopPlayback: vi.fn().mockResolvedValue(undefined),
      reportPlaybackProgress: vi.fn().mockResolvedValue(undefined)
    });

    render(<VideoPlayer itemId="mov-48" />);
    startPlaybackMock.mockClear();

    const video = document.querySelector('video')!;
    fireEvent.error(video);
    expect(startPlaybackMock).toHaveBeenNthCalledWith(
      1,
      'mov-48',
      expect.objectContaining({
        disableDirectPlay: true,
        forceTranscode: false,
        audioStreamIndex: 1,
        subtitleStreamIndex: null,
        startTicks: 1_250_000_000
      })
    );

    fireEvent.error(video);
    expect(startPlaybackMock).toHaveBeenNthCalledWith(
      2,
      'mov-48',
      expect.objectContaining({
        forceTranscode: true,
        audioStreamIndex: 1,
        subtitleStreamIndex: null,
        startTicks: 1_250_000_000
      })
    );

    // Exhaust fallback stages to show Compatibility Mode recovery banner
    fireEvent.error(video);
    const compatBtn = screen.getByRole('button', { name: 'Switch to compatibility mode' });
    fireEvent.click(compatBtn);
    expect(startPlaybackMock).toHaveBeenNthCalledWith(
      3,
      'mov-48',
      expect.objectContaining({
        forceTranscode: true,
        mediaSourceId: 'src-48',
        audioStreamIndex: 1,
        subtitleStreamIndex: null,
        startTicks: 1_250_000_000
      })
    );
  });

  it('BH-49: Combobox safely ignores arrow/End navigation on empty results and useSearchHistory.remove reads fresh storage', () => {
    const onValueChange = vi.fn();
    render(
      <Combobox
        label="Genre"
        value="__all"
        onValueChange={onValueChange}
        options={[
          { value: '__all', label: 'All genres' },
          { value: 'Sci-Fi', label: 'Sci-Fi' }
        ]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Genre' }));
    const searchInput = screen.getByRole('combobox', { name: 'Search genre' });
    fireEvent.change(searchInput, { target: { value: 'zzzzz-no-match' } });

    expect(screen.getByText('No matching options')).toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: 'End' });
    fireEvent.keyDown(searchInput, { key: 'ArrowUp' });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(onValueChange).not.toHaveBeenCalled();

    fireEvent.change(searchInput, { target: { value: 'Sci' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(onValueChange).toHaveBeenCalledWith('Sci-Fi');

    // useSearchHistory.remove() preserves concurrent additions to localStorage
    const { result } = renderHook(() => useSearchHistory('https://jf-c12.local', 'user-c12'));
    act(() => {
      result.current.remember('First');
    });
    // Simulate another component writing 'Second' before this stale closure calls remove('First')
    const key = 'reel.search.v2:https%3A%2F%2Fjf-c12.local:user-c12';
    window.localStorage.setItem(key, JSON.stringify(['Second', 'First']));
    act(() => {
      result.current.remove('First');
    });
    expect(JSON.parse(window.localStorage.getItem(key) ?? '[]')).toEqual(['Second']);
  });

  it('BH-64: Combobox renders clean ellipsis placeholder, focuses active selected value on open, and advances via ArrowDown past disabled items', () => {
    const onValueChange = vi.fn();
    render(
      <Combobox
        label="Genre"
        value="Action"
        onValueChange={onValueChange}
        options={[
          { value: '__all', label: 'All genres' },
          { value: 'Action', label: 'Action' },
          { value: 'Disabled', label: 'Disabled Genre', disabled: true },
          { value: 'Comedy', label: 'Comedy' }
        ]}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Genre' });
    fireEvent.click(trigger);

    const searchInput = screen.getByRole('combobox', { name: 'Search genre' });
    expect(searchInput).toHaveAttribute('placeholder', 'Search options…');
    expect(screen.getByRole('option', { name: 'Action' })).toHaveAttribute('aria-selected', 'true');

    // Pressing Enter immediately upon reopening should keep 'Action', not reset to '__all'
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(onValueChange).toHaveBeenCalledWith('Action');

    // Reopen and press ArrowDown + Enter -> skips disabled option and picks 'Comedy'
    fireEvent.click(trigger);
    const reopenedInput = screen.getByRole('combobox', { name: 'Search genre' });
    fireEvent.keyDown(reopenedInput, { key: 'ArrowDown' });
    fireEvent.keyDown(reopenedInput, { key: 'Enter' });
    expect(onValueChange).toHaveBeenLastCalledWith('Comedy');
  });
});

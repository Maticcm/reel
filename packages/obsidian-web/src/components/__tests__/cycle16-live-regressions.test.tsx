import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BaseItemKind, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getItem: vi.fn(),
  getItems: vi.fn(),
  getSimilarItems: vi.fn(),
  getSeasons: vi.fn(),
  getEpisodes: vi.fn(),
  getNextUp: vi.fn(),
  getResumeItems: vi.fn(),
  fetchOrbitSimilar: vi.fn(),
  fetchOrbitExplanation: vi.fn(),
  fetchSeerrStatus: vi.fn(),
  fetchSeerrTitleDetail: vi.fn(),
  submitOrbitFeedback: vi.fn(),
  trackOrbitEvent: vi.fn(),
  notify: vi.fn()
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn()
  }),
  usePathname: () => '/item/ep-1',
  useSearchParams: () => new URLSearchParams()
}));

vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({
  getLibraryApi: () => ({
    getItem: mocks.getItem,
    getItems: mocks.getItems,
    getSimilarItems: mocks.getSimilarItems,
    getResumeItems: mocks.getResumeItems
  })
}));

vi.mock('@jellyfin/sdk/lib/utils/api/show-api', () => ({
  getShowApi: () => ({
    getSeasons: mocks.getSeasons,
    getEpisodes: mocks.getEpisodes,
    getNextUp: mocks.getNextUp
  })
}));

vi.mock('@/orbit/client/orbit-client', async () => {
  const actual = await vi.importActual<typeof import('@/orbit/client/orbit-client')>(
    '@/orbit/client/orbit-client'
  );
  return {
    ...actual,
    fetchOrbitSimilar: mocks.fetchOrbitSimilar,
    fetchOrbitExplanation: mocks.fetchOrbitExplanation,
    fetchSeerrStatus: mocks.fetchSeerrStatus,
    fetchSeerrTitleDetail: mocks.fetchSeerrTitleDetail,
    submitOrbitFeedback: mocks.submitOrbitFeedback,
    trackOrbitEvent: mocks.trackOrbitEvent,
    useOrbitImpression: () => () => {}
  };
});

vi.mock('@/components/obsidian/toast-provider', () => ({
  notify: mocks.notify
}));

import { ExternalMediaDetail } from '@/components/media/detail/external-media-detail';
import { MediaActions } from '@/components/media/detail/media-actions';
import { MediaDetailPage } from '@/components/media/detail/media-detail-page';
import { useAuthStore } from '@/store/auth-store';
import { useWatchlistStore } from '@/store/watchlist-store';

function seedAuth() {
  const serverUrl = 'https://jf-c16.local';
  useAuthStore.setState({
    initialized: true,
    initializing: false,
    servers: [
      {
        id: 'srv-c16',
        name: 'Cycle 16 JF',
        url: serverUrl,
        version: '10.11.0',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      }
    ],
    activeServerUrl: serverUrl,
    sessions: {
      [serverUrl]: {
        accessToken: 'tok-c16',
        user: {
          Id: 'user-c16',
          Name: 'C16Tester',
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

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('Cycle 16 live integration regressions (BH-58)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    seedAuth();
    useWatchlistStore.setState({ myListIds: [], userDataOverrides: {} });

    mocks.getSeasons.mockResolvedValue({
      data: {
        Items: [{ Id: 'sea-1', Name: 'Season 1', Type: BaseItemKind.Season, IndexNumber: 1 }]
      }
    });
    mocks.getEpisodes.mockResolvedValue({ data: { Items: [] } });
    mocks.getNextUp.mockResolvedValue({ data: { Items: [] } });
    mocks.getResumeItems.mockResolvedValue({ data: { Items: [] } });
    mocks.getItems.mockResolvedValue({ data: { Items: [], TotalRecordCount: 0 } });
    mocks.getSimilarItems.mockResolvedValue({ data: { Items: [] } });
    mocks.fetchOrbitSimilar.mockResolvedValue({
      targetId: 'ser-1',
      items: [
        {
          item: {
            Id: 'ser-2',
            Name: 'Related Sci-Fi Series',
            Type: BaseItemKind.Series
          },
          recommendationId: 'rec-sim-ser-2',
          score: 0.88,
          explanation: {
            summary: 'Similar series pacing',
            reasonCode: 'genre_affinity',
            evidenceTags: ['Sci-Fi'],
            confidenceLabel: 'high'
          }
        }
      ]
    });
    mocks.fetchOrbitExplanation.mockResolvedValue({
      itemId: 'ser-1',
      title: 'Starfall',
      explanation: {
        summary: 'Recommended from your Sci-Fi watch history',
        reasonCode: 'genre_affinity',
        evidenceTags: ['Sci-Fi'],
        confidenceLabel: 'high'
      },
      breakdown: {
        tasteSimilarity: 0.7,
        likedContentSimilarity: 0.5,
        contextualRelevance: 0.4,
        qualityPrior: 0.6,
        novelty: 0.5,
        freshness: 0.4,
        penalties: 0,
        penaltyReasons: [],
        rawScore: 0.72,
        modelVersion: 'orbit-hybrid-v1.0.0'
      },
      topGenres: ['Sci-Fi']
    });
  });

  it('BH-58: resolves Episode ORBIT similar, explanation, and details_open events against SeriesId instead of Episode Id', async () => {
    const episodeItem: BaseItemDto = {
      Id: 'ep-1',
      Name: 'Pilot',
      Type: BaseItemKind.Episode,
      SeriesId: 'ser-1',
      SeriesName: 'Starfall',
      SeasonId: 'sea-1',
      ParentIndexNumber: 1,
      IndexNumber: 1,
      MediaType: 'Video'
    };

    mocks.getItem.mockResolvedValue({ data: episodeItem });

    renderWithQuery(<MediaDetailPage id="ep-1" />);

    await waitFor(() => {
      expect(mocks.fetchOrbitSimilar).toHaveBeenCalledWith('ser-1', 16, expect.any(AbortSignal));
      expect(mocks.fetchOrbitExplanation).toHaveBeenCalledWith('ser-1', expect.any(AbortSignal));
    });

    expect(mocks.fetchOrbitSimilar).not.toHaveBeenCalledWith('ep-1', expect.anything(), expect.anything());
    expect(mocks.fetchOrbitExplanation).not.toHaveBeenCalledWith('ep-1', expect.anything());
    expect(mocks.trackOrbitEvent).toHaveBeenCalledWith({
      eventType: 'details_open',
      itemId: 'ser-1'
    });
    expect(mocks.trackOrbitEvent).not.toHaveBeenCalledWith({
      eventType: 'details_open',
      itemId: 'ep-1'
    });
    const relatedLinks = await screen.findAllByRole('link', { name: 'Related Sci-Fi Series' });
    expect(relatedLinks[0]).toHaveAttribute('href', '/item/ser-2');
  });

  it('BH-58: skips ORBIT recommendation/explanation requests and fallback similar lookup on BoxSet collections', async () => {
    const boxSetItem: BaseItemDto = {
      Id: 'box-1',
      Name: 'Trilogy Collection',
      Type: BaseItemKind.BoxSet,
      IsFolder: true
    };

    mocks.getItem.mockResolvedValue({ data: boxSetItem });

    renderWithQuery(<MediaDetailPage id="box-1" />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Trilogy Collection' })).toBeInTheDocument();
    });

    expect(mocks.fetchOrbitSimilar).not.toHaveBeenCalled();
    expect(mocks.fetchOrbitExplanation).not.toHaveBeenCalled();
    expect(mocks.getSimilarItems).not.toHaveBeenCalled();
    expect(mocks.trackOrbitEvent).not.toHaveBeenCalled();
  });

  it('BH-60: gates /discover title fetches when Seerr is disabled and avoids futile Retry actions', async () => {
    mocks.fetchSeerrStatus.mockResolvedValue({
      enabled: false,
      externalRecsEnabled: false,
      mixInExistingShelves: false,
      canRequest: false,
      requestPolicy: 'mapped_user_only',
      healthy: false,
      lastHealthCheckedAt: null,
      lastError: null
    });

    renderWithQuery(<ExternalMediaDetail rawType="movie" rawId="550" />);

    expect(
      await screen.findByText('Seerr integration is currently disabled.')
    ).toBeInTheDocument();
    expect(mocks.fetchSeerrTitleDetail).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Open Integrations' })).toHaveAttribute(
      'href',
      '/settings?section=integrations'
    );
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('BH-60: loads Seerr title metadata once status confirms Seerr is enabled', async () => {
    mocks.fetchSeerrStatus.mockResolvedValue({
      enabled: true,
      externalRecsEnabled: true,
      mixInExistingShelves: true,
      canRequest: true,
      requestPolicy: 'mapped_user_only',
      healthy: true,
      lastHealthCheckedAt: Date.now(),
      lastError: null
    });
    mocks.fetchSeerrTitleDetail.mockResolvedValue({
      externalId: 'ext:movie:550',
      mediaType: 'movie',
      tmdbId: 550,
      tvdbId: null,
      title: 'Fight Club',
      overview: 'An insomniac office worker and a soap maker form an underground club.',
      tagline: null,
      releaseYear: 1999,
      runtimeMinutes: 139,
      rating: 8.4,
      genres: ['Drama'],
      directors: ['David Fincher'],
      cast: [],
      seasons: [],
      posterUrl: null,
      backdropUrl: null,
      trailerUrl: null,
      availability: 'requestable',
      mediaStatus: null,
      downloadProgress: null,
      jellyfinItemId: null
    });

    renderWithQuery(<ExternalMediaDetail rawType="movie" rawId="550" />);

    expect(await screen.findByRole('heading', { name: 'Fight Club', level: 1 })).toBeInTheDocument();
    expect(mocks.fetchSeerrTitleDetail).toHaveBeenCalledWith('movie', 550, expect.any(AbortSignal));
  });

  it('BH-61: targets parent SeriesId and SeriesName when submitting ORBIT feedback from Episode MediaActions', async () => {
    mocks.submitOrbitFeedback.mockResolvedValue({ updated: true, feedbackType: 'like' });

    const episodeItem: BaseItemDto = {
      Id: 'ep-1',
      Name: 'Pilot',
      Type: BaseItemKind.Episode,
      SeriesId: 'ser-1',
      SeriesName: 'Starfall'
    };

    renderWithQuery(<MediaActions item={episodeItem} />);

    fireEvent.keyDown(screen.getByRole('button', { name: 'More actions' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /Recommend more like this/i }));

    await waitFor(() => {
      expect(mocks.submitOrbitFeedback).toHaveBeenCalledWith('ser-1', 'like');
    });
    expect(mocks.notify).toHaveBeenCalledWith(
      'ORBIT noted your interest in "Starfall"',
      expect.objectContaining({ tone: 'success' })
    );
  });

  it('BH-61: omits ORBIT feedback items on BoxSet collections while keeping watched and specs actions', async () => {
    const boxSetItem: BaseItemDto = {
      Id: 'box-1',
      Name: 'Trilogy Collection',
      Type: BaseItemKind.BoxSet,
      IsFolder: true
    };

    renderWithQuery(<MediaActions item={boxSetItem} />);

    fireEvent.keyDown(screen.getByRole('button', { name: 'More actions' }), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: /Mark as watched/i })).toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: /Technical file specifications/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Recommend more like this/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Not interested/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: /Clear recommendation feedback/i })
    ).not.toBeInTheDocument();
  });

  it('BH-61: MediaDetailPage resolves parent SeriesId via episodeParent for MediaActions when Episode omits SeriesId', async () => {
    mocks.submitOrbitFeedback.mockResolvedValue({ updated: true, feedbackType: 'clear' });

    const episodeWithoutSeriesId: BaseItemDto = {
      Id: 'ep-no-series',
      Name: 'Hidden Links',
      Type: BaseItemKind.Episode,
      SeasonId: 'sea-1',
      ParentId: 'sea-1',
      SeriesName: 'Starfall',
      MediaType: 'Video'
    };

    mocks.getItem.mockImplementation(async ({ itemId }: { itemId: string }) => {
      if (itemId === 'ep-no-series') return { data: episodeWithoutSeriesId };
      if (itemId === 'sea-1') {
        return {
          data: {
            Id: 'sea-1',
            Name: 'Season 1',
            Type: BaseItemKind.Season,
            SeriesId: 'ser-resolved',
            ParentId: 'ser-resolved'
          }
        };
      }
      return { data: null };
    });

    renderWithQuery(<MediaDetailPage id="ep-no-series" />);

    await waitFor(() => {
      expect(mocks.fetchOrbitSimilar).toHaveBeenCalledWith('ser-resolved', 16, expect.any(AbortSignal));
    });

    fireEvent.keyDown(screen.getByRole('button', { name: 'More actions' }), { key: 'Enter' });
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /Clear recommendation feedback/i })
    );

    await waitFor(() => {
      expect(mocks.submitOrbitFeedback).toHaveBeenCalledWith('ser-resolved', 'clear');
    });
  });
});

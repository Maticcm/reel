import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import { ToastViewport, useToastStore } from '@/components/obsidian/toast-provider';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import {
  fetchHomeFallbackShelves,
  fetchMyListCollections
} from '@/lib/jellyfin/queries';
import { useAuthStore } from '@/store/auth-store';
import { useWatchlistStore } from '@/store/watchlist-store';

const mocks = vi.hoisted(() => ({
  fetchHomeShelves: vi.fn(),
  fetchOrbitHome: vi.fn(),
  fetchSeerrStatus: vi.fn(),
  updateOrbitPreferences: vi.fn(),
  submitOrbitFeedback: vi.fn()
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() })
}));

vi.mock('@/components/media/hero-billboard', () => ({
  HeroBillboard: () => <div data-testid="hero-billboard" />
}));

vi.mock('@/components/media/media-carousel', () => ({
  MediaCarousel: ({ title }: { title: string }) => <div data-testid={`carousel-${title}`}>{title}</div>
}));

vi.mock('@/components/orbit/external-media-card', () => ({
  ExternalMediaCard: ({
    item,
    onDismiss
  }: {
    item: { externalId: string; title: string };
    onDismiss?: (it: { externalId: string; title: string }) => void;
  }) => (
    <div data-testid={`ext-card-${item.externalId}`}>
      <span>{item.title}</span>
      <button type="button" onClick={() => onDismiss?.(item)}>
        Dismiss {item.title}
      </button>
    </div>
  )
}));

vi.mock('@/components/orbit/orbit-onboarding-dialog', () => ({
  OrbitOnboardingDialog: () => null
}));

vi.mock('@/orbit/client/orbit-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/orbit/client/orbit-client')>();
  return {
    ...actual,
    fetchOrbitHome: mocks.fetchOrbitHome,
    fetchSeerrStatus: mocks.fetchSeerrStatus,
    updateOrbitPreferences: mocks.updateOrbitPreferences,
    submitOrbitFeedback: mocks.submitOrbitFeedback
  };
});

vi.mock('@/lib/jellyfin/queries', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/jellyfin/queries')>();
  return {
    ...actual,
    fetchHomeShelves: mocks.fetchHomeShelves
  };
});

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });
  return render(
    <QueryClientProvider client={client}>
      {ui}
      <ToastViewport />
    </QueryClientProvider>
  );
}

describe('BH-80 Home ORBIT mutation rollback, user isolation & query abort/401 propagation', () => {
  const initialAuth = useAuthStore.getState();

  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
    const srv = {
      id: 'srv-1',
      name: 'Home Box',
      url: 'https://jf.local',
      version: '10.10.0',
      startupWizardCompleted: true,
      quickConnectEnabled: false,
      branding: {},
      publicUsers: []
    };
    useAuthStore.setState({
      initialized: true,
      servers: [srv],
      activeServerUrl: srv.url,
      sessions: {
        [srv.url]: {
          accessToken: 'tok-alice',
          user: { Id: 'alice', Name: 'Alice' }
        }
      }
    });
    useWatchlistStore.setState({ myListIds: [] });

    mocks.fetchHomeShelves.mockResolvedValue({
      hasUnavailableShelves: false,
      libraries: [],
      resumeItems: [],
      nextUpItems: [],
      latestMovies: [],
      latestSeries: [],
      catalogPool: [],
      historyItems: [],
      becauseYouWatched: null
    });

    mocks.fetchOrbitHome.mockResolvedValue({
      modelVersion: 'orbit-v1',
      generatedAt: Date.now(),
      cacheHit: false,
      latencyMs: 5,
      coldStart: true,
      onboardingRecommended: true,
      confidence: {
        score: 0,
        tier: 'cold_start',
        uniqueTitles: 0,
        signalStrength: 0,
        recency: 0,
        consistency: 0,
        diversity: 0,
        metadataCompleteness: 0
      },
      shelves: [],
      externalShelves: [
        {
          id: 'ext-discovery',
          title: 'Requested via Seerr',
          subtitle: 'Taste match',
          items: [
            {
              externalId: 'ext:movie:9901',
              mediaType: 'movie',
              tmdbId: 9901,
              title: 'Horizon Nine',
              releaseYear: 2025,
              rating: 8.4,
              genres: ['Sci-Fi'],
              overview: 'Sci-fi thriller',
              posterUrl: null,
              backdropUrl: null,
              availability: 'requestable',
              jellyfinItemId: null,
              explanation: {
                summary: 'Taste match',
                reasonCode: 'taste_match',
                evidenceTags: ['Sci-Fi'],
                confidenceLabel: 'moderate'
              },
              userFeedback: null
            }
          ]
        }
      ],
      seerrEnabled: false,
      excludedIds: []
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useAuthStore.setState(initialAuth);
  });

  it('rolls back onboarding Skip & external dismiss failures, supports Undo, and isolates state across user switches', async () => {
    renderWithQuery(<HomePage />);

    await waitFor(() => {
      expect(screen.getByText('Tailor your ORBIT recommendations')).toBeInTheDocument();
      expect(screen.getByTestId('ext-card-ext:movie:9901')).toBeInTheDocument();
    });

    // 1. Failing Skip restores the onboarding banner and shows an error toast
    mocks.updateOrbitPreferences.mockRejectedValueOnce(new Error('503 Unavailable'));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(screen.getAllByText(/Unable to save onboarding preference/i).length).toBeGreaterThan(0);
    });
    expect(screen.getByText('Tailor your ORBIT recommendations')).toBeInTheDocument();

    // 2. Failing external dismiss restores the card and shows an error toast
    mocks.submitOrbitFeedback.mockRejectedValueOnce(new Error('503 Unavailable'));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Horizon Nine' }));
    await waitFor(() => {
      expect(screen.getAllByText(/Unable to update recommendation feedback/i).length).toBeGreaterThan(0);
    });
    expect(screen.getByTestId('ext-card-ext:movie:9901')).toBeInTheDocument();

    // 3. Succeeding external dismiss hides card & Undo restores it cleanly
    mocks.submitOrbitFeedback.mockResolvedValue({ updated: true, feedbackType: 'not_interested' });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Horizon Nine' }));
    await waitFor(() => {
      expect(screen.queryByTestId('ext-card-ext:movie:9901')).not.toBeInTheDocument();
    });
    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtn);
    await waitFor(() => {
      expect(screen.getByTestId('ext-card-ext:movie:9901')).toBeInTheDocument();
      expect(mocks.submitOrbitFeedback).toHaveBeenCalledWith('ext:movie:9901', 'clear');
    });

    // 4. Succeeding Skip hides banner for Alice, then switching active user to Bob resets Home state
    mocks.updateOrbitPreferences.mockResolvedValueOnce({ preferences: { onboardingSkipped: true } });
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(screen.queryByText('Tailor your ORBIT recommendations')).not.toBeInTheDocument();
    });

    act(() => {
      useAuthStore.setState((prev) => ({
        sessions: {
          ...prev.sessions,
          'https://jf.local': {
            accessToken: 'tok-bob',
            user: { Id: 'bob', Name: 'Bob' }
          }
        }
      }));
    });

    await waitFor(() => {
      expect(screen.getByText('Tailor your ORBIT recommendations')).toBeInTheDocument();
    });
  });

  it('propagates AbortError and HTTP 401 AxiosError in home/my-list query helpers', async () => {
    const unauthorizedErr = new AxiosError(
      'Unauthorized',
      '401',
      undefined,
      undefined,
      { status: 401, statusText: 'Unauthorized', headers: new AxiosHeaders(), config: { headers: new AxiosHeaders() }, data: null }
    );
    const abortErr = new DOMException('Aborted', 'AbortError');
    const api = createJellyfinApi('https://jf.local', 'tok-test');
    const reqSpy = vi.spyOn(api.axiosInstance, 'request');

    // AbortSignal propagation on real unmocked fetchHomeFallbackShelves & fetchMyListCollections
    const aborted = new AbortController();
    aborted.abort(abortErr);
    reqSpy.mockRejectedValue(abortErr);
    await expect(
      fetchHomeFallbackShelves(api, 'u-1', aborted.signal)
    ).rejects.toMatchObject({ name: 'AbortError' });
    await expect(
      fetchMyListCollections(api, 'u-1', ['m-1'], aborted.signal)
    ).rejects.toMatchObject({ name: 'AbortError' });

    // HTTP 401 propagation (including partial shelf rejection)
    reqSpy.mockRejectedValue(unauthorizedErr);
    await expect(
      fetchHomeFallbackShelves(api, 'u-1')
    ).rejects.toMatchObject({ response: { status: 401 } });
    await expect(
      fetchMyListCollections(api, 'u-1', [], new AbortController().signal)
    ).rejects.toMatchObject({ response: { status: 401 } });

    // Real fetchHomeShelves (imported via vi.importActual) propagates 401 and AbortError
    const actualQueries = await vi.importActual<typeof import('@/lib/jellyfin/queries')>(
      '@/lib/jellyfin/queries'
    );
    reqSpy.mockRejectedValue(unauthorizedErr);
    await expect(
      actualQueries.fetchHomeShelves(api, 'u-1')
    ).rejects.toMatchObject({ response: { status: 401 } });
    reqSpy.mockRejectedValue(abortErr);
    await expect(
      actualQueries.fetchHomeShelves(api, 'u-1', aborted.signal)
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

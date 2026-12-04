import { Suspense, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedFns = vi.hoisted(() => ({
  fetchAlbumDetail: vi.fn(),
  fetchMusicFavorites: vi.fn(),
  toggleMusicFavorite: vi.fn(),
  submitOrbitFeedback: vi.fn(),
  notify: vi.fn(),
  getItems: vi.fn(),
  getResumeItems: vi.fn(),
  routerPush: vi.fn()
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockedFns.routerPush,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn()
  }),
  usePathname: () => '/music/album/alb-a',
  useSearchParams: () => ({
    get: () => ''
  })
}));

vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({
  getLibraryApi: () => ({
    getItems: mockedFns.getItems,
    getResumeItems: mockedFns.getResumeItems
  })
}));

vi.mock('@/lib/jellyfin/music-queries', async () => {
  const actual = await vi.importActual<typeof import('@/lib/jellyfin/music-queries')>(
    '@/lib/jellyfin/music-queries'
  );
  return {
    ...actual,
    fetchAlbumDetail: mockedFns.fetchAlbumDetail,
    fetchMusicFavorites: mockedFns.fetchMusicFavorites,
    toggleMusicFavorite: mockedFns.toggleMusicFavorite
  };
});

vi.mock('@/orbit/client/orbit-client', async () => {
  const actual = await vi.importActual<typeof import('@/orbit/client/orbit-client')>(
    '@/orbit/client/orbit-client'
  );
  return {
    ...actual,
    submitOrbitFeedback: mockedFns.submitOrbitFeedback
  };
});

vi.mock('@/components/obsidian/toast-provider', () => ({
  notify: mockedFns.notify
}));

import AlbumDetailPage from '@/app/music/album/[id]/page';
import MusicFavoritesPage from '@/app/music/favorites/page';
import MyListPage from '@/app/my-list/page';
import { FloatingNav } from '@/components/layout/floating-nav';
import { MediaActions } from '@/components/media/detail/media-actions';
import { useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { useNavStateStore } from '@/store/nav-state-store';
import { useWatchlistStore } from '@/store/watchlist-store';

function createClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });
}

function renderWithQuery(ui: ReactNode, client = createClient()) {
  return {
    client,
    ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
  };
}

function seedAuth(withAvatar = false) {
  const serverUrl = 'https://jf-c11.local';
  const entry = {
    id: 'srv-c11',
    name: 'Cycle 11 JF',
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
        accessToken: 'tok-c11',
        user: {
          Id: 'user-c11',
          Name: 'Alice',
          ...(withAvatar ? { PrimaryImageTag: 'avatar-tag-404' } : {}),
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

describe('Cycle 11 UI & state regressions (BH-42..BH-45)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    useMusicPlayerStore.getState().resetForSessionChange();
    useWatchlistStore.setState({ myListIds: [], userDataOverrides: {} });
    useNavStateStore.setState({
      renderedPath: '/music/album/alb-a',
      myListState: { tab: 'my-list', sort: 'added' }
    });
    seedAuth(false);
  });

  it('BH-42: AlbumDetailPage aligns multi-disc queue order and resets favorite override when navigating to a sibling album', async () => {
    const disc2Track1: BaseItemDto = {
      Id: 'trk-d2-1',
      Name: 'Disc Two Opener',
      ParentIndexNumber: 2,
      IndexNumber: 1,
      RunTimeTicks: 180 * 10_000_000
    };
    const disc1Track2: BaseItemDto = {
      Id: 'trk-d1-2',
      Name: 'Disc One Second',
      ParentIndexNumber: 1,
      IndexNumber: 2,
      RunTimeTicks: 170 * 10_000_000
    };
    const disc1Track1: BaseItemDto = {
      Id: 'trk-d1-1',
      Name: 'Disc One First',
      ParentIndexNumber: 1,
      IndexNumber: 1,
      RunTimeTicks: 160 * 10_000_000
    };

    mockedFns.fetchAlbumDetail.mockImplementation(async (_api, _userId, albumId: string) => {
      if (albumId === 'alb-a') {
        return {
          album: {
            Id: 'alb-a',
            Name: 'Double LP',
            UserData: { Key: 'alb-a', IsFavorite: false }
          },
          tracks: [disc2Track1, disc1Track2, disc1Track1],
          artistId: 'art-1',
          moreByArtist: []
        };
      }
      return {
        album: {
          Id: 'alb-b',
          Name: 'Second LP',
          UserData: { Key: 'alb-b', IsFavorite: false }
        },
        tracks: [],
        artistId: 'art-1',
        moreByArtist: []
      };
    });
    mockedFns.toggleMusicFavorite.mockResolvedValue(true);

    const client = createClient();
    const paramsA = Promise.resolve({ id: 'alb-a' });
    let rerenderFn: ((ui: ReactNode) => void) | null = null;

    await act(async () => {
      const rendered = renderWithQuery(
        <Suspense fallback={null}>
          <AlbumDetailPage params={paramsA} />
        </Suspense>,
        client
      );
      rerenderFn = rendered.rerender;
    });

    await waitFor(() => {
      expect(screen.getByText('Disc One First')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Play Disc One First' }));
    const playerState = useMusicPlayerStore.getState();
    expect(playerState.queue.map((t) => t.Id)).toEqual(['trk-d1-1', 'trk-d1-2', 'trk-d2-1']);
    expect(playerState.currentIndex).toBe(0);
    expect(playerState.queue[playerState.currentIndex]?.Id).toBe('trk-d1-1');

    const favBtnA = screen.getByRole('button', { name: 'Favorite' });
    fireEvent.click(favBtnA);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Favorited' })).toHaveAttribute('aria-pressed', 'true');
    });

    const paramsB = Promise.resolve({ id: 'alb-b' });
    await act(async () => {
      rerenderFn?.(
        <QueryClientProvider client={client}>
          <Suspense fallback={null}>
            <AlbumDetailPage params={paramsB} />
          </Suspense>
        </QueryClientProvider>
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Second LP' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('BH-43: MyListPage surfaces Retry error state when Jellyfin requests reject instead of claiming My List is empty', async () => {
    mockedFns.getItems.mockRejectedValue(new Error('Jellyfin unreachable'));
    mockedFns.getResumeItems.mockRejectedValue(new Error('Jellyfin unreachable'));

    renderWithQuery(<MyListPage />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to load collections/i);
    });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByText(/Your My List is empty/i)).not.toBeInTheDocument();
  });

  it('BH-44: MusicFavoritesPage renders error alert on failure and tab-specific empty states on empty sub-tabs', async () => {
    mockedFns.fetchMusicFavorites
      .mockRejectedValueOnce(new Error('Favorites API 503'))
      .mockResolvedValueOnce({
        tracks: [{ Id: 'trk-fav', Name: 'Favorite Song', RunTimeTicks: 120 * 10_000_000 }],
        albums: [],
        artists: []
      });

    renderWithQuery(<MusicFavoritesPage />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to load your saved music/i);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('Favorite Song')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Albums (0)' }));
    expect(screen.getByText('No favorite albums yet')).toBeInTheDocument();
  });

  it('BH-45a: MediaActions Undo toast clears ORBIT feedback on the original hidden item even after switching items', async () => {
    mockedFns.submitOrbitFeedback.mockResolvedValue({ ok: true });

    const itemA: BaseItemDto = { Id: 'item-a', Name: 'Alpha Movie' };
    const itemB: BaseItemDto = { Id: 'item-b', Name: 'Beta Movie' };

    const client = createClient();
    const { rerender } = renderWithQuery(<MediaActions item={itemA} />, client);

    const moreBtn = screen.getByRole('button', { name: 'More actions' });
    fireEvent.keyDown(moreBtn, { key: 'Enter' });

    const notInterestedItem = await screen.findByRole('menuitem', { name: /Not interested/i });
    fireEvent.click(notInterestedItem);

    await waitFor(() => {
      expect(mockedFns.submitOrbitFeedback).toHaveBeenCalledWith('item-a', 'not_interested');
    });

    const toastOpts = mockedFns.notify.mock.calls.at(-1)?.[1] as
      | { onAction?: () => void }
      | undefined;
    expect(typeof toastOpts?.onAction).toBe('function');

    rerender(
      <QueryClientProvider client={client}>
        <MediaActions item={itemB} />
      </QueryClientProvider>
    );

    act(() => {
      toastOpts?.onAction?.();
    });

    await waitFor(() => {
      expect(mockedFns.submitOrbitFeedback).toHaveBeenLastCalledWith('item-a', 'clear');
    });
  });

  it('BH-45b: FloatingNav falls back to user initials when profile avatar image fails to load', () => {
    seedAuth(true);

    renderWithQuery(<FloatingNav />);

    const avatarImg = screen.getByAltText('Alice');
    expect(avatarImg).toBeInTheDocument();

    fireEvent.error(avatarImg);

    expect(screen.queryByAltText('Alice')).not.toBeInTheDocument();
    expect(screen.getByText('AL')).toBeInTheDocument();
  });
});

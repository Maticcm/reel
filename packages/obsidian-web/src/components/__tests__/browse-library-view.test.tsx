import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client';
import {
  createObsidianQueryClient,
  getLibraryHref,
  resolveLibraryItemTypes
} from '@/lib/jellyfin/queries';
import { useAuthStore } from '@/store/auth-store';
import { BrowseLibraryView } from '../media/browse-library-view';
import { LibraryPageView } from '../media/library-page-view';

const mockGetItems = vi.fn();
const mockGetItem = vi.fn();
const mockGetFilters = vi.fn();
const mockReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: mockReplace,
    back: vi.fn()
  })
}));

vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({
  getLibraryApi: () => ({
    getItems: mockGetItems,
    getItem: mockGetItem
  })
}));

vi.mock('@jellyfin/sdk/lib/utils/api/filter-api', () => ({
  getFilterApi: () => ({
    getQueryFiltersLegacy: mockGetFilters
  })
}));

describe('BrowseLibraryView', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockGetFilters.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ data: { Genres: ['Sci-Fi', 'Drama'] } }), 15);
        })
    );

    mockGetItems.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(
            () =>
              resolve({
                data: {
                  Items: [
                    { Id: 'm1', Name: 'Meridian Protocol', ProductionYear: 2025 },
                    { Id: 'm2', Name: 'Silver Harbour', ProductionYear: 2024 }
                  ],
                  TotalRecordCount: 2
                }
              }),
            25
          );
        })
    );

    useAuthStore.setState({
      initialized: true,
      initializing: false,
      activeServerUrl: 'https://mock.local',
      servers: [
        {
          url: 'https://mock.local',
          id: 'srv-1',
          name: 'Test Server',
          version: '10.10.0',
          startupWizardCompleted: true,
          quickConnectEnabled: false,
          branding: {},
          publicUsers: []
        }
      ],
      sessions: {
        'https://mock.local': {
          accessToken: 'token-123',
          user: { Id: 'user-1', Name: 'Alex' }
        }
      }
    });
  });

  it('loads Movies catalog cleanly once without looping or sticking on Loading titles', async () => {
    const queryClient = createObsidianQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <BrowseLibraryView title="Movies" includeItemTypes={[BaseItemKind.Movie]} />
      </QueryClientProvider>
    );

    expect(screen.getByText('Loading titles…')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('2 titles in your library')).toBeInTheDocument();
    });

    expect(screen.getAllByRole('link', { name: 'Meridian Protocol' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Silver Harbour' }).length).toBeGreaterThan(0);
    expect(mockGetItems).toHaveBeenCalledTimes(1);
    expect(mockGetFilters).toHaveBeenCalledTimes(1);
  });

  it('BH-73: maps CollectionTypes to scoped item kinds and routes Music libraries to /music', () => {
    expect(resolveLibraryItemTypes('movies')).toEqual([BaseItemKind.Movie]);
    expect(resolveLibraryItemTypes('tvshows')).toEqual([BaseItemKind.Series]);
    expect(resolveLibraryItemTypes('boxsets')).toEqual([BaseItemKind.BoxSet]);
    expect(resolveLibraryItemTypes('homevideos')).toEqual([BaseItemKind.Video]);
    expect(resolveLibraryItemTypes('playlists')).toEqual([BaseItemKind.Playlist]);
    expect(resolveLibraryItemTypes(null)).toEqual([
      BaseItemKind.Movie,
      BaseItemKind.Series,
      BaseItemKind.BoxSet,
      BaseItemKind.Video,
      BaseItemKind.MusicVideo
    ]);

    expect(getLibraryHref({ Id: 'lib-music', CollectionType: 'music' })).toBe('/music');
    expect(getLibraryHref({ Id: 'lib-shows', CollectionType: 'tvshows' })).toBe('/library/lib-shows');
    expect(getLibraryHref({ Id: 'lib-movies', CollectionType: 'movies' })).toBe('/library/lib-movies');
  });

  it('BH-73: LibraryPageView scopes tvshows queries to Series and redirects music libraries', async () => {
    const queryClient = createObsidianQueryClient();
    mockGetItem.mockResolvedValueOnce({
      data: { Id: 'shows-1', Name: 'Shows', CollectionType: 'tvshows' }
    });

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <LibraryPageView id="shows-1" />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Shows', level: 1 })).toBeInTheDocument();
      expect(screen.getByText('2 titles in your library')).toBeInTheDocument();
    });
    expect(mockGetItems).toHaveBeenCalledTimes(1);
    expect(mockGetItems.mock.calls[0]?.[0]).toMatchObject({
      parentId: 'shows-1',
      includeItemTypes: [BaseItemKind.Series]
    });
    unmount();

    // Music library redirects directly to /music without calling getItems
    vi.clearAllMocks();
    const musicClient = createObsidianQueryClient();
    mockGetItem.mockResolvedValueOnce({
      data: { Id: 'music-1', Name: 'Music', CollectionType: 'music' }
    });

    render(
      <QueryClientProvider client={musicClient}>
        <LibraryPageView id="music-1" />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/music');
    });
    expect(mockGetItems).not.toHaveBeenCalled();
  });
});

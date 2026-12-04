import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client';
import { createObsidianQueryClient } from '@/lib/jellyfin/queries';
import { useAuthStore } from '@/store/auth-store';
import { BrowseLibraryView } from '../media/browse-library-view';

const mockGetItems = vi.fn();
const mockGetFilters = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn()
  })
}));

vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({
  getLibraryApi: () => ({
    getItems: mockGetItems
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
});

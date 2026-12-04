import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../auth-store';
import { useWatchlistStore } from '../watchlist-store';

vi.mock('@jellyfin/sdk/lib/utils/api/user-data-api', () => ({ getUserDataApi: () => ({ markPlayedItem: vi.fn().mockRejectedValue(new Error('offline')) }) }));

describe('watched-state recovery', () => {
  afterEach(() => vi.restoreAllMocks());
  it('restores the resume position and percentage when marking watched fails', async () => {
    vi.spyOn(useAuthStore.getState(), 'getApi').mockReturnValue({} as NonNullable<ReturnType<ReturnType<typeof useAuthStore.getState>['getApi']>>);
    vi.spyOn(useAuthStore.getState(), 'getActiveSession').mockReturnValue({ accessToken: 'fixture', user: { Id: 'user' } });
    useWatchlistStore.setState({ userDataOverrides: {} });
    const item = { Id: 'episode', Name: 'Episode', Type: 'Episode' as const, UserData: { Key: 'episode', Played: false, PlaybackPositionTicks: 4200000000, PlayedPercentage: 25 } };
    await useWatchlistStore.getState().togglePlayed(item);
    expect(useWatchlistStore.getState().userDataOverrides.episode).toMatchObject({ Played: false, PlaybackPositionTicks: 4200000000, PlayedPercentage: 25 });
  });
});

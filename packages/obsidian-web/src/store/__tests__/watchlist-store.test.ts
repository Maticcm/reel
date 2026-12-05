import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest';
import type { BaseItemDto, DisplayPreferencesDto } from '@jellyfin/sdk/lib/generated-client';
import { useWatchlistStore } from '../watchlist-store';
import { useAuthStore } from '../auth-store';
import { useToastStore } from '@/components/obsidian/toast-provider';

const {
  getDisplayPreferencesMock,
  updateDisplayPreferencesMock,
  markFavoriteItemMock,
  unmarkFavoriteItemMock,
  markPlayedItemMock,
  markUnplayedItemMock
} = vi.hoisted(() => ({
  getDisplayPreferencesMock: vi.fn(),
  updateDisplayPreferencesMock: vi.fn().mockResolvedValue({}),
  markFavoriteItemMock: vi.fn().mockResolvedValue({}),
  unmarkFavoriteItemMock: vi.fn().mockResolvedValue({}),
  markPlayedItemMock: vi.fn().mockResolvedValue({}),
  markUnplayedItemMock: vi.fn().mockResolvedValue({})
}));

vi.mock('@jellyfin/sdk/lib/utils/api/display-preference-api', () => ({
  getDisplayPreferenceApi: () => ({
    getDisplayPreferences: getDisplayPreferencesMock,
    updateDisplayPreferences: updateDisplayPreferencesMock
  })
}));

vi.mock('@jellyfin/sdk/lib/utils/api/user-data-api', () => ({
  getUserDataApi: () => ({
    markFavoriteItem: markFavoriteItemMock,
    unmarkFavoriteItem: unmarkFavoriteItemMock,
    markPlayedItem: markPlayedItemMock,
    markUnplayedItem: markUnplayedItemMock
  })
}));

const initialAuthState = useAuthStore.getState();

function activateTestSession(serverUrl: string, userId: string): void {
  useAuthStore.setState({
    servers: [
      {
        id: serverUrl,
        url: serverUrl,
        name: 'Test Server',
        version: '10.10.0',
        publicUsers: [],
        branding: {},
        startupWizardCompleted: true,
        quickConnectEnabled: false
      }
    ],
    activeServerUrl: serverUrl,
    sessions: {
      [serverUrl]: {
        accessToken: `token-${userId}`,
        user: { Id: userId, Name: userId }
      } as never
    }
  });
}

describe('useWatchlistStore', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    useWatchlistStore.getState().resetForSessionChange();
    useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
  });

  afterEach(() => {
    useAuthStore.setState(initialAuthState);
    useWatchlistStore.getState().resetForSessionChange();
    localStorage.clear();
  });

  it('adds and removes items with undo toast support', async () => {
    const item: BaseItemDto = { Id: 'm-100', Name: 'Solstice' };

    await useWatchlistStore.getState().toggleMyList(item);
    expect(useWatchlistStore.getState().isInMyList('m-100')).toBe(true);

    await useWatchlistStore.getState().toggleMyList(item);
    expect(useWatchlistStore.getState().isInMyList('m-100')).toBe(false);

    const undoToast = useToastStore.getState().toasts.find((t) => t.actionLabel === 'Undo');
    expect(undoToast).toBeDefined();

    undoToast?.onAction?.();
    expect(useWatchlistStore.getState().isInMyList('m-100')).toBe(true);
  });

  it('ignores stale loadMyList responses after switching sessions', async () => {
    let resolveUserA!: (val: { data: DisplayPreferencesDto }) => void;
    const pendingUserA = new Promise<{ data: DisplayPreferencesDto }>((resolve) => {
      resolveUserA = resolve;
    });
    getDisplayPreferencesMock.mockReturnValueOnce(pendingUserA);

    activateTestSession('https://media.test', 'user-a');
    const loadPromise = useWatchlistStore.getState().loadMyList();
    expect(useWatchlistStore.getState().loading).toBe(true);

    useWatchlistStore.getState().resetForSessionChange();
    activateTestSession('https://media.test', 'user-b');
    useWatchlistStore.setState({ myListIds: ['user-b-movie'] });

    resolveUserA({
      data: {
        Id: 'obsidian-watchlist',
        CustomPrefs: { 'obsidian.watchlist': JSON.stringify(['user-a-secret']) }
      }
    });
    await loadPromise;

    expect(useWatchlistStore.getState().myListIds).toEqual(['user-b-movie']);
    expect(localStorage.getItem('obsidian.watchlist.https://media.test.user-b')).toBeNull();
  });

  it('does not roll back another session favorite state when a stale toggleFavorite fails', async () => {
    let rejectUserA!: (err: Error) => void;
    const pendingFavoriteA = new Promise<void>((_, reject) => {
      rejectUserA = reject;
    });
    markFavoriteItemMock.mockReturnValueOnce(pendingFavoriteA);

    activateTestSession('https://media.test', 'user-a');
    const togglePromise = useWatchlistStore.getState().toggleFavorite({
      Id: 'shared-item-1',
      Name: 'Shared Film',
      UserData: { Key: 'shared-item-1', IsFavorite: false }
    });

    useWatchlistStore.getState().resetForSessionChange();
    activateTestSession('https://media.test', 'user-b');
    useWatchlistStore.getState().patchUserData('shared-item-1', { IsFavorite: true });

    rejectUserA(new Error('network timeout'));
    await togglePromise;

    expect(useWatchlistStore.getState().userDataOverrides['shared-item-1']?.IsFavorite).toBe(true);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it('BH-53: My List Undo preserves other items modified while toast is open', async () => {
    activateTestSession('https://media.test', 'user-a');
    await useWatchlistStore.getState().toggleMyList({ Id: 'm-1', Name: 'First Film' });
    await useWatchlistStore.getState().toggleMyList({ Id: 'm-2', Name: 'Second Film' });

    // Remove m-1, then add m-3 before clicking Undo on m-1
    await useWatchlistStore.getState().toggleMyList({ Id: 'm-1', Name: 'First Film' });
    const undoToast = useToastStore
      .getState()
      .toasts.find((t) => t.actionLabel === 'Undo' && t.message.includes('First Film'));
    expect(undoToast).toBeDefined();

    await useWatchlistStore.getState().toggleMyList({ Id: 'm-3', Name: 'Third Film' });
    undoToast?.onAction?.();

    const list = useWatchlistStore.getState().myListIds;
    expect(list).toContain('m-1');
    expect(list).toContain('m-2');
    expect(list).toContain('m-3');
  });

  it('BH-53: ignores stale in-session toggleFavorite rejection after a newer toggle completes', async () => {
    activateTestSession('https://media.test', 'user-a');
    let rejectFirst!: (err: Error) => void;
    markFavoriteItemMock.mockReturnValueOnce(
      new Promise<void>((_, reject) => {
        rejectFirst = reject;
      })
    );
    unmarkFavoriteItemMock.mockResolvedValueOnce({});

    const item: BaseItemDto = {
      Id: 'fav-race',
      Name: 'Race Film',
      UserData: { Key: 'fav-race', IsFavorite: false }
    };

    const firstOp = useWatchlistStore.getState().toggleFavorite({
      ...item,
      UserData: { Key: 'fav-race', IsFavorite: false }
    });
    const secondOp = useWatchlistStore.getState().toggleFavorite({
      ...item,
      UserData: { Key: 'fav-race', IsFavorite: true }
    });
    await secondOp;
    expect(useWatchlistStore.getState().userDataOverrides['fav-race']?.IsFavorite).toBe(false);

    rejectFirst(new Error('delayed failure'));
    await firstOp;

    // Stale first rejection must NOT flip IsFavorite back or show an error toast
    expect(useWatchlistStore.getState().userDataOverrides['fav-race']?.IsFavorite).toBe(false);
    expect(useToastStore.getState().toasts.some((t) => t.tone === 'error')).toBe(false);
  });

  it('BH-53: rolls back optimistic state and notifies when Favorite or Played Undo fails', async () => {
    activateTestSession('https://media.test', 'user-a');

    // Favorite removal -> Undo fails
    unmarkFavoriteItemMock.mockResolvedValueOnce({});
    markFavoriteItemMock.mockRejectedValueOnce(new Error('server offline'));

    await useWatchlistStore.getState().toggleFavorite({
      Id: 'm-fav-undo',
      Name: 'Fav Undo',
      UserData: { Key: 'm-fav-undo', IsFavorite: true }
    });
    const favUndo = useToastStore.getState().toasts.find((t) => t.actionLabel === 'Undo');
    expect(favUndo).toBeDefined();
    favUndo?.onAction?.();
    expect(useWatchlistStore.getState().userDataOverrides['m-fav-undo']?.IsFavorite).toBe(true);

    await vi.waitFor(() => {
      expect(useWatchlistStore.getState().userDataOverrides['m-fav-undo']?.IsFavorite).toBe(false);
    });
    expect(
      useToastStore
        .getState()
        .toasts.some((t) => t.tone === 'error' && t.message.includes('Unable to restore Favorite'))
    ).toBe(true);

    // Played removal -> Undo fails
    useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
    markUnplayedItemMock.mockResolvedValueOnce({});
    markPlayedItemMock.mockRejectedValueOnce(new Error('server offline'));

    await useWatchlistStore.getState().togglePlayed({
      Id: 'ep-played-undo',
      Name: 'Episode Undo',
      UserData: {
        Key: 'ep-played-undo',
        Played: true,
        PlaybackPositionTicks: 120,
        PlayedPercentage: 50
      }
    });
    const playedUndo = useToastStore.getState().toasts.find((t) => t.actionLabel === 'Undo');
    expect(playedUndo).toBeDefined();
    playedUndo?.onAction?.();

    await vi.waitFor(() => {
      expect(useWatchlistStore.getState().userDataOverrides['ep-played-undo']?.Played).toBe(false);
    });
    expect(
      useToastStore
        .getState()
        .toasts.some(
          (t) => t.tone === 'error' && t.message.includes('Unable to restore watched status')
        )
    ).toBe(true);
  });

  it('BH-71: increments userDataMutationVersion on synced Favorite/Played writes and Undo, and skips failed writes', async () => {
    activateTestSession('https://media.test', 'user-a');
    const initialVersion = useWatchlistStore.getState().userDataMutationVersion;

    await useWatchlistStore.getState().toggleFavorite({
      Id: 'm-sync-1',
      Name: 'Sync Film',
      UserData: { Key: 'm-sync-1', IsFavorite: false }
    });
    expect(useWatchlistStore.getState().userDataMutationVersion).toBe(initialVersion + 1);

    await useWatchlistStore.getState().toggleFavorite({
      Id: 'm-sync-1',
      Name: 'Sync Film',
      UserData: { Key: 'm-sync-1', IsFavorite: true }
    });
    expect(useWatchlistStore.getState().userDataMutationVersion).toBe(initialVersion + 2);

    const favUndo = useToastStore.getState().toasts.find((t) => t.actionLabel === 'Undo');
    markFavoriteItemMock.mockResolvedValueOnce({});
    favUndo?.onAction?.();
    await vi.waitFor(() => {
      expect(useWatchlistStore.getState().userDataMutationVersion).toBe(initialVersion + 3);
    });

    await useWatchlistStore.getState().togglePlayed({
      Id: 'm-sync-1',
      Name: 'Sync Film',
      UserData: { Key: 'm-sync-1', Played: false }
    });
    expect(useWatchlistStore.getState().userDataMutationVersion).toBe(initialVersion + 4);

    await useWatchlistStore.getState().togglePlayed({
      Id: 'm-sync-1',
      Name: 'Sync Film',
      UserData: { Key: 'm-sync-1', Played: true }
    });
    expect(useWatchlistStore.getState().userDataMutationVersion).toBe(initialVersion + 5);

    const playedUndo = useToastStore
      .getState()
      .toasts.find((t) => t.actionLabel === 'Undo' && t.message.includes('unwatched'));
    markPlayedItemMock.mockResolvedValueOnce({});
    playedUndo?.onAction?.();
    await vi.waitFor(() => {
      expect(useWatchlistStore.getState().userDataMutationVersion).toBe(initialVersion + 6);
    });

    markPlayedItemMock.mockRejectedValueOnce(new Error('offline'));
    await useWatchlistStore.getState().togglePlayed({
      Id: 'm-sync-fail',
      Name: 'Fail Film',
      UserData: { Key: 'm-sync-fail', Played: false }
    });
    expect(useWatchlistStore.getState().userDataMutationVersion).toBe(initialVersion + 6);
  });

  it('BH-71: reconcileServerUserData updates cached overrides, protects in-flight ops, and ignores uncached IDs', async () => {
    activateTestSession('https://media.test', 'user-a');

    useWatchlistStore.getState().patchUserData('cached-item', {
      IsFavorite: true,
      Played: false,
      PlaybackPositionTicks: 500,
      PlayedPercentage: 25
    });

    let resolveInFlight!: () => void;
    markFavoriteItemMock.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveInFlight = resolve;
      })
    );
    const pendingFav = useWatchlistStore.getState().toggleFavorite({
      Id: 'inflight-item',
      Name: 'In Flight',
      UserData: { Key: 'inflight-item', IsFavorite: false }
    });

    useWatchlistStore.getState().reconcileServerUserData([
      {
        ItemId: 'cached-item',
        IsFavorite: false,
        Played: true,
        PlaybackPositionTicks: 0,
        PlayedPercentage: 100
      },
      {
        ItemId: 'inflight-item',
        IsFavorite: false,
        Played: true,
        PlaybackPositionTicks: 0
      },
      {
        ItemId: 'uncached-item',
        IsFavorite: true,
        Played: true
      }
    ]);

    expect(useWatchlistStore.getState().userDataOverrides['cached-item']).toEqual({
      IsFavorite: false,
      Played: true,
      PlaybackPositionTicks: 0,
      PlayedPercentage: 100
    });
    expect(useWatchlistStore.getState().userDataOverrides['inflight-item']).toMatchObject({
      IsFavorite: true,
      Played: true
    });
    expect(useWatchlistStore.getState().userDataOverrides['uncached-item']).toBeUndefined();

    resolveInFlight();
    await pendingFav;
  });
});

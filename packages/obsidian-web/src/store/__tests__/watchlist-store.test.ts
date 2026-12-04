import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest';
import type { BaseItemDto, DisplayPreferencesDto } from '@jellyfin/sdk/lib/generated-client';
import { useWatchlistStore } from '../watchlist-store';
import { useAuthStore } from '../auth-store';
import { useToastStore } from '@/components/obsidian/toast-provider';

const { getDisplayPreferencesMock, updateDisplayPreferencesMock, markFavoriteItemMock, unmarkFavoriteItemMock } = vi.hoisted(() => ({
  getDisplayPreferencesMock: vi.fn(),
  updateDisplayPreferencesMock: vi.fn().mockResolvedValue({}),
  markFavoriteItemMock: vi.fn().mockResolvedValue({}),
  unmarkFavoriteItemMock: vi.fn().mockResolvedValue({})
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
    markPlayedItem: vi.fn().mockResolvedValue({}),
    markUnplayedItem: vi.fn().mockResolvedValue({})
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
});

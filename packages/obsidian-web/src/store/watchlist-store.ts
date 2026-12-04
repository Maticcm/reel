'use client';

import { create } from 'zustand';
import { getDisplayPreferenceApi } from '@jellyfin/sdk/lib/utils/api/display-preference-api';
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api';
import type {
  BaseItemDto,
  DisplayPreferencesDto,
  UserItemDataDto
} from '@jellyfin/sdk/lib/generated-client';
import { useAuthStore } from './auth-store';
import { notify } from '@/components/obsidian/toast-provider';
import { trackOrbitEvent } from '@/orbit/client/orbit-client';

const WATCHLIST_PREFS_ID = 'obsidian-watchlist';
const WATCHLIST_KEY = 'obsidian.watchlist';

function getLocalWatchlistKey(serverId: string, userId: string): string {
  return `obsidian.watchlist.${serverId}.${userId}`;
}

function readLocalList(key: string): string[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(key);

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeLocalList(key: string, ids: string[]): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Ignore storage limits cleanly.
  }
}

interface WatchlistStoreState {
  myListIds: string[];
  loading: boolean;
  userDataOverrides: Record<string, Partial<UserItemDataDto>>;

  isInMyList: (itemId?: string | null) => boolean;
  isFavorite: (item?: BaseItemDto | null) => boolean;
  isPlayed: (item?: BaseItemDto | null) => boolean;

  loadMyList: () => Promise<void>;
  resetForSessionChange: () => void;
  toggleMyList: (item: BaseItemDto) => Promise<void>;
  toggleFavorite: (item: BaseItemDto) => Promise<void>;
  togglePlayed: (item: BaseItemDto) => Promise<void>;
  patchUserData: (itemId: string, patch: Partial<UserItemDataDto>) => void;
}

let cachedDto: DisplayPreferencesDto | null = null;

async function syncWatchlistToServer(ids: string[]): Promise<void> {
  const auth = useAuthStore.getState();
  const api = auth.getApi();
  const userId = auth.getActiveSession()?.user.Id;
  const serverId = auth.getActiveServer()?.id ?? 'default';

  if (userId) {
    writeLocalList(getLocalWatchlistKey(serverId, userId), ids);
  }

  if (!api || !userId) {
    return;
  }

  try {
    const dto: DisplayPreferencesDto = {
      ...(cachedDto ?? {}),
      Id: WATCHLIST_PREFS_ID,
      Client: 'obsidian',
      CustomPrefs: {
        ...(cachedDto?.CustomPrefs ?? {}),
        [WATCHLIST_KEY]: JSON.stringify(ids)
      }
    };

    await getDisplayPreferenceApi(api).updateDisplayPreferences({
      displayPreferencesId: WATCHLIST_PREFS_ID,
      client: 'obsidian',
      userId,
      displayPreferencesDto: dto
    });

    cachedDto = dto;
  } catch {
    // Local cache preserves My List even when DisplayPreferences endpoint is restricted.
  }
}

export const useWatchlistStore = create<WatchlistStoreState>((set, get) => ({
  myListIds: [],
  loading: false,
  userDataOverrides: {},

  isInMyList: (itemId) => {
    if (!itemId) {
      return false;
    }

    return get().myListIds.includes(itemId);
  },

  isFavorite: (item) => {
    if (!item?.Id) {
      return false;
    }

    const override = get().userDataOverrides[item.Id]?.IsFavorite;
    return override ?? Boolean(item.UserData?.IsFavorite);
  },

  isPlayed: (item) => {
    if (!item?.Id) {
      return false;
    }

    const override = get().userDataOverrides[item.Id]?.Played;
    return override ?? Boolean(item.UserData?.Played);
  },

  patchUserData: (itemId, patch) => {
    set((state) => ({
      userDataOverrides: {
        ...state.userDataOverrides,
        [itemId]: {
          ...(state.userDataOverrides[itemId] ?? {}),
          ...patch
        }
      }
    }));
  },

  resetForSessionChange: () => {
    cachedDto = null;
    set({ myListIds: [], loading: false, userDataOverrides: {} });
  },

  loadMyList: async () => {
    const auth = useAuthStore.getState();
    const api = auth.getApi();
    const userId = auth.getActiveSession()?.user.Id;
    const serverId = auth.getActiveServer()?.id ?? 'default';

    if (!api || !userId) {
      set({ myListIds: [], loading: false });
      return;
    }

    const localKey = getLocalWatchlistKey(serverId, userId);
    const localIds = readLocalList(localKey);
    set({ myListIds: localIds, loading: true });

    try {
      const res = await getDisplayPreferenceApi(api).getDisplayPreferences({
        displayPreferencesId: WATCHLIST_PREFS_ID,
        client: 'obsidian',
        userId
      });

      cachedDto = res.data;
      const raw = res.data.CustomPrefs?.[WATCHLIST_KEY];

      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((id): id is string => typeof id === 'string');
          writeLocalList(localKey, valid);
          set({ myListIds: valid, loading: false });
          return;
        }
      }
    } catch {
      // Fallback silently to local list.
    }

    set({ loading: false });
  },

  toggleMyList: async (item) => {
    const id = item.Id;

    if (!id) {
      return;
    }

    const previous = get().myListIds;
    const currentlyListed = previous.includes(id);
    const next = currentlyListed
      ? previous.filter((entry) => entry !== id)
      : [id, ...previous];

    set({ myListIds: next });
    await syncWatchlistToServer(next);
    trackOrbitEvent({
      eventType: currentlyListed ? 'watchlist_remove' : 'watchlist_add',
      itemId: id
    });

    if (currentlyListed) {
      notify(`Removed "${item.Name ?? 'item'}" from My List`, {
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () => {
          set({ myListIds: previous });
          void syncWatchlistToServer(previous);
        }
      });
    } else {
      notify(`Added "${item.Name ?? 'item'}" to My List`, {
        tone: 'success',
        persistent: false
      });
    }
  },

  toggleFavorite: async (item) => {
    const id = item.Id;
    const auth = useAuthStore.getState();
    const api = auth.getApi();
    const userId = auth.getActiveSession()?.user.Id;

    if (!id || !api || !userId) {
      return;
    }

    const wasFavorite = get().isFavorite(item);
    get().patchUserData(id, { IsFavorite: !wasFavorite });

    try {
      const userDataApi = getUserDataApi(api);
      if (wasFavorite) {
        await userDataApi.unmarkFavoriteItem({ itemId: id, userId });
        trackOrbitEvent({ eventType: 'unfavorite', itemId: id, immediate: true });
        notify(`Removed "${item.Name ?? 'item'}" from Favorites`, {
          tone: 'info',
          actionLabel: 'Undo',
          onAction: () => {
            get().patchUserData(id, { IsFavorite: true });
            void userDataApi.markFavoriteItem({ itemId: id, userId });
          }
        });
      } else {
        await userDataApi.markFavoriteItem({ itemId: id, userId });
        trackOrbitEvent({ eventType: 'favorite', itemId: id, immediate: true });
        notify(`Saved "${item.Name ?? 'item'}" to Favorites`, {
          tone: 'success',
          persistent: false
        });
      }
    } catch {
      get().patchUserData(id, { IsFavorite: wasFavorite });
      notify('Unable to update Favorites on server. Check connection and try again.', {
        tone: 'error'
      });
    }
  },

  togglePlayed: async (item) => {
    const id = item.Id;
    const auth = useAuthStore.getState();
    const api = auth.getApi();
    const userId = auth.getActiveSession()?.user.Id;

    if (!id || !api || !userId) {
      return;
    }

    const previousData = { ...item.UserData, ...get().userDataOverrides[id] };
    const wasPlayed = get().isPlayed(item);
    get().patchUserData(id, {
      Played: !wasPlayed,
      PlaybackPositionTicks: 0,
      PlayedPercentage: wasPlayed ? 0 : 100
    });

    try {
      const userDataApi = getUserDataApi(api);
      if (wasPlayed) {
        await userDataApi.markUnplayedItem({ itemId: id, userId });
        notify(`Marked "${item.Name ?? 'item'}" unwatched`, {
          tone: 'info',
          actionLabel: 'Undo',
          onAction: () => {
            get().patchUserData(id, { ...previousData, Played: true });
            void userDataApi.markPlayedItem({ itemId: id, userId });
          }
        });
      } else {
        await userDataApi.markPlayedItem({ itemId: id, userId });
        notify(`Marked "${item.Name ?? 'item'}" watched`, {
          tone: 'success',
          persistent: false
        });
      }
    } catch {
      get().patchUserData(id, { ...previousData, Played: wasPlayed });
      notify('Unable to update watched status. Check connection and try again.', {
        tone: 'error'
      });
    }
  }
}));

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
  userDataMutationVersion: number;

  isInMyList: (itemId?: string | null) => boolean;
  isFavorite: (item?: BaseItemDto | null) => boolean;
  isPlayed: (item?: BaseItemDto | null) => boolean;

  loadMyList: () => Promise<void>;
  resetForSessionChange: () => void;
  toggleMyList: (item: BaseItemDto) => Promise<void>;
  toggleFavorite: (item: BaseItemDto) => Promise<void>;
  togglePlayed: (item: BaseItemDto) => Promise<void>;
  patchUserData: (itemId: string, patch: Partial<UserItemDataDto>) => void;
  markUserDataSynced: () => void;
  reconcileServerUserData: (
    entries: Array<{ ItemId?: string | null } & Partial<UserItemDataDto>>
  ) => void;
}

let watchlistSessionVersion = 0;
let myListSyncSeq = 0;
let cachedDto: DisplayPreferencesDto | null = null;
let cachedDtoScope: string | null = null;
const favoriteOpSeq = new Map<string, number>();
const playedOpSeq = new Map<string, number>();
const inFlightFavoriteOps = new Map<string, number>();
const inFlightPlayedOps = new Map<string, number>();

function beginInFlight(map: Map<string, number>, itemId: string): void {
  map.set(itemId, (map.get(itemId) ?? 0) + 1);
}

function endInFlight(map: Map<string, number>, itemId: string): void {
  const next = (map.get(itemId) ?? 0) - 1;
  if (next <= 0) {
    map.delete(itemId);
  } else {
    map.set(itemId, next);
  }
}

function nextOpSeq(map: Map<string, number>, itemId: string): number {
  const next = (map.get(itemId) ?? 0) + 1;
  map.set(itemId, next);
  return next;
}

function isLatestOp(map: Map<string, number>, itemId: string, seq: number): boolean {
  return (map.get(itemId) ?? 0) === seq;
}

function getActiveWatchlistScope() {
  const auth = useAuthStore.getState();
  const api = auth.getApi();
  const userId = auth.getActiveSession()?.user.Id ?? null;
  const server = auth.getActiveServer();
  const serverId = server?.id ?? 'default';
  const normalizedUrl = server?.url?.trim().replace(/\/+$/, '') || serverId;

  return {
    api,
    userId,
    serverId,
    scopeKey: userId ? `${normalizedUrl}::${userId}` : 'anonymous'
  };
}

function isCurrentWatchlistScope(expectedVersion: number, expectedScopeKey: string): boolean {
  if (expectedVersion !== watchlistSessionVersion) {
    return false;
  }
  return getActiveWatchlistScope().scopeKey === expectedScopeKey;
}

async function syncWatchlistToServer(
  ids: string[],
  expectedVersion: number,
  expectedScopeKey: string,
  expectedSyncSeq: number
): Promise<void> {
  if (!isCurrentWatchlistScope(expectedVersion, expectedScopeKey)) {
    return;
  }

  const scope = getActiveWatchlistScope();
  if (!scope.userId) {
    return;
  }

  writeLocalList(getLocalWatchlistKey(scope.serverId, scope.userId), ids);

  if (!scope.api) {
    return;
  }

  try {
    const activeCachedDto = cachedDtoScope === scope.scopeKey ? cachedDto : null;
    const dto: DisplayPreferencesDto = {
      ...(activeCachedDto ?? {}),
      Id: WATCHLIST_PREFS_ID,
      Client: 'obsidian',
      CustomPrefs: {
        ...(activeCachedDto?.CustomPrefs ?? {}),
        [WATCHLIST_KEY]: JSON.stringify(ids)
      }
    };

    await getDisplayPreferenceApi(scope.api).updateDisplayPreferences({
      displayPreferencesId: WATCHLIST_PREFS_ID,
      client: 'obsidian',
      userId: scope.userId,
      displayPreferencesDto: dto
    });

    if (
      expectedSyncSeq === myListSyncSeq &&
      isCurrentWatchlistScope(expectedVersion, expectedScopeKey)
    ) {
      cachedDto = dto;
      cachedDtoScope = scope.scopeKey;
    }
  } catch {
    // Local cache preserves My List even when DisplayPreferences endpoint is restricted.
  }
}

export const useWatchlistStore = create<WatchlistStoreState>((set, get) => ({
  myListIds: [],
  loading: false,
  userDataOverrides: {},
  userDataMutationVersion: 0,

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

  markUserDataSynced: () => {
    set((state) => ({
      userDataMutationVersion: state.userDataMutationVersion + 1
    }));
  },

  reconcileServerUserData: (entries) => {
    if (entries.length === 0) {
      return;
    }

    set((state) => {
      let changed = false;
      const nextOverrides = { ...state.userDataOverrides };

      for (const entry of entries) {
        const itemId = entry.ItemId;
        if (!itemId || !Object.prototype.hasOwnProperty.call(nextOverrides, itemId)) {
          continue;
        }

        const existing = nextOverrides[itemId];
        if (!existing) {
          continue;
        }

        const patched: Partial<UserItemDataDto> = { ...existing };
        let entryChanged = false;

        if ((inFlightFavoriteOps.get(itemId) ?? 0) === 0 && typeof entry.IsFavorite === 'boolean') {
          if (patched.IsFavorite !== entry.IsFavorite) {
            patched.IsFavorite = entry.IsFavorite;
            entryChanged = true;
          }
        }

        if ((inFlightPlayedOps.get(itemId) ?? 0) === 0) {
          if (typeof entry.Played === 'boolean' && patched.Played !== entry.Played) {
            patched.Played = entry.Played;
            entryChanged = true;
          }

          if (
            typeof entry.PlaybackPositionTicks === 'number' &&
            patched.PlaybackPositionTicks !== entry.PlaybackPositionTicks
          ) {
            patched.PlaybackPositionTicks = entry.PlaybackPositionTicks;
            entryChanged = true;
          }

          let hasPctUpdate = false;
          let nextPct: number | undefined;
          if (typeof entry.PlayedPercentage === 'number') {
            hasPctUpdate = true;
            nextPct = entry.PlayedPercentage;
          } else if (entry.Played === true) {
            hasPctUpdate = true;
            nextPct = 100;
          } else if (entry.Played === false && entry.PlaybackPositionTicks === 0) {
            hasPctUpdate = true;
            nextPct = 0;
          } else if (typeof entry.PlaybackPositionTicks === 'number') {
            hasPctUpdate = true;
            nextPct = undefined;
          }

          if (hasPctUpdate && patched.PlayedPercentage !== nextPct) {
            patched.PlayedPercentage = nextPct;
            entryChanged = true;
          }
        }

        if (entryChanged) {
          nextOverrides[itemId] = patched;
          changed = true;
        }
      }

      return changed ? { userDataOverrides: nextOverrides } : state;
    });
  },

  resetForSessionChange: () => {
    watchlistSessionVersion += 1;
    myListSyncSeq += 1;
    favoriteOpSeq.clear();
    playedOpSeq.clear();
    inFlightFavoriteOps.clear();
    inFlightPlayedOps.clear();
    cachedDto = null;
    cachedDtoScope = null;
    set({ myListIds: [], loading: false, userDataOverrides: {} });
  },

  loadMyList: async () => {
    const sessionVersion = watchlistSessionVersion;
    const scope = getActiveWatchlistScope();

    if (!scope.api || !scope.userId) {
      set({ myListIds: [], loading: false });
      return;
    }

    const localKey = getLocalWatchlistKey(scope.serverId, scope.userId);
    const localIds = readLocalList(localKey);
    set({ myListIds: localIds, loading: true });

    try {
      const res = await getDisplayPreferenceApi(scope.api).getDisplayPreferences({
        displayPreferencesId: WATCHLIST_PREFS_ID,
        client: 'obsidian',
        userId: scope.userId
      });

      if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey)) {
        return;
      }

      cachedDto = res.data;
      cachedDtoScope = scope.scopeKey;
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

    if (isCurrentWatchlistScope(sessionVersion, scope.scopeKey)) {
      set({ loading: false });
    }
  },

  toggleMyList: async (item) => {
    const id = item.Id;
    const sessionVersion = watchlistSessionVersion;
    const scope = getActiveWatchlistScope();

    if (!id) {
      return;
    }

    const previous = get().myListIds;
    const removedIndex = previous.indexOf(id);
    const currentlyListed = removedIndex >= 0;
    const next = currentlyListed
      ? previous.filter((entry) => entry !== id)
      : [id, ...previous];

    set({ myListIds: next });
    const syncSeq = ++myListSyncSeq;
    await syncWatchlistToServer(next, sessionVersion, scope.scopeKey, syncSeq);
    if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey)) {
      return;
    }

    trackOrbitEvent({
      eventType: currentlyListed ? 'watchlist_remove' : 'watchlist_add',
      itemId: id
    });

    if (currentlyListed) {
      notify(`Removed "${item.Name ?? 'item'}" from My List`, {
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () => {
          if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey)) {
            return;
          }
          const current = get().myListIds;
          if (current.includes(id)) {
            return;
          }
          const insertAt = Math.max(0, Math.min(removedIndex, current.length));
          const restored = [...current];
          restored.splice(insertAt, 0, id);
          set({ myListIds: restored });
          void syncWatchlistToServer(restored, sessionVersion, scope.scopeKey, ++myListSyncSeq);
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
    const sessionVersion = watchlistSessionVersion;
    const scope = getActiveWatchlistScope();

    if (!id || !scope.api || !scope.userId) {
      return;
    }
    const activeApi = scope.api;
    const activeUserId = scope.userId;

    const seq = nextOpSeq(favoriteOpSeq, id);
    const wasFavorite = get().isFavorite(item);
    get().patchUserData(id, { IsFavorite: !wasFavorite });
    beginInFlight(inFlightFavoriteOps, id);

    try {
      const userDataApi = getUserDataApi(activeApi);
      if (wasFavorite) {
        await userDataApi.unmarkFavoriteItem({ itemId: id, userId: activeUserId });
        if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey) || !isLatestOp(favoriteOpSeq, id, seq)) {
          return;
        }
        get().markUserDataSynced();
        trackOrbitEvent({ eventType: 'unfavorite', itemId: id, immediate: true });
        notify(`Removed "${item.Name ?? 'item'}" from Favorites`, {
          tone: 'info',
          actionLabel: 'Undo',
          onAction: () => {
            if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey)) {
              return;
            }
            const undoSeq = nextOpSeq(favoriteOpSeq, id);
            get().patchUserData(id, { IsFavorite: true });
            beginInFlight(inFlightFavoriteOps, id);
            void userDataApi
              .markFavoriteItem({ itemId: id, userId: activeUserId })
              .then(() => {
                if (
                  !isCurrentWatchlistScope(sessionVersion, scope.scopeKey) ||
                  !isLatestOp(favoriteOpSeq, id, undoSeq)
                ) {
                  return;
                }
                get().markUserDataSynced();
              })
              .catch(() => {
                if (
                  !isCurrentWatchlistScope(sessionVersion, scope.scopeKey) ||
                  !isLatestOp(favoriteOpSeq, id, undoSeq)
                ) {
                  return;
                }
                get().patchUserData(id, { IsFavorite: false });
                notify('Unable to restore Favorite on server. Check connection and try again.', {
                  tone: 'error'
                });
              })
              .finally(() => {
                endInFlight(inFlightFavoriteOps, id);
              });
          }
        });
      } else {
        await userDataApi.markFavoriteItem({ itemId: id, userId: activeUserId });
        if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey) || !isLatestOp(favoriteOpSeq, id, seq)) {
          return;
        }
        get().markUserDataSynced();
        trackOrbitEvent({ eventType: 'favorite', itemId: id, immediate: true });
        notify(`Saved "${item.Name ?? 'item'}" to Favorites`, {
          tone: 'success',
          persistent: false
        });
      }
    } catch {
      if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey) || !isLatestOp(favoriteOpSeq, id, seq)) {
        return;
      }
      get().patchUserData(id, { IsFavorite: wasFavorite });
      notify('Unable to update Favorites on server. Check connection and try again.', {
        tone: 'error'
      });
    } finally {
      endInFlight(inFlightFavoriteOps, id);
    }
  },

  togglePlayed: async (item) => {
    const id = item.Id;
    const sessionVersion = watchlistSessionVersion;
    const scope = getActiveWatchlistScope();

    if (!id || !scope.api || !scope.userId) {
      return;
    }
    const activeApi = scope.api;
    const activeUserId = scope.userId;

    const seq = nextOpSeq(playedOpSeq, id);
    const previousData = { ...item.UserData, ...get().userDataOverrides[id] };
    const wasPlayed = get().isPlayed(item);
    get().patchUserData(id, {
      Played: !wasPlayed,
      PlaybackPositionTicks: 0,
      PlayedPercentage: wasPlayed ? 0 : 100
    });
    beginInFlight(inFlightPlayedOps, id);

    try {
      const userDataApi = getUserDataApi(activeApi);
      if (wasPlayed) {
        await userDataApi.markUnplayedItem({ itemId: id, userId: activeUserId });
        if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey) || !isLatestOp(playedOpSeq, id, seq)) {
          return;
        }
        get().markUserDataSynced();
        notify(`Marked "${item.Name ?? 'item'}" unwatched`, {
          tone: 'info',
          actionLabel: 'Undo',
          onAction: () => {
            if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey)) {
              return;
            }
            const undoSeq = nextOpSeq(playedOpSeq, id);
            get().patchUserData(id, { ...previousData, Played: true });
            beginInFlight(inFlightPlayedOps, id);
            void userDataApi
              .markPlayedItem({ itemId: id, userId: activeUserId })
              .then(() => {
                if (
                  !isCurrentWatchlistScope(sessionVersion, scope.scopeKey) ||
                  !isLatestOp(playedOpSeq, id, undoSeq)
                ) {
                  return;
                }
                get().markUserDataSynced();
              })
              .catch(() => {
                if (
                  !isCurrentWatchlistScope(sessionVersion, scope.scopeKey) ||
                  !isLatestOp(playedOpSeq, id, undoSeq)
                ) {
                  return;
                }
                get().patchUserData(id, {
                  Played: false,
                  PlaybackPositionTicks: 0,
                  PlayedPercentage: 0
                });
                notify('Unable to restore watched status. Check connection and try again.', {
                  tone: 'error'
                });
              })
              .finally(() => {
                endInFlight(inFlightPlayedOps, id);
              });
          }
        });
      } else {
        await userDataApi.markPlayedItem({ itemId: id, userId: activeUserId });
        if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey) || !isLatestOp(playedOpSeq, id, seq)) {
          return;
        }
        get().markUserDataSynced();
        notify(`Marked "${item.Name ?? 'item'}" watched`, {
          tone: 'success',
          persistent: false
        });
      }
    } catch {
      if (!isCurrentWatchlistScope(sessionVersion, scope.scopeKey) || !isLatestOp(playedOpSeq, id, seq)) {
        return;
      }
      get().patchUserData(id, { ...previousData, Played: wasPlayed });
      notify('Unable to update watched status. Check connection and try again.', {
        tone: 'error'
      });
    } finally {
      endInFlight(inFlightPlayedOps, id);
    }
  }
}));

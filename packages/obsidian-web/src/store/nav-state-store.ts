'use client';

import { create } from 'zustand';
import type { BrowseSortId } from '@/lib/jellyfin/queries';

export type SearchTypeFilter = 'all' | 'Movie' | 'Series' | 'Episode' | 'Music';
export type MyListCollectionTab = 'my-list' | 'favorites' | 'continue';
export type MyListSortOrder = 'added' | 'az' | 'year';

export interface BrowseFilterState {
  sortId: BrowseSortId;
  selectedGenre: string | null;
  onlyUnwatched: boolean;
  onlyFavorites: boolean;
  only4K: boolean;
  decade: number | null;
}

export const DEFAULT_BROWSE_FILTER_STATE: BrowseFilterState = {
  sortId: 'latest',
  selectedGenre: null,
  onlyUnwatched: false,
  onlyFavorites: false,
  only4K: false,
  decade: null
};

const MAX_SCROLL_ENTRIES = 50;

export interface NavStateStore {
  scrollPositions: Record<string, number>;
  scrollOrder: string[];
  browseStates: Record<string, BrowseFilterState>;
  myListState: {
    tab: MyListCollectionTab;
    sort: MyListSortOrder;
  };
  searchState: {
    query: string;
    typeTab: SearchTypeFilter;
  };
  musicSearchQuery: string;
  commandSearchQuery: string;

  saveScrollPosition: (routeKey: string, y: number) => void;
  getScrollPosition: (routeKey: string) => number | null;
  getBrowseState: (scopeKey: string) => BrowseFilterState;
  setBrowseState: (scopeKey: string, patch: Partial<BrowseFilterState>) => void;
  setMyListState: (patch: Partial<{ tab: MyListCollectionTab; sort: MyListSortOrder }>) => void;
  setSearchState: (patch: Partial<{ query: string; typeTab: SearchTypeFilter }>) => void;
  setMusicSearchQuery: (q: string) => void;
  setCommandSearchQuery: (q: string) => void;
  resetNavigationState: () => void;
}

export const useNavStateStore = create<NavStateStore>((set, get) => ({
  scrollPositions: {},
  scrollOrder: [],
  browseStates: {},
  myListState: { tab: 'my-list', sort: 'added' },
  searchState: { query: '', typeTab: 'all' },
  musicSearchQuery: '',
  commandSearchQuery: '',

  saveScrollPosition: (routeKey, y) => {
    if (!routeKey) return;
    const clampedY = Math.max(0, Math.round(y));
    set((state) => {
      const nextPositions = { ...state.scrollPositions, [routeKey]: clampedY };
      const nextOrder = state.scrollOrder.filter((k) => k !== routeKey);
      nextOrder.push(routeKey);
      while (nextOrder.length > MAX_SCROLL_ENTRIES) {
        const oldest = nextOrder.shift();
        if (oldest) {
          delete nextPositions[oldest];
        }
      }
      return {
        scrollPositions: nextPositions,
        scrollOrder: nextOrder
      };
    });
  },

  getScrollPosition: (routeKey) => {
    const val = get().scrollPositions[routeKey];
    return typeof val === 'number' ? val : null;
  },

  getBrowseState: (scopeKey) => {
    return get().browseStates[scopeKey] ?? DEFAULT_BROWSE_FILTER_STATE;
  },

  setBrowseState: (scopeKey, patch) => {
    set((state) => {
      const prev = state.browseStates[scopeKey] ?? DEFAULT_BROWSE_FILTER_STATE;
      return {
        browseStates: {
          ...state.browseStates,
          [scopeKey]: { ...prev, ...patch }
        }
      };
    });
  },

  setMyListState: (patch) => {
    set((state) => ({
      myListState: { ...state.myListState, ...patch }
    }));
  },

  setSearchState: (patch) => {
    set((state) => ({
      searchState: { ...state.searchState, ...patch }
    }));
  },

  setMusicSearchQuery: (q) => set({ musicSearchQuery: q }),

  setCommandSearchQuery: (q) => set({ commandSearchQuery: q }),

  resetNavigationState: () =>
    set({
      scrollPositions: {},
      scrollOrder: [],
      browseStates: {},
      myListState: { tab: 'my-list', sort: 'added' },
      searchState: { query: '', typeTab: 'all' },
      musicSearchQuery: '',
      commandSearchQuery: ''
    })
}));

'use client';

import { create } from 'zustand';
import type { BrowseSortId } from '@/lib/jellyfin/queries';
import { isCinemaPath, isProtectedPath, isRouteReturnPath } from '@/lib/navigation/route-location';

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
  renderedPath: string | null;
  renderedLocation: string | null;
  preparingPath: string | null;
  playerEnteredFromApp: boolean;
  signInReturnPath: string | null;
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
  commitRenderedPath: (path: string) => void;
  commitRenderedLocation: (location: string) => void;
  setPreparingPath: (path: string | null) => void;
  rememberSignInReturn: (href: string) => void;
  takeSignInReturn: () => string;
  resetNavigationState: () => void;
}

export const useNavStateStore = create<NavStateStore>((set, get) => ({
  renderedPath: null,
  renderedLocation: null,
  preparingPath: null,
  playerEnteredFromApp: false,
  signInReturnPath: null,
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
      if (state.scrollPositions[routeKey] === clampedY && state.scrollOrder.at(-1) === routeKey) {
        return state;
      }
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

  commitRenderedPath: (path) => set((state) => {
    if (path === state.renderedPath) return state;
    const previous = state.renderedPath;
    return {
      renderedPath: path,
      preparingPath: null,
      playerEnteredFromApp: isCinemaPath(path) && Boolean(previous && (
        isCinemaPath(previous) ? state.playerEnteredFromApp : isProtectedPath(previous)
      ))
    };
  }),

  commitRenderedLocation: (location) => set((state) =>
    state.renderedLocation === location ? state : { renderedLocation: location }
  ),

  setPreparingPath: (preparingPath) => set((state) =>
    state.preparingPath === preparingPath ? state : { preparingPath }
  ),

  rememberSignInReturn: (href) => {
    if (isRouteReturnPath(href)) set({ signInReturnPath: href });
  },

  takeSignInReturn: () => {
    const href = get().signInReturnPath ?? '/';
    set({ signInReturnPath: null });
    return href;
  },

  resetNavigationState: () =>
    set({
      scrollPositions: {},
      scrollOrder: [],
      browseStates: {},
      myListState: { tab: 'my-list', sort: 'added' },
      searchState: { query: '', typeTab: 'all' },
      musicSearchQuery: '',
      commandSearchQuery: '',
      signInReturnPath: null
    })
}));

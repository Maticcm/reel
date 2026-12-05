'use client';

import { create } from 'zustand';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { useAuthStore } from './auth-store';
import { usePlaybackStore } from './playback-store';

export type MusicRepeatMode = 'off' | 'all' | 'one';

const LEGACY_MUSIC_STORAGE_KEY = 'obsidian.music.state.v1';

export function getScopedMusicStorageKey(): string {
  try {
    const auth = useAuthStore.getState();
    const userId = auth.getActiveSession?.()?.user?.Id ?? null;
    if (userId) {
      const cleanServer = auth.getActiveServer?.()?.url?.trim().replace(/\/+$/, '') || 'default';
      return `obsidian.music.v2::${encodeURIComponent(cleanServer)}::${encodeURIComponent(userId)}`;
    }
  } catch {
    // Fallback cleanly in isolated test runs before auth initialization.
  }
  return LEGACY_MUSIC_STORAGE_KEY;
}

interface PersistedMusicState {
  queue: BaseItemDto[];
  currentIndex: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: MusicRepeatMode;
  crossfadeSeconds: 0 | 2 | 4 | 6;
}

function loadInitialMusicState(storageKey: string): PersistedMusicState {
  const defaults: PersistedMusicState = {
    queue: [],
    currentIndex: -1,
    volume: 0.9,
    muted: false,
    shuffle: false,
    repeatMode: 'off',
    crossfadeSeconds: 0
  };
  if (typeof window === 'undefined') return defaults;

  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedMusicState>;
    const queue = Array.isArray(parsed.queue) ? parsed.queue.slice(0, 200) : [];
    const currentIndex =
      typeof parsed.currentIndex === 'number' && parsed.currentIndex >= 0 && parsed.currentIndex < queue.length
        ? parsed.currentIndex
        : queue.length > 0
          ? 0
          : -1;
    const repeatMode: MusicRepeatMode =
      parsed.repeatMode === 'all' || parsed.repeatMode === 'one' ? parsed.repeatMode : 'off';
    const cf = parsed.crossfadeSeconds === 2 || parsed.crossfadeSeconds === 4 || parsed.crossfadeSeconds === 6
      ? parsed.crossfadeSeconds
      : 0;
    return {
      queue,
      currentIndex,
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.9,
      muted: Boolean(parsed.muted),
      shuffle: Boolean(parsed.shuffle),
      repeatMode,
      crossfadeSeconds: cf
    };
  } catch {
    return defaults;
  }
}

function persistMusicState(state: MusicPlayerState): void {
  if (typeof window === 'undefined') return;
  try {
    const key = state.activeStorageKey ?? getScopedMusicStorageKey();
    const payload: PersistedMusicState = {
      queue: state.queue.slice(0, 200),
      currentIndex: state.currentIndex,
      volume: state.volume,
      muted: state.muted,
      shuffle: state.shuffle,
      repeatMode: state.repeatMode,
      crossfadeSeconds: state.crossfadeSeconds
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

export function pauseActiveVideoIfPlaying(): void {
  try {
    const videoState = usePlaybackStore.getState();
    if (videoState.item && !videoState.paused) {
      videoState.setPlaybackFlags({ paused: true });
    }
    if (typeof document !== 'undefined') {
      document.querySelectorAll('video').forEach((video) => {
        if (!video.paused) {
          video.pause();
        }
      });
    }
  } catch {
    // Non-fatal.
  }
}

export interface MusicPlayerState {
  queue: BaseItemDto[];
  currentIndex: number;
  playing: boolean;
  buffering: boolean;
  error: string | null;
  currentTimeSec: number;
  durationSec: number;
  seekVersion: number;
  pendingSeekSec: number | null;
  playNonce: number;
  volume: number;
  lastAudibleVolume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: MusicRepeatMode;
  crossfadeSeconds: 0 | 2 | 4 | 6;
  nowPlayingOpen: boolean;
  queueOpen: boolean;

  playTrack: (track: BaseItemDto, queue?: BaseItemDto[], startIndex?: number) => void;
  playQueue: (tracks: BaseItemDto[], startIndex?: number, options?: { shuffle?: boolean }) => void;
  playMix: (load: () => Promise<BaseItemDto[]>) => Promise<'started' | 'empty' | 'superseded'>;
  togglePlay: () => void;
  pause: () => void;
  resume: () => void;
  next: (fromEnded?: boolean) => void;
  previous: () => void;
  seek: (seconds: number) => void;
  clearPendingSeek: () => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  setShuffle: (shuffle: boolean) => void;
  cycleRepeat: () => void;
  setRepeatMode: (mode: MusicRepeatMode) => void;
  addToQueue: (tracks: BaseItemDto | BaseItemDto[]) => void;
  playNext: (tracks: BaseItemDto | BaseItemDto[]) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  setTrackFavorite: (trackId: string, isFavorite: boolean) => void;
  setNowPlayingOpen: (open: boolean) => void;
  setQueueOpen: (open: boolean) => void;
  setCrossfadeSeconds: (sec: 0 | 2 | 4 | 6) => void;
  syncTime: (currentSec: number, durationSec: number) => void;
  setAudioFlags: (flags: Partial<Pick<MusicPlayerState, 'playing' | 'buffering' | 'error'>>) => void;
  hydrated: boolean;
  activeStorageKey: string | null;
  hydrateFromStorage: () => void;
  resetForSessionChange: () => void;
}

const DEFAULT_PERSISTED_MUSIC: PersistedMusicState = {
  queue: [],
  currentIndex: -1,
  volume: 0.9,
  muted: false,
  shuffle: false,
  repeatMode: 'off',
  crossfadeSeconds: 0
};

let pendingMixRequest: symbol | undefined;

export const useMusicPlayerStore = create<MusicPlayerState>((set, get) => ({
  queue: DEFAULT_PERSISTED_MUSIC.queue,
  currentIndex: DEFAULT_PERSISTED_MUSIC.currentIndex,
  playing: false,
  buffering: false,
  error: null,
  currentTimeSec: 0,
  durationSec: 0,
  seekVersion: 0,
  pendingSeekSec: null,
  playNonce: 0,
  volume: DEFAULT_PERSISTED_MUSIC.volume,
  lastAudibleVolume: DEFAULT_PERSISTED_MUSIC.volume,
  muted: DEFAULT_PERSISTED_MUSIC.muted,
  shuffle: DEFAULT_PERSISTED_MUSIC.shuffle,
  repeatMode: DEFAULT_PERSISTED_MUSIC.repeatMode,
  crossfadeSeconds: DEFAULT_PERSISTED_MUSIC.crossfadeSeconds,
  nowPlayingOpen: false,
  queueOpen: false,
  hydrated: false,
  activeStorageKey: null,

  hydrateFromStorage: () => {
    if (typeof window === 'undefined') return;
    const targetKey = getScopedMusicStorageKey();
    const curr = get();
    if (curr.hydrated && curr.activeStorageKey === targetKey) return;
    pendingMixRequest = undefined;
    const restored = loadInitialMusicState(targetKey);
    set((state) => {
      if (state.hydrated && state.activeStorageKey === targetKey) {
        return {};
      }
      // On initial session attach from unauthenticated state, preserve any actively queued items if the scoped key is empty.
      const keepActiveQueue = state.activeStorageKey === null && state.queue.length > 0 && restored.queue.length === 0;
      return {
        ...restored,
        lastAudibleVolume:
          restored.volume > 0 ? restored.volume : DEFAULT_PERSISTED_MUSIC.volume,
        ...(keepActiveQueue ? { queue: state.queue, currentIndex: state.currentIndex } : {}),
        playing: false,
        buffering: false,
        error: null,
        nowPlayingOpen: false,
        queueOpen: false,
        hydrated: true,
        activeStorageKey: targetKey
      };
    });
  },

  resetForSessionChange: () => {
    pendingMixRequest = undefined;
    set({
      ...DEFAULT_PERSISTED_MUSIC,
      lastAudibleVolume: DEFAULT_PERSISTED_MUSIC.volume,
      playing: false,
      buffering: false,
      error: null,
      currentTimeSec: 0,
      durationSec: 0,
      pendingSeekSec: null,
      nowPlayingOpen: false,
      queueOpen: false,
      hydrated: false,
      activeStorageKey: null
    });
  },

  playTrack: (track, queue, startIndex) => {
    pendingMixRequest = undefined;
    pauseActiveVideoIfPlaying();
    const list = queue && queue.length > 0 ? queue : [track];
    const resolvedIdx =
      typeof startIndex === 'number' && startIndex >= 0 && startIndex < list.length
        ? startIndex
        : Math.max(
            0,
            list.findIndex((item) => item.Id === track.Id)
          );
    set((s) => {
      const next: MusicPlayerState = {
        ...s,
        queue: list,
        currentIndex: resolvedIdx,
        playing: true,
        buffering: true,
        error: null,
        currentTimeSec: 0,
        durationSec: typeof track.RunTimeTicks === 'number' ? track.RunTimeTicks / 10_000_000 : 0,
        playNonce: s.playNonce + 1
      };
      persistMusicState(next);
      return next;
    });
  },

  playQueue: (tracks, startIndex = 0, options) => {
    const clean = tracks.filter((t) => Boolean(t.Id));
    if (clean.length === 0) return;
    pendingMixRequest = undefined;
    pauseActiveVideoIfPlaying();
    let ordered = [...clean];
    let idx = Math.max(0, Math.min(startIndex, ordered.length - 1));

    if (options?.shuffle) {
      const first = ordered[idx]!;
      const rest = ordered.filter((_, i) => i !== idx);
      for (let i = rest.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j]!, rest[i]!];
      }
      ordered = [first, ...rest];
      idx = 0;
    }

    const active = ordered[idx]!;
    set((s) => {
      const next: MusicPlayerState = {
        ...s,
        queue: ordered,
        currentIndex: idx,
        shuffle: options?.shuffle ?? s.shuffle,
        playing: true,
        buffering: true,
        error: null,
        currentTimeSec: 0,
        durationSec: typeof active.RunTimeTicks === 'number' ? active.RunTimeTicks / 10_000_000 : 0,
        playNonce: s.playNonce + 1
      };
      persistMusicState(next);
      return next;
    });
  },

  playMix: async (load) => {
    const request = Symbol();
    pendingMixRequest = request;

    let tracks: BaseItemDto[];
    try {
      tracks = await load();
    } catch (error) {
      if (pendingMixRequest !== request) return 'superseded';
      pendingMixRequest = undefined;
      throw error;
    }

    if (pendingMixRequest !== request) return 'superseded';
    pendingMixRequest = undefined;
    if (!tracks.some((track) => track.Id)) return 'empty';

    get().playQueue(tracks);
    return 'started';
  },

  togglePlay: () => {
    const s = get();
    if (s.queue.length === 0 || s.currentIndex < 0) return;
    if (!s.playing) {
      pauseActiveVideoIfPlaying();
    }
    pendingMixRequest = undefined;
    set({ playing: !s.playing, error: null });
  },

  pause: () => {
    pendingMixRequest = undefined;
    set({ playing: false });
  },

  resume: () => {
    const s = get();
    if (s.queue.length === 0 || s.currentIndex < 0) return;
    pendingMixRequest = undefined;
    pauseActiveVideoIfPlaying();
    set({ playing: true, error: null });
  },

  next: (fromEnded = false) => {
    const s = get();
    if (s.queue.length === 0) return;
    if (!fromEnded) pendingMixRequest = undefined;

    if (fromEnded && s.repeatMode === 'one') {
      set((curr) => ({
        ...curr,
        currentTimeSec: 0,
        seekVersion: curr.seekVersion + 1,
        pendingSeekSec: 0,
        playing: true,
        playNonce: curr.playNonce + 1
      }));
      return;
    }

    let nextIdx = -1;
    if (s.shuffle && s.queue.length > 1) {
      const candidates = s.queue.map((_, i) => i).filter((i) => i !== s.currentIndex);
      nextIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? -1;
    } else if (s.currentIndex + 1 < s.queue.length) {
      nextIdx = s.currentIndex + 1;
    } else if (s.repeatMode === 'all') {
      nextIdx = 0;
    }

    if (nextIdx < 0) {
      set((curr) => ({
        ...curr,
        playing: false,
        buffering: false,
        currentTimeSec: 0,
        pendingSeekSec: 0,
        seekVersion: curr.seekVersion + 1
      }));
      return;
    }

    pauseActiveVideoIfPlaying();
    const target = s.queue[nextIdx]!;
    set((curr) => {
      const next: MusicPlayerState = {
        ...curr,
        currentIndex: nextIdx,
        playing: true,
        buffering: true,
        error: null,
        currentTimeSec: 0,
        durationSec: typeof target.RunTimeTicks === 'number' ? target.RunTimeTicks / 10_000_000 : 0,
        playNonce: curr.playNonce + 1
      };
      persistMusicState(next);
      return next;
    });
  },

  previous: () => {
    const s = get();
    if (s.queue.length === 0) return;
    pendingMixRequest = undefined;
    if (s.currentTimeSec > 3) {
      set((curr) => ({
        ...curr,
        currentTimeSec: 0,
        pendingSeekSec: 0,
        seekVersion: curr.seekVersion + 1
      }));
      return;
    }
    const prevIdx =
      s.currentIndex - 1 >= 0
        ? s.currentIndex - 1
        : s.repeatMode === 'all'
          ? s.queue.length - 1
          : 0;
    pauseActiveVideoIfPlaying();
    const target = s.queue[prevIdx]!;
    set((curr) => {
      const next: MusicPlayerState = {
        ...curr,
        currentIndex: prevIdx,
        playing: true,
        buffering: true,
        error: null,
        currentTimeSec: 0,
        durationSec: typeof target.RunTimeTicks === 'number' ? target.RunTimeTicks / 10_000_000 : 0,
        playNonce: curr.playNonce + 1
      };
      persistMusicState(next);
      return next;
    });
  },

  seek: (seconds) =>
    set((curr) => ({
      ...curr,
      currentTimeSec: Math.max(0, seconds),
      pendingSeekSec: Math.max(0, seconds),
      seekVersion: curr.seekVersion + 1
    })),

  clearPendingSeek: () => set({ pendingSeekSec: null }),

  setVolume: (volume) => {
    const clamped = Math.max(0, Math.min(1, volume));
    set((curr) => {
      const next: MusicPlayerState = {
        ...curr,
        volume: clamped,
        lastAudibleVolume: clamped > 0 ? clamped : curr.lastAudibleVolume,
        muted: clamped === 0
      };
      persistMusicState(next);
      return next;
    });
  },

  toggleMute: () =>
    set((curr) => {
      const effectivelyMuted = curr.muted || curr.volume === 0;
      const restoredVolume =
        curr.volume > 0
          ? curr.volume
          : curr.lastAudibleVolume > 0
            ? curr.lastAudibleVolume
            : DEFAULT_PERSISTED_MUSIC.volume;
      const next: MusicPlayerState = {
        ...curr,
        muted: !effectivelyMuted,
        volume: effectivelyMuted ? restoredVolume : curr.volume
      };
      persistMusicState(next);
      return next;
    }),

  toggleShuffle: () =>
    set((curr) => {
      const next: MusicPlayerState = { ...curr, shuffle: !curr.shuffle };
      persistMusicState(next);
      return next;
    }),

  setShuffle: (shuffle) =>
    set((curr) => {
      const next: MusicPlayerState = { ...curr, shuffle };
      persistMusicState(next);
      return next;
    }),

  cycleRepeat: () =>
    set((curr) => {
      const order: MusicRepeatMode[] = ['off', 'all', 'one'];
      const nextMode = order[(order.indexOf(curr.repeatMode) + 1) % order.length] ?? 'off';
      const next: MusicPlayerState = { ...curr, repeatMode: nextMode };
      persistMusicState(next);
      return next;
    }),

  setRepeatMode: (mode) =>
    set((curr) => {
      const next: MusicPlayerState = { ...curr, repeatMode: mode };
      persistMusicState(next);
      return next;
    }),

  addToQueue: (tracks) => {
    const additions = (Array.isArray(tracks) ? tracks : [tracks]).filter((t) => Boolean(t.Id));
    if (additions.length === 0) return;
    set((curr) => {
      const nextQueue = [...curr.queue, ...additions].slice(0, 200);
      const nextIdx = curr.currentIndex < 0 ? 0 : curr.currentIndex;
      const next: MusicPlayerState = { ...curr, queue: nextQueue, currentIndex: nextIdx };
      persistMusicState(next);
      return next;
    });
  },

  playNext: (tracks) => {
    const additions = (Array.isArray(tracks) ? tracks : [tracks]).filter((t) => Boolean(t.Id));
    if (additions.length === 0) return;
    set((curr) => {
      if (curr.queue.length === 0 || curr.currentIndex < 0) {
        const next: MusicPlayerState = { ...curr, queue: additions, currentIndex: 0 };
        persistMusicState(next);
        return next;
      }
      const nextQueue = [
        ...curr.queue.slice(0, curr.currentIndex + 1),
        ...additions,
        ...curr.queue.slice(curr.currentIndex + 1)
      ].slice(0, 200);
      const next: MusicPlayerState = { ...curr, queue: nextQueue };
      persistMusicState(next);
      return next;
    });
  },

  removeFromQueue: (index) =>
    set((curr) => {
      if (index < 0 || index >= curr.queue.length) return curr;
      const nextQueue = curr.queue.filter((_, i) => i !== index);
      const removedActive = index === curr.currentIndex;
      if (removedActive) pendingMixRequest = undefined;
      let nextIdx = curr.currentIndex;
      if (nextQueue.length === 0) {
        nextIdx = -1;
      } else if (index < curr.currentIndex) {
        nextIdx = curr.currentIndex - 1;
      } else if (removedActive) {
        nextIdx = Math.min(index, nextQueue.length - 1);
      }

      if (nextQueue.length === 0) {
        const next: MusicPlayerState = {
          ...curr,
          queue: [],
          currentIndex: -1,
          playing: false,
          buffering: false,
          error: null,
          currentTimeSec: 0,
          durationSec: 0,
          pendingSeekSec: null,
          nowPlayingOpen: false
        };
        persistMusicState(next);
        return next;
      }

      const nextActive = nextIdx >= 0 ? nextQueue[nextIdx] : undefined;
      const next: MusicPlayerState = {
        ...curr,
        queue: nextQueue,
        currentIndex: nextIdx,
        ...(removedActive
          ? {
              buffering: curr.playing,
              error: null,
              currentTimeSec: 0,
              durationSec:
                typeof nextActive?.RunTimeTicks === 'number' ? nextActive.RunTimeTicks / 10_000_000 : 0,
              pendingSeekSec: null,
              playNonce: curr.playNonce + 1
            }
          : {})
      };
      persistMusicState(next);
      return next;
    }),

  reorderQueue: (fromIndex, toIndex) =>
    set((curr) => {
      if (
        fromIndex === toIndex
        || fromIndex < 0
        || toIndex < 0
        || fromIndex >= curr.queue.length
        || toIndex >= curr.queue.length
      ) {
        return curr;
      }
      const nextQueue = [...curr.queue];
      const [moved] = nextQueue.splice(fromIndex, 1);
      if (!moved) return curr;
      nextQueue.splice(toIndex, 0, moved);

      let nextIdx = curr.currentIndex;
      if (curr.currentIndex === fromIndex) {
        nextIdx = toIndex;
      } else if (fromIndex < curr.currentIndex && toIndex >= curr.currentIndex) {
        nextIdx = curr.currentIndex - 1;
      } else if (fromIndex > curr.currentIndex && toIndex <= curr.currentIndex) {
        nextIdx = curr.currentIndex + 1;
      }

      const next: MusicPlayerState = { ...curr, queue: nextQueue, currentIndex: nextIdx };
      persistMusicState(next);
      return next;
    }),

  clearQueue: () =>
    set((curr) => {
      pendingMixRequest = undefined;
      const next: MusicPlayerState = {
        ...curr,
        queue: [],
        currentIndex: -1,
        playing: false,
        buffering: false,
        error: null,
        currentTimeSec: 0,
        durationSec: 0,
        pendingSeekSec: null,
        nowPlayingOpen: false
      };
      persistMusicState(next);
      return next;
    }),

  setTrackFavorite: (trackId, isFavorite) =>
    set((curr) => {
      if (!trackId) return curr;
      let changed = false;
      const nextQueue = curr.queue.map((item) => {
        if (item.Id !== trackId) return item;
        if (Boolean(item.UserData?.IsFavorite) === isFavorite) return item;
        changed = true;
        return {
          ...item,
          UserData: {
            ...item.UserData,
            Key: item.UserData?.Key ?? item.Id ?? trackId,
            IsFavorite: isFavorite
          }
        };
      });
      if (!changed) return curr;
      const next: MusicPlayerState = { ...curr, queue: nextQueue };
      persistMusicState(next);
      return next;
    }),

  setNowPlayingOpen: (open) => set({ nowPlayingOpen: open }),
  setQueueOpen: (open) => set({ queueOpen: open }),

  setCrossfadeSeconds: (sec) =>
    set((curr) => {
      const next: MusicPlayerState = { ...curr, crossfadeSeconds: sec };
      persistMusicState(next);
      return next;
    }),

  syncTime: (currentSec, durationSec) =>
    set((curr) => ({
      ...curr,
      currentTimeSec: currentSec,
      durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : curr.durationSec
    })),

  setAudioFlags: (flags) => set((curr) => ({ ...curr, ...flags }))
}));

export function pauseActiveMusicIfPlaying(): void {
  const s = useMusicPlayerStore.getState();
  if (s.playing) {
    s.pause();
  }
}

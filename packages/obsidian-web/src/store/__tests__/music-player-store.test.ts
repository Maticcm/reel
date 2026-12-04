import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { useMusicPlayerStore } from '../music-player-store';

function makeTrack(id: string, name: string, durationSec: number): BaseItemDto {
  return {
    Id: id,
    Name: name,
    RunTimeTicks: durationSec * 10_000_000
  };
}

describe('useMusicPlayerStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useMusicPlayerStore.getState().resetForSessionChange();
  });

  it('resets clock, sets next duration, and bumps playNonce when removing the active track', () => {
    const t1 = makeTrack('t-1', 'Opening', 120);
    const t2 = makeTrack('t-1', 'Opening Reprise', 245);
    const t3 = makeTrack('t-3', 'Finale', 180);

    const store = useMusicPlayerStore.getState();
    store.playTrack(t1, [t1, t2, t3], 0);
    const initialNonce = useMusicPlayerStore.getState().playNonce;
    useMusicPlayerStore.getState().syncTime(42, 120);
    useMusicPlayerStore.getState().seek(40);

    useMusicPlayerStore.getState().removeFromQueue(0);

    const next = useMusicPlayerStore.getState();
    expect(next.queue.map((t) => t.Name)).toEqual(['Opening Reprise', 'Finale']);
    expect(next.currentIndex).toBe(0);
    expect(next.currentTimeSec).toBe(0);
    expect(next.durationSec).toBe(245);
    expect(next.pendingSeekSec).toBeNull();
    expect(next.buffering).toBe(true);
    expect(next.playNonce).toBe(initialNonce + 1);
  });

  it('clears playback clocks and closes nowPlayingOpen when the last track is removed', () => {
    const t1 = makeTrack('t-1', 'Solo', 95);
    const store = useMusicPlayerStore.getState();
    store.playTrack(t1, [t1], 0);
    store.setNowPlayingOpen(true);
    store.syncTime(50, 95);

    store.removeFromQueue(0);

    const next = useMusicPlayerStore.getState();
    expect(next.queue).toEqual([]);
    expect(next.currentIndex).toBe(-1);
    expect(next.playing).toBe(false);
    expect(next.buffering).toBe(false);
    expect(next.currentTimeSec).toBe(0);
    expect(next.durationSec).toBe(0);
    expect(next.nowPlayingOpen).toBe(false);
  });

  it('preserves currentIndex alignment across reorderQueue moves', () => {
    const tracks = [
      makeTrack('t-1', 'One', 100),
      makeTrack('t-2', 'Two', 100),
      makeTrack('t-3', 'Three', 100)
    ];

    const store = useMusicPlayerStore.getState();
    store.playTrack(tracks[1]!, tracks, 1);
    store.reorderQueue(2, 0);

    const next = useMusicPlayerStore.getState();
    expect(next.queue.map((t) => t.Id)).toEqual(['t-3', 't-1', 't-2']);
    expect(next.currentIndex).toBe(2);
    expect(next.queue[next.currentIndex]?.Id).toBe('t-2');
  });

  it('setTrackFavorite updates all matching queue entries, persists, and ignores unrelated tracks', () => {
    const t1a = makeTrack('t-1', 'First', 100);
    const t2 = makeTrack('t-2', 'Second', 120);
    const t1b = makeTrack('t-1', 'First Encore', 110);

    const store = useMusicPlayerStore.getState();
    store.playTrack(t1a, [t1a, t2, t1b], 0);
    store.setTrackFavorite('t-1', true);

    const updated = useMusicPlayerStore.getState();
    expect(updated.queue[0]?.UserData?.IsFavorite).toBe(true);
    expect(updated.queue[1]?.UserData?.IsFavorite).toBeUndefined();
    expect(updated.queue[2]?.UserData?.IsFavorite).toBe(true);

    const persistedRaw = window.localStorage.getItem('obsidian.music.state.v1');
    expect(persistedRaw).toBeTruthy();
    const persisted = JSON.parse(persistedRaw!) as { queue: BaseItemDto[] };
    expect(persisted.queue[0]?.UserData?.IsFavorite).toBe(true);
    expect(persisted.queue[2]?.UserData?.IsFavorite).toBe(true);

    // No-op if already set to desired state
    const queueBeforeNoop = useMusicPlayerStore.getState().queue;
    useMusicPlayerStore.getState().setTrackFavorite('t-1', true);
    expect(useMusicPlayerStore.getState().queue).toBe(queueBeforeNoop);
  });
});

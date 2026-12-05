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

  it('only starts the most recent mix when requests finish out of order', async () => {
    const store = useMusicPlayerStore.getState();
    const older = Promise.withResolvers<BaseItemDto[]>();
    const newer = Promise.withResolvers<BaseItemDto[]>();
    const olderMix = store.playMix(() => older.promise);
    const newerMix = store.playMix(() => newer.promise);

    const latestTrack = makeTrack('newer', 'Newer Mix', 100);
    newer.resolve([latestTrack]);
    await expect(newerMix).resolves.toBe('started');
    older.resolve([makeTrack('older', 'Older Mix', 100)]);
    await expect(olderMix).resolves.toBe('superseded');
    expect(useMusicPlayerStore.getState().queue).toEqual([latestTrack]);
  });

  it('suppresses errors from superseded mixes and reports errors from the current mix', async () => {
    const store = useMusicPlayerStore.getState();
    const pending = Promise.withResolvers<BaseItemDto[]>();
    const mix = store.playMix(() => pending.promise);
    const selectedTrack = makeTrack('selected', 'Selected Track', 100);
    store.playTrack(selectedTrack);

    pending.reject(new Error('Superseded request failed'));
    await expect(mix).resolves.toBe('superseded');
    expect(useMusicPlayerStore.getState().queue).toEqual([selectedTrack]);

    await expect(store.playMix(() => Promise.reject(new Error('Current request failed'))))
      .rejects.toThrow('Current request failed');
    await expect(store.playMix(() => Promise.resolve([]))).resolves.toBe('empty');
    expect(useMusicPlayerStore.getState().queue).toEqual([selectedTrack]);
  });

  it.each(['pause', 'next', 'clearQueue', 'resetForSessionChange'] as const)(
    'prevents a pending mix from playing after %s',
    async (command) => {
      const store = useMusicPlayerStore.getState();
      store.playQueue([makeTrack('t-1', 'One', 100), makeTrack('t-2', 'Two', 100)]);
      const pending = Promise.withResolvers<BaseItemDto[]>();
      const mix = store.playMix(() => pending.promise);
      store[command]();

      pending.resolve([makeTrack('mix', 'Mix', 100)]);
      await expect(mix).resolves.toBe('superseded');
      expect(useMusicPlayerStore.getState().queue.some((track) => track.Id === 'mix')).toBe(false);
    }
  );

  it('lets a pending mix start after the previous queue advances automatically', async () => {
    const store = useMusicPlayerStore.getState();
    store.playQueue([makeTrack('t-1', 'One', 100), makeTrack('t-2', 'Two', 100)]);
    const pending = Promise.withResolvers<BaseItemDto[]>();
    const mix = store.playMix(() => pending.promise);
    store.next(true);

    const mixTrack = makeTrack('mix', 'Mix', 100);
    pending.resolve([mixTrack]);
    await expect(mix).resolves.toBe('started');
    expect(useMusicPlayerStore.getState().queue).toEqual([mixTrack]);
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

  it('BH-67: unmuting from zero volume restores last audible or default volume cleanly', () => {
    const store = useMusicPlayerStore.getState();
    store.setVolume(0.36);
    expect(useMusicPlayerStore.getState().volume).toBe(0.36);
    expect(useMusicPlayerStore.getState().muted).toBe(false);

    store.setVolume(0);
    expect(useMusicPlayerStore.getState().volume).toBe(0);
    expect(useMusicPlayerStore.getState().muted).toBe(true);

    store.toggleMute();
    expect(useMusicPlayerStore.getState().volume).toBe(0.36);
    expect(useMusicPlayerStore.getState().muted).toBe(false);

    // Hydrating persisted state with zero volume + muted=false falls back to default 0.9 on toggleMute
    localStorage.setItem(
      'obsidian.music.state.v1',
      JSON.stringify({
        queue: [makeTrack('t-1', 'Persisted', 100)],
        currentIndex: 0,
        volume: 0,
        muted: false,
        shuffle: false,
        repeatMode: 'off',
        crossfadeSeconds: 0
      })
    );
    useMusicPlayerStore.getState().resetForSessionChange();
    useMusicPlayerStore.getState().hydrateFromStorage();
    expect(useMusicPlayerStore.getState().volume).toBe(0);

    useMusicPlayerStore.getState().toggleMute();
    expect(useMusicPlayerStore.getState().volume).toBe(0.9);
    expect(useMusicPlayerStore.getState().muted).toBe(false);
  });

  it('BH-67: clearQueue resets buffering, error, pendingSeekSec, and overlay state', () => {
    const t1 = makeTrack('t-1', 'ClearMe', 180);
    const store = useMusicPlayerStore.getState();
    store.playTrack(t1, [t1], 0);
    store.seek(45);
    store.setNowPlayingOpen(true);
    store.setAudioFlags({ buffering: true, error: 'Decode error' });

    store.clearQueue();

    const cleared = useMusicPlayerStore.getState();
    expect(cleared.queue).toEqual([]);
    expect(cleared.currentIndex).toBe(-1);
    expect(cleared.playing).toBe(false);
    expect(cleared.buffering).toBe(false);
    expect(cleared.error).toBeNull();
    expect(cleared.currentTimeSec).toBe(0);
    expect(cleared.durationSec).toBe(0);
    expect(cleared.pendingSeekSec).toBeNull();
    expect(cleared.nowPlayingOpen).toBe(false);
  });

  it('BH-67: next() at end of queue with repeatMode off clears buffering and queues audio seek to 0', () => {
    const t1 = makeTrack('t-1', 'Finale', 210);
    const store = useMusicPlayerStore.getState();
    store.playTrack(t1, [t1], 0);
    store.setRepeatMode('off');
    store.setShuffle(false);
    store.syncTime(95, 210);
    const seekVersionBefore = useMusicPlayerStore.getState().seekVersion;

    store.next(false);

    const ended = useMusicPlayerStore.getState();
    expect(ended.playing).toBe(false);
    expect(ended.buffering).toBe(false);
    expect(ended.currentTimeSec).toBe(0);
    expect(ended.pendingSeekSec).toBe(0);
    expect(ended.seekVersion).toBe(seekVersionBefore + 1);
  });
});

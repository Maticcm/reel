import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { ObsidianAudioEngine } from '../music/audio-engine';
import { useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';

const sessionSpies = vi.hoisted(() => ({
  reportPlaybackStart: vi.fn().mockResolvedValue(undefined),
  reportPlaybackProgress: vi.fn().mockResolvedValue(undefined),
  reportPlaybackStopped: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('@jellyfin/sdk/lib/utils/api/session-api', () => ({
  getSessionApi: () => sessionSpies
}));

vi.mock('@/orbit/client/orbit-client', () => ({
  trackOrbitMusicEvent: vi.fn().mockResolvedValue(undefined)
}));

describe('ObsidianAudioEngine', () => {
  const initialAuth = useAuthStore.getState();

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionSpies.reportPlaybackStart.mockClear();
    sessionSpies.reportPlaybackProgress.mockClear();
    sessionSpies.reportPlaybackStopped.mockClear();

    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

    const srv = {
      id: 'srv-1',
      name: 'Music Box',
      url: 'https://jellyfin.local',
      version: '10.9.11',
      startupWizardCompleted: true,
      quickConnectEnabled: false,
      branding: {},
      publicUsers: []
    };
    useAuthStore.setState({
      initialized: true,
      servers: [srv],
      activeServerUrl: srv.url,
      sessions: {
        [srv.url]: {
          accessToken: 'music-token',
          user: { Id: 'u-music', Name: 'Listener' }
        }
      }
    });
    useMusicPlayerStore.getState().resetForSessionChange();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    useMusicPlayerStore.getState().resetForSessionChange();
    useAuthStore.setState(initialAuth);
  });

  it('does not leave audio stuck silent when seeking mid-crossfade (BH-10)', async () => {
    render(<ObsidianAudioEngine />);
    const audio = document.querySelector('audio[data-obsidian-audio="true"]') as HTMLAudioElement;
    expect(audio).toBeTruthy();

    const track: BaseItemDto = {
      Id: 'track-1',
      Name: 'Neon Horizon',
      Type: 'Audio',
      RunTimeTicks: 180 * 10_000_000
    };

    act(() => {
      useMusicPlayerStore.getState().setVolume(0.9);
      useMusicPlayerStore.getState().setCrossfadeSeconds(4);
      useMusicPlayerStore.getState().playTrack(track);
    });

    // Mid-fade volume starts low
    expect(audio.volume).toBe(0);

    // Trigger an explicit seek mid-crossfade (used to cancel the fade timer permanently)
    act(() => {
      useMusicPlayerStore.getState().seek(42);
    });

    // Advance past the 2s fade-in duration
    act(() => {
      vi.advanceTimersByTime(2_500);
    });

    expect(audio.volume).toBeCloseTo(0.9, 2);
  });

  it('reloads src when replaying a track after clearQueue cleared audio (BH-11)', () => {
    render(<ObsidianAudioEngine />);
    const audio = document.querySelector('audio[data-obsidian-audio="true"]') as HTMLAudioElement;

    const track: BaseItemDto = {
      Id: 'track-repeat',
      Name: 'Orbital Pulse',
      Type: 'Audio',
      RunTimeTicks: 120 * 10_000_000
    };

    act(() => {
      useMusicPlayerStore.getState().playTrack(track);
    });
    expect(audio.getAttribute('src')).toContain('track-repeat');

    act(() => {
      useMusicPlayerStore.getState().clearQueue();
    });
    expect(audio.getAttribute('src')).toBeNull();
    expect(audio.dataset.trackId).toBeUndefined();

    act(() => {
      useMusicPlayerStore.getState().playTrack(track);
    });
    expect(audio.getAttribute('src')).toContain('track-repeat');
  });

  it('BH-68: allows retrying a track after primary and fallback streams both fail', () => {
    render(<ObsidianAudioEngine />);
    const audio = document.querySelector('audio[data-obsidian-audio="true"]') as HTMLAudioElement;
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play');
    const loadSpy = vi.spyOn(HTMLMediaElement.prototype, 'load');

    const track: BaseItemDto = {
      Id: 'track-retry',
      Name: 'Retry Anthem',
      Type: 'Audio',
      RunTimeTicks: 180 * 10_000_000
    };

    act(() => {
      useMusicPlayerStore.getState().playTrack(track);
    });
    expect(audio.getAttribute('src')).toContain('/universal');

    // Primary error switches to fallback stream.mp3
    act(() => {
      fireEvent.error(audio);
    });
    expect(audio.getAttribute('src')).toContain('/stream.mp3');

    // Fallback error pauses playback and surfaces error
    act(() => {
      fireEvent.error(audio);
    });
    expect(useMusicPlayerStore.getState().playing).toBe(false);
    expect(useMusicPlayerStore.getState().error).toBeTruthy();

    playSpy.mockClear();
    loadSpy.mockClear();

    // User retries playback -> resets to primary /universal and invokes load() + play()
    act(() => {
      useMusicPlayerStore.getState().togglePlay();
    });
    expect(audio.getAttribute('src')).toContain('/universal');
    expect(loadSpy).toHaveBeenCalledTimes(1);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(useMusicPlayerStore.getState().error).toBeNull();
    expect(useMusicPlayerStore.getState().buffering).toBe(true);

    act(() => {
      fireEvent.playing(audio);
    });
    expect(useMusicPlayerStore.getState().buffering).toBe(false);
    expect(useMusicPlayerStore.getState().playing).toBe(true);
  });

  it('BH-68: resets playing on non-abort play() rejection and preserves playing on AbortError', async () => {
    render(<ObsidianAudioEngine />);
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play');

    playSpy.mockRejectedValueOnce(new DOMException('Autoplay blocked', 'NotAllowedError'));
    act(() => {
      useMusicPlayerStore.getState().playTrack({
        Id: 'track-blocked',
        Name: 'Blocked',
        Type: 'Audio',
        RunTimeTicks: 100 * 10_000_000
      });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(useMusicPlayerStore.getState().playing).toBe(false);
    expect(useMusicPlayerStore.getState().buffering).toBe(false);

    playSpy.mockRejectedValueOnce(new DOMException('Interrupted by new load', 'AbortError'));
    act(() => {
      useMusicPlayerStore.getState().playTrack({
        Id: 'track-abort',
        Name: 'Interrupted',
        Type: 'Audio',
        RunTimeTicks: 100 * 10_000_000
      });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(useMusicPlayerStore.getState().playing).toBe(true);
  });

  it('reloads a failed track when Play is pressed again', () => {
    const { container, unmount } = render(<ObsidianAudioEngine />);
    const audio = container.querySelector('audio')!;
    const track: BaseItemDto = { Id: 'retry-track', Name: 'Retry Track', Type: 'Audio' };
    const sourcePath = () => new URL(audio.src).pathname;

    act(() => useMusicPlayerStore.getState().playTrack(track));
    expect(sourcePath()).toBe('/Audio/retry-track/universal');

    act(() => { audio.dispatchEvent(new Event('error')); });
    expect(sourcePath()).toBe('/Audio/retry-track/stream.mp3');
    act(() => { audio.dispatchEvent(new Event('error')); });
    expect(useMusicPlayerStore.getState()).toMatchObject({
      playing: false,
      error: 'Unable to decode or stream this audio track in the current browser.'
    });

    act(() => useMusicPlayerStore.getState().togglePlay());
    expect(sourcePath()).toBe('/Audio/retry-track/universal');
    expect(useMusicPlayerStore.getState()).toMatchObject({ playing: true, error: null });

    act(() => { audio.dispatchEvent(new Event('error')); });
    expect(sourcePath()).toBe('/Audio/retry-track/stream.mp3');
    act(() => { audio.dispatchEvent(new Event('error')); });
    expect(useMusicPlayerStore.getState().playing).toBe(false);
    unmount();
  });

  it('BH-78: reports pause/resume progress, track-switch/ended/unmount stop telemetry, and repeat-one restarts', () => {
    const { container, unmount } = render(<ObsidianAudioEngine />);
    const audio = container.querySelector('audio')!;
    const t1: BaseItemDto = { Id: 'trk-1', Name: 'Track 1', Type: 'Audio', RunTimeTicks: 100 * 10_000_000 };
    const t2: BaseItemDto = { Id: 'trk-2', Name: 'Track 2', Type: 'Audio', RunTimeTicks: 200 * 10_000_000 };

    // 1. Start Track 1
    act(() => {
      useMusicPlayerStore.getState().playQueue([t1, t2], 0);
    });
    act(() => {
      fireEvent.playing(audio);
    });
    expect(sessionSpies.reportPlaybackStart).toHaveBeenCalledTimes(1);
    expect(sessionSpies.reportPlaybackStart).toHaveBeenCalledWith({
      playbackStartInfo: { ItemId: 'trk-1', IsPaused: false, PositionTicks: 0 }
    });

    // Advance time and pause/resume -> reports IsPaused: true then IsPaused: false
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 42 });
    Object.defineProperty(audio, 'duration', { configurable: true, writable: true, value: 100 });
    act(() => {
      fireEvent.timeUpdate(audio);
      useMusicPlayerStore.getState().pause();
    });
    expect(sessionSpies.reportPlaybackProgress).toHaveBeenCalledWith({
      playbackProgressInfo: { ItemId: 'trk-1', PositionTicks: 42 * 10_000_000, IsPaused: true }
    });

    act(() => {
      useMusicPlayerStore.getState().resume();
    });
    act(() => {
      fireEvent.playing(audio);
    });
    expect(sessionSpies.reportPlaybackProgress).toHaveBeenLastCalledWith({
      playbackProgressInfo: { ItemId: 'trk-1', PositionTicks: 42 * 10_000_000, IsPaused: false }
    });

    // 2. Skip to Track 2 -> reports stop on Track 1 before Track 2 starts
    act(() => {
      useMusicPlayerStore.getState().next(false);
    });
    expect(sessionSpies.reportPlaybackStopped).toHaveBeenCalledWith({
      playbackStopInfo: { ItemId: 'trk-1', PositionTicks: 42 * 10_000_000 }
    });

    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 0 });
    Object.defineProperty(audio, 'duration', { configurable: true, writable: true, value: 200 });
    act(() => {
      fireEvent.playing(audio);
    });
    expect(sessionSpies.reportPlaybackStart).toHaveBeenLastCalledWith({
      playbackStartInfo: { ItemId: 'trk-2', IsPaused: false, PositionTicks: 0 }
    });

    // 3. Complete Track 2 with repeat-one -> reports stop at full 200s and re-arms start on replay
    sessionSpies.reportPlaybackStopped.mockClear();
    sessionSpies.reportPlaybackStart.mockClear();
    act(() => {
      useMusicPlayerStore.getState().setRepeatMode('one');
      fireEvent.ended(audio);
    });
    expect(sessionSpies.reportPlaybackStopped).toHaveBeenCalledWith({
      playbackStopInfo: { ItemId: 'trk-2', PositionTicks: 200 * 10_000_000 }
    });

    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 0 });
    act(() => {
      fireEvent.playing(audio);
    });
    expect(sessionSpies.reportPlaybackStart).toHaveBeenCalledWith({
      playbackStartInfo: { ItemId: 'trk-2', IsPaused: false, PositionTicks: 0 }
    });

    // 4. Revoking auth triggers stop immediately using captured session; abrupt unmount while playing also reports stopped
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 15 });
    sessionSpies.reportPlaybackStopped.mockClear();
    act(() => {
      fireEvent.timeUpdate(audio);
      useAuthStore.setState({ sessions: {} });
    });
    expect(sessionSpies.reportPlaybackStopped).toHaveBeenCalledWith({
      playbackStopInfo: { ItemId: 'trk-2', PositionTicks: 15 * 10_000_000 }
    });

    const srv = {
      id: 'srv-1',
      name: 'Music Box',
      url: 'https://jellyfin.local',
      version: '10.9.11',
      startupWizardCompleted: true,
      quickConnectEnabled: false,
      branding: {},
      publicUsers: []
    };
    useAuthStore.setState({
      servers: [srv],
      activeServerUrl: srv.url,
      sessions: { [srv.url]: { accessToken: 'music-token', user: { Id: 'u-music', Name: 'Listener' } } }
    });
    act(() => {
      useMusicPlayerStore.getState().playTrack(t1);
    });
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 0 });
    act(() => {
      fireEvent.playing(audio);
    });
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 22 });
    sessionSpies.reportPlaybackStopped.mockClear();
    act(() => {
      fireEvent.timeUpdate(audio);
    });
    unmount();
    expect(sessionSpies.reportPlaybackStopped).toHaveBeenCalledWith({
      playbackStopInfo: { ItemId: 'trk-1', PositionTicks: 22 * 10_000_000 }
    });
  });

  it('BH-78: clears MediaSession metadata, playbackState, and action handlers on clearQueue and unmount', () => {
    const setActionHandler = vi.fn();
    const setPositionState = vi.fn();
    const fakeMediaSession = {
      metadata: null as unknown,
      playbackState: 'none',
      setActionHandler,
      setPositionState
    };
    const originalMediaSession = navigator.mediaSession;
    const originalMediaMetadata = globalThis.MediaMetadata;

    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: fakeMediaSession
    });
    vi.stubGlobal(
      'MediaMetadata',
      class MockMediaMetadata {
        constructor(public init: Record<string, unknown>) {}
      }
    );

    try {
      const { unmount } = render(<ObsidianAudioEngine />);
      const track: BaseItemDto = { Id: 'ms-1', Name: 'Session Track', Album: 'Glass LP', Type: 'Audio' };

      act(() => {
        useMusicPlayerStore.getState().playTrack(track);
      });
      expect(fakeMediaSession.metadata).toBeTruthy();
      expect(fakeMediaSession.playbackState).toBe('playing');
      expect(setActionHandler.mock.calls.some(([action, fn]) => action === 'play' && typeof fn === 'function')).toBe(true);

      setActionHandler.mockClear();
      act(() => {
        useMusicPlayerStore.getState().clearQueue();
      });
      expect(fakeMediaSession.metadata).toBeNull();
      expect(fakeMediaSession.playbackState).toBe('none');
      expect(setPositionState).toHaveBeenCalled();
      expect(setActionHandler).toHaveBeenCalledTimes(8);
      for (const [, handler] of setActionHandler.mock.calls) {
        expect(handler).toBeNull();
      }

      // Also cleans up when unmounted abruptly while playing
      act(() => {
        useMusicPlayerStore.getState().playTrack(track);
      });
      expect(fakeMediaSession.metadata).toBeTruthy();
      setActionHandler.mockClear();
      unmount();
      expect(fakeMediaSession.metadata).toBeNull();
      expect(fakeMediaSession.playbackState).toBe('none');
      expect(setActionHandler).toHaveBeenCalledTimes(8);
    } finally {
      Object.defineProperty(navigator, 'mediaSession', {
        configurable: true,
        value: originalMediaSession
      });
      if (originalMediaMetadata) {
        vi.stubGlobal('MediaMetadata', originalMediaMetadata);
      } else {
        vi.unstubAllGlobals();
      }
    }
  });
});

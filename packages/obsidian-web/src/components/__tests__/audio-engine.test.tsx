import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { ObsidianAudioEngine } from '../music/audio-engine';
import { useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';

vi.mock('@/orbit/client/orbit-client', () => ({
  trackOrbitMusicEvent: vi.fn().mockResolvedValue(undefined)
}));

describe('ObsidianAudioEngine', () => {
  const initialAuth = useAuthStore.getState();

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();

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
});

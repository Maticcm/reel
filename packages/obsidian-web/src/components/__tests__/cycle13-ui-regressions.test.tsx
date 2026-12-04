import { fireEvent, render, screen } from '@testing-library/react';
import { PlayMethod } from '@jellyfin/sdk/lib/generated-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedFns = vi.hoisted(() => ({
  routerPush: vi.fn(),
  routerReplace: vi.fn(),
  routerBack: vi.fn(),
  updatePreferences: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('next/dynamic', () => ({
  default: () => () => null
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockedFns.routerPush,
    replace: mockedFns.routerReplace,
    back: mockedFns.routerBack,
    prefetch: vi.fn()
  })
}));

vi.mock('@/store/preferences-store', async () => {
  const actual = await vi.importActual<typeof import('@/store/preferences-store')>(
    '@/store/preferences-store'
  );
  return {
    ...actual,
    usePreferencesStore: (selector: (s: Record<string, unknown>) => unknown) =>
      selector({
        glassQuality: 'medium',
        maxStreamingBitrate: 120_000_000,
        introSkipMode: 'button',
        autoPlayNext: true,
        preferredAudioLang: '',
        preferredSubtitleLang: '',
        updatePreferences: mockedFns.updatePreferences
      })
  };
});

import { VideoPlayer } from '@/components/player/video-player';
import { useAuthStore } from '@/store/auth-store';
import { usePlaybackStore } from '@/store/playback-store';

function seedAuth() {
  const serverUrl = 'https://jf-c13.local';
  useAuthStore.setState({
    initialized: true,
    initializing: false,
    servers: [
      {
        id: 'srv-c13',
        name: 'Cycle 13 JF',
        url: serverUrl,
        version: '10.10.1',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      }
    ],
    activeServerUrl: serverUrl,
    sessions: {
      [serverUrl]: {
        accessToken: 'tok-c13',
        user: {
          Id: 'user-c13',
          Name: 'C13Tester',
          Policy: {
            IsAdministrator: false,
            AuthenticationProviderId: 'default',
            PasswordResetProviderId: 'default'
          }
        }
      }
    }
  });
}

describe('Cycle 13 UI and player regressions (BH-50)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    seedAuth();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });

  it('BH-50: settings quality and compatibility toggles preserve active tracks, explicit subtitle off, queue, and live timestamp', () => {
    const startPlaybackMock = vi.fn().mockResolvedValue(undefined);
    const queue = [
      { Id: 'ep-1', Name: 'Episode One', IndexNumber: 1 },
      { Id: 'ep-2', Name: 'Episode Two', IndexNumber: 2 }
    ];
    usePlaybackStore.setState({
      loading: false,
      error: null,
      item: { Id: 'ep-1', Name: 'Episode One', RunTimeTicks: 3000 * 10_000_000 },
      mediaSource: {
        Id: 'src-ep1',
        SupportsDirectPlay: true,
        SupportsDirectStream: true,
        SupportsTranscoding: true
      },
      streamUrl: null,
      playMethod: PlayMethod.DirectPlay,
      audioStreams: [],
      subtitleStreams: [],
      externalSubtitles: [],
      activeAudioIndex: 2,
      activeSubtitleIndex: null,
      chapters: [],
      segments: [],
      queue,
      queueIndex: 0,
      currentTimeSec: 185,
      durationSec: 300,
      paused: false,
      buffering: false,
      playbackRate: 1,
      volume: 1,
      muted: false,
      forceTranscode: false,
      startPlayback: startPlaybackMock,
      stopPlayback: vi.fn().mockResolvedValue(undefined),
      reportPlaybackProgress: vi.fn().mockResolvedValue(undefined)
    });

    render(<VideoPlayer itemId="ep-1" />);
    startPlaybackMock.mockClear();

    const video = document.querySelector('video')!;
    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get: () => 210,
      set: () => {}
    });

    // 1. Toggle compatibility transcode ON -> preserves audio=2, explicit subtitle=null, queue, and live time (210s)
    fireEvent.click(screen.getByRole('button', { name: 'Playback speed and stream quality' }));
    fireEvent.click(screen.getByRole('button', { name: 'Switch to compatibility transcode' }));

    expect(startPlaybackMock).toHaveBeenNthCalledWith(
      1,
      'ep-1',
      expect.objectContaining({
        mediaSourceId: 'src-ep1',
        audioStreamIndex: 2,
        subtitleStreamIndex: null,
        forceTranscode: true,
        startTicks: 2_100_000_000,
        queue
      })
    );

    // Simulate store updating to forceTranscode=true and switching quality
    usePlaybackStore.setState({ forceTranscode: true, activeSubtitleIndex: null, activeAudioIndex: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Playback speed and stream quality' }));
    fireEvent.click(screen.getByRole('button', { name: '4K High (40 Mbps)' }));

    expect(startPlaybackMock).toHaveBeenNthCalledWith(
      2,
      'ep-1',
      expect.objectContaining({
        mediaSourceId: 'src-ep1',
        audioStreamIndex: 2,
        subtitleStreamIndex: null,
        forceTranscode: true,
        maxStreamingBitrate: 40_000_000,
        startTicks: 2_100_000_000,
        queue
      })
    );
    expect(mockedFns.updatePreferences).toHaveBeenCalledWith({ maxStreamingBitrate: 40_000_000 });

    // Toggle back to auto-detect
    fireEvent.click(screen.getByRole('button', { name: 'Playback speed and stream quality' }));
    fireEvent.click(screen.getByRole('button', { name: 'Return to direct play auto-detect' }));

    expect(startPlaybackMock).toHaveBeenNthCalledWith(
      3,
      'ep-1',
      expect.objectContaining({
        audioStreamIndex: 2,
        subtitleStreamIndex: null,
        forceTranscode: false,
        startTicks: 2_100_000_000,
        queue
      })
    );
  });

  it('BH-50: Chapters & Queue selection updates route via router.replace for other items and seeks to 0 for active item', () => {
    const startPlaybackMock = vi.fn().mockResolvedValue(undefined);
    const queue = [
      { Id: 'ep-1', Name: 'Episode One', IndexNumber: 1 },
      { Id: 'ep 2/special', Name: 'Episode Two Special', IndexNumber: 2 }
    ];
    usePlaybackStore.setState({
      loading: false,
      error: null,
      item: { Id: 'ep-1', Name: 'Episode One', RunTimeTicks: 3000 * 10_000_000 },
      mediaSource: { Id: 'src-ep1' },
      streamUrl: null,
      playMethod: PlayMethod.DirectPlay,
      audioStreams: [],
      subtitleStreams: [],
      externalSubtitles: [],
      activeAudioIndex: 0,
      activeSubtitleIndex: null,
      chapters: [],
      segments: [],
      queue,
      queueIndex: 0,
      currentTimeSec: 90,
      durationSec: 300,
      paused: false,
      buffering: false,
      playbackRate: 1,
      volume: 1,
      muted: false,
      forceTranscode: false,
      startPlayback: startPlaybackMock,
      stopPlayback: vi.fn().mockResolvedValue(undefined),
      reportPlaybackProgress: vi.fn().mockResolvedValue(undefined)
    });

    render(<VideoPlayer itemId="ep-1" />);
    startPlaybackMock.mockClear();

    const video = document.querySelector('video')!;
    let currentTimeValue = 90;
    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get: () => currentTimeValue,
      set: (val: number) => {
        currentTimeValue = val;
      }
    });

    // Clicking another queued item navigates cleanly rather than calling startPlayback with stale route itemId
    fireEvent.click(screen.getByRole('button', { name: 'Chapters and Up Next queue' }));
    fireEvent.click(screen.getByRole('button', { name: '2. Episode Two Special' }));

    expect(mockedFns.routerReplace).toHaveBeenCalledWith(
      '/watch/ep%202%2Fspecial?t=0',
      { scroll: false }
    );
    expect(startPlaybackMock).not.toHaveBeenCalled();

    // Clicking the currently playing episode seeks to 0 instead of restarting route/session
    fireEvent.click(screen.getByRole('button', { name: 'Chapters and Up Next queue' }));
    fireEvent.click(screen.getByRole('button', { name: '1. Episode One' }));

    expect(mockedFns.routerReplace).toHaveBeenCalledTimes(1);
    expect(startPlaybackMock).not.toHaveBeenCalled();
    expect(currentTimeValue).toBe(0);
  });
});

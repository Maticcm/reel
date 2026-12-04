import { Suspense, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PlayMethod } from '@jellyfin/sdk/lib/generated-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockedFns = vi.hoisted(() => ({
  routerPush: vi.fn(),
  routerReplace: vi.fn(),
  routerBack: vi.fn(),
  updatePreferences: vi.fn().mockResolvedValue(undefined),
  fetchMusicGenreDetail: vi.fn()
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
  }),
  usePathname: () => '/music/genre/Synthwave'
}));

vi.mock('@/lib/jellyfin/music-queries', async () => {
  const actual = await vi.importActual<typeof import('@/lib/jellyfin/music-queries')>(
    '@/lib/jellyfin/music-queries'
  );
  return {
    ...actual,
    fetchMusicGenreDetail: mockedFns.fetchMusicGenreDetail
  };
});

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

import MusicGenrePage from '@/app/music/genre/[name]/page';
import { PlayerTimeline } from '@/components/player/player-timeline';
import { VideoPlayer } from '@/components/player/video-player';
import { useAuthStore } from '@/store/auth-store';
import { usePlaybackStore } from '@/store/playback-store';

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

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

describe('Cycle 13 UI and player regressions (BH-50..BH-52)', () => {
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

  it('BH-51: MusicGenrePage handles malformed percent-encoding without crashing and renders Retry error + empty states', async () => {
    mockedFns.fetchMusicGenreDetail.mockResolvedValue({
      albums: [],
      tracks: []
    });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>Loading route</div>}>
          <MusicGenrePage params={Promise.resolve({ name: '100%Rock%ZZ' })} />
        </Suspense>
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: '100%Rock%ZZ' })).toBeInTheDocument();
    });
    expect(screen.getByText('No albums or songs found in this genre.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse Music' })).toHaveAttribute('href', '/music');

    // Now test error recovery via Retry button
    mockedFns.fetchMusicGenreDetail
      .mockRejectedValueOnce(new Error('Genre index offline'))
      .mockResolvedValueOnce({
        albums: [{ Id: 'alb-1', Name: 'Neon Waves', Type: 'MusicAlbum' }],
        tracks: []
      });

    await act(async () => {
      renderWithQuery(
        <Suspense fallback={<div>Loading route</div>}>
          <MusicGenrePage params={Promise.resolve({ name: 'Synthwave' })} />
        </Suspense>
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Genre index offline');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Albums' })).toBeInTheDocument();
    });
    expect(screen.getByText('Neon Waves')).toBeInTheDocument();
  });

  it('BH-52: PlayerTimeline cancels cleanly on pointercancel/lostPointerCapture without seeking to drag preview and ignores scrubs at duration 0', () => {
    const onScrubStart = vi.fn();
    const onScrubPreview = vi.fn();
    const onScrubCommit = vi.fn();
    const onScrubCancel = vi.fn();

    const { rerender, unmount } = render(
      <PlayerTimeline
        currentTimeSec={30}
        durationSec={300}
        bufferedRanges={[]}
        chapters={[]}
        segments={[]}
        onScrubStart={onScrubStart}
        onScrubPreview={onScrubPreview}
        onScrubCommit={onScrubCommit}
        onScrubCancel={onScrubCancel}
      />
    );

    const slider = screen.getByRole('slider', { name: 'Seek timeline' });
    slider.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 300,
        height: 44,
        right: 300,
        bottom: 44,
        x: 0,
        y: 0,
        toJSON: () => ({})
      }) as DOMRect;

    // 1. Start drag at 30s and preview 200s (simulating VideoPlayer passing scrubPreviewSec back as currentTimeSec)
    fireEvent.pointerDown(slider, { button: 0, pointerType: 'mouse', clientX: 200 });
    rerender(
      <PlayerTimeline
        currentTimeSec={200}
        durationSec={300}
        bufferedRanges={[]}
        chapters={[]}
        segments={[]}
        onScrubStart={onScrubStart}
        onScrubPreview={onScrubPreview}
        onScrubCommit={onScrubCommit}
        onScrubCancel={onScrubCancel}
      />
    );

    fireEvent.pointerCancel(slider, { pointerType: 'mouse', clientX: 200 });
    expect(onScrubCancel).toHaveBeenCalledTimes(1);
    expect(onScrubCommit).not.toHaveBeenCalled();

    // 2. Without onScrubCancel, pointercancel must restore the original dragStartTime (30s), NOT the previewed 200s
    rerender(
      <PlayerTimeline
        currentTimeSec={30}
        durationSec={300}
        bufferedRanges={[]}
        chapters={[]}
        segments={[]}
        onScrubPreview={onScrubPreview}
        onScrubCommit={onScrubCommit}
      />
    );
    fireEvent.pointerDown(slider, { button: 0, pointerType: 'mouse', clientX: 250 });
    rerender(
      <PlayerTimeline
        currentTimeSec={250}
        durationSec={300}
        bufferedRanges={[]}
        chapters={[]}
        segments={[]}
        onScrubPreview={onScrubPreview}
        onScrubCommit={onScrubCommit}
      />
    );
    fireEvent.pointerCancel(slider, { pointerType: 'mouse', clientX: 250 });
    expect(onScrubCommit).toHaveBeenCalledWith(30);

    // 3. Lost pointer capture also invokes onScrubCancel without committing mid-drag seek
    onScrubCommit.mockClear();
    onScrubCancel.mockClear();
    rerender(
      <PlayerTimeline
        currentTimeSec={45}
        durationSec={300}
        bufferedRanges={[]}
        chapters={[]}
        segments={[]}
        onScrubPreview={onScrubPreview}
        onScrubCommit={onScrubCommit}
        onScrubCancel={onScrubCancel}
      />
    );
    fireEvent.pointerDown(slider, { button: 0, pointerType: 'mouse', clientX: 150 });
    fireEvent.lostPointerCapture(slider);
    expect(onScrubCancel).toHaveBeenCalledTimes(1);
    expect(onScrubCommit).not.toHaveBeenCalled();

    unmount();

    // 4. Unknown/zero duration guards pointer and keyboard scrubbing completely
    onScrubPreview.mockClear();
    onScrubCommit.mockClear();
    render(
      <PlayerTimeline
        currentTimeSec={0}
        durationSec={0}
        bufferedRanges={[]}
        chapters={[]}
        segments={[]}
        onScrubPreview={onScrubPreview}
        onScrubCommit={onScrubCommit}
      />
    );
    const zeroSlider = screen.getByRole('slider', { name: 'Seek timeline' });
    expect(zeroSlider).toHaveAttribute('aria-valuemax', '0');
    fireEvent.pointerDown(zeroSlider, { button: 0, pointerType: 'mouse', clientX: 100 });
    fireEvent.keyDown(zeroSlider, { key: 'End' });
    fireEvent.keyDown(zeroSlider, { key: 'ArrowRight' });
    expect(onScrubPreview).not.toHaveBeenCalled();
    expect(onScrubCommit).not.toHaveBeenCalled();
  });
});

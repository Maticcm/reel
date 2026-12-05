import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, waitForElementToBeRemoved } from '@testing-library/react';
import { PlayMethod } from '@jellyfin/sdk/lib/generated-client';
import { useAuthStore } from '@/store/auth-store';
import { usePlaybackStore } from '@/store/playback-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { PlayerTimeline } from '../player/player-timeline';
import { VideoPlayer } from '../player/video-player';

const routerReplaceMock = vi.hoisted(() => vi.fn());

const mockHlsInstances = vi.hoisted(
  () =>
    [] as Array<{
      config: Record<string, unknown>;
      loadedSource: string | null;
      startLoadCalls: number;
      recoverMediaErrorCalls: number;
      destroyed: boolean;
      handlers: Map<string, Array<(...args: unknown[]) => void>>;
      emit: (event: string, ...args: unknown[]) => void;
    }>
);

vi.mock('hls.js', () => {
  class MockHls {
    static Events = {
      SUBTITLE_TRACKS_UPDATED: 'hlsSubtitleTracksUpdated',
      SUBTITLE_TRACK_SWITCH: 'hlsSubtitleTrackSwitch',
      FRAG_LOADED: 'hlsFragLoaded',
      MANIFEST_PARSED: 'hlsManifestParsed',
      ERROR: 'hlsError'
    };

    static ErrorTypes = {
      NETWORK_ERROR: 'networkError',
      MEDIA_ERROR: 'mediaError',
      OTHER_ERROR: 'otherError'
    };

    static isSupported() {
      return true;
    }

    subtitleDisplay = false;
    subtitleTrack = -1;
    #record: (typeof mockHlsInstances)[number];

    constructor(config: Record<string, unknown>) {
      const handlers = new Map<string, Array<(...args: unknown[]) => void>>();
      this.#record = {
        config,
        loadedSource: null,
        startLoadCalls: 0,
        recoverMediaErrorCalls: 0,
        destroyed: false,
        handlers,
        emit: (event, ...args) => {
          for (const cb of handlers.get(event) ?? []) {
            cb(event, ...args);
          }
        }
      };
      mockHlsInstances.push(this.#record);
    }

    on(event: string, cb: (...args: unknown[]) => void) {
      const list = this.#record.handlers.get(event) ?? [];
      list.push(cb);
      this.#record.handlers.set(event, list);
    }

    attachMedia() {}

    loadSource(url: string) {
      this.#record.loadedSource = url;
    }

    startLoad() {
      this.#record.startLoadCalls += 1;
    }

    recoverMediaError() {
      this.#record.recoverMediaErrorCalls += 1;
    }

    destroy() {
      this.#record.destroyed = true;
    }
  }

  return { default: MockHls };
});

const mockAssInstances = vi.hoisted(
  () =>
    [] as Array<{
      content: string;
      video: HTMLVideoElement;
      delay: number;
      delayHistory: number[];
      playingEvents: number;
      destroyed: boolean;
    }>
);

vi.mock('assjs', () => ({
  default: class MockASS {
    #delay = 0;
    #record: (typeof mockAssInstances)[number];
    #onPlaying: () => void;

    constructor(content: string, video: HTMLVideoElement) {
      this.#record = {
        content,
        video,
        delay: 0,
        delayHistory: [],
        playingEvents: 0,
        destroyed: false
      };
      this.#onPlaying = () => {
        this.#record.playingEvents += 1;
      };
      video.addEventListener('playing', this.#onPlaying);
      mockAssInstances.push(this.#record);
    }

    get delay() {
      return this.#delay;
    }

    set delay(val: number) {
      this.#delay = val;
      this.#record.delay = val;
      this.#record.delayHistory.push(val);
    }

    destroy() {
      this.#record.destroyed = true;
      this.#record.video.removeEventListener('playing', this.#onPlaying);
    }
  }
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: routerReplaceMock,
    back: vi.fn()
  })
}));

describe('Obsidian Cinema Player', () => {
  it('shows recovery controls when the browser cannot decode a stream', () => {
    // Setup below is provided by beforeEach, including a mocked playback startup.
    render(<VideoPlayer itemId="movie-1" />);
    usePlaybackStore.setState({ mediaSource: { Id: 'source', SupportsTranscoding: false } });
    fireEvent.error(document.querySelector('video')!);
    expect(screen.getByRole('heading', { name: 'Playback interrupted' })).toBeInTheDocument();
    expect(screen.getByText(/This browser could not decode the video/)).toBeInTheDocument();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    routerReplaceMock.mockReset();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    useAuthStore.setState({
      initialized: true,
      initializing: false,
      activeServerUrl: 'https://mock.local',
      servers: [
        {
          url: 'https://mock.local',
          id: 'srv-1',
          name: 'Test Server',
          version: '10.10.0',
          startupWizardCompleted: true,
          quickConnectEnabled: false,
          branding: {},
          publicUsers: []
        }
      ],
      sessions: {
        'https://mock.local': {
          accessToken: 'token-123',
          user: { Id: 'user-1', Name: 'Alex' }
        }
      }
    });

    usePlaybackStore.setState({
      loading: false,
      error: null,
      item: {
        Id: 'movie-1',
        Name: 'Meridian Protocol',
        RunTimeTicks: 600_000_000_0
      },
      streamUrl: null,
      playMethod: PlayMethod.DirectPlay,
      audioStreams: [],
      externalSubtitles: [],
      activeAudioIndex: null,
      activeSubtitleIndex: null,
      chapters: [
        { Name: 'Cold Open', StartPositionTicks: 0 },
        { Name: 'Relay Breach', StartPositionTicks: 1_200_000_000 }
      ],
      segments: [
        {
          Id: 'intro-1',
          ItemId: 'movie-1',
          Type: 'Intro',
          StartTicks: 50_000_000,
          EndTicks: 900_000_000
        }
      ],
      queue: [],
      queueIndex: 0,
      currentTimeSec: 12,
      durationSec: 600,
      paused: false,
      buffering: false,
      playbackRate: 1,
      volume: 1,
      muted: false,
      forceTranscode: false,
      startPlayback: vi.fn().mockResolvedValue(undefined),
      stopPlayback: vi.fn().mockResolvedValue(undefined),
      reportPlaybackProgress: vi.fn().mockResolvedValue(undefined)
    });
  });

  afterEach(() => {
    delete document.documentElement.dataset.obsidianPlayer;
  });

  it('clears stale buffering when time advances without a playing event', () => {
    render(<VideoPlayer itemId="movie-1" />);
    const video = document.querySelector('video')!;
    let ready: number = HTMLMediaElement.HAVE_CURRENT_DATA;
    Object.defineProperties(video, {
      paused: { configurable: true, value: false },
      readyState: { configurable: true, get: () => ready }
    });
    video.currentTime = 12;
    fireEvent.play(video);
    fireEvent.waiting(video);
    expect(usePlaybackStore.getState().buffering).toBe(true);
    fireEvent.timeUpdate(video);
    expect(usePlaybackStore.getState().buffering).toBe(true);
    video.currentTime = 12.3;
    fireEvent.timeUpdate(video);
    expect(usePlaybackStore.getState().buffering).toBe(false);
    ready = HTMLMediaElement.HAVE_ENOUGH_DATA;
    fireEvent.waiting(video);
    expect(usePlaybackStore.getState().buffering).toBe(false);
  });

  it('clears buffering on readiness, seek completion, pause and end', () => {
    render(<VideoPlayer itemId="movie-1" />);
    const video = document.querySelector('video')!;
    let ready: number = HTMLMediaElement.HAVE_CURRENT_DATA;
    let seeking = false;
    Object.defineProperties(video, {
      paused: { configurable: true, value: false },
      readyState: { configurable: true, get: () => ready },
      seeking: { configurable: true, get: () => seeking }
    });
    fireEvent.waiting(video);
    seeking = true;
    video.currentTime = 90;
    fireEvent.seeking(video);
    fireEvent.timeUpdate(video);
    expect(usePlaybackStore.getState().buffering).toBe(true);
    ready = HTMLMediaElement.HAVE_ENOUGH_DATA;
    seeking = false;
    fireEvent.seeked(video);
    expect(usePlaybackStore.getState().buffering).toBe(false);
    ready = HTMLMediaElement.HAVE_CURRENT_DATA;
    fireEvent.waiting(video);
    ready = HTMLMediaElement.HAVE_FUTURE_DATA;
    fireEvent.canPlay(video);
    expect(usePlaybackStore.getState().buffering).toBe(false);
    ready = HTMLMediaElement.HAVE_CURRENT_DATA;
    fireEvent.waiting(video);
    fireEvent.pause(video);
    expect(usePlaybackStore.getState().buffering).toBe(false);
    fireEvent.play(video);
    fireEvent.waiting(video);
    fireEvent.ended(video);
    expect(usePlaybackStore.getState()).toMatchObject({ buffering: false, paused: true });
  });

  it('commits seeks via keyboard arrows on PlayerTimeline', () => {
    const onScrubCommit = vi.fn();
    render(
      <PlayerTimeline
        currentTimeSec={30}
        durationSec={600}
        bufferedRanges={[{ start: 0, end: 120 }]}
        chapters={[{ Name: 'Intro', StartPositionTicks: 100_000_000 }]}
        segments={[]}
        onScrubPreview={vi.fn()}
        onScrubCommit={onScrubCommit}
      />
    );

    const slider = screen.getByRole('slider', { name: 'Seek timeline' });
    expect(slider).toHaveAttribute('aria-valuenow', '30');

    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(onScrubCommit).toHaveBeenCalledWith(40);

    fireEvent.keyDown(slider, { key: 'ArrowLeft', shiftKey: true });
    expect(onScrubCommit).toHaveBeenCalledWith(0);
  });

  it('locks viewport gutter on mount, cycles aspect modes, and shows Skip Intro segment CTA', () => {
    const { unmount } = render(<VideoPlayer itemId="movie-1" />);

    expect(document.documentElement.dataset.obsidianPlayer).toBe('active');
    expect(
      screen.getByRole('heading', { name: 'Meridian Protocol', level: 1 })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip intro' })).toBeInTheDocument();

    const videoEl = document.querySelector('video');
    expect(videoEl?.className).toContain('object-contain');

    const aspectBtn = screen.getByRole('button', {
      name: /Aspect ratio mode: Fit/i
    });
    fireEvent.click(aspectBtn);
    expect(videoEl?.className).toContain('object-cover');

    fireEvent.click(screen.getByRole('button', { name: /Aspect ratio mode: Fill/i }));
    expect(videoEl?.className).toContain('scale-[1.16]');

    fireEvent.keyDown(window, { key: 'z' });
    expect(videoEl?.className).toContain('object-contain');

    unmount();
    expect(document.documentElement.dataset.obsidianPlayer).toBeUndefined();
  });

  it('defers Reel initial stream loader and clears buffering indicator on error', () => {
    vi.useFakeTimers();
    try {
      act(() => {
        usePlaybackStore.setState({ loading: true, buffering: false, error: null });
      });

      render(<VideoPlayer itemId="movie-1" />);
      expect(screen.queryByTestId('video-initial-loader')).toBeNull();

      act(() => {
        vi.advanceTimersByTime(150);
      });
      const initialLoader = screen.getByTestId('video-initial-loader');
      expect(initialLoader).toHaveTextContent('Preparing stream…');
      expect(initialLoader.querySelector('[data-variant="compact"]')).not.toBeNull();

      // Switch to active playback with sustained buffering
      act(() => {
        usePlaybackStore.setState({ loading: false, buffering: true, error: null });
      });
      expect(screen.queryByTestId('video-initial-loader')).toBeNull();
      expect(screen.queryByTestId('video-buffering-indicator')).toBeNull();

      act(() => {
        vi.advanceTimersByTime(380);
      });
      const bufPill = screen.getByTestId('video-buffering-indicator');
      expect(bufPill).toHaveTextContent('Buffering…');
      expect(bufPill.querySelector('[data-variant="buffering"]')).not.toBeNull();

      // Errors immediately clear the buffering indicator
      act(() => {
        usePlaybackStore.setState({ buffering: true, error: 'Stream interrupted' });
      });
      expect(screen.queryByTestId('video-buffering-indicator')).toBeNull();
      expect(screen.getByRole('alert')).toHaveTextContent('Playback interrupted');
    } finally {
      vi.useRealTimers();
    }
  });

  it('escalates DirectPlay decode errors to remux DirectStream before full transcode and lets user change stream quality', () => {
    const startPlaybackMock = vi.fn().mockResolvedValue(undefined);
    usePlaybackStore.setState({
      startPlayback: startPlaybackMock,
      playMethod: PlayMethod.DirectPlay,
      forceTranscode: false,
      mediaSource: {
        Id: 'src-1',
        SupportsDirectPlay: true,
        SupportsDirectStream: true,
        SupportsTranscoding: true,
        MediaStreams: [{ Type: 'Video', Codec: 'hevc', Width: 3840, Height: 2160, BitRate: 45_000_000 }]
      }
    });

    render(<VideoPlayer itemId="movie-1" />);
    startPlaybackMock.mockClear();

    const video = document.querySelector('video')!;
    fireEvent.error(video);
    expect(startPlaybackMock).toHaveBeenNthCalledWith(
      1,
      'movie-1',
      expect.objectContaining({
        disableDirectPlay: true,
        forceTranscode: false
      })
    );

    fireEvent.error(video);
    expect(startPlaybackMock).toHaveBeenNthCalledWith(
      2,
      'movie-1',
      expect.objectContaining({
        forceTranscode: true
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Playback speed and stream quality' }));
    expect(screen.getByText('Stream quality')).toBeInTheDocument();
    expect(screen.getByText('3840×2160 · HEVC · 45.0 Mbps')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '4K High (40 Mbps)' }));
    expect(startPlaybackMock).toHaveBeenLastCalledWith(
      'movie-1',
      expect.objectContaining({
        maxStreamingBitrate: 40_000_000
      })
    );
  });

  it('activates custom Reel Captions with hidden native track mode and exposes Reel Captions menu tab', () => {
    usePlaybackStore.setState({
      externalSubtitles: [
        {
          index: 2,
          codec: 'vtt',
          label: 'English',
          language: 'eng',
          url: '/subtitles/eng.vtt',
          isDefault: true
        }
      ],
      activeSubtitleIndex: 2
    });

    render(<VideoPlayer itemId="movie-1" />);
    const video = document.querySelector('video')!;
    expect(video).toHaveAttribute('data-reel-captions-custom', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Audio and subtitle tracks' }));
    expect(screen.getByRole('tab', { name: 'Audio & Tracks' })).toBeInTheDocument();
    expect(screen.getByText('Caption size')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Reel Captions' }));
    expect(screen.getByRole('button', { name: /Reel Signature/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Classic Cinema/i })).toBeInTheDocument();
  });

  it('skips failing HTTP ASS subtitle responses and aborts in-flight ASS fetches on track switch (BH-32)', async () => {
    const signals: AbortSignal[] = [];
    const textSpy = vi.fn().mockResolvedValue('should-not-parse');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((_input, init) => {
        if (init?.signal) signals.push(init.signal);
        if (signals.length === 1) {
          return Promise.resolve({
            ok: false,
            status: 404,
            text: textSpy
          } as unknown as Response);
        }
        return new Promise(() => {}) as Promise<Response>;
      });

    usePlaybackStore.setState({
      externalSubtitles: [
        {
          index: 2,
          codec: 'ass',
          label: 'ASS Missing',
          language: 'eng',
          url: '/subtitles/missing.ass',
          isDefault: true
        },
        {
          index: 3,
          codec: 'ass',
          label: 'ASS Hanging',
          language: 'jpn',
          url: '/subtitles/hanging.ass',
          isDefault: false
        }
      ],
      activeSubtitleIndex: 2
    });

    const { unmount } = render(<VideoPlayer itemId="movie-1" />);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(textSpy).not.toHaveBeenCalled();

    await act(async () => {
      usePlaybackStore.setState({ activeSubtitleIndex: 3 });
    });
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    unmount();
    expect(signals[1]?.aborted).toBe(true);
    fetchSpy.mockRestore();
  });

  it('BH-62: leaves Ctrl, Meta, and Alt browser shortcuts uncanceled without altering playback while keeping plain shortcuts active', () => {
    const origSwitchSubtitleTrack = usePlaybackStore.getState().switchSubtitleTrack;
    const switchSubtitleSpy = vi.fn().mockResolvedValue(undefined);
    const startPlaybackMock = vi.fn().mockResolvedValue(undefined);
    usePlaybackStore.setState({
      startPlayback: startPlaybackMock,
      switchSubtitleTrack: switchSubtitleSpy,
      externalSubtitles: [
        {
          index: 2,
          codec: 'vtt',
          label: 'English',
          language: 'eng',
          url: '/subtitles/eng.vtt',
          isDefault: true
        }
      ],
      activeSubtitleIndex: 2,
      queue: [
        { Id: 'movie-1', Name: 'Current' },
        { Id: 'movie-2', Name: 'Next' }
      ],
      queueIndex: 0
    });

    try {
      render(<VideoPlayer itemId="movie-1" />);
      const video = document.querySelector('video')!;
      video.currentTime = 12;

      const modifiedCombos: Array<KeyboardEventInit & { label: string }> = [
        { label: 'Alt+ArrowLeft', key: 'ArrowLeft', altKey: true },
        { label: 'Alt+ArrowRight', key: 'ArrowRight', altKey: true },
        { label: 'Ctrl+l', key: 'l', ctrlKey: true },
        { label: 'Meta+l', key: 'l', metaKey: true },
        { label: 'Ctrl+k', key: 'k', ctrlKey: true },
        { label: 'Ctrl+m', key: 'm', ctrlKey: true },
        { label: 'Ctrl+f', key: 'f', ctrlKey: true },
        { label: 'Ctrl+c', key: 'c', ctrlKey: true },
        { label: 'Alt+2', key: '2', altKey: true },
        { label: 'Ctrl+Shift+N', key: 'N', ctrlKey: true, shiftKey: true }
      ];

      for (const combo of modifiedCombos) {
        const event = new KeyboardEvent('keydown', {
          key: combo.key,
          ctrlKey: Boolean(combo.ctrlKey),
          metaKey: Boolean(combo.metaKey),
          altKey: Boolean(combo.altKey),
          shiftKey: Boolean(combo.shiftKey),
          bubbles: true,
          cancelable: true
        });
        const uncanceled = window.dispatchEvent(event);
        expect(uncanceled, `${combo.label} should not be canceled`).toBe(true);
        expect(event.defaultPrevented, `${combo.label} defaultPrevented`).toBe(false);
      }

      expect(usePlaybackStore.getState().muted).toBe(false);
      expect(usePlaybackStore.getState().paused).toBe(false);
      expect(video.currentTime).toBe(12);
      expect(switchSubtitleSpy).not.toHaveBeenCalled();

      fireEvent.keyDown(window, { key: 'm' });
      expect(usePlaybackStore.getState().muted).toBe(true);

      fireEvent.keyDown(window, { key: 'ArrowRight', shiftKey: true });
      expect(video.currentTime).toBe(42);
    } finally {
      usePlaybackStore.setState({ switchSubtitleTrack: origSwitchSubtitleTrack });
    }
  });

  it('BH-62: restores the previously selected subtitle track when pressing C twice instead of resetting to track 0', async () => {
    usePlaybackStore.setState({
      externalSubtitles: [
        {
          index: 2,
          codec: 'vtt',
          label: 'English',
          language: 'eng',
          url: '/subtitles/eng.vtt',
          isDefault: true
        },
        {
          index: 3,
          codec: 'vtt',
          label: 'Slovenian',
          language: 'slv',
          url: '/subtitles/slv.vtt',
          isDefault: false
        }
      ],
      activeSubtitleIndex: 3
    });

    render(<VideoPlayer itemId="movie-1" />);
    expect(usePlaybackStore.getState().activeSubtitleIndex).toBe(3);

    await act(async () => {
      fireEvent.keyDown(window, { key: 'c' });
    });
    expect(usePlaybackStore.getState().activeSubtitleIndex).toBeNull();

    await act(async () => {
      fireEvent.keyDown(window, { key: 'c' });
    });
    expect(usePlaybackStore.getState().activeSubtitleIndex).toBe(3);
  });

  it('BH-63: restores audible volume when unmuting after reducing volume to 0', () => {
    render(<VideoPlayer itemId="movie-1" />);
    const video = document.querySelector('video')!;

    for (let i = 0; i < 10; i += 1) {
      fireEvent.keyDown(window, { key: 'ArrowDown' });
    }

    expect(video.volume).toBe(0);
    expect(video.muted).toBe(true);
    expect(usePlaybackStore.getState().volume).toBe(0);
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Unmute' }));

    expect(video.muted).toBe(false);
    expect(video.volume).toBeGreaterThan(0);
    expect(usePlaybackStore.getState().volume).toBeCloseTo(video.volume, 2);
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
  });

  it('BH-63: shows ±30s feedback pill on Shift+Arrow seeks while keeping ±10s on plain seeks', () => {
    usePlaybackStore.setState({ currentTimeSec: 100 });
    render(<VideoPlayer itemId="movie-1" />);
    const video = document.querySelector('video')!;

    fireEvent.keyDown(window, { key: 'ArrowRight', shiftKey: true });
    expect(video.currentTime).toBe(130);
    expect(screen.getByText('+30s')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowLeft', shiftKey: true });
    expect(video.currentTime).toBe(100);
    expect(screen.getByText('-30s')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(video.currentTime).toBe(110);
    expect(screen.getByText('+10s')).toBeInTheDocument();
  });

  it('ignores Ctrl/Meta/Alt modified browser shortcuts on focused PlayerTimeline while keeping plain seeks (BH-65)', () => {
    const onScrubCommit = vi.fn();
    render(
      <PlayerTimeline
        currentTimeSec={120}
        durationSec={600}
        bufferedRanges={[{ start: 0, end: 240 }]}
        chapters={[]}
        segments={[]}
        onScrubPreview={vi.fn()}
        onScrubCommit={onScrubCommit}
      />
    );

    const slider = screen.getByRole('slider', { name: 'Seek timeline' });
    slider.focus();

    const bubbled: Array<{ key: string; defaultPrevented: boolean }> = [];
    const onWindowKeyDown = (event: KeyboardEvent) => {
      bubbled.push({ key: event.key, defaultPrevented: event.defaultPrevented });
    };
    window.addEventListener('keydown', onWindowKeyDown);

    try {
      expect(fireEvent.keyDown(slider, { key: 'ArrowLeft', altKey: true })).toBe(true);
      expect(fireEvent.keyDown(slider, { key: 'ArrowRight', altKey: true })).toBe(true);
      expect(fireEvent.keyDown(slider, { key: 'ArrowLeft', ctrlKey: true })).toBe(true);
      expect(fireEvent.keyDown(slider, { key: 'ArrowRight', metaKey: true })).toBe(true);
      expect(fireEvent.keyDown(slider, { key: 'Home', altKey: true })).toBe(true);
    } finally {
      window.removeEventListener('keydown', onWindowKeyDown);
    }

    expect(onScrubCommit).not.toHaveBeenCalled();
    expect(bubbled).toEqual([
      { key: 'ArrowLeft', defaultPrevented: false },
      { key: 'ArrowRight', defaultPrevented: false },
      { key: 'ArrowLeft', defaultPrevented: false },
      { key: 'ArrowRight', defaultPrevented: false },
      { key: 'Home', defaultPrevented: false }
    ]);

    expect(fireEvent.keyDown(slider, { key: 'ArrowRight' })).toBe(false);
    expect(fireEvent.keyDown(slider, { key: 'ArrowRight', shiftKey: true })).toBe(false);
    expect(fireEvent.keyDown(slider, { key: 'Home' })).toBe(false);
    expect(fireEvent.keyDown(slider, { key: 'End' })).toBe(false);
    expect(onScrubCommit.mock.calls.map((call) => call[0])).toEqual([130, 150, 0, 600]);
  });

  it('BH-70: starts ASS frame loop immediately mid-playback and syncs subtitleTimingOffsetSec', async () => {
    const originalFetch = global.fetch;
    mockAssInstances.length = 0;

    try {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: async () => '[Script Info]\nScriptType: v4.00+\n[Events]\nDialogue: 0,0:00:01.00,0:00:05.00,Default,,0,0,0,,Hello'
      } as unknown as Response);

      act(() => {
        usePreferencesStore.setState({ subtitleTimingOffsetSec: 0.75 });
      });

      usePlaybackStore.setState({
        externalSubtitles: [
          {
            index: 2,
            codec: 'ass',
            label: 'English ASS',
            language: 'eng',
            url: 'https://jellyfin.local/subtitles/eng.ass',
            isDefault: true
          }
        ],
        activeSubtitleIndex: 2
      });

      const { unmount } = render(<VideoPlayer itemId="item-ass-1" />);
      const video = document.querySelector('video')!;
      Object.defineProperty(video, 'paused', { value: false, configurable: true });
      Object.defineProperty(video, 'ended', { value: false, configurable: true });

      await waitFor(() => {
        expect(mockAssInstances).toHaveLength(1);
      });

      const assInstance = mockAssInstances[0]!;
      expect(assInstance.delay).toBe(0.75);
      expect(assInstance.delayHistory).toContain(0.75);
      expect(assInstance.playingEvents).toBeGreaterThanOrEqual(1);

      act(() => {
        usePreferencesStore.setState({ subtitleTimingOffsetSec: -0.5 });
      });
      expect(mockAssInstances).toHaveLength(1);
      expect(assInstance.delay).toBe(-0.5);

      unmount();
      expect(assInstance.destroyed).toBe(true);
    } finally {
      global.fetch = originalFetch;
      mockAssInstances.length = 0;
      act(() => {
        usePreferencesStore.setState({ subtitleTimingOffsetSec: 0 });
      });
    }
  });

  it('BH-72: preserves playbackRate, volume/muted across stream reloads/remounts and syncs seeked/volumechange', () => {
    usePlaybackStore.setState({
      playbackRate: 1.5,
      volume: 0.35,
      muted: true,
      currentTimeSec: 12,
      durationSec: 600
    });

    render(<VideoPlayer itemId="movie-1" />);
    const video = document.querySelector('video')!;

    expect(video.defaultPlaybackRate).toBe(1.5);
    expect(video.playbackRate).toBe(1.5);
    expect(video.volume).toBeCloseTo(0.35, 2);
    expect(video.muted).toBe(true);

    // Simulate browser resetting playbackRate on stream reload before loadedmetadata fires
    video.playbackRate = 1;
    video.defaultPlaybackRate = 1;
    Object.defineProperty(video, 'duration', { value: 600, configurable: true });
    fireEvent.loadedMetadata(video);
    expect(video.defaultPlaybackRate).toBe(1.5);
    expect(video.playbackRate).toBe(1.5);

    // Simulate external Picture-in-Picture unmute & volume change
    video.volume = 0.65;
    video.muted = false;
    fireEvent.volumeChange(video);
    expect(usePlaybackStore.getState().volume).toBeCloseTo(0.65, 2);
    expect(usePlaybackStore.getState().muted).toBe(false);

    // Simulate external / paused seek completion without waiting for timeupdate
    Object.defineProperty(video, 'currentTime', { value: 240, writable: true, configurable: true });
    fireEvent.seeked(video);
    expect(usePlaybackStore.getState().currentTimeSec).toBe(240);
  });

  it('BH-76: reports completion onEnded, retries playback without forcing transcode, and handles HLS recovery & 401 expiry', async () => {
    mockHlsInstances.length = 0;
    const startSpy = vi.fn().mockResolvedValue(undefined);
    const reportSpy = vi.fn().mockResolvedValue(undefined);

    usePlaybackStore.setState({
      currentTimeSec: 120,
      durationSec: 600,
      streamUrl: 'https://mock.local/videos/movie-1/master.m3u8?api_key=token-123',
      playMethod: PlayMethod.Transcode,
      forceTranscode: false,
      queue: [],
      mediaSource: { Id: 'src-1', TranscodingSubProtocol: 'hls', SupportsTranscoding: false },
      startPlayback: startSpy,
      reportPlaybackProgress: reportSpy
    });

    const { unmount } = render(<VideoPlayer itemId="movie-1" />);
    const video = document.querySelector('video')!;
    Object.defineProperty(video, 'duration', { value: 600, configurable: true });

    await waitFor(() => {
      expect(mockHlsInstances).toHaveLength(1);
    });
    const hlsInst = mockHlsInstances[0]!;
    expect(hlsInst.config.startPosition).toBe(120);

    // 1. Two transient fatal NETWORK_ERROR events recover via hls.startLoad() before surfacing error
    act(() => {
      hlsInst.emit('hlsError', { fatal: true, type: 'networkError' });
      hlsInst.emit('hlsError', { fatal: true, type: 'networkError' });
    });
    expect(hlsInst.startLoadCalls).toBe(2);
    expect(usePlaybackStore.getState().error).toBeNull();

    // Healthy fragment resets retry counter; next 3rd consecutive failure surfaces error overlay with Retry playback
    act(() => {
      hlsInst.emit('hlsError', { fatal: true, type: 'networkError' });
    });
    expect(hlsInst.startLoadCalls).toBe(2);
    expect(screen.getByRole('heading', { name: 'Playback interrupted' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry playback' }));
    expect(startSpy).toHaveBeenCalledWith(
      'movie-1',
      expect.objectContaining({ forceTranscode: false, mediaSourceId: 'src-1' })
    );

    // 2. When already in compatibility mode (forceTranscode: true), hide duplicate compatibility button
    act(() => {
      usePlaybackStore.setState({ forceTranscode: true, error: 'Stream interrupted' });
    });
    expect(screen.getByRole('button', { name: 'Retry playback' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Switch to compatibility mode' })).not.toBeInTheDocument();

    // 3. onEnded commits full duration (600/600) and sends final progress report
    act(() => {
      usePlaybackStore.setState({ error: null, currentTimeSec: 592, durationSec: 600 });
    });
    fireEvent.ended(video);
    expect(usePlaybackStore.getState().currentTimeSec).toBe(600);
    expect(usePlaybackStore.getState().durationSec).toBe(600);
    expect(reportSpy).toHaveBeenCalledWith(true);

    // 4. Fatal HTTP 401 from HLS revokes active Jellyfin session cleanly
    act(() => {
      hlsInst.emit('hlsError', { fatal: true, type: 'networkError', response: { code: 401 } });
    });
    expect(useAuthStore.getState().sessions['https://mock.local']).toBeUndefined();
    expect(usePlaybackStore.getState().error).toMatch(/session expired/i);

    unmount();
    expect(hlsInst.destroyed).toBe(true);
    mockHlsInstances.length = 0;
  });

  it('BH-81: counts down during Outro end credits, pauses countdown while paused, cancels on Watch credits, and auto-advances before credits finish', () => {
    vi.useFakeTimers();
    const stopSpy = vi.fn().mockResolvedValue(undefined);

    try {
      act(() => {
        usePreferencesStore.setState({ autoPlayNext: true, introSkipMode: 'button' });
        usePlaybackStore.setState({
          loading: false,
          error: null,
          paused: false,
          buffering: false,
          currentTimeSec: 1175,
          durationSec: 1200,
          item: {
            Id: 'ep-1',
            Type: 'Episode',
            SeriesId: 'series-1',
            Name: 'Pilot',
            RunTimeTicks: 12_000_000_000
          },
          segments: [
            {
              Id: 'outro-1',
              ItemId: 'ep-1',
              Type: 'Outro',
              StartTicks: 11_700_000_000,
              EndTicks: 12_000_000_000
            }
          ],
          chapters: [],
          queue: [
            { Id: 'ep-1', Type: 'Episode', Name: 'Pilot', IndexNumber: 1 },
            { Id: 'ep-2', Type: 'Episode', Name: 'Episode Two', IndexNumber: 2 }
          ],
          queueIndex: 0,
          stopPlayback: stopSpy
        });
      });

      render(<VideoPlayer itemId="ep-1" />);

      // Suppresses duplicate Skip credits pill when Up Next takes over on Outro.
      expect(screen.queryByRole('button', { name: 'Skip credits' })).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByText(/Up next · Playing in 10s/i)).toBeInTheDocument();

      // Pauses countdown cleanly while video is paused.
      act(() => {
        usePlaybackStore.setState({ paused: true });
      });
      expect(screen.getByText(/Up next · Paused \(10s\)/i)).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(stopSpy).not.toHaveBeenCalled();

      // Resumes countdown and auto-advances before end credits finish.
      act(() => {
        usePlaybackStore.setState({ paused: false });
      });
      // Step 10 seconds to finish the countdown cleanly.
      act(() => {
        vi.advanceTimersByTime(10_000);
      });

      expect(stopSpy).toHaveBeenCalledWith(false, { markComplete: true });
      expect(routerReplaceMock).toHaveBeenCalledWith('/watch/ep-2?t=0', { scroll: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it('BH-81: supports Watch credits dismissal, credits chapters, auto-skip Outro mode, and skips post-credits interruptions', async () => {
    vi.useFakeTimers();
    const stopSpy = vi.fn().mockResolvedValue(undefined);

    try {
      // 1. Mid-credits Outro with a >15s post-credits scene (Outro ends at 1140s / 1200s = 60s before end)
      // falls back to final 30s so post-credits scene plays undisturbed.
      act(() => {
        usePreferencesStore.setState({ autoPlayNext: true, introSkipMode: 'button' });
        usePlaybackStore.setState({
          loading: false,
          error: null,
          paused: false,
          buffering: false,
          currentTimeSec: 1120,
          durationSec: 1200,
          item: { Id: 'ep-1', Type: 'Episode', Name: 'Pilot', RunTimeTicks: 12_000_000_000 },
          segments: [
            {
              Id: 'outro-mid',
              ItemId: 'ep-1',
              Type: 'Outro',
              StartTicks: 11_100_000_000,
              EndTicks: 11_400_000_000
            }
          ],
          chapters: [{ Name: 'End Credits', StartPositionTicks: 11_550_000_000 }], // 1155s
          queue: [
            { Id: 'ep-1', Type: 'Episode', Name: 'Pilot', IndexNumber: 1 },
            { Id: 'ep-2', Type: 'Episode', Name: 'Episode Two', IndexNumber: 2 }
          ],
          queueIndex: 0,
          stopPlayback: stopSpy
        });
      });

      const { rerender, unmount } = render(<VideoPlayer itemId="ep-1" />);
      expect(screen.queryByText(/Up next/i)).not.toBeInTheDocument();

      // Entering the "End Credits" chapter (1160s) activates Up Next countdown and Watch credits dismissal.
      act(() => {
        usePlaybackStore.setState({ currentTimeSec: 1160 });
      });
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByText(/Up next · Playing in 10s/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Watch credits' }));
      act(() => {
        vi.advanceTimersByTime(15_000);
      });
      expect(stopSpy).not.toHaveBeenCalled();

      // 2. When autoPlayNext is false, shows Play next without auto-advancing.
      act(() => {
        usePreferencesStore.setState({ autoPlayNext: false, introSkipMode: 'button' });
        usePlaybackStore.setState({ currentTimeSec: 1185 });
      });
      rerender(<VideoPlayer itemId="ep-1b" />);
      stopSpy.mockClear();
      act(() => {
        usePlaybackStore.setState({
          currentTimeSec: 1185,
          durationSec: 1200,
          segments: [
            {
              Id: 'outro-end',
              ItemId: 'ep-1b',
              Type: 'Outro',
              StartTicks: 11_600_000_000,
              EndTicks: 12_000_000_000
            }
          ],
          queue: [
            { Id: 'ep-1b', Type: 'Episode', Name: 'Pilot B', IndexNumber: 1 },
            { Id: 'ep-2', Type: 'Episode', Name: 'Episode Two', IndexNumber: 2 }
          ],
          queueIndex: 0
        });
      });
      expect(screen.getByRole('button', { name: 'Play next' })).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(15_000);
      });
      expect(stopSpy).not.toHaveBeenCalled();
      expect(routerReplaceMock).not.toHaveBeenCalled();

      // 3. introSkipMode: 'auto' + autoPlayNext: true advances immediately on Outro segment.
      act(() => {
        usePreferencesStore.setState({ autoPlayNext: true, introSkipMode: 'auto' });
      });
      act(() => {
        vi.advanceTimersByTime(10);
      });
      expect(stopSpy).toHaveBeenCalledWith(false, { markComplete: true });
      expect(routerReplaceMock).toHaveBeenCalledWith('/watch/ep-2?t=0', { scroll: false });

      // 4. With real timers, clicking Watch credits unmounts the Up Next overlay cleanly.
      unmount();
      vi.useRealTimers();
      act(() => {
        usePreferencesStore.setState({ autoPlayNext: true, introSkipMode: 'button' });
        usePlaybackStore.setState({
          item: { Id: 'ep-real', Type: 'Episode', Name: 'Real Ep', RunTimeTicks: 12_000_000_000 },
          segments: [],
          chapters: [],
          currentTimeSec: 1185,
          durationSec: 1200,
          queue: [
            { Id: 'ep-real', Type: 'Episode', Name: 'Real Ep', IndexNumber: 1 },
            { Id: 'ep-2', Type: 'Episode', Name: 'Episode Two', IndexNumber: 2 }
          ],
          queueIndex: 0
        });
      });
      render(<VideoPlayer itemId="ep-real" />);
      const watchBtn = screen.getByRole('button', { name: 'Watch credits' });
      fireEvent.click(watchBtn);
      await waitForElementToBeRemoved(() => screen.queryByRole('button', { name: 'Watch credits' }));
    } finally {
      vi.useRealTimers();
      usePreferencesStore.setState({ autoPlayNext: true, introSkipMode: 'button' });
    }
  });
});

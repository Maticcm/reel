import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ReelCaptionStage, clearReelCaptionCache } from '../player/reel-caption-stage';
import { DEFAULT_CAPTION_APPEARANCE } from '@/lib/subtitles/caption-config';
import { useAuthStore } from '@/store/auth-store';
import type { ExternalSubtitleTrack } from '@/store/playback-store';

describe('ReelCaptionStage (BH-20)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearReelCaptionCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    clearReelCaptionCache();
    globalThis.fetch = originalFetch;
  });

  it('restarts the frame sync loop on resume when a paused video had a pending rVFC callback', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nHello captions\n', { status: 200 })
    ) as typeof fetch;

    const video = document.createElement('video');
    let paused = false;
    let currentTime = 1;
    Object.defineProperty(video, 'paused', { configurable: true, get: () => paused });
    Object.defineProperty(video, 'ended', { configurable: true, get: () => false });
    Object.defineProperty(video, 'currentTime', { configurable: true, get: () => currentTime });

    let nextHandle = 1;
    const queuedCallbacks = new Map<number, () => void>();
    const requestVfc = vi.fn((cb: () => void) => {
      const id = nextHandle++;
      queuedCallbacks.set(id, cb);
      return id;
    });
    const cancelVfc = vi.fn((id: number) => {
      queuedCallbacks.delete(id);
    });
    Object.defineProperty(video, 'requestVideoFrameCallback', {
      configurable: true,
      value: requestVfc
    });
    Object.defineProperty(video, 'cancelVideoFrameCallback', {
      configurable: true,
      value: cancelVfc
    });

    const videoRef = createRef<HTMLVideoElement>();
    const stageRef = createRef<HTMLDivElement>();
    Object.defineProperty(videoRef, 'current', { value: video, writable: true });
    const stageEl = document.createElement('div');
    stageEl.getBoundingClientRect = () =>
      ({ width: 1280, height: 720, top: 0, left: 0, bottom: 720, right: 1280, x: 0, y: 0, toJSON: () => {} }) as DOMRect;
    Object.defineProperty(stageRef, 'current', { value: stageEl, writable: true });

    const track: ExternalSubtitleTrack = {
      index: 0,
      codec: 'vtt',
      label: 'English',
      language: 'eng',
      url: 'https://media.test/subs.vtt',
      isDefault: true
    };

    await act(async () => {
      render(
        <ReelCaptionStage
          videoRef={videoRef}
          stageRef={stageRef}
          activeTrack={track}
          videoDimensions={{ width: 1280, height: 720 }}
          aspectMode="fit"
          isFullscreen={false}
          isHudVisible={false}
          appearance={DEFAULT_CAPTION_APPEARANCE}
          enabled
        />
      );
      await Promise.resolve();
    });

    expect(screen.getByTestId('reel-caption-stage')).toHaveTextContent('Hello captions');
    expect(requestVfc).toHaveBeenCalledTimes(1);

    // Pause video, simulate already-dispatched callback firing while paused (so handle stays stale if not cleared!)
    paused = true;
    const cb1 = queuedCallbacks.get(1)!;
    queuedCallbacks.delete(1);
    act(() => {
      cb1();
    });
    expect(requestVfc).toHaveBeenCalledTimes(1);

    // Resume playback -> timeupdate/playing must reschedule the frame loop cleanly
    paused = false;
    currentTime = 2;
    act(() => {
      video.dispatchEvent(new Event('playing'));
    });

    expect(requestVfc).toHaveBeenCalledTimes(2);
  });

  it('BH-82: strips credential params from caption cache keys, flushes on clearReelCaptionCache, and revokes expired session on HTTP 401', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nSession A cue\n', { status: 200 })
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const video = document.createElement('video');
    Object.defineProperty(video, 'paused', { configurable: true, value: true });
    Object.defineProperty(video, 'ended', { configurable: true, value: false });
    Object.defineProperty(video, 'currentTime', { configurable: true, value: 1 });

    const videoRef = createRef<HTMLVideoElement>();
    const stageRef = createRef<HTMLDivElement>();
    Object.defineProperty(videoRef, 'current', { value: video, writable: true });
    const stageEl = document.createElement('div');
    stageEl.getBoundingClientRect = () =>
      ({ width: 1280, height: 720, top: 0, left: 0, bottom: 720, right: 1280, x: 0, y: 0, toJSON: () => {} }) as DOMRect;
    Object.defineProperty(stageRef, 'current', { value: stageEl, writable: true });

    const trackToken1: ExternalSubtitleTrack = {
      index: 0,
      codec: 'vtt',
      label: 'English',
      language: 'eng',
      url: 'https://media.test/Videos/item-1/Subtitles/0/Stream.vtt?api_key=tok-one',
      isDefault: true
    };
    const trackToken2: ExternalSubtitleTrack = {
      ...trackToken1,
      url: 'https://media.test/Videos/item-1/Subtitles/0/Stream.vtt?api_key=tok-two'
    };

    const { rerender } = render(
      <ReelCaptionStage
        videoRef={videoRef}
        stageRef={stageRef}
        activeTrack={trackToken1}
        videoDimensions={{ width: 1280, height: 720 }}
        aspectMode="fit"
        isFullscreen={false}
        isHudVisible={false}
        appearance={DEFAULT_CAPTION_APPEARANCE}
        enabled
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId('reel-caption-stage')).toHaveTextContent('Session A cue');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Same session path with rotated api_key hits normalized cache key cleanly without re-fetching.
    rerender(
      <ReelCaptionStage
        videoRef={videoRef}
        stageRef={stageRef}
        activeTrack={trackToken2}
        videoDimensions={{ width: 1280, height: 720 }}
        aspectMode="fit"
        isFullscreen={false}
        isHudVisible={false}
        appearance={DEFAULT_CAPTION_APPEARANCE}
        enabled
      />
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Clearing cache on user switch/logout + receiving HTTP 401 revokes active Jellyfin session cleanly.
    clearReelCaptionCache();
    useAuthStore.setState({
      initialized: true,
      activeServerUrl: 'https://media.test',
      servers: [
        {
          url: 'https://media.test',
          id: 'srv-sub',
          name: 'Sub Test',
          version: '10.11',
          startupWizardCompleted: true,
          quickConnectEnabled: false,
          branding: {},
          publicUsers: []
        }
      ],
      sessions: {
        'https://media.test': {
          accessToken: 'expired-tok',
          user: { Id: 'user-sub', Name: 'SubUser' }
        }
      }
    });
    fetchMock.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    const expiredTrack: ExternalSubtitleTrack = {
      ...trackToken1,
      url: 'https://media.test/Videos/item-1/Subtitles/0/Stream.vtt?api_key=expired-tok'
    };
    rerender(
      <ReelCaptionStage
        videoRef={videoRef}
        stageRef={stageRef}
        activeTrack={expiredTrack}
        videoDimensions={{ width: 1280, height: 720 }}
        aspectMode="fit"
        isFullscreen={false}
        isHudVisible={false}
        appearance={DEFAULT_CAPTION_APPEARANCE}
        enabled
      />
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(useAuthStore.getState().sessions['https://media.test']).toBeUndefined();
  });
});

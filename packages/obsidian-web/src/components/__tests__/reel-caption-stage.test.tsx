import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ReelCaptionStage, clearReelCaptionCache } from '../player/reel-caption-stage';
import { DEFAULT_CAPTION_APPEARANCE } from '@/lib/subtitles/caption-config';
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
});

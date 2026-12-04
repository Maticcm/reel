'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ExternalSubtitleTrack } from '@/store/playback-store';
import type { VideoAspectMode } from './player-types';
import type { CaptionAppearance, EnvironmentContrastFlags } from '@/lib/subtitles/caption-config';
import {
  deduplicateActiveCues,
  findActiveCues,
  parseSubtitleText,
  type ParsedSubtitleCue
} from '@/lib/subtitles/caption-parser';
import {
  computeCaptionLayoutMetrics,
  computeRenderedVideoRect
} from '@/lib/subtitles/video-bounds';
import { ReelCaptionDisplay } from './reel-caption-display';

// Shared parsed cue cache across rapid track switches / re-renders (bounded FIFO/LRU).
const parsedCueCache = new Map<string, ParsedSubtitleCue[]>();
const MAX_PARSED_CACHE_ENTRIES = 10;

function writeCueCache(key: string, cues: ParsedSubtitleCue[]): void {
  if (parsedCueCache.has(key)) {
    parsedCueCache.delete(key);
  }
  parsedCueCache.set(key, cues);
  if (parsedCueCache.size > MAX_PARSED_CACHE_ENTRIES) {
    const oldestKey = parsedCueCache.keys().next().value;
    if (oldestKey) parsedCueCache.delete(oldestKey);
  }
}

export function clearReelCaptionCache(): void {
  parsedCueCache.clear();
}

function readNativeTextTrackCues(video: HTMLVideoElement): ParsedSubtitleCue[] {
  const collected: ParsedSubtitleCue[] = [];
  const startSec = Number.isFinite(video.currentTime) ? video.currentTime : 0;

  for (const track of Array.from(video.textTracks)) {
    if ((track.kind !== 'subtitles' && track.kind !== 'captions') || track.mode === 'disabled') {
      continue;
    }
    const active = track.activeCues;
    if (!active || active.length === 0) continue;

    for (let i = 0; i < active.length; i += 1) {
      const cue = active[i] as TextTrackCue & { text?: string; line?: number | string };
      const rawText = typeof cue.text === 'string' ? cue.text.trim() : '';
      if (!rawText) continue;

      const parsedSingle = parseSubtitleText(
        `00:00:00.000 --> 23:59:59.000\n${rawText}`,
        'vtt'
      );
      if (parsedSingle[0]) {
        const lineSetting = typeof cue.line === 'number' ? cue.line >= 0 && cue.line <= 3 : false;
        collected.push({
          ...parsedSingle[0],
          id: cue.id || `native-${i}-${parsedSingle[0].plainText.slice(0, 24)}`,
          startSec: Number.isFinite(cue.startTime) ? cue.startTime : startSec,
          endSec: Number.isFinite(cue.endTime) ? cue.endTime : startSec + 4,
          alignTop: parsedSingle[0].alignTop || lineSetting
        });
      }
    }
  }

  return deduplicateActiveCues(collected);
}

export interface ReelCaptionStageProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  activeTrack: ExternalSubtitleTrack | null;
  videoDimensions: { width: number; height: number };
  aspectMode: VideoAspectMode;
  isFullscreen: boolean;
  isHudVisible: boolean;
  hudBottomClearancePx?: number;
  appearance: CaptionAppearance;
  enabled: boolean;
}

export function ReelCaptionStage({
  videoRef,
  stageRef,
  activeTrack,
  videoDimensions,
  aspectMode,
  isFullscreen,
  isHudVisible,
  hudBottomClearancePx,
  appearance,
  enabled
}: ReelCaptionStageProps) {
  const [stageSize, setStageSize] = useState({ width: 1280, height: 720 });
  const [cueSnapshot, setCueSnapshot] = useState<{
    trackKey: string;
    cues: ParsedSubtitleCue[];
  }>({ trackKey: '', cues: [] });
  const [envContrast, setEnvContrast] = useState<EnvironmentContrastFlags>({});

  const currentTrackKey =
    enabled && activeTrack ? `${activeTrack.codec}:${activeTrack.url}` : '';

  const parsedCuesRef = useRef<ParsedSubtitleCue[] | null>(null);
  const fetchFailedRef = useRef(false);
  const lastSignatureRef = useRef('');
  const offsetRef = useRef(appearance.timingOffsetSec);

  useEffect(() => {
    offsetRef.current = appearance.timingOffsetSec;
  }, [appearance.timingOffsetSec]);

  // Observe system high-contrast / forced-colors / reduced-transparency accessibility settings.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const mqForced = window.matchMedia('(forced-colors: active)');
    const mqContrast = window.matchMedia('(prefers-contrast: more)');
    const mqTransparency = window.matchMedia('(prefers-reduced-transparency: reduce)');

    const syncEnv = () => {
      setEnvContrast({
        forcedColors: mqForced.matches,
        prefersHighContrast: mqContrast.matches,
        reduceTransparency: mqTransparency.matches
      });
    };

    syncEnv();
    mqForced.addEventListener?.('change', syncEnv);
    mqContrast.addEventListener?.('change', syncEnv);
    mqTransparency.addEventListener?.('change', syncEnv);

    return () => {
      mqForced.removeEventListener?.('change', syncEnv);
      mqContrast.removeEventListener?.('change', syncEnv);
      mqTransparency.removeEventListener?.('change', syncEnv);
    };
  }, []);

  // Measure actual video stage size via ResizeObserver so caption metrics adapt to fullscreen,
  // mobile rotation, split screens, and desktop windows cleanly.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const measure = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize((prev) =>
          Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: rect.width, height: rect.height }
        );
      }
    };

    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(stage);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [stageRef]);

  // Fetch & parse WebVTT / SRT tracks directly for crisp zero-double-paint rendering.
  useEffect(() => {
    parsedCuesRef.current = null;
    fetchFailedRef.current = false;
    lastSignatureRef.current = '';

    if (
      !enabled ||
      !activeTrack ||
      (activeTrack.codec !== 'vtt' && activeTrack.codec !== 'srt')
    ) {
      return;
    }

    const cacheKey = `${activeTrack.codec}:${activeTrack.url}`;
    const cached = parsedCueCache.get(cacheKey);
    if (cached) {
      let cancelled = false;
      parsedCuesRef.current = cached;
      queueMicrotask(() => {
        if (cancelled) return;
        const video = videoRef.current;
        if (!video) return;
        const next = findActiveCues(cached, video.currentTime, offsetRef.current);
        lastSignatureRef.current = next.map((c) => `${c.id}|${c.plainText}`).join('\n');
        setCueSnapshot({ trackKey: cacheKey, cues: next });
      });
      return () => {
        cancelled = true;
      };
    }

    const controller = new AbortController();

    const loadCues = async () => {
      try {
        const res = await fetch(activeTrack.url, { signal: controller.signal });
        if (!res.ok) throw new Error(`Subtitle fetch failed (${res.status})`);
        const raw = await res.text();
        if (controller.signal.aborted) return;

        const parsed = parseSubtitleText(raw, activeTrack.codec === 'srt' ? 'srt' : 'vtt');
        writeCueCache(cacheKey, parsed);
        parsedCuesRef.current = parsed;

        const video = videoRef.current;
        if (video) {
          const next = findActiveCues(parsed, video.currentTime, offsetRef.current);
          lastSignatureRef.current = next.map((c) => `${c.id}|${c.plainText}`).join('\n');
          setCueSnapshot({ trackKey: cacheKey, cues: next });
        }
      } catch {
        if (!controller.signal.aborted) {
          // Fallback to reading parsed TextTrack cues (e.g., strict CORS or synthetic tracks)
          fetchFailedRef.current = true;
          const video = videoRef.current;
          if (video) {
            const fallbackCues = readNativeTextTrackCues(video);
            lastSignatureRef.current = fallbackCues.map((c) => `${c.id}|${c.plainText}`).join('\n');
            setCueSnapshot({ trackKey: cacheKey, cues: fallbackCues });
          }
        }
      }
    };

    void loadCues();

    return () => {
      controller.abort();
    };
  }, [enabled, activeTrack, videoRef]);

  // Frame-accurate cue synchronization via requestVideoFrameCallback + HTMLMediaElement events.
  // Only triggers React state updates when the active cue signature actually changes.
  useEffect(() => {
    const video = videoRef.current;
    if (!enabled || !video) {
      lastSignatureRef.current = '';
      return;
    }

    let disposed = false;
    let rVfcHandle: number | null = null;
    let rafHandle: number | null = null;

    const videoWithRvfc = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (handle: number) => void;
    };

    const evaluateCues = (explicitTimeSec?: number) => {
      if (disposed) return;

      const mediaTime = explicitTimeSec ?? video.currentTime;
      const parsed = parsedCuesRef.current;

      const next =
        parsed && !fetchFailedRef.current
          ? findActiveCues(parsed, mediaTime, offsetRef.current)
          : readNativeTextTrackCues(video);

      const sig = next.map((c) => `${c.id}|${c.plainText}`).join('\n');
      if (sig !== lastSignatureRef.current) {
        lastSignatureRef.current = sig;
        setCueSnapshot({ trackKey: currentTrackKey, cues: next });
      }
    };

    queueMicrotask(() => evaluateCues());

    const scheduleFrameLoop = () => {
      if (disposed || video.paused || video.ended) return;

      if (typeof videoWithRvfc.requestVideoFrameCallback === 'function') {
        rVfcHandle = videoWithRvfc.requestVideoFrameCallback(() => {
          rVfcHandle = null;
          evaluateCues();
          scheduleFrameLoop();
        });
      } else {
        rafHandle = window.requestAnimationFrame(() => {
          rafHandle = null;
          evaluateCues();
          scheduleFrameLoop();
        });
      }
    };

    const handleEventSync = () => {
      evaluateCues();
      if (!video.paused && !video.ended && rVfcHandle === null && rafHandle === null) {
        scheduleFrameLoop();
      }
    };

    const handlePauseOrEnded = () => {
      if (rVfcHandle !== null && typeof videoWithRvfc.cancelVideoFrameCallback === 'function') {
        videoWithRvfc.cancelVideoFrameCallback(rVfcHandle);
        rVfcHandle = null;
      }
      if (rafHandle !== null) {
        window.cancelAnimationFrame(rafHandle);
        rafHandle = null;
      }
      evaluateCues();
    };

    const textTrackList = video.textTracks;
    const handleCueChange = () => evaluateCues();

    video.addEventListener('timeupdate', handleEventSync);
    video.addEventListener('seeked', handleEventSync);
    video.addEventListener('seeking', handleEventSync);
    video.addEventListener('playing', handleEventSync);
    video.addEventListener('loadeddata', handleEventSync);
    video.addEventListener('ratechange', handleEventSync);
    video.addEventListener('pause', handlePauseOrEnded);
    video.addEventListener('ended', handlePauseOrEnded);

    const attachedTracks: TextTrack[] = [];
    const bindTrackListeners = () => {
      for (const track of Array.from(textTrackList)) {
        if (!attachedTracks.includes(track)) {
          track.addEventListener('cuechange', handleCueChange);
          attachedTracks.push(track);
        }
      }
    };
    bindTrackListeners();
    textTrackList.addEventListener?.('addtrack', bindTrackListeners);
    textTrackList.addEventListener?.('change', handleCueChange);

    if (!video.paused && !video.ended) {
      scheduleFrameLoop();
    }

    return () => {
      disposed = true;
      if (rVfcHandle !== null && typeof videoWithRvfc.cancelVideoFrameCallback === 'function') {
        videoWithRvfc.cancelVideoFrameCallback(rVfcHandle);
      }
      if (rafHandle !== null) {
        window.cancelAnimationFrame(rafHandle);
      }
      video.removeEventListener('timeupdate', handleEventSync);
      video.removeEventListener('seeked', handleEventSync);
      video.removeEventListener('seeking', handleEventSync);
      video.removeEventListener('playing', handleEventSync);
      video.removeEventListener('loadeddata', handleEventSync);
      video.removeEventListener('ratechange', handleEventSync);
      video.removeEventListener('pause', handlePauseOrEnded);
      video.removeEventListener('ended', handlePauseOrEnded);
      textTrackList.removeEventListener?.('addtrack', bindTrackListeners);
      textTrackList.removeEventListener?.('change', handleCueChange);
      for (const track of attachedTracks) {
        track.removeEventListener('cuechange', handleCueChange);
      }
    };
  }, [enabled, videoRef, activeTrack, currentTrackKey, appearance.timingOffsetSec]);

  const activeCues =
    enabled && cueSnapshot.trackKey === currentTrackKey ? cueSnapshot.cues : [];

  const videoRect = useMemo(
    () =>
      computeRenderedVideoRect({
        containerWidth: stageSize.width,
        containerHeight: stageSize.height,
        videoWidth: videoDimensions.width,
        videoHeight: videoDimensions.height,
        aspectMode
      }),
    [stageSize.width, stageSize.height, videoDimensions.width, videoDimensions.height, aspectMode]
  );

  const resolvedHudBottomClearance =
    hudBottomClearancePx ?? (stageSize.width < 640 ? 156 : 168);

  const layout = useMemo(
    () =>
      computeCaptionLayoutMetrics({
        videoRect,
        containerHeight: stageSize.height,
        scale: appearance.scale,
        position: appearance.position,
        isFullscreen,
        isHudVisible,
        hudBottomClearancePx: resolvedHudBottomClearance
      }),
    [
      videoRect,
      stageSize.height,
      appearance.scale,
      appearance.position,
      isFullscreen,
      isHudVisible,
      resolvedHudBottomClearance
    ]
  );

  if (!enabled || activeCues.length === 0) {
    return null;
  }

  const topCues = activeCues.filter((cue) => cue.alignTop || appearance.position === 'top');
  const bottomCues = activeCues.filter((cue) => !cue.alignTop && appearance.position !== 'top');

  return (
    <div
      data-slot="reel-caption-stage"
      data-testid="reel-caption-stage"
      aria-live="off"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {topCues.length > 0 ? (
        <div
          data-slot="reel-caption-region-top"
          className="absolute flex flex-col items-center gap-1.5 transition-[top] duration-200 ease-out"
          style={{
            left: `${Math.round(videoRect.left)}px`,
            width: `${Math.round(videoRect.width)}px`,
            top: `calc(${layout.topOffsetPx}px + env(safe-area-inset-top, 0px))`,
            paddingLeft: `calc(${layout.horizontalMarginPx}px + env(safe-area-inset-left, 0px))`,
            paddingRight: `calc(${layout.horizontalMarginPx}px + env(safe-area-inset-right, 0px))`
          }}
        >
          {topCues.map((cue) => (
            <ReelCaptionDisplay
              key={cue.id}
              cue={cue}
              appearance={appearance}
              fontSizePx={layout.fontSizePx}
              maxWidthPx={layout.maxWidthPx}
              horizontalPaddingPx={layout.horizontalPaddingPx}
              verticalPaddingPx={layout.verticalPaddingPx}
              borderRadiusPx={layout.borderRadiusPx}
              envContrast={envContrast}
            />
          ))}
        </div>
      ) : null}

      {bottomCues.length > 0 ? (
        <div
          data-slot="reel-caption-region-bottom"
          className="absolute flex flex-col items-center gap-1.5 transition-[bottom] duration-200 ease-out"
          style={{
            left: `${Math.round(videoRect.left)}px`,
            width: `${Math.round(videoRect.width)}px`,
            bottom: `calc(${layout.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`,
            paddingLeft: `calc(${layout.horizontalMarginPx}px + env(safe-area-inset-left, 0px))`,
            paddingRight: `calc(${layout.horizontalMarginPx}px + env(safe-area-inset-right, 0px))`
          }}
        >
          {bottomCues.map((cue) => (
            <ReelCaptionDisplay
              key={cue.id}
              cue={cue}
              appearance={appearance}
              fontSizePx={layout.fontSizePx}
              maxWidthPx={layout.maxWidthPx}
              horizontalPaddingPx={layout.horizontalPaddingPx}
              verticalPaddingPx={layout.verticalPaddingPx}
              borderRadiusPx={layout.borderRadiusPx}
              envContrast={envContrast}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

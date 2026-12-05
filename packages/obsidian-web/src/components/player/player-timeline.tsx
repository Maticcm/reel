'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ChapterInfo, MediaSegmentDto } from '@jellyfin/sdk/lib/generated-client';
import { getChapterImageUrl } from '@/lib/jellyfin/images';
import { formatClock, ticksToSeconds } from '@/lib/jellyfin/time';
import { cn } from '@/lib/utils';
import { findActiveChapterIndex, type BufferedRange } from './player-types';

export interface PlayerTimelineProps {
  currentTimeSec: number;
  durationSec: number;
  bufferedRanges: BufferedRange[];
  chapters: ChapterInfo[];
  segments: MediaSegmentDto[];
  serverUrl?: string;
  accessToken?: string;
  itemId?: string | null;
  portalContainer?: HTMLElement | null;
  onScrubStart?: () => void;
  onScrubPreview: (seconds: number) => void;
  onScrubCommit: (seconds: number) => void;
  onScrubCancel?: () => void;
}

export function PlayerTimeline({
  currentTimeSec,
  durationSec,
  bufferedRanges,
  chapters,
  segments,
  serverUrl,
  accessToken,
  itemId,
  portalContainer,
  onScrubStart,
  onScrubPreview,
  onScrubCommit,
  onScrubCancel
}: PlayerTimelineProps) {
  const reducedMotion = useReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingPointerIdRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef<number>(0);

  const [dragging, setDragging] = useState(false);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);
  const [previewPosition, setPreviewPosition] = useState<{ left: number; bottom: number; fraction: number } | null>(null);

  useEffect(() => {
    if (!portalContainer) return;
    const reposition = () => {
      if (!trackRef.current) return;
      const rail = trackRef.current.getBoundingClientRect();
      const host = portalContainer.getBoundingClientRect();
      setPreviewPosition((current) => current ? {
        ...current,
        left: rail.left + current.fraction * rail.width - host.left,
        bottom: host.bottom - rail.top + 8
      } : current);
    };
    const observer = new ResizeObserver(reposition);
    observer.observe(portalContainer);
    if (trackRef.current) observer.observe(trackRef.current);
    window.addEventListener('resize', reposition);
    document.addEventListener('fullscreenchange', reposition);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      document.removeEventListener('fullscreenchange', reposition);
    };
  }, [portalContainer]);

  const hasKnownDuration = Number.isFinite(durationSec) && durationSec > 0;
  const safeDuration = hasKnownDuration ? durationSec : 0;
  const clampedCurrent = hasKnownDuration
    ? Math.max(0, Math.min(safeDuration, currentTimeSec))
    : 0;
  const progressPercent = hasKnownDuration ? (clampedCurrent / safeDuration) * 100 : 0;

  const hoverTimeSec =
    hasKnownDuration && hoverPercent !== null ? (hoverPercent / 100) * safeDuration : null;

  const chapterMarkers = useMemo(
    () =>
      !hasKnownDuration
        ? []
        : chapters
            .map((ch, idx) => {
              const startSec = ticksToSeconds(ch.StartPositionTicks);
              const pct = (startSec / safeDuration) * 100;
              return {
                index: idx,
                name: ch.Name ?? `Chapter ${idx + 1}`,
                startSec,
                pct,
                tag: ch.ImageTag
              };
            })
            .filter((m) => m.pct > 0.5 && m.pct < 99.5),
    [chapters, hasKnownDuration, safeDuration]
  );

  const segmentMarkers = useMemo(
    () =>
      !hasKnownDuration
        ? []
        : segments
            .map((seg, idx) => {
              const start = ticksToSeconds(seg.StartTicks);
              const end = ticksToSeconds(seg.EndTicks);
              const left = Math.max(0, Math.min(100, (start / safeDuration) * 100));
              const right = Math.max(0, Math.min(100, (end / safeDuration) * 100));
              return {
                id: seg.Id ?? idx,
                type: seg.Type,
                left,
                width: Math.max(0, right - left)
              };
            })
            .filter((s) => s.width > 0.3),
    [segments, hasKnownDuration, safeDuration]
  );

  const previewChapter = useMemo(() => {
    if (hoverTimeSec === null || chapters.length === 0) return null;
    const idx = findActiveChapterIndex(chapters, hoverTimeSec);
    if (idx < 0) return null;
    const ch = chapters[idx];
    if (!ch) return null;

    return {
      index: idx,
      name: ch.Name ?? `Chapter ${idx + 1}`,
      thumbUrl: getChapterImageUrl(serverUrl, accessToken, itemId, idx, ch.ImageTag)
    };
  }, [hoverTimeSec, chapters, serverUrl, accessToken, itemId]);

  const computeFraction = (clientX: number): { pct: number; seconds: number } => {
    const el = trackRef.current;
    if (!el) return { pct: 0, seconds: 0 };
    const rect = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
    if (portalContainer) {
      const host = portalContainer.getBoundingClientRect();
      setPreviewPosition({
        left: rect.left + frac * rect.width - host.left,
        bottom: host.bottom - rect.top + 8,
        fraction: frac
      });
    }
    return {
      pct: frac * 100,
      seconds: frac * safeDuration
    };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.button !== 0 && event.pointerType === 'mouse') || !hasKnownDuration) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus();

    dragStartTimeRef.current = clampedCurrent;
    draggingPointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(true);
    onScrubStart?.();

    const { pct, seconds } = computeFraction(event.clientX);
    setHoverPercent(pct);
    onScrubPreview(seconds);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!hasKnownDuration) return;
    const { pct, seconds } = computeFraction(event.clientX);
    setHoverPercent(pct);

    if (dragging && draggingPointerIdRef.current === event.pointerId) {
      onScrubPreview(seconds);
    }
  };

  const cancelDrag = () => {
    draggingPointerIdRef.current = null;
    setDragging(false);
    setHoverPercent(null);
    if (onScrubCancel) {
      onScrubCancel();
    } else {
      onScrubCommit(dragStartTimeRef.current);
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingPointerIdRef.current !== event.pointerId) return;

    draggingPointerIdRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }

    if (event.type === 'pointercancel') {
      cancelDrag();
      return;
    }

    const { seconds } = computeFraction(event.clientX);
    setDragging(false);
    onScrubCommit(seconds);
    setHoverPercent(null);
  };

  const handleLostPointerCapture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingPointerIdRef.current !== event.pointerId) return;
    cancelDrag();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!hasKnownDuration || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = event.shiftKey ? 30 : 10;
    let nextTime: number | null = null;

    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        nextTime = Math.max(0, clampedCurrent - step);
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        nextTime = Math.min(safeDuration, clampedCurrent + step);
        break;
      case 'PageDown':
        nextTime = Math.max(0, clampedCurrent - 60);
        break;
      case 'PageUp':
        nextTime = Math.min(safeDuration, clampedCurrent + 60);
        break;
      case 'Home':
        nextTime = 0;
        break;
      case 'End':
        nextTime = safeDuration;
        break;
      default:
        return;
    }

    event.preventDefault();
    event.stopPropagation();
    onScrubCommit(nextTime);
  };

  const previewHalfWidth = previewChapter ? 88 : 40;
  const tooltipLeft = portalContainer && previewPosition
    ? `clamp(${previewHalfWidth + 8}px, ${previewPosition.left}px, calc(100% - ${previewHalfWidth + 8}px))`
    : `clamp(${previewHalfWidth}px, ${hoverPercent ?? progressPercent}%, calc(100% - ${previewHalfWidth}px))`;

  const preview = (
      <AnimatePresence initial={false}>
        {hoverPercent !== null && hoverTimeSec !== null ? (
          <motion.div
            key="timeline-hover-preview"
            data-slot="timeline-preview"
            aria-hidden="true"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.08 } }
                : { opacity: 0, y: 4, scale: 0.96, transition: { duration: 0.1, ease: 'easeOut' } }
            }
            transition={{ duration: reducedMotion ? 0.08 : 0.12, ease: 'easeOut' }}
            className="pointer-events-none absolute bottom-10 z-30 -translate-x-1/2"
            style={{ left: tooltipLeft, bottom: portalContainer ? previewPosition?.bottom : undefined }}
          >
            <div className={cn('obsidian-glass-prominent overflow-hidden rounded-[var(--radius-control)] border border-white/15 px-2.5 py-1.5 text-center shadow-xl', previewChapter ? 'w-44' : 'w-20')}>
              {previewChapter?.thumbUrl ? (
                <div className="mb-1.5 w-full overflow-hidden rounded-md bg-black/50 aspect-video obsidian-img-outline [@media(max-height:360px)]:hidden">
                  <img
                    src={previewChapter.thumbUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : null}
              <p className="font-mono text-xs font-semibold text-text-primary tabular-nums">
                {formatClock(hoverTimeSec)}
              </p>
              {previewChapter ? (
                <p className="mt-0.5 max-w-36 truncate text-[11px] text-text-secondary">
                  {previewChapter.name}
                </p>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
  );

  return (
    <div className="relative w-full">
      {/* Stay inside the fullscreen root, outside the clipping glass dock. */}
      {portalContainer ? createPortal(preview, portalContainer) : preview}
      {/* 40px Tall Accessible Scrub Rail */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Seek timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(clampedCurrent)}
        aria-valuetext={`${formatClock(clampedCurrent)} of ${formatClock(safeDuration)}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={handleLostPointerCapture}
        onPointerLeave={() => {
          if (!dragging) {
            setHoverPercent(null);
          }
        }}
        onKeyDown={handleKeyDown}
        className="group relative flex h-11 w-full touch-none items-center cursor-pointer focus-visible:outline-none"
      >
        {/* Rail Container */}
        <div
          className={cn(
            'relative w-full overflow-hidden rounded-full bg-white/20 transition-[height] duration-150 ease-out',
            'group-hover:h-2 group-focus-visible:h-2 group-focus-visible:ring-2 group-focus-visible:ring-accent group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-black/80',
            dragging ? 'h-2.5' : 'h-1.5'
          )}
        >
          {/* Buffered Ranges */}
          {hasKnownDuration
            ? bufferedRanges.map((range, idx) => {
                const left = Math.max(0, Math.min(100, (range.start / safeDuration) * 100));
                const right = Math.max(0, Math.min(100, (range.end / safeDuration) * 100));
                const width = Math.max(0, right - left);
                if (width <= 0.1) return null;

                return (
                  <span
                    key={idx}
                    aria-hidden="true"
                    className="absolute inset-y-0 rounded-full bg-white/32"
                    style={{ left: `${left}%`, width: `${width}%` }}
                  />
                );
              })
            : null}

          {/* Hover Scrub Preview Fill */}
          {hoverPercent !== null ? (
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 rounded-full bg-white/24"
              style={{ width: `${hoverPercent}%` }}
            />
          ) : null}

          {/* MediaSegments (Intro / Credits) */}
          {segmentMarkers.map((seg) => (
            <span
              key={seg.id}
              aria-hidden="true"
              className="absolute inset-y-0 bg-warning/55"
              style={{ left: `${seg.left}%`, width: `${seg.width}%` }}
            />
          ))}

          {/* Active Prime Azure Progress Fill */}
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 rounded-full bg-accent"
            style={{ width: `${progressPercent}%` }}
          />

          {/* Chapter Tick Markers */}
          {chapterMarkers.map((marker) => (
            <span
              key={marker.index}
              aria-hidden="true"
              className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-black/75"
              style={{ left: `${marker.pct}%` }}
            />
          ))}
        </div>

        {/* Tactile Liquid Glass Scrub Handle */}
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40 bg-text-primary',
            'shadow-sm transition-[transform,opacity,box-shadow] duration-150 ease-out',
            dragging
              ? 'size-4.5 scale-110 opacity-100 shadow-[0_0_0_5px_rgba(0,168,225,0.28)]'
              : 'size-3.5 opacity-95 group-hover:scale-125 group-focus-visible:scale-125'
          )}
          style={{ left: `${progressPercent}%` }}
        />
      </div>
    </div>
  );
}

import type { ChapterInfo, MediaSegmentDto } from '@jellyfin/sdk/lib/generated-client';
import { ticksToSeconds } from '@/lib/jellyfin/time';

export const UP_NEXT_COUNTDOWN_SECONDS = 10;

const END_CREDITS_CHAPTER_PATTERN =
  /\b((end|closing)\s+credits|credits|outro|ending|end\s+titles)\b/i;

export interface EndCreditsWindow {
  startSec: number;
  endSec: number;
  source: 'outro_segment' | 'credits_chapter' | 'duration_fallback';
  segmentId: string | null;
}

/**
 * Resolves the end-credits window used to trigger the Up Next overlay and
 * auto-play countdown cleanly before playback reaches the very end.
 */
export function resolveEndCreditsWindow(params: {
  durationSec: number;
  segments: MediaSegmentDto[];
  chapters: ChapterInfo[];
}): EndCreditsWindow | null {
  const { durationSec, segments, chapters } = params;

  // Priority 1: Jellyfin Outro MediaSegment near the actual end of the video
  // (guard against mid-credits Outro segments followed by a >15s post-credits scene).
  for (const seg of segments) {
    if (seg.Type !== 'Outro') continue;
    const startSec = ticksToSeconds(seg.StartTicks);
    const endSec = ticksToSeconds(seg.EndTicks);
    if (
      startSec > 0 &&
      endSec > startSec &&
      (durationSec <= 0 || durationSec - endSec <= 15)
    ) {
      return {
        startSec,
        endSec,
        source: 'outro_segment',
        segmentId: seg.Id ?? null
      };
    }
  }

  // Priority 2: End-credits chapter in the closing 30% of the episode.
  if (durationSec > 45 && chapters.length > 0) {
    for (let i = chapters.length - 1; i >= 0; i -= 1) {
      const ch = chapters[i];
      if (!ch || !END_CREDITS_CHAPTER_PATTERN.test(ch.Name ?? '')) continue;
      const startSec = ticksToSeconds(ch.StartPositionTicks);
      const remainingFromChapter = durationSec - startSec;
      if (
        startSec >= durationSec * 0.7 &&
        remainingFromChapter >= 10 &&
        remainingFromChapter <= 300
      ) {
        return {
          startSec,
          endSec: durationSec,
          source: 'credits_chapter',
          segmentId: null
        };
      }
    }
  }

  // Priority 3: Duration fallback when servers lack MediaSegments/chapters.
  if (durationSec > 45) {
    return {
      startSec: Math.max(10, durationSec - 30),
      endSec: durationSec,
      source: 'duration_fallback',
      segmentId: null
    };
  }
  if (durationSec > 20) {
    return {
      startSec: Math.max(10, durationSec - 15),
      endSec: durationSec,
      source: 'duration_fallback',
      segmentId: null
    };
  }

  return null;
}

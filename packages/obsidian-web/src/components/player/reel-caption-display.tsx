'use client';

import type { CSSProperties } from 'react';
import {
  resolveCaptionVisualStyle,
  type CaptionAppearance,
  type EnvironmentContrastFlags
} from '@/lib/subtitles/caption-config';
import type { ParsedSubtitleCue } from '@/lib/subtitles/caption-parser';
import { cn } from '@/lib/utils';

export interface ReelCaptionDisplayProps {
  cue: ParsedSubtitleCue;
  appearance: CaptionAppearance;
  fontSizePx: number;
  maxWidthPx: number;
  horizontalPaddingPx: number;
  verticalPaddingPx: number;
  borderRadiusPx: number;
  envContrast?: EnvironmentContrastFlags;
  isPreview?: boolean;
  className?: string;
}

export function ReelCaptionDisplay({
  cue,
  appearance,
  fontSizePx,
  maxWidthPx,
  horizontalPaddingPx,
  verticalPaddingPx,
  borderRadiusPx,
  envContrast,
  isPreview = false,
  className
}: ReelCaptionDisplayProps) {
  const visual = resolveCaptionVisualStyle(appearance, envContrast);
  const showSpeakerAccent = appearance.speakerAccent && Boolean(cue.speaker);

  // Check if the first line already carries the speaker prefix verbatim (e.g. "Maya: Look")
  // vs coming from an out-of-band WebVTT <v Maya> voice tag.
  const firstPlainLine = cue.lines[0]?.map((seg) => seg.text).join('').trim() ?? '';
  const speakerPrefixInBody =
    cue.speaker &&
    firstPlainLine.toLowerCase().startsWith(`${cue.speaker.toLowerCase()}:`);

  const plateStyle: CSSProperties = {
    fontSize: `${fontSizePx}px`,
    fontWeight: visual.fontWeight,
    lineHeight: 1.38,
    letterSpacing: '0.008em',
    color: visual.colorHex,
    backgroundColor: visual.backgroundColor,
    textShadow: visual.textShadow,
    backdropFilter: visual.backdropFilter,
    WebkitBackdropFilter: visual.backdropFilter,
    boxShadow: visual.boxShadow,
    maxWidth: `${maxWidthPx}px`,
    padding: visual.hasPlate ? `${verticalPaddingPx}px ${horizontalPaddingPx}px` : '2px 6px',
    borderRadius: `${borderRadiusPx}px`,
    fontVariantNumeric: 'lining-nums tabular-nums'
  };

  return (
    <div
      data-slot="reel-caption-plate"
      data-reel-caption-plate="true"
      data-caption-preset={appearance.preset}
      data-sound-cue={cue.isSoundCue ? 'true' : undefined}
      style={plateStyle}
      className={cn(
        'reel-caption-plate mx-auto w-fit max-w-full transition-[color,background-color] duration-100',
        isPreview && 'transition-[color,background-color,font-size,padding] duration-150',
        className
      )}
    >
      <div
        className={cn(
          'flex items-stretch',
          showSpeakerAccent ? 'gap-2.5 text-left' : 'justify-center text-center'
        )}
      >
        {showSpeakerAccent ? (
          <span
            data-reel-speaker-bar="true"
            aria-hidden="true"
            className="my-[0.12em] w-[2.5px] shrink-0 rounded-full"
            style={{
              backgroundColor: '#00A8E1',
              boxShadow: '0 0 8px rgba(0, 168, 225, 0.45)'
            }}
          />
        ) : null}

        <div className={cn('min-w-0', !showSpeakerAccent && 'text-center')}>
          {showSpeakerAccent && cue.speaker && !speakerPrefixInBody ? (
            <span
              data-slot="reel-caption-speaker"
              className="mb-[0.18em] block text-[0.68em] font-semibold tracking-[0.06em] uppercase opacity-80"
            >
              {cue.speaker}
            </span>
          ) : null}

          <div className={cn('space-y-[0.1em]', cue.isSoundCue && 'italic opacity-92')}>
            {cue.lines.map((segments, lineIdx) => (
              <div key={lineIdx} className="break-words [overflow-wrap:anywhere]">
                {segments.map((seg, segIdx) => (
                  <span
                    key={segIdx}
                    className={cn(
                      seg.italic && 'italic',
                      seg.bold && 'font-semibold',
                      seg.underline && 'underline decoration-1 underline-offset-2'
                    )}
                  >
                    {seg.text}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

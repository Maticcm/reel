'use client';

import { useMemo, useState } from 'react';
import type { CaptionAppearance } from '@/lib/subtitles/caption-config';
import type { ParsedSubtitleCue } from '@/lib/subtitles/caption-parser';
import { computeCaptionLayoutMetrics } from '@/lib/subtitles/video-bounds';
import { cn } from '@/lib/utils';
import { ReelCaptionDisplay } from './reel-caption-display';

type PreviewSceneId = 'night' | 'daylight' | 'complex';
type PreviewSampleId = 'dialogue' | 'speaker' | 'slovenian' | 'sdh';

const PREVIEW_SCENES: Record<
  PreviewSceneId,
  { label: string; backgroundStyle: string; accentLabel: string }
> = {
  night: {
    label: 'Night frame',
    accentLabel: 'Midnight cinema',
    backgroundStyle:
      'radial-gradient(ellipse at 25% 22%, rgba(0, 168, 225, 0.14), transparent 55%), linear-gradient(160deg, #07090D 0%, #101622 52%, #050608 100%)'
  },
  daylight: {
    label: 'Bright sky',
    accentLabel: 'Sunlit snow & clouds',
    backgroundStyle:
      'radial-gradient(ellipse at 70% 18%, rgba(255, 255, 255, 0.92), transparent 56%), linear-gradient(175deg, #CADCF0 0%, #E7EEF5 48%, #BFCAD6 100%)'
  },
  complex: {
    label: 'Mixed highlights',
    accentLabel: 'High-contrast edge test',
    backgroundStyle:
      'linear-gradient(125deg, #101318 0%, #242B35 28%, #D8E0E8 55%, #19222C 78%, #EAECEF 100%)'
  }
};

const PREVIEW_SAMPLES: Record<PreviewSampleId, { label: string; cue: ParsedSubtitleCue }> = {
  dialogue: {
    label: 'Dialogue',
    cue: {
      id: 'preview-dialogue',
      startSec: 0,
      endSec: 5,
      plainText: 'We move before dawn — before anyone notices the signal.',
      alignTop: false,
      isSoundCue: false,
      lines: [
        [{ text: 'We move before dawn \u2014' }],
        [{ text: 'before anyone notices the signal.' }]
      ]
    }
  },
  speaker: {
    label: 'Speaker',
    cue: {
      id: 'preview-speaker',
      startSec: 0,
      endSec: 5,
      speaker: 'Maya Lin',
      plainText: 'Hold the frequency steady until the gate clears.',
      alignTop: false,
      isSoundCue: false,
      lines: [[{ text: 'Hold the frequency steady until the gate clears.' }]]
    }
  },
  slovenian: {
    label: 'Slovenian',
    cue: {
      id: 'preview-slovenian',
      startSec: 0,
      endSec: 5,
      plainText: 'Čas je že, da končava to zgodbo brez strahu.',
      alignTop: false,
      isSoundCue: false,
      lines: [
        [{ text: 'Čas je že, da končava' }],
        [{ text: 'to zgodbo brez strahu.' }]
      ]
    }
  },
  sdh: {
    label: 'SDH',
    cue: {
      id: 'preview-sdh',
      startSec: 0,
      endSec: 5,
      plainText: '[DISTANT THUNDER ROLLING]',
      alignTop: false,
      isSoundCue: true,
      lines: [[{ text: '[DISTANT THUNDER ROLLING]' }]]
    }
  }
};

export interface ReelCaptionPreviewProps {
  appearance: CaptionAppearance;
  variant?: 'settings' | 'compact';
  testId?: string;
  className?: string;
}

export function ReelCaptionPreview({
  appearance,
  variant = 'settings',
  testId,
  className
}: ReelCaptionPreviewProps) {
  const [scene, setScene] = useState<PreviewSceneId>('night');
  const [sample, setSample] = useState<PreviewSampleId>('speaker');

  const isCompact = variant === 'compact';
  const stageWidth = isCompact ? 320 : 640;
  const stageHeight = isCompact ? 132 : 224;

  const layout = useMemo(
    () =>
      computeCaptionLayoutMetrics({
        videoRect: {
          left: 0,
          top: 0,
          width: stageWidth,
          height: stageHeight,
          leftInset: 0,
          topInset: 0,
          rightInset: 0,
          bottomInset: 0
        },
        containerHeight: stageHeight,
        scale: appearance.scale,
        position: appearance.position,
        isFullscreen: false,
        isHudVisible: false,
        hudBottomClearancePx: 0
      }),
    [stageWidth, stageHeight, appearance.scale, appearance.position]
  );

  // Boost minimum preview font cleanly so small container preview stays legible while preserving scale proportionality
  const previewFontSize = Math.round(Math.max(12.5, layout.fontSizePx * (isCompact ? 1.08 : 1.55)) * 10) / 10;
  const previewScaleText = `${Math.round(appearance.scale * 100)}% scale`;
  const activeCue = PREVIEW_SAMPLES[sample].cue;
  const isTop = appearance.position === 'top';

  return (
    <div
      data-slot="reel-caption-preview"
      data-testid={testId}
      className={cn(
        'overflow-hidden rounded-2xl border border-white/10 bg-[#0A0C10]',
        className
      )}
    >
      <div
        className={cn(
          'relative w-full overflow-hidden transition-[background] duration-200',
          isCompact ? 'h-[126px]' : 'h-[212px]'
        )}
        style={{ background: PREVIEW_SCENES[scene].backgroundStyle }}
      >
        {/* Subtle film letterbox & optical vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-black/15"
        />

        {/* Scene switcher pills in top-right */}
        <div className="relative z-10 flex items-center justify-between gap-2 px-3 pt-2.5">
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide backdrop-blur-md',
              scene === 'daylight'
                ? 'bg-black/45 text-white'
                : 'bg-white/10 text-white/85'
            )}
          >
            {previewScaleText}
          </span>

          <div
            role="group"
            aria-label="Preview scene lighting"
            className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-black/55 p-0.5 backdrop-blur-md"
          >
            {(['night', 'daylight', 'complex'] as const).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setScene(id)}
                className={cn(
                  'rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                  scene === id
                    ? 'bg-accent text-white shadow-xs'
                    : 'text-white/75 hover:text-white'
                )}
              >
                {id === 'night' ? 'Dark' : id === 'daylight' ? 'Bright' : 'Mixed'}
              </button>
            ))}
          </div>
        </div>

        {/* Positioned live caption plate */}
        <div
          className={cn(
            'absolute inset-x-0 flex justify-center px-4 transition-all duration-200',
            isTop
              ? 'top-10'
              : appearance.position === 'lower-third'
                ? 'bottom-8'
                : 'bottom-3.5'
          )}
        >
          <ReelCaptionDisplay
            cue={activeCue}
            appearance={appearance}
            fontSizePx={previewFontSize}
            maxWidthPx={isCompact ? 286 : 560}
            horizontalPaddingPx={Math.round(previewFontSize * 0.56)}
            verticalPaddingPx={Math.round(previewFontSize * 0.28)}
            borderRadiusPx={Math.round(previewFontSize * 0.4)}
            isPreview
          />
        </div>
      </div>

      {!isCompact ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-white/[0.02] px-3.5 py-2.5">
          <span className="text-[11px] font-medium text-text-secondary">
            Sample cue
          </span>
          <div role="group" aria-label="Preview caption sample" className="flex flex-wrap gap-1">
            {(['speaker', 'dialogue', 'slovenian', 'sdh'] as const).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setSample(id)}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                  sample === id
                    ? 'border-accent/55 bg-accent/18 text-accent'
                    : 'border-white/10 bg-white/[0.04] text-text-secondary hover:bg-white/[0.08] hover:text-text-primary'
                )}
              >
                {PREVIEW_SAMPLES[id].label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

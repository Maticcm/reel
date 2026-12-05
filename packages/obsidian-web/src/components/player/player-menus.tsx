'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  PlayMethod,
  type BaseItemDto,
  type ChapterInfo,
  type MediaSourceInfo,
  type MediaStream
} from '@jellyfin/sdk/lib/generated-client';
import {
  Captions,
  Check,
  ChevronRight,
  FastForward,
  Gauge,
  ListVideo,
  Maximize2,
  Settings2,
  Volume2
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { ExternalSubtitleTrack } from '@/store/playback-store';
import {
  buildCaptionAppearance,
  usePreferencesStore
} from '@/store/preferences-store';
import {
  CAPTION_PRESETS,
  CAPTION_PRESET_ORDER,
  SUBTITLE_TEXT_COLORS,
  applyCaptionPreset,
  clampTimingOffset,
  formatTimingOffset,
  mapAppearanceToLegacyBackdrop,
  type CaptionPresetId,
  type SubtitlePosition,
  type SubtitleTextColorId
} from '@/lib/subtitles/caption-config';
import { ReelCaptionPreview } from './reel-caption-preview';
import { formatClock, ticksToSeconds } from '@/lib/jellyfin/time';
import { STREAMING_BITRATE_OPTIONS } from '@/lib/settings/registry';
import { cn } from '@/lib/utils';
import {
  ASPECT_MODE_OPTIONS,
  findActiveChapterIndex,
  formatAspectRatioLabel,
  formatPlayMethodLabel,
  formatStreamSummary,
  type PlayerMenuId,
  type VideoAspectMode
} from './player-types';

const TRIGGER_BUTTON_CLASS = cn(
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium',
  'text-text-secondary transition-[background-color,color,transform] duration-150',
  'hover:bg-white/14 hover:text-text-primary active:scale-[0.96] cursor-pointer',
  'aria-[expanded=true]:bg-white/18 aria-[expanded=true]:text-text-primary',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
);

export interface PlayerTracksMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portalContainer: HTMLElement | null;
  topClearance: number;
  audioStreams: MediaStream[];
  activeAudioIndex: number | null;
  onSelectAudio: (index: number) => void;
  externalSubtitles: ExternalSubtitleTrack[];
  activeSubtitleIndex: number | null;
  onSelectSubtitle: (index: number | null) => void;
}

export function PlayerTracksMenu({
  open,
  onOpenChange,
  portalContainer,
  topClearance,
  audioStreams,
  activeAudioIndex,
  onSelectAudio,
  externalSubtitles,
  activeSubtitleIndex,
  onSelectSubtitle
}: PlayerTracksMenuProps) {
  const [activeTab, setActiveTab] = useState<'tracks' | 'appearance'>('tracks');

  const subtitleScale = usePreferencesStore((s) => s.subtitleScale);
  const subtitleBackdrop = usePreferencesStore((s) => s.subtitleBackdrop);
  const subtitlePreset = usePreferencesStore((s) => s.subtitlePreset);
  const subtitleFontWeight = usePreferencesStore((s) => s.subtitleFontWeight);
  const subtitleTextColor = usePreferencesStore((s) => s.subtitleTextColor);
  const subtitleBackgroundOpacity = usePreferencesStore((s) => s.subtitleBackgroundOpacity);
  const subtitleEdgeStrength = usePreferencesStore((s) => s.subtitleEdgeStrength);
  const subtitlePosition = usePreferencesStore((s) => s.subtitlePosition);
  const subtitleTimingOffsetSec = usePreferencesStore((s) => s.subtitleTimingOffsetSec);
  const subtitleSpeakerAccent = usePreferencesStore((s) => s.subtitleSpeakerAccent);
  const subtitleAdaptContrast = usePreferencesStore((s) => s.subtitleAdaptContrast);
  const updatePreferences = usePreferencesStore((s) => s.updatePreferences);

  const appearance = useMemo(
    () =>
      buildCaptionAppearance({
        glassQuality: 'high',
        reduceMotionOverride: false,
        cardDensity: 'comfortable',
        showTechBadges: true,
        maxStreamingBitrate: 120_000_000,
        autoPlayNext: true,
        introSkipMode: 'button',
        preferredAudioLang: '',
        preferredSubtitleLang: '',
        subtitleScale,
        subtitleBackdrop,
        subtitlePreset,
        subtitleFontWeight,
        subtitleTextColor,
        subtitleBackgroundOpacity,
        subtitleEdgeStrength,
        subtitlePosition,
        subtitleTimingOffsetSec,
        subtitleSpeakerAccent,
        subtitleAdaptContrast
      }),
    [
      subtitleScale,
      subtitleBackdrop,
      subtitlePreset,
      subtitleFontWeight,
      subtitleTextColor,
      subtitleBackgroundOpacity,
      subtitleEdgeStrength,
      subtitlePosition,
      subtitleTimingOffsetSec,
      subtitleSpeakerAccent,
      subtitleAdaptContrast
    ]
  );

  const handleSelectPreset = (presetId: CaptionPresetId) => {
    const next = applyCaptionPreset(appearance, presetId);
    void updatePreferences({
      subtitlePreset: next.preset,
      subtitleScale: next.scale,
      subtitleFontWeight: next.fontWeight,
      subtitleTextColor: next.textColor,
      subtitleBackgroundOpacity: next.backgroundOpacity,
      subtitleEdgeStrength: next.edgeStrength,
      subtitlePosition: next.position,
      subtitleSpeakerAccent: next.speakerAccent,
      subtitleAdaptContrast: next.adaptContrast,
      subtitleBackdrop: mapAppearanceToLegacyBackdrop(next.preset, next.backgroundOpacity)
    });
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="bare"
          size="custom"
          type="button"
          aria-label="Audio and subtitle tracks"
          className={TRIGGER_BUTTON_CLASS}
        >
          <Captions className="size-4.5" aria-hidden="true" />
          {activeSubtitleIndex !== null ? (
            <span className="hidden lg:inline text-[11px] font-semibold text-accent">CC</span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        sideOffset={78}
        collisionPadding={{ top: topClearance, right: 12, bottom: 12, left: 12 }}
        container={portalContainer}
        className="w-[min(22rem,calc(100vw-1.5rem))] max-h-[min(74dvh,var(--radix-popover-content-available-height))] overflow-y-auto overscroll-contain space-y-3.5 p-3.5"
      >
        {/* Tab Switcher: Tracks | Reel Captions */}
        <div
          role="tablist"
          aria-label="Tracks and caption appearance"
          className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tracks'}
            onClick={() => setActiveTab('tracks')}
            className={cn(
              'rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeTab === 'tracks'
                ? 'bg-accent/20 text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary'
            )}
          >
            Audio & Tracks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'appearance'}
            onClick={() => setActiveTab('appearance')}
            className={cn(
              'rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeTab === 'appearance'
                ? 'bg-accent/20 text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary'
            )}
          >
            Reel Captions
          </button>
        </div>

        {activeTab === 'tracks' ? (
          <>
            <div>
              <p className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                <Volume2 className="size-3.5 text-accent" aria-hidden="true" />
                <span>Audio track</span>
              </p>
              {audioStreams.length === 0 ? (
                <p className="px-2 py-1 text-xs text-text-muted">Default stream audio</p>
              ) : (
                <div className="max-h-36 space-y-0.5 overflow-y-auto overscroll-contain">
                  {audioStreams.map((stream) => {
                    const selected = stream.Index === activeAudioIndex;
                    return (
                      <Button
                        variant="bare"
                        size="custom"
                        key={stream.Index}
                        aria-pressed={selected}
                        type="button"
                        onClick={() => {
                          if (typeof stream.Index === 'number') {
                            onSelectAudio(stream.Index);
                            onOpenChange(false);
                          }
                        }}
                        className={cn(
                          'flex min-h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs transition-colors cursor-pointer',
                          selected
                            ? 'bg-accent/18 font-semibold text-text-primary'
                            : 'text-text-secondary hover:bg-white/10 hover:text-text-primary'
                        )}
                      >
                        <span className="truncate text-left">
                          {stream.DisplayTitle || stream.Language?.toUpperCase() || 'Audio track'}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {stream.ChannelLayout ? (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
                              {stream.ChannelLayout}
                            </span>
                          ) : null}
                          {selected ? (
                            <Check className="size-3.5 text-accent" aria-hidden="true" />
                          ) : null}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-white/10 pt-3">
              <p className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                <Captions className="size-3.5 text-accent" aria-hidden="true" />
                <span>Subtitles</span>
              </p>
              <div className="max-h-44 space-y-0.5 overflow-y-auto overscroll-contain">
                <Button
                  variant="bare"
                  size="custom"
                  type="button"
                  aria-pressed={activeSubtitleIndex === null}
                  onClick={() => {
                    onSelectSubtitle(null);
                    onOpenChange(false);
                  }}
                  className={cn(
                    'flex min-h-10 w-full items-center justify-between rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs transition-colors cursor-pointer',
                    activeSubtitleIndex === null
                      ? 'bg-accent/18 font-semibold text-text-primary'
                      : 'text-text-secondary hover:bg-white/10 hover:text-text-primary'
                  )}
                >
                  <span>Off</span>
                  {activeSubtitleIndex === null ? (
                    <Check className="size-3.5 text-accent" aria-hidden="true" />
                  ) : null}
                </Button>

                {externalSubtitles.map((sub) => {
                  const selected = sub.index === activeSubtitleIndex;
                  return (
                    <Button
                      variant="bare"
                      size="custom"
                      key={sub.index}
                      aria-pressed={selected}
                      type="button"
                      onClick={() => {
                        onSelectSubtitle(sub.index);
                        onOpenChange(false);
                      }}
                      className={cn(
                        'flex min-h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs transition-colors cursor-pointer',
                        selected
                          ? 'bg-accent/18 font-semibold text-text-primary'
                          : 'text-text-secondary hover:bg-white/10 hover:text-text-primary'
                      )}
                    >
                      <span className="truncate text-left">{sub.label}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        {sub.isForced ? (
                          <span className="rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-amber-300">
                            Forced
                          </span>
                        ) : null}
                        {sub.isHearingImpaired ? (
                          <span className="rounded bg-accent/18 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-accent">
                            SDH
                          </span>
                        ) : null}
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-text-muted">
                          {sub.codec}
                        </span>
                        {selected ? (
                          <Check className="size-3.5 text-accent" aria-hidden="true" />
                        ) : null}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>

            {/* Inline Quick Controls */}
            <div className="space-y-2.5 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-text-muted">Caption size</span>
                <div className="flex gap-1">
                  {[
                    { label: 'S', value: 0.85 },
                    { label: 'M', value: 1 },
                    { label: 'L', value: 1.2 },
                    { label: 'XL', value: 1.4 }
                  ].map((opt) => (
                    <Button
                      variant="bare"
                      size="custom"
                      key={opt.label}
                      type="button"
                      aria-pressed={Math.abs(subtitleScale - opt.value) < 0.05}
                      onClick={() => void updatePreferences({ subtitleScale: opt.value })}
                      className={cn(
                        'min-h-7 min-w-8 rounded-md border px-2 text-[11px] font-medium cursor-pointer transition-colors',
                        Math.abs(subtitleScale - opt.value) < 0.05
                          ? 'border-accent bg-accent/20 text-accent'
                          : 'border-white/12 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                      )}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-text-muted">Preset</span>
                <div className="flex flex-wrap justify-end gap-1">
                  {CAPTION_PRESET_ORDER.map((id) => (
                    <Button
                      variant="bare"
                      size="custom"
                      key={id}
                      type="button"
                      aria-pressed={subtitlePreset === id}
                      onClick={() => handleSelectPreset(id)}
                      className={cn(
                        'min-h-7 rounded-md border px-2 text-[11px] font-medium cursor-pointer transition-colors',
                        subtitlePreset === id
                          ? 'border-accent bg-accent/20 text-accent'
                          : 'border-white/12 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                      )}
                    >
                      {CAPTION_PRESETS[id].shortLabel}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <ReelCaptionPreview appearance={appearance} variant="compact" />

            <div className="grid grid-cols-2 gap-1.5">
              {CAPTION_PRESET_ORDER.map((id) => {
                const def = CAPTION_PRESETS[id];
                const active = subtitlePreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectPreset(id)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer',
                      active
                        ? 'border-accent bg-accent/18 text-text-primary'
                        : 'border-white/10 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                    )}
                  >
                    <div className="text-[11px] font-semibold">{def.label}</div>
                    <div className="text-[10px] text-text-muted">{def.tagline}</div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-text-muted">Text color</span>
                <div className="flex gap-1.5">
                  {(Object.keys(SUBTITLE_TEXT_COLORS) as SubtitleTextColorId[]).map((colorId) => {
                    const colorOpt = SUBTITLE_TEXT_COLORS[colorId];
                    const active = subtitleTextColor === colorId;
                    return (
                      <button
                        key={colorId}
                        type="button"
                        aria-label={colorOpt.label}
                        aria-pressed={active}
                        onClick={() => void updatePreferences({ subtitleTextColor: colorId })}
                        className={cn(
                          'size-6 rounded-full border p-0.5 transition-transform cursor-pointer',
                          active ? 'scale-110 border-accent' : 'border-white/25 hover:border-white/50'
                        )}
                      >
                        <span
                          className="block h-full w-full rounded-full"
                          style={{ backgroundColor: colorOpt.hex }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-text-muted">
                  <span>Backdrop opacity</span>
                  <span className="font-mono tabular-nums text-text-secondary">
                    {Math.round(subtitleBackgroundOpacity * 100)}%
                  </span>
                </div>
                <Slider
                  aria-label="Backdrop opacity"
                  value={[Math.round(subtitleBackgroundOpacity * 100)]}
                  min={0}
                  max={100}
                  step={5}
                  onValueChange={([pct]) => {
                    if (typeof pct === 'number') {
                      const val = Math.round(pct) / 100;
                      void updatePreferences({
                        subtitleBackgroundOpacity: val,
                        subtitleBackdrop: mapAppearanceToLegacyBackdrop(subtitlePreset, val)
                      });
                    }
                  }}
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-text-muted">
                  <span>Edge shadow</span>
                  <span className="font-mono tabular-nums text-text-secondary">
                    {Math.round(subtitleEdgeStrength * 100)}%
                  </span>
                </div>
                <Slider
                  aria-label="Edge shadow"
                  value={[Math.round(subtitleEdgeStrength * 100)]}
                  min={0}
                  max={100}
                  step={5}
                  onValueChange={([pct]) => {
                    if (typeof pct === 'number') {
                      void updatePreferences({ subtitleEdgeStrength: Math.round(pct) / 100 });
                    }
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] font-medium text-text-muted">Position</span>
                <div className="flex gap-1">
                  {(['bottom', 'lower-third', 'top'] as SubtitlePosition[]).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      aria-pressed={subtitlePosition === pos}
                      onClick={() => void updatePreferences({ subtitlePosition: pos })}
                      className={cn(
                        'min-h-6.5 rounded-md border px-2 text-[10px] font-medium cursor-pointer transition-colors',
                        subtitlePosition === pos
                          ? 'border-accent bg-accent/20 text-accent'
                          : 'border-white/12 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                      )}
                    >
                      {pos === 'bottom' ? 'Bottom' : pos === 'lower-third' ? 'Raised' : 'Top'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] font-medium text-text-muted">Timing sync</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      void updatePreferences({
                        subtitleTimingOffsetSec: clampTimingOffset(subtitleTimingOffsetSec - 0.5)
                      })
                    }
                    className="min-h-6.5 rounded-md border border-white/12 bg-white/[0.03] px-1.5 font-mono text-[10px] text-text-secondary hover:text-text-primary cursor-pointer"
                  >
                    -0.5s
                  </button>
                  <button
                    type="button"
                    onClick={() => void updatePreferences({ subtitleTimingOffsetSec: 0 })}
                    className="min-w-11 text-center font-mono text-[11px] font-semibold tabular-nums text-text-primary cursor-pointer"
                    title="Reset timing offset"
                  >
                    {formatTimingOffset(subtitleTimingOffsetSec)}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updatePreferences({
                        subtitleTimingOffsetSec: clampTimingOffset(subtitleTimingOffsetSec + 0.5)
                      })
                    }
                    className="min-h-6.5 rounded-md border border-white/12 bg-white/[0.03] px-1.5 font-mono text-[10px] text-text-secondary hover:text-text-primary cursor-pointer"
                  >
                    +0.5s
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] font-medium text-text-muted">Speaker marker</span>
                <button
                  type="button"
                  aria-pressed={subtitleSpeakerAccent}
                  onClick={() =>
                    void updatePreferences({ subtitleSpeakerAccent: !subtitleSpeakerAccent })
                  }
                  className={cn(
                    'min-h-6.5 rounded-md border px-2 text-[10px] font-medium cursor-pointer transition-colors',
                    subtitleSpeakerAccent
                      ? 'border-accent bg-accent/20 text-accent'
                      : 'border-white/12 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                  )}
                >
                  {subtitleSpeakerAccent ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export interface PlayerSettingsMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portalContainer: HTMLElement | null;
  topClearance: number;
  aspectMode: VideoAspectMode;
  onSelectAspectMode: (mode: VideoAspectMode) => void;
  videoDimensions: { width: number; height: number } | null;
  playbackRate: number;
  onSelectPlaybackRate: (rate: number) => void;
  playMethod: PlayMethod;
  forceTranscode: boolean;
  onForceTranscode: (enable: boolean) => void;
  maxStreamingBitrate: number;
  mediaSource?: MediaSourceInfo | null;
  onSelectQuality: (bitrate: number) => void;
}

export function PlayerSettingsMenu({
  open,
  onOpenChange,
  portalContainer,
  topClearance,
  aspectMode,
  onSelectAspectMode,
  videoDimensions,
  playbackRate,
  onSelectPlaybackRate,
  playMethod,
  forceTranscode,
  onForceTranscode,
  maxStreamingBitrate,
  mediaSource,
  onSelectQuality
}: PlayerSettingsMenuProps) {
  const aspectLabel = formatAspectRatioLabel(videoDimensions?.width, videoDimensions?.height);
  const streamSummary = formatStreamSummary(mediaSource, videoDimensions);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="bare"
          size="custom"
          type="button"
          aria-label="Playback speed and stream quality"
          className={TRIGGER_BUTTON_CLASS}
        >
          <Settings2 className="size-4.5" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        sideOffset={78}
        collisionPadding={{ top: topClearance, right: 12, bottom: 12, left: 12 }}
        container={portalContainer}
        className="w-72 max-h-[min(70dvh,var(--radix-popover-content-available-height))] space-y-4 overflow-y-auto overscroll-contain p-3.5"
      >
        {/* Aspect Ratio / Fill / Crop */}
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              <Maximize2 className="size-3 text-accent" aria-hidden="true" />
              <span>Aspect ratio</span>
            </span>
            {videoDimensions ? (
              <span className="font-mono text-[11px] text-text-muted tabular-nums">
                {videoDimensions.width}×{videoDimensions.height}
                {aspectLabel ? ` · ${aspectLabel}` : ''}
              </span>
            ) : null}
          </div>

          <div className="space-y-1">
            {ASPECT_MODE_OPTIONS.map((opt) => {
              const selected = aspectMode === opt.id;
              return (
                <Button
                  variant="bare"
                  size="custom"
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectAspectMode(opt.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-2 text-left transition-colors cursor-pointer',
                    selected
                      ? 'bg-accent/18 text-text-primary'
                      : 'text-text-secondary hover:bg-white/10 hover:text-text-primary'
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-text-primary">{opt.label}</p>
                    <p className="truncate text-[11px] text-text-muted">{opt.description}</p>
                  </div>
                  {selected ? (
                    <Check className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                  ) : null}
                </Button>
              );
            })}
          </div>
        </div>

        {/* Playback Speed */}
        <div className="border-t border-white/10 pt-3">
          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            Playback speed
          </p>
          <div className="grid grid-cols-4 gap-1.5">
            {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((rate) => (
              <Button
                variant="bare"
                size="custom"
                key={rate}
                type="button"
                aria-pressed={playbackRate === rate}
                onClick={() => onSelectPlaybackRate(rate)}
                className={cn(
                  'min-h-11 rounded-md border py-1 text-xs font-medium tabular-nums cursor-pointer transition-colors',
                  playbackRate === rate
                    ? 'border-accent bg-accent/18 text-accent'
                    : 'border-white/12 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                )}
              >
                {rate}×
              </Button>
            ))}
          </div>
        </div>

        {/* Stream Quality */}
        <div className="border-t border-white/10 pt-3">
          <p className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
            <Gauge className="size-3 text-accent" aria-hidden="true" />
            <span>Stream quality</span>
          </p>
          <div className="space-y-1">
            {STREAMING_BITRATE_OPTIONS.map((opt) => {
              const bitrate = Number(opt.value);
              const selected = maxStreamingBitrate === bitrate;
              return (
                <Button
                  variant="bare"
                  size="custom"
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    onSelectQuality(bitrate);
                    onOpenChange(false);
                  }}
                  className={cn(
                    'flex min-h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer',
                    selected
                      ? 'bg-accent/18 font-semibold text-text-primary'
                      : 'text-text-secondary hover:bg-white/10 hover:text-text-primary'
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {selected ? (
                    <Check className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                  ) : null}
                </Button>
              );
            })}
          </div>
        </div>

        {/* Stream Mode & Transcode Toggle */}
        <div className="border-t border-white/10 pt-3">
          <div className="mb-2 flex items-center justify-between px-1 text-[11px]">
            <span className="font-semibold uppercase tracking-[0.08em] text-text-muted">
              Stream mode
            </span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-text-primary">
              {formatPlayMethodLabel(playMethod)}
            </span>
          </div>

          {streamSummary ? (
            <p className="mb-2 px-1 font-mono text-[11px] text-text-muted tabular-nums">
              {streamSummary}
            </p>
          ) : null}

          <Button
            variant="bare"
            size="custom"
            type="button"
            onClick={() => {
              onForceTranscode(!forceTranscode);
              onOpenChange(false);
            }}
            className="flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-control)] border border-white/12 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-text-primary hover:bg-white/12 cursor-pointer"
          >
            <FastForward className="size-3.5 text-accent" aria-hidden="true" />
            <span>
              {forceTranscode
                ? 'Return to direct play auto-detect'
                : 'Switch to compatibility transcode'}
            </span>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export interface PlayerChaptersQueueMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portalContainer: HTMLElement | null;
  chapters: ChapterInfo[];
  currentTimeSec: number;
  onSeekTo: (seconds: number) => void;
  queue: BaseItemDto[];
  queueIndex: number;
  onPlayQueueItem: (itemId: string) => void;
}

export function PlayerChaptersQueueMenu({
  open,
  onOpenChange,
  portalContainer,
  chapters,
  currentTimeSec,
  onSeekTo,
  queue,
  queueIndex,
  onPlayQueueItem
}: PlayerChaptersQueueMenuProps) {
  const activeChapterIdx = findActiveChapterIndex(chapters, currentTimeSec);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="bare"
          size="custom"
          type="button"
          aria-label="Chapters and Up Next queue"
          className={cn(
            TRIGGER_BUTTON_CLASS,
            'border border-white/12 bg-white/[0.07] px-3 text-text-primary'
          )}
        >
          <ListVideo className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Chapters & Queue</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={14}
        collisionPadding={12}
        container={portalContainer}
        className="w-80 max-h-[min(70dvh,var(--radix-popover-content-available-height))] space-y-4 p-3.5"
      >
        {chapters.length > 0 ? (
          <div>
            <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              Chapters
            </h2>
            <div className="max-h-48 space-y-0.5 overflow-y-auto overscroll-contain">
              {chapters.map((ch, idx) => {
                const startSec = ticksToSeconds(ch.StartPositionTicks);
                const isCurrent = idx === activeChapterIdx;
                return (
                  <Button
                    variant="bare"
                    size="custom"
                    key={idx}
                    type="button"
                    onClick={() => {
                      onSeekTo(startSec);
                      onOpenChange(false);
                    }}
                    className={cn(
                      'flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.985] cursor-pointer',
                      isCurrent
                        ? 'bg-accent/18 font-semibold text-accent'
                        : 'text-text-primary hover:bg-white/10'
                    )}
                  >
                    <span className="truncate text-left">{ch.Name ?? `Chapter ${idx + 1}`}</span>
                    <span className="shrink-0 font-mono text-text-muted tabular-nums">
                      {formatClock(startSec)}
                    </span>
                  </Button>
                );
              })}
            </div>
          </div>
        ) : null}

        {queue.length > 1 ? (
          <div className={chapters.length > 0 ? 'border-t border-white/10 pt-3' : undefined}>
            <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              Up Next Queue
            </h2>
            <div className="max-h-48 space-y-0.5 overflow-y-auto overscroll-contain">
              {queue.map((qItem, idx) => (
                <Button
                  variant="bare"
                  size="custom"
                  key={qItem.Id ?? idx}
                  type="button"
                  onClick={() => {
                    if (qItem.Id) {
                      onPlayQueueItem(qItem.Id);
                      onOpenChange(false);
                    }
                  }}
                  className={cn(
                    'flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.985] cursor-pointer',
                    idx === queueIndex
                      ? 'bg-accent/18 font-semibold text-accent'
                      : 'text-text-primary hover:bg-white/10'
                  )}
                >
                  <span className="truncate text-left">
                    {typeof qItem.IndexNumber === 'number' ? `${qItem.IndexNumber}. ` : ''}
                    {qItem.Name}
                  </span>
                  <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export type { PlayerMenuId };

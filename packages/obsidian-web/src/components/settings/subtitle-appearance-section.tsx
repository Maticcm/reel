'use client';

import { useMemo } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ReelCaptionPreview } from '@/components/player/reel-caption-preview';
import {
  CAPTION_PRESETS,
  CAPTION_PRESET_ORDER,
  DEFAULT_CAPTION_APPEARANCE,
  SUBTITLE_TEXT_COLORS,
  applyCaptionPreset,
  clampTimingOffset,
  formatTimingOffset,
  mapAppearanceToLegacyBackdrop,
  type CaptionFontWeight,
  type CaptionPresetId,
  type SubtitlePosition,
  type SubtitleTextColorId
} from '@/lib/subtitles/caption-config';
import { SUBTITLE_SCALE_OPTIONS } from '@/lib/settings/registry';
import {
  buildCaptionAppearance,
  usePreferencesStore
} from '@/store/preferences-store';
import { cn } from '@/lib/utils';
import { SettingsRow } from './settings-primitives';

const WEIGHT_OPTIONS: ReadonlyArray<{ value: CaptionFontWeight; label: string }> = [
  { value: 400, label: 'Regular' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semibold' },
  { value: 700, label: 'Bold' }
];

const POSITION_OPTIONS: ReadonlyArray<{ value: SubtitlePosition; label: string }> = [
  { value: 'bottom', label: 'Bottom' },
  { value: 'lower-third', label: 'Raised' },
  { value: 'top', label: 'Top' }
];

export function SubtitleAppearanceSection() {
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

  const handleResetAppearance = () => {
    void updatePreferences({
      subtitlePreset: DEFAULT_CAPTION_APPEARANCE.preset,
      subtitleScale: DEFAULT_CAPTION_APPEARANCE.scale,
      subtitleFontWeight: DEFAULT_CAPTION_APPEARANCE.fontWeight,
      subtitleTextColor: DEFAULT_CAPTION_APPEARANCE.textColor,
      subtitleBackgroundOpacity: DEFAULT_CAPTION_APPEARANCE.backgroundOpacity,
      subtitleEdgeStrength: DEFAULT_CAPTION_APPEARANCE.edgeStrength,
      subtitlePosition: DEFAULT_CAPTION_APPEARANCE.position,
      subtitleTimingOffsetSec: DEFAULT_CAPTION_APPEARANCE.timingOffsetSec,
      subtitleSpeakerAccent: DEFAULT_CAPTION_APPEARANCE.speakerAccent,
      subtitleAdaptContrast: DEFAULT_CAPTION_APPEARANCE.adaptContrast,
      subtitleBackdrop: 'pill'
    });
  };

  const hasScaleMatch = SUBTITLE_SCALE_OPTIONS.some(
    (opt) => Math.abs(Number.parseFloat(opt.value) - subtitleScale) < 0.01
  );

  return (
    <>
      <div className="px-4 pt-4 pb-2 sm:px-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
              Reel Captions Live Preview
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            onClick={handleResetAppearance}
            className="h-7 gap-1.5 rounded-full px-2.5 text-[11px] text-text-secondary hover:text-text-primary"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            <span>Reset style</span>
          </Button>
        </div>

        <ReelCaptionPreview
          appearance={appearance}
          variant="settings"
          testId="subtitle-style-preview"
        />
      </div>

      <SettingsRow
        id="pref-sub-preset"
        label="Reel Captions preset"
        description="Curated cinematic caption treatments engineered for effortless legibility in dark and bright scenes."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <div
            id={controlId}
            aria-describedby={descriptionId}
            role="radiogroup"
            aria-label="Reel Captions preset"
            className="grid w-full grid-cols-2 gap-2 sm:w-[340px]"
          >
            {CAPTION_PRESET_ORDER.map((presetId) => {
              const def = CAPTION_PRESETS[presetId];
              const active = subtitlePreset === presetId;
              return (
                <label
                  key={presetId}
                  className={cn(
                    'flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-[border-color,background-color] duration-150 cursor-pointer',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
                    active
                      ? 'border-accent/65 bg-accent/14 text-text-primary'
                      : 'border-white/10 bg-white/[0.03] text-text-secondary hover:border-white/20 hover:bg-white/[0.06] hover:text-text-primary'
                  )}
                >
                  <input
                    type="radio"
                    name={controlId}
                    value={presetId}
                    checked={active}
                    onChange={() => handleSelectPreset(presetId)}
                    className="sr-only"
                  />
                  <span className="text-xs font-semibold">{def.label}</span>
                  <span className="mt-0.5 text-[10px] text-text-muted">{def.tagline}</span>
                </label>
              );
            })}
          </div>
        )}
      />

      <SettingsRow
        id="pref-sub-size"
        label="Subtitle text size"
        description="Scales captions proportionally relative to actual video dimensions and viewing distance."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <Select
            value={hasScaleMatch ? String(subtitleScale) : '1'}
            onValueChange={(val) =>
              void updatePreferences({ subtitleScale: Number.parseFloat(val) })
            }
          >
            <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SUBTITLE_SCALE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />

      <SettingsRow
        id="pref-sub-weight"
        label="Font weight & text tint"
        description="Fine-tune stroke presence and luminance to reduce halation on OLED displays."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <div
            id={controlId}
            aria-describedby={descriptionId}
            className="flex flex-col gap-2 sm:items-end"
          >
            <div className="flex flex-wrap gap-1">
              {WEIGHT_OPTIONS.map((opt) => {
                const active = subtitleFontWeight === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void updatePreferences({ subtitleFontWeight: opt.value })}
                    className={cn(
                      'min-h-8 rounded-lg border px-2.5 text-xs transition-colors cursor-pointer',
                      active
                        ? 'border-accent/65 bg-accent/18 font-semibold text-accent'
                        : 'border-white/10 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(SUBTITLE_TEXT_COLORS) as SubtitleTextColorId[]).map((colorId) => {
                const option = SUBTITLE_TEXT_COLORS[colorId];
                const active = subtitleTextColor === colorId;
                return (
                  <button
                    key={colorId}
                    type="button"
                    aria-label={option.label}
                    aria-pressed={active}
                    onClick={() => void updatePreferences({ subtitleTextColor: colorId })}
                    className={cn(
                      'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors cursor-pointer',
                      active
                        ? 'border-accent/70 bg-accent/16 text-text-primary'
                        : 'border-white/10 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-2.5 rounded-full border border-white/25"
                      style={{ backgroundColor: option.hex }}
                    />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      />

      <SettingsRow
        id="pref-sub-bg-opacity"
        label="Backdrop scrim opacity"
        description="Controls the obsidian glass veil behind dialogue (0% renders open cinema type)."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <div className="flex w-full items-center gap-3 sm:w-64">
            <Slider
              id={controlId}
              aria-describedby={descriptionId}
              aria-label="Backdrop scrim opacity"
              value={[Math.round(subtitleBackgroundOpacity * 100)]}
              min={0}
              max={100}
              step={5}
              onValueChange={([pct]) => {
                if (typeof pct === 'number') {
                  const nextOpacity = Math.round(pct) / 100;
                  void updatePreferences({
                    subtitleBackgroundOpacity: nextOpacity,
                    subtitleBackdrop: mapAppearanceToLegacyBackdrop(subtitlePreset, nextOpacity)
                  });
                }
              }}
            />
            <span className="w-10 text-right font-mono text-xs tabular-nums text-text-secondary">
              {Math.round(subtitleBackgroundOpacity * 100)}%
            </span>
          </div>
        )}
      />

      <SettingsRow
        id="pref-sub-edge"
        label="Edge & shadow definition"
        description="Adjusts sculpted two-stage text shadows for bright daylight scenes."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <div className="flex w-full items-center gap-3 sm:w-64">
            <Slider
              id={controlId}
              aria-describedby={descriptionId}
              aria-label="Edge and shadow definition"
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
            <span className="w-10 text-right font-mono text-xs tabular-nums text-text-secondary">
              {Math.round(subtitleEdgeStrength * 100)}%
            </span>
          </div>
        )}
      />

      <SettingsRow
        id="pref-sub-position"
        label="Vertical placement"
        description="Anchors captions cleanly inside letterboxed or full-frame aspect ratios."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <div id={controlId} aria-describedby={descriptionId} className="flex gap-1.5">
            {POSITION_OPTIONS.map((opt) => {
              const active = subtitlePosition === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void updatePreferences({ subtitlePosition: opt.value })}
                  className={cn(
                    'min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer',
                    active
                      ? 'border-accent/65 bg-accent/18 text-accent'
                      : 'border-white/10 bg-white/[0.03] text-text-secondary hover:text-text-primary'
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      />

      <SettingsRow
        id="pref-sub-offset"
        label="Timing sync offset"
        description="Shift subtitles earlier (-s) or later (+s) if an external caption track drifts."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <div
            id={controlId}
            aria-describedby={descriptionId}
            className="flex flex-wrap items-center gap-1.5"
          >
            {([-0.5, -0.1] as const).map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() =>
                  void updatePreferences({
                    subtitleTimingOffsetSec: clampTimingOffset(subtitleTimingOffsetSec + delta)
                  })
                }
                className="min-h-8 rounded-lg border border-white/12 bg-white/[0.04] px-2 font-mono text-[11px] text-text-secondary hover:bg-white/[0.09] hover:text-text-primary cursor-pointer"
              >
                {delta > 0 ? `+${delta}s` : `${delta}s`}
              </button>
            ))}
            <span className="min-w-14 text-center font-mono text-xs font-semibold tabular-nums text-text-primary">
              {formatTimingOffset(subtitleTimingOffsetSec)}
            </span>
            {([0.1, 0.5] as const).map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() =>
                  void updatePreferences({
                    subtitleTimingOffsetSec: clampTimingOffset(subtitleTimingOffsetSec + delta)
                  })
                }
                className="min-h-8 rounded-lg border border-white/12 bg-white/[0.04] px-2 font-mono text-[11px] text-text-secondary hover:bg-white/[0.09] hover:text-text-primary cursor-pointer"
              >
                {`+${delta}s`}
              </button>
            ))}
            {Math.abs(subtitleTimingOffsetSec) >= 0.05 ? (
              <button
                type="button"
                onClick={() => void updatePreferences({ subtitleTimingOffsetSec: 0 })}
                className="min-h-8 rounded-lg border border-white/10 px-2 text-[11px] text-text-muted hover:text-text-primary cursor-pointer"
              >
                Zero
              </button>
            ) : null}
          </div>
        )}
      />

      <SettingsRow
        id="pref-sub-speaker"
        label="Speaker accent marker"
        description="Adds a subtle #00A8E1 accent bar when subtitle dialogue identifies the active speaker."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <Switch
            id={controlId}
            aria-describedby={descriptionId}
            checked={subtitleSpeakerAccent}
            onCheckedChange={(checked) =>
              void updatePreferences({ subtitleSpeakerAccent: checked })
            }
          />
        )}
      />

      <SettingsRow
        id="pref-sub-contrast"
        label="Adaptive contrast guard"
        description="Boosts shadow scrim separation automatically in bright frames and high-contrast OS modes."
        scopeBadge="Synced"
        control={({ controlId, descriptionId }) => (
          <Switch
            id={controlId}
            aria-describedby={descriptionId}
            checked={subtitleAdaptContrast}
            onCheckedChange={(checked) =>
              void updatePreferences({ subtitleAdaptContrast: checked })
            }
          />
        )}
      />
    </>
  );
}

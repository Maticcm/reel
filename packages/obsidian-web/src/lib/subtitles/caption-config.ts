export type CaptionPresetId = 'reel-signature' | 'classic-cinema' | 'minimal' | 'high-contrast';

export type SubtitleTextColorId = 'soft-white' | 'pure-white' | 'warm-cream' | 'cinema-amber';

export type SubtitlePosition = 'bottom' | 'lower-third' | 'top';

export type CaptionFontWeight = 400 | 500 | 600 | 700;

export interface CaptionAppearance {
  preset: CaptionPresetId;
  scale: number;
  fontWeight: CaptionFontWeight;
  textColor: SubtitleTextColorId;
  backgroundOpacity: number;
  edgeStrength: number;
  position: SubtitlePosition;
  timingOffsetSec: number;
  speakerAccent: boolean;
  adaptContrast: boolean;
}

export interface CaptionPresetDefinition {
  id: CaptionPresetId;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  appearance: Omit<CaptionAppearance, 'timingOffsetSec'>;
}

export interface SubtitleColorOption {
  id: SubtitleTextColorId;
  label: string;
  hex: string;
}

export const SUBTITLE_TEXT_COLORS: Record<SubtitleTextColorId, SubtitleColorOption> = {
  'soft-white': {
    id: 'soft-white',
    label: 'Soft White',
    hex: '#F5F6F7'
  },
  'pure-white': {
    id: 'pure-white',
    label: 'Pure White',
    hex: '#FFFFFF'
  },
  'warm-cream': {
    id: 'warm-cream',
    label: 'Warm Cream',
    hex: '#F4EDE0'
  },
  'cinema-amber': {
    id: 'cinema-amber',
    label: 'Cinema Amber',
    hex: '#F6DF9C'
  }
};

export const CAPTION_PRESETS: Record<CaptionPresetId, CaptionPresetDefinition> = {
  'reel-signature': {
    id: 'reel-signature',
    label: 'Reel Signature',
    shortLabel: 'Signature',
    tagline: 'Signature',
    description:
      'Refined Plus Jakarta typography on an obsidian veil with soft contact shadows and subtle #00A8E1 speaker markers.',
    appearance: {
      preset: 'reel-signature',
      scale: 1,
      fontWeight: 500,
      textColor: 'soft-white',
      backgroundOpacity: 0.42,
      edgeStrength: 0.52,
      position: 'bottom',
      speakerAccent: true,
      adaptContrast: true
    }
  },
  'classic-cinema': {
    id: 'classic-cinema',
    label: 'Classic Cinema',
    shortLabel: 'Cinema',
    tagline: 'Open frame',
    description:
      'Unboxed warm theatrical type sculpted with layered soft shadow so every bright sky and shadow frame stays unobstructed.',
    appearance: {
      preset: 'classic-cinema',
      scale: 1,
      fontWeight: 500,
      textColor: 'warm-cream',
      backgroundOpacity: 0,
      edgeStrength: 0.92,
      position: 'bottom',
      speakerAccent: false,
      adaptContrast: true
    }
  },
  minimal: {
    id: 'minimal',
    label: 'Minimal',
    shortLabel: 'Minimal',
    tagline: 'Weightless',
    description:
      'Clean edge-sculpted lettering with zero plate chrome for listeners who only glance at dialogue occasionally.',
    appearance: {
      preset: 'minimal',
      scale: 0.95,
      fontWeight: 500,
      textColor: 'soft-white',
      backgroundOpacity: 0,
      edgeStrength: 0.68,
      position: 'bottom',
      speakerAccent: false,
      adaptContrast: false
    }
  },
  'high-contrast': {
    id: 'high-contrast',
    label: 'High Contrast',
    shortLabel: 'High Contrast',
    tagline: 'Max clarity',
    description:
      'Crisp semibold pure white ink atop a dense obsidian scrim for effortless readability in bright rooms or fast scenes.',
    appearance: {
      preset: 'high-contrast',
      scale: 1.1,
      fontWeight: 600,
      textColor: 'pure-white',
      backgroundOpacity: 0.88,
      edgeStrength: 0.72,
      position: 'bottom',
      speakerAccent: true,
      adaptContrast: true
    }
  }
};

export const CAPTION_PRESET_ORDER: readonly CaptionPresetId[] = [
  'reel-signature',
  'classic-cinema',
  'minimal',
  'high-contrast'
];

export const DEFAULT_CAPTION_APPEARANCE: CaptionAppearance = {
  ...CAPTION_PRESETS['reel-signature'].appearance,
  timingOffsetSec: 0
};

export function clampCaptionScale(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 1;
  return Math.round(Math.min(1.65, Math.max(0.75, num)) * 100) / 100;
}

export function clampUnitInterval(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(1, Math.max(0, num)) * 100) / 100;
}

export function clampTimingOffset(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  const clamped = Math.min(10, Math.max(-10, num));
  return Math.round(clamped * 10) / 10;
}

export function normalizeFontWeight(value: unknown, fallback: CaptionFontWeight): CaptionFontWeight {
  const num = typeof value === 'number' ? value : Number(value);
  if (num === 400 || num === 500 || num === 600 || num === 700) {
    return num;
  }
  return fallback;
}

export function sanitizeCaptionAppearance(raw: unknown): CaptionAppearance {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const preset: CaptionPresetId =
    obj.preset === 'reel-signature' ||
    obj.preset === 'classic-cinema' ||
    obj.preset === 'minimal' ||
    obj.preset === 'high-contrast'
      ? obj.preset
      : 'reel-signature';

  const base = CAPTION_PRESETS[preset].appearance;

  const textColor: SubtitleTextColorId =
    obj.textColor === 'soft-white' ||
    obj.textColor === 'pure-white' ||
    obj.textColor === 'warm-cream' ||
    obj.textColor === 'cinema-amber'
      ? obj.textColor
      : base.textColor;

  const position: SubtitlePosition =
    obj.position === 'bottom' || obj.position === 'lower-third' || obj.position === 'top'
      ? obj.position
      : base.position;

  return {
    preset,
    scale: obj.scale !== undefined ? clampCaptionScale(obj.scale) : base.scale,
    fontWeight: normalizeFontWeight(obj.fontWeight, base.fontWeight),
    textColor,
    backgroundOpacity: clampUnitInterval(obj.backgroundOpacity, base.backgroundOpacity),
    edgeStrength: clampUnitInterval(obj.edgeStrength, base.edgeStrength),
    position,
    timingOffsetSec: clampTimingOffset(obj.timingOffsetSec),
    speakerAccent:
      typeof obj.speakerAccent === 'boolean' ? obj.speakerAccent : base.speakerAccent,
    adaptContrast:
      typeof obj.adaptContrast === 'boolean' ? obj.adaptContrast : base.adaptContrast
  };
}

export function applyCaptionPreset(
  current: CaptionAppearance,
  preset: CaptionPresetId
): CaptionAppearance {
  return {
    ...CAPTION_PRESETS[preset].appearance,
    timingOffsetSec: current.timingOffsetSec
  };
}

export function mapAppearanceToLegacyBackdrop(
  preset: CaptionPresetId,
  backgroundOpacity: number
): 'pill' | 'outline' | 'none' {
  if (backgroundOpacity >= 0.2) return 'pill';
  if (preset === 'minimal' && backgroundOpacity < 0.05) return 'none';
  return 'outline';
}

export function formatTimingOffset(offsetSec: number): string {
  const rounded = Math.round(offsetSec * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0.0s';
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}s`;
}

export interface EnvironmentContrastFlags {
  forcedColors?: boolean;
  prefersHighContrast?: boolean;
  reduceTransparency?: boolean;
}

export interface ResolvedCaptionVisualStyle {
  colorHex: string;
  fontWeight: CaptionFontWeight;
  backgroundColor: string;
  hasPlate: boolean;
  backdropFilter?: string;
  boxShadow?: string;
  textShadow: string;
}

export function resolveCaptionVisualStyle(
  appearance: CaptionAppearance,
  env: EnvironmentContrastFlags = {}
): ResolvedCaptionVisualStyle {
  const colorHex =
    (env.prefersHighContrast ? '#FFFFFF' : undefined) ??
    SUBTITLE_TEXT_COLORS[appearance.textColor]?.hex ??
    '#F5F6F7';

  let effectiveBgOpacity = appearance.backgroundOpacity;
  if (appearance.adaptContrast && env.prefersHighContrast) {
    effectiveBgOpacity = Math.max(effectiveBgOpacity, 0.86);
  }
  if (env.reduceTransparency && effectiveBgOpacity > 0.05) {
    effectiveBgOpacity = Math.max(effectiveBgOpacity, 0.88);
  }

  const effectiveEdge = Math.max(
    appearance.edgeStrength,
    appearance.adaptContrast && effectiveBgOpacity < 0.22 ? 0.58 : 0
  );

  // Sculpted two-stage text shadow: tight contact definition plus soft ambient falloff
  // rather than thick muddied strokes or harsh outlines.
  const contactAlpha = Math.min(0.96, 0.25 + effectiveEdge * 0.7);
  const ambientAlpha = Math.min(0.88, 0.14 + effectiveEdge * 0.68);
  const unboxedBoost =
    effectiveBgOpacity < 0.14 && appearance.adaptContrast
      ? `, 0 1px 16px rgba(0, 0, 0, ${(0.28 + effectiveEdge * 0.36).toFixed(2)})`
      : '';

  const textShadow =
    effectiveEdge <= 0.04
      ? '0 1px 2px rgba(0, 0, 0, 0.35)'
      : `0 1px 2px rgba(0, 0, 0, ${contactAlpha.toFixed(2)}), 0 2px 10px rgba(0, 0, 0, ${ambientAlpha.toFixed(2)})${unboxedBoost}`;

  const hasPlate = effectiveBgOpacity >= 0.04;
  const backgroundColor = hasPlate
    ? `rgba(8, 9, 11, ${effectiveBgOpacity.toFixed(2)})`
    : 'transparent';

  const useBlur =
    !env.reduceTransparency && !env.forcedColors && effectiveBgOpacity >= 0.16 && effectiveBgOpacity < 0.84;

  const boxShadow = hasPlate
    ? `inset 0 1px 0 rgba(255, 255, 255, ${(0.025 + effectiveBgOpacity * 0.035).toFixed(3)}), 0 8px 24px -6px rgba(0, 0, 0, ${(0.22 + effectiveBgOpacity * 0.36).toFixed(2)})`
    : undefined;

  return {
    colorHex,
    fontWeight:
      env.prefersHighContrast && appearance.fontWeight < 600 ? 600 : appearance.fontWeight,
    backgroundColor,
    hasPlate,
    backdropFilter: useBlur ? 'blur(10px) saturate(112%)' : undefined,
    boxShadow,
    textShadow
  };
}

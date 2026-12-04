import type { SubtitleBackdrop, IntroSkipMode } from '@/store/preferences-store';

export type SettingsCategoryId =
  | 'general'
  | 'playback'
  | 'personalization'
  | 'account'
  | 'integrations'
  | 'administration';

export type SettingScope = 'user' | 'device' | 'server';

export type SettingStorage =
  | 'jellyfin_display_prefs'
  | 'device_local'
  | 'orbit_db'
  | 'seerr_admin_db'
  | 'auth_session';

export type SettingSaveMode = 'auto' | 'manual_form' | 'confirmed_action';

export interface SettingMetadata {
  id: string;
  label: string;
  category: SettingsCategoryId;
  scope: SettingScope;
  storage: SettingStorage;
  saveMode: SettingSaveMode;
  adminOnly?: boolean;
}

export const SETTINGS_REGISTRY: readonly SettingMetadata[] = [
  // General
  {
    id: 'cardDensity',
    label: 'Interface density',
    category: 'general',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'glassQuality',
    label: 'Glass surface quality',
    category: 'general',
    scope: 'device',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'showTechBadges',
    label: 'Show technical badges',
    category: 'general',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'reduceMotionOverride',
    label: 'Reduce motion',
    category: 'general',
    scope: 'device',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'resetPreferences',
    label: 'Restore default preferences',
    category: 'general',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'confirmed_action'
  },

  // Playback
  {
    id: 'maxStreamingBitrate',
    label: 'Maximum streaming quality',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'autoPlayNext',
    label: 'Auto-play next episode',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'introSkipMode',
    label: 'Intro & credits skipping',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'preferredAudioLang',
    label: 'Preferred audio language',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'preferredSubtitleLang',
    label: 'Preferred subtitle language',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleScale',
    label: 'Subtitle text size',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleBackdrop',
    label: 'Subtitle backdrop',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitlePreset',
    label: 'Reel Captions preset',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleFontWeight',
    label: 'Subtitle font weight',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleTextColor',
    label: 'Subtitle ink color',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleBackgroundOpacity',
    label: 'Subtitle backdrop opacity',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleEdgeStrength',
    label: 'Subtitle shadow definition',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitlePosition',
    label: 'Subtitle placement',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleTimingOffsetSec',
    label: 'Subtitle timing offset',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleSpeakerAccent',
    label: 'Speaker accent marker',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'subtitleAdaptContrast',
    label: 'Adaptive brightness & contrast',
    category: 'playback',
    scope: 'user',
    storage: 'jellyfin_display_prefs',
    saveMode: 'auto'
  },
  {
    id: 'musicCrossfadeSeconds',
    label: 'Track crossfade',
    category: 'playback',
    scope: 'device',
    storage: 'device_local',
    saveMode: 'auto'
  },
  {
    id: 'musicRepeatMode',
    label: 'Repeat mode',
    category: 'playback',
    scope: 'device',
    storage: 'device_local',
    saveMode: 'auto'
  },
  {
    id: 'musicShuffle',
    label: 'Shuffle playback',
    category: 'playback',
    scope: 'device',
    storage: 'device_local',
    saveMode: 'auto'
  },
  {
    id: 'musicVolume',
    label: 'Default music volume',
    category: 'playback',
    scope: 'device',
    storage: 'device_local',
    saveMode: 'auto'
  },

  // Personalization (ORBIT)
  {
    id: 'orbit.personalizationEnabled',
    label: 'Enable ORBIT personalization',
    category: 'personalization',
    scope: 'user',
    storage: 'orbit_db',
    saveMode: 'auto'
  },
  {
    id: 'orbit.detailedTrackingEnabled',
    label: 'Learn from playback and browse activity',
    category: 'personalization',
    scope: 'user',
    storage: 'orbit_db',
    saveMode: 'auto'
  },
  {
    id: 'orbit.explorationRatio',
    label: 'Discovery exploration ratio',
    category: 'personalization',
    scope: 'user',
    storage: 'orbit_db',
    saveMode: 'auto'
  },
  {
    id: 'orbit.retentionDays',
    label: 'Interaction history retention',
    category: 'personalization',
    scope: 'user',
    storage: 'orbit_db',
    saveMode: 'auto'
  },
  {
    id: 'orbit.tasteSeeds',
    label: 'Taste seeds',
    category: 'personalization',
    scope: 'user',
    storage: 'orbit_db',
    saveMode: 'manual_form'
  },
  {
    id: 'orbit.resetProfile',
    label: 'Reset learned preferences',
    category: 'personalization',
    scope: 'user',
    storage: 'orbit_db',
    saveMode: 'confirmed_action'
  },
  {
    id: 'orbit.deleteHistory',
    label: 'Delete local ORBIT history',
    category: 'personalization',
    scope: 'user',
    storage: 'orbit_db',
    saveMode: 'confirmed_action'
  },

  // Account
  {
    id: 'auth.session',
    label: 'Session management',
    category: 'account',
    scope: 'device',
    storage: 'auth_session',
    saveMode: 'confirmed_action'
  },

  // Administration (Admin only)
  {
    id: 'seerr.adminConfig',
    label: 'ORBIT -> Seerr Integration',
    category: 'administration',
    scope: 'server',
    storage: 'seerr_admin_db',
    saveMode: 'manual_form',
    adminOnly: true
  },
  {
    id: 'orbit.rebuildCache',
    label: 'Refresh Catalog & Rebuild Cache',
    category: 'administration',
    scope: 'server',
    storage: 'orbit_db',
    saveMode: 'confirmed_action',
    adminOnly: true
  }
] as const;

export const LANGUAGE_DEFAULT_SENTINEL = '__default__';

export interface SelectOption<T = string> {
  value: T;
  label: string;
}

export const LANGUAGE_OPTIONS: readonly SelectOption[] = [
  { value: LANGUAGE_DEFAULT_SENTINEL, label: 'Server default' },
  { value: 'eng', label: 'English' },
  { value: 'spa', label: 'Spanish' },
  { value: 'fra', label: 'French' },
  { value: 'deu', label: 'German' },
  { value: 'ita', label: 'Italian' },
  { value: 'por', label: 'Portuguese' },
  { value: 'jpn', label: 'Japanese' },
  { value: 'kor', label: 'Korean' },
  { value: 'zho', label: 'Chinese' },
  { value: 'rus', label: 'Russian' },
  { value: 'slv', label: 'Slovenian' },
  { value: 'pol', label: 'Polish' },
  { value: 'nld', label: 'Dutch' },
  { value: 'swe', label: 'Swedish' },
  { value: 'ara', label: 'Arabic' },
  { value: 'hin', label: 'Hindi' }
];

export const SUBTITLE_LANGUAGE_OPTIONS: readonly SelectOption[] = [
  { value: LANGUAGE_DEFAULT_SENTINEL, label: 'Server default' },
  { value: 'off', label: 'Off (disable automatic subtitles)' },
  ...LANGUAGE_OPTIONS.slice(1)
];

export const STREAMING_BITRATE_OPTIONS: readonly SelectOption<string>[] = [
  { value: '120000000', label: 'Original / Direct Play (up to 120 Mbps)' },
  { value: '40000000', label: '4K High (40 Mbps)' },
  { value: '20000000', label: '1080p Studio (20 Mbps)' },
  { value: '8000000', label: '1080p Saver (8 Mbps)' },
  { value: '4000000', label: '720p Mobile (4 Mbps)' }
];

export const INTRO_SKIP_OPTIONS: readonly SelectOption<IntroSkipMode>[] = [
  { value: 'button', label: 'Show Skip button' },
  { value: 'auto', label: 'Automatically skip segments' },
  { value: 'off', label: 'Off' }
];

export const SUBTITLE_SCALE_OPTIONS: readonly SelectOption<string>[] = [
  { value: '0.85', label: 'Small (85%)' },
  { value: '1', label: 'Standard (100%)' },
  { value: '1.15', label: 'Medium-Large (115%)' },
  { value: '1.2', label: 'Large (120%)' },
  { value: '1.4', label: 'Extra large (140%)' },
  { value: '1.6', label: 'Cinema TV (160%)' }
];

export const SUBTITLE_BACKDROP_OPTIONS: readonly SelectOption<SubtitleBackdrop>[] = [
  { value: 'pill', label: 'Frosted backdrop pill' },
  { value: 'outline', label: 'Drop shadow outline' },
  { value: 'none', label: 'Minimal plain text' }
];

const ISO_LANGUAGE_ALIASES: Record<string, string> = {
  en: 'eng',
  eng: 'eng',
  es: 'spa',
  spa: 'spa',
  fr: 'fra',
  fra: 'fra',
  fre: 'fra',
  de: 'deu',
  deu: 'deu',
  ger: 'deu',
  it: 'ita',
  ita: 'ita',
  pt: 'por',
  por: 'por',
  ja: 'jpn',
  jp: 'jpn',
  jpn: 'jpn',
  ko: 'kor',
  kor: 'kor',
  zh: 'zho',
  zho: 'zho',
  chi: 'zho',
  ru: 'rus',
  rus: 'rus',
  sl: 'slv',
  slv: 'slv',
  pl: 'pol',
  pol: 'pol',
  nl: 'nld',
  nld: 'nld',
  dut: 'nld',
  sv: 'swe',
  swe: 'swe',
  ar: 'ara',
  ara: 'ara',
  hi: 'hin',
  hin: 'hin'
};

export function normalizeLanguageCode(raw?: string | null): string {
  if (!raw) return '';
  const base = raw.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  if (!base || base === 'und') return '';
  return ISO_LANGUAGE_ALIASES[base] ?? base;
}

export function languagesMatch(streamLang?: string | null, preferredLang?: string | null): boolean {
  const normStream = normalizeLanguageCode(streamLang);
  const normPref = normalizeLanguageCode(preferredLang);
  if (!normStream || !normPref) return false;
  return normStream === normPref;
}

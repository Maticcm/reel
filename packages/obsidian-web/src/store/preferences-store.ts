'use client';

import { create } from 'zustand';
import { getDisplayPreferenceApi } from '@jellyfin/sdk/lib/utils/api/display-preference-api';
import type { DisplayPreferencesDto } from '@jellyfin/sdk/lib/generated-client';
import { notify } from '@/components/obsidian/toast-provider';
import {
  CAPTION_PRESETS,
  DEFAULT_CAPTION_APPEARANCE,
  clampCaptionScale,
  clampTimingOffset,
  clampUnitInterval,
  mapAppearanceToLegacyBackdrop,
  normalizeFontWeight,
  type CaptionAppearance,
  type CaptionFontWeight,
  type CaptionPresetId,
  type SubtitlePosition,
  type SubtitleTextColorId
} from '@/lib/subtitles/caption-config';
import { useAuthStore } from './auth-store';

export type GlassQuality = 'high' | 'standard' | 'reduced';
export type CardDensity = 'comfortable' | 'compact';
export type IntroSkipMode = 'button' | 'auto' | 'off';
export type SubtitleBackdrop = 'pill' | 'outline' | 'none';
export type PreferenceSyncStatus = 'idle' | 'loading' | 'saving' | 'synced' | 'local_only' | 'error';

export interface ObsidianPreferences {
  glassQuality: GlassQuality;
  reduceMotionOverride: boolean;
  cardDensity: CardDensity;
  showTechBadges: boolean;
  maxStreamingBitrate: number;
  autoPlayNext: boolean;
  introSkipMode: IntroSkipMode;
  subtitleScale: number;
  subtitleBackdrop: SubtitleBackdrop;
  subtitlePreset: CaptionPresetId;
  subtitleFontWeight: CaptionFontWeight;
  subtitleTextColor: SubtitleTextColorId;
  subtitleBackgroundOpacity: number;
  subtitleEdgeStrength: number;
  subtitlePosition: SubtitlePosition;
  subtitleTimingOffsetSec: number;
  subtitleSpeakerAccent: boolean;
  subtitleAdaptContrast: boolean;
  preferredAudioLang: string;
  preferredSubtitleLang: string;
}

export const DEFAULT_PREFS: ObsidianPreferences = {
  glassQuality: 'high',
  reduceMotionOverride: false,
  cardDensity: 'comfortable',
  showTechBadges: true,
  maxStreamingBitrate: 120_000_000,
  autoPlayNext: true,
  introSkipMode: 'button',
  subtitleScale: 1,
  subtitleBackdrop: 'pill',
  subtitlePreset: DEFAULT_CAPTION_APPEARANCE.preset,
  subtitleFontWeight: DEFAULT_CAPTION_APPEARANCE.fontWeight,
  subtitleTextColor: DEFAULT_CAPTION_APPEARANCE.textColor,
  subtitleBackgroundOpacity: DEFAULT_CAPTION_APPEARANCE.backgroundOpacity,
  subtitleEdgeStrength: DEFAULT_CAPTION_APPEARANCE.edgeStrength,
  subtitlePosition: DEFAULT_CAPTION_APPEARANCE.position,
  subtitleTimingOffsetSec: DEFAULT_CAPTION_APPEARANCE.timingOffsetSec,
  subtitleSpeakerAccent: DEFAULT_CAPTION_APPEARANCE.speakerAccent,
  subtitleAdaptContrast: DEFAULT_CAPTION_APPEARANCE.adaptContrast,
  preferredAudioLang: '',
  preferredSubtitleLang: ''
};

const DISPLAY_PREFS_ID = 'obsidian-prefs';
const CUSTOM_PREF_KEY = 'obsidian.preferences';

export function getScopedPrefsKey(serverUrl?: string | null, userId?: string | null): string | null {
  if (!userId) {
    return null;
  }
  const cleanServer = serverUrl?.trim().replace(/\/+$/, '') || 'default';
  return `obsidian.prefs.v2::${encodeURIComponent(cleanServer)}::${encodeURIComponent(userId)}`;
}

export function sanitizePreferences(
  input: Partial<ObsidianPreferences> | null | undefined,
  fallback: ObsidianPreferences = DEFAULT_PREFS
): ObsidianPreferences {
  if (!input || typeof input !== 'object') {
    return { ...fallback };
  }

  const glassQuality: GlassQuality =
    input.glassQuality === 'high' || input.glassQuality === 'standard' || input.glassQuality === 'reduced'
      ? input.glassQuality
      : fallback.glassQuality;

  const cardDensity: CardDensity =
    input.cardDensity === 'comfortable' || input.cardDensity === 'compact'
      ? input.cardDensity
      : fallback.cardDensity;

  const introSkipMode: IntroSkipMode =
    input.introSkipMode === 'button' || input.introSkipMode === 'auto' || input.introSkipMode === 'off'
      ? input.introSkipMode
      : fallback.introSkipMode;

  const subtitleBackdrop: SubtitleBackdrop =
    input.subtitleBackdrop === 'pill' || input.subtitleBackdrop === 'outline' || input.subtitleBackdrop === 'none'
      ? input.subtitleBackdrop
      : fallback.subtitleBackdrop;

  const rawBitrate = input.maxStreamingBitrate;
  const maxStreamingBitrate =
    typeof rawBitrate === 'number' && Number.isFinite(rawBitrate)
      ? Math.max(1_000_000, Math.min(200_000_000, Math.round(rawBitrate)))
      : fallback.maxStreamingBitrate;

  const rawScale = input.subtitleScale;
  const subtitleScale =
    typeof rawScale === 'number' && Number.isFinite(rawScale)
      ? clampCaptionScale(Math.min(rawScale, 1.6))
      : fallback.subtitleScale;

  // Migrate legacy 3-option backdrop preference when new Reel Captions fields are absent.
  const hasExplicitPreset =
    input.subtitlePreset === 'reel-signature' ||
    input.subtitlePreset === 'classic-cinema' ||
    input.subtitlePreset === 'minimal' ||
    input.subtitlePreset === 'high-contrast';

  let subtitlePreset: CaptionPresetId = hasExplicitPreset
    ? (input.subtitlePreset as CaptionPresetId)
    : fallback.subtitlePreset;

  let legacySeededPreset = false;
  if (!hasExplicitPreset && input.subtitleBackdrop !== undefined) {
    if (input.subtitleBackdrop === 'outline') {
      subtitlePreset = 'classic-cinema';
      legacySeededPreset = true;
    } else if (input.subtitleBackdrop === 'none') {
      subtitlePreset = 'minimal';
      legacySeededPreset = true;
    } else if (input.subtitleBackdrop === 'pill') {
      subtitlePreset = 'reel-signature';
      legacySeededPreset = true;
    }
  }

  const presetDefaults = CAPTION_PRESETS[subtitlePreset].appearance;
  const fallbackAppearance = legacySeededPreset
    ? presetDefaults
    : {
        fontWeight: fallback.subtitleFontWeight,
        textColor: fallback.subtitleTextColor,
        backgroundOpacity: fallback.subtitleBackgroundOpacity,
        edgeStrength: fallback.subtitleEdgeStrength,
        position: fallback.subtitlePosition,
        speakerAccent: fallback.subtitleSpeakerAccent,
        adaptContrast: fallback.subtitleAdaptContrast
      };

  const subtitleFontWeight = normalizeFontWeight(
    input.subtitleFontWeight,
    fallbackAppearance.fontWeight
  );

  const subtitleTextColor: SubtitleTextColorId =
    input.subtitleTextColor === 'soft-white' ||
    input.subtitleTextColor === 'pure-white' ||
    input.subtitleTextColor === 'warm-cream' ||
    input.subtitleTextColor === 'cinema-amber'
      ? input.subtitleTextColor
      : fallbackAppearance.textColor;

  const subtitleBackgroundOpacity = clampUnitInterval(
    input.subtitleBackgroundOpacity,
    fallbackAppearance.backgroundOpacity
  );

  const subtitleEdgeStrength = clampUnitInterval(
    input.subtitleEdgeStrength,
    fallbackAppearance.edgeStrength
  );

  const subtitlePosition: SubtitlePosition =
    input.subtitlePosition === 'bottom' ||
    input.subtitlePosition === 'lower-third' ||
    input.subtitlePosition === 'top'
      ? input.subtitlePosition
      : fallbackAppearance.position;

  const subtitleTimingOffsetSec =
    input.subtitleTimingOffsetSec !== undefined
      ? clampTimingOffset(input.subtitleTimingOffsetSec)
      : fallback.subtitleTimingOffsetSec;

  const subtitleSpeakerAccent =
    typeof input.subtitleSpeakerAccent === 'boolean'
      ? input.subtitleSpeakerAccent
      : fallbackAppearance.speakerAccent;

  const subtitleAdaptContrast =
    typeof input.subtitleAdaptContrast === 'boolean'
      ? input.subtitleAdaptContrast
      : fallbackAppearance.adaptContrast;

  const resolvedBackdrop =
    legacySeededPreset
      ? subtitleBackdrop
      : input.subtitlePreset !== undefined || input.subtitleBackgroundOpacity !== undefined
        ? mapAppearanceToLegacyBackdrop(subtitlePreset, subtitleBackgroundOpacity)
        : subtitleBackdrop;

  return {
    glassQuality,
    reduceMotionOverride:
      typeof input.reduceMotionOverride === 'boolean'
        ? input.reduceMotionOverride
        : fallback.reduceMotionOverride,
    cardDensity,
    showTechBadges:
      typeof input.showTechBadges === 'boolean' ? input.showTechBadges : fallback.showTechBadges,
    maxStreamingBitrate,
    autoPlayNext:
      typeof input.autoPlayNext === 'boolean' ? input.autoPlayNext : fallback.autoPlayNext,
    introSkipMode,
    subtitleScale,
    subtitleBackdrop: resolvedBackdrop,
    subtitlePreset,
    subtitleFontWeight,
    subtitleTextColor,
    subtitleBackgroundOpacity,
    subtitleEdgeStrength,
    subtitlePosition,
    subtitleTimingOffsetSec,
    subtitleSpeakerAccent,
    subtitleAdaptContrast,
    preferredAudioLang:
      typeof input.preferredAudioLang === 'string'
        ? input.preferredAudioLang.trim().slice(0, 16)
        : fallback.preferredAudioLang,
    preferredSubtitleLang:
      typeof input.preferredSubtitleLang === 'string'
        ? input.preferredSubtitleLang.trim().slice(0, 16)
        : fallback.preferredSubtitleLang
  };
}

export function buildCaptionAppearance(prefs: ObsidianPreferences): CaptionAppearance {
  return {
    preset: prefs.subtitlePreset,
    scale: prefs.subtitleScale,
    fontWeight: prefs.subtitleFontWeight,
    textColor: prefs.subtitleTextColor,
    backgroundOpacity: prefs.subtitleBackgroundOpacity,
    edgeStrength: prefs.subtitleEdgeStrength,
    position: prefs.subtitlePosition,
    timingOffsetSec: prefs.subtitleTimingOffsetSec,
    speakerAccent: prefs.subtitleSpeakerAccent,
    adaptContrast: prefs.subtitleAdaptContrast
  };
}

function extractPrefs(state: ObsidianPreferences): ObsidianPreferences {
  return {
    glassQuality: state.glassQuality,
    reduceMotionOverride: state.reduceMotionOverride,
    cardDensity: state.cardDensity,
    showTechBadges: state.showTechBadges,
    maxStreamingBitrate: state.maxStreamingBitrate,
    autoPlayNext: state.autoPlayNext,
    introSkipMode: state.introSkipMode,
    subtitleScale: state.subtitleScale,
    subtitleBackdrop: state.subtitleBackdrop,
    subtitlePreset: state.subtitlePreset,
    subtitleFontWeight: state.subtitleFontWeight,
    subtitleTextColor: state.subtitleTextColor,
    subtitleBackgroundOpacity: state.subtitleBackgroundOpacity,
    subtitleEdgeStrength: state.subtitleEdgeStrength,
    subtitlePosition: state.subtitlePosition,
    subtitleTimingOffsetSec: state.subtitleTimingOffsetSec,
    subtitleSpeakerAccent: state.subtitleSpeakerAccent,
    subtitleAdaptContrast: state.subtitleAdaptContrast,
    preferredAudioLang: state.preferredAudioLang,
    preferredSubtitleLang: state.preferredSubtitleLang
  };
}

function applyHtmlGlassAttribute(quality: GlassQuality): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.obsidianGlass = quality;
  }
}

function readLocalPrefs(scopeKey: string | null): ObsidianPreferences {
  if (typeof window === 'undefined' || !scopeKey) {
    return { ...DEFAULT_PREFS };
  }

  try {
    const raw = window.localStorage.getItem(scopeKey);
    if (!raw) {
      return { ...DEFAULT_PREFS };
    }
    const parsed = JSON.parse(raw) as Partial<ObsidianPreferences>;
    return sanitizePreferences(parsed, DEFAULT_PREFS);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function writeLocalPrefs(scopeKey: string | null, prefs: ObsidianPreferences): void {
  if (typeof window === 'undefined' || !scopeKey) {
    return;
  }

  try {
    window.localStorage.setItem(scopeKey, JSON.stringify(prefs));
  } catch {
    // Ignore storage write errors cleanly.
  }
}

export interface PreferencesStoreState extends ObsidianPreferences {
  loadedFromServer: boolean;
  syncStatus: PreferenceSyncStatus;
  lastSavedAt: number | null;
  lastError: string | null;
  activeScopeKey: string | null;
  pendingCount: number;
  resetForSessionChange: () => void;
  loadPreferences: () => Promise<void>;
  updatePreferences: (patch: Partial<ObsidianPreferences>) => Promise<boolean>;
  resetPreferences: () => Promise<boolean>;
}

let lastSavedPrefs: ObsidianPreferences = { ...DEFAULT_PREFS };
let cachedServerDto: DisplayPreferencesDto | null = null;
let saveQueue: Promise<void> = Promise.resolve();
const revisions = new Map<keyof ObsidianPreferences, number>();
let revision = 0;
let preferenceSessionVersion = 0;
let notifiedLocalOnlyScope: string | null = null;

export const usePreferencesStore = create<PreferencesStoreState>((set, get) => ({
  ...DEFAULT_PREFS,
  loadedFromServer: false,
  syncStatus: 'idle',
  lastSavedAt: null,
  lastError: null,
  activeScopeKey: null,
  pendingCount: 0,

  resetForSessionChange: () => {
    preferenceSessionVersion += 1;
    saveQueue = Promise.resolve();
    cachedServerDto = null;
    revisions.clear();
    notifiedLocalOnlyScope = null;
    lastSavedPrefs = { ...DEFAULT_PREFS };
    applyHtmlGlassAttribute(DEFAULT_PREFS.glassQuality);
    set({
      ...DEFAULT_PREFS,
      loadedFromServer: false,
      syncStatus: 'idle',
      lastSavedAt: null,
      lastError: null,
      activeScopeKey: null,
      pendingCount: 0
    });
  },

  loadPreferences: async () => {
    const auth = useAuthStore.getState();
    const api = auth.getApi();
    const serverUrl = auth.getActiveServer()?.url ?? null;
    const userId = auth.getActiveSession()?.user.Id ?? null;
    const scopeKey = getScopedPrefsKey(serverUrl, userId);

    if (!scopeKey || !userId) {
      get().resetForSessionChange();
      return;
    }

    const scopeChanged = get().activeScopeKey !== scopeKey;
    const sessionVersion = ++preferenceSessionVersion;
    if (scopeChanged) {
      saveQueue = Promise.resolve();
      cachedServerDto = null;
      revisions.clear();
      notifiedLocalOnlyScope = null;
    }

    const initialRevision = revision;
    const local = readLocalPrefs(scopeKey);
    lastSavedPrefs = { ...local };
    applyHtmlGlassAttribute(local.glassQuality);
    set({
      ...local,
      activeScopeKey: scopeKey,
      loadedFromServer: false,
      syncStatus: api ? 'loading' : 'local_only',
      lastError: null,
      ...(scopeChanged ? { pendingCount: 0, lastSavedAt: null } : {})
    });

    if (!api) {
      return;
    }

    try {
      const res = await getDisplayPreferenceApi(api).getDisplayPreferences({
        displayPreferencesId: DISPLAY_PREFS_ID,
        client: 'obsidian',
        userId
      });

      if (sessionVersion !== preferenceSessionVersion) return;
      cachedServerDto = res.data;
      const rawJson = res.data.CustomPrefs?.[CUSTOM_PREF_KEY];

      if (rawJson) {
        let parsedServer: Partial<ObsidianPreferences> = {};
        try {
          parsedServer = JSON.parse(rawJson) as Partial<ObsidianPreferences>;
        } catch {
          parsedServer = {};
        }

        const merged = sanitizePreferences(
          {
            ...DEFAULT_PREFS,
            ...local,
            ...parsedServer
          },
          DEFAULT_PREFS
        );

        lastSavedPrefs = { ...merged };
        // Preserve edits made locally while the initial server read was still in flight.
        for (const key of Object.keys(DEFAULT_PREFS) as Array<keyof ObsidianPreferences>) {
          if ((revisions.get(key) ?? 0) > initialRevision) {
            Object.assign(merged, { [key]: get()[key] });
          }
        }
        applyHtmlGlassAttribute(merged.glassQuality);
        writeLocalPrefs(scopeKey, merged);
        set({
          ...merged,
          activeScopeKey: scopeKey,
          loadedFromServer: true,
          syncStatus: get().pendingCount > 0 ? 'saving' : 'synced',
          lastError: null
        });
      } else {
        set({
          activeScopeKey: scopeKey,
          loadedFromServer: true,
          syncStatus: get().pendingCount > 0 ? 'saving' : 'synced',
          lastError: null
        });
      }
    } catch {
      if (sessionVersion !== preferenceSessionVersion) return;
      set({
        activeScopeKey: scopeKey,
        loadedFromServer: false,
        syncStatus: 'local_only',
        lastError: null
      });
    }
  },

  updatePreferences: async (patch) => {
    let saved = true;
    const sessionVersion = preferenceSessionVersion;
    const previousState = get();
    const previousPrefs = extractPrefs(previousState);
    const previousLoadedFromServer = previousState.loadedFromServer;
    const auth = useAuthStore.getState();
    const api = auth.getApi();
    const serverUrl = auth.getActiveServer()?.url ?? null;
    const userId = auth.getActiveSession()?.user.Id ?? null;
    const scopeKey = getScopedPrefsKey(serverUrl, userId);

    // If no prior async write is active, capture current committed state so external test resets work cleanly.
    if (previousState.pendingCount === 0) {
      lastSavedPrefs = previousPrefs;
    }

    const operation = ++revision;
    const fields = Object.keys(patch) as Array<keyof ObsidianPreferences>;
    fields.forEach((key) => revisions.set(key, operation));

    const next = sanitizePreferences({ ...previousPrefs, ...patch }, previousPrefs);

    applyHtmlGlassAttribute(next.glassQuality);
    writeLocalPrefs(scopeKey, next);

    if (!api || !userId) {
      lastSavedPrefs = next;
      set({
        ...next,
        syncStatus: 'local_only',
        lastSavedAt: Date.now(),
        lastError: null
      });
      return true;
    }

    set({
      ...next,
      pendingCount: previousState.pendingCount + 1,
      syncStatus: 'saving',
      lastError: null
    });

    const save = async () => {
      try {
        const currentAuth = useAuthStore.getState();
        if (sessionVersion !== preferenceSessionVersion) {
          saved = false;
          return;
        }
        if (
          currentAuth.getActiveSession()?.user.Id !== userId ||
          (currentAuth.getActiveServer()?.url ?? null) !== serverUrl
        ) {
          saved = false;
          return;
        }

        const current = get();
        const persisted = extractPrefs(current);
        const dto: DisplayPreferencesDto = {
          ...(cachedServerDto ?? {}),
          Id: DISPLAY_PREFS_ID,
          Client: 'obsidian',
          CustomPrefs: {
            ...(cachedServerDto?.CustomPrefs ?? {}),
            [CUSTOM_PREF_KEY]: JSON.stringify(persisted)
          }
        };

        await getDisplayPreferenceApi(api).updateDisplayPreferences({
          displayPreferencesId: DISPLAY_PREFS_ID,
          client: 'obsidian',
          userId,
          displayPreferencesDto: dto
        });

        if (sessionVersion === preferenceSessionVersion) {
          cachedServerDto = dto;
          lastSavedPrefs = persisted;
          // A newer edit can already be visible while this save is in flight.
          writeLocalPrefs(scopeKey, extractPrefs(get()));
          set({
            loadedFromServer: true,
            lastSavedAt: Date.now(),
            lastError: null
          });
        } else {
          saved = false;
        }
      } catch {
        if (sessionVersion !== preferenceSessionVersion) {
          saved = false;
          return;
        }

        if (previousLoadedFromServer || get().loadedFromServer) {
          saved = false;
          // Roll back only this failed operation's fields; newer edits keep their value.
          const rollback: Partial<ObsidianPreferences> = {};
          for (const key of fields) {
            if (revisions.get(key) === operation) {
              Object.assign(rollback, { [key]: lastSavedPrefs[key] });
            }
          }
          set({
            ...rollback,
            lastError: 'Unable to save preferences to Jellyfin. Previous settings were restored.'
          });
          const restored = extractPrefs(get());
          applyHtmlGlassAttribute(restored.glassQuality);
          writeLocalPrefs(scopeKey, restored);
          notify('Unable to save preferences. Your previous settings were restored.', {
            tone: 'error'
          });
        } else {
          // Server sync is unsupported on this Jellyfin setup: keep scoped local preferences without erroring.
          lastSavedPrefs = extractPrefs(get());
          set({
            loadedFromServer: false,
            lastSavedAt: Date.now(),
            lastError: null
          });
          const noticeScope = scopeKey ?? '__default__';
          if (notifiedLocalOnlyScope !== noticeScope) {
            notifiedLocalOnlyScope = noticeScope;
            notify('Preferences saved on this device. Server sync is unavailable.', {
              tone: 'warning',
              persistent: false
            });
          }
        }
      } finally {
        if (sessionVersion === preferenceSessionVersion) {
          const current = get();
          const remaining = Math.max(0, current.pendingCount - 1);
          const nextStatus: PreferenceSyncStatus =
            remaining > 0
              ? 'saving'
              : current.lastError
                ? 'error'
                : current.loadedFromServer
                  ? 'synced'
                  : 'local_only';
          set({
            pendingCount: remaining,
            syncStatus: nextStatus
          });
        }
      }
    };

    const queued = saveQueue.then(save, save);
    saveQueue = queued;
    await queued;
    return saved;
  },

  resetPreferences: async () => {
    return get().updatePreferences(DEFAULT_PREFS);
  }
}));

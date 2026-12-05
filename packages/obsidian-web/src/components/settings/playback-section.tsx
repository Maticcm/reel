'use client';

import { Trash2 } from 'lucide-react';
import { SpringTabs } from '@/components/obsidian/motion-primitives';
import { notify } from '@/components/obsidian/toast-provider';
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
import {
  INTRO_SKIP_OPTIONS,
  LANGUAGE_DEFAULT_SENTINEL,
  LANGUAGE_OPTIONS,
  STREAMING_BITRATE_OPTIONS,
  SUBTITLE_LANGUAGE_OPTIONS
} from '@/lib/settings/registry';
import { useMusicPlayerStore, type MusicRepeatMode } from '@/store/music-player-store';
import {
  usePreferencesStore,
  type IntroSkipMode
} from '@/store/preferences-store';
import {
  SettingsRow,
  SettingsSection,
  SettingsStatusBanner
} from './settings-primitives';
import { SubtitleAppearanceSection } from './subtitle-appearance-section';

export function PlaybackSection() {
  const maxStreamingBitrate = usePreferencesStore((s) => s.maxStreamingBitrate);
  const autoPlayNext = usePreferencesStore((s) => s.autoPlayNext);
  const introSkipMode = usePreferencesStore((s) => s.introSkipMode);
  const preferredAudioLang = usePreferencesStore((s) => s.preferredAudioLang);
  const preferredSubtitleLang = usePreferencesStore((s) => s.preferredSubtitleLang);
  const lastError = usePreferencesStore((s) => s.lastError);
  const updatePreferences = usePreferencesStore((s) => s.updatePreferences);

  const crossfadeSeconds = useMusicPlayerStore((s) => s.crossfadeSeconds);
  const repeatMode = useMusicPlayerStore((s) => s.repeatMode);
  const shuffle = useMusicPlayerStore((s) => s.shuffle);
  const volume = useMusicPlayerStore((s) => s.volume);
  const queueLength = useMusicPlayerStore((s) => s.queue.length);
  const setCrossfadeSeconds = useMusicPlayerStore((s) => s.setCrossfadeSeconds);
  const setRepeatMode = useMusicPlayerStore((s) => s.setRepeatMode);
  const setShuffle = useMusicPlayerStore((s) => s.setShuffle);
  const setVolume = useMusicPlayerStore((s) => s.setVolume);
  const clearQueue = useMusicPlayerStore((s) => s.clearQueue);

  const volumePercent = Math.round(volume * 100);

  return (
    <div className="space-y-6">
      {lastError ? <SettingsStatusBanner tone="error" title={lastError} /> : null}

      <SettingsSection
        title="Video Streaming"
        description="Controls bitrate caps, episode transitions, and intro/credits skipping during playback."
      >
        <SettingsRow
          id="pref-bitrate"
          label="Maximum streaming quality"
          description="Upper bitrate budget requested from Jellyfin before transcoding kicks in."
          scopeBadge="Synced"
          control={({ controlId, descriptionId }) => (
            <Select
              value={String(maxStreamingBitrate)}
              onValueChange={(val) =>
                void updatePreferences({ maxStreamingBitrate: Number.parseInt(val, 10) })
              }
            >
              <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STREAMING_BITRATE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />

        <SettingsRow
          id="pref-autoplay"
          inlineOnMobile
          label="Auto-play next episode"
          description="Automatically counts down and starts the next episode during end credits."
          scopeBadge="Synced"
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={autoPlayNext}
              onCheckedChange={(checked) => void updatePreferences({ autoPlayNext: checked })}
            />
          )}
        />

        <SettingsRow
          id="pref-skip-mode"
          label="Intro & credits behavior"
          description="Determines whether Reel offers a skip button or skips intro/outro segments automatically."
          scopeBadge="Synced"
          control={({ controlId, descriptionId }) => (
            <Select
              value={introSkipMode}
              onValueChange={(val) =>
                void updatePreferences({ introSkipMode: val as IntroSkipMode })
              }
            >
              <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTRO_SKIP_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </SettingsSection>

      <SettingsSection
        title="Audio & Subtitles"
        description="Default track selection for movies and episodes, plus live caption styling."
      >
        <SettingsRow
          id="pref-audio-lang"
          label="Preferred audio language"
          description="Automatically selects matching audio tracks when multiple dubs or languages exist."
          scopeBadge="Synced"
          control={({ controlId, descriptionId }) => (
            <Select
              value={preferredAudioLang || LANGUAGE_DEFAULT_SENTINEL}
              onValueChange={(val) =>
                void updatePreferences({
                  preferredAudioLang: val === LANGUAGE_DEFAULT_SENTINEL ? '' : val
                })
              }
            >
              <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />

        <SettingsRow
          id="pref-sub-lang"
          label="Preferred subtitle language"
          description="Automatically selects matching subtitles or keeps them turned off by default."
          scopeBadge="Synced"
          control={({ controlId, descriptionId }) => (
            <Select
              value={preferredSubtitleLang || LANGUAGE_DEFAULT_SENTINEL}
              onValueChange={(val) =>
                void updatePreferences({
                  preferredSubtitleLang: val === LANGUAGE_DEFAULT_SENTINEL ? '' : val
                })
              }
            >
              <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SUBTITLE_LANGUAGE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />

        <SubtitleAppearanceSection />
      </SettingsSection>

      <SettingsSection
        title="Music Playback"
        description="Controls Reel audio engine crossfade, repeat behavior, default output volume, and queue state on this device."
      >
        <SettingsRow
          id="pref-music-crossfade"
          label="Track crossfade"
          description="Smoothly blends the end of each track into the start of the next."
          scopeBadge="This device"
          control={({ controlId, descriptionId }) => (
            <div id={controlId} aria-describedby={descriptionId}>
              <SpringTabs
                layoutId="reel-music-crossfade"
                activeId={String(crossfadeSeconds)}
                onChange={(val) =>
                  setCrossfadeSeconds(Number.parseInt(val, 10) as 0 | 2 | 4 | 6)
                }
                items={[
                  { id: '0', label: 'Off' },
                  { id: '2', label: '2s' },
                  { id: '4', label: '4s' },
                  { id: '6', label: '6s' }
                ]}
              />
            </div>
          )}
        />

        <SettingsRow
          id="pref-music-repeat"
          label="Repeat mode"
          description="Controls whether music stops after the queue, loops the queue, or repeats one track."
          scopeBadge="This device"
          control={({ controlId, descriptionId }) => (
            <Select
              value={repeatMode}
              onValueChange={(val) => setRepeatMode(val as MusicRepeatMode)}
            >
              <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">Off</SelectItem>
                <SelectItem value="all">Repeat queue</SelectItem>
                <SelectItem value="one">Repeat track</SelectItem>
              </SelectContent>
            </Select>
          )}
        />

        <SettingsRow
          id="pref-music-shuffle"
          inlineOnMobile
          label="Shuffle music queue"
          description="Randomizes track transitions during music playback."
          scopeBadge="This device"
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={shuffle}
              onCheckedChange={setShuffle}
            />
          )}
        />

        <SettingsRow
          id="pref-music-volume"
          label="Music output volume"
          description="Sets the persistent playback level for the background audio engine."
          scopeBadge="This device"
          control={({ controlId, descriptionId }) => (
            <div className="flex w-full sm:w-56 items-center gap-3">
              <Slider
                id={controlId}
                aria-label="Music output volume"
                aria-describedby={descriptionId}
                aria-valuetext={`${volumePercent}%`}
                min={0}
                max={100}
                step={1}
                value={[volumePercent]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (typeof next === 'number') {
                    setVolume(next / 100);
                  }
                }}
              />
              <span className="w-11 shrink-0 text-right text-xs font-medium text-text-secondary tabular-nums">
                {volumePercent}%
              </span>
            </div>
          )}
        />

        <SettingsRow
          id="pref-music-queue"
          label="Persisted play queue"
          description={
            queueLength > 0
              ? `${queueLength} track${queueLength === 1 ? '' : 's'} currently queued on this profile.`
              : 'No music tracks are currently queued.'
          }
          disabledReason={queueLength === 0 ? 'Queue is already empty.' : undefined}
          control={
            <Button
              variant="secondary"
              size="sm"
              disabled={queueLength === 0}
              onClick={() => {
                clearQueue();
                notify('Music play queue cleared', { tone: 'success', persistent: false });
              }}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span>Clear queue</span>
            </Button>
          }
        />
      </SettingsSection>
    </div>
  );
}

import { beforeEach, describe, expect, it } from 'vitest';
import type { MediaStream } from '@jellyfin/sdk/lib/generated-client';
import { languagesMatch, normalizeLanguageCode } from '@/lib/settings/registry';
import {
  resolvePreferredAudioIndex,
  resolvePreferredSubtitleIndex
} from '../playback-store';
import { getScopedMusicStorageKey, useMusicPlayerStore } from '../music-player-store';
import { useAuthStore } from '../auth-store';

describe('playback language matching & preference wiring', () => {
  it('normalizes and matches ISO-639-1, ISO-639-2, and locale tags cleanly', () => {
    expect(normalizeLanguageCode('en-US')).toBe('eng');
    expect(normalizeLanguageCode('ger')).toBe('deu');
    expect(normalizeLanguageCode('und')).toBe('');

    expect(languagesMatch('en', 'eng')).toBe(true);
    expect(languagesMatch('jpn', 'ja')).toBe(true);
    expect(languagesMatch('fre', 'fra')).toBe(true);
    expect(languagesMatch('eng', 'spa')).toBe(false);
    expect(languagesMatch('und', 'eng')).toBe(false);
  });

  it('selects preferred audio language over server default and avoids commentary tracks', () => {
    const audioStreams: MediaStream[] = [
      { Index: 1, Language: 'eng', IsDefault: true, DisplayTitle: 'English Surround' },
      { Index: 2, Language: 'ja', Title: 'Director Commentary', DisplayTitle: 'Japanese Commentary' },
      { Index: 3, Language: 'jpn', Title: 'Main Audio', DisplayTitle: 'Japanese 5.1' }
    ];

    expect(resolvePreferredAudioIndex(audioStreams, 'jpn', undefined, 1)).toBe(3);
    expect(resolvePreferredAudioIndex(audioStreams, 'jpn', 2, 1)).toBe(2);
    expect(resolvePreferredAudioIndex(audioStreams, '', undefined, 1)).toBe(1);
    expect(resolvePreferredAudioIndex(audioStreams, 'kor', undefined, 1)).toBe(1);
  });

  it('selects preferred subtitle language, honors off mode, and skips forced when full track exists', () => {
    const subStreams: MediaStream[] = [
      { Index: 4, Language: 'eng', IsForced: true, DisplayTitle: 'English Forced' },
      { Index: 5, Language: 'en', IsForced: false, DisplayTitle: 'English Full' },
      { Index: 6, Language: 'spa', IsForced: false, DisplayTitle: 'Spanish' }
    ];

    expect(resolvePreferredSubtitleIndex(subStreams, 'off', undefined, 6)).toBeNull();
    expect(resolvePreferredSubtitleIndex(subStreams, 'eng', undefined, 6)).toBe(5);
    expect(resolvePreferredSubtitleIndex(subStreams, 'eng', null, 6)).toBeNull();
    expect(resolvePreferredSubtitleIndex(subStreams, '', undefined, 6)).toBe(6);
    expect(resolvePreferredSubtitleIndex(subStreams, 'kor', undefined, null)).toBeNull();
  });
});

describe('music player store session isolation', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useMusicPlayerStore.getState().resetForSessionChange();
  });

  it('scopes persisted crossfade, repeat, shuffle, volume, and queue per user', () => {
    useAuthStore.setState({
      getActiveServer: () => ({
        url: 'https://srv-music.local',
        id: 'srv-music',
        name: 'Music',
        version: '10.10.0',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      }),
      getActiveSession: () => ({ accessToken: 'tok-1', user: { Id: 'alice' } })
    });

    useMusicPlayerStore.getState().hydrateFromStorage();
    useMusicPlayerStore.getState().setCrossfadeSeconds(4);
    useMusicPlayerStore.getState().setRepeatMode('all');
    useMusicPlayerStore.getState().setVolume(0.45);
    const aliceKey = getScopedMusicStorageKey();
    expect(aliceKey).toContain('alice');
    expect(window.localStorage.getItem(aliceKey)).toContain('"crossfadeSeconds":4');

    // Switch to Bob -> Bob does not inherit Alice's music settings or queue
    useMusicPlayerStore.getState().resetForSessionChange();
    useAuthStore.setState({
      getActiveSession: () => ({ accessToken: 'tok-2', user: { Id: 'bob' } })
    });
    useMusicPlayerStore.getState().hydrateFromStorage();
    expect(useMusicPlayerStore.getState().crossfadeSeconds).toBe(0);
    expect(useMusicPlayerStore.getState().repeatMode).toBe('off');
    expect(useMusicPlayerStore.getState().volume).toBe(0.9);
  });
});

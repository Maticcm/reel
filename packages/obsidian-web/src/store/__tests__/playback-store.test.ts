import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaStreamType } from '@jellyfin/sdk/lib/generated-client';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import { useAuthStore } from '../auth-store';
import { extractExternalSubtitles, usePlaybackStore } from '../playback-store';

const mocks = vi.hoisted(() => ({
  getItem: vi.fn(),
  getPostedPlaybackInfo: vi.fn(),
  getItemSegments: vi.fn(),
  reportPlaybackStart: vi.fn(),
  reportPlaybackProgress: vi.fn(),
  reportPlaybackStopped: vi.fn()
}));

vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({
  getLibraryApi: () => ({ getItem: mocks.getItem })
}));
vi.mock('@jellyfin/sdk/lib/utils/api/media-info-api', () => ({
  getMediaInfoApi: () => ({ getPostedPlaybackInfo: mocks.getPostedPlaybackInfo })
}));
vi.mock('@jellyfin/sdk/lib/utils/api/media-segment-api', () => ({
  getMediaSegmentApi: () => ({ getItemSegments: mocks.getItemSegments })
}));
vi.mock('@jellyfin/sdk/lib/utils/api/session-api', () => ({
  getSessionApi: () => ({
    reportPlaybackStart: mocks.reportPlaybackStart,
    reportPlaybackProgress: mocks.reportPlaybackProgress,
    reportPlaybackStopped: mocks.reportPlaybackStopped
  })
}));
vi.mock('@/orbit/client/orbit-client', () => ({ trackOrbitEvent: vi.fn() }));

describe('usePlaybackStore (BH-17)', () => {
  const initialAuth = useAuthStore.getState();

  beforeEach(async () => {
    await usePlaybackStore.getState().stopPlayback();
    vi.clearAllMocks();
    const api = createJellyfinApi('https://media.test', 'tok-sub');
    useAuthStore.setState({
      getApi: () => api,
      getActiveSession: () => ({ accessToken: 'tok-sub', user: { Id: 'u-1' } }),
      getActiveServer: () => ({
        url: 'https://media.test',
        id: 'srv-1',
        name: 'Media',
        version: '10.11.0',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      })
    });

    mocks.getItem.mockResolvedValue({
      data: {
        Id: 'movie-1',
        Name: 'Feature Film',
        Type: 'Movie',
        RunTimeTicks: 3_600_000_000_0
      }
    });
    mocks.getPostedPlaybackInfo.mockResolvedValue({
      data: {
        PlaySessionId: 'ps-1',
        MediaSources: [
          {
            Id: 'ms-1',
            Container: 'mp4',
            SupportsDirectPlay: true,
            RunTimeTicks: 3_600_000_000_0,
            DefaultAudioStreamIndex: 1,
            DefaultSubtitleStreamIndex: 2,
            MediaStreams: [
              { Index: 1, Type: MediaStreamType.Audio, Language: 'eng', IsDefault: true },
              { Index: 3, Type: MediaStreamType.Audio, Language: 'jpn' },
              {
                Index: 2,
                Type: MediaStreamType.Subtitle,
                Language: 'eng',
                Codec: 'vtt',
                IsDefault: true,
                DeliveryUrl: 'Videos/movie-1/ms-1/Subtitles/2/0/Stream.vtt'
              }
            ]
          }
        ]
      }
    });
    mocks.getItemSegments.mockResolvedValue({ data: { Items: [] } });
    mocks.reportPlaybackStart.mockResolvedValue({});
    mocks.reportPlaybackProgress.mockResolvedValue({});
    mocks.reportPlaybackStopped.mockResolvedValue({});
  });

  afterEach(async () => {
    await usePlaybackStore.getState().stopPlayback();
    useAuthStore.setState(initialAuth);
  });

  it('normalizes relative subtitle DeliveryUrl leading slash without mutating explicit query params, and appends api_key on fallback URLs', () => {
    const tracks = extractExternalSubtitles('https://media.test/', 'tok-sub', 'movie-1', {
      Id: 'ms-1',
      MediaStreams: [
        {
          Index: 2,
          Type: MediaStreamType.Subtitle,
          Language: 'eng',
          Codec: 'vtt',
          DeliveryUrl: 'Videos/movie-1/ms-1/Subtitles/2/0/Stream.vtt'
        },
        {
          Index: 4,
          Type: MediaStreamType.Subtitle,
          Language: 'jpn',
          Codec: 'srt'
        }
      ]
    });

    expect(tracks).toHaveLength(2);
    expect(tracks[0]?.url).toBe('https://media.test/Videos/movie-1/ms-1/Subtitles/2/0/Stream.vtt');
    expect(tracks[1]?.url).toBe(
      'https://media.test/Videos/movie-1/ms-1/Subtitles/4/0/Stream.vtt?api_key=tok-sub'
    );
  });

  it('preserves explicit subtitle-off (null) selection when switching audio tracks', async () => {
    await usePlaybackStore.getState().startPlayback('movie-1');
    expect(usePlaybackStore.getState().activeSubtitleIndex).toBe(2);

    await usePlaybackStore.getState().switchSubtitleTrack(null);
    expect(usePlaybackStore.getState().activeSubtitleIndex).toBeNull();

    await usePlaybackStore.getState().switchAudioTrack(3);
    expect(usePlaybackStore.getState().activeAudioIndex).toBe(3);
    expect(usePlaybackStore.getState().activeSubtitleIndex).toBeNull();
  });

  it('clears tracks, clocks, buffering, and forceTranscode on stopPlayback', async () => {
    await usePlaybackStore.getState().startPlayback('movie-1', { forceTranscode: true });
    usePlaybackStore.getState().setTimeState(145, 3600);
    usePlaybackStore.getState().setPlaybackFlags({ buffering: true });

    await usePlaybackStore.getState().stopPlayback();

    const state = usePlaybackStore.getState();
    expect(state.audioStreams).toEqual([]);
    expect(state.subtitleStreams).toEqual([]);
    expect(state.externalSubtitles).toEqual([]);
    expect(state.activeAudioIndex).toBeNull();
    expect(state.activeSubtitleIndex).toBeNull();
    expect(state.currentTimeSec).toBe(0);
    expect(state.durationSec).toBe(0);
    expect(state.buffering).toBe(false);
    expect(state.forceTranscode).toBe(false);
  });
});

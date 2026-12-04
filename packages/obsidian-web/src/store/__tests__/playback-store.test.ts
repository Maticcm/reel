import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaStreamType, PlayMethod, SubtitleDeliveryMethod } from '@jellyfin/sdk/lib/generated-client';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import { useAuthStore } from '../auth-store';
import { usePreferencesStore } from '../preferences-store';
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

  it('requests preferredAudioLang upfront and disables DirectPlay when getItem includes MediaSources', async () => {
    const initialPrefs = usePreferencesStore.getState();
    usePreferencesStore.setState({ preferredAudioLang: 'jpn', preferredSubtitleLang: '' });
    try {
      mocks.getItem.mockResolvedValueOnce({
        data: {
          Id: 'movie-1',
          Name: 'Dual Audio Movie',
          Type: 'Movie',
          RunTimeTicks: 3_600_000_000_0,
          MediaSources: [
            {
              Id: 'ms-1',
              DefaultAudioStreamIndex: 1,
              MediaStreams: [
                { Index: 1, Type: MediaStreamType.Audio, Language: 'eng', IsDefault: true },
                { Index: 3, Type: MediaStreamType.Audio, Language: 'jpn' }
              ]
            }
          ]
        }
      });
      mocks.getPostedPlaybackInfo.mockResolvedValueOnce({
        data: {
          PlaySessionId: 'ps-jpn',
          MediaSources: [
            {
              Id: 'ms-1',
              Container: 'mkv',
              SupportsDirectPlay: true,
              SupportsDirectStream: true,
              SupportsTranscoding: true,
              TranscodingUrl: '/videos/movie-1/master.m3u8?AudioStreamIndex=3',
              RunTimeTicks: 3_600_000_000_0,
              DefaultAudioStreamIndex: 1,
              MediaStreams: [
                { Index: 1, Type: MediaStreamType.Audio, Language: 'eng', IsDefault: true },
                { Index: 3, Type: MediaStreamType.Audio, Language: 'jpn' }
              ]
            }
          ]
        }
      });

      await usePlaybackStore.getState().startPlayback('movie-1');

      expect(mocks.getPostedPlaybackInfo).toHaveBeenCalledTimes(1);
      expect(mocks.getPostedPlaybackInfo).toHaveBeenCalledWith(
        expect.objectContaining({
          playbackInfoDto: expect.objectContaining({
            AudioStreamIndex: 3,
            EnableDirectPlay: false,
            EnableDirectStream: true
          })
        }),
        expect.any(Object)
      );
      expect(usePlaybackStore.getState().activeAudioIndex).toBe(3);
      expect(usePlaybackStore.getState().playMethod).toBe(PlayMethod.DirectStream);
    } finally {
      usePreferencesStore.setState({
        preferredAudioLang: initialPrefs.preferredAudioLang,
        preferredSubtitleLang: initialPrefs.preferredSubtitleLang
      });
    }
  });

  it('re-negotiates without DirectPlay when preferredAudioLang resolves a non-default track after PlaybackInfo', async () => {
    const initialPrefs = usePreferencesStore.getState();
    usePreferencesStore.setState({ preferredAudioLang: 'jpn', preferredSubtitleLang: '' });
    try {
      const remuxSource = {
        Id: 'ms-1',
        Container: 'mkv',
        SupportsDirectPlay: true,
        SupportsTranscoding: true,
        TranscodingUrl: '/videos/movie-1/master.m3u8?AudioStreamIndex=3',
        RunTimeTicks: 3_600_000_000_0,
        DefaultAudioStreamIndex: 1,
        MediaStreams: [
          { Index: 1, Type: MediaStreamType.Audio, Language: 'eng', IsDefault: true },
          { Index: 3, Type: MediaStreamType.Audio, Language: 'jpn' }
        ]
      };
      mocks.getPostedPlaybackInfo
        .mockResolvedValueOnce({ data: { PlaySessionId: 'ps-init', MediaSources: [remuxSource] } })
        .mockResolvedValueOnce({ data: { PlaySessionId: 'ps-remux', MediaSources: [remuxSource] } });

      await usePlaybackStore.getState().startPlayback('movie-1');

      expect(mocks.getPostedPlaybackInfo).toHaveBeenCalledTimes(2);
      expect(mocks.getPostedPlaybackInfo.mock.calls[1]?.[0]).toEqual(
        expect.objectContaining({
          playbackInfoDto: expect.objectContaining({
            AudioStreamIndex: 3,
            EnableDirectPlay: false
          })
        })
      );
      expect(usePlaybackStore.getState().activeAudioIndex).toBe(3);
      expect(usePlaybackStore.getState().playMethod).toBe(PlayMethod.Transcode);
    } finally {
      usePreferencesStore.setState({
        preferredAudioLang: initialPrefs.preferredAudioLang,
        preferredSubtitleLang: initialPrefs.preferredSubtitleLang
      });
    }
  });

  it('disables DirectPlay on switchAudioTrack to a non-default audio stream', async () => {
    const dualSource = {
      Id: 'ms-1',
      Container: 'mp4',
      SupportsDirectPlay: true,
      SupportsTranscoding: true,
      TranscodingUrl: '/videos/movie-1/master.m3u8?AudioStreamIndex=3',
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
    };
    mocks.getPostedPlaybackInfo.mockResolvedValue({
      data: { PlaySessionId: 'ps-sw', MediaSources: [dualSource] }
    });

    await usePlaybackStore.getState().startPlayback('movie-1');
    expect(usePlaybackStore.getState().playMethod).toBe(PlayMethod.DirectPlay);

    mocks.getPostedPlaybackInfo.mockClear();
    await usePlaybackStore.getState().switchAudioTrack(3);

    expect(mocks.getPostedPlaybackInfo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        playbackInfoDto: expect.objectContaining({
          AudioStreamIndex: 3,
          EnableDirectPlay: false
        })
      }),
      expect.any(Object)
    );
    expect(usePlaybackStore.getState().activeAudioIndex).toBe(3);
    expect(usePlaybackStore.getState().playMethod).toBe(PlayMethod.Transcode);
  });

  it('ignores unselectable Encode subtitle streams when resolving activeSubtitleIndex', async () => {
    const initialPrefs = usePreferencesStore.getState();
    usePreferencesStore.setState({ preferredSubtitleLang: 'eng' });
    try {
      mocks.getPostedPlaybackInfo.mockResolvedValueOnce({
        data: {
          PlaySessionId: 'ps-enc',
          MediaSources: [
            {
              Id: 'ms-1',
              Container: 'mp4',
              SupportsDirectPlay: true,
              RunTimeTicks: 3_600_000_000_0,
              DefaultAudioStreamIndex: 1,
              DefaultSubtitleStreamIndex: 5,
              MediaStreams: [
                { Index: 1, Type: MediaStreamType.Audio, Language: 'eng', IsDefault: true },
                {
                  Index: 5,
                  Type: MediaStreamType.Subtitle,
                  Language: 'eng',
                  Codec: 'pgssub',
                  DeliveryMethod: SubtitleDeliveryMethod.Encode,
                  IsDefault: true
                },
                {
                  Index: 6,
                  Type: MediaStreamType.Subtitle,
                  Language: 'eng',
                  Codec: 'vtt',
                  DeliveryMethod: SubtitleDeliveryMethod.External,
                  DeliveryUrl: 'Videos/movie-1/ms-1/Subtitles/6/0/Stream.vtt'
                }
              ]
            }
          ]
        }
      });

      await usePlaybackStore.getState().startPlayback('movie-1');

      expect(usePlaybackStore.getState().externalSubtitles.map((s) => s.index)).toEqual([6]);
      expect(usePlaybackStore.getState().activeSubtitleIndex).toBe(6);
    } finally {
      usePreferencesStore.setState({
        preferredSubtitleLang: initialPrefs.preferredSubtitleLang
      });
    }
  });
});

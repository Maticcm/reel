import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayMethod } from '@jellyfin/sdk/lib/generated-client';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import { useAuthStore } from '../auth-store';
import { usePlaybackStore } from '../playback-store';
import { useWatchlistStore } from '../watchlist-store';

const mocks = vi.hoisted(() => ({
  item: vi.fn(),
  info: vi.fn(),
  closeLiveStream: vi.fn(),
  segments: vi.fn(),
  started: vi.fn(),
  stopped: vi.fn()
}));
vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({
  getLibraryApi: () => ({ getItem: mocks.item })
}));
vi.mock('@jellyfin/sdk/lib/utils/api/media-info-api', () => ({
  getMediaInfoApi: () => ({
    getPostedPlaybackInfo: mocks.info,
    closeLiveStream: mocks.closeLiveStream
  })
}));
vi.mock('@jellyfin/sdk/lib/utils/api/media-segment-api', () => ({
  getMediaSegmentApi: () => ({ getItemSegments: mocks.segments })
}));
vi.mock('@jellyfin/sdk/lib/utils/api/session-api', () => ({
  getSessionApi: () => ({
    reportPlaybackStart: mocks.started,
    reportPlaybackStopped: mocks.stopped
  })
}));
vi.mock('@/orbit/client/orbit-client', () => ({ trackOrbitEvent: vi.fn() }));

const movie = (id: string) => ({
  Id: id,
  Type: 'Movie',
  RunTimeTicks: 1000,
  UserData: { Key: id, Played: false }
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(async () => {
  useWatchlistStore.getState().resetForSessionChange();
  await usePlaybackStore.getState().stopPlayback();
  vi.clearAllMocks();
  const api = createJellyfinApi('https://playback.test', 'fake');
  useAuthStore.setState({
    getApi: () => api,
    getActiveSession: () => ({ accessToken: 'fake', user: { Id: 'user' } }),
    getActiveServer: () => ({
      url: 'https://playback.test',
      id: 'server',
      name: 'Test',
      version: '10.11',
      startupWizardCompleted: true,
      quickConnectEnabled: false,
      branding: {},
      publicUsers: []
    })
  });
  mocks.item.mockImplementation(async ({ itemId }) => ({ data: movie(itemId) }));
  mocks.info.mockImplementation(async ({ itemId }) => ({
    data: {
      PlaySessionId: itemId,
      MediaSources: [{ Id: itemId, Container: 'mp4', SupportsDirectPlay: true, RunTimeTicks: 1000 }]
    }
  }));
  mocks.segments.mockResolvedValue({ data: { Items: [] } });
  mocks.started.mockResolvedValue({});
  mocks.stopped.mockResolvedValue({});
  mocks.closeLiveStream.mockResolvedValue({});
});
afterEach(async () => {
  mocks.stopped.mockResolvedValue({});
  await usePlaybackStore.getState().stopPlayback();
});
describe('playback lifecycle', () => {
  it('ignores an obsolete startup even when an adapter does not honor abort', async () => {
    const old = deferred<{ data: ReturnType<typeof movie> }>();
    mocks.item.mockImplementation(({ itemId }) =>
      itemId === 'old' ? old.promise : Promise.resolve({ data: movie(itemId) })
    );
    const first = usePlaybackStore.getState().startPlayback('old');
    await usePlaybackStore.getState().startPlayback('new');
    old.resolve({ data: movie('old') });
    await first;
    expect(usePlaybackStore.getState().item?.Id).toBe('new');
    expect(mocks.info).toHaveBeenCalledTimes(1);
    expect(mocks.started).toHaveBeenCalledTimes(1);
  });
  it('cannot resurrect a player after leaving during startup', async () => {
    const old = deferred<{ data: ReturnType<typeof movie> }>();
    mocks.item.mockReturnValue(old.promise);
    const pending = usePlaybackStore.getState().startPlayback('old');
    await usePlaybackStore.getState().stopPlayback();
    old.resolve({ data: movie('old') });
    await pending;
    expect(usePlaybackStore.getState()).toMatchObject({
      item: null,
      streamUrl: null,
      loading: false,
      error: null
    });
    expect(mocks.started).not.toHaveBeenCalled();
  });
  it('a delayed stop report cannot clear a newer session', async () => {
    await usePlaybackStore.getState().startPlayback('old');
    const report = deferred<object>();
    mocks.stopped.mockReturnValueOnce(report.promise);
    const stopping = usePlaybackStore.getState().stopPlayback();
    await usePlaybackStore.getState().startPlayback('new');
    report.resolve({});
    await stopping;
    expect(usePlaybackStore.getState().item?.Id).toBe('new');
    expect(usePlaybackStore.getState().streamUrl).toContain('/Videos/new/');
  });
  it('starts completed files at zero despite stale progress metadata', async () => {
    mocks.item.mockResolvedValue({
      data: {
        ...movie('done'),
        UserData: { Key: 'done', Played: true, PlaybackPositionTicks: 950 }
      }
    });
    await usePlaybackStore.getState().startPlayback('done');
    expect(mocks.info.mock.calls[0]![0].playbackInfoDto.StartTimeTicks).toBe(0);
    expect(usePlaybackStore.getState().currentTimeSec).toBe(0);
  });

  it('uses TranscodingUrl with DirectStream instead of raw container stream when DirectPlay is unsupported', async () => {
    mocks.info.mockResolvedValueOnce({
      data: {
        PlaySessionId: 'sess-remux',
        MediaSources: [
          {
            Id: 'src-mkv',
            Container: 'mkv',
            SupportsDirectPlay: false,
            SupportsDirectStream: true,
            SupportsTranscoding: true,
            TranscodingUrl: '/videos/ep1/master.m3u8?api_key=fake',
            RunTimeTicks: 1000
          }
        ]
      }
    });

    await usePlaybackStore.getState().startPlayback('ep1');
    expect(usePlaybackStore.getState().playMethod).toBe(PlayMethod.DirectStream);
    expect(usePlaybackStore.getState().streamUrl).toBe(
      'https://playback.test/videos/ep1/master.m3u8?api_key=fake'
    );
  });

  it('respects disableDirectPlay and maxStreamingBitrate overrides cleanly', async () => {
    await usePlaybackStore.getState().startPlayback('ep2', {
      disableDirectPlay: true,
      maxStreamingBitrate: 40_000_000
    });

    const dto = mocks.info.mock.calls[0]![0].playbackInfoDto;
    expect(dto.EnableDirectPlay).toBe(false);
    expect(dto.EnableDirectStream).toBe(true);
    expect(dto.EnableTranscoding).toBe(true);
    expect(dto.MaxStreamingBitrate).toBe(40_000_000);
    expect(dto.DeviceProfile.MaxStreamingBitrate).toBe(40_000_000);
    expect(dto.DeviceProfile.MaxStaticBitrate).toBe(40_000_000);
  });

  it('BH-71: stopPlayback patches PlaybackPositionTicks and PlayedPercentage and marks UserData synced', async () => {
    const longRuntimeTicks = 60_000_000_000; // 6000s
    mocks.item.mockResolvedValueOnce({
      data: {
        ...movie('progress-1'),
        RunTimeTicks: longRuntimeTicks,
        UserData: { Key: 'progress-1', Played: false, PlaybackPositionTicks: 30_000_000_000, PlayedPercentage: 50 }
      }
    });
    mocks.info.mockResolvedValueOnce({
      data: {
        PlaySessionId: 'progress-1',
        MediaSources: [
          {
            Id: 'progress-1',
            Container: 'mp4',
            SupportsDirectPlay: true,
            RunTimeTicks: longRuntimeTicks
          }
        ]
      }
    });

    await usePlaybackStore.getState().startPlayback('progress-1');
    const versionBeforeStop = useWatchlistStore.getState().userDataMutationVersion;

    usePlaybackStore.getState().setTimeState(1500, 6000);
    await usePlaybackStore.getState().stopPlayback();

    expect(useWatchlistStore.getState().userDataOverrides['progress-1']).toMatchObject({
      PlaybackPositionTicks: 15_000_000_000,
      PlayedPercentage: 25
    });
    expect(useWatchlistStore.getState().userDataMutationVersion).toBe(versionBeforeStop + 1);

    // Near-end (>= 90%) marks item Played: true cleanly with 100% completion
    mocks.item.mockResolvedValueOnce({
      data: {
        ...movie('progress-2'),
        RunTimeTicks: longRuntimeTicks,
        UserData: { Key: 'progress-2', Played: false, PlaybackPositionTicks: 1000, PlayedPercentage: 10 }
      }
    });
    mocks.info.mockResolvedValueOnce({
      data: {
        PlaySessionId: 'progress-2',
        MediaSources: [
          {
            Id: 'progress-2',
            Container: 'mp4',
            SupportsDirectPlay: true,
            RunTimeTicks: longRuntimeTicks
          }
        ]
      }
    });

    await usePlaybackStore.getState().startPlayback('progress-2');
    usePlaybackStore.getState().setTimeState(5500, 6000);
    await usePlaybackStore.getState().stopPlayback();

    expect(useWatchlistStore.getState().userDataOverrides['progress-2']).toMatchObject({
      Played: true,
      PlaybackPositionTicks: 0,
      PlayedPercentage: 100
    });
    expect(useWatchlistStore.getState().userDataMutationVersion).toBe(versionBeforeStop + 2);
  });

  it('BH-81: marks item 100% watched when stopPlayback is called with markComplete during end credits', async () => {
    const runtimeTicks = 60_000_000_000; // 6000s
    mocks.item.mockResolvedValueOnce({
      data: {
        ...movie('credits-ep'),
        RunTimeTicks: runtimeTicks,
        UserData: { Key: 'credits-ep', Played: false, PlaybackPositionTicks: 0 }
      }
    });
    mocks.info.mockResolvedValueOnce({
      data: {
        PlaySessionId: 'sess-credits',
        MediaSources: [
          {
            Id: 'src-credits',
            Container: 'mp4',
            SupportsDirectPlay: true,
            RunTimeTicks: runtimeTicks
          }
        ]
      }
    });

    await usePlaybackStore.getState().startPlayback('credits-ep');
    // User is at 85% (below 90% natural threshold) in end credits when auto-play advances.
    usePlaybackStore.getState().setTimeState(5100, 6000);
    await usePlaybackStore.getState().stopPlayback(false, { markComplete: true });

    expect(mocks.stopped).toHaveBeenCalledWith({
      playbackStopInfo: {
        ItemId: 'credits-ep',
        MediaSourceId: 'src-credits',
        PlaySessionId: 'sess-credits',
        PositionTicks: runtimeTicks
      }
    });
    expect(useWatchlistStore.getState().userDataOverrides['credits-ep']).toMatchObject({
      Played: true,
      PlaybackPositionTicks: 0,
      PlayedPercentage: 100
    });
  });

  it('BH-81: still reports stop + closes live stream after auth logout/switch without mutating the new user watchlist', async () => {
    mocks.info.mockResolvedValueOnce({
      data: {
        PlaySessionId: 'sess-user1',
        MediaSources: [
          {
            Id: 'src-user1',
            Container: 'mkv',
            SupportsDirectPlay: true,
            LiveStreamId: 'live-1',
            RunTimeTicks: 1000
          }
        ]
      }
    });

    await usePlaybackStore.getState().startPlayback('ep-user1');
    usePlaybackStore.getState().setTimeState(40, 100);

    // Simulate auth logout/user-switch clearing active session BEFORE stopPlayback runs.
    useAuthStore.setState({
      getApi: () => null,
      getActiveSession: () => null,
      getActiveServer: () => null
    });

    await usePlaybackStore.getState().stopPlayback();

    expect(mocks.stopped).toHaveBeenCalledWith({
      playbackStopInfo: expect.objectContaining({
        ItemId: 'ep-user1',
        PlaySessionId: 'sess-user1'
      })
    });
    expect(mocks.closeLiveStream).toHaveBeenCalledWith({ liveStreamId: 'live-1' });
    expect(useWatchlistStore.getState().userDataOverrides['ep-user1']).toBeUndefined();
  });

  it('BH-81: closes superseded live streams, resets on cross-item failure, and tracks MediaSession playbackState', async () => {
    const mediaSessionMock: {
      metadata: unknown;
      playbackState: MediaSessionPlaybackState;
    } = {
      metadata: null,
      playbackState: 'none'
    };
    const originalMediaSession = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: mediaSessionMock
    });

    try {
      mocks.info.mockResolvedValueOnce({
        data: {
          PlaySessionId: 'sess-1',
          MediaSources: [
            {
              Id: 'src-1',
              Container: 'mkv',
              SupportsDirectPlay: true,
              LiveStreamId: 'live-old',
              RunTimeTicks: 1000
            }
          ]
        }
      });

      await usePlaybackStore.getState().startPlayback('item-1');
      expect(mediaSessionMock.playbackState).toBe('playing');

      usePlaybackStore.getState().setPlaybackFlags({ paused: true });
      expect(mediaSessionMock.playbackState).toBe('paused');

      // Replacing an active session (e.g. switchAudioTrack) closes previous liveStream + stops previous playSessionId.
      mocks.info.mockResolvedValueOnce({
        data: {
          PlaySessionId: 'sess-2',
          MediaSources: [
            {
              Id: 'src-1',
              Container: 'mkv',
              SupportsDirectPlay: false,
              SupportsDirectStream: true,
              TranscodingUrl: '/videos/item-1/master.m3u8',
              LiveStreamId: 'live-new',
              RunTimeTicks: 1000
            }
          ]
        }
      });

      await usePlaybackStore.getState().switchAudioTrack(1);
      await Promise.resolve();
      expect(mocks.stopped).toHaveBeenCalledWith({
        playbackStopInfo: expect.objectContaining({
          ItemId: 'item-1',
          PlaySessionId: 'sess-1'
        })
      });
      expect(mocks.closeLiveStream).toHaveBeenCalledWith({ liveStreamId: 'live-old' });

      // Failed cross-item startup clears stale item/streamUrl from the previous item.
      mocks.item.mockRejectedValueOnce(new Error('Not found'));
      await usePlaybackStore.getState().startPlayback('item-missing');
      expect(usePlaybackStore.getState()).toMatchObject({
        item: null,
        streamUrl: null,
        error: 'Not found'
      });
      expect(mediaSessionMock.playbackState).toBe('none');
      expect(mediaSessionMock.metadata).toBeNull();
    } finally {
      if (originalMediaSession) {
        Object.defineProperty(navigator, 'mediaSession', originalMediaSession);
      } else {
        delete (navigator as unknown as { mediaSession?: unknown }).mediaSession;
      }
    }
  });
});

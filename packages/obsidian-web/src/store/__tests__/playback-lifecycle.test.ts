import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayMethod } from '@jellyfin/sdk/lib/generated-client';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import { useAuthStore } from '../auth-store';
import { usePlaybackStore } from '../playback-store';
import { useWatchlistStore } from '../watchlist-store';

const mocks = vi.hoisted(() => ({
  item: vi.fn(),
  info: vi.fn(),
  segments: vi.fn(),
  started: vi.fn(),
  stopped: vi.fn()
}));
vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({
  getLibraryApi: () => ({ getItem: mocks.item })
}));
vi.mock('@jellyfin/sdk/lib/utils/api/media-info-api', () => ({
  getMediaInfoApi: () => ({ getPostedPlaybackInfo: mocks.info })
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
});

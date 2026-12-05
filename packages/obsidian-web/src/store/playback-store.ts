'use client';

import { create } from 'zustand';
import {
  ItemFields,
  MediaStreamType,
  PlayMethod,
  SubtitleDeliveryMethod,
  type BaseItemDto,
  type ChapterInfo,
  type MediaSegmentDto,
  type MediaSourceInfo,
  type MediaStream,
  type UserItemDataDto
} from '@jellyfin/sdk/lib/generated-client';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getMediaInfoApi } from '@jellyfin/sdk/lib/utils/api/media-info-api';
import { getMediaSegmentApi } from '@jellyfin/sdk/lib/utils/api/media-segment-api';
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api';
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api';
import { getObsidianDeviceId } from '@/lib/jellyfin/client';
import { getDeviceProfile } from '@/lib/jellyfin/playback-profiles';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { secondsToTicks, ticksToSeconds } from '@/lib/jellyfin/time';
import { useAuthStore } from './auth-store';
import { usePreferencesStore } from './preferences-store';
import { languagesMatch } from '@/lib/settings/registry';
import { useWatchlistStore } from './watchlist-store';
import { pauseActiveMusicIfPlaying } from './music-player-store';
import { trackOrbitEvent } from '@/orbit/client/orbit-client';
import {
  chooseContinuation,
  isPlayableVideo,
  orderEpisodes,
  playbackLabel
} from '@/lib/jellyfin/media-detail';

let startupController: AbortController | null = null;

export interface ExternalSubtitleTrack {
  index: number;
  codec: string;
  label: string;
  language: string;
  url: string;
  isDefault: boolean;
  isForced?: boolean;
  isHearingImpaired?: boolean;
  isExternal?: boolean;
  sourceCodec?: string;
}

interface PlaybackState {
  loading: boolean;
  error: string | null;
  item: BaseItemDto | null;
  mediaSource: MediaSourceInfo | null;
  streamUrl: string | null;
  playMethod: PlayMethod;
  playSessionId: string | null;
  liveStreamId: string | null;
  audioStreams: MediaStream[];
  subtitleStreams: MediaStream[];
  externalSubtitles: ExternalSubtitleTrack[];
  activeAudioIndex: number | null;
  activeSubtitleIndex: number | null;
  chapters: ChapterInfo[];
  segments: MediaSegmentDto[];
  queue: BaseItemDto[];
  queueIndex: number;
  currentTimeSec: number;
  durationSec: number;
  paused: boolean;
  buffering: boolean;
  playbackRate: number;
  volume: number;
  muted: boolean;
  forceTranscode: boolean;

  startPlayback: (
    itemId: string,
    options?: {
      startTicks?: number;
      mediaSourceId?: string;
      audioStreamIndex?: number;
      subtitleStreamIndex?: number | null;
      disableDirectPlay?: boolean;
      maxStreamingBitrate?: number;
      forceTranscode?: boolean;
      queue?: BaseItemDto[];
    }
  ) => Promise<void>;
  switchAudioTrack: (audioIndex: number) => Promise<void>;
  switchSubtitleTrack: (subtitleIndex: number | null) => Promise<void>;
  playNextInQueue: () => Promise<void>;
  playPreviousInQueue: () => Promise<void>;
  setTimeState: (currentTimeSec: number, durationSec: number) => void;
  setPlaybackFlags: (
    flags: Partial<
      Pick<PlaybackState, 'paused' | 'buffering' | 'playbackRate' | 'volume' | 'muted'>
    >
  ) => void;
  reportPlaybackProgress: (isPaused?: boolean) => Promise<void>;
  stopPlayback: (flushBeacon?: boolean) => Promise<void>;
  clearError: () => void;
}

function resolveStreamUrl(base: string, rawUrl: string, accessToken: string): string {
  const resolved = rawUrl.startsWith('http')
    ? rawUrl
    : `${base}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;

  if (accessToken && !/[?&](api_key|ApiKey)=/i.test(resolved)) {
    const separator = resolved.includes('?') ? '&' : '?';
    return `${resolved}${separator}api_key=${encodeURIComponent(accessToken)}`;
  }

  return resolved;
}

export function buildStreamUrl(
  serverUrl: string,
  accessToken: string,
  deviceId: string,
  itemId: string,
  mediaSource: MediaSourceInfo,
  forceTranscode: boolean,
  disableDirectPlay = false
): { url: string | null; method: PlayMethod } {
  const base = serverUrl.replace(/\/+$/, '');

  const buildStaticUrl = () => {
    const container = mediaSource.Container ? `.${mediaSource.Container}` : '';
    const params = new URLSearchParams({
      Static: 'true',
      mediaSourceId: mediaSource.Id!,
      deviceId,
      api_key: accessToken
    });

    if (mediaSource.ETag) {
      params.set('Tag', mediaSource.ETag);
    }

    if (mediaSource.LiveStreamId) {
      params.set('LiveStreamId', mediaSource.LiveStreamId);
    }

    return `${base}/Videos/${encodeURIComponent(itemId)}/stream${container}?${params.toString()}`;
  };

  if (
    !forceTranscode &&
    !disableDirectPlay &&
    mediaSource.SupportsDirectPlay &&
    mediaSource.Id
  ) {
    return {
      url: buildStaticUrl(),
      method: PlayMethod.DirectPlay
    };
  }

  if (!forceTranscode && mediaSource.SupportsDirectStream && mediaSource.TranscodingUrl) {
    return {
      url: resolveStreamUrl(base, mediaSource.TranscodingUrl, accessToken),
      method: PlayMethod.DirectStream
    };
  }

  if (mediaSource.SupportsTranscoding && mediaSource.TranscodingUrl) {
    return {
      url: resolveStreamUrl(base, mediaSource.TranscodingUrl, accessToken),
      method: PlayMethod.Transcode
    };
  }

  if (!forceTranscode && mediaSource.SupportsDirectStream && mediaSource.Id) {
    return {
      url: buildStaticUrl(),
      method: PlayMethod.DirectStream
    };
  }

  return { url: null, method: PlayMethod.DirectPlay };
}

export function extractExternalSubtitles(
  serverUrl: string,
  accessToken: string,
  itemId: string,
  mediaSource: MediaSourceInfo
): ExternalSubtitleTrack[] {
  const base = serverUrl.replace(/\/+$/, '');
  const tracks: ExternalSubtitleTrack[] = [];
  const seenIndices = new Set<number>();

  for (const stream of mediaSource.MediaStreams ?? []) {
    if (
      stream.Type !== MediaStreamType.Subtitle ||
      typeof stream.Index !== 'number' ||
      seenIndices.has(stream.Index) ||
      stream.DeliveryMethod === SubtitleDeliveryMethod.Encode
    ) {
      continue;
    }

    seenIndices.add(stream.Index);
    const rawCodec = (stream.Codec ?? 'vtt').toLowerCase();
    const deliveryLooksSrt =
      typeof stream.DeliveryUrl === 'string' && /\.srt(?:\?|$)/i.test(stream.DeliveryUrl);

    const supportedExt =
      rawCodec === 'ass' || rawCodec === 'ssa'
        ? rawCodec
        : rawCodec === 'pgssub' || rawCodec === 'pgs'
          ? 'pgs'
          : deliveryLooksSrt
            ? 'srt'
            : 'vtt';

    let url: string | null = null;

    if (stream.DeliveryUrl) {
      url = stream.DeliveryUrl.startsWith('http')
        ? stream.DeliveryUrl
        : `${base}${stream.DeliveryUrl.startsWith('/') ? stream.DeliveryUrl : `/${stream.DeliveryUrl}`}`;
    } else if (mediaSource.Id) {
      url = `${base}/Videos/${itemId}/${mediaSource.Id}/Subtitles/${stream.Index}/0/Stream.${supportedExt}?api_key=${encodeURIComponent(accessToken)}`;
    }

    if (!url) {
      continue;
    }

    const language = stream.Language || 'und';
    const label =
      stream.DisplayTitle ||
      stream.Title ||
      `${language.toUpperCase()} (${supportedExt.toUpperCase()})`;

    tracks.push({
      index: stream.Index,
      codec: supportedExt,
      label,
      language,
      url,
      isDefault: Boolean(stream.IsDefault),
      isForced: Boolean(stream.IsForced),
      isHearingImpaired: Boolean(stream.IsHearingImpaired),
      isExternal: Boolean(stream.IsExternal),
      sourceCodec: rawCodec
    });
  }

  return tracks;
}

export function resolvePreferredAudioIndex(
  streams: MediaStream[],
  preferredLang: string,
  explicitIndex?: number,
  serverDefaultIndex?: number | null
): number | null {
  if (typeof explicitIndex === 'number') {
    return explicitIndex;
  }

  if (preferredLang) {
    const langMatches = streams.filter((s) => languagesMatch(s.Language, preferredLang));
    const preferredNonCommentary = langMatches.find(
      (s) => !/\bcommentary\b/i.test(`${s.Title ?? ''} ${s.DisplayTitle ?? ''}`)
    );
    const picked = preferredNonCommentary ?? langMatches[0];
    if (typeof picked?.Index === 'number') {
      return picked.Index;
    }
  }

  if (typeof serverDefaultIndex === 'number') {
    return serverDefaultIndex;
  }

  const def = streams.find((s) => s.IsDefault) ?? streams[0];
  return typeof def?.Index === 'number' ? def.Index : null;
}

export function resolvePreferredSubtitleIndex(
  streams: MediaStream[],
  preferredLang: string,
  explicitIndex?: number | null,
  serverDefaultIndex?: number | null
): number | null {
  if (explicitIndex !== undefined) {
    return explicitIndex;
  }

  if (preferredLang === 'off') {
    return null;
  }

  if (preferredLang) {
    const langMatches = streams.filter((s) => languagesMatch(s.Language, preferredLang));
    const nonForced = langMatches.find((s) => !s.IsForced);
    const picked = nonForced ?? langMatches[0];
    if (typeof picked?.Index === 'number') {
      return picked.Index;
    }
  }

  return typeof serverDefaultIndex === 'number' ? serverDefaultIndex : null;
}

export function buildPlaybackProgressUserDataPatch(
  currentTimeSec: number,
  durationSec: number,
  runTimeTicks?: number | null
): Partial<UserItemDataDto> {
  const clampedSec = Number.isFinite(currentTimeSec) && currentTimeSec > 0 ? currentTimeSec : 0;
  const effectiveDurationSec =
    Number.isFinite(durationSec) && durationSec > 0 ? durationSec : ticksToSeconds(runTimeTicks);
  const positionTicks = secondsToTicks(clampedSec);

  if (effectiveDurationSec > 0) {
    const pct = Math.min(100, Math.max(0, (clampedSec / effectiveDurationSec) * 100));
    if (pct >= 90) {
      return {
        Played: true,
        PlaybackPositionTicks: 0,
        PlayedPercentage: 100
      };
    }

    return {
      PlaybackPositionTicks: positionTicks,
      PlayedPercentage: pct
    };
  }

  return {
    PlaybackPositionTicks: positionTicks,
    PlayedPercentage: undefined
  };
}

let lastOrbitProgressKey = '';
let lastOrbitProgressAt = 0;

export const usePlaybackStore = create<PlaybackState>((set, get) => ({
  loading: false,
  error: null,
  item: null,
  mediaSource: null,
  streamUrl: null,
  playMethod: PlayMethod.DirectPlay,
  playSessionId: null,
  liveStreamId: null,
  audioStreams: [],
  subtitleStreams: [],
  externalSubtitles: [],
  activeAudioIndex: null,
  activeSubtitleIndex: null,
  chapters: [],
  segments: [],
  queue: [],
  queueIndex: 0,
  currentTimeSec: 0,
  durationSec: 0,
  paused: false,
  buffering: false,
  playbackRate: 1,
  volume: 1,
  muted: false,
  forceTranscode: false,

  startPlayback: async (requestedItemId, options = {}) => {
    startupController?.abort();
    const controller = new AbortController();
    startupController = controller;
    const signal = controller.signal;
    const auth = useAuthStore.getState();
    const prefs = usePreferencesStore.getState();
    const api = auth.getApi();
    const session = auth.getActiveSession();
    const server = auth.getActiveServer();

    if (!api || !session?.user.Id || !server) {
      set({ loading: false, error: 'Sign in to play media from your Jellyfin server.' });
      return;
    }

    pauseActiveMusicIfPlaying();
    set({ loading: true, error: null });

    try {
      const userId = session.user.Id;
      const libraryApi = getLibraryApi(api);
      const itemRes = await libraryApi.getItem({ itemId: requestedItemId, userId }, { signal });
      let playableItem = itemRes.data;
      let queue: BaseItemDto[] = options.queue ?? [];

      // If user hits Play on a Series directly, resolve the first resumable/unplayed episode.
      if ((playableItem.Type === 'Series' || playableItem.Type === 'Season') && playableItem.Id) {
        const episodesRes = await getShowApi(api).getEpisodes(
          {
            seriesId:
              playableItem.Type === 'Series'
                ? playableItem.Id
                : (playableItem.SeriesId ?? playableItem.ParentId ?? ''),
            seasonId: playableItem.Type === 'Season' ? playableItem.Id : undefined,
            userId,
            fields: [ItemFields.Overview, ItemFields.MediaSources]
          },
          { signal }
        );

        const episodes = episodesRes.data.Items ?? [];

        if (episodes.length > 0) {
          queue = orderEpisodes(episodes).filter(isPlayableVideo);
          playableItem = chooseContinuation([], [], queue) ?? playableItem;
        }
      } else if (
        playableItem.Type === 'Episode' &&
        playableItem.SeriesId &&
        (queue.length === 0 || queue.at(-1)?.Id === playableItem.Id)
      ) {
        try {
          const episodesRes = await getShowApi(api).getEpisodes(
            {
              seriesId: playableItem.SeriesId,
              adjacentTo: playableItem.Id,
              userId,
              fields: [ItemFields.Overview, ItemFields.MediaSources]
            },
            { signal }
          );
          queue = orderEpisodes(episodesRes.data.Items ?? []).filter(isPlayableVideo);
        } catch {
          queue = [playableItem];
        }
      }

      if (queue.length === 0) {
        queue = [playableItem];
      }
      if (!isPlayableVideo(playableItem))
        throw new Error('This item has no accessible video to play.');
      signal.throwIfAborted();

      const itemId = playableItem.Id ?? requestedItemId;
      const queueIndex = Math.max(
        0,
        queue.findIndex((entry) => entry.Id === itemId)
      );

      const requestedTicks =
        options.startTicks ??
        (playbackLabel(playableItem) === 'Resume'
          ? playableItem.UserData?.PlaybackPositionTicks
          : 0) ??
        0;
      const startTicks =
        Number.isFinite(requestedTicks) &&
        requestedTicks > 0 &&
        (!playableItem.RunTimeTicks || requestedTicks < playableItem.RunTimeTicks)
          ? requestedTicks
          : 0;

      const effectiveBitrate = options.maxStreamingBitrate ?? prefs.maxStreamingBitrate;
      const disableDirectPlay = Boolean(options.disableDirectPlay);
      const deviceProfile = getDeviceProfile(effectiveBitrate);

      const resolveDefaultAudioIndex = (
        source: MediaSourceInfo | undefined,
        streams: MediaStream[]
      ): number | null =>
        source?.DefaultAudioStreamIndex ??
        streams.find((s) => s.IsDefault)?.Index ??
        streams[0]?.Index ??
        null;

      const preSource = options.mediaSourceId
        ? playableItem.MediaSources?.find((source) => source.Id === options.mediaSourceId)
        : playableItem.MediaSources?.[0];
      const preAudioStreams = (preSource?.MediaStreams ?? []).filter(
        (s) => s.Type === MediaStreamType.Audio
      );
      const preDefaultAudioIndex = resolveDefaultAudioIndex(preSource, preAudioStreams);
      const requestedAudioIndex =
        typeof options.audioStreamIndex === 'number'
          ? options.audioStreamIndex
          : preAudioStreams.length > 0
            ? resolvePreferredAudioIndex(
                preAudioStreams,
                prefs.preferredAudioLang,
                undefined,
                preDefaultAudioIndex
              )
            : null;
      const initialNonDefaultAudioRemux =
        requestedAudioIndex !== null &&
        preDefaultAudioIndex !== null &&
        requestedAudioIndex !== preDefaultAudioIndex;

      const requestPlaybackInfo = (disableDp: boolean, audioIndex?: number) =>
        getMediaInfoApi(api).getPostedPlaybackInfo(
          {
            itemId,
            playbackInfoDto: {
              UserId: userId,
              MediaSourceId: options.mediaSourceId,
              DeviceProfile: deviceProfile,
              StartTimeTicks: startTicks,
              AudioStreamIndex: audioIndex,
              SubtitleStreamIndex: options.subtitleStreamIndex ?? undefined,
              MaxStreamingBitrate: effectiveBitrate,
              EnableDirectPlay: !options.forceTranscode && !disableDp,
              EnableDirectStream: !options.forceTranscode,
              EnableTranscoding: true,
              AutoOpenLiveStream: true
            }
          },
          { signal }
        );

      const findMediaSource = (res: Awaited<ReturnType<typeof requestPlaybackInfo>>) =>
        options.mediaSourceId
          ? res.data.MediaSources?.find((source) => source.Id === options.mediaSourceId)
          : res.data.MediaSources?.[0];

      let playbackInfoRes = await requestPlaybackInfo(
        disableDirectPlay || initialNonDefaultAudioRemux,
        requestedAudioIndex ?? options.audioStreamIndex
      );
      let mediaSource = findMediaSource(playbackInfoRes);

      if (!mediaSource) {
        throw new Error(
          options.mediaSourceId
            ? 'This version is no longer available. Choose another version from the title page.'
            : 'No playable media source was returned by Jellyfin.'
        );
      }

      let allStreams = mediaSource.MediaStreams ?? [];
      let audioStreams = allStreams.filter((s) => s.Type === MediaStreamType.Audio);
      let resolvedDefaultAudioIndex = resolveDefaultAudioIndex(mediaSource, audioStreams);
      let activeAudioIndex = resolvePreferredAudioIndex(
        audioStreams,
        prefs.preferredAudioLang,
        options.audioStreamIndex,
        resolvedDefaultAudioIndex
      );

      // Re-negotiate without DirectPlay once when getItem omitted MediaSources and resolved audio differs from default.
      if (
        !options.forceTranscode &&
        !disableDirectPlay &&
        !initialNonDefaultAudioRemux &&
        activeAudioIndex !== null &&
        resolvedDefaultAudioIndex !== null &&
        activeAudioIndex !== resolvedDefaultAudioIndex
      ) {
        const remuxRes = await requestPlaybackInfo(true, activeAudioIndex);
        const remuxSource = findMediaSource(remuxRes);
        if (remuxSource) {
          playbackInfoRes = remuxRes;
          mediaSource = remuxSource;
          allStreams = mediaSource.MediaStreams ?? [];
          audioStreams = allStreams.filter((s) => s.Type === MediaStreamType.Audio);
          resolvedDefaultAudioIndex = resolveDefaultAudioIndex(mediaSource, audioStreams);
          activeAudioIndex = resolvePreferredAudioIndex(
            audioStreams,
            prefs.preferredAudioLang,
            options.audioStreamIndex,
            resolvedDefaultAudioIndex
          );
        }
      }

      const subtitleStreams = allStreams.filter((s) => s.Type === MediaStreamType.Subtitle);
      const externalSubtitles = extractExternalSubtitles(
        server.url,
        session.accessToken,
        itemId,
        mediaSource
      );
      const selectableIndices = new Set(externalSubtitles.map((ext) => ext.index));
      const selectableSubtitleStreams = subtitleStreams.filter(
        (s) => typeof s.Index === 'number' && selectableIndices.has(s.Index)
      );
      const defaultSelectableSubIndex =
        typeof mediaSource.DefaultSubtitleStreamIndex === 'number' &&
        selectableIndices.has(mediaSource.DefaultSubtitleStreamIndex)
          ? mediaSource.DefaultSubtitleStreamIndex
          : null;
      const explicitSelectableSub =
        options.subtitleStreamIndex === null ||
        (typeof options.subtitleStreamIndex === 'number' &&
          selectableIndices.has(options.subtitleStreamIndex))
          ? options.subtitleStreamIndex
          : undefined;

      const activeSubtitleIndex = resolvePreferredSubtitleIndex(
        selectableSubtitleStreams,
        prefs.preferredSubtitleLang,
        explicitSelectableSub,
        defaultSelectableSubIndex
      );

      const nonDefaultAudioSelected =
        activeAudioIndex !== null &&
        resolvedDefaultAudioIndex !== null &&
        activeAudioIndex !== resolvedDefaultAudioIndex;

      const primaryStream = buildStreamUrl(
        server.url,
        session.accessToken,
        getObsidianDeviceId(),
        itemId,
        mediaSource,
        Boolean(options.forceTranscode),
        disableDirectPlay || nonDefaultAudioSelected
      );
      // Fall back to DirectPlay if server did not return a TranscodingUrl/DirectStream URL for non-default audio.
      const { url, method } =
        primaryStream.url || options.forceTranscode || disableDirectPlay || !nonDefaultAudioSelected
          ? primaryStream
          : buildStreamUrl(
              server.url,
              session.accessToken,
              getObsidianDeviceId(),
              itemId,
              mediaSource,
              false,
              false
            );

      if (!url) {
        throw new Error('Unable to construct a compatible stream URL for this browser.');
      }

      let segments: MediaSegmentDto[] = [];

      try {
        const segRes = await getMediaSegmentApi(api).getItemSegments({ itemId }, { signal });
        segments = segRes.data.Items ?? [];
      } catch {
        // Older Jellyfin servers without MediaSegments return 404/501 cleanly.
        segments = [];
      }

      const durationSec = ticksToSeconds(mediaSource.RunTimeTicks ?? playableItem.RunTimeTicks);
      const startSec = ticksToSeconds(startTicks);
      signal.throwIfAborted();

      set({
        loading: false,
        error: null,
        item: playableItem,
        mediaSource,
        streamUrl: url,
        playMethod: method,
        playSessionId: playbackInfoRes.data.PlaySessionId ?? null,
        liveStreamId: mediaSource.LiveStreamId ?? null,
        audioStreams,
        subtitleStreams,
        externalSubtitles,
        activeAudioIndex,
        activeSubtitleIndex,
        chapters: playableItem.Chapters ?? [],
        segments,
        queue,
        queueIndex,
        currentTimeSec: startSec,
        durationSec,
        paused: false,
        buffering: false,
        forceTranscode: Boolean(options.forceTranscode)
      });

      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        const thumb = getItemImageUrl(server.url, session.accessToken, playableItem);
        navigator.mediaSession.metadata = new MediaMetadata({
          title: playableItem.Name ?? 'Playing',
          artist: playableItem.SeriesName ?? playableItem.Studios?.[0]?.Name ?? 'Reel',
          artwork: thumb.url ? [{ src: thumb.url, sizes: '512x512', type: 'image/webp' }] : []
        });
      }

      try {
        const orbitTargetId =
          playableItem.Type === 'Episode' && playableItem.SeriesId ? playableItem.SeriesId : itemId;
        trackOrbitEvent({
          eventType: playableItem.UserData?.Played ? 'rewatch' : 'playback_start',
          itemId: orbitTargetId,
          metadata: {
            episodeId: playableItem.Type === 'Episode' ? itemId : undefined,
            durationSec
          },
          immediate: true
        });
      } catch {
        // Non-blocking ORBIT tracking.
      }

      try {
        await getSessionApi(api).reportPlaybackStart({
          playbackStartInfo: {
            ItemId: itemId,
            MediaSourceId: mediaSource.Id,
            PlaySessionId: playbackInfoRes.data.PlaySessionId,
            PlayMethod: method,
            CanSeek: true,
            IsPaused: false,
            AudioStreamIndex: activeAudioIndex,
            SubtitleStreamIndex: activeSubtitleIndex,
            PositionTicks: startTicks
          }
        });
      } catch {
        // Telemetry failure should never block playback.
      }
    } catch (err) {
      if (signal.aborted) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Playback failed to start. Try transcoding compatibility mode.';
      trackOrbitEvent({
        eventType: 'playback_error',
        itemId: requestedItemId,
        metadata: { technicalError: true, reason: msg.slice(0, 120) },
        immediate: true
      });
      set({
        loading: false,
        error: msg
      });
    }
  },

  switchAudioTrack: async (audioIndex) => {
    const state = get();
    if (!state.item?.Id) {
      return;
    }

    const resumeTicks = secondsToTicks(state.currentTimeSec);
    await get().startPlayback(state.item.Id, {
      startTicks: resumeTicks,
      mediaSourceId: state.mediaSource?.Id ?? undefined,
      audioStreamIndex: audioIndex,
      subtitleStreamIndex: state.activeSubtitleIndex,
      forceTranscode: state.forceTranscode,
      queue: state.queue
    });
  },

  switchSubtitleTrack: async (subtitleIndex) => {
    set({ activeSubtitleIndex: subtitleIndex });
    void get().reportPlaybackProgress(get().paused);
  },

  playNextInQueue: async () => {
    const { queue, queueIndex } = get();
    const next = queue[queueIndex + 1];

    if (next?.Id) {
      await get().stopPlayback(false);
      await get().startPlayback(next.Id, { startTicks: 0, queue });
    }
  },

  playPreviousInQueue: async () => {
    const { queue, queueIndex } = get();
    const prev = queue[queueIndex - 1];

    if (prev?.Id) {
      await get().stopPlayback(false);
      await get().startPlayback(prev.Id, { startTicks: 0, queue });
    }
  },

  setTimeState: (currentTimeSec, durationSec) => {
    set((state) => {
      const nextDur =
        Number.isFinite(durationSec) && durationSec > 0 ? durationSec : state.durationSec;
      const item = state.item;
      if (item?.Id && currentTimeSec >= 60) {
        const orbitTargetId = item.Type === 'Episode' && item.SeriesId ? item.SeriesId : item.Id;
        const milestone =
          nextDur > 0 && currentTimeSec / nextDur >= 0.9
            ? 'complete'
            : currentTimeSec >= 600 || (nextDur > 0 && currentTimeSec / nextDur >= 0.25)
              ? 'qualified'
              : '';
        const now = Date.now();
        const key = `${orbitTargetId}:${milestone}`;
        if (milestone && (key !== lastOrbitProgressKey || now - lastOrbitProgressAt > 120_000)) {
          lastOrbitProgressKey = key;
          lastOrbitProgressAt = now;
          trackOrbitEvent({
            eventType: milestone === 'complete' ? 'playback_complete' : 'playback_progress',
            itemId: orbitTargetId,
            metadata: {
              positionSec: Math.round(currentTimeSec),
              durationSec: Math.round(nextDur),
              technicalError: false
            }
          });
        }
      }
      return {
        currentTimeSec,
        durationSec: nextDur
      };
    });
  },

  setPlaybackFlags: (flags) => set((state) => ({ ...state, ...flags })),

  reportPlaybackProgress: async (isPaused) => {
    const state = get();
    const api = useAuthStore.getState().getApi();

    if (!api || !state.item?.Id || !state.mediaSource) {
      return;
    }

    const positionTicks = secondsToTicks(state.currentTimeSec);
    useWatchlistStore.getState().patchUserData(
      state.item.Id,
      buildPlaybackProgressUserDataPatch(
        state.currentTimeSec,
        state.durationSec,
        state.item.RunTimeTicks
      )
    );

    try {
      await getSessionApi(api).reportPlaybackProgress({
        playbackProgressInfo: {
          ItemId: state.item.Id,
          MediaSourceId: state.mediaSource.Id,
          PlaySessionId: state.playSessionId,
          PlayMethod: state.playMethod,
          CanSeek: true,
          IsPaused: isPaused ?? state.paused,
          IsMuted: state.muted,
          VolumeLevel: Math.round(state.volume * 100),
          AudioStreamIndex: state.activeAudioIndex,
          SubtitleStreamIndex: state.activeSubtitleIndex,
          PositionTicks: positionTicks
        }
      });
    } catch {
      // Ignore transient telemetry errors cleanly.
    }
  },

  stopPlayback: async (flushBeacon = false) => {
    const state = get();
    startupController?.abort();
    startupController = null;
    // Release the captured session before awaiting network reports. A late stop
    // response must never clear a newer playback session.
    set({
      loading: false,
      error: null,
      item: null,
      mediaSource: null,
      streamUrl: null,
      playSessionId: null,
      liveStreamId: null,
      audioStreams: [],
      subtitleStreams: [],
      externalSubtitles: [],
      activeAudioIndex: null,
      activeSubtitleIndex: null,
      segments: [],
      chapters: [],
      currentTimeSec: 0,
      durationSec: 0,
      paused: true,
      buffering: false,
      forceTranscode: false
    });
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.metadata = null;
    }
    const auth = useAuthStore.getState();
    const api = auth.getApi();
    const server = auth.getActiveServer();
    const session = auth.getActiveSession();

    const positionTicks = secondsToTicks(state.currentTimeSec);

    if (state.item?.Id) {
      const orbitTargetId =
        state.item.Type === 'Episode' && state.item.SeriesId ? state.item.SeriesId : state.item.Id;
      trackOrbitEvent({
        eventType:
          state.durationSec > 0 && state.currentTimeSec / state.durationSec >= 0.9
            ? 'playback_complete'
            : 'playback_progress',
        itemId: orbitTargetId,
        metadata: {
          positionSec: Math.round(state.currentTimeSec),
          durationSec: Math.round(state.durationSec),
          technicalError: false
        },
        immediate: true
      });
      useWatchlistStore.getState().patchUserData(
        state.item.Id,
        buildPlaybackProgressUserDataPatch(
          state.currentTimeSec,
          state.durationSec,
          state.item.RunTimeTicks
        )
      );

      let reported = false;
      if (
        flushBeacon &&
        server &&
        session &&
        typeof navigator !== 'undefined' &&
        navigator.sendBeacon
      ) {
        const url = `${server.url.replace(/\/+$/, '')}/Sessions/Playing/Stopped?api_key=${encodeURIComponent(session.accessToken)}`;
        const blob = new Blob(
          [
            JSON.stringify({
              ItemId: state.item.Id,
              MediaSourceId: state.mediaSource?.Id,
              PlaySessionId: state.playSessionId,
              PositionTicks: positionTicks
            })
          ],
          { type: 'application/json' }
        );
        reported = navigator.sendBeacon(url, blob);
      } else if (api) {
        try {
          await getSessionApi(api).reportPlaybackStopped({
            playbackStopInfo: {
              ItemId: state.item.Id,
              MediaSourceId: state.mediaSource?.Id,
              PlaySessionId: state.playSessionId,
              PositionTicks: positionTicks
            }
          });
          reported = true;
        } catch {
          // Non-fatal.
        }
      }

      if (reported && useAuthStore.getState().getActiveSession()?.user.Id === session?.user.Id) {
        useWatchlistStore.getState().markUserDataSynced();
      }

      if (api && state.liveStreamId) {
        try {
          await getMediaInfoApi(api).closeLiveStream({ liveStreamId: state.liveStreamId });
        } catch {
          // Non-fatal.
        }
      }
    }
  },

  clearError: () => set({ error: null })
}));

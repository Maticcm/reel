'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { Api } from '@jellyfin/sdk';
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api';
import { notify } from '@/components/obsidian/toast-provider';
import { getObsidianDeviceId } from '@/lib/jellyfin/client';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { buildMusicStreamUrl, getTrackArtistLabel } from '@/lib/jellyfin/music-queries';
import { secondsToTicks } from '@/lib/jellyfin/time';
import { trackOrbitMusicEvent } from '@/orbit/client/orbit-client';
import { useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';

const MEDIA_SESSION_ACTIONS = [
  'play',
  'pause',
  'nexttrack',
  'previoustrack',
  'stop',
  'seekto',
  'seekbackward',
  'seekforward'
] as const;

function clearMediaSession(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = null;
  navigator.mediaSession.playbackState = 'none';
  try {
    navigator.mediaSession.setPositionState?.();
  } catch {
    // Ignore browsers rejecting empty position state resets.
  }
  for (const action of MEDIA_SESSION_ACTIONS) {
    try {
      navigator.mediaSession.setActionHandler(action, null);
    } catch {
      // Ignore unsupported media session actions.
    }
  }
}

export function ObsidianAudioEngine() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const retriedIdRef = useRef<string | null>(null);
  const lastProgressSentRef = useRef<number>(0);
  const startedTrackIdRef = useRef<string | null>(null);
  const activeSessionRef = useRef<{
    api: Api;
    serverUrl: string;
    accessToken: string;
    trackId: string;
    positionSec: number;
    durationSec: number;
    isPaused: boolean;
  } | null>(null);
  const lastPlayNonceRef = useRef<number>(0);
  const lastSyncedTimeRef = useRef<number>(-1);
  const lastPositionUpdateRef = useRef<number>(0);
  const volumeRef = useRef<number>(0.9);
  const mutedRef = useRef<boolean>(false);

  const reportAudioStopped = useCallback((overridePositionSec?: number, useBeacon = false) => {
    const active = activeSessionRef.current;
    activeSessionRef.current = null;
    startedTrackIdRef.current = null;
    if (!active) return;

    const rawSec =
      typeof overridePositionSec === 'number' && Number.isFinite(overridePositionSec)
        ? overridePositionSec
        : active.positionSec;
    const positionTicks = secondsToTicks(Math.max(0, rawSec));

    if (
      useBeacon &&
      typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function' &&
      active.serverUrl &&
      active.accessToken
    ) {
      const url = `${active.serverUrl.replace(/\/+$/, '')}/Sessions/Playing/Stopped?api_key=${encodeURIComponent(active.accessToken)}`;
      const blob = new Blob(
        [JSON.stringify({ ItemId: active.trackId, PositionTicks: positionTicks })],
        { type: 'application/json' }
      );
      if (navigator.sendBeacon(url, blob)) return;
    }

    void getSessionApi(active.api)
      .reportPlaybackStopped({
        playbackStopInfo: {
          ItemId: active.trackId,
          PositionTicks: positionTicks
        }
      })
      .catch(() => {});
  }, []);

  const stopFade = (restoreTargetVolume: boolean) => {
    if (fadeTimerRef.current !== null) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (restoreTargetVolume && audioRef.current) {
      audioRef.current.volume = mutedRef.current
        ? 0
        : Math.max(0, Math.min(1, volumeRef.current));
    }
  };

  const queue = useMusicPlayerStore((s) => s.queue);
  const currentIndex = useMusicPlayerStore((s) => s.currentIndex);
  const playing = useMusicPlayerStore((s) => s.playing);
  const playNonce = useMusicPlayerStore((s) => s.playNonce);
  const seekVersion = useMusicPlayerStore((s) => s.seekVersion);
  const pendingSeekSec = useMusicPlayerStore((s) => s.pendingSeekSec);
  const volume = useMusicPlayerStore((s) => s.volume);
  const muted = useMusicPlayerStore((s) => s.muted);
  const crossfadeSeconds = useMusicPlayerStore((s) => s.crossfadeSeconds);

  const server = useAuthStore((s) => s.getActiveServer());
  const session = useAuthStore((s) => s.getActiveSession());
  const getApi = useAuthStore((s) => s.getApi);

  const currentTrack = currentIndex >= 0 ? (queue[currentIndex] ?? null) : null;
  const trackId = currentTrack?.Id ?? null;

  const streamUrl =
    server?.url && session?.accessToken && session.user.Id && trackId
      ? buildMusicStreamUrl(
          server.url,
          session.accessToken,
          getObsidianDeviceId(),
          session.user.Id,
          trackId,
          false
        )
      : null;

  // Hydrate persisted queue after SSR mount so initial client tree matches server HTML cleanly
  useEffect(() => {
    useMusicPlayerStore.getState().hydrateFromStorage();
  }, []);

  // Apply volume & mute without restarting playback effect
  useEffect(() => {
    volumeRef.current = volume;
    mutedRef.current = muted;
    stopFade(false);
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
    audio.muted = muted;
  }, [volume, muted]);

  // Clear fade timers, report stop, and release MediaSession on unmount or pagehide
  useEffect(() => {
    const audio = audioRef.current;
    const onPageHide = () => reportAudioStopped(undefined, true);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      stopFade(false);
      reportAudioStopped();
      clearMediaSession();
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
      }
    };
  }, [reportAudioStopped]);

  // Apply explicit seek requests
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || pendingSeekSec === null) return;
    if (Number.isFinite(pendingSeekSec)) {
      try {
        audio.currentTime = pendingSeekSec;
      } catch {
        // Defer safely until metadata loads.
      }
    }
    useMusicPlayerStore.getState().clearPendingSeek();
  }, [seekVersion, pendingSeekSec]);

  // Load and start/pause current track without unmounting across Next.js route changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!streamUrl || !trackId) {
      stopFade(false);
      reportAudioStopped();
      audio.pause();
      audio.removeAttribute('src');
      delete audio.dataset.trackId;
      retriedIdRef.current = null;
      lastSyncedTimeRef.current = -1;
      audio.load();
      return;
    }

    // Defer loading persisted queue audio until playback is active so paused reloads never pre-fetch.
    if (!playing && audio.dataset.trackId !== trackId) {
      return;
    }

    const retryingFailedTrack = playing && retriedIdRef.current === `${trackId}:failed`;
    if (audio.dataset.trackId !== trackId || retryingFailedTrack) {
      stopFade(false);
      if (activeSessionRef.current && activeSessionRef.current.trackId !== trackId) {
        reportAudioStopped();
      }
      retriedIdRef.current = null;
      startedTrackIdRef.current = null;
      lastSyncedTimeRef.current = -1;
      if (retryingFailedTrack) {
        useMusicPlayerStore.getState().setAudioFlags({ buffering: true, error: null });
      }
      audio.dataset.trackId = trackId;
      audio.src = streamUrl;
      audio.load();

      if (crossfadeSeconds > 0 && !mutedRef.current) {
        audio.volume = 0;
        const steps = 12;
        const stepMs = Math.max(40, Math.round((crossfadeSeconds * 500) / steps));
        let count = 0;
        fadeTimerRef.current = window.setInterval(() => {
          count += 1;
          if (!audioRef.current) {
            stopFade(false);
            return;
          }
          const targetVol = mutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current));
          audioRef.current.volume = Math.min(targetVol, (targetVol * count) / steps);
          if (count >= steps) {
            stopFade(true);
          }
        }, stepMs);
      } else {
        audio.volume = mutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current));
      }
      lastPlayNonceRef.current = playNonce;
    } else if (playNonce !== lastPlayNonceRef.current) {
      lastPlayNonceRef.current = playNonce;
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore if not loaded yet.
      }
    }

    if (playing && retriedIdRef.current !== `${trackId}:failed`) {
      void audio.play().catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        useMusicPlayerStore.getState().setAudioFlags({ buffering: false, playing: false });
      });
    } else if (!playing) {
      stopFade(true);
      audio.pause();
      const active = activeSessionRef.current;
      if (active && active.trackId === trackId && !active.isPaused) {
        active.isPaused = true;
        if (Number.isFinite(audio.currentTime) && audio.currentTime >= 0) {
          active.positionSec = audio.currentTime;
        }
        lastProgressSentRef.current = Date.now();
        void getSessionApi(active.api)
          .reportPlaybackProgress({
            playbackProgressInfo: {
              ItemId: trackId,
              PositionTicks: secondsToTicks(Math.max(0, active.positionSec)),
              IsPaused: true
            }
          })
          .catch(() => {});
      }
    }
  }, [streamUrl, trackId, playing, playNonce, crossfadeSeconds, reportAudioStopped]);

  // Media Session API + hardware media-key support
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    if (!currentTrack) {
      clearMediaSession();
      return;
    }
    const artwork =
      server?.url && session?.accessToken
        ? getItemImageUrl(server.url, session.accessToken, currentTrack, undefined, { maxWidth: 512 }).url
        : null;

    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.Name ?? 'Unknown Track',
        artist: getTrackArtistLabel(currentTrack),
        album: currentTrack.Album ?? 'Reel Music',
        artwork: artwork ? [{ src: artwork, sizes: '512x512', type: 'image/webp' }] : []
      });
    }
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';

    const store = useMusicPlayerStore.getState();
    const bindAction = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported media session actions.
      }
    };
    bindAction('play', () => store.resume());
    bindAction('pause', () => store.pause());
    bindAction('nexttrack', () => store.next(false));
    bindAction('previoustrack', () => store.previous());
    bindAction('stop', () => store.pause());
    bindAction('seekto', (details) => {
      if (typeof details.seekTime === 'number') store.seek(details.seekTime);
    });
    bindAction('seekbackward', () => {
      store.seek(Math.max(0, (audioRef.current?.currentTime ?? 0) - 10));
    });
    bindAction('seekforward', () => {
      store.seek((audioRef.current?.currentTime ?? 0) + 10);
    });
  }, [currentTrack, playing, server?.url, session?.accessToken]);

  return (
    <audio
      ref={audioRef}
      data-obsidian-audio="true"
      preload={playing ? 'auto' : 'metadata'}
      onPlaying={(e) => {
        const audio = e.currentTarget;
        const state = useMusicPlayerStore.getState();
        state.setAudioFlags({ buffering: false, error: null });
        if (!trackId) return;

        const now = Date.now();
        if (startedTrackIdRef.current !== trackId) {
          startedTrackIdRef.current = trackId;
          lastProgressSentRef.current = now;
          void trackOrbitMusicEvent({ eventType: 'music_play_start', itemId: trackId });
          const api = getApi();
          if (api) {
            const startSec = Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0;
            const durationSec =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : typeof currentTrack?.RunTimeTicks === 'number'
                  ? currentTrack.RunTimeTicks / 10_000_000
                  : 0;
            activeSessionRef.current = {
              api,
              serverUrl: server?.url ?? '',
              accessToken: session?.accessToken ?? '',
              trackId,
              positionSec: startSec,
              durationSec,
              isPaused: false
            };
            void getSessionApi(api)
              .reportPlaybackStart({
                playbackStartInfo: {
                  ItemId: trackId,
                  IsPaused: false,
                  PositionTicks: secondsToTicks(startSec)
                }
              })
              .catch(() => {});
          }
        } else if (activeSessionRef.current?.trackId === trackId && activeSessionRef.current.isPaused) {
          const active = activeSessionRef.current;
          active.isPaused = false;
          if (Number.isFinite(audio.currentTime) && audio.currentTime >= 0) {
            active.positionSec = audio.currentTime;
          }
          lastProgressSentRef.current = now;
          void getSessionApi(active.api)
            .reportPlaybackProgress({
              playbackProgressInfo: {
                ItemId: trackId,
                PositionTicks: secondsToTicks(Math.max(0, active.positionSec)),
                IsPaused: false
              }
            })
            .catch(() => {});
        }
      }}
      onWaiting={() => useMusicPlayerStore.getState().setAudioFlags({ buffering: true })}
      onCanPlay={() => useMusicPlayerStore.getState().setAudioFlags({ buffering: false })}
      onLoadedMetadata={(e) => {
        const audio = e.currentTarget;
        const t = audio.currentTime || 0;
        const d = Number.isFinite(audio.duration) ? audio.duration : 0;
        if (activeSessionRef.current?.trackId === trackId) {
          activeSessionRef.current.positionSec = t;
          if (d > 0) activeSessionRef.current.durationSec = d;
        }
        lastSyncedTimeRef.current = t;
        useMusicPlayerStore.getState().syncTime(t, d);
      }}
      onTimeUpdate={(e) => {
        const audio = e.currentTarget;
        const t = audio.currentTime || 0;
        const d = Number.isFinite(audio.duration) ? audio.duration : 0;
        if (activeSessionRef.current?.trackId === trackId) {
          activeSessionRef.current.positionSec = t;
          if (d > 0) activeSessionRef.current.durationSec = d;
        }
        if (Math.abs(t - lastSyncedTimeRef.current) >= 0.25 || t === 0) {
          lastSyncedTimeRef.current = t;
          useMusicPlayerStore.getState().syncTime(t, d);
        }

        const now = Date.now();
        if (
          d > 0
          && now - lastPositionUpdateRef.current > 1000
          && typeof navigator !== 'undefined'
          && 'mediaSession' in navigator
          && typeof navigator.mediaSession.setPositionState === 'function'
        ) {
          lastPositionUpdateRef.current = now;
          try {
            navigator.mediaSession.setPositionState({
              duration: d,
              playbackRate: audio.playbackRate || 1,
              position: Math.min(t, d)
            });
          } catch {
            // Ignore browsers rejecting transient position updates.
          }
        }

        if (trackId && now - lastProgressSentRef.current > 15_000) {
          lastProgressSentRef.current = now;
          const api = getApi();
          if (api) {
            void getSessionApi(api)
              .reportPlaybackProgress({
                playbackProgressInfo: {
                  ItemId: trackId,
                  PositionTicks: secondsToTicks(t),
                  IsPaused: audio.paused
                }
              })
              .catch(() => {});
          }
        }
      }}
      onEnded={(e) => {
        const audio = e.currentTarget;
        const endSec =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : (activeSessionRef.current?.durationSec || audio.currentTime || 0);
        reportAudioStopped(endSec);
        if (trackId) {
          void trackOrbitMusicEvent({ eventType: 'music_play_complete', itemId: trackId });
        }
        useMusicPlayerStore.getState().next(true);
      }}
      onError={() => {
        const audio = audioRef.current;
        if (!audio || !trackId || !server?.url || !session?.accessToken || !session.user.Id) {
          return;
        }
        if (retriedIdRef.current !== trackId) {
          retriedIdRef.current = trackId;
          const fallbackUrl = buildMusicStreamUrl(
            server.url,
            session.accessToken,
            getObsidianDeviceId(),
            session.user.Id,
            trackId,
            true
          );
          audio.src = fallbackUrl;
          audio.load();
          if (useMusicPlayerStore.getState().playing) {
            void audio.play().catch(() => {});
          }
          return;
        }
        retriedIdRef.current = `${trackId}:failed`;
        useMusicPlayerStore.getState().setAudioFlags({
          buffering: false,
          playing: false,
          error: 'Unable to decode or stream this audio track in the current browser.'
        });
        notify(`Playback error on "${currentTrack?.Name ?? 'track'}"`, {
          tone: 'error',
          persistent: false
        });
      }}
    />
  );
}

'use client';

import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { useRouter } from 'next/navigation';
import { QueryClientContext } from '@tanstack/react-query';
import { ImageType, MediaStreamType, PlayMethod, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import type Hls from 'hls.js';
import type ASS from 'assjs';
import type { PgsRenderer } from 'libpgs';
import {
  ArrowLeft,
  Gauge,
  Maximize,
  Maximize2,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Volume2,
  VolumeX
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { reportUnauthorizedSession } from '@/lib/jellyfin/client';
import { mediaDetailKeys } from '@/lib/jellyfin/media-detail';
import { formatClock, formatEndsAt, secondsToTicks, ticksToSeconds } from '@/lib/jellyfin/time';
import { STREAMING_BITRATE_OPTIONS } from '@/lib/settings/registry';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useNavStateStore } from '@/store/nav-state-store';
import { usePlaybackStore } from '@/store/playback-store';
import { buildCaptionAppearance, usePreferencesStore } from '@/store/preferences-store';
import { resolveCaptionVisualStyle } from '@/lib/subtitles/caption-config';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { ReelBufferingIndicator } from '@/components/brand/reel-loader';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { BorderBeam, ContextualIconSwap } from '@/components/obsidian/motion-primitives';
import {
  ASPECT_MODE_OPTIONS,
  formatPlayMethodLabel,
  getVideoObjectClass,
  type ActionFeedbackState,
  type BufferedRange,
  type PlayerMenuId,
  type VideoAspectMode
} from './player-types';
import { PlayerTimeline } from './player-timeline';
import { PlayerChaptersQueueMenu, PlayerSettingsMenu, PlayerTracksMenu } from './player-menus';
import { ReelCaptionStage } from './reel-caption-stage';
import { resolveEndCreditsWindow, UP_NEXT_COUNTDOWN_SECONDS } from './up-next-logic';

function getSegmentButtonLabel(type?: string): string {
  switch (type) {
    case 'Intro':
      return 'Skip intro';
    case 'Outro':
      return 'Skip credits';
    case 'Recap':
      return 'Skip recap';
    case 'Preview':
      return 'Skip preview';
    case 'Commercial':
      return 'Skip break';
    default:
      return 'Skip segment';
  }
}

function cycleAspectMode(current: VideoAspectMode): VideoAspectMode {
  if (current === 'fit') return 'fill';
  if (current === 'fill') return 'zoom';
  return 'fit';
}

export interface VideoPlayerProps {
  itemId: string;
  startTicks?: number;
  mediaSourceId?: string;
}

export function VideoPlayer({ itemId, startTicks, mediaSourceId }: VideoPlayerProps) {
  const router = useRouter();
  const queryClient = useContext(QueryClientContext);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const topDockContentRef = useRef<HTMLDivElement | null>(null);
  const bottomDockRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const assOverlayRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const assRef = useRef<ASS | null>(null);
  const pgsRef = useRef<PgsRenderer | null>(null);
  const hideHudTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const lastAutoSkippedIdRef = useRef<string | null>(null);
  const autoPlayAdvanceFiredRef = useRef(false);
  const prevBootItemIdRef = useRef<string | null>(null);
  const lastSubtitleIndexRef = useRef<number | null>(null);
  const prevSubtitleItemIdRef = useRef<string>(itemId);
  const fallbackStageRef = useRef<0 | 1 | 2>(0);
  const hlsMediaRecoverAttemptedRef = useRef(false);
  const hlsNetworkRecoverAttemptsRef = useRef(0);
  const lastTimeCommitRef = useRef(0);
  const lastMediaTimeRef = useRef(0);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const volumeRef = useRef(1);
  const lastAudibleVolumeRef = useRef(1);
  const syncingMediaPrefsRef = useRef(false);
  const activeSegmentRef = useRef<(typeof segments)[number] | null>(null);
  const lastTouchTapRef = useRef<{ time: number; zone: 'left' | 'center' | 'right' }>({
    time: 0,
    zone: 'center'
  });

  const authInitialized = useAuthStore((s) => s.initialized);
  const authServer = useAuthStore(selectActiveServer);
  const authSession = useAuthStore(selectActiveSession);
  const introSkipMode = usePreferencesStore((s) => s.introSkipMode);
  const autoPlayNext = usePreferencesStore((s) => s.autoPlayNext);
  const subtitleScale = usePreferencesStore((s) => s.subtitleScale);
  const subtitleBackdrop = usePreferencesStore((s) => s.subtitleBackdrop);
  const subtitlePreset = usePreferencesStore((s) => s.subtitlePreset);
  const subtitleFontWeight = usePreferencesStore((s) => s.subtitleFontWeight);
  const subtitleTextColor = usePreferencesStore((s) => s.subtitleTextColor);
  const subtitleBackgroundOpacity = usePreferencesStore((s) => s.subtitleBackgroundOpacity);
  const subtitleEdgeStrength = usePreferencesStore((s) => s.subtitleEdgeStrength);
  const subtitlePosition = usePreferencesStore((s) => s.subtitlePosition);
  const subtitleTimingOffsetSec = usePreferencesStore((s) => s.subtitleTimingOffsetSec);
  const subtitleSpeakerAccent = usePreferencesStore((s) => s.subtitleSpeakerAccent);
  const subtitleAdaptContrast = usePreferencesStore((s) => s.subtitleAdaptContrast);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const maxStreamingBitrate = usePreferencesStore((s) => s.maxStreamingBitrate);
  const updatePreferences = usePreferencesStore((s) => s.updatePreferences);
  const maxBitrateRef = useRef(maxStreamingBitrate);
  const subtitleTimingOffsetRef = useRef(subtitleTimingOffsetSec);

  const captionAppearance = useMemo(
    () =>
      buildCaptionAppearance({
        glassQuality: 'high',
        reduceMotionOverride: false,
        cardDensity: 'comfortable',
        showTechBadges: true,
        maxStreamingBitrate: 120_000_000,
        autoPlayNext: true,
        introSkipMode: 'button',
        preferredAudioLang: '',
        preferredSubtitleLang: '',
        subtitleScale,
        subtitleBackdrop,
        subtitlePreset,
        subtitleFontWeight,
        subtitleTextColor,
        subtitleBackgroundOpacity,
        subtitleEdgeStrength,
        subtitlePosition,
        subtitleTimingOffsetSec,
        subtitleSpeakerAccent,
        subtitleAdaptContrast
      }),
    [
      subtitleScale,
      subtitleBackdrop,
      subtitlePreset,
      subtitleFontWeight,
      subtitleTextColor,
      subtitleBackgroundOpacity,
      subtitleEdgeStrength,
      subtitlePosition,
      subtitleTimingOffsetSec,
      subtitleSpeakerAccent,
      subtitleAdaptContrast
    ]
  );

  useEffect(() => {
    maxBitrateRef.current = maxStreamingBitrate;
  }, [maxStreamingBitrate]);

  const loading = usePlaybackStore((s) => s.loading);
  const error = usePlaybackStore((s) => s.error);
  const item = usePlaybackStore((s) => s.item);
  const streamUrl = usePlaybackStore((s) => s.streamUrl);
  const playMethod = usePlaybackStore((s) => s.playMethod);
  const mediaSource = usePlaybackStore((s) => s.mediaSource);
  const audioStreams = usePlaybackStore((s) => s.audioStreams);
  const externalSubtitles = usePlaybackStore((s) => s.externalSubtitles);
  const activeAudioIndex = usePlaybackStore((s) => s.activeAudioIndex);
  const activeSubtitleIndex = usePlaybackStore((s) => s.activeSubtitleIndex);
  const chapters = usePlaybackStore((s) => s.chapters);
  const segments = usePlaybackStore((s) => s.segments);
  const queue = usePlaybackStore((s) => s.queue);
  const queueIndex = usePlaybackStore((s) => s.queueIndex);
  const currentTimeSec = usePlaybackStore((s) => s.currentTimeSec);
  const durationSec = usePlaybackStore((s) => s.durationSec);
  const paused = usePlaybackStore((s) => s.paused);
  const buffering = usePlaybackStore((s) => s.buffering);
  const playbackRate = usePlaybackStore((s) => s.playbackRate);
  const volume = usePlaybackStore((s) => s.volume);
  const muted = usePlaybackStore((s) => s.muted);
  const forceTranscode = usePlaybackStore((s) => s.forceTranscode);

  const startPlayback = usePlaybackStore((s) => s.startPlayback);
  const switchAudioTrack = usePlaybackStore((s) => s.switchAudioTrack);
  const switchSubtitleTrack = usePlaybackStore((s) => s.switchSubtitleTrack);
  const setTimeState = usePlaybackStore((s) => s.setTimeState);
  const setPlaybackFlags = usePlaybackStore((s) => s.setPlaybackFlags);
  const reportPlaybackProgress = usePlaybackStore((s) => s.reportPlaybackProgress);
  const stopPlayback = usePlaybackStore((s) => s.stopPlayback);
  const playNextInQueue = useCallback(
    (options?: { markCurrentComplete?: boolean }) => {
      if (autoPlayAdvanceFiredRef.current) return;
      const state = usePlaybackStore.getState();
      const next = state.queue[state.queueIndex + 1];
      if (!next?.Id) return;
      autoPlayAdvanceFiredRef.current = true;
      void stopPlayback(false, options?.markCurrentComplete ? { markComplete: true } : undefined);
      router.replace(`/watch/${encodeURIComponent(next.Id)}?t=0`, { scroll: false });
    },
    [router, stopPlayback]
  );
  const playPreviousInQueue = useCallback(() => {
    if (autoPlayAdvanceFiredRef.current) return;
    const state = usePlaybackStore.getState();
    const previous = state.queue[state.queueIndex - 1];
    if (!previous?.Id) return;
    autoPlayAdvanceFiredRef.current = true;
    void stopPlayback(false);
    router.replace(`/watch/${encodeURIComponent(previous.Id)}?t=0`, { scroll: false });
  }, [router, stopPlayback]);

  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const [hudVisible, setHudVisible] = useState(true);
  const [hudTopClearancePx, setHudTopClearancePx] = useState(80);
  const [hudBottomClearancePx, setHudBottomClearancePx] = useState(168);
  const [openMenu, setOpenMenu] = useState<PlayerMenuId>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [iosNativeFullscreen, setIosNativeFullscreen] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [aspectMode, setAspectMode] = useState<VideoAspectMode>('fit');
  const [showRemainingTime, setShowRemainingTime] = useState(false);
  const [scrubPreviewSec, setScrubPreviewSec] = useState<number | null>(null);
  const [bufferedRanges, setBufferedRanges] = useState<BufferedRange[]>([]);
  const [videoDimensions, setVideoDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [actionFeedback, setActionFeedback] = useState<ActionFeedbackState | null>(null);
  const [hudFocused, setHudFocused] = useState(false);
  const [hudHovered, setHudHovered] = useState(false);
  const [dismissedUpNextItemId, setDismissedUpNextItemId] = useState<string | null>(null);
  const [upNextCountdownSec, setUpNextCountdownSec] = useState<number | null>(null);
  const upNextCountdownRef = useRef<number | null>(null);

  const upNextDismissed = dismissedUpNextItemId === itemId;
  const nextEpisode = queue[queueIndex + 1] ?? null;

  useEffect(() => {
    currentTimeRef.current = currentTimeSec;
    durationRef.current = durationSec;
    volumeRef.current = volume;
    if (volume > 0) {
      lastAudibleVolumeRef.current = volume;
    }
  }, [currentTimeSec, durationSec, volume]);

  useEffect(() => {
    if (prevSubtitleItemIdRef.current !== itemId) {
      prevSubtitleItemIdRef.current = itemId;
      lastSubtitleIndexRef.current = null;
      return;
    }
    if (activeSubtitleIndex !== null) {
      lastSubtitleIndexRef.current = activeSubtitleIndex;
    }
  }, [activeSubtitleIndex, itemId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (paused && !video.paused) {
      video.pause();
    }
  }, [paused]);

  const applyMediaElementPreferences = useCallback(
    (
      video: HTMLVideoElement,
      prefs: { playbackRate: number; volume: number; muted: boolean }
    ) => {
      const safeRate =
        Number.isFinite(prefs.playbackRate) && prefs.playbackRate > 0 ? prefs.playbackRate : 1;
      const clampedVol =
        Math.round(
          Math.max(0, Math.min(1, Number.isFinite(prefs.volume) ? prefs.volume : 1)) * 100
        ) / 100;
      const effectiveMuted = Boolean(prefs.muted || clampedVol === 0);

      syncingMediaPrefsRef.current = true;
      try {
        if (video.defaultPlaybackRate !== safeRate) {
          video.defaultPlaybackRate = safeRate;
        }
        if (video.playbackRate !== safeRate) {
          video.playbackRate = safeRate;
        }
        if (Math.abs(video.volume - clampedVol) > 0.005) {
          video.volume = clampedVol;
        }
        if (video.muted !== effectiveMuted) {
          video.muted = effectiveMuted;
        }
      } finally {
        syncingMediaPrefsRef.current = false;
      }
    },
    []
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    applyMediaElementPreferences(video, { playbackRate, volume, muted });
  }, [applyMediaElementPreferences, playbackRate, volume, muted, streamUrl]);

  const setRootRef = useCallback((node: HTMLDivElement | null) => {
    containerRef.current = node;
    setPortalHost((prev) => (prev === node ? prev : node));
  }, []);

  const flashFeedback = useCallback((kind: ActionFeedbackState['kind'], label: string) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setActionFeedback({ id: Date.now(), kind, label });
    feedbackTimerRef.current = window.setTimeout(() => {
      setActionFeedback(null);
    }, 720);
  }, []);

  const clearHideHudTimer = useCallback(() => {
    if (hideHudTimerRef.current !== null) {
      window.clearTimeout(hideHudTimerRef.current);
      hideHudTimerRef.current = null;
    }
  }, []);

  const scheduleHideHud = useCallback(() => {
    clearHideHudTimer();
    hideHudTimerRef.current = window.setTimeout(() => {
      const storeState = usePlaybackStore.getState();
      if (!storeState.paused && !storeState.error) {
        setHudVisible(false);
      }
    }, 3200);
  }, [clearHideHudTimer]);

  const revealHud = useCallback(() => {
    setHudVisible(true);
    if (openMenu !== null || hudFocused || hudHovered || scrubPreviewSec !== null) {
      clearHideHudTimer();
      return;
    }
    scheduleHideHud();
  }, [openMenu, hudFocused, hudHovered, scrubPreviewSec, clearHideHudTimer, scheduleHideHud]);

  // Lock viewport scrollbars and root gutter while player is mounted
  useEffect(() => {
    document.documentElement.dataset.obsidianPlayer = 'active';
    const pipFrame = window.requestAnimationFrame(() => {
      setPipSupported(
        Boolean(
          typeof document !== 'undefined' &&
          'pictureInPictureEnabled' in document &&
          document.pictureInPictureEnabled
        )
      );
    });

    return () => {
      window.cancelAnimationFrame(pipFrame);
      delete document.documentElement.dataset.obsidianPlayer;
      clearHideHudTimer();
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
      if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current);
    };
  }, [clearHideHudTimer]);

  // Keep HUD visible whenever a popover/menu is open, scrubbing, hovered, focused, or paused
  useEffect(() => {
    if (
      paused ||
      loading ||
      error ||
      openMenu !== null ||
      scrubPreviewSec !== null ||
      hudFocused ||
      hudHovered
    ) {
      clearHideHudTimer();
    } else {
      scheduleHideHud();
    }
  }, [
    paused,
    loading,
    error,
    openMenu,
    scrubPreviewSec,
    hudFocused,
    hudHovered,
    clearHideHudTimer,
    scheduleHideHud
  ]);

  // Sync real fullscreen state & mobile landscape orientation cleanup
  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      const active = Boolean(fsEl);
      setIsFullscreen(active);

      if (!active) {
        try {
          screen.orientation?.unlock?.();
        } catch {
          // Browsers without orientation unlock fail silently.
        }
      }
    };

    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);

    const videoEl = videoRef.current as
      | (HTMLVideoElement & {
          addEventListener: HTMLVideoElement['addEventListener'];
        })
      | null;
    const onWebkitBegin = () => {
      setIsFullscreen(true);
      setIosNativeFullscreen(true);
    };
    const onWebkitEnd = () => {
      setIsFullscreen(false);
      setIosNativeFullscreen(false);
    };
    videoEl?.addEventListener('webkitbeginfullscreen', onWebkitBegin);
    videoEl?.addEventListener('webkitendfullscreen', onWebkitEnd);

    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
      videoEl?.removeEventListener('webkitbeginfullscreen', onWebkitBegin);
      videoEl?.removeEventListener('webkitendfullscreen', onWebkitEnd);
    };
  }, []);

  // Leave room for the visible docks when placing captions and playback menus.
  useEffect(() => {
    const stage = stageRef.current;
    const topDockContent = topDockContentRef.current;
    const dock = bottomDockRef.current;
    if (!stage || !topDockContent || !dock) return;

    const measureDock = () => {
      // Include the top dock's outer padding and a gap below its glass surface.
      setHudTopClearancePx(Math.ceil(topDockContent.getBoundingClientRect().bottom + 16));
      const stageRect = stage.getBoundingClientRect();
      const dockRect = dock.getBoundingClientRect();
      if (stageRect.height <= 0 || dockRect.height <= 0) return;

      const clearance = Math.max(128, Math.ceil(stageRect.bottom - dockRect.top + 18));
      setHudBottomClearancePx((prev) => (Math.abs(prev - clearance) < 2 ? prev : clearance));
    };

    measureDock();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measureDock);
      observer.observe(topDockContent);
      observer.observe(dock);
      observer.observe(stage);
      window.addEventListener('resize', measureDock);
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', measureDock);
      };
    }

    window.addEventListener('resize', measureDock);
    return () => window.removeEventListener('resize', measureDock);
  }, []);

  // Boot playback session on mount / itemId change
  useEffect(() => {
    if (!authInitialized || !authSession?.accessToken) {
      return;
    }

    autoPlayAdvanceFiredRef.current = false;
    lastAutoSkippedIdRef.current = null;
    fallbackStageRef.current = 0;
    const switchedItem =
      prevBootItemIdRef.current !== null && prevBootItemIdRef.current !== itemId;
    prevBootItemIdRef.current = itemId;
    let resetFrame: number | null = null;
    if (switchedItem) {
      lastMediaTimeRef.current = 0;
      currentTimeRef.current = 0;
      lastTimeCommitRef.current = 0;
      // Reset transient overlay/buffer UI when VideoPlayer is reused across episodes.
      resetFrame = window.requestAnimationFrame(() => {
        setUpNextCountdownSec(null);
        setScrubPreviewSec(null);
        setBufferedRanges([]);
        setVideoDimensions(null);
        setOpenMenu(null);
      });
    }
    const existingQueue = usePlaybackStore.getState().queue;
    const reusableQueue = existingQueue.some((entry) => entry.Id === itemId)
      ? existingQueue
      : undefined;
    void startPlayback(itemId, { startTicks, mediaSourceId, queue: reusableQueue });

    const onPageHide = () => {
      void stopPlayback(true);
    };

    window.addEventListener('pagehide', onPageHide);
    return () => {
      if (resetFrame !== null) {
        window.cancelAnimationFrame(resetFrame);
      }
      window.removeEventListener('pagehide', onPageHide);
      void stopPlayback(false);
    };
  }, [
    authInitialized,
    authSession?.accessToken,
    itemId,
    startTicks,
    mediaSourceId,
    startPlayback,
    stopPlayback
  ]);

  // Attach HLS.js or direct media URL cleanly
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!streamUrl) {
      video.pause();
      if (!autoPlayAdvanceFiredRef.current && !usePlaybackStore.getState().loading) {
        video.removeAttribute('src');
        video.load();
      }
      return;
    }

    let disposed = false;

    const cleanupHls = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };

    cleanupHls();

    const isHlsStream =
      streamUrl.includes('.m3u8') || mediaSource?.TranscodingSubProtocol === 'hls';

    const attach = async () => {
      if (isHlsStream && !video.canPlayType('application/vnd.apple.mpegurl')) {
        const HlsMod = (await import('hls.js')).default;
        if (disposed || !videoRef.current) return;

        if (HlsMod.isSupported()) {
          hlsMediaRecoverAttemptedRef.current = false;
          hlsNetworkRecoverAttemptsRef.current = 0;
          const targetBitrate = maxBitrateRef.current;
          const initialStartSec = usePlaybackStore.getState().currentTimeSec;
          const hls = new HlsMod({
            enableWorker: true,
            lowLatencyMode: false,
            capLevelToPlayerSize: false,
            startLevel: -1,
            startPosition: initialStartSec > 1 ? initialStartSec : -1,
            abrEwmaDefaultEstimate: Math.min(Math.max(targetBitrate, 8_000_000), 40_000_000),
            abrEwmaDefaultEstimateMax: Math.max(targetBitrate, 100_000_000),
            maxBufferLength: 30,
            maxMaxBufferLength: 60,
            maxBufferSize: 120 * 1000 * 1000,
            backBufferLength: 30,
            startFragPrefetch: true,
            enableWebVTT: false,
            enableIMSC1: false,
            enableCEA708Captions: false,
            renderTextTracksNatively: false
          });
          hlsRef.current = hls;
          hls.subtitleDisplay = false;
          hls.subtitleTrack = -1;
          const suppressHlsNativeSubtitles = () => {
            if (hls.subtitleDisplay) hls.subtitleDisplay = false;
            if (hls.subtitleTrack !== -1) hls.subtitleTrack = -1;
          };
          hls.on(HlsMod.Events.SUBTITLE_TRACKS_UPDATED, suppressHlsNativeSubtitles);
          hls.on(HlsMod.Events.SUBTITLE_TRACK_SWITCH, suppressHlsNativeSubtitles);
          hls.on(HlsMod.Events.FRAG_LOADED, () => {
            hlsNetworkRecoverAttemptsRef.current = 0;
          });
          if (HlsMod.Events.MANIFEST_PARSED) {
            hls.on(HlsMod.Events.MANIFEST_PARSED, () => {
              if (!disposed && !usePlaybackStore.getState().paused) {
                void video.play().catch(() => {});
              }
            });
          }
          hls.attachMedia(video);
          hls.loadSource(streamUrl);

          hls.on(HlsMod.Events.ERROR, (_evt, data) => {
            if (!data.fatal) return;
            if (data.response?.code === 401) {
              const auth = useAuthStore.getState();
              reportUnauthorizedSession(
                auth.getActiveServer()?.url ?? '',
                auth.getActiveSession()?.accessToken
              );
              usePlaybackStore.setState({
                error: 'Your Jellyfin session expired. Sign in again to continue.',
                paused: true,
                buffering: false
              });
              return;
            }
            if (
              data.type === HlsMod.ErrorTypes.NETWORK_ERROR &&
              hlsNetworkRecoverAttemptsRef.current < 2
            ) {
              hlsNetworkRecoverAttemptsRef.current += 1;
              usePlaybackStore.setState({ buffering: true });
              hls.startLoad();
              return;
            }
            if (data.type === HlsMod.ErrorTypes.MEDIA_ERROR && !hlsMediaRecoverAttemptedRef.current) {
              hlsMediaRecoverAttemptedRef.current = true;
              hls.recoverMediaError();
              return;
            }
            usePlaybackStore.setState({
              error:
                data.type === HlsMod.ErrorTypes.NETWORK_ERROR
                  ? 'The video stream could not be loaded. Check your connection and try again.'
                  : 'This browser could not decode the video. Try compatibility mode.',
              paused: true,
              buffering: false
            });
          });
          return;
        }
      }

      video.src = streamUrl;
      if (!usePlaybackStore.getState().paused) {
        void video.play().catch(() => {});
      }
    };

    void attach().catch(() => {
      if (!disposed)
        usePlaybackStore.setState({
          error: 'The video player could not attach this stream. Try compatibility mode.',
          paused: true,
          buffering: false
        });
    });

    return () => {
      disposed = true;
      cleanupHls();
    };
  }, [streamUrl, mediaSource?.TranscodingSubProtocol]);

  const activeSubtitleTrack = useMemo(
    () =>
      activeSubtitleIndex !== null
        ? (externalSubtitles.find((t) => t.index === activeSubtitleIndex) ?? null)
        : null,
    [externalSubtitles, activeSubtitleIndex]
  );

  const isGraphicalSubtitle =
    activeSubtitleTrack?.codec === 'ass' ||
    activeSubtitleTrack?.codec === 'ssa' ||
    activeSubtitleTrack?.codec === 'pgs';

  const customCaptionsActive =
    !iosNativeFullscreen && activeSubtitleIndex !== null && !isGraphicalSubtitle;

  // Manage ASS / PGS graphical subtitle renderers cleanly without stale DOM overlays
  useEffect(() => {
    const video = videoRef.current;
    const overlay = assOverlayRef.current;
    if (!video) return;

    assRef.current?.destroy();
    assRef.current = null;
    pgsRef.current?.dispose();
    pgsRef.current = null;
    overlay?.replaceChildren();

    if (activeSubtitleIndex === null || !activeSubtitleTrack || !isGraphicalSubtitle) {
      return;
    }

    const selected = activeSubtitleTrack;
    let cancelled = false;
    const controller = new AbortController();

    const applyTrack = async () => {
      if (selected.codec === 'ass' || selected.codec === 'ssa') {
        try {
          const res = await fetch(selected.url, { signal: controller.signal });
          if (!res.ok) return;
          const text = await res.text();
          if (cancelled || !videoRef.current || !overlay) return;
          const AssMod = (await import('assjs')).default;
          if (cancelled || !videoRef.current || !overlay) return;

          overlay.replaceChildren();
          const assInstance = new AssMod(text, videoRef.current, {
            container: overlay
          });
          assRef.current = assInstance;
          // Apply timing offset immediately (also triggers assjs's internal seek for the current frame)
          assInstance.delay = subtitleTimingOffsetRef.current;
          // Start assjs's frame loop immediately when enabled mid-playback without requiring pause/seek
          if (!videoRef.current.paused && !videoRef.current.ended) {
            videoRef.current.dispatchEvent(new Event('playing'));
          }
        } catch {
          // Graceful fallback if ASS file fails to load.
        }
      } else if (selected.codec === 'pgs') {
        try {
          const { PgsRenderer: PgsClass } = await import('libpgs');
          if (cancelled || !videoRef.current) return;

          pgsRef.current = new PgsClass({
            video: videoRef.current,
            subUrl: selected.url,
            workerUrl: '/workers/libpgs.worker.js'
          });
        } catch {
          // Graceful fallback if PGS worker fails to load.
        }
      }
    };

    void applyTrack();

    return () => {
      cancelled = true;
      controller.abort();
      assRef.current?.destroy();
      assRef.current = null;
      pgsRef.current?.dispose();
      pgsRef.current = null;
      overlay?.replaceChildren();
    };
  }, [activeSubtitleIndex, activeSubtitleTrack, isGraphicalSubtitle]);

  useEffect(() => {
    subtitleTimingOffsetRef.current = subtitleTimingOffsetSec;
    if (assRef.current) {
      assRef.current.delay = subtitleTimingOffsetSec;
    }
  }, [subtitleTimingOffsetSec]);

  // Keep TextTrack.mode authoritative and prevent browser/HLS/embedded tracks from
  // painting duplicate native captions over Reel Captions.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const selected = externalSubtitles.find((track) => track.index === activeSubtitleIndex);
    if (activeSubtitleIndex !== null && !selected) return;

    const syncTracks = () => {
      const tracks = Array.from(video.textTracks);
      if (activeSubtitleIndex === null || isGraphicalSubtitle) {
        for (const track of tracks) {
          if (track.kind !== 'subtitles' && track.kind !== 'captions') continue;
          if (track.mode !== 'disabled') track.mode = 'disabled';
        }
        return;
      }

      const element = Array.from(video.querySelectorAll<HTMLTrackElement>('track[data-subtitle-index]'))
        .find((track) => Number(track.dataset.subtitleIndex) === activeSubtitleIndex);
      const activeTrack = selected?.codec === 'vtt' ? element?.track : undefined;
      const desiredActiveMode: TextTrackMode = customCaptionsActive ? 'hidden' : 'showing';

      for (const track of tracks) {
        if (track.kind !== 'subtitles' && track.kind !== 'captions') continue;
        const mode: TextTrackMode = track === activeTrack ? desiredActiveMode : 'disabled';
        if (track.mode !== mode) track.mode = mode;
      }
    };

    syncTracks();
    video.addEventListener('loadedmetadata', syncTracks);
    video.addEventListener('canplay', syncTracks);
    video.addEventListener('playing', syncTracks);
    video.addEventListener('seeked', syncTracks);
    video.addEventListener('load', syncTracks, true);
    video.textTracks.addEventListener?.('addtrack', syncTracks);
    video.textTracks.addEventListener?.('change', syncTracks);

    return () => {
      video.removeEventListener('loadedmetadata', syncTracks);
      video.removeEventListener('canplay', syncTracks);
      video.removeEventListener('playing', syncTracks);
      video.removeEventListener('seeked', syncTracks);
      video.removeEventListener('load', syncTracks, true);
      video.textTracks.removeEventListener?.('addtrack', syncTracks);
      video.textTracks.removeEventListener?.('change', syncTracks);
    };
  }, [activeSubtitleIndex, externalSubtitles, streamUrl, customCaptionsActive, isGraphicalSubtitle]);

  // Periodic Jellyfin progress heartbeat every 3.5 seconds while playing
  useEffect(() => {
    if (!streamUrl || paused) return;

    const timer = window.setInterval(() => {
      void reportPlaybackProgress(false);
    }, 3500);

    return () => window.clearInterval(timer);
  }, [streamUrl, paused, reportPlaybackProgress]);

  const togglePlayPause = useCallback(
    (showBadge = false) => {
      const video = videoRef.current;
      if (!video) return;

      if (video.paused) {
        void video.play().catch(() => {});
        if (showBadge) flashFeedback('play', 'Playing');
      } else {
        video.pause();
        if (showBadge) flashFeedback('pause', 'Paused');
      }
      revealHud();
    },
    [flashFeedback, revealHud]
  );

  const commitSeek = useCallback(
    (seconds: number, feedbackKind?: 'rewind' | 'forward', feedbackDeltaSec?: number) => {
      const video = videoRef.current;
      if (!video) return;
      const maxDuration = durationSec || video.duration || 0;
      const clamped = Math.max(0, Math.min(maxDuration, seconds));
      video.currentTime = clamped;
      setScrubPreviewSec(null);
      setTimeState(clamped, maxDuration);
      void reportPlaybackProgress(video.paused);
      const deltaLabel = Math.max(1, Math.round(feedbackDeltaSec ?? 10));
      if (feedbackKind === 'rewind') {
        flashFeedback('rewind', `-${deltaLabel}s`);
      } else if (feedbackKind === 'forward') {
        flashFeedback('forward', `+${deltaLabel}s`);
      }
      revealHud();
    },
    [durationSec, setTimeState, reportPlaybackProgress, flashFeedback, revealHud]
  );

  const handleCycleAspect = useCallback(() => {
    setAspectMode((prev) => {
      const next = cycleAspectMode(prev);
      const option = ASPECT_MODE_OPTIONS.find((o) => o.id === next);
      flashFeedback('aspect', option?.label ?? next);
      return next;
    });
    revealHud();
  }, [flashFeedback, revealHud]);

  const handleMuteToggle = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const isEffectivelyMuted = v.muted || v.volume === 0;
    if (isEffectivelyMuted) {
      v.muted = false;
      if (v.volume === 0) {
        v.volume = lastAudibleVolumeRef.current > 0 ? lastAudibleVolumeRef.current : 0.5;
      }
      setPlaybackFlags({ muted: false, volume: v.volume });
      flashFeedback('volume', `${Math.round(v.volume * 100)}%`);
    } else {
      lastAudibleVolumeRef.current = v.volume;
      v.muted = true;
      setPlaybackFlags({ muted: true });
      flashFeedback('mute', 'Muted');
    }
    revealHud();
  }, [setPlaybackFlags, flashFeedback, revealHud]);

  const handleVolumeChange = useCallback(
    (nextVol: number) => {
      const v = videoRef.current;
      const clamped = Math.round(Math.max(0, Math.min(1, nextVol)) * 100) / 100;
      if (clamped > 0) {
        lastAudibleVolumeRef.current = clamped;
      }
      if (v) {
        v.volume = clamped;
        v.muted = clamped === 0;
      }
      setPlaybackFlags({ volume: clamped, muted: clamped === 0 });
      flashFeedback(
        clamped === 0 ? 'mute' : 'volume',
        clamped === 0 ? 'Muted' : `${Math.round(clamped * 100)}%`
      );
      revealHud();
    },
    [setPlaybackFlags, flashFeedback, revealHud]
  );

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const el = containerRef.current as
      | (HTMLDivElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        })
      | null;
    const video = videoRef.current as
      | (HTMLVideoElement & {
          webkitEnterFullscreen?: () => void;
          webkitExitFullscreen?: () => void;
        })
      | null;

    if (!el) return;

    const currentFs = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;

    try {
      if (!currentFs && !isFullscreen) {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        } else if (video?.webkitEnterFullscreen) {
          video.webkitEnterFullscreen();
          setIsFullscreen(true);
        }

        if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
          try {
            const orientation = screen.orientation as {
              lock?: (mode: string) => Promise<void>;
            };
            await orientation?.lock?.('landscape');
          } catch {
            // Browser/device does not permit orientation lock outside installed PWA/fullscreen.
          }
        }
      } else {
        if (doc.exitFullscreen && doc.fullscreenElement) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen && doc.webkitFullscreenElement) {
          await doc.webkitExitFullscreen();
        } else if (video?.webkitExitFullscreen) {
          video.webkitExitFullscreen();
          setIsFullscreen(false);
        }
        try {
          screen.orientation?.unlock?.();
        } catch {
          // Non-fatal.
        }
      }
    } catch {
      // Non-fatal if fullscreen rejected by browser policy.
    }
    revealHud();
  }, [isFullscreen, revealHud]);

  const togglePiP = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !('pictureInPictureEnabled' in document)) return;

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture?.();
      }
    } catch {
      // Ignore PiP rejection gracefully.
    }
    revealHud();
  }, [revealHud]);

  // Wire OS / Hardware MediaSession controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const ms = navigator.mediaSession;
    const safeBind = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions cleanly.
      }
    };

    safeBind('play', () => togglePlayPause(false));
    safeBind('pause', () => togglePlayPause(false));
    safeBind('seekbackward', () => commitSeek(currentTimeRef.current - 10, 'rewind'));
    safeBind('seekforward', () => commitSeek(currentTimeRef.current + 10, 'forward'));
    safeBind('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        commitSeek(details.seekTime);
      }
    });
    safeBind('nexttrack', queue[queueIndex + 1] ? () => void playNextInQueue() : null);
    safeBind('previoustrack', queue[queueIndex - 1] ? () => void playPreviousInQueue() : null);

    return () => {
      safeBind('play', null);
      safeBind('pause', null);
      safeBind('seekbackward', null);
      safeBind('seekforward', null);
      safeBind('seekto', null);
      safeBind('nexttrack', null);
      safeBind('previoustrack', null);
    };
  }, [togglePlayPause, commitSeek, queue, queueIndex, playNextInQueue, playPreviousInQueue]);

  // Active MediaSegment (Intro/Outro/Recap/Preview)
  const activeSegment = useMemo(() => {
    if (introSkipMode === 'off') return null;

    return (
      segments.find((seg) => {
        const start = ticksToSeconds(seg.StartTicks);
        const end = ticksToSeconds(seg.EndTicks);
        return end > start && currentTimeSec >= start && currentTimeSec < end - 0.6;
      }) ?? null
    );
  }, [segments, currentTimeSec, introSkipMode]);

  useEffect(() => {
    activeSegmentRef.current = activeSegment;
  }, [activeSegment]);

  const endCreditsWindow = useMemo(
    () => resolveEndCreditsWindow({ durationSec, segments, chapters }),
    [durationSec, segments, chapters]
  );

  // Show Up Next overlay during end credits (Outro segment, credits chapter, or final 30s fallback)
  const inUpNextWindow =
    Boolean(endCreditsWindow) &&
    currentTimeSec >= endCreditsWindow!.startSec &&
    (endCreditsWindow!.source !== 'duration_fallback' || currentTimeSec > 10);

  const showUpNext =
    Boolean(nextEpisode) && !upNextDismissed && !loading && !error && inUpNextWindow;

  useEffect(() => {
    if (
      introSkipMode === 'auto' &&
      activeSegment?.Id &&
      lastAutoSkippedIdRef.current !== activeSegment.Id
    ) {
      const seg = activeSegment;
      const timer = window.setTimeout(() => {
        if (lastAutoSkippedIdRef.current === seg.Id) return;
        lastAutoSkippedIdRef.current = seg.Id ?? null;
        if (
          endCreditsWindow?.source === 'outro_segment' &&
          endCreditsWindow.segmentId === seg.Id &&
          autoPlayNext &&
          nextEpisode &&
          !upNextDismissed
        ) {
          playNextInQueue({ markCurrentComplete: true });
          return;
        }
        commitSeek(ticksToSeconds(seg.EndTicks));
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [
    introSkipMode,
    activeSegment,
    commitSeek,
    endCreditsWindow,
    autoPlayNext,
    nextEpisode,
    upNextDismissed,
    playNextInQueue
  ]);

  const countdownReady = showUpNext && autoPlayNext && Boolean(nextEpisode);

  // Initialize / clear the Up Next countdown when entering or leaving the credits window.
  useEffect(() => {
    if (!countdownReady) {
      upNextCountdownRef.current = null;
      const clearTimer = window.setTimeout(() => {
        setUpNextCountdownSec((prev) => (prev === null ? null : null));
      }, 0);
      return () => window.clearTimeout(clearTimer);
    }

    const remaining = Math.max(0, durationSec - currentTimeRef.current);
    const initial =
      remaining > 0
        ? Math.min(UP_NEXT_COUNTDOWN_SECONDS, Math.max(1, Math.ceil(remaining)))
        : UP_NEXT_COUNTDOWN_SECONDS;
    const initTimer = window.setTimeout(() => {
      if (upNextCountdownRef.current !== null) return;
      upNextCountdownRef.current = initial;
      setUpNextCountdownSec(initial);
    }, 0);
    return () => window.clearTimeout(initTimer);
  }, [countdownReady, durationSec]);

  // Run one continuous 1-second interval while actively playing in the credits window.
  useEffect(() => {
    if (!countdownReady || paused || buffering || scrubPreviewSec !== null) {
      return;
    }

    const tick = window.setInterval(() => {
      const current = upNextCountdownRef.current;
      if (current === null) return;
      if (current <= 1) {
        upNextCountdownRef.current = 0;
        setUpNextCountdownSec(0);
        playNextInQueue({ markCurrentComplete: true });
        return;
      }
      const next = current - 1;
      upNextCountdownRef.current = next;
      setUpNextCountdownSec(next);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [countdownReady, paused, buffering, scrubPreviewSec, playNextInQueue]);

  const exitPlayer = useCallback(async () => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      try {
        await doc.exitFullscreen?.();
      } catch {
        // Proceed with back navigation cleanly.
      }
    }
    const currentId = usePlaybackStore.getState().item?.Id ?? itemId;
    void stopPlayback(false);
    if (useNavStateStore.getState().playerEnteredFromApp) router.back();
    else router.replace(`/item/${encodeURIComponent(currentId)}`);
  }, [stopPlayback, router, itemId]);

  // Full desktop keyboard + TV remote shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        target?.isContentEditable ||
        target?.closest('[role=dialog], [role=listbox], [role=combobox]') ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      const inMenuOrSlider = openMenu !== null || target?.getAttribute('role') === 'slider';

      if (event.key === ' ' || key === 'k' || event.key === 'MediaPlayPause') {
        if (target?.tagName === 'BUTTON' && event.key === ' ') {
          return;
        }
        event.preventDefault();
        togglePlayPause(true);
      } else if (
        (event.key === 'ArrowLeft' && !inMenuOrSlider) ||
        key === 'j' ||
        event.key === 'MediaRewind'
      ) {
        event.preventDefault();
        const seekStep = event.shiftKey ? 30 : 10;
        commitSeek(currentTimeRef.current - seekStep, 'rewind', seekStep);
      } else if (
        (event.key === 'ArrowRight' && !inMenuOrSlider) ||
        key === 'l' ||
        event.key === 'MediaFastForward'
      ) {
        event.preventDefault();
        const seekStep = event.shiftKey ? 30 : 10;
        commitSeek(currentTimeRef.current + seekStep, 'forward', seekStep);
      } else if (event.key === 'ArrowUp' && !inMenuOrSlider) {
        event.preventDefault();
        handleVolumeChange(volumeRef.current + 0.1);
      } else if (event.key === 'ArrowDown' && !inMenuOrSlider) {
        event.preventDefault();
        handleVolumeChange(volumeRef.current - 0.1);
      } else if (key === 'm') {
        event.preventDefault();
        handleMuteToggle();
      } else if (key === 'f') {
        event.preventDefault();
        void toggleFullscreen();
      } else if (key === 'z') {
        event.preventDefault();
        handleCycleAspect();
      } else if (key === 's' && activeSegmentRef.current) {
        event.preventDefault();
        commitSeek(ticksToSeconds(activeSegmentRef.current.EndTicks));
      } else if (key === 'c') {
        event.preventDefault();
        if (activeSubtitleIndex !== null) {
          void switchSubtitleTrack(null);
        } else {
          const fallbackTrack =
            (lastSubtitleIndexRef.current !== null
              ? externalSubtitles.find((track) => track.index === lastSubtitleIndexRef.current)
              : undefined) ?? externalSubtitles[0];
          if (fallbackTrack) {
            void switchSubtitleTrack(fallbackTrack.index);
          }
        }
      } else if ((event.shiftKey && key === 'n') || event.key === 'MediaTrackNext') {
        if (nextEpisode) {
          event.preventDefault();
          void playNextInQueue();
        }
      } else if ((event.shiftKey && key === 'p') || event.key === 'MediaTrackPrevious') {
        if (queue[queueIndex - 1]) {
          event.preventDefault();
          void playPreviousInQueue();
        }
      } else if (
        /^[0-9]$/.test(key) &&
        durationRef.current > 0 &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        event.preventDefault();
        const pct = Number.parseInt(key, 10) / 10;
        commitSeek(durationRef.current * pct);
      } else if (event.key === 'Escape') {
        if (openMenu !== null) {
          setOpenMenu(null);
        } else if (document.fullscreenElement) {
          void toggleFullscreen();
        } else {
          void exitPlayer();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    openMenu,
    togglePlayPause,
    commitSeek,
    handleVolumeChange,
    handleMuteToggle,
    toggleFullscreen,
    handleCycleAspect,
    activeSubtitleIndex,
    externalSubtitles,
    switchSubtitleTrack,
    nextEpisode,
    playNextInQueue,
    queue,
    queueIndex,
    playPreviousInQueue,
    exitPlayer
  ]);

  const handleStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (openMenu !== null) {
      setOpenMenu(null);
      return;
    }

    if (event.pointerType === 'mouse') {
      if (event.button !== 0) return;

      if (event.detail >= 2) {
        if (clickTimerRef.current !== null) {
          window.clearTimeout(clickTimerRef.current);
          clickTimerRef.current = null;
        }
        void toggleFullscreen();
        return;
      }

      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
      clickTimerRef.current = window.setTimeout(() => {
        clickTimerRef.current = null;
        togglePlayPause(true);
      }, 190);
      return;
    }

    // Touch single tap toggles HUD; double tap left/right seeks ±10s
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / Math.max(rect.width, 1);
    const zone: 'left' | 'center' | 'right' =
      relX < 0.35 ? 'left' : relX > 0.65 ? 'right' : 'center';
    const now = Date.now();
    const prev = lastTouchTapRef.current;

    if (zone !== 'center' && prev.zone === zone && now - prev.time < 290) {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      lastTouchTapRef.current = { time: 0, zone: 'center' };
      commitSeek(
        currentTimeSec + (zone === 'left' ? -10 : 10),
        zone === 'left' ? 'rewind' : 'forward'
      );
      return;
    }

    lastTouchTapRef.current = { time: now, zone };
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      setHudVisible((prevVisible) => {
        const next = !prevVisible;
        if (next) scheduleHideHud();
        return next;
      });
    }, 260);
  };

  const displayTimeSec = scrubPreviewSec ?? currentTimeSec;
  const remainingSec = Math.max(0, durationSec - displayTimeSec);
  const endsAtLabel = formatEndsAt(secondsToTicks(durationSec), secondsToTicks(displayTimeSec));
  const aspectMeta = ASPECT_MODE_OPTIONS.find((opt) => opt.id === aspectMode);

  const initialBackdropItem = queryClient?.getQueryData<BaseItemDto>(
    mediaDetailKeys.item(authServer?.url, authSession?.user.Id, itemId)
  );
  const backdropInfo = getItemImageUrl(
    authServer?.url,
    authSession?.accessToken,
    item?.Id === itemId ? item : initialBackdropItem ?? item,
    ImageType.Backdrop,
    { maxWidth: 480 }
  );

  const nativeFallbackStyle = useMemo(
    () => resolveCaptionVisualStyle(captionAppearance),
    [captionAppearance]
  );

  const cueStyleVars = {
    '--reel-cue-color': nativeFallbackStyle.colorHex,
    '--reel-cue-weight': String(nativeFallbackStyle.fontWeight),
    '--obsidian-cue-size': `${Math.round(subtitleScale * 100)}%`,
    '--obsidian-cue-bg': nativeFallbackStyle.backgroundColor,
    '--obsidian-cue-shadow': nativeFallbackStyle.textShadow
  } as CSSProperties;

  const isHudActuallyVisible =
    hudVisible ||
    paused ||
    loading ||
    Boolean(error) ||
    openMenu !== null ||
    scrubPreviewSec !== null ||
    hudFocused ||
    hudHovered;

  return (
    <div
      ref={setRootRef}
      data-slot="obsidian-player-root"
      onMouseMove={revealHud}
      onTouchStart={revealHud}
      className={cn(
        'obsidian-player-root fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] items-center justify-center overflow-hidden bg-black text-text-primary overscroll-none select-none',
        !isHudActuallyVisible && 'cursor-none'
      )}
    >
      {/* Core Full-Bleed Video Stage */}
      <div
        ref={stageRef}
        className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black"
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          preload="auto"
          crossOrigin="anonymous"
          data-reel-captions-custom={customCaptionsActive ? 'true' : 'false'}
          style={cueStyleVars}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setVideoDimensions({ width: v.videoWidth, height: v.videoHeight });
            }
            const store = usePlaybackStore.getState();
            applyMediaElementPreferences(v, {
              playbackRate: store.playbackRate,
              volume: store.volume,
              muted: store.muted
            });
            const initialSec = store.currentTimeSec;
            if (
              initialSec > 1 &&
              Number.isFinite(v.duration) &&
              initialSec < v.duration - 2 &&
              Math.abs(v.currentTime - initialSec) > 1.5
            ) {
              v.currentTime = initialSec;
            }
            setTimeState(v.currentTime, v.duration || durationSec);
            lastMediaTimeRef.current = v.currentTime;
            if (!store.paused && v.paused) {
              void v.play().catch(() => {});
            }
          }}
          onVolumeChange={(e) => {
            if (syncingMediaPrefsRef.current) return;
            const v = e.currentTarget;
            const store = usePlaybackStore.getState();
            const roundedVol = Math.round(Math.max(0, Math.min(1, v.volume)) * 100) / 100;
            const nextMuted = v.muted || roundedVol === 0;
            if (roundedVol > 0) {
              lastAudibleVolumeRef.current = roundedVol;
            }
            if (Math.abs(roundedVol - store.volume) > 0.005 || nextMuted !== store.muted) {
              setPlaybackFlags({ volume: roundedVol, muted: nextMuted });
            }
          }}
          onResize={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setVideoDimensions({ width: v.videoWidth, height: v.videoHeight });
            }
          }}
          onProgress={(e) => {
            const v = e.currentTarget;
            const nextRanges: BufferedRange[] = [];
            for (let i = 0; i < v.buffered.length; i += 1) {
              nextRanges.push({ start: v.buffered.start(i), end: v.buffered.end(i) });
            }
            setBufferedRanges(nextRanges);
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            // Some browsers resume advancing without a matching `playing`
            // event after a seek or short wait. Real progress wins over it.
            if (v.currentTime > lastMediaTimeRef.current + 0.001 && !v.seeking && !v.paused &&
                usePlaybackStore.getState().buffering) {
              setPlaybackFlags({ buffering: false });
            }
            lastMediaTimeRef.current = v.currentTime;
            const nowMs = Date.now();
            const minIntervalMs = isHudActuallyVisible ? 250 : 1000;
            const jumped = Math.abs(v.currentTime - currentTimeRef.current) > 2;
            const nearEnd =
              Number.isFinite(v.duration) && v.duration > 0 && v.duration - v.currentTime <= 2;
            if (jumped || nearEnd || nowMs - lastTimeCommitRef.current >= minIntervalMs) {
              lastTimeCommitRef.current = nowMs;
              currentTimeRef.current = v.currentTime;
              setTimeState(v.currentTime, v.duration || durationSec);
            }
          }}
          onPlay={(e) => {
            lastMediaTimeRef.current = e.currentTarget.currentTime;
            setPlaybackFlags({ paused: false, buffering: false });
            void reportPlaybackProgress(false);
          }}
          onPause={() => {
            setPlaybackFlags({ paused: true, buffering: false });
            void reportPlaybackProgress(true);
            setHudVisible(true);
          }}
          onWaiting={(e) => {
            const v = e.currentTarget;
            setPlaybackFlags({ buffering: !v.paused && !v.ended && v.readyState < HTMLMediaElement.HAVE_FUTURE_DATA });
          }}
          onCanPlay={(e) => {
            const v = e.currentTarget;
            if (!v.seeking && v.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) setPlaybackFlags({ buffering: false });
          }}
          onSeeking={(e) => { lastMediaTimeRef.current = e.currentTarget.currentTime; }}
          onSeeked={(e) => {
            const v = e.currentTarget;
            lastMediaTimeRef.current = v.currentTime;
            currentTimeRef.current = v.currentTime;
            lastTimeCommitRef.current = Date.now();
            setTimeState(v.currentTime, v.duration || durationSec);
            if (v.paused || v.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) setPlaybackFlags({ buffering: false });
          }}
          onPlaying={() => setPlaybackFlags({ buffering: false })}
          onEnded={(e) => {
            const v = e.currentTarget;
            const store = usePlaybackStore.getState();
            const endSec =
              Number.isFinite(v.duration) && v.duration > 0
                ? v.duration
                : Math.max(v.currentTime || 0, store.durationSec || 0);
            if (endSec > 0) {
              lastMediaTimeRef.current = endSec;
              currentTimeRef.current = endSec;
              lastTimeCommitRef.current = Date.now();
              setTimeState(endSec, endSec);
            }
            setPlaybackFlags({ paused: true, buffering: false });
            if (autoPlayNext && nextEpisode) {
              playNextInQueue({ markCurrentComplete: true });
            } else {
              void reportPlaybackProgress(true);
            }
          }}
          onError={(e) => {
            const v = e.currentTarget;
            const store = usePlaybackStore.getState();
            const currentSource = store.mediaSource;
            const resolvedSourceId = currentSource?.Id ?? mediaSourceId;
            const resumeTicks = secondsToTicks(v.currentTime || store.currentTimeSec);

            if (
              fallbackStageRef.current === 0 &&
              store.playMethod === PlayMethod.DirectPlay &&
              !store.forceTranscode &&
              (currentSource?.SupportsDirectStream || currentSource?.SupportsTranscoding)
            ) {
              fallbackStageRef.current = 1;
              void startPlayback(store.item?.Id ?? itemId, {
                mediaSourceId: resolvedSourceId,
                disableDirectPlay: true,
                forceTranscode: false,
                audioStreamIndex: store.activeAudioIndex ?? undefined,
                subtitleStreamIndex: store.activeSubtitleIndex,
                startTicks: resumeTicks,
                queue: store.queue
              });
            } else if (
              fallbackStageRef.current < 2 &&
              currentSource?.SupportsTranscoding &&
              !store.forceTranscode
            ) {
              fallbackStageRef.current = 2;
              void startPlayback(store.item?.Id ?? itemId, {
                mediaSourceId: resolvedSourceId,
                forceTranscode: true,
                audioStreamIndex: store.activeAudioIndex ?? undefined,
                subtitleStreamIndex: store.activeSubtitleIndex,
                startTicks: resumeTicks,
                queue: store.queue
              });
            } else {
              usePlaybackStore.setState({
                error:
                  'This browser could not decode the video. Try compatibility mode or another browser.',
                paused: true,
                buffering: false
              });
            }
          }}
          className={cn(
            'obsidian-video h-full w-full transition-transform duration-300 ease-out',
            getVideoObjectClass(aspectMode)
          )}
        >
          {externalSubtitles
            .filter((t) => t.codec === 'vtt')
            .map((track) => (
              <track
                key={track.index}
                data-subtitle-index={track.index}
                kind="subtitles"
                src={track.url}
                srcLang={track.language}
                label={track.label}
              />
            ))}
        </video>

        {/* Reel Captions Overlay (WebVTT, SRT, Embedded Text Tracks) */}
        <ReelCaptionStage
          videoRef={videoRef}
          stageRef={stageRef}
          activeTrack={activeSubtitleTrack}
          videoDimensions={videoDimensions ?? { width: 0, height: 0 }}
          aspectMode={aspectMode}
          isFullscreen={isFullscreen}
          isHudVisible={isHudActuallyVisible}
          hudBottomClearancePx={hudBottomClearancePx}
          appearance={captionAppearance}
          enabled={customCaptionsActive}
        />

        {/* ASS / PGS Canvas Overlay */}
        <div
          ref={assOverlayRef}
          data-slot="player-subtitles"
          className="obsidian-subtitle-overlay pointer-events-none absolute inset-0 z-10"
          style={{
            fontSize: `${Math.round(subtitleScale * 100)}%`,
            textShadow: subtitleBackdrop === 'outline' ? '0 2px 4px rgba(0,0,0,0.95)' : undefined
          }}
        />
      </div>

      {/* Dedicated Gesture Layer (Mouse Click/Double-Click & Touch Tap/Double-Tap) */}
      <div
        aria-hidden="true"
        onPointerUp={handleStagePointerUp}
        className="absolute inset-0 z-10 touch-none"
      />

      {/* Ambient Backdrop during Initial Stream Preparation */}
      {(loading || (!item && !error)) && backdropInfo.url ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[15] bg-black">
          <img
            src={backdropInfo.url}
            alt=""
            className="h-full w-full object-cover opacity-35 blur-xl scale-105"
          />
        </div>
      ) : null}

      {/* Reel Cinema Buffering & Initial Stream Loader */}
      <ReelBufferingIndicator
        surface="video-initial"
        active={loading && !error}
        delayMs={120}
        label="Preparing stream…"
        dataTestId="video-initial-loader"
      />
      <ReelBufferingIndicator
        surface="video-buffering"
        active={!loading && buffering && !paused && !error}
        delayMs={350}
        label="Buffering…"
        dataTestId="video-buffering-indicator"
      />

      {/* Center Action Feedback Pill / Ripple */}
      <AnimatePresence>
        {actionFeedback && !loading && !buffering ? (
          <motion.div
            key={actionFeedback.id}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14, ease: 'easeOut' } }}
            transition={{ type: 'spring', stiffness: 480, damping: 32 }}
            aria-hidden="true"
            className="pointer-events-none fixed left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2"
          >
            <div className="obsidian-glass-prominent flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-text-primary ring-1 ring-white/15 shadow-2xl">
              {actionFeedback.kind === 'play' ? (
                <Play className="size-4 text-accent" fill="currentColor" />
              ) : null}
              {actionFeedback.kind === 'pause' ? (
                <Pause className="size-4 text-accent" fill="currentColor" />
              ) : null}
              {actionFeedback.kind === 'rewind' ? (
                <RotateCcw className="size-4 text-accent" />
              ) : null}
              {actionFeedback.kind === 'forward' ? (
                <RotateCw className="size-4 text-accent" />
              ) : null}
              {actionFeedback.kind === 'mute' ? <VolumeX className="size-4 text-error" /> : null}
              {actionFeedback.kind === 'volume' ? <Volume2 className="size-4 text-accent" /> : null}
              {actionFeedback.kind === 'aspect' ? (
                <Maximize2 className="size-4 text-accent" />
              ) : null}
              {actionFeedback.kind === 'quality' || actionFeedback.kind === 'speed' ? (
                <Gauge className="size-4 text-accent" />
              ) : null}
              <span>{actionFeedback.label}</span>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Actionable Playback Error Banner */}
      {error ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/82 p-6">
          <div
            role="alert"
            className="obsidian-glass-prominent max-w-md rounded-[var(--radius-dialog)] p-6 text-center ring-1 ring-white/15"
          >
            <h1 className="text-lg font-semibold text-text-primary">Playback interrupted</h1>
            <p className="mt-2 text-sm text-text-secondary text-pretty">{error}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button
                onClick={() => {
                  const store = usePlaybackStore.getState();
                  fallbackStageRef.current = store.forceTranscode ? 2 : 0;
                  void startPlayback(store.item?.Id ?? itemId, {
                    forceTranscode: store.forceTranscode,
                    mediaSourceId: store.mediaSource?.Id ?? mediaSourceId,
                    startTicks: secondsToTicks(videoRef.current?.currentTime || store.currentTimeSec),
                    audioStreamIndex: store.activeAudioIndex ?? undefined,
                    subtitleStreamIndex: store.activeSubtitleIndex,
                    queue: store.queue
                  });
                }}
              >
                Retry playback
              </Button>
              {!forceTranscode ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    const store = usePlaybackStore.getState();
                    fallbackStageRef.current = 2;
                    void startPlayback(store.item?.Id ?? itemId, {
                      forceTranscode: true,
                      mediaSourceId: store.mediaSource?.Id ?? mediaSourceId,
                      startTicks: secondsToTicks(videoRef.current?.currentTime || store.currentTimeSec),
                      audioStreamIndex: store.activeAudioIndex ?? undefined,
                      subtitleStreamIndex: store.activeSubtitleIndex,
                      queue: store.queue
                    });
                  }}
                >
                  Switch to compatibility mode
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => void exitPlayer()}>
                Back
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Floating Skip Intro / Credits Pill */}
      <AnimatePresence initial={false}>
        {activeSegment &&
        introSkipMode === 'button' &&
        !(
          showUpNext &&
          endCreditsWindow?.source === 'outro_segment' &&
          endCreditsWindow.segmentId === activeSegment.Id
        ) ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6, transition: { duration: 0.12, ease: 'easeOut' } }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="absolute bottom-36 sm:bottom-40 right-[max(1rem,env(safe-area-inset-right))] sm:right-[max(2rem,env(safe-area-inset-right))] z-30"
          >
            <Button
              variant="glass"
              size="lg"
              onClick={() => commitSeek(ticksToSeconds(activeSegment.EndTicks))}
              className="rounded-full border-white/25 bg-surface/92 text-text-primary shadow-[var(--shadow-obsidian-focus)] hover:border-accent/60"
            >
              <SkipForward className="size-4 text-accent" aria-hidden="true" />
              <span>{getSegmentButtonLabel(activeSegment.Type)}</span>
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Up Next Episode Card with restrained BorderBeam */}
      <AnimatePresence>
        {showUpNext && nextEpisode ? (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10, transition: { duration: 0.12, ease: 'easeOut' } }}
            className="absolute bottom-36 sm:bottom-40 right-[max(1rem,env(safe-area-inset-right))] sm:right-[max(2rem,env(safe-area-inset-right))] z-30 w-80 max-w-[calc(100%-2rem)]"
          >
            <LiquidGlassSurface
              tier="prominent"
              glassQuality={glassQuality}
              className="rounded-[var(--radius-panel)] p-4 ring-1 ring-white/15"
            >
              <BorderBeam />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.06em] text-accent">
                    {autoPlayNext && upNextCountdownSec !== null
                      ? paused || buffering || scrubPreviewSec !== null
                        ? `Up next · Paused (${upNextCountdownSec}s)`
                        : `Up next · Playing in ${upNextCountdownSec}s`
                      : 'Up next'}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-text-primary">
                    {typeof nextEpisode.IndexNumber === 'number'
                      ? `${nextEpisode.IndexNumber}. `
                      : ''}
                    {nextEpisode.Name}
                  </p>
                </div>
                <Button
                  variant="bare"
                  size="custom"
                  type="button"
                  onClick={() => setDismissedUpNextItemId(itemId)}
                  className="text-xs text-text-muted hover:text-text-primary cursor-pointer"
                >
                  {autoPlayNext ? 'Watch credits' : 'Hide'}
                </Button>
              </div>
              {autoPlayNext && upNextCountdownSec !== null ? (
                <div
                  aria-hidden="true"
                  className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/12"
                >
                  <div
                    className="h-full bg-accent transition-[width] duration-1000 ease-linear"
                    style={{
                      width: `${Math.round(
                        ((UP_NEXT_COUNTDOWN_SECONDS - upNextCountdownSec) /
                          UP_NEXT_COUNTDOWN_SECONDS) *
                          100
                      )}%`
                    }}
                  />
                </div>
              ) : null}
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  onClick={() => playNextInQueue({ markCurrentComplete: true })}
                  className="flex-1"
                >
                  <Play className="size-3.5" fill="currentColor" aria-hidden="true" />
                  <span>{autoPlayNext ? 'Play now' : 'Play next'}</span>
                </Button>
              </div>
            </LiquidGlassSurface>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Auto-hiding Apple TV + Netflix Cinema HUD */}
          <motion.div
            data-slot="player-hud"
            data-visible={isHudActuallyVisible}
            aria-hidden={!isHudActuallyVisible}
            inert={!isHudActuallyVisible}
            initial={false}
            animate={{ opacity: isHudActuallyVisible ? 1 : 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onFocusCapture={() => {
              setHudFocused(true);
              clearHideHudTimer();
            }}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setHudFocused(false);
              }
            }}
            className={cn('pointer-events-none absolute inset-0 z-20 flex flex-col justify-between', !isHudActuallyVisible && '[&_*]:!pointer-events-none')}
          >
            {/* Top Cinema Scrim & Header Bar */}
            <div className="bg-gradient-to-b from-black/82 via-black/38 to-transparent px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-10 sm:px-6 lg:px-10">
              <LiquidGlassSurface
                tier="medium"
                glassQuality={glassQuality}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setHudHovered(true);
                }}
                onPointerLeave={() => setHudHovered(false)}
                className="pointer-events-auto mx-auto w-full max-w-6xl rounded-full px-3 py-1.5 sm:px-4 sm:py-2 ring-1 ring-white/10"
              >
                <div ref={topDockContentRef} className="flex w-full items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      aria-label="Back to details"
                      onClick={() => void exitPlayer()}
                      className="shrink-0 bg-white/10 text-text-primary hover:bg-white/18"
                    >
                      <ArrowLeft className="size-4" aria-hidden="true" />
                    </Button>
                    <div className="min-w-0">
                      <h1 className="truncate text-sm sm:text-base font-semibold text-text-primary">
                        {item?.Name ?? 'Loading…'}
                      </h1>
                      <p className="truncate text-[11px] sm:text-xs text-text-secondary">
                        {[
                          item?.SeriesName,
                          typeof item?.ParentIndexNumber === 'number' &&
                          typeof item?.IndexNumber === 'number'
                            ? `S${item.ParentIndexNumber} · E${item.IndexNumber}`
                            : null,
                          videoDimensions
                            ? `${videoDimensions.width}×${videoDimensions.height}`
                            : null,
                          mediaSource?.MediaStreams?.find((s) => s.Type === MediaStreamType.Video)
                            ?.Codec?.toUpperCase() ?? null,
                          formatPlayMethodLabel(playMethod)
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>

                  {chapters.length > 0 || queue.length > 1 ? (
                    <PlayerChaptersQueueMenu
                      open={openMenu === 'chapters'}
                      onOpenChange={(open) => setOpenMenu(open ? 'chapters' : null)}
                      portalContainer={portalHost}
                      chapters={chapters}
                      currentTimeSec={displayTimeSec}
                      onSeekTo={(sec) => commitSeek(sec)}
                      queue={queue}
                      queueIndex={queueIndex}
                      onPlayQueueItem={(id) => {
                        const currentId = usePlaybackStore.getState().item?.Id ?? itemId;
                        if (id === currentId) {
                          commitSeek(0);
                          return;
                        }
                        if (autoPlayAdvanceFiredRef.current) return;
                        autoPlayAdvanceFiredRef.current = true;
                        void stopPlayback(false);
                        router.replace(`/watch/${encodeURIComponent(id)}?t=0`, { scroll: false });
                      }}
                    />
                  ) : null}
                </div>
              </LiquidGlassSurface>
            </div>

            {/* Touch Center Transport Cluster (visible cleanly on touch / coarse-pointer viewports) */}
            <div className="pointer-events-none hidden items-center justify-center gap-7 [@media(hover:none)]:flex">
              <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label="Touch rewind 10 seconds"
                onClick={() => commitSeek(currentTimeSec - 10, 'rewind')}
                className="pointer-events-auto obsidian-glass-medium text-text-primary ring-1 ring-white/15"
              >
                <RotateCcw className="size-5" aria-hidden="true" />
              </Button>

              <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label={paused ? 'Touch play' : 'Touch pause'}
                onClick={() => togglePlayPause(true)}
                className="pointer-events-auto obsidian-glass-prominent text-text-primary ring-1 ring-white/25"
              >
                <ContextualIconSwap stateKey={paused ? 'play' : 'pause'}>
                  {paused ? (
                    <Play
                      className="size-7 translate-x-[2px]"
                      fill="currentColor"
                      aria-hidden="true"
                    />
                  ) : (
                    <Pause className="size-7" fill="currentColor" aria-hidden="true" />
                  )}
                </ContextualIconSwap>
              </Button>

              <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label="Touch forward 10 seconds"
                onClick={() => commitSeek(currentTimeSec + 10, 'forward')}
                className="pointer-events-auto obsidian-glass-medium text-text-primary ring-1 ring-white/15"
              >
                <RotateCw className="size-5" aria-hidden="true" />
              </Button>
            </div>

            {/* Bottom Cinema Scrim & Apple TV Control Dock */}
            <div className="bg-gradient-to-t from-black/90 via-black/48 to-transparent px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-10 sm:px-6 lg:px-10">
              <div ref={bottomDockRef} data-slot="player-bottom-dock" className="mx-auto w-full max-w-6xl">
                <LiquidGlassSurface
                  tier="prominent"
                  glassQuality={glassQuality}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') setHudHovered(true);
                  }}
                  onPointerLeave={() => setHudHovered(false)}
                  className="pointer-events-auto w-full rounded-[var(--radius-panel)] px-3.5 py-2.5 sm:px-5 sm:py-3 ring-1 ring-white/12"
                >
                {/* Apple TV Interactive Timeline */}
                <PlayerTimeline
                  portalContainer={portalHost}
                  currentTimeSec={displayTimeSec}
                  durationSec={durationSec}
                  bufferedRanges={bufferedRanges}
                  chapters={chapters}
                  segments={segments}
                  serverUrl={authServer?.url}
                  accessToken={authSession?.accessToken}
                  itemId={item?.Id}
                  onScrubStart={() => setScrubPreviewSec(currentTimeSec)}
                  onScrubPreview={(sec) => setScrubPreviewSec(sec)}
                  onScrubCommit={(sec) => commitSeek(sec)}
                  onScrubCancel={() => setScrubPreviewSec(null)}
                />

                {/* Clock & Remaining Time Row */}
                <div className="-mt-1 mb-1 flex items-center justify-between text-[11px] font-mono font-medium text-text-secondary tabular-nums">
                  <span>{formatClock(displayTimeSec)}</span>

                  <div className="flex items-center gap-3">
                    {endsAtLabel ? (
                      <span className="hidden md:inline text-text-muted">{endsAtLabel}</span>
                    ) : null}
                    <Button
                      variant="bare"
                      size="custom"
                      type="button"
                      onClick={() => setShowRemainingTime((v) => !v)}
                      title="Toggle total vs remaining duration"
                      className="rounded px-1 py-0.5 text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary cursor-pointer"
                    >
                      {showRemainingTime
                        ? `-${formatClock(remainingSec)}`
                        : formatClock(durationSec)}
                    </Button>
                  </div>
                </div>

                {/* Transport & Track Controls Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Left: Transport & Volume */}
                  <div className="flex items-center gap-1 sm:gap-1.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      aria-label={paused ? 'Play' : 'Pause'}
                      onClick={() => togglePlayPause(true)}
                      className="sm:size-11 bg-accent text-accent-ink shadow-[0_8px_22px_-8px_rgba(0,168,225,0.75)] hover:bg-accent-hover"
                    >
                      <ContextualIconSwap stateKey={paused ? 'play' : 'pause'}>
                        {paused ? (
                          <Play
                            className="size-4.5 translate-x-[1px]"
                            fill="currentColor"
                            aria-hidden="true"
                          />
                        ) : (
                          <Pause className="size-4.5" fill="currentColor" aria-hidden="true" />
                        )}
                      </ContextualIconSwap>
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      aria-label="Rewind 10 seconds"
                      onClick={() => commitSeek(currentTimeSec - 10, 'rewind')}
                      className="[@media(hover:none)]:hidden sm:inline-flex text-text-secondary hover:bg-white/12 hover:text-text-primary"
                    >
                      <RotateCcw className="size-4" aria-hidden="true" />
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      aria-label="Forward 10 seconds"
                      onClick={() => commitSeek(currentTimeSec + 10, 'forward')}
                      className="[@media(hover:none)]:hidden sm:inline-flex text-text-secondary hover:bg-white/12 hover:text-text-primary"
                    >
                      <RotateCw className="size-4" aria-hidden="true" />
                    </Button>

                    {nextEpisode ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label={`Play next episode: ${nextEpisode.Name ?? 'Next'}`}
                        onClick={() => void playNextInQueue()}
                        className="text-text-secondary hover:bg-white/12 hover:text-text-primary"
                      >
                        <SkipForward className="size-4" aria-hidden="true" />
                      </Button>
                    ) : null}

                    {/* Mute accessible on ALL viewports; Volume slider on tablet/desktop */}
                    <div className="flex items-center gap-1.5 pl-0.5 sm:pl-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                        onClick={handleMuteToggle}
                        className="text-text-secondary hover:bg-white/12 hover:text-text-primary"
                      >
                        <ContextualIconSwap stateKey={muted || volume === 0 ? 'muted' : 'unmuted'}>
                          {muted || volume === 0 ? (
                            <VolumeX className="size-4" aria-hidden="true" />
                          ) : (
                            <Volume2 className="size-4" aria-hidden="true" />
                          )}
                        </ContextualIconSwap>
                      </Button>

                      <div className="hidden sm:block w-24">
                        <Slider
                          aria-label="Volume"
                          value={[muted ? 0 : volume]}
                          max={1}
                          step={0.05}
                          onValueChange={([val]) => {
                            if (typeof val === 'number') {
                              handleVolumeChange(val);
                            }
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right: Aspect/Fill Mode, Tracks, Settings, PiP & Fullscreen */}
                  <div className="flex items-center gap-1 sm:gap-1.5">
                    <Button
                      variant="bare"
                      size="custom"
                      type="button"
                      aria-label={`Aspect ratio mode: ${aspectMeta?.label ?? aspectMode}. Click to cycle`}
                      onClick={handleCycleAspect}
                      className={cn(
                        'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 cursor-pointer enabled:active:scale-[0.96]',
                        aspectMode !== 'fit'
                          ? 'border-accent/55 bg-accent/18 text-accent'
                          : 'border-white/12 bg-white/[0.05] text-text-secondary hover:bg-white/12 hover:text-text-primary'
                      )}
                    >
                      <Maximize2 className="size-3.5" aria-hidden="true" />
                      <span>{aspectMeta?.shortLabel ?? 'Fit'}</span>
                    </Button>

                    <PlayerTracksMenu
                      open={openMenu === 'tracks'}
                      onOpenChange={(open) => setOpenMenu(open ? 'tracks' : null)}
                      portalContainer={portalHost}
                      topClearance={hudTopClearancePx}
                      audioStreams={audioStreams}
                      activeAudioIndex={activeAudioIndex}
                      onSelectAudio={(idx) => void switchAudioTrack(idx)}
                      externalSubtitles={externalSubtitles}
                      activeSubtitleIndex={activeSubtitleIndex}
                      onSelectSubtitle={(idx) => void switchSubtitleTrack(idx)}
                    />

                    <PlayerSettingsMenu
                      open={openMenu === 'settings'}
                      onOpenChange={(open) => setOpenMenu(open ? 'settings' : null)}
                      portalContainer={portalHost}
                      topClearance={hudTopClearancePx}
                      aspectMode={aspectMode}
                      onSelectAspectMode={(mode) => {
                        setAspectMode(mode);
                        const opt = ASPECT_MODE_OPTIONS.find((o) => o.id === mode);
                        flashFeedback('aspect', opt?.label ?? mode);
                      }}
                      videoDimensions={videoDimensions}
                      playbackRate={playbackRate}
                      onSelectPlaybackRate={(rate) => {
                        if (videoRef.current) {
                          videoRef.current.defaultPlaybackRate = rate;
                          videoRef.current.playbackRate = rate;
                        }
                        setPlaybackFlags({ playbackRate: rate });
                        flashFeedback('speed', `${rate}×`);
                      }}
                      playMethod={playMethod}
                      forceTranscode={forceTranscode}
                      onForceTranscode={(enable) => {
                        const store = usePlaybackStore.getState();
                        fallbackStageRef.current = enable ? 2 : 0;
                        void startPlayback(store.item?.Id ?? itemId, {
                          mediaSourceId: store.mediaSource?.Id ?? mediaSourceId,
                          audioStreamIndex: store.activeAudioIndex ?? undefined,
                          subtitleStreamIndex: store.activeSubtitleIndex,
                          forceTranscode: enable,
                          startTicks: secondsToTicks(videoRef.current?.currentTime || store.currentTimeSec),
                          queue: store.queue
                        });
                      }}
                      maxStreamingBitrate={maxStreamingBitrate}
                      mediaSource={mediaSource}
                      onSelectQuality={(bitrate) => {
                        const store = usePlaybackStore.getState();
                        const option = STREAMING_BITRATE_OPTIONS.find(
                          (o) => Number(o.value) === bitrate
                        );
                        const shortLabel =
                          option?.label.split(' (')[0] ??
                          `${Math.round(bitrate / 1_000_000)} Mbps`;
                        fallbackStageRef.current = store.forceTranscode ? 2 : 0;
                        void updatePreferences({ maxStreamingBitrate: bitrate });
                        flashFeedback('quality', shortLabel);
                        void startPlayback(store.item?.Id ?? itemId, {
                          mediaSourceId: store.mediaSource?.Id ?? mediaSourceId,
                          audioStreamIndex: store.activeAudioIndex ?? undefined,
                          subtitleStreamIndex: store.activeSubtitleIndex,
                          forceTranscode: store.forceTranscode,
                          maxStreamingBitrate: bitrate,
                          startTicks: secondsToTicks(videoRef.current?.currentTime || store.currentTimeSec),
                          queue: store.queue
                        });
                      }}
                    />

                    {pipSupported ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label="Toggle Picture in Picture"
                        onClick={() => void togglePiP()}
                        className="hidden sm:inline-flex text-text-secondary hover:bg-white/12 hover:text-text-primary"
                      >
                        <PictureInPicture2 className="size-4" aria-hidden="true" />
                      </Button>
                    ) : null}

                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                      onClick={() => void toggleFullscreen()}
                      className="text-text-secondary hover:bg-white/12 hover:text-text-primary"
                    >
                      <ContextualIconSwap stateKey={isFullscreen ? 'exit' : 'enter'}>
                        {isFullscreen ? (
                          <Minimize className="size-4.5" aria-hidden="true" />
                        ) : (
                          <Maximize className="size-4.5" aria-hidden="true" />
                        )}
                      </ContextualIconSwap>
                    </Button>
                  </div>
                </div>
                </LiquidGlassSurface>
              </div>
            </div>
          </motion.div>
    </div>
  );
}

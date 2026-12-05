'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import type { UserItemDataDto } from '@jellyfin/sdk/lib/generated-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { setGlassQuality } from '@zakisheriff/liquid-glass';
import { MotionConfig } from 'motion/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ToastViewport } from '@/components/obsidian/toast-provider';
import { FloatingNav } from '@/components/layout/floating-nav';
import { NavigationRuntime } from '@/components/navigation/navigation-runtime';
import { RouteReadyBoundary } from '@/components/navigation/route-ready';
import { ReelAmbientBackdrop } from '@/components/brand/reel-ambient-backdrop';
import { PwaRegister } from '@/components/brand/pwa-register';
import { createObsidianQueryClient, obsidianQueryKeys } from '@/lib/jellyfin/queries';
import { clearReelCaptionCache } from '@/lib/subtitles/caption-cache';
import { resetOrbitClientForSessionChange } from '@/orbit/client/orbit-client';
import { obsidianSocket } from '@/lib/jellyfin/socket';
import { subscribeToAuthRevocations, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { usePlaybackStore } from '@/store/playback-store';
import { useWatchlistStore } from '@/store/watchlist-store';
import { useUiStore } from '@/store/ui-store';
import { useNavStateStore } from '@/store/nav-state-store';
import { isShellPath } from '@/lib/navigation/route-location';

const CommandSearchModal = dynamic(
  () => import('@/components/search/command-search-modal').then((m) => m.CommandSearchModal),
  { ssr: false }
);
const MediaInfoSheet = dynamic(
  () => import('@/components/media/media-info-sheet').then((m) => m.MediaInfoSheet),
  { ssr: false }
);
const ObsidianAudioEngine = dynamic(
  () => import('@/components/music/audio-engine').then((m) => m.ObsidianAudioEngine),
  { ssr: false }
);
const MusicMiniPlayer = dynamic(
  () => import('@/components/music/mini-player').then((m) => m.MusicMiniPlayer),
  { ssr: false }
);
const NowPlayingOverlay = dynamic(
  () => import('@/components/music/now-playing-overlay').then((m) => m.NowPlayingOverlay),
  { ssr: false }
);
const MusicQueueDrawer = dynamic(
  () => import('@/components/music/queue-drawer').then((m) => m.MusicQueueDrawer),
  { ssr: false }
);

function normalizeUserId(userId?: string | null): string {
  return (userId ?? '').replaceAll('-', '').toLowerCase();
}

export function Providers({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const renderedPath = useNavStateStore((state) => state.renderedPath) ?? pathname;
  const [queryClient] = useState(() => createObsidianQueryClient());

  const initializeAuth = useAuthStore((s) => s.initialize);
  const sessions = useAuthStore((s) => s.sessions);
  const activeServerUrl = useAuthStore((s) => s.activeServerUrl);
  const loadPreferences = usePreferencesStore((s) => s.loadPreferences);
  const resetPreferences = usePreferencesStore((s) => s.resetForSessionChange);
  const loadMyList = useWatchlistStore((s) => s.loadMyList);
  const resetWatchlist = useWatchlistStore((s) => s.resetForSessionChange);
  const hydrateMusic = useMusicPlayerStore((s) => s.hydrateFromStorage);
  const resetMusic = useMusicPlayerStore((s) => s.resetForSessionChange);
  const reduceMotionOverride = usePreferencesStore((s) => s.reduceMotionOverride);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const setCommandSearchOpen = useUiStore((s) => s.setCommandSearchOpen);

  const activeSession = activeServerUrl ? sessions[activeServerUrl] : undefined;
  const activeUserId = activeSession?.accessToken ? (activeSession.user.Id ?? null) : null;
  const userDataMutationVersion = useWatchlistStore((s) => s.userDataMutationVersion);
  const hasActiveMusic = useMusicPlayerStore((s) => s.currentIndex >= 0 && s.queue.length > 0);
  const nowPlayingOpen = useMusicPlayerStore((s) => s.nowPlayingOpen);
  const queueOpen = useMusicPlayerStore((s) => s.queueOpen);
  const commandSearchOpen = useUiStore((s) => s.commandSearchOpen);
  const hasQuickInfo = useUiStore((s) => Boolean(s.quickInfoItem));
  const prevSessionScopeRef = useRef<string | null>(null);
  const prevUserDataMutationRef = useRef(userDataMutationVersion);

  useEffect(subscribeToAuthRevocations, []);

  useEffect(() => {
    void initializeAuth();

    const prefetchSearchModal = () => {
      void import('@/components/search/command-search-modal');
    };

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(prefetchSearchModal, { timeout: 2000 });
      return () => window.cancelIdleCallback(idleId);
    }

    const timer = window.setTimeout(prefetchSearchModal, 1500);
    return () => window.clearTimeout(timer);
  }, [initializeAuth]);

  useEffect(() => {
    const nextScope = activeServerUrl && activeUserId ? `${activeServerUrl}::${activeUserId}` : null;
    const prevScope = prevSessionScopeRef.current;

    if (prevScope && prevScope !== nextScope) {
      resetPreferences();
      resetWatchlist();
      resetMusic();
      resetOrbitClientForSessionChange();
      clearReelCaptionCache();
      useUiStore.setState({ commandSearchOpen: false, quickInfoItem: null });
      void usePlaybackStore.getState().stopPlayback(false);
      queryClient.clear();
    }

    prevSessionScopeRef.current = nextScope;

    if (nextScope) {
      void loadPreferences();
      void loadMyList();
      hydrateMusic();
    } else if (!prevScope) {
      resetPreferences();
      resetWatchlist();
      resetMusic();
      resetOrbitClientForSessionChange();
      clearReelCaptionCache();
    }
  }, [
    activeServerUrl,
    activeUserId,
    queryClient,
    loadPreferences,
    loadMyList,
    resetPreferences,
    resetWatchlist,
    hydrateMusic,
    resetMusic
  ]);

  useEffect(() => {
    if (prevUserDataMutationRef.current === userDataMutationVersion) {
      return;
    }
    prevUserDataMutationRef.current = userDataMutationVersion;
    void queryClient.invalidateQueries({ queryKey: obsidianQueryKeys.all });
  }, [queryClient, userDataMutationVersion]);

  useEffect(() => {
    const unsubscribe = obsidianSocket.subscribe((msg) => {
      if (msg.MessageType === 'UserDataChanged') {
        const data = msg.Data as {
          UserId?: string;
          UserDataList?: Array<{ ItemId?: string | null } & Partial<UserItemDataDto>>;
        } | null;
        const incomingUserId = normalizeUserId(data?.UserId);
        const currentUserId = normalizeUserId(useAuthStore.getState().getActiveSession()?.user.Id);
        if (
          (!incomingUserId || incomingUserId === currentUserId) &&
          Array.isArray(data?.UserDataList)
        ) {
          useWatchlistStore.getState().reconcileServerUserData(data.UserDataList);
        }
        void queryClient.invalidateQueries({ queryKey: obsidianQueryKeys.all });
      } else if (msg.MessageType === 'LibraryChanged') {
        void queryClient.invalidateQueries({ queryKey: obsidianQueryKeys.all });
      }
    });

    return unsubscribe;
  }, [queryClient]);

  useEffect(() => {
    const handleGlobalKey = (event: KeyboardEvent) => {
      if (!activeUserId || !isShellPath(renderedPath)) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT'
        || target?.tagName === 'TEXTAREA'
        || target?.isContentEditable;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandSearchOpen(true);
      } else if (!isTyping && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === '/') {
        event.preventDefault();
        setCommandSearchOpen(true);
      }
    };

    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [activeUserId, renderedPath, setCommandSearchOpen]);

  useEffect(() => {
    document.documentElement.dataset.reelReduceMotion = String(reduceMotionOverride);
  }, [reduceMotionOverride]);

  useEffect(() => {
    setGlassQuality(glassQuality === 'high' ? 'auto' : 'low');
  }, [glassQuality]);

  const hideChrome = !activeUserId || !isShellPath(renderedPath);

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion={reduceMotionOverride ? 'always' : 'user'}>
        <TooltipProvider delayDuration={300}>
          <NavigationRuntime />
          <div className={hideChrome ? 'contents invisible' : 'contents'} inert={hideChrome} aria-hidden={hideChrome || undefined}>
            <ReelAmbientBackdrop />
            {activeUserId ? <FloatingNav /> : null}
            {activeUserId && hasActiveMusic ? <MusicMiniPlayer /> : null}
          </div>
          <main
            id="obsidian-main"
            tabIndex={-1}
            className={
              hideChrome
                ? 'min-h-dvh w-full'
                : hasActiveMusic
                  ? 'relative z-10 min-h-dvh w-full pb-[calc(9.5rem+env(safe-area-inset-bottom))] md:pb-28'
                  : 'relative z-10 min-h-dvh w-full pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-12'
            }
          >
            <RouteReadyBoundary>{children}</RouteReadyBoundary>
          </main>
          <PwaRegister />
          {hasActiveMusic ? <ObsidianAudioEngine /> : null}
          {activeUserId && nowPlayingOpen ? <NowPlayingOverlay /> : null}
          {activeUserId && queueOpen ? <MusicQueueDrawer /> : null}
          {activeUserId && commandSearchOpen ? <CommandSearchModal /> : null}
          {activeUserId && hasQuickInfo ? <MediaInfoSheet /> : null}
          <ToastViewport />
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}

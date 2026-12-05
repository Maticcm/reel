'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { canPrefetchData } from '@/lib/navigation/prefetch';
import { routeLocationKey } from '@/lib/navigation/route-location';
import { selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useNavStateStore } from '@/store/nav-state-store';

const CORE_ROUTES = ['/', '/movies', '/series', '/music'];
const PROGRESS_SHOW_DELAY_MS = 220;

function currentLocation() {
  return routeLocationKey(window.location.pathname, window.location.search);
}

function currentHistoryEntryKey(): string {
  const state = window.history.state;
  if (typeof state?.reelScrollEntry === 'string') return state.reelScrollEntry;

  const key = window.crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  window.history.replaceState({ ...state, reelScrollEntry: key }, '');
  return key;
}

export function NavigationRuntime() {
  const router = useRouter();
  const activeServerUrl = useAuthStore((state) => state.activeServerUrl);
  const sessionId = useAuthStore((state) => selectActiveSession(state)?.user.Id);
  const renderedLocation = useNavStateStore((state) => state.renderedLocation);
  const preparingPath = useNavStateStore((state) => state.preparingPath);
  const [indicatorPath, setIndicatorPath] = useState<string | null>(null);
  const popTarget = useRef<string | null>(null);
  const activeEntryKey = useRef<string | null>(null);
  const restoreFrame = useRef<number | null>(null);
  const warmedScope = useRef<string | null>(null);

  const restoreScroll = useCallback((location: string, entryKey: string) => {
    const top = useNavStateStore.getState().getScrollPosition(entryKey) ?? 0;
    window.scrollTo({ top, behavior: 'instant' });
    // App Router can apply its own scroll after layout effects on a history commit.
    if (restoreFrame.current !== null) window.cancelAnimationFrame(restoreFrame.current);
    restoreFrame.current = window.requestAnimationFrame(() => {
      restoreFrame.current = null;
      const state = window.history.state;
      if (currentLocation() !== location || state?.reelScrollEntry !== entryKey) return;
      if (window.scrollY !== top) window.scrollTo({ top, behavior: 'instant' });

      if (typeof state.reelReturnFocus === 'string' && document.activeElement === document.body) {
        const links = document.querySelectorAll<HTMLAnchorElement>('a[data-reel-return-focus]');
        Array.from(links)
          .find((link) => link.dataset.reelReturnFocus === state.reelReturnFocus)
          ?.focus({ preventScroll: true });
      }
    });
  }, []);

  useEffect(() => {
    let scrollFrame: number | null = null;
    let pendingPosition: { entryKey: string; top: number } | null = null;
    const history = window.history;
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';

    const captureRenderedPosition = () => {
      const location = useNavStateStore.getState().renderedLocation;
      if (!location || location !== currentLocation() || popTarget.current) return null;
      const entryKey = currentHistoryEntryKey();
      activeEntryKey.current = entryKey;
      return { entryKey, top: window.scrollY };
    };
    const saveRendered = (event: MouseEvent) => {
      const position = captureRenderedPosition();
      if (!position) return;
      pendingPosition = null;
      useNavStateStore.getState().saveScrollPosition(position.entryKey, position.top);

      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const state = history.state;
      const keyboardActivation = event.detail === 0 || anchor.matches(':focus-visible');
      const focusKey = keyboardActivation ? anchor.getAttribute('data-reel-return-focus') : null;
      if ((state.reelReturnFocus ?? null) !== focusKey) {
        history.replaceState({ ...state, reelReturnFocus: focusKey }, '');
      }
    };
    const onScroll = () => {
      const position = captureRenderedPosition();
      if (!position) return;
      pendingPosition = position;
      if (scrollFrame !== null) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = null;
        if (pendingPosition) {
          useNavStateStore.getState().saveScrollPosition(pendingPosition.entryKey, pendingPosition.top);
          pendingPosition = null;
        }
      });
    };
    const onPopState = () => {
      const nav = useNavStateStore.getState();
      // The address and history.state already belong to the destination.
      const leavingEntryKey = activeEntryKey.current;
      if (nav.renderedLocation && leavingEntryKey && !popTarget.current) {
        pendingPosition = null;
        nav.saveScrollPosition(leavingEntryKey, window.scrollY);
      }
      const target = currentLocation();
      if (target === nav.renderedLocation) {
        nav.setPreparingPath(null);
        popTarget.current = null;
        const entryKey = currentHistoryEntryKey();
        activeEntryKey.current = entryKey;
        if (entryKey !== leavingEntryKey && !window.location.hash) restoreScroll(target, entryKey);
      } else {
        popTarget.current = window.location.hash ? null : target;
      }
    };
    const cancelRestoration = () => {
      popTarget.current = null;
      if (restoreFrame.current !== null) {
        window.cancelAnimationFrame(restoreFrame.current);
        restoreFrame.current = null;
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPopState);
    window.addEventListener('wheel', cancelRestoration, { passive: true });
    window.addEventListener('touchstart', cancelRestoration, { passive: true });
    document.addEventListener('click', saveRendered, true);
    return () => {
      history.scrollRestoration = previousRestoration;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('wheel', cancelRestoration);
      window.removeEventListener('touchstart', cancelRestoration);
      document.removeEventListener('click', saveRendered, true);
      if (scrollFrame !== null) window.cancelAnimationFrame(scrollFrame);
      cancelRestoration();
    };
  }, [restoreScroll]);

  useLayoutEffect(() => {
    if (!renderedLocation || renderedLocation !== currentLocation()) return;

    const entryKey = currentHistoryEntryKey();
    activeEntryKey.current = entryKey;
    const target = popTarget.current;
    popTarget.current = null;
    if (target !== renderedLocation) return;

    restoreScroll(target, entryKey);
    return () => {
      if (restoreFrame.current !== null) window.cancelAnimationFrame(restoreFrame.current);
      restoreFrame.current = null;
    };
  }, [renderedLocation, restoreScroll]);

  useEffect(() => {
    if (!preparingPath) return;
    const timer = window.setTimeout(() => setIndicatorPath(preparingPath), PROGRESS_SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [preparingPath]);

  useEffect(() => {
    if (!activeServerUrl || !sessionId || !canPrefetchData()) return;
    const scope = JSON.stringify([activeServerUrl, sessionId]);
    if (scope === warmedScope.current) return;

    const warmCoreRoutes = () => {
      warmedScope.current = scope;
      const activePath = useNavStateStore.getState().renderedPath;
      for (const route of CORE_ROUTES) {
        if (route !== activePath) router.prefetch(route);
      }
    };

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(warmCoreRoutes);
      return () => window.cancelIdleCallback(idleId);
    }
    const timer = window.setTimeout(warmCoreRoutes, 0);
    return () => window.clearTimeout(timer);
  }, [activeServerUrl, router, sessionId]);

  if (!preparingPath || preparingPath !== indicatorPath) return null;

  return (
    <div
      aria-hidden="true"
      data-slot="reel-nav-progress"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[2px] overflow-hidden bg-white/[0.08]"
    >
      <div
        className="reel-nav-ribbon h-full w-[42%] rounded-full"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(0,168,225,0.92) 48%, rgba(245,246,247,0.72) 72%, transparent 100%)',
          boxShadow: '0 0 12px rgba(0,168,225,0.75)'
        }}
      />
    </div>
  );
}

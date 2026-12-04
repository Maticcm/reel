'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

export function NavigationRuntime() {
  const router = useRouter();
  const activeServerUrl = useAuthStore((state) => state.activeServerUrl);
  const sessionId = useAuthStore((state) => selectActiveSession(state)?.user.Id);
  const renderedLocation = useNavStateStore((state) => state.renderedLocation);
  const preparingPath = useNavStateStore((state) => state.preparingPath);
  const [indicatorPath, setIndicatorPath] = useState<string | null>(null);
  const popTarget = useRef<string | null>(null);
  const restoreFrame = useRef<number | null>(null);
  const warmedScope = useRef<string | null>(null);

  useEffect(() => {
    let scrollFrame: number | null = null;
    let pendingPosition: { location: string; top: number } | null = null;
    const history = window.history;
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';

    const saveRendered = () => {
      const nav = useNavStateStore.getState();
      if (nav.renderedLocation && nav.renderedLocation === currentLocation() && !popTarget.current) {
        pendingPosition = null;
        nav.saveScrollPosition(nav.renderedLocation, window.scrollY);
      }
    };
    const onScroll = () => {
      const location = useNavStateStore.getState().renderedLocation;
      if (!location || location !== currentLocation() || popTarget.current) return;
      pendingPosition = { location, top: window.scrollY };
      if (scrollFrame !== null) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = null;
        if (pendingPosition) {
          useNavStateStore.getState().saveScrollPosition(pendingPosition.location, pendingPosition.top);
          pendingPosition = null;
        }
      });
    };
    const onPopState = () => {
      const nav = useNavStateStore.getState();
      if (nav.renderedLocation && !popTarget.current) {
        pendingPosition = null;
        nav.saveScrollPosition(nav.renderedLocation, window.scrollY);
      }
      const target = currentLocation();
      if (target === nav.renderedLocation) nav.setPreparingPath(null);
      popTarget.current = target === nav.renderedLocation || window.location.hash ? null : target;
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
  }, []);

  useLayoutEffect(() => {
    if (!renderedLocation || !popTarget.current) return;
    if (renderedLocation !== currentLocation()) return;

    const target = popTarget.current;
    popTarget.current = null;
    if (target !== renderedLocation) return;

    const top = useNavStateStore.getState().getScrollPosition(target) ?? 0;
    window.scrollTo({ top, behavior: 'instant' });
    // App Router can apply its own scroll after layout effects on a history commit.
    restoreFrame.current = window.requestAnimationFrame(() => {
      restoreFrame.current = null;
      if (currentLocation() === target && window.scrollY !== top) {
        window.scrollTo({ top, behavior: 'instant' });
      }
    });
    return () => {
      if (restoreFrame.current !== null) window.cancelAnimationFrame(restoreFrame.current);
      restoreFrame.current = null;
    };
  }, [renderedLocation]);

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

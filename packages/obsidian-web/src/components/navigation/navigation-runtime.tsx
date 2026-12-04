'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { canPrefetchData } from '@/lib/navigation/prefetch';
import { useAuthStore } from '@/store/auth-store';
import { useNavStateStore } from '@/store/nav-state-store';

const CORE_ROUTES = ['/', '/movies', '/series', '/music', '/my-list', '/search', '/settings'];
const PROGRESS_SHOW_DELAY_MS = 220;
const PROGRESS_SAFETY_TIMEOUT_MS = 8000;

export function NavigationRuntime() {
  const pathname = usePathname();
  const router = useRouter();
  const initialized = useAuthStore((s) => s.initialized);
  const sessions = useAuthStore((s) => s.sessions);
  const activeServerUrl = useAuthStore((s) => s.activeServerUrl);
  const authenticated = Boolean(initialized && activeServerUrl && sessions[activeServerUrl]?.accessToken);

  const [barVisible, setBarVisible] = useState(false);

  const routeKeyRef = useRef<string>(pathname);
  const popstatePendingRef = useRef(false);
  const restoringScrollRef = useRef(false);
  const idleWarmedRef = useRef(false);
  const scrollRafRef = useRef<number | null>(null);
  const showDelayTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  // Track browser back/forward events once for the lifetime of the shell
  useEffect(() => {
    const onPopState = () => {
      popstatePendingRef.current = true;
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  // Save current scroll position continuously while anchored on the active route
  useEffect(() => {
    const getRouteKey = () => `${pathname}${window.location.search}`;
    routeKeyRef.current = getRouteKey();

    const saveCurrent = () => {
      scrollRafRef.current = null;
      if (restoringScrollRef.current || popstatePendingRef.current) return;
      const liveKey = `${window.location.pathname}${window.location.search}`;
      if (liveKey !== routeKeyRef.current) return;
      useNavStateStore.getState().saveScrollPosition(routeKeyRef.current, window.scrollY);
    };

    const onScroll = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = window.requestAnimationFrame(saveCurrent);
    };

    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, [pathname]);

  // Restore scroll position on browser back/forward navigation cleanly across rendered frames
  useEffect(() => {
    if (!popstatePendingRef.current) return;
    popstatePendingRef.current = false;

    const targetKey = `${pathname}${window.location.search}`;
    const savedY = useNavStateStore.getState().getScrollPosition(targetKey);
    if (savedY === null || savedY <= 0) return;

    restoringScrollRef.current = true;
    let outerFrame = 0;
    let innerFrame: number | null = null;
    let fallbackTimer: number | null = null;
    let finished = false;

    const cancelRestore = () => {
      cleanup();
    };

    const cleanup = () => {
      if (finished) return;
      finished = true;
      restoringScrollRef.current = false;
      window.removeEventListener('wheel', cancelRestore);
      window.removeEventListener('touchstart', cancelRestore);
      window.removeEventListener('keydown', cancelRestore);
      window.cancelAnimationFrame(outerFrame);
      if (innerFrame !== null) {
        window.cancelAnimationFrame(innerFrame);
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
    };

    window.addEventListener('wheel', cancelRestore, { passive: true, once: true });
    window.addEventListener('touchstart', cancelRestore, { passive: true, once: true });
    window.addEventListener('keydown', cancelRestore, { passive: true, once: true });

    const applyScroll = () => {
      if (!finished) {
        window.scrollTo({ top: savedY, behavior: 'instant' });
      }
    };

    outerFrame = window.requestAnimationFrame(() => {
      applyScroll();
      innerFrame = window.requestAnimationFrame(() => {
        applyScroll();
      });
    });

    fallbackTimer = window.setTimeout(() => {
      fallbackTimer = null;
      applyScroll();
      cleanup();
    }, 100);

    return cleanup;
  }, [pathname]);

  // Subtle debounced navigation indicator (only shown for genuinely slow > 220ms transitions)
  useEffect(() => {
    const clearPendingIndicator = () => {
      if (showDelayTimerRef.current !== null) {
        window.clearTimeout(showDelayTimerRef.current);
        showDelayTimerRef.current = null;
      }
      if (safetyTimerRef.current !== null) {
        window.clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
      setBarVisible(false);
    };

    const hideFrame = window.requestAnimationFrame(clearPendingIndicator);

    const onDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target instanceof HTMLElement ? event.target.closest('a') : null;
      if (!target) return;
      if (target.target === '_blank' || target.hasAttribute('download')) return;

      const rawHref = target.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      let parsed: URL;
      try {
        parsed = new URL(target.href, window.location.href);
      } catch {
        return;
      }

      if (parsed.origin !== window.location.origin) return;
      if (parsed.pathname === window.location.pathname && parsed.search === window.location.search) {
        return;
      }

      useNavStateStore
        .getState()
        .saveScrollPosition(`${window.location.pathname}${window.location.search}`, window.scrollY);

      if (showDelayTimerRef.current !== null) {
        window.clearTimeout(showDelayTimerRef.current);
      }
      showDelayTimerRef.current = window.setTimeout(() => {
        showDelayTimerRef.current = null;
        setBarVisible(true);
      }, PROGRESS_SHOW_DELAY_MS);

      if (safetyTimerRef.current !== null) {
        window.clearTimeout(safetyTimerRef.current);
      }
      safetyTimerRef.current = window.setTimeout(() => {
        safetyTimerRef.current = null;
        setBarVisible(false);
      }, PROGRESS_SAFETY_TIMEOUT_MS);
    };

    document.addEventListener('click', onDocumentClick, { capture: true });
    return () => {
      window.cancelAnimationFrame(hideFrame);
      document.removeEventListener('click', onDocumentClick, { capture: true });
      clearPendingIndicator();
    };
  }, [pathname]);

  // Idle background warming of primary App Router bundles after authentication
  useEffect(() => {
    if (!authenticated || idleWarmedRef.current || !canPrefetchData()) {
      return;
    }
    idleWarmedRef.current = true;

    const warmCoreRoutes = () => {
      for (const route of CORE_ROUTES) {
        if (route === pathname) continue;
        try {
          router.prefetch(route);
        } catch {
          // Non-fatal in test mocks.
        }
      }
    };

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(warmCoreRoutes, { timeout: 2500 });
      return () => window.cancelIdleCallback(idleId);
    }

    const timer = window.setTimeout(warmCoreRoutes, 1800);
    return () => window.clearTimeout(timer);
  }, [authenticated, pathname, router]);

  if (!barVisible) {
    return null;
  }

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
            'linear-gradient(90deg, transparent 0%, rgba(0,168,225,0.92) 48%, rgba(245,246,247,0.92) 72%, rgba(0,168,225,0.8) 88%, transparent 100%)',
          boxShadow: '0 0 12px rgba(0,168,225,0.75)'
        }}
      />
    </div>
  );
}

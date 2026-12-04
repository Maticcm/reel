'use client';

import { Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import { prepareRouteData } from '@/lib/navigation/prefetch';
import { isProtectedPath, isShellPath, routeLocationKey } from '@/lib/navigation/route-location';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useNavStateStore } from '@/store/nav-state-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { useWatchlistStore } from '@/store/watchlist-store';
import { PageLoadingShell } from '@/components/auth/auth-guard';
import { LoginHomeArrival } from '@/app/login/login-cinema';

interface Preparation { done: boolean; promise: Promise<void> }
const preparations = new WeakMap<QueryClient, Map<string, Preparation>>();
const latestPreparation = new WeakMap<QueryClient, Preparation>();

function ReportRenderedLocation({ pathname }: { pathname: string }) {
  const search = useSearchParams().toString();
  useLayoutEffect(() => {
    if (window.location.pathname === pathname) {
      useNavStateStore.getState().commitRenderedLocation(routeLocationKey(pathname, search));
    }
  }, [pathname, search]);
  return null;
}

function RouteReady({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const client = useQueryClient();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const content = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation | null>(null);
  const [route, setRoute] = useState({ pathname, enteredFromLogin: false });
  const userId = session?.user.Id;
  const scope = JSON.stringify([server?.url, userId, pathname]);

  useLayoutEffect(() => {
    preparations.get(client)?.delete(scope);
    latestPreparation.delete(client);

    const nav = useNavStateStore.getState();
    const previous = nav.renderedPath;
    nav.commitRenderedPath(pathname);
    animation.current?.cancel();

    const reduced = usePreferencesStore.getState().reduceMotionOverride ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!content.current?.animate || !previous || previous === pathname || reduced ||
        !isShellPath(previous) || !isShellPath(pathname)) return;

    const enteringDetail = /^\/(item|discover)\//.test(pathname);
    animation.current = content.current.animate(
      enteringDetail
        ? [{ opacity: 0.88, transform: 'translateY(3px)' }, { opacity: 1, transform: 'translateY(0)' }]
        : [{ opacity: 0.96 }, { opacity: 1 }],
      { duration: enteringDetail ? 165 : 110, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' }
    );
    return () => animation.current?.cancel();
  }, [client, pathname, scope]);

  // A transition keeps the last revealed tree available while the destination's
  // essential queries settle. Cached and failed requests retain their own UI.
  if (pathname !== route.pathname && server && session?.accessToken && userId &&
      isProtectedPath(pathname) && isShellPath(pathname)) {
    let records = preparations.get(client);
    if (!records) {
      records = new Map();
      preparations.set(client, records);
    }
    let entry = records.get(scope);
    if (!entry) {
      const preparation = { done: false, promise: Promise.resolve() };
      latestPreparation.set(client, preparation);
      queueMicrotask(() => {
        if (latestPreparation.get(client) === preparation &&
            useNavStateStore.getState().renderedPath !== pathname) {
          useNavStateStore.getState().setPreparingPath(pathname);
        }
      });
      const settle = () => {
        preparation.done = true;
        if (latestPreparation.get(client) === preparation) {
          latestPreparation.delete(client);
          useNavStateStore.getState().setPreparingPath(null);
        }
      };
      preparation.promise = prepareRouteData({
        href: pathname,
        queryClient: client,
        api: createJellyfinApi(server.url, session.accessToken),
        serverUrl: server.url,
        userId,
        myListIds: useWatchlistStore.getState().myListIds
      }).then(settle, settle);
      records.set(scope, preparation);
      entry = preparation;
      if (records.size > 30) records.delete(records.keys().next().value!);
    }
    if (!entry.done) throw entry.promise;
  }

  if (pathname !== route.pathname) {
    setRoute({ pathname, enteredFromLogin: isProtectedPath(pathname) && route.pathname === '/login' });
  }

  return (
    <>
      <div ref={content} data-reel-route={pathname}>{children}</div>
      <Suspense fallback={null}><ReportRenderedLocation pathname={pathname} /></Suspense>
      {route.enteredFromLogin && <LoginHomeArrival />}
    </>
  );
}

export function RouteReadyBoundary({ children }: { children: ReactNode }) {
  const router = useRouter();
  const client = useQueryClient();
  const pathname = usePathname();
  const initialized = useAuthStore((state) => state.initialized);
  const authError = useAuthStore((state) => state.error);
  const session = useAuthStore(selectActiveSession);
  const authenticated = Boolean(initialized && session?.accessToken);
  const hasAuthenticated = useRef(false);
  const redirecting = initialized && !authenticated && isProtectedPath(pathname);
  const sessionExpired = Boolean(authError?.includes('session expired'));

  useEffect(() => {
    if (authenticated) hasAuthenticated.current = true;
    if (!redirecting) return;
    if (!hasAuthenticated.current || sessionExpired) {
      useNavStateStore.getState().rememberSignInReturn(
        `${pathname}${window.location.search}${window.location.hash}`
      );
    }
    preparations.delete(client);
    latestPreparation.delete(client);
    useNavStateStore.getState().setPreparingPath(null);
    router.replace('/login');
  }, [authenticated, client, pathname, redirecting, router, sessionExpired]);

  if (redirecting) return <PageLoadingShell />;

  return <Suspense fallback={<PageLoadingShell />}><RouteReady>{children}</RouteReady></Suspense>;
}

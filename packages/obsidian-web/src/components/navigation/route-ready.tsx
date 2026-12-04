'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import { prepareRouteData } from '@/lib/navigation/prefetch';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useWatchlistStore } from '@/store/watchlist-store';
import { PageLoadingShell } from '@/components/auth/auth-guard';
import { LoginHomeArrival } from '@/app/login/login-cinema';

interface Preparation { done: boolean; promise: Promise<void> }
const preparations = new WeakMap<QueryClient, Map<string, Preparation>>();

function RouteReady({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const client = useQueryClient();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const [route, setRoute] = useState({ pathname, enteredFromLogin: false });
  const userId = session?.user.Id;
  const scope = `${server?.url}:${userId}:${pathname}`;

  useEffect(() => {
    preparations.get(client)?.delete(scope);
  }, [client, pathname, scope]);

  // Initial visits use each page's normal startup/error UI. During a router
  // transition, this already-revealed boundary retains the actual current tree.
  if (pathname !== route.pathname && server && session?.accessToken && userId &&
      !pathname.startsWith('/login') && !pathname.startsWith('/watch/') && !pathname.startsWith('/dev/')) {
    let records = preparations.get(client);
    if (!records) { records = new Map(); preparations.set(client, records); }
    let entry = records.get(scope);
    if (!entry) {
      entry = { done: false, promise: Promise.resolve() };
      const preparation = entry;
      entry.promise = prepareRouteData({
        href: pathname,
        queryClient: client,
        api: createJellyfinApi(server.url, session.accessToken),
        serverUrl: server.url,
        userId,
        myListIds: useWatchlistStore.getState().myListIds
      }).then(
        () => { preparation.done = true; },
        () => { preparation.done = true; }
      );
      records.set(scope, entry);
      // Abandoned rapid navigations do not accumulate route resources indefinitely.
      if (records.size > 30) records.delete(records.keys().next().value!);
    }
    if (!entry.done) throw entry.promise;
  }

  if (pathname !== route.pathname) {
    setRoute({ pathname, enteredFromLogin: pathname === '/' && route.pathname === '/login' });
  }

  return <>{children}{route.enteredFromLogin && <LoginHomeArrival />}</>;
}

export function RouteReadyBoundary({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoadingShell />}><RouteReady>{children}</RouteReady></Suspense>;
}

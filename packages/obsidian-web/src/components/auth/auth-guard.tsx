'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ReelStartupScreen } from '@/components/brand/reel-loader';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import {
  selectActiveServer,
  selectActiveSession,
  useAuthStore
} from '@/store/auth-store';

export function useRequireAuth() {
  const router = useRouter();
  const initialized = useAuthStore((s) => s.initialized);
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);

  const serverUrl = server?.url;
  const accessToken = session?.accessToken;

  const api = useMemo(
    () => (serverUrl ? createJellyfinApi(serverUrl, accessToken) : null),
    [serverUrl, accessToken]
  );

  const authenticated = Boolean(initialized && api && server && accessToken);

  useEffect(() => {
    if (initialized && !authenticated) {
      router.replace('/login');
    }
  }, [initialized, authenticated, router]);

  return {
    initialized,
    authenticated,
    api,
    server,
    session
  };
}

export function PageLoadingShell() {
  const router = useRouter();
  const initialized = useAuthStore((s) => s.initialized);
  const error = useAuthStore((s) => s.error);
  const initialize = useAuthStore((s) => s.initialize);

  if (!initialized) {
    return (
      <ReelStartupScreen
        label="Restoring your session…"
        delayMs={180}
        error={error}
        onRetry={() => void initialize({ force: true })}
        onFallback={() => router.replace('/login')}
        fallbackLabel="Open Sign In"
      />
    );
  }

  return (
    <div className="min-h-dvh w-full" aria-busy="true">
      <span className="sr-only" role="status">
        Redirecting to sign in…
      </span>
    </div>
  );
}

export function AuthGuard({ children }: { children: ReactNode }) {
  const { initialized, authenticated } = useRequireAuth();
  if (!initialized || !authenticated) {
    return <PageLoadingShell />;
  }
  return <>{children}</>;
}

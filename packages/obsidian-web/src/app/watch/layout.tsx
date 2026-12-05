'use client';

import { Suspense, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { ReelStartupScreen } from '@/components/brand/reel-loader';
import { VideoPlayer } from '@/components/player/video-player';

function decodeRouteId(rawId?: string | string[]): string {
  const first = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!first) return '';
  try {
    return decodeURIComponent(first);
  } catch {
    return first;
  }
}

function WatchPlayerHost() {
  const params = useParams<{ id?: string | string[] }>();
  const searchParams = useSearchParams();
  const itemId = decodeRouteId(params?.id);
  const rawTicks = searchParams.get('t');
  const startTicks = rawTicks ? Number.parseInt(rawTicks, 10) : undefined;

  if (!itemId) {
    return null;
  }

  return (
    <VideoPlayer
      itemId={itemId}
      mediaSourceId={searchParams.get('source') || undefined}
      startTicks={Number.isFinite(startTicks) ? startTicks : undefined}
    />
  );
}

/**
 * Persistent `/watch/*` layout hosting `VideoPlayer` above `[id]` route segments
 * so advancing to the next episode keeps `document.fullscreenElement` mounted.
 */
export default function WatchLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense
        fallback={
          <ReelStartupScreen
            label="Preparing Reel Cinema Player…"
            delayMs={120}
            backdropMode="black"
          />
        }
      >
        <WatchPlayerHost />
      </Suspense>
      {children}
    </>
  );
}

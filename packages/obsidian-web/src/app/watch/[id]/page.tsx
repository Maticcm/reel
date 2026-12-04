'use client';

import { Suspense, use } from 'react';
import { useSearchParams } from 'next/navigation';
import { ReelStartupScreen } from '@/components/brand/reel-loader';
import { VideoPlayer } from '@/components/player/video-player';

function WatchInner({ itemId }: { itemId: string }) {
  const searchParams = useSearchParams();
  const rawTicks = searchParams.get('t');
  const startTicks = rawTicks ? Number.parseInt(rawTicks, 10) : undefined;

  return (
    <VideoPlayer
      itemId={itemId}
      mediaSourceId={searchParams.get('source') || undefined}
      startTicks={Number.isFinite(startTicks) ? startTicks : undefined}
    />
  );
}

export default function WatchPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <Suspense
      fallback={
        <ReelStartupScreen
          label="Preparing Reel Cinema Player…"
          delayMs={120}
          backdropMode="black"
        />
      }
    >
      <WatchInner itemId={id} />
    </Suspense>
  );
}

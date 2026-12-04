'use client';

import Link from 'next/link';
import { RouteMessage } from '@/components/navigation/route-message';
import { Button } from '@/components/ui/button';

export default function AppError({ reset }: { reset: () => void }) {
  return (
    <RouteMessage
      title="This page couldn’t load"
      actions={
        <>
          <Button onClick={reset}>Try again</Button>
          <Button asChild variant="secondary"><Link href="/">Home</Link></Button>
        </>
      }
    >
      Try again, or return to your library.
    </RouteMessage>
  );
}

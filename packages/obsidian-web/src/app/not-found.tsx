import Link from 'next/link';
import { RouteMessage } from '@/components/navigation/route-message';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <RouteMessage
      title="Page unavailable"
      actions={<Button asChild><Link href="/">Home</Link></Button>}
    >
      This address may have changed. You can browse your library from Home.
    </RouteMessage>
  );
}

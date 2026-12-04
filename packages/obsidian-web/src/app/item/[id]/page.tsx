import { Suspense } from 'react';
import { MediaDetailPage } from '@/components/media/detail/media-detail-page';
import { DetailPending } from '@/components/media/detail/cinematic-hero';

export default async function ItemDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<DetailPending />}>
      <MediaDetailPage key={id} id={id} />
    </Suspense>
  );
}

import { ExternalMediaDetail } from '@/components/media/detail/external-media-detail';

export default async function DiscoverExternalDetailPage({ params }: { params: Promise<{ mediaType: string; tmdbId: string }> }) {
  const { mediaType, tmdbId } = await params;
  return <ExternalMediaDetail key={`${mediaType}-${tmdbId}`} rawType={mediaType} rawId={tmdbId} />;
}

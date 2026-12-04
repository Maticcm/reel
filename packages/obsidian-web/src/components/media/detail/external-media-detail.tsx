'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, ExternalLink, MoreHorizontal, Play, PlusCircle, Star } from 'lucide-react';
import { useRequireAuth } from '@/components/auth/auth-guard';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { notify } from '@/components/obsidian/toast-provider';
import { SeerrRequestDialog } from '@/components/orbit/seerr-request-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { fetchSeerrStatus, fetchSeerrTitleDetail, orbitQueryKeys, submitOrbitFeedback } from '@/orbit/client/orbit-client';
import type { SeerrAvailabilityState, SeerrMediaType } from '@/orbit/seerr/types';
import { getCachedExternalPreview } from '@/lib/jellyfin/music-cache';
import { safeTrailerUrl } from '@/lib/jellyfin/media-detail';
import { CinematicHero, DetailPending } from './cinematic-hero';

const AVAILABILITY: Record<SeerrAvailabilityState, string> = {
  available: 'Available in Jellyfin', requestable: 'Not in your library', pending_approval: 'Pending Approval', requested: 'Requested', downloading: 'Downloading', available_soon: 'Available Soon'
};

export function ExternalMediaDetail({ rawType, rawId }: { rawType: string; rawId: string }) {
  const valid = (rawType === 'movie' || rawType === 'tv') && /^\d+$/.test(rawId) && Number.isSafeInteger(Number(rawId)) && Number(rawId) > 0;
  const mediaType = rawType as SeerrMediaType;
  const tmdbId = Number(rawId);
  const { initialized, authenticated, server, session } = useRequireAuth();
  const client = useQueryClient();
  const [requestOpen, setRequestOpen] = useState(false);
  const key = orbitQueryKeys.seerrTitle(server?.url, session?.user.Id, mediaType, tmdbId);
  const status = useQuery({ queryKey: orbitQueryKeys.seerrStatus(server?.url, session?.user.Id), enabled: Boolean(authenticated && valid), queryFn: ({ signal }) => fetchSeerrStatus(signal), retry: 0 });
  const seerrDisabled = status.data?.enabled === false;
  const detailEnabled = Boolean(authenticated && valid && !status.isPending && !seerrDisabled);
  const detail = useQuery({ queryKey: key, enabled: detailEnabled, queryFn: ({ signal }) => fetchSeerrTitleDetail(mediaType, tmdbId, signal), placeholderData: authenticated ? getCachedExternalPreview(client, server?.url, session?.user.Id, mediaType, tmdbId) : undefined, retry: 0, refetchOnWindowFocus: true,
    refetchInterval: (query) => ['pending_approval', 'requested', 'downloading', 'available_soon'].includes(query.state.data?.availability ?? '') ? 15_000 : false });
  const feedback = useMutation({ mutationFn: () => submitOrbitFeedback(detail.data!.externalId, 'not_interested'), onSuccess: () => { void client.invalidateQueries({ queryKey: orbitQueryKeys.root }); notify(`Hidden "${detail.data?.title}" from external recommendations`, { tone: 'info' }); }, onError: () => notify('Unable to save recommendation feedback. Try again.', { tone: 'error' }) });
  useEffect(() => { if (detail.data?.title) document.title = `${detail.data.title} | Reel`; }, [detail.data?.title]);
  if (!valid) return <div className="reel-detail-container pt-32"><h1 className="reel-detail-heading">External title unavailable</h1><p className="mt-3 text-text-secondary">This discovery link is invalid.</p><Button asChild variant="secondary" className="mt-6"><Link href="/">Back to Home</Link></Button></div>;
  if (!initialized || !authenticated || status.isPending) return <DetailPending />;
  if (seerrDisabled) {
    return (
      <div className="reel-detail-container min-h-[60dvh] pt-32">
        <h1 className="reel-detail-heading">External title unavailable</h1>
        <p className="mt-3 max-w-lg text-text-secondary">
          Seerr integration is currently disabled.
        </p>
        <div className="mt-6 flex gap-3">
          <Button asChild>
            <Link href="/settings?section=integrations">Open Integrations</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/">Back to Home</Link>
          </Button>
        </div>
      </div>
    );
  }
  if (detail.isPending) return <DetailPending />;
  if (detail.isError || !detail.data) return <div className="reel-detail-container min-h-[60dvh] pt-32"><h1 className="reel-detail-heading">External title unavailable</h1><p className="mt-3 max-w-lg text-text-secondary">{detail.error instanceof Error ? detail.error.message : 'Seerr metadata could not be loaded for this title.'}</p><div className="mt-6 flex gap-3"><Button onClick={() => void detail.refetch()}>Retry</Button><Button asChild variant="secondary"><Link href="/">Back to Home</Link></Button></div></div>;
  const item = detail.data;
  const canRequest = status.data?.enabled === true && status.data.canRequest === true;
  const available = item.availability === 'available' && Boolean(item.jellyfinItemId);
  const trailer = safeTrailerUrl(item.trailerUrl);
  const statusLabel = AVAILABILITY[item.availability] ?? 'Unavailable';
  return <article className="reel-detail-page" data-testid="external-detail-page">
    <CinematicHero title={item.title} backdrop={item.backdropUrl || item.posterUrl} synopsis={item.overview}
      status={<div role="status" aria-live="polite" aria-atomic="true" className="flex items-center gap-2 text-sm text-text-secondary">{available ? <CheckCircle2 className="size-4 text-success" aria-hidden="true" /> : <Clock className="size-4" aria-hidden="true" />}<span>{statusLabel}{item.availability === 'downloading' && typeof item.downloadProgress === 'number' ? ` (${Math.min(100, Math.max(0, item.downloadProgress))}%)` : ''}</span></div>}
      metadata={<>{item.releaseYear && <span>{item.releaseYear}</span>}{item.runtimeMinutes && item.runtimeMinutes > 0 ? <span>{item.runtimeMinutes}m</span> : null}{typeof item.rating === 'number' && Number.isFinite(item.rating) && item.rating > 0 && <span className="inline-flex items-center gap-1.5"><Star className="size-3.5 text-warning" fill="currentColor" aria-hidden="true" />{item.rating.toFixed(1)}<span className="sr-only"> out of 10</span></span>}<span>{item.mediaType === 'tv' ? 'TV Series' : 'Movie'}</span>{item.genres.slice(0, 2).map((genre) => <span key={genre}>{genre}</span>)}</>}
      actions={<>
        {available ? <Button asChild size="lg"><Link href={item.mediaType === 'tv' ? `/item/${item.jellyfinItemId}` : `/watch/${item.jellyfinItemId}`}><Play className="size-4" fill="currentColor" aria-hidden="true" /><span>{item.mediaType === 'tv' ? 'Open in library' : 'Play in Reel'}</span></Link></Button> : item.availability === 'requestable' && canRequest ? <Button size="lg" onClick={() => setRequestOpen(true)}><PlusCircle className="size-4" aria-hidden="true" />{item.mediaType === 'tv' ? 'Request Seasons' : 'Request'}</Button> : item.availability === 'requestable' ? <p className="text-sm text-text-secondary">{status.isPending ? 'Checking request permissions...' : 'Requests are unavailable for this profile.'}</p> : null}
        {trailer && <Button asChild variant="secondary" size="lg"><a href={trailer} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" aria-hidden="true" />Trailer<span className="sr-only"> (opens in a new tab)</span></a></Button>}
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="icon" size="icon" aria-label="More actions"><MoreHorizontal className="size-5" aria-hidden="true" /></Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem disabled={feedback.isPending} onSelect={() => feedback.mutate()}>Not interested</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
      </>} />
    {(item.overview || item.directors.length > 0) && <section className="reel-detail-container reel-detail-about" aria-label="About this title"><div><h2 className="reel-detail-heading">About {item.title}</h2>{item.tagline && <p className="mt-4 font-medium">{item.tagline}</p>}{item.overview && <p className="mt-4 max-w-[66ch] text-sm leading-7 text-text-secondary sm:text-base">{item.overview}</p>}{item.explanation?.summary && <p className="mt-5 text-sm text-text-secondary">{item.explanation.summary}</p>}</div><dl className="space-y-4 text-sm">{item.genres.length > 0 && <div><dt className="text-text-secondary">Genres</dt><dd className="mt-2">{item.genres.join(', ')}</dd></div>}{item.directors.length > 0 && <div><dt className="text-text-secondary">Directed by</dt><dd className="mt-2">{item.directors.join(', ')}</dd></div>}</dl></section>}
    {item.seasons.length > 0 && <section className="reel-detail-container" aria-label="Seasons"><div className="flex flex-wrap items-center justify-between gap-4"><h2 className="reel-detail-heading">Seasons</h2>{canRequest && item.seasons.some((season) => season.status === 'requestable') && <Button variant="secondary" size="sm" onClick={() => setRequestOpen(true)}>Select seasons to request</Button>}</div><ul className="mt-5 divide-y divide-white/10">{item.seasons.map((season) => <li key={season.seasonNumber} className="flex items-center justify-between gap-4 py-5"><div><h3 className="font-medium">{season.name}</h3>{season.episodeCount > 0 && <p className="mt-1 text-sm text-text-secondary">{season.episodeCount} episodes</p>}</div><Badge variant={season.status === 'available' ? 'success' : season.status === 'pending_approval' ? 'warning' : 'neutral'}>{season.status === 'requestable' ? 'Requestable' : (AVAILABILITY[season.status as SeerrAvailabilityState] ?? season.status.replaceAll('_', ' '))}</Badge></li>)}</ul></section>}
    {item.cast.length > 0 && <section className="reel-detail-container" aria-label="Cast"><h2 className="reel-detail-heading">Cast</h2><div className="reel-cast-strip mt-6">{item.cast.map((person, index) => <div key={`${person.name}-${index}`}><div className="aspect-[4/5] overflow-hidden rounded-xl"><JellyfinImage src={person.profileUrl ?? null} alt="" decorative fallbackLabel={person.name} className="h-full w-full" imgClassName="object-top" /></div><p className="mt-3 text-sm font-medium">{person.name}</p>{person.character && <p className="mt-1 text-xs text-text-secondary">{person.character}</p>}</div>)}</div></section>}
    <SeerrRequestDialog open={requestOpen} onOpenChange={setRequestOpen} mediaType={item.mediaType} tmdbId={item.tmdbId} title={item.title} releaseYear={item.releaseYear} overview={item.overview} initialSeasons={item.seasons} onRequested={(availability) => { client.setQueryData(key, { ...item, availability }); void detail.refetch(); }} />
  </article>;
}

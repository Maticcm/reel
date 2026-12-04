'use client';

import { Button } from '@/components/ui/button';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Clock, Download, EyeOff, Play, PlusCircle } from 'lucide-react';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { Badge } from '@/components/ui/badge';
import { useIntentPrefetch } from '@/lib/navigation/prefetch';
import type { SeerrAvailabilityState, SeerrExternalItem } from '@/orbit/seerr/types';
import { SeerrRequestDialog } from './seerr-request-dialog';
import { cn } from '@/lib/utils';

const STATUS_BADGE_CONFIG: Record<
  SeerrAvailabilityState,
  { label: string; variant: 'success' | 'accent' | 'warning' | 'neutral' | 'glass' }
> = {
  available: { label: 'In Library', variant: 'success' },
  available_soon: { label: 'Available Soon', variant: 'neutral' },
  downloading: { label: 'Downloading', variant: 'accent' },
  requested: { label: 'Requested', variant: 'accent' },
  pending_approval: { label: 'Pending Approval', variant: 'warning' },
  requestable: { label: 'Request', variant: 'glass' }
};

export function ExternalMediaCard({
  item,
  canRequest,
  cardDensity = 'comfortable',
  onDismiss
}: {
  item: SeerrExternalItem;
  canRequest: boolean;
  cardDensity?: 'comfortable' | 'compact';
  onDismiss?: (item: SeerrExternalItem) => void;
}) {
  const router = useRouter();
  const [optimisticAvailability, setOptimisticAvailability] = useState<{
    externalId: string;
    base: SeerrAvailabilityState;
    next: SeerrAvailabilityState;
  } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const availability =
    optimisticAvailability &&
    optimisticAvailability.externalId === item.externalId &&
    optimisticAvailability.base === item.availability
      ? optimisticAvailability.next
      : item.availability;

  const badgeInfo = STATUS_BADGE_CONFIG[availability];
  const widthClass =
    cardDensity === 'compact'
      ? 'w-[144px] sm:w-[164px]'
      : 'w-[160px] sm:w-[186px] lg:w-[204px] 2xl:w-[216px]';

  const detailHref =
    availability === 'available' && item.jellyfinItemId
      ? `/item/${item.jellyfinItemId}`
      : `/discover/${item.mediaType}/${item.tmdbId}`;
  const { handlers: prefetchHandlers } = useIntentPrefetch(detailHref);

  return (
    <>
      <article className={cn('group relative shrink-0', widthClass)}>
        <div
          className={cn(
            'relative aspect-[2/3] overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-obsidian-card)]',
            'reel-media-surface transition-[translate,box-shadow] duration-[280ms] ease-[cubic-bezier(0.2,0,0,1)]',
            'group-hover:-translate-y-1 group-hover:shadow-[var(--shadow-obsidian-focus)]',
            'group-focus-within:-translate-y-1 group-focus-within:ring-2 group-focus-within:ring-accent'
          )}
        >
          <Link
            href={detailHref}
            aria-label={item.title}
            {...prefetchHandlers}
            className="block h-full w-full transition-transform duration-150 ease-out active:scale-[0.985] focus-visible:outline-none"
          >
            <JellyfinImage
              src={item.posterUrl}
              alt={item.title}
              fallbackLabel={item.title}
              className="h-full w-full"
              imgClassName="reel-media-image transition-[opacity,scale] duration-[280ms] ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.025]"
            />
          </Link>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-24 bg-gradient-to-t from-black/75 via-black/25 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-90"
          />

          {onDismiss ? (
            <div className="pointer-events-none absolute left-2 top-2 z-30 opacity-0 transition-opacity duration-200 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
              <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label={`Not interested in ${item.title}`}
                onClick={() => onDismiss(item)}
                className="border border-white/15 bg-black/70 text-text-primary backdrop-blur-md hover:border-error/60 hover:text-error"
              >
                <EyeOff className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          ) : null}

          <div className="pointer-events-none absolute right-2 top-2 z-20">
            <Badge variant={badgeInfo.variant} className="text-[10px] px-1.5 py-0.5">
              {availability === 'downloading' && typeof item.downloadProgress === 'number'
                ? `Downloading ${Math.min(100, Math.max(0, Math.round(item.downloadProgress)))}%`
                : badgeInfo.label}
            </Badge>
          </div>

          <div
            data-reel-media-actions="true"
            className={cn(
              'pointer-events-none absolute inset-x-2 bottom-2.5 z-30 flex items-center justify-between gap-1.5',
              'opacity-0 translate-y-1 transition-[opacity,translate] duration-[240ms] ease-[cubic-bezier(0.2,0,0,1)]',
              'group-hover:pointer-events-auto group-hover:opacity-100 group-hover:translate-y-0',
              'group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-focus-within:translate-y-0'
            )}
          >
            {availability === 'available' && item.jellyfinItemId ? (
              <Button
                variant="bare"
                size="custom"
                type="button"
                aria-label={`Play ${item.title}`}
                onClick={() => router.push(`/watch/${item.jellyfinItemId}`)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-ink shadow-md transition-[background-color,transform] duration-150 enabled:active:scale-[0.96] hover:bg-accent-hover cursor-pointer"
              >
                <Play className="size-3.5" fill="currentColor" aria-hidden="true" />
                <span>Play</span>
              </Button>
            ) : availability === 'requestable' && canRequest ? (
              <Button
                variant="bare"
                size="custom"
                type="button"
                aria-label={`Request ${item.title}`}
                onClick={() => setDialogOpen(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-ink shadow-md transition-[background-color,transform] duration-150 enabled:active:scale-[0.96] hover:bg-accent-hover cursor-pointer"
              >
                <PlusCircle className="size-3.5" aria-hidden="true" />
                <span>Request</span>
              </Button>
            ) : (
              <Link
                href={detailHref}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full obsidian-glass-prominent px-3.5 text-xs font-medium text-text-primary transition-transform duration-150 active:scale-[0.96]"
              >
                {availability === 'downloading' ? (
                  <Download className="size-3.5 text-accent" aria-hidden="true" />
                ) : availability === 'pending_approval' ? (
                  <Clock className="size-3.5 text-warning" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-3.5 text-accent" aria-hidden="true" />
                )}
                <span>{badgeInfo.label}</span>
              </Link>
            )}
          </div>
        </div>

        <div className="mt-2.5 px-0.5">
          <Link
            href={detailHref}
            className="block truncate obsidian-type-card text-text-primary transition-colors hover:text-accent"
          >
            {item.title}
          </Link>
          <p className="mt-0.5 truncate obsidian-type-meta text-text-muted">
            {[item.releaseYear, item.mediaType === 'tv' ? 'Series' : 'Movie']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </article>

      <SeerrRequestDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        mediaType={item.mediaType}
        tmdbId={item.tmdbId}
        title={item.title}
        releaseYear={item.releaseYear}
        overview={item.overview}
        onRequested={(nextState) =>
          setOptimisticAvailability({
            externalId: item.externalId,
            base: item.availability,
            next: nextState
          })
        }
      />
    </>
  );
}

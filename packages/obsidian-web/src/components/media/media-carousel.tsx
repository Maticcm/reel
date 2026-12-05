'use client';

import { Button } from '@/components/ui/button';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import useEmblaCarousel from 'embla-carousel-react';
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHorizontalFocusNav } from '@/hooks/use-spatial-nav';
import type { OrbitFeedbackType, OrbitRecommendedItem } from '@/orbit/core/types';
import { MediaCard, type MediaCardOrbitProps } from './media-card';
import { Skeleton } from '@/components/ui/skeleton';

export interface MediaCarouselOrbitMeta {
  recommendationId: string;
  shelfId: string;
  entriesById: Map<string, OrbitRecommendedItem>;
  onFeedback?: (item: BaseItemDto, feedbackType: OrbitFeedbackType | 'clear') => void;
}

export interface MediaCarouselProps {
  title: string;
  subtitle?: string;
  items: BaseItemDto[];
  variant?: 'poster' | 'backdrop';
  viewAllHref?: string;
  loading?: boolean;
  priorityFirst?: boolean;
  orbitMeta?: MediaCarouselOrbitMeta;
}

export function MediaCarousel({
  title,
  subtitle,
  items,
  variant = 'poster',
  viewAllHref,
  loading = false,
  priorityFirst = false,
  orbitMeta
}: MediaCarouselProps) {
  const handleHorizontalKey = useHorizontalFocusNav();
  const keyboardFocusRef = useRef(false);
  const plugins = useMemo(() => [WheelGesturesPlugin()], []);
  const [emblaRef, emblaApi] = useEmblaCarousel(
    {
      align: 'start',
      dragFree: true,
      containScroll: 'trimSnaps',
      slidesToScroll: 'auto',
      watchFocus: false,
      duration: 24
    },
    plugins
  );

  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const syncScrollControls = useCallback(() => {
    if (!emblaApi) return;
    setCanScrollPrev(emblaApi.canScrollPrev());
    setCanScrollNext(emblaApi.canScrollNext());
  }, [emblaApi]);

  const orbitPropsById = useMemo(() => {
    if (!orbitMeta) return null;
    const map = new Map<string, MediaCardOrbitProps>();
    items.forEach((item, idx) => {
      const orbitEntry = item.Id ? orbitMeta.entriesById.get(item.Id) : undefined;
      if (item.Id && orbitEntry) {
        map.set(item.Id, {
          recommendationId: orbitMeta.recommendationId,
          shelfId: orbitMeta.shelfId,
          position: idx,
          explanation: orbitEntry.explanation,
          isExploration: orbitEntry.isExploration,
          userFeedback: orbitEntry.userFeedback,
          onFeedback: orbitMeta.onFeedback
        });
      }
    });
    return map;
  }, [items, orbitMeta]);

  useEffect(() => {
    if (!emblaApi) return;

    emblaApi.on('init', syncScrollControls);
    emblaApi.on('reInit', syncScrollControls);
    emblaApi.on('select', syncScrollControls);
    emblaApi.on('settle', syncScrollControls);

    const frame = window.requestAnimationFrame(syncScrollControls);

    return () => {
      window.cancelAnimationFrame(frame);
      emblaApi.off('init', syncScrollControls);
      emblaApi.off('reInit', syncScrollControls);
      emblaApi.off('select', syncScrollControls);
      emblaApi.off('settle', syncScrollControls);
    };
  }, [emblaApi, syncScrollControls, items.length, loading]);

  if (!loading && items.length === 0) {
    return null;
  }

  return (
    <section
      className={cn('relative py-4 sm:py-5', !priorityFirst && 'reel-shelf-cv')}
      aria-label={title}
    >
      <div className="mx-auto flex max-w-[1680px] 2xl:max-w-[1920px] items-baseline justify-between gap-4 px-4 sm:px-8 lg:px-12">
        <div className="min-w-0">
          <h2 className="obsidian-type-section text-text-primary text-balance">{title}</h2>
          {subtitle ? <p className="mt-0.5 truncate text-xs text-text-muted">{subtitle}</p> : null}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {viewAllHref ? (
            <Link
              href={viewAllHref}
              className="text-xs font-medium text-text-secondary transition-colors hover:text-accent"
            >
              See all
            </Link>
          ) : null}

          <div
            className={cn(
              'hidden md:flex items-center gap-1.5 transition-[opacity,transform] duration-200 ease-out',
              !canScrollPrev && !canScrollNext
                ? 'pointer-events-none opacity-0 scale-95'
                : 'opacity-100 scale-100'
            )}
          >
            <Button
              variant="bare"
              size="custom"
              type="button"
              aria-label={`Scroll ${title} left`}
              aria-disabled={!canScrollPrev}
              tabIndex={canScrollPrev ? undefined : -1}
              onClick={() => {
                if (canScrollPrev) emblaApi?.scrollPrev();
              }}
              className={cn(
                'inline-flex size-9 items-center justify-center rounded-full obsidian-glass-subtle transition-[color,transform,border-color,opacity] duration-150 ease-out',
                canScrollPrev
                  ? 'text-text-secondary hover:border-white/25 hover:text-text-primary enabled:active:scale-[0.96] cursor-pointer'
                  : 'opacity-30 text-text-muted cursor-default focus-visible:opacity-100'
              )}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Button
              variant="bare"
              size="custom"
              type="button"
              aria-label={`Scroll ${title} right`}
              aria-disabled={!canScrollNext}
              tabIndex={canScrollNext ? undefined : -1}
              onClick={() => {
                if (canScrollNext) emblaApi?.scrollNext();
              }}
              className={cn(
                'inline-flex size-9 items-center justify-center rounded-full obsidian-glass-subtle transition-[color,transform,border-color,opacity] duration-150 ease-out',
                canScrollNext
                  ? 'text-text-secondary hover:border-white/25 hover:text-text-primary enabled:active:scale-[0.96] cursor-pointer'
                  : 'opacity-30 text-text-muted cursor-default focus-visible:opacity-100'
              )}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <div className="relative mx-auto mt-2.5 max-w-[1680px] 2xl:max-w-[1920px] px-4 sm:px-8 lg:px-12">
        <div className="relative overflow-hidden">
          <div
            ref={emblaRef}
            onKeyDown={(event) => {
              keyboardFocusRef.current = true;
              handleHorizontalKey(event);
            }}
            onPointerDownCapture={() => { keyboardFocusRef.current = false; }}
            className="overflow-hidden -mt-1 touch-pan-y touch-pinch-zoom"
          >
            <div className="flex gap-3.5 sm:gap-4 pb-4 pt-2 select-none">
              {loading
                ? Array.from({ length: 8 }).map((_, idx) => (
                    <Skeleton
                      key={idx}
                      className={cn(
                        'shrink-0',
                        variant === 'backdrop'
                          ? 'h-[160px] w-[280px] sm:h-[180px] sm:w-[316px]'
                          : 'h-[260px] w-[176px] sm:h-[296px] sm:w-[196px]'
                      )}
                    />
                  ))
                : items.map((item, idx) => (
                    <div
                      key={item.Id ?? idx}
                      className="shrink-0"
                      onFocus={(event) => {
                        // Clicking must not move the card between pointerdown and click.
                        // Embla snap indexes describe groups, not individual cards.
                        if (!emblaApi || (!keyboardFocusRef.current && !event.target.matches(':focus-visible'))) return;
                        emblaApi.rootNode().scrollLeft = 0;
                        const snap = emblaApi.internalEngine().slideRegistry.findIndex((group) => group.includes(idx));
                        if (snap >= 0) emblaApi.scrollTo(snap, true);
                      }}
                    >
                      <MediaCard
                        item={item}
                        variant={variant}
                        priority={priorityFirst && idx < 4}
                        orbit={item.Id ? orbitPropsById?.get(item.Id) : undefined}
                      />
                    </div>
                  ))}
            </div>
          </div>

          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-canvas/80 to-transparent transition-opacity duration-200',
              canScrollPrev ? 'opacity-100' : 'opacity-0'
            )}
          />
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-canvas/80 to-transparent transition-opacity duration-200',
              canScrollNext ? 'opacity-100' : 'opacity-0'
            )}
          />
        </div>
      </div>
    </section>
  );
}

'use client';

import { useState, type ReactNode } from 'react';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';

export interface CinematicHeroProps {
  title: string;
  backdrop: string | null;
  srcSet?: string | null;
  blurhash?: string | null;
  logo?: string | null;
  synopsis?: string | null;
  context?: ReactNode;
  metadata: ReactNode;
  actions: ReactNode;
  progress?: ReactNode;
  status?: ReactNode;
}

/** The scrim is independent of artwork luminance. Nothing animates on route entry. */
export function CinematicHero({
  title,
  backdrop,
  srcSet,
  blurhash,
  logo,
  synopsis,
  context,
  metadata,
  actions,
  progress,
  status
}: CinematicHeroProps) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const showLogo = Boolean(logo && failedLogo !== logo);
  return (
    <section className="reel-detail-hero" aria-label={`${title} overview`} data-testid="media-hero">
      <div className="reel-detail-art" aria-hidden="true">
        {backdrop && (
          <JellyfinImage
            src={backdrop}
            srcSet={srcSet}
            sizes="100vw"
            blurhash={blurhash}
            alt=""
            decorative
            priority
            className="h-full w-full !bg-transparent !outline-none isolate"
            imgClassName="reel-detail-art-image !z-0"
          />
        )}
        <div className="reel-detail-scrim" />
      </div>
      <div className="reel-detail-container relative z-10 w-full">
        <div className="reel-detail-title-block">
          {context && (
            <nav
              aria-label="Media context"
              className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary"
            >
              {context}
            </nav>
          )}
          {status && <div className="mb-4 flex flex-wrap items-center gap-2">{status}</div>}
          {showLogo ? (
            <>
              <div className="mb-5 h-20 max-w-[min(26rem,80vw)] sm:h-24">
                <img
                  src={logo!}
                  alt=""
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  onError={() => setFailedLogo(logo ?? null)}
                  className="h-full w-full object-contain object-left"
                />
              </div>
              <h1 className="sr-only">{title}</h1>
            </>
          ) : (
            <h1 className="reel-detail-title">{title}</h1>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-text-secondary tabular-nums">
            {metadata}
          </div>
          {synopsis && (
            <p className="mt-5 line-clamp-3 max-w-[58ch] text-sm leading-relaxed text-text-primary/90 sm:text-base">
              {synopsis}
            </p>
          )}
          <div
            className="mt-6 flex flex-wrap items-center gap-2.5 sm:gap-3"
            data-testid="media-actions"
          >
            {actions}
          </div>
          {progress && <div className="mt-5 max-w-sm">{progress}</div>}
        </div>
      </div>
    </section>
  );
}

export function DetailPending() {
  return (
    <div
      className="reel-detail-container flex min-h-[55dvh] flex-col justify-center gap-3 pt-24"
      aria-busy="true"
    >
      <h1 className="text-2xl font-semibold">Opening title</h1>
      <p role="status" className="text-sm text-text-secondary">
        Loading details from your library...
      </p>
    </div>
  );
}

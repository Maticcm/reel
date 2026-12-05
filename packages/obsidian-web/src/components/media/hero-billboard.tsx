'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ImageType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { Info, Pause, Play, Star } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { canResumeItem } from '@/lib/jellyfin/items';
import { extractMediaBadges } from '@/lib/jellyfin/media-badges';
import { withUserData } from '@/lib/jellyfin/media-detail';
import { formatRuntime } from '@/lib/jellyfin/time';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useWatchlistStore } from '@/store/watchlist-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { InteractiveIcon } from '@/components/obsidian/interactive-icon';
import { ReelCompactLoader } from '@/components/brand/reel-loader';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { ContextualIconSwap, ProgressiveBlur } from '@/components/obsidian/motion-primitives';

export interface HeroBillboardProps {
  items: BaseItemDto[];
  loading?: boolean;
}

export function HeroBillboard({ items, loading = false }: HeroBillboardProps) {
  const systemReducedMotion = useReducedMotion();
  const reduceMotionOverride = usePreferencesStore((s) => s.reduceMotionOverride);
  const reducedMotion = Boolean(systemReducedMotion || reduceMotionOverride);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

  const pointerDownInProgress = useRef(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const backdropWrapRef = useRef<HTMLDivElement | null>(null);
  const contentWrapRef = useRef<HTMLDivElement | null>(null);

  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const isInMyList = useWatchlistStore((s) => s.isInMyList);
  const toggleMyList = useWatchlistStore((s) => s.toggleMyList);

  const slides = items.slice(0, 5);
  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;
  const activeItem = slides[safeIndex] ?? null;
  const activeItemId = activeItem?.Id;
  const activeUserDataOverride = useWatchlistStore((s) =>
    activeItemId ? s.userDataOverrides[activeItemId] : undefined
  );

  useEffect(() => {
    if (slides.length <= 1 || isPaused || isHovered || reducedMotion) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 9000);

    return () => window.clearInterval(timer);
  }, [slides.length, isPaused, isHovered, reducedMotion]);

  // Lightweight GPU scroll parallax on desktop without bundling GSAP/ScrollTrigger
  useEffect(() => {
    const el = backdropWrapRef.current;
    if (!el || !activeItemId || reducedMotion || typeof window === 'undefined') {
      if (el) el.style.transform = '';
      return;
    }

    const mq = window.matchMedia('(min-width: 1024px) and (prefers-reduced-motion: no-preference)');
    if (!mq.matches) {
      el.style.transform = '';
      return;
    }

    let rafId: number | null = null;
    const syncParallax = () => {
      rafId = null;
      const section = sectionRef.current;
      if (!section || !backdropWrapRef.current) return;
      const maxScroll = Math.max(section.offsetHeight, 1);
      const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      backdropWrapRef.current.style.transform = `translate3d(0, ${(progress * 64).toFixed(1)}px, 0)`;
    };

    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncParallax);
    };

    syncParallax();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      el.style.transform = '';
    };
  }, [activeItemId, reducedMotion]);

  if (loading && !activeItem) {
    return (
      <section
        key="hero-loading"
        className="relative flex min-h-[70dvh] sm:min-h-[76dvh] lg:min-h-[84dvh] max-h-[880px] w-full items-center justify-center"
      >
        <ReelCompactLoader
          layout="centered"
          size="md"
          active
          delayMs={220}
          label="Loading your library…"
        />
      </section>
    );
  }

  if (!activeItem) {
    return (
      <section key="hero-empty" className="relative pt-28 pb-10">
        <div className="mx-auto max-w-[1680px] 2xl:max-w-[1920px] px-4 sm:px-8 lg:px-12">
          <div className="obsidian-glass-medium rounded-[var(--radius-panel)] p-8 sm:p-10">
            <h1 className="obsidian-type-page text-text-primary">Your Reel library</h1>
            <p className="mt-2 max-w-[65ch] text-text-secondary">
              Explore your connected Jellyfin libraries using the navigation bar above or open
              Search to jump straight to any movie, series, or track.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const backdrop = getItemImageUrl(
    server?.url,
    session?.accessToken,
    activeItem,
    ImageType.Backdrop,
    {
      maxWidth: 3840,
      quality: 92
    }
  );
  const logo = getItemImageUrl(server?.url, session?.accessToken, activeItem, ImageType.Logo, {
    maxWidth: 1000,
    quality: 95
  });
  const showLogo = Boolean(logo.url && failedLogoUrl !== logo.url);
  const encodedItemId = activeItem.Id ? encodeURIComponent(activeItem.Id) : null;

  const effectiveActiveItem = withUserData(activeItem, activeUserDataOverride);
  const badges = extractMediaBadges(activeItem);
  const runtime = formatRuntime(activeItem.RunTimeTicks);
  const resumable = Boolean(!effectiveActiveItem.UserData?.Played && canResumeItem(effectiveActiveItem));
  const saved = isInMyList(activeItem.Id);

  return (
    <section
      key="hero-active"
      ref={sectionRef}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setIsHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setIsHovered(false);
      }}
      aria-label="Featured media"
      onPointerDownCapture={() => {
        pointerDownInProgress.current = true;
      }}
      onPointerDown={() => {
        pointerDownInProgress.current = false;
      }}
      onFocus={(event) => {
        // Button can move focus during pointerdown before the browser updates :focus-visible.
        if (!pointerDownInProgress.current && event.target.matches(':focus-visible')) setIsPaused(true);
      }}
      className="relative flex min-h-[70dvh] sm:min-h-[76dvh] lg:min-h-[84dvh] max-h-[880px] w-full items-end overflow-hidden"
    >
      {/* Masked Full-Bleed Backdrop + Directional Cinema Scrims fading smoothly into page blooms */}
      <div className="reel-hero-mask pointer-events-none absolute inset-0 overflow-hidden">
        <div
          ref={backdropWrapRef}
          data-slot="hero-backdrop-parallax"
          className="absolute inset-0 will-change-transform"
        >
          <AnimatePresence initial={false} mode="sync">
            <motion.div
              key={activeItem.Id}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.035 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                opacity: { duration: reducedMotion ? 0.12 : 0.65, ease: [0.22, 1, 0.36, 1] },
                scale: { duration: 9, ease: 'easeOut' }
              }}
              className="hero-backdrop-motion absolute inset-0"
            >
              <JellyfinImage
                src={backdrop.url}
                srcSet={backdrop.srcSet}
                sizes="100vw"
                blurhash={backdrop.blurhash}
                alt=""
                decorative
                priority
                className="h-full w-full outline-none"
                imgClassName="object-center sm:object-[50%_24%]"
              />
            </motion.div>
          </AnimatePresence>
        </div>

        <ProgressiveBlur
          direction="left"
          className="absolute inset-y-0 left-0 w-full sm:w-4/5 lg:w-3/4 opacity-95"
        />
        <ProgressiveBlur direction="top" className="absolute inset-x-0 top-0 h-32 opacity-80" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-canvas/75 via-canvas/25 to-transparent"
        />
      </div>

      {/* Content */}
      <div
        ref={contentWrapRef}
        className="relative z-10 mx-auto flex w-full max-w-[1680px] 2xl:max-w-[1920px] flex-col justify-end gap-6 px-4 pb-12 pt-28 sm:px-8 sm:pb-16 lg:flex-row lg:items-end lg:justify-between lg:px-12"
      >
        <div className="max-w-2xl">
          <motion.div
            key={activeItem.Id}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0.1 : 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="hero-reveal">
              {showLogo ? (
                <div className="mb-4 flex h-24 max-w-[360px] items-end">
                  <img
                    src={logo.url!}
                    alt=""
                    onError={() => setFailedLogoUrl(logo.url ?? null)}
                    className="max-h-24 w-auto object-contain object-left drop-shadow-[0_12px_28px_rgba(0,0,0,0.8)]"
                  />
                  <h1 className="sr-only">{activeItem.Name}</h1>
                </div>
              ) : (
                <h1 className="obsidian-type-hero text-text-primary text-balance drop-shadow-[0_8px_24px_rgba(0,0,0,0.75)]">
                  {activeItem.Name}
                </h1>
              )}
            </div>

            {/* Metadata Line */}
            <div className="hero-reveal mt-4 flex flex-wrap items-center gap-2 text-sm text-text-secondary tabular-nums">
              {activeItem.ProductionYear ? (
                <span className="font-medium text-text-primary">{activeItem.ProductionYear}</span>
              ) : null}
              {activeItem.OfficialRating ? (
                <Badge variant="glass">{activeItem.OfficialRating}</Badge>
              ) : null}
              {runtime ? <span>{runtime}</span> : null}
              {typeof activeItem.CommunityRating === 'number' ? (
                <span className="inline-flex items-center gap-1 text-text-primary">
                  <Star className="size-3.5 text-warning" fill="currentColor" aria-hidden="true" />
                  {activeItem.CommunityRating.toFixed(1)}
                </span>
              ) : null}
              {badges.resolution ? <Badge variant="glass">{badges.resolution}</Badge> : null}
              {badges.hdr ? <Badge variant="accent">{badges.hdr}</Badge> : null}
            </div>

            {activeItem.Overview ? (
              <p className="hero-reveal mt-4 line-clamp-3 max-w-[60ch] text-sm sm:text-base leading-relaxed text-text-secondary text-pretty">
                {activeItem.Overview}
              </p>
            ) : null}
          </motion.div>

          <div className="hero-reveal mt-6 flex flex-wrap items-center gap-3">
            {encodedItemId ? (
              <Button asChild size="lg" variant="primary">
                <Link href={`/watch/${encodedItemId}`}>
                  <Play className="size-4 translate-x-[1px]" fill="currentColor" aria-hidden="true" />
                  <span>{resumable ? 'Resume' : 'Play'}</span>
                </Link>
              </Button>
            ) : null}

            {encodedItemId ? (
              <Button asChild size="lg" variant="glass">
                <Link href={`/item/${encodedItemId}`}>
                  <Info className="size-4" aria-hidden="true" />
                  <span>More info</span>
                </Link>
              </Button>
            ) : null}

            <Button
              variant="glass"
              size="lg"
              disabled={!activeItem.Id}
              aria-label={
                saved
                  ? `Remove ${activeItem.Name} from My List`
                  : `Add ${activeItem.Name} to My List`
              }
              onClick={() => void toggleMyList(activeItem)}
            >
              <InteractiveIcon kind="bookmark" active={saved} />
              <span>{saved ? 'In My List' : 'My List'}</span>
            </Button>
          </div>
        </div>

        {/* Slide Controls + WCAG 2.2.2 Pause/Play Toggle */}
        {slides.length > 1 ? (
          <div className="flex items-center gap-2 self-start lg:self-end rounded-full obsidian-glass-subtle px-2.5 py-1.5">
            {!reducedMotion ? (
              <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                aria-label={isPaused ? 'Resume featured rotation' : 'Pause featured rotation'}
                className="text-text-secondary hover:bg-white/10 hover:text-text-primary"
              >
                <ContextualIconSwap stateKey={isPaused ? 'paused' : 'playing'}>
                  {isPaused ? (
                    <Play className="size-3.5 translate-x-[0.5px]" aria-hidden="true" />
                  ) : (
                    <Pause className="size-3.5" aria-hidden="true" />
                  )}
                </ContextualIconSwap>
              </Button>
            ) : null}

            <div className="flex items-center" role="group" aria-label="Featured slides">
              {slides.map((slide, idx) => {
                const active = idx === safeIndex;
                return (
                  <Button
                    variant="bare"
                    size="custom"
                    key={slide.Id ?? idx}
                    type="button"
                    aria-pressed={active}
                    aria-label={`Show ${slide.Name ?? `slide ${idx + 1}`}`}
                    onClick={() => setActiveIndex(idx)}
                    className={cn(
                      'relative size-11 rounded-full cursor-pointer after:absolute after:left-1/2 after:top-1/2 after:h-1.5 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:transition-[width,background-color] after:duration-200 after:ease-out',
                      active
                        ? 'after:w-7 after:bg-accent'
                        : 'after:w-2 after:bg-white/30 hover:after:bg-white/55'
                    )}
                  />
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

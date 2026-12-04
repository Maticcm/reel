'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { decode as decodeBlurhash } from 'blurhash';
import { Film, Music2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const MAX_LOADED_CACHE = 600;
const loadedImageUrlCache = new Set<string>();

export function markImageLoaded(url: string): void {
  if (loadedImageUrlCache.size >= MAX_LOADED_CACHE) {
    const oldest = loadedImageUrlCache.values().next().value;
    if (oldest) {
      loadedImageUrlCache.delete(oldest);
    }
  }
  loadedImageUrlCache.add(url);
}

export interface JellyfinImageProps {
  src: string | null;
  srcSet?: string | null;
  sizes?: string;
  blurhash?: string | null;
  alt: string;
  decorative?: boolean;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  fallbackLabel?: string;
  fallbackKind?: 'media' | 'music';
}

export function JellyfinImage({
  src,
  srcSet,
  sizes,
  blurhash,
  alt,
  decorative = false,
  className,
  imgClassName,
  priority = false,
  fallbackLabel,
  fallbackKind = 'media'
}: JellyfinImageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [failedResponsiveSource, setFailedResponsiveSource] = useState<{
    src: string | null;
    srcSet: string;
  } | null>(null);
  const retryingBase = failedResponsiveSource !== null &&
    failedResponsiveSource.src === src &&
    failedResponsiveSource.srcSet === srcSet;
  const activeSrcSet = retryingBase ? undefined : srcSet ?? undefined;

  const wasPreviouslyCached = Boolean(src && loadedImageUrlCache.has(src));
  const isLoaded = Boolean(src && (wasPreviouslyCached || loadedSrc === src));
  const hasFailed = !src || failedSrc === src;
  const shouldDecodeBlurhash = Boolean(priority && blurhash && !wasPreviouslyCached && !isLoaded);

  useIsomorphicLayoutEffect(() => {
    const img = imgRef.current;
    if (!src || !img || wasPreviouslyCached) {
      return;
    }

    if (img.complete && img.naturalWidth > 0) {
      markImageLoaded(src);
      const frame = window.requestAnimationFrame(() => {
        setLoadedSrc(src);
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [src, wasPreviouslyCached, retryingBase]);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!shouldDecodeBlurhash || !canvas || !blurhash) {
      return;
    }

    try {
      const width = 32;
      const height = 32;
      const pixels = decodeBlurhash(blurhash, width, height);
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        return;
      }

      const imageData = ctx.createImageData(width, height);
      imageData.data.set(pixels);
      ctx.putImageData(imageData, 0, 0);
    } catch {
      // Ignore malformed blurhash strings gracefully.
    }
  }, [shouldDecodeBlurhash, blurhash]);

  return (
    <div
      className={cn(
        '@container relative overflow-hidden bg-surface obsidian-img-outline',
        className
      )}
    >
      {shouldDecodeBlurhash ? (
        <canvas
          ref={canvasRef}
          width={32}
          height={32}
          aria-hidden="true"
          className={cn(
            'absolute inset-0 h-full w-full scale-105 object-cover transition-opacity duration-200 ease-out',
            isLoaded ? 'opacity-0' : 'opacity-100'
          )}
        />
      ) : null}

      {hasFailed ? (
        <div
          aria-hidden={decorative ? 'true' : undefined}
          data-slot="reel-poster-fallback"
          className="relative flex h-full w-full flex-col items-center justify-center gap-1 @[96px]:gap-2.5 overflow-hidden bg-[#0B0E13] p-1.5 @[96px]:p-4 text-center"
        >
          <div
            aria-hidden="true"
            className="reel-bloom-1 pointer-events-none absolute -top-1/4 -left-1/4 h-[110%] w-[110%] rounded-full"
            style={{
              background:
                'radial-gradient(circle at center, rgba(0, 168, 225, 0.22) 0%, rgba(14, 116, 144, 0.08) 46%, transparent 72%)'
            }}
          />
          <div
            aria-hidden="true"
            className="reel-bloom-2 pointer-events-none absolute -bottom-1/4 -right-1/4 h-[105%] w-[105%] rounded-full"
            style={{
              background:
                'radial-gradient(circle at center, rgba(56, 97, 232, 0.18) 0%, rgba(30, 58, 138, 0.07) 48%, transparent 74%)'
            }}
          />
          <div className="relative z-10 inline-flex size-7 @[96px]:size-11 items-center justify-center rounded-full border border-white/15 bg-elevated/80 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            {fallbackKind === 'music' || fallbackLabel === '♪' ? (
              <Music2 className="size-3.5 @[96px]:size-5 text-accent" aria-hidden="true" />
            ) : (
              <Film className="size-3.5 @[96px]:size-5 text-accent" aria-hidden="true" />
            )}
          </div>
          {fallbackLabel && fallbackLabel !== '♪' ? (
            <span className="relative z-10 hidden @[96px]:line-clamp-2 max-w-[90%] text-xs font-medium text-text-secondary">
              {fallbackLabel}
            </span>
          ) : null}
        </div>
      ) : (
        <img
          key={retryingBase ? 'base' : 'responsive'}
          ref={imgRef}
          src={src ?? ''}
          srcSet={activeSrcSet}
          sizes={activeSrcSet ? sizes : undefined}
          alt={decorative ? '' : alt}
          aria-hidden={decorative ? 'true' : undefined}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          onLoad={() => {
            if (src) {
              markImageLoaded(src);
            }
            setLoadedSrc(src);
          }}
          onError={({ currentTarget }) => {
            if (activeSrcSet && currentTarget.currentSrc !== currentTarget.src) {
              setFailedResponsiveSource({ src, srcSet: activeSrcSet });
            } else {
              setFailedSrc(src);
            }
          }}
          className={cn(
            'relative z-10 h-full w-full object-cover',
            !wasPreviouslyCached && 'transition-opacity duration-200 ease-out',
            isLoaded ? 'opacity-100' : 'opacity-0',
            imgClassName
          )}
        />
      )}
    </div>
  );
}

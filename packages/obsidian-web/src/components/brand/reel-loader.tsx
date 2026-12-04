'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAnimationVisibility } from '@/lib/loading/use-animation-visibility';
import { useDelayedLoading } from '@/lib/loading/use-delayed-loading';
import { cn } from '@/lib/utils';
import { usePreferencesStore } from '@/store/preferences-store';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
function subscribeReducedMotion(callback: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}
const getReducedMotion = () => window.matchMedia(REDUCED_MOTION_QUERY).matches;
const getServerReducedMotion = () => false;

export type ReelLoaderVariant = 'fullscreen' | 'compact' | 'button' | 'buffering';
export type ReelLoaderSize = 'xs' | 'sm' | 'md' | 'lg';
export type ReelLoaderTone = 'brand' | 'current' | 'subtle';

export interface ReelLoaderProps {
  variant?: ReelLoaderVariant;
  size?: ReelLoaderSize;
  tone?: ReelLoaderTone;
  label?: string;
  decorative?: boolean;
  className?: string;
}

const TWIN_SIZE_CLASSES: Record<ReelLoaderSize, string> = {
  xs: 'h-7 w-[52px]',
  sm: 'h-8 w-[60px]',
  md: 'h-12 w-[90px]',
  lg: 'h-[72px] w-[135px] sm:h-20 sm:w-[150px] 2xl:h-24 2xl:w-[180px]'
};

const SPOOL_SIZE_CLASSES: Record<ReelLoaderSize, string> = {
  xs: 'size-3.5',
  sm: 'size-4',
  md: 'size-5',
  lg: 'size-6'
};

// Geometrically C1-continuous closed figure-8 tape tangent to two r=18 spools at (33,32) and (87,32).
const INFINITE_TAPE_PATH =
  'M 45 45.416 A 18 18 0 1 1 45 18.584 L 75 45.416 A 18 18 0 1 0 75 18.584 Z';

function TwinReelMark({
  variant,
  sizeClass,
  animated,
  className
}: {
  variant: 'fullscreen' | 'compact';
  sizeClass: string;
  animated: boolean;
  className?: string;
}) {
  const reactId = useId().replace(/:/g, '');
  const ribbonGradientId = `reel-tape-grad-${reactId}`;
  const haloGradientId = `reel-halo-grad-${reactId}`;
  const isHero = variant === 'fullscreen';

  const renderSpoolRotor = (cx: number, cy: number, rotorClass: string, initialDeg = 0) => (
    <g
      className={animated ? rotorClass : undefined}
      style={{ transformOrigin: `${cx}px ${cy}px` }}
    >
      <g transform={initialDeg ? `rotate(${initialDeg} ${cx} ${cy})` : undefined}>
        {/* Precision circular tie-ring locks fill-box center to (cx, cy) */}
        <circle
          cx={cx}
          cy={cy}
          r={11.5}
          stroke="#F5F6F7"
          strokeOpacity={0.28}
          strokeWidth={1.15}
        />
        {/* 3 cinema-reel aperture spokes at 120 deg intervals */}
        <path
          d={`M ${cx} ${cy - 4.4} L ${cx} ${cy - 11.2}`}
          stroke="#F5F6F7"
          strokeOpacity={0.86}
          strokeWidth={1.7}
          strokeLinecap="round"
        />
        <path
          d={`M ${cx + 3.81} ${cy + 2.2} L ${cx + 9.7} ${cy + 5.6}`}
          stroke="#F5F6F7"
          strokeOpacity={0.86}
          strokeWidth={1.7}
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - 3.81} ${cy + 2.2} L ${cx - 9.7} ${cy + 5.6}`}
          stroke="#F5F6F7"
          strokeOpacity={0.86}
          strokeWidth={1.7}
          strokeLinecap="round"
        />
        {/* Central machined metallic collar */}
        <circle
          cx={cx}
          cy={cy}
          r={5.2}
          fill="#08090B"
          stroke="#F5F6F7"
          strokeOpacity={0.62}
          strokeWidth={1.25}
        />
      </g>
    </g>
  );

  return (
    <svg
      viewBox="0 0 120 64"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0 overflow-visible', sizeClass, className)}
    >
      <defs>
        <linearGradient id={ribbonGradientId} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#00A8E1" />
          <stop offset="52%" stopColor="#5CD6FF" />
          <stop offset="78%" stopColor="#F5F6F7" />
          <stop offset="100%" stopColor="#00A8E1" />
        </linearGradient>
        {isHero ? (
          <radialGradient id={haloGradientId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#00A8E1" stopOpacity={0.22} />
            <stop offset="55%" stopColor="#00A8E1" stopOpacity={0.07} />
            <stop offset="100%" stopColor="#00A8E1" stopOpacity={0} />
          </radialGradient>
        ) : null}
      </defs>

      {isHero ? (
        <ellipse
          cx={60}
          cy={32}
          rx={58}
          ry={27}
          fill={`url(#${haloGradientId})`}
          className={animated ? 'reel-loader-halo' : undefined}
          style={{ transformOrigin: '60px 32px' }}
        />
      ) : null}

      {/* Machined spool platters */}
      <circle
        cx={33}
        cy={32}
        r={14.8}
        fill="#141619"
        fillOpacity={0.92}
        stroke="rgba(255,255,255,0.09)"
        strokeWidth={0.9}
      />
      <circle
        cx={87}
        cy={32}
        r={14.8}
        fill="#141619"
        fillOpacity={0.92}
        stroke="rgba(255,255,255,0.09)"
        strokeWidth={0.9}
      />

      {/* Base infinity tape track */}
      <path
        d={INFINITE_TAPE_PATH}
        stroke="#F5F6F7"
        strokeOpacity={isHero ? 0.16 : 0.22}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />

      {/* Rotating cinema rotors */}
      {renderSpoolRotor(33, 32, 'reel-rotor-cw', 0)}
      {renderSpoolRotor(87, 32, 'reel-rotor-ccw', 60)}

      {/* Luminous flowing magnetic/film ribbon (or calm static diagonal highlight in reduced motion) */}
      {animated ? (
        <>
          <path
            d={INFINITE_TAPE_PATH}
            pathLength={100}
            stroke="#00A8E1"
            strokeOpacity={0.22}
            strokeWidth={4.4}
            strokeLinecap="round"
            strokeDasharray="24 76"
            className="reel-tape-flow"
          />
          <path
            d={INFINITE_TAPE_PATH}
            pathLength={100}
            stroke={`url(#${ribbonGradientId})`}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeDasharray="24 76"
            className="reel-tape-flow"
          />
          <path
            d={INFINITE_TAPE_PATH}
            pathLength={100}
            stroke="#00A8E1"
            strokeOpacity={0.48}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeDasharray="14 86"
            className="reel-tape-flow-echo"
          />
        </>
      ) : (
        <path
          d="M 45 18.584 L 75 45.416"
          stroke="#00A8E1"
          strokeOpacity={0.95}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      )}

      {/* Precision concentric Azure spindle pins matching ReelLogo */}
      <circle cx={33} cy={32} r={2.25} fill="#00A8E1" />
      <circle cx={33} cy={32} r={0.8} fill="#F5F6F7" fillOpacity={0.85} />
      <circle cx={87} cy={32} r={2.25} fill="#00A8E1" />
      <circle cx={87} cy={32} r={0.8} fill="#F5F6F7" fillOpacity={0.85} />
    </svg>
  );
}

function SingleSpoolMark({
  sizeClass,
  tone,
  animated,
  className
}: {
  sizeClass: string;
  tone: ReelLoaderTone;
  animated: boolean;
  className?: string;
}) {
  const trackStroke =
    tone === 'current' ? 'currentColor' : tone === 'subtle' ? '#A8ABB2' : '#F5F6F7';
  const accentStroke = tone === 'current' ? 'currentColor' : '#00A8E1';

  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', sizeClass, className)}
    >
      <circle
        cx={14}
        cy={14}
        r={10.2}
        stroke={trackStroke}
        strokeOpacity={tone === 'current' ? 0.24 : 0.2}
        strokeWidth={2.2}
      />

      <g
        className={animated ? 'reel-spool-spin' : undefined}
        style={{ transformOrigin: '14px 14px' }}
      >
        <circle
          cx={14}
          cy={14}
          r={6.2}
          stroke={trackStroke}
          strokeOpacity={tone === 'current' ? 0.42 : 0.35}
          strokeWidth={1.35}
        />
        <path
          d="M 14 11.4 L 14 8"
          stroke={trackStroke}
          strokeOpacity={0.92}
          strokeWidth={1.75}
          strokeLinecap="round"
        />
        <path
          d="M 16.25 15.3 L 19.2 17"
          stroke={trackStroke}
          strokeOpacity={0.92}
          strokeWidth={1.75}
          strokeLinecap="round"
        />
        <path
          d="M 11.75 15.3 L 8.8 17"
          stroke={trackStroke}
          strokeOpacity={0.92}
          strokeWidth={1.75}
          strokeLinecap="round"
        />
      </g>

      {animated ? (
        <circle
          cx={14}
          cy={14}
          r={10.2}
          pathLength={100}
          stroke={accentStroke}
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeDasharray="34 66"
          className="reel-spool-ribbon"
        />
      ) : (
        <path
          d="M 14 3.8 A 10.2 10.2 0 0 1 22.83 19.1"
          stroke={accentStroke}
          strokeWidth={2.6}
          strokeLinecap="round"
        />
      )}

      <circle cx={14} cy={14} r={2} fill={accentStroke} />
    </svg>
  );
}

/**
 * Signature Infinite Reel loading emblem scaling smoothly from inline buttons up to
 * full-screen cinema initialization. Respects OS + in-app reduced motion and pauses off-screen.
 */
export function ReelLoader({
  variant = 'compact',
  size,
  tone,
  label = 'Loading…',
  decorative = false,
  className
}: ReelLoaderProps) {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  // Match the server markup during hydration, then read the OS preference.
  // CSS already suppresses motion before hydration for reduced-motion users.
  const osReduced = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, getServerReducedMotion);
  const prefReduced = usePreferencesStore((s) => s.reduceMotionOverride);
  const isReduced = Boolean(osReduced || prefReduced);

  const { paused } = useAnimationVisibility(rootRef, !isReduced);
  const animated = !isReduced;

  const resolvedSize: ReelLoaderSize =
    size ??
    (variant === 'fullscreen'
      ? 'lg'
      : variant === 'compact'
        ? 'md'
        : variant === 'button'
          ? 'sm'
          : 'sm');

  const resolvedTone: ReelLoaderTone =
    tone ?? (variant === 'button' ? 'current' : 'brand');

  const isTwin = variant === 'fullscreen' || variant === 'compact';

  return (
    <span
      ref={rootRef}
      data-slot="reel-loader"
      data-variant={variant}
      data-reel-motion={isReduced ? 'reduced' : 'active'}
      data-reel-paused={paused ? 'true' : 'false'}
      role={decorative ? undefined : 'status'}
      aria-live={decorative ? undefined : 'polite'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      className={cn('inline-flex items-center justify-center select-none', className)}
    >
      {isTwin ? (
        <TwinReelMark
          variant={variant}
          sizeClass={TWIN_SIZE_CLASSES[resolvedSize]}
          animated={animated}
        />
      ) : (
        <SingleSpoolMark
          sizeClass={SPOOL_SIZE_CLASSES[resolvedSize]}
          tone={resolvedTone}
          animated={animated}
        />
      )}
    </span>
  );
}

export interface ReelStartupScreenProps {
  label?: string;
  detail?: string;
  delayMs?: number;
  stallTimeoutMs?: number;
  error?: string | null;
  onRetry?: () => void;
  onFallback?: () => void;
  fallbackLabel?: string;
  backdropMode?: 'canvas' | 'black';
  className?: string;
}

/**
 * Full-screen signature loader for genuine blocking initialization (auth restoration
 * or cold cinema player setup). Delayed past `delayMs` so quick boots never flash.
 */
export function ReelStartupScreen({
  label = 'Restoring your session…',
  detail,
  delayMs = 180,
  stallTimeoutMs = 8000,
  error = null,
  onRetry,
  onFallback,
  fallbackLabel = 'Open Sign In',
  backdropMode = 'canvas',
  className
}: ReelStartupScreenProps) {
  const visibleLoader = useDelayedLoading(!error, delayMs);
  const [stalled, setStalled] = useState(false);

  const [prevError, setPrevError] = useState(error);
  if (error !== prevError) {
    setPrevError(error);
    if (!error) {
      setStalled(false);
    }
  }

  useEffect(() => {
    if (error || stallTimeoutMs <= 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setStalled(true);
    }, stallTimeoutMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [error, stallTimeoutMs]);

  const showRecovery = Boolean(error || stalled);

  return (
    <div
      data-slot="reel-startup-screen"
      aria-busy={!error}
      className={cn(
        'relative flex min-h-dvh w-full flex-col items-center justify-center px-6 py-10',
        backdropMode === 'black' ? 'bg-black' : 'bg-transparent',
        className
      )}
    >
      <span className="sr-only" role="status">
        {error || label}
      </span>

      {error ? (
        <div
          role="alert"
          className="reel-fade-enter obsidian-glass-prominent w-full max-w-md rounded-[var(--radius-dialog)] p-6 text-center shadow-[var(--shadow-obsidian-focus)]"
        >
          <div className="mx-auto mb-3 inline-flex size-10 items-center justify-center rounded-full bg-error/15 text-error">
            <AlertCircle className="size-5" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-text-primary">Unable to start Reel</h1>
          <p className="mt-1.5 text-sm text-text-secondary text-pretty">{error}</p>
          {(onRetry || onFallback) ? (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {onRetry ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setStalled(false);
                    onRetry();
                  }}
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  <span>Retry</span>
                </Button>
              ) : null}
              {onFallback ? (
                <Button variant="secondary" size="sm" onClick={onFallback}>
                  {fallbackLabel}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : visibleLoader ? (
        <div className="reel-fade-enter flex flex-col items-center text-center">
          <ReelLoader variant="fullscreen" size="lg" decorative />
          <p className="mt-5 text-sm font-semibold tracking-[-0.02em] text-text-primary">
            Reel
          </p>
          <p className="mt-1 text-xs text-text-secondary">{label}</p>
          {detail ? <p className="mt-0.5 text-[11px] text-text-muted">{detail}</p> : null}

          {showRecovery && (onRetry || onFallback) ? (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              {onRetry ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setStalled(false);
                    onRetry();
                  }}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </Button>
              ) : null}
              {onFallback ? (
                <Button size="sm" variant="glass" onClick={onFallback}>
                  {fallbackLabel}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export interface ReelCompactLoaderProps {
  active?: boolean;
  delayMs?: number;
  layout?: 'centered' | 'inline';
  size?: 'sm' | 'md';
  label?: string;
  detail?: string;
  error?: string | null;
  onRetry?: () => void;
  className?: string;
}

/**
 * Compact Infinite Reel loader for panels, dialogs, shelves, and slow background lookups.
 * Renders actionable error recovery instead of staying stuck on failures.
 */
export function ReelCompactLoader({
  active = true,
  delayMs = 180,
  layout = 'centered',
  size = 'md',
  label = 'Loading…',
  detail,
  error = null,
  onRetry,
  className
}: ReelCompactLoaderProps) {
  const showLoader = useDelayedLoading(active && !error, delayMs);

  if (error) {
    return (
      <div
        role="alert"
        data-slot="reel-compact-error"
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-error/35 bg-error/10 px-4 py-3 text-xs text-error',
          layout === 'centered' && 'mx-auto max-w-md',
          className
        )}
      >
        <span className="text-pretty">{error}</span>
        {onRetry ? (
          <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        ) : null}
      </div>
    );
  }

  if (!showLoader) {
    return null;
  }

  if (layout === 'inline') {
    return (
      <div
        role="status"
        aria-live="polite"
        data-slot="reel-compact-loader"
        className={cn('inline-flex items-center gap-2.5 text-xs text-text-secondary', className)}
      >
        <ReelLoader variant="compact" size={size === 'sm' ? 'xs' : 'sm'} decorative />
        <div className="min-w-0">
          <span className="font-medium text-text-primary/90">{label}</span>
          {detail ? <span className="ml-1.5 text-text-muted">{detail}</span> : null}
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-slot="reel-compact-loader"
      className={cn('flex flex-col items-center justify-center gap-2.5 py-6 text-center', className)}
    >
      <ReelLoader variant="compact" size={size === 'sm' ? 'sm' : 'md'} decorative />
      <div className="space-y-0.5">
        <p className="text-xs font-medium text-text-secondary">{label}</p>
        {detail ? <p className="text-[11px] text-text-muted">{detail}</p> : null}
      </div>
    </div>
  );
}

/**
 * Compact single-spool loader shaped to drop into fixed-geometry buttons and pills.
 */
export function ReelButtonLoader({
  tone = 'current',
  size = 'sm',
  className
}: {
  tone?: ReelLoaderTone;
  size?: ReelLoaderSize;
  className?: string;
}) {
  return (
    <ReelLoader
      variant="button"
      size={size}
      tone={tone}
      decorative
      className={className}
    />
  );
}

export interface ReelBufferingIndicatorProps {
  surface: 'video-initial' | 'video-buffering' | 'music';
  active: boolean;
  delayMs?: number;
  label?: string;
  className?: string;
  dataTestId?: string;
}

/**
 * Non-intrusive buffering indicator tailored to cinema video and music interfaces.
 * Defers brief stalls so micro-buffers never flicker and clears immediately on ready.
 */
export function ReelBufferingIndicator({
  surface,
  active,
  delayMs,
  label,
  className,
  dataTestId
}: ReelBufferingIndicatorProps) {
  const defaultDelay =
    surface === 'video-initial' ? 120 : surface === 'video-buffering' ? 350 : 280;
  const visible = useDelayedLoading(active, delayMs ?? defaultDelay);

  if (!visible) {
    return null;
  }

  if (surface === 'music') {
    return (
      <span
        data-testid={dataTestId}
        data-slot="reel-buffering-music"
        role="status"
        aria-live="polite"
        className={cn(
          'reel-fade-enter inline-flex items-center gap-1.5 text-[11px] font-medium text-accent',
          className
        )}
      >
        <ReelLoader variant="buffering" size="xs" tone="brand" decorative />
        <span>{label ?? 'Buffering'}</span>
      </span>
    );
  }

  if (surface === 'video-initial') {
    return (
      <div
        data-testid={dataTestId}
        data-slot="reel-buffering-video-initial"
        role="status"
        aria-live="polite"
        className={cn(
          'reel-fade-enter pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4',
          className
        )}
      >
        <div className="obsidian-glass-prominent flex items-center gap-3.5 rounded-full px-5 py-2.5 text-sm font-medium text-text-primary ring-1 ring-white/15">
          <ReelLoader variant="compact" size="xs" decorative />
          <span>{label ?? 'Preparing stream…'}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={dataTestId}
      data-slot="reel-buffering-video"
      role="status"
      aria-live="polite"
      className={cn(
        'reel-fade-enter pointer-events-none absolute inset-x-0 top-[max(6.25rem,12%)] z-20 flex justify-center px-4',
        className
      )}
    >
      <div className="obsidian-glass-prominent flex items-center gap-2.5 rounded-full px-4 py-2 text-xs sm:text-sm font-medium text-text-primary ring-1 ring-white/15">
        <ReelLoader variant="buffering" size="sm" tone="brand" decorative />
        <span>{label ?? 'Buffering…'}</span>
      </div>
    </div>
  );
}

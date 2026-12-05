'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RadioGroup } from 'radix-ui';
import { cn } from '@/lib/utils';
import { usePreferencesStore } from '@/store/preferences-store';

export interface BlurFadeProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  yOffset?: number;
}

/**
 * Instant wrapper preserving export compatibility without route fade/slide jitter.
 */
export function BlurFade({ children, className }: BlurFadeProps) {
  return <div className={className}>{children}</div>;
}

export interface ProgressiveBlurProps {
  direction?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}

/**
 * Multi-step mask scrim for hero edge blending and sticky navigation chrome.
 */
export function ProgressiveBlur({ direction = 'bottom', className }: ProgressiveBlurProps) {
  const gradients: Record<'top' | 'bottom' | 'left' | 'right', string> = {
    bottom: 'linear-gradient(to bottom, transparent 0%, rgba(8,9,11,0.55) 55%, #08090B 100%)',
    top: 'linear-gradient(to top, transparent 0%, rgba(8,9,11,0.45) 60%, rgba(8,9,11,0.88) 100%)',
    left: 'linear-gradient(to left, transparent 0%, rgba(8,9,11,0.5) 55%, rgba(8,9,11,0.92) 100%)',
    right: 'linear-gradient(to right, transparent 0%, rgba(8,9,11,0.5) 55%, rgba(8,9,11,0.92) 100%)'
  };

  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none select-none', className)}
      style={{ background: gradients[direction] }}
    />
  );
}

/**
 * Restrained single-accent perimeter beam for Up-Next countdown and active playback cards.
 */
export function BorderBeam({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] p-[1px]',
        className
      )}
      style={{
        WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
        WebkitMaskComposite: 'xor',
        maskComposite: 'exclude'
      }}
    >
      <div
        className="obsidian-border-beam-spin absolute -inset-[120%] opacity-75"
        style={{
          background:
            'conic-gradient(from 0deg, transparent 0deg, transparent 275deg, rgba(0,168,225,0.85) 325deg, rgba(255,255,255,0.45) 345deg, transparent 360deg)'
        }}
      />
    </div>
  );
}

export interface SpringTabItem {
  id: string;
  label: string;
  href?: string;
  count?: number;
}

export interface SpringTabsProps {
  items: SpringTabItem[];
  activeId: string;
  layoutId: string;
  onChange?: (id: string) => void;
  onItemPrefetch?: (item: SpringTabItem) => void;
  className?: string;
  label?: string;
  disabled?: boolean;
}

const arrowSteps: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/**
 * Smooth UI-inspired spring pill switcher supporting both Next.js links and callback tabs.
 */
export function SpringTabs({
  items,
  activeId,
  layoutId,
  onChange,
  onItemPrefetch,
  className,
  label = layoutId.replaceAll('-', ' '),
  disabled = false
}: SpringTabsProps) {
  const systemReducedMotion = useReducedMotion();
  const reduceMotionOverride = usePreferencesStore((state) => state.reduceMotionOverride);
  const reduced = systemReducedMotion || reduceMotionOverride;

  const rootClass = cn(
    'inline-flex max-w-full items-center gap-1 overflow-x-auto obsidian-scrollbar-hidden rounded-full border border-white/12 bg-surface p-1',
    className
  );
  const controls = items.map((item) => {
    const isActive = item.id === activeId;
    const itemClass = cn(
      'relative inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-3.5 py-1.5 text-sm font-medium transition-[color,transform] duration-150 ease-out active:scale-[0.97] cursor-pointer',
      isActive ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary'
    );
    const inner = (
      <>
        {isActive && (
          <motion.span
            layoutId={reduced ? undefined : layoutId}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 }}
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-elevated shadow-[0_1px_0_0_rgba(255,255,255,0.14)_inset,0_2px_8px_rgba(0,0,0,0.35)]"
          />
        )}
        <span className="relative z-10 flex items-center gap-1.5 whitespace-nowrap">
          <span>{item.label}</span>
          {typeof item.count === 'number' && (
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] text-text-secondary tabular-nums">
              {item.count}
            </span>
          )}
        </span>
      </>
    );
    return item.href ? (
      <Link
        key={item.id}
        href={item.href}
        aria-current={isActive ? 'page' : undefined}
        onMouseEnter={() => onItemPrefetch?.(item)}
        onFocus={() => onItemPrefetch?.(item)}
        onTouchStart={() => onItemPrefetch?.(item)}
        className={itemClass}
      >
        {inner}
      </Link>
    ) : (
      <RadioGroup.Item key={item.id} value={item.id} aria-label={item.label} className={itemClass}>
        {inner}
      </RadioGroup.Item>
    );
  });
  return onChange ? (
    <RadioGroup.Root
      value={activeId}
      onValueChange={(value) => {
        if (value) onChange(value);
      }}
      aria-label={label}
      disabled={disabled}
      onKeyDownCapture={(event) => {
        const step = arrowSteps[event.key];
        if (!step || disabled || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

        const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]'));
        const current = options.findIndex((option) => option === event.target);
        if (current < 0) return;

        const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
        const rtl = horizontal && getComputedStyle(event.currentTarget).direction === 'rtl';
        const next = options[(current + (rtl ? -step : step) + options.length) % options.length];
        if (!next) return;

        event.preventDefault();
        next.focus({ preventScroll: true });
        const group = event.currentTarget;
        if (group.scrollWidth > group.clientWidth) {
          const viewportLeft = group.getBoundingClientRect().left + group.clientLeft;
          const viewportRight = viewportLeft + group.clientWidth;
          const option = next.getBoundingClientRect();
          if (option.left < viewportLeft) {
            group.scrollBy({ left: option.left - viewportLeft, behavior: 'instant' });
          } else if (option.right > viewportRight) {
            group.scrollBy({ left: option.right - viewportRight, behavior: 'instant' });
          }
        }
        next.click();
      }}
      className={rootClass}
    >
      {controls}
    </RadioGroup.Root>
  ) : (
    <nav aria-label={label} className={rootClass}>
      {controls}
    </nav>
  );
}

export interface ContextualIconSwapProps {
  stateKey: string;
  children: ReactNode;
  className?: string;
}

/**
 * Optical icon cross-fade matching exact skill timings:
 * scale 0.25 -> 1, opacity 0 -> 1, blur 4px -> 0px, spring bounce 0.
 */
export function ContextualIconSwap({ stateKey, children, className }: ContextualIconSwapProps) {
  const systemReducedMotion = useReducedMotion();
  const reduceMotionOverride = usePreferencesStore((state) => state.reduceMotionOverride);
  const reduced = Boolean(systemReducedMotion || reduceMotionOverride);

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={stateKey}
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.25, filter: 'blur(4px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.25, filter: 'blur(4px)' }}
        transition={reduced ? { duration: 0.08 } : { type: 'spring', duration: 0.3, bounce: 0 }}
        className={cn('inline-flex items-center justify-center', className)}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

export interface DynamicStatusPillProps {
  label: string;
  detail?: string;
  tone?: 'accent' | 'success' | 'warning' | 'neutral';
  icon?: ReactNode;
  className?: string;
}

export function DynamicStatusPill({
  label,
  detail,
  tone = 'accent',
  icon,
  className
}: DynamicStatusPillProps) {
  const dotColors: Record<'accent' | 'success' | 'warning' | 'neutral', string> = {
    accent: 'bg-accent',
    success: 'bg-success',
    warning: 'bg-warning',
    neutral: 'bg-text-secondary'
  };

  return (
    <div
      className={cn(
        'inline-flex items-center gap-2 rounded-full obsidian-glass-subtle px-3.5 py-1.5 text-xs font-medium text-text-primary',
        className
      )}
    >
      {icon ?? <span aria-hidden="true" className={cn('size-2 rounded-full', dotColors[tone])} />}
      <span>{label}</span>
      {detail ? <span className="text-text-secondary truncate max-w-48">{detail}</span> : null}
    </div>
  );
}

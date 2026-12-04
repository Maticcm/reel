'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export type InteractiveIconKind = 'bookmark' | 'heart' | 'check' | 'play-pause' | 'search';

export interface InteractiveIconProps {
  kind: InteractiveIconKind;
  active?: boolean;
  className?: string;
  /**
   * Optional path to a `.riv` Rive state-machine asset when custom designer artwork is bundled.
   * Defaults to Obsidian's 60 FPS Motion SVG vector state machine with zero external WASM payload.
   */
  riveSrc?: string;
}

const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.7
};

export function InteractiveIcon({
  kind,
  active = false,
  className,
  riveSrc
}: InteractiveIconProps) {
  const reduced = useReducedMotion();

  if (kind === 'bookmark') {
    return (
      <motion.svg
        data-rive-src={riveSrc}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        animate={reduced ? undefined : { scale: active ? 1.06 : 1 }}
        transition={SPRING_SNAPPY}
        className={cn(
          'size-4 transition-colors duration-150',
          active ? 'text-accent' : 'text-current',
          className
        )}
      >
        <motion.path
          d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"
          initial={false}
          animate={{ fillOpacity: active ? 1 : 0 }}
          fill="currentColor"
          transition={{ duration: reduced ? 0.05 : 0.16 }}
        />
      </motion.svg>
    );
  }

  if (kind === 'heart') {
    return (
      <motion.svg
        data-rive-src={riveSrc}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        animate={reduced ? undefined : { scale: active ? 1.06 : 1 }}
        transition={SPRING_SNAPPY}
        className={cn(
          'size-4 transition-colors duration-150',
          active ? 'text-error' : 'text-current',
          className
        )}
      >
        <motion.path
          d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
          initial={false}
          animate={{ fillOpacity: active ? 1 : 0 }}
          fill="currentColor"
          transition={{ duration: reduced ? 0.05 : 0.16 }}
        />
      </motion.svg>
    );
  }

  if (kind === 'check') {
    return (
      <motion.svg
        data-rive-src={riveSrc}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        animate={reduced ? undefined : { scale: active ? 1.04 : 1 }}
        transition={SPRING_SNAPPY}
        className={cn('size-4 transition-colors duration-150', className)}
      >
        <motion.path
          d="M20 6 9 17l-5-5"
          initial={false}
          animate={{ pathLength: active ? 1 : 0.92, opacity: active ? 1 : 0.72 }}
          transition={{ duration: reduced ? 0.05 : 0.2, ease: [0.22, 1, 0.36, 1] }}
        />
      </motion.svg>
    );
  }

  if (kind === 'play-pause') {
    return (
      <motion.svg
        data-rive-src={riveSrc}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        animate={reduced ? undefined : { scale: active ? 1 : [1, 0.92, 1] }}
        transition={{ duration: 0.18 }}
        className={cn('size-4', className)}
      >
        {active ? (
          <g>
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </g>
        ) : (
          <path d="M7 5.25a.75.75 0 0 1 1.14-.64l10.5 6.75a.75.75 0 0 1 0 1.28l-10.5 6.75A.75.75 0 0 1 7 18.75V5.25Z" />
        )}
      </motion.svg>
    );
  }

  return (
    <motion.svg
      data-rive-src={riveSrc}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      animate={reduced ? undefined : { scale: active ? 1.08 : 1 }}
      transition={SPRING_SNAPPY}
      className={cn('size-4', className)}
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </motion.svg>
  );
}

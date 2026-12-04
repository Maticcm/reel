'use client';

import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export type ReelLogoVariant = 'nav' | 'hero' | 'splash';
export type ReelLogoTone = 'adaptive' | 'dark' | 'light';

export interface ReelLogoProps {
  variant?: ReelLogoVariant;
  compact?: boolean;
  tone?: ReelLogoTone;
  showTagline?: boolean;
  className?: string;
}

const SIZE_MAP: Record<ReelLogoVariant, number> = {
  nav: 28,
  hero: 34,
  splash: 42
};

export function ReelLogo({
  variant = 'nav',
  compact = false,
  tone = 'adaptive',
  showTagline = false,
  className
}: ReelLogoProps) {
  const reducedMotion = useReducedMotion();
  const size = SIZE_MAP[variant];

  const inkStroke = tone === 'light' ? '#08090B' : tone === 'dark' ? '#F5F6F7' : 'currentColor';

  const tileFill = tone === 'light' ? '#F5F6F7' : '#141619';

  const tileStroke = tone === 'light' ? 'rgba(8, 9, 11, 0.14)' : 'rgba(255, 255, 255, 0.14)';

  const wordColor = tone === 'light' ? 'text-[#08090B]' : 'text-text-primary';

  const taglineColor = tone === 'light' ? 'text-[#4B5563]' : 'text-text-muted';

  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        whileHover={!reducedMotion && variant === 'nav' ? { rotate: -6, scale: 1.03 } : undefined}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          'shrink-0 rounded-[8px]',
          variant === 'hero' && 'rounded-[10px]',
          variant === 'splash' && 'rounded-[12px]',
          tone === 'adaptive' ? 'text-text-primary' : undefined
        )}
      >
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="16"
          fill={tileFill}
          stroke={tileStroke}
          strokeWidth="2"
        />

        {/* Continuous circular spool & R stem */}
        <path
          d="M 21.5 48.5 V 26 A 11 11 0 1 1 32.5 37 H 27.5"
          stroke={inkStroke}
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Tape lead-out / R leg in Prime Azure */}
        <path d="M 34.5 37.5 L 44.5 48.5" stroke="#00A8E1" strokeWidth="6" strokeLinecap="round" />

        {/* Precision concentric tape spindle */}
        <circle
          cx="32.5"
          cy="26"
          r="4.2"
          fill="#00A8E1"
          style={{ transformOrigin: '32.5px 26px' }}
        />
      </motion.svg>

      {!compact ? (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'font-semibold tracking-[-0.025em]',
              wordColor,
              variant === 'nav' && 'text-[15px]',
              variant === 'hero' && 'text-[18px]',
              variant === 'splash' && 'text-[20px]'
            )}
          >
            Reel
          </span>
          {showTagline ? (
            <span
              className={cn(
                'mt-0.5 text-[10px] font-medium tracking-[0.08em] uppercase',
                taglineColor
              )}
            >
              Cinema & Music
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

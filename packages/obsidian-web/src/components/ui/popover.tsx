'use client';

import type { ComponentProps } from 'react';
import { Popover as PopoverPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export interface PopoverContentProps extends ComponentProps<typeof PopoverPrimitive.Content> {
  /** Optional portal container (e.g. fullscreen host element so popovers stay visible in fullscreen). */
  container?: HTMLElement | null;
}

export function PopoverContent({
  className,
  align = 'start',
  sideOffset = 10,
  collisionPadding = 16,
  avoidCollisions = true,
  container,
  ...props
}: PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal container={container}>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        avoidCollisions={avoidCollisions}
        className={cn(
          'z-[var(--z-popover)] max-h-[70dvh] w-72 overflow-y-auto overscroll-contain',
          'reel-overlay obsidian-anim-popover',
          'rounded-[var(--radius-panel)] p-3 text-text-primary ring-1 ring-white/10 outline-none',
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

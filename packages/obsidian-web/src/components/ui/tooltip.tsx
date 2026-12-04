'use client';

import type { ComponentProps } from 'react';
import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className,
  sideOffset = 8,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        collisionPadding={12}
        sideOffset={sideOffset}
        className={cn(
          'z-[var(--z-tooltip)] rounded-[var(--radius-control)] reel-overlay px-3 py-1.5 text-xs font-medium text-text-primary',
          className
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}

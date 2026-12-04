'use client';

import type { ComponentProps } from 'react';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex items-center gap-1 rounded-full border border-white/12 bg-surface p-1 text-text-secondary',
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex min-h-11 items-center justify-center rounded-full px-4 py-1.5 text-sm font-medium',
        'transition-[background-color,color,box-shadow,transform] duration-150 ease-out enabled:active:scale-[0.97] cursor-pointer',
        'data-[state=active]:bg-elevated data-[state=active]:text-text-primary data-[state=active]:shadow-[0_1px_0_0_rgba(255,255,255,0.14)_inset,0_2px_8px_rgba(0,0,0,0.35)]',
        'hover:text-text-primary disabled:pointer-events-none disabled:opacity-45',
        className
      )}
      {...props}
    />
  );
}

export const TabsContent = TabsPrimitive.Content;

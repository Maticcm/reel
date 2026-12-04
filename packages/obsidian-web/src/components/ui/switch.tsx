'use client';

import type { ComponentProps } from 'react';
import { Switch as SwitchPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'relative before:absolute before:-inset-y-2 before:inset-x-0 peer inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border border-[var(--control-border)] p-0.5',
        'transition-[background-color,border-color,box-shadow] duration-[var(--duration-menu)] ease-out',
        'data-[state=checked]:border-accent/60 data-[state=checked]:bg-accent data-[state=checked]:shadow-[0_0_0_1px_rgba(0,168,225,0.4)_inset]',
        'data-[state=unchecked]:bg-elevated aria-[invalid=true]:border-error',
        'enabled:active:[&>[data-slot=switch-thumb]]:scale-95',
        'disabled:cursor-not-allowed disabled:opacity-45',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block size-5.5 rounded-full bg-text-primary shadow-sm',
          'transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          'data-[state=checked]:translate-x-5 data-[state=checked]:bg-accent-ink',
          'data-[state=unchecked]:translate-x-0'
        )}
      />
    </SwitchPrimitive.Root>
  );
}

import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(
        'flex min-h-11 w-full rounded-[var(--radius-control)] reel-field px-3.5 py-2.5',
        'text-base sm:text-sm text-text-primary placeholder:text-text-muted',
        'transition-colors duration-150 ease-out',
        'hover:border-white/25 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-45',
        className
      )}
      {...props}
    />
  );
}

'use client';

import type { ComponentProps } from 'react';
import { RadioGroup as Primitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export function RadioGroup({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root className={cn('grid gap-3', className)} {...props} />;
}
export function RadioGroupItem({ className, ...props }: ComponentProps<typeof Primitive.Item>) {
  return (
    <Primitive.Item
      className={cn(
        'relative flex size-5 shrink-0 items-center justify-center rounded-full border border-[var(--control-border)] bg-surface text-accent before:absolute before:-inset-3 data-[state=checked]:border-accent aria-[invalid=true]:border-error disabled:cursor-not-allowed disabled:opacity-45',
        className
      )}
      {...props}
    >
      <Primitive.Indicator className="size-2.5 rounded-full bg-current motion-safe:animate-[obsidian-fade-in_150ms_ease-out]" />
    </Primitive.Item>
  );
}

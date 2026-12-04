'use client';

import type { ComponentProps } from 'react';
import { Check, Minus } from 'lucide-react';
import { Checkbox as Primitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export function Checkbox({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root
      data-slot="checkbox"
      className={cn(
        'group relative inline-flex size-5 shrink-0 items-center justify-center rounded-md border border-[var(--control-border)] bg-surface text-accent-ink before:absolute before:-inset-3 before:rounded-lg',
        'transition-colors duration-150 data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent aria-[invalid=true]:border-error disabled:cursor-not-allowed disabled:opacity-45',
        className
      )}
      {...props}
    >
      <Primitive.Indicator className="flex items-center justify-center motion-safe:animate-[obsidian-fade-in_150ms_ease-out]">
        <Check className="size-3.5 group-data-[state=indeterminate]:hidden" aria-hidden="true" />
        <Minus
          className="hidden size-3.5 group-data-[state=indeterminate]:block"
          aria-hidden="true"
        />
      </Primitive.Indicator>
    </Primitive.Root>
  );
}

import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium tracking-[0.01em]',
  {
    variants: {
      variant: {
        neutral: 'border-white/12 bg-elevated/90 text-text-secondary',
        glass: 'border-white/15 bg-black/55 text-text-primary backdrop-blur-md',
        accent: 'border-accent/45 bg-accent/18 text-accent',
        success: 'border-success/35 bg-success/15 text-success',
        warning: 'border-warning/35 bg-warning/15 text-warning',
        error: 'border-error/35 bg-error/15 text-error'
      }
    },
    defaultVariants: {
      variant: 'neutral'
    }
  }
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant, className }))} {...props} />
  );
}

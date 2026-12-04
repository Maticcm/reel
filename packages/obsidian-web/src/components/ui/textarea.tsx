import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'reel-field flex min-h-28 w-full resize-y px-3.5 py-3 text-base text-text-primary placeholder:text-text-muted sm:text-sm disabled:cursor-not-allowed disabled:opacity-45',
        className
      )}
      {...props}
    />
  );
}

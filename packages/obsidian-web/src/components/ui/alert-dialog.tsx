'use client';

import { useRef, type ComponentProps } from 'react';
import { AlertDialog as Primitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export const AlertDialog = Primitive.Root;
export const AlertDialogTrigger = Primitive.Trigger;
export const AlertDialogCancel = Primitive.Cancel;
export const AlertDialogAction = Primitive.Action;
export { DialogHeader, DialogFooter } from './dialog';

export function AlertDialogContent({
  className,
  children,
  ...props
}: ComponentProps<typeof Primitive.Content>) {
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-[var(--z-dialog)] bg-black/75 backdrop-blur-sm obsidian-anim-overlay" />
      <Primitive.Content
        data-slot="dialog-content"
        onOpenAutoFocus={(event) => {
          const content = event.target instanceof HTMLElement ? event.target : null;
          const trigger = content
            ? Array.from(document.querySelectorAll<HTMLElement>('[aria-haspopup="dialog"]')).find(
                (element) => element.getAttribute('aria-controls') === content.id
              )
            : null;
          returnFocus.current =
            trigger ??
            (document.activeElement instanceof HTMLElement &&
            document.activeElement !== document.body
              ? document.activeElement
              : null);
        }}
        onCloseAutoFocus={(event) => {
          if (!props.onCloseAutoFocus && returnFocus.current?.isConnected) {
            event.preventDefault();
            returnFocus.current.focus();
          }
        }}
        className={cn(
          'reel-overlay fixed left-1/2 top-1/2 z-[var(--z-dialog)] w-[min(calc(100%-2rem),32rem)] max-h-[85dvh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-[var(--radius-dialog)] p-6 sm:p-7 obsidian-anim-dialog',
          className
        )}
        {...props}
      >
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}
export function AlertDialogTitle({ className, ...props }: ComponentProps<typeof Primitive.Title>) {
  return (
    <Primitive.Title className={cn('text-xl font-semibold tracking-tight', className)} {...props} />
  );
}
export function AlertDialogDescription({
  className,
  ...props
}: ComponentProps<typeof Primitive.Description>) {
  return (
    <Primitive.Description
      className={cn('text-sm leading-relaxed text-text-secondary', className)}
      {...props}
    />
  );
}

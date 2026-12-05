'use client';

import { useRef, type ComponentProps, type ReactNode } from 'react';
import { AlertDialog as Primitive } from 'radix-ui';
import { cn } from '@/lib/utils';
import { DialogFooter } from './dialog';

export const AlertDialog = Primitive.Root;
export const AlertDialogTrigger = Primitive.Trigger;
export const AlertDialogCancel = Primitive.Cancel;
export const AlertDialogAction = Primitive.Action;
export { DialogHeader, DialogFooter } from './dialog';

export function AlertDialogContent({
  className,
  children,
  footer,
  ...props
}: ComponentProps<typeof Primitive.Content> & { footer?: ReactNode }) {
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
          'reel-overlay fixed left-1/2 top-1/2 z-[var(--z-dialog)] w-[min(calc(100%-2rem),32rem)] max-h-[85dvh] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-dialog)] obsidian-anim-dialog',
          footer
            ? 'flex w-[min(calc(100%-32px),32rem)] flex-col gap-[min(1rem,3dvh)] overflow-hidden wrap-anywhere p-[min(1.5rem,4vw,4dvh)] [@media(max-height:360px)]:max-h-[calc(100dvh-24px)]'
            : 'overflow-y-auto overscroll-contain p-6 sm:p-7',
          className
        )}
        {...props}
      >
        {footer ? (
          <>
            <div
              role="group"
              aria-label="Confirmation details"
              tabIndex={0}
              className="min-h-0 overflow-y-auto overscroll-contain focus-visible:-outline-offset-2!"
            >
              {children}
            </div>
            {footer}
          </>
        ) : children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}

export function AlertDialogFooter({ className, ...props }: ComponentProps<typeof DialogFooter>) {
  return (
    <DialogFooter
      className={cn(
        'mt-0 shrink-0 gap-[min(0.75rem,3vw)] [@media(max-height:360px)]:grid [@media(max-height:360px)]:grid-cols-2',
        '[&>button]:min-h-[44px] [&>button]:min-w-0 [&>button]:max-w-full [&>button]:whitespace-normal',
        '[&>button]:px-[min(1.25rem,4vw)] [&>button]:py-[min(0.625rem,8px)]',
        className
      )}
      {...props}
    />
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

'use client';

import { useRef, type ComponentProps } from 'react';
import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogClose = DialogPrimitive.Close;

export function DialogOverlay({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 z-[var(--z-dialog)] bg-black/75 backdrop-blur-sm obsidian-anim-overlay',
        className
      )}
      {...props}
    />
  );
}

export interface DialogContentProps extends ComponentProps<typeof DialogPrimitive.Content> {
  hideCloseButton?: boolean;
}

export function DialogContent({
  className,
  children,
  hideCloseButton = false,
  ...props
}: DialogContentProps) {
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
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
          'fixed left-1/2 top-1/2 z-[var(--z-dialog)] w-[min(calc(100%-2rem),42rem)] max-h-[85dvh]',
          '-translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain',
          'reel-overlay obsidian-anim-dialog',
          'rounded-[var(--radius-dialog)] p-6 sm:p-7 text-text-primary ring-1 ring-white/10',
          'focus-visible:outline-none',
          className
        )}
        {...props}
      >
        {children}
        {!hideCloseButton ? (
          <DialogPrimitive.Close
            aria-label="Close dialog"
            className={cn(
              'absolute right-4 top-4 inline-flex size-11 items-center justify-center rounded-full',
              'bg-white/8 text-text-secondary border border-white/10',
              'transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96]',
              'hover:bg-white/16 hover:text-text-primary cursor-pointer'
            )}
          >
            <X className="size-4" aria-hidden="true" />
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col gap-2 pr-10 text-start', className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('mt-6 flex flex-wrap items-center justify-end gap-3', className)}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        'text-xl font-semibold tracking-[-0.02em] text-text-primary text-balance',
        className
      )}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-sm leading-relaxed text-text-secondary text-pretty', className)}
      {...props}
    />
  );
}

'use client';

import { useRef, type ComponentProps } from 'react';
import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

export interface SheetContentProps extends ComponentProps<typeof DialogPrimitive.Content> {
  side?: 'right' | 'left' | 'bottom';
  hideCloseButton?: boolean;
  getFallbackFocus?: () => HTMLElement | null;
}

export function SheetContent({
  side = 'right',
  hideCloseButton = false,
  getFallbackFocus,
  className,
  children,
  ...props
}: SheetContentProps) {
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-dialog)] bg-black/75 backdrop-blur-sm obsidian-anim-overlay" />
      <DialogPrimitive.Content
        data-slot="sheet-content"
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
          const opener = returnFocus.current;
          const destination = opener?.isConnected ? opener : getFallbackFocus?.();
          if (!props.onCloseAutoFocus && destination) {
            event.preventDefault();
            destination.focus({ preventScroll: destination !== opener });
          }
        }}
        className={cn(
          'fixed z-[var(--z-dialog)] overflow-y-auto overscroll-contain reel-overlay p-6 text-text-primary ring-1 ring-white/10 outline-none',
          side === 'right' &&
            'inset-y-3 right-3 w-[min(calc(100%-1.5rem),30rem)] rounded-[var(--radius-dialog)] obsidian-anim-sheet-right',
          side === 'left' &&
            'inset-y-3 left-3 w-[min(calc(100%-1.5rem),30rem)] rounded-[var(--radius-dialog)] obsidian-anim-sheet-left',
          side === 'bottom' &&
            'inset-x-3 bottom-3 max-h-[82dvh] rounded-[var(--radius-dialog)] obsidian-anim-sheet-bottom',
          className
        )}
        {...props}
      >
        {!hideCloseButton && (
          <DialogPrimitive.Close
            aria-label="Close panel"
            className={cn(
              'absolute right-4 top-4 inline-flex size-11 items-center justify-center rounded-full',
              'bg-white/8 text-text-secondary border border-white/10',
              'transition-[background-color,color,transform] duration-150 ease-out enabled:active:scale-[0.96]',
              'hover:bg-white/16 hover:text-text-primary cursor-pointer'
            )}
          >
            <X className="size-4" aria-hidden="true" />
          </DialogPrimitive.Close>
        )}
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function SheetTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn('pr-10 text-xl font-semibold tracking-[-0.02em] text-text-primary', className)}
      {...props}
    />
  );
}

export function SheetDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn('mt-1 pr-8 text-sm text-text-secondary', className)}
      {...props}
    />
  );
}

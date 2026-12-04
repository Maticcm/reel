'use client';

import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot as SlotPrimitive } from 'radix-ui';
import { ReelButtonLoader } from '@/components/brand/reel-loader';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  [
    'relative rounded-[var(--radius-button)] border border-transparent [&_svg]:shrink-0',
    'transition-[transform,background-color,border-color,color,opacity,box-shadow] duration-[var(--duration-hover)] ease-[var(--ease-control)]',
    'disabled:pointer-events-none disabled:opacity-45 aria-busy:opacity-90 aria-busy:cursor-progress',
    '[-webkit-tap-highlight-color:transparent]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
    'cursor-pointer select-none'
  ].join(' '),
  {
    variants: {
      variant: {
        bare: 'rounded-none border-0',
        primary:
          'bg-accent text-accent-ink shadow-[0_1px_0_0_rgba(255,255,255,0.28)_inset,0_8px_24px_-10px_rgba(0,168,225,0.55)] hover:bg-accent-hover hover:shadow-[0_1px_0_0_rgba(255,255,255,0.36)_inset,0_12px_28px_-10px_rgba(0,168,225,0.72)]',
        glass: 'obsidian-glass-medium text-text-primary hover:bg-white/14 hover:border-white/28',
        secondary:
          'bg-elevated text-text-primary border-white/12 shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset] hover:bg-white/14 hover:border-white/22',
        ghost: 'bg-transparent text-text-secondary hover:bg-white/10 hover:text-text-primary',
        destructive: 'bg-error/18 text-error border-error/35 hover:bg-error/28 hover:border-error/50',
        icon: 'bg-surface border-white/15 text-text-primary rounded-full hover:bg-elevated hover:border-white/25',
        floating:
          'obsidian-glass-medium rounded-full text-text-primary shadow-[var(--shadow-overlay)] hover:bg-elevated',
        playback:
          'rounded-full bg-text-primary text-canvas shadow-[0_1px_0_0_rgba(255,255,255,0.45)_inset] hover:bg-white'
      },
      size: {
        custom: '',
        sm: 'min-h-[var(--control-height-sm)] px-3.5 py-2 text-sm rounded-[var(--radius-control)]',
        md: 'min-h-[var(--control-height)] px-5 py-2.5 text-sm',
        lg: 'min-h-[var(--control-height-lg)] px-6 py-3 text-base font-semibold',
        icon: 'size-11 p-0',
        'icon-sm': 'size-10 p-0'
      },
      pressable: {
        true: 'enabled:active:scale-[0.96]',
        false: ''
      }
    },
    compoundVariants: [
      {
        variant: [
          'primary',
          'glass',
          'secondary',
          'ghost',
          'destructive',
          'icon',
          'floating',
          'playback'
        ],
        className:
          'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-medium'
      }
    ],
    defaultVariants: {
      variant: 'primary',
      size: 'md',
      pressable: true
    }
  }
);

export interface ButtonProps
  extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Disable subtle 0.96 press scale when motion would distract. */
  static?: boolean;
  /** Keeps the label's geometry while blocking duplicate submissions. Use on buttons, not asChild links. */
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  static: isStatic = false,
  type = 'button',
  loading = false,
  disabled,
  children,
  onClick,
  onClickCapture,
  onPointerDown,
  ...props
}: ButtonProps) {
  const Comp = asChild ? SlotPrimitive.Root : 'button';

  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : type}
      disabled={asChild ? undefined : disabled || loading}
      aria-disabled={asChild && (disabled || loading) ? true : undefined}
      aria-busy={loading || undefined}
      className={cn(
        buttonVariants({
          variant,
          size,
          pressable: !isStatic,
          className
        })
      )}
      {...props}
      onClickCapture={(event) => {
        if (disabled || loading) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClickCapture?.(event);
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        // Safari leaves clicked buttons unfocused; record the real invoker before portals open.
        if (!event.defaultPrevented && !disabled && !loading && event.button === 0) {
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
      onClick={onClick}
    >
      {loading && !asChild ? (
        <>
          <span className="invisible inline-flex items-center gap-2" aria-hidden="true">
            {children}
          </span>
          <span className="absolute inset-0 flex items-center justify-center gap-2">
            <ReelButtonLoader className="size-4" />
            <span className="sr-only">{children}</span>
          </span>
        </>
      ) : (
        children
      )}
    </Comp>
  );
}

export { buttonVariants };

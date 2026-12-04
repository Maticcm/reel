'use client';

import type { ComponentProps } from 'react';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { Select as SelectPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;
export const SelectGroup = SelectPrimitive.Group;

export function SelectTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(
        'group inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] [&>span:first-child]:min-w-0 [&>span:first-child]:truncate',
        'reel-field px-3.5 py-2 text-base sm:text-sm text-text-primary',
        'transition-[border-color,background-color] duration-150 hover:border-white/28 hover:bg-surface',
        'focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer',
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown
          className="size-4 shrink-0 text-text-secondary transition-transform duration-150 group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({
  className,
  children,
  position = 'popper',
  sideOffset = 8,
  collisionPadding = 16,
  avoidCollisions = true,
  ...props
}: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        position={position}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        avoidCollisions={avoidCollisions}
        className={cn(
          'z-[var(--z-popover)] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-y-auto overscroll-contain',
          'reel-overlay obsidian-anim-popover',
          'rounded-[1rem] p-1.5 text-text-primary ring-1 ring-white/10 outline-none',
          className
        )}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton
          className="flex h-7 items-center justify-center"
          aria-hidden="true"
        >
          <ChevronUp className="size-4" />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-0.5">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton
          className="flex h-7 items-center justify-center"
          aria-hidden="true"
        >
          <ChevronDown className="size-4" />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({
  className,
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 py-2 text-sm text-text-primary outline-none select-none',
        'transition-[background-color,color,transform] duration-100 ease-out active:scale-[0.985]',
        'data-[highlighted]:bg-white/14 data-[state=checked]:text-accent',
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-45',
        className
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator>
        <Check className="size-4 text-accent" aria-hidden="true" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

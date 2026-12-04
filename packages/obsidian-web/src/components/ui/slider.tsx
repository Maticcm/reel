'use client';

import type { ComponentProps } from 'react';
import { Slider as SliderPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export function Slider({
  className,
  value,
  defaultValue = [0],
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-valuetext': ariaValueText,
  ...props
}: ComponentProps<typeof SliderPrimitive.Root>) {
  const values = value ?? defaultValue;
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={value}
      defaultValue={defaultValue}
      className={cn('group relative flex h-11 w-full touch-none select-none items-center', className)}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-white/25 transition-[height] duration-150 ease-out group-hover:h-2 group-focus-within:h-2"
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className="absolute h-full rounded-full bg-accent"
        />
      </SliderPrimitive.Track>
      {values.map((_, index) => (
        <SliderPrimitive.Thumb
          key={index}
          data-slot="slider-thumb"
          aria-label={
            ariaLabel ? (values.length > 1 ? `${ariaLabel} ${index + 1}` : ariaLabel) : undefined
          }
          aria-labelledby={ariaLabelledBy}
          aria-valuetext={ariaValueText}
          className="relative block size-4 rounded-full border border-white/40 bg-text-primary shadow-sm transition-[transform,box-shadow] duration-150 ease-out hover:scale-115 active:scale-125 hover:shadow-[0_0_0_4px_rgba(0,168,225,0.22)] active:shadow-[0_0_0_6px_rgba(0,168,225,0.28)] cursor-grab active:cursor-grabbing before:absolute before:-inset-3.5 before:rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent data-[disabled]:pointer-events-none data-[disabled]:cursor-not-allowed data-[disabled]:hover:scale-100 data-[disabled]:hover:shadow-none"
        />
      ))}
    </SliderPrimitive.Root>
  );
}

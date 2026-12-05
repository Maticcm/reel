'use client';

import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { Input } from './input';
import { cn } from '@/lib/utils';

export interface ComboboxOption {
  value: string;
  label: string;
  disabled?: boolean;
}
export interface ComboboxProps {
  id?: string;
  heading?: string;
  label: string;
  options: ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

/** Searchable, single selection listbox. Focus stays in the search input. */
export function Combobox({
  id,
  heading,
  label,
  options,
  value,
  onValueChange,
  disabled,
  placeholder = 'Choose an option',
  className
}: ComboboxProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const filtered = useMemo(
    () =>
      options.filter((option) =>
        option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase())
      ),
    [options, query]
  );
  const enabled = filtered.filter((option) => !option.disabled);
  const activeOption = enabled[Math.min(active, Math.max(0, enabled.length - 1))];
  const choose = (option: ComboboxOption) => {
    onValueChange(option.value);
    setOpen(false);
  };
  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (enabled.length === 0) return;
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? enabled.length - 1
            : (active + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) %
              enabled.length;
      setActive(next);
      const option = document.getElementById(`${listId}-${options.indexOf(enabled[next]!)}`);
      const list = option?.parentElement;
      if (option && list) {
        const optionBottom = option.offsetTop + option.offsetHeight;
        if (option.offsetTop < list.scrollTop) {
          list.scrollTop = option.offsetTop;
        } else if (optionBottom > list.scrollTop + list.clientHeight) {
          list.scrollTop = optionBottom - list.clientHeight;
        }
      }
    } else if (event.key === 'Enter' && activeOption) {
      event.preventDefault();
      choose(activeOption);
    }
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          const initialEnabled = options.filter((option) => !option.disabled);
          const selectedIndex = initialEnabled.findIndex((option) => option.value === value);
          setQuery('');
          setActive(selectedIndex >= 0 ? selectedIndex : 0);
        }
      }}
    >
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-label={label}
        aria-haspopup="listbox"
        className={cn(
          'reel-field inline-flex w-full items-center justify-between gap-2 px-3.5 text-left text-sm',
          className
        )}
      >
        <span className="truncate">
          {options.find((option) => option.value === value)?.label ?? placeholder}
        </span>
        <ChevronDown className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent className="flex max-h-[min(70dvh,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] min-w-52 flex-col overflow-y-hidden p-1.5">
        {heading && (
          <p className="shrink-0 px-3 py-2 text-xs font-medium text-text-secondary [@media(max-height:360px)]:sr-only">
            {heading}
          </p>
        )}
        <Input
          role="combobox"
          className="shrink-0"
          aria-label={`Search ${label.toLocaleLowerCase()}`}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            activeOption ? `${listId}-${options.indexOf(activeOption)}` : undefined
          }
          value={query}
          placeholder="Search options…"
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={handleKey}
        />
        <div
          id={listId}
          role="listbox"
          aria-label={label}
          className="relative mt-1 min-h-0 max-h-64 overflow-y-auto overscroll-contain"
        >
          {filtered.map((option) => (
            <div
              key={option.value}
              id={`${listId}-${options.indexOf(option)}`}
              role="option"
              aria-selected={value === option.value}
              aria-disabled={option.disabled || undefined}
              onPointerMove={() => {
                if (option.disabled) return;
                const enabledIndex = enabled.indexOf(option);
                if (enabledIndex >= 0 && enabledIndex !== active) {
                  setActive(enabledIndex);
                }
              }}
              onClick={() => {
                if (!option.disabled) choose(option);
              }}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm',
                option === activeOption && 'bg-white/10',
                option.disabled && 'cursor-not-allowed opacity-45'
              )}
            >
              {option.label}
              {value === option.value && (
                <Check className="size-4 text-accent" aria-hidden="true" />
              )}
            </div>
          ))}
        </div>
        {filtered.length === 0 && (
          <p role="status" className="px-3 py-4 text-sm text-text-secondary">
            No matching options
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

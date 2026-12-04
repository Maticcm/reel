'use client';

import { useCallback, type KeyboardEvent } from 'react';

/**
 * Provides TV/D-pad horizontal ArrowLeft/ArrowRight focus navigation inside a horizontal container
 * without overriding standard form controls or vertical page scroll.
 */
export function useHorizontalFocusNav() {
  return useCallback((event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }

    const container = event.currentTarget;
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex="0"]'
      )
    );

    if (focusables.length < 2) {
      return;
    }

    const currentIndex = focusables.findIndex(
      (el) => el === document.activeElement || el.contains(document.activeElement)
    );

    if (currentIndex === -1) {
      return;
    }

    event.preventDefault();
    const nextIndex =
      event.key === 'ArrowRight'
        ? Math.min(focusables.length - 1, currentIndex + 1)
        : Math.max(0, currentIndex - 1);

    const target = focusables[nextIndex];
    // The carousel reveals the focused slide using its own snap groups.
    // Native scrolling would fight its transform and move the whole page.
    target?.focus({ preventScroll: true });
  }, []);
}

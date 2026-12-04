'use client';

import { useEffect, useState } from 'react';

/**
 * Defers showing a loading indicator until `active` stays true past `delayMs`.
 * Immediately clears (`false` on the same render) as soon as `active` turns false
 * to avoid flashing fast operations or artificially delaying content.
 */
export function useDelayedLoading(active: boolean, delayMs = 180): boolean {
  const immediate = delayMs <= 0;
  const [prevActive, setPrevActive] = useState(active);
  const [revealed, setRevealed] = useState(() => Boolean(active && immediate));

  if (active !== prevActive) {
    setPrevActive(active);
    setRevealed(Boolean(active && immediate));
  }

  useEffect(() => {
    if (!active || immediate) {
      return;
    }

    const timer = window.setTimeout(() => {
      setRevealed(true);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [active, delayMs, immediate]);

  return active && (immediate || revealed);
}

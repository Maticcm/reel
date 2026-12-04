'use client';

import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';

function subscribeVisibility(callback: () => void): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }
  document.addEventListener('visibilitychange', callback);
  return () => {
    document.removeEventListener('visibilitychange', callback);
  };
}

function getDocumentVisible(): boolean {
  if (typeof document === 'undefined') {
    return true;
  }
  return document.visibilityState !== 'hidden';
}

function getServerDocumentVisible(): boolean {
  return true;
}

/**
 * Pauses continuous loader animations when the browser tab is hidden or the
 * target element leaves the viewport.
 */
export function useAnimationVisibility(
  ref: RefObject<Element | null>,
  enabled = true
): { paused: boolean } {
  const docVisible = useSyncExternalStore(
    subscribeVisibility,
    getDocumentVisible,
    getServerDocumentVisible
  );
  const [inView, setInView] = useState(true);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [ref, enabled]);

  return { paused: !enabled || !docVisible || !inView };
}

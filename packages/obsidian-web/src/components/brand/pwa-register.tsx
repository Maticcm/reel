'use client';

import { useEffect } from 'react';

export function PwaRegister() {
  useEffect(() => {
    if (
      typeof window === 'undefined'
      || !('serviceWorker' in navigator)
    ) {
      return;
    }

    if (process.env.NODE_ENV !== 'production') {
      // A worker left by a previous production run must not cache dev chunks.
      void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
        await Promise.all(registrations.filter((registration) => {
          const worker = registration.active ?? registration.waiting ?? registration.installing;
          return worker?.scriptURL === new URL('/sw.js', location.origin).href;
        }).map((registration) => registration.unregister()));
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((key) => key.startsWith('reel-static-')).map((key) => caches.delete(key)));
        }
      }).catch(() => {});
      return;
    }

    const register = () => {
      void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((registration) => registration.update()).catch(() => {
        // Ignore service worker registration errors gracefully on restricted contexts.
      });
    };

    if (document.readyState === 'complete') {
      register();
      return;
    }

    window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}

const STATIC_CACHE = 'reel-static-v2';
const MANIFEST = '/manifest.webmanifest';

const BRAND_ASSETS = [
  '/favicon.svg',
  '/reel-logo.svg',
  '/reel-logo-light.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      await cache.add(MANIFEST);
      await Promise.allSettled(BRAND_ASSETS.map((asset) => cache.add(asset)));
      await self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith('reel-static-') && key !== STATIC_CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.headers.has('authorization')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/')
    || url.pathname.includes('/Videos/')
    || url.pathname.includes('/Audio/')
    || url.pathname.endsWith('.m3u8')
    || url.pathname.endsWith('.ts')
    || url.searchParams.has('api_key')
  ) {
    return;
  }

  const isCacheableStatic =
    url.pathname === MANIFEST
    || BRAND_ASSETS.includes(url.pathname)
    || url.pathname === '/og-image.png';

  // Next manages caching for its own JS/CSS. Development chunk URLs can remain
  // unchanged between edits; a service-worker cache here serves obsolete UI.

  if (!isCacheableStatic) return;

  const cache = caches.open(STATIC_CACHE).catch(() => undefined);
  const network = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (!response.ok || response.type !== 'basic') return { response };

    const copy = response.clone();
    const update = cache.then((storage) => storage?.put(request, copy));
    return { response, update };
  });

  // Refresh original filenames after asset-only deploys without delaying cache hits.
  event.waitUntil(network.then(({ update }) => update).catch(() => undefined));
  event.respondWith(
    cache.then((storage) => storage?.match(request)).catch(() => undefined)
      .then((cached) => cached ?? network.then(({ response }) => response))
  );
});

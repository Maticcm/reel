import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

function worker() {
  const handlers = new Map<string, (event: unknown) => void>();
  const cache = { addAll: vi.fn().mockResolvedValue(undefined), put: vi.fn().mockResolvedValue(undefined) };
  const caches = {
    keys: vi.fn().mockResolvedValue(['reel-static-v1', 'reel-static-v2', 'another-app']),
    delete: vi.fn().mockResolvedValue(true),
    open: vi.fn().mockResolvedValue(cache),
    match: vi.fn().mockResolvedValue(undefined)
  };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    URL, caches,
    fetch: vi.fn().mockResolvedValue({ ok: true, type: 'basic', clone: () => ({}) }),
    self: {
      location: { origin: 'https://reel.local' },
      clients: { claim: vi.fn().mockResolvedValue(undefined) },
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      addEventListener: (name: string, callback: (event: unknown) => void) => handlers.set(name, callback)
    }
  });
  return { handlers, caches };
}

describe('Reel service-worker asset freshness', () => {
  it('leaves application JS and CSS to Next caching', () => {
    const { handlers, caches } = worker();
    for (const path of ['/_next/static/chunks/player.js', '/_next/static/css/app.css']) {
      const respondWith = vi.fn();
      handlers.get('fetch')!({ request: { method: 'GET', url: `https://reel.local${path}`, headers: new Headers() }, respondWith });
      expect(respondWith).not.toHaveBeenCalled();
    }
    expect(caches.match).not.toHaveBeenCalled();
  });

  it('removes the obsolete Reel cache without deleting other app caches', async () => {
    const { handlers, caches } = worker();
    let activation: Promise<unknown> | undefined;
    handlers.get('activate')!({ waitUntil: (promise: Promise<unknown>) => { activation = promise; } });
    await activation;
    expect(caches.delete.mock.calls).toEqual([['reel-static-v1']]);
  });
});

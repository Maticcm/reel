import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

test('installs the service worker when one optional branding asset is unavailable', async ({ context, page }) => {
  const worker = readFileSync(new URL('../public/sw.js', import.meta.url));
  const logo = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';
  const server = createServer((request, response) => {
    if (request.url === '/sw.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(worker);
    } else if (request.url === '/reel-logo-light.svg') {
      response.writeHead(503).end();
    } else if (request.url === '/reel-logo.svg') {
      response.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(logo);
    } else {
      response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Reel fixture</title>');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); });
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
      .toBe(true);
    expect(await page.evaluate(async () => Boolean(await caches.match('/reel-logo-light.svg')))).toBe(false);

    await context.setOffline(true);
    expect(await page.evaluate(async () => (await fetch('/reel-logo.svg')).text())).toBe(logo);
  } finally {
    await context.setOffline(false);
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

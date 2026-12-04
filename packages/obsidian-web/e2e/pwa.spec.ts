import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';

const initialLogo = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

async function startPwaFixture() {
  const worker = readFileSync(new URL('../public/sw.js', import.meta.url));
  let logo = initialLogo;
  const server = createServer((request, response) => {
    if (request.url === '/sw.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(worker);
    } else if (request.url === '/reel-logo-light.svg') {
      response.writeHead(503).end();
    } else if (request.url === '/reel-logo.svg') {
      response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }).end(logo);
    } else {
      response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Reel fixture</title>');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    updateLogo(nextLogo: string) { logo = nextLogo; },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}

async function installWorker(page: Page, url: string) {
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

test('installs the service worker when one optional branding asset is unavailable', async ({ context, page }) => {
  const fixture = await startPwaFixture();
  try {
    await installWorker(page, fixture.url);
    expect(await page.evaluate(async () => Boolean(await caches.match('/reel-logo-light.svg')))).toBe(false);

    await context.setOffline(true);
    expect(await page.evaluate(async () => (await fetch('/reel-logo.svg')).text())).toBe(initialLogo);
  } finally {
    await context.setOffline(false);
    await fixture.close();
  }
});

test('refreshes cached artwork after an asset-only deployment and then serves it offline', async ({ context, page }) => {
  const fixture = await startPwaFixture();
  try {
    await installWorker(page, fixture.url);
    const updatedLogo = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>';
    fixture.updateLogo(updatedLogo);

    const fetchLogo = () => page.evaluate(async () => (await fetch('/reel-logo.svg')).text());
    await expect.poll(fetchLogo).toBe(updatedLogo);
    await context.setOffline(true);
    expect(await fetchLogo()).toBe(updatedLogo);
  } finally {
    await context.setOffline(false);
    await fixture.close();
  }
});

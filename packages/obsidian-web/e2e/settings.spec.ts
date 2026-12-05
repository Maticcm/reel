import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import type { AddressInfo, Socket } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { fulfillMedia, installMediaFixture, MEDIA_SERVER } from './fixtures/media-detail';

const TEST_USER = process.env.OBSIDIAN_TEST_USER ?? 'test';
const TEST_PASS = process.env.OBSIDIAN_TEST_PASS ?? 'test';
const VISUAL_DIR = path.resolve(import.meta.dirname, '../test-results/visual-settings');

test('moves and restores keyboard focus when opening mobile Settings details', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installMediaFixture(page);
  await page.goto('/settings');

  const categories = page.getByRole('navigation', { name: 'Settings categories mobile' });
  const entries = [
    { trigger: categories.getByRole('button', { name: /^Playback/ }), heading: 'Playback' },
    { trigger: page.getByRole('button', { name: /^Test Reel Test Library/ }), heading: 'Account' }
  ];

  for (const { trigger, heading } of entries) {
    await trigger.press('Enter');
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'All Settings', exact: true }).press('Enter');
    await expect(trigger).toBeFocused();
  }
});

test('moves keyboard focus from Integrations to Personalization', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installMediaFixture(page);
  await page.route('**/api/recommendations/status', (route) =>
    route.fulfill({
      json: {
        modelVersion: 'fixture',
        semanticProvider: 'fixture',
        accessibleItems: 2,
        embeddedItems: 0,
        eventCount: 0,
        feedbackCount: 0,
        latency: { p50Ms: 0, p95Ms: 0, sampleCount: 0 },
        preferences: {
          personalizationEnabled: true,
          detailedTrackingEnabled: false,
          explorationRatio: 0.12,
          retentionDays: 180,
          favoriteGenres: [],
          seedItemIds: []
        }
      }
    })
  );
  await page.goto('/settings');

  const integrations = page.getByRole('navigation', { name: 'Settings categories mobile' })
    .getByRole('button', { name: /^Integrations/ });
  await integrations.press('Enter');
  await page.getByRole('button', { name: 'Manage personalization' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Personalization', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'All Settings', exact: true }).press('Enter');
  await expect(integrations).toBeFocused();
});
test('mobile Settings profile shows the full identity at enlarged text', async ({ page }) => {
  await installMediaFixture(page);
  for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/settings');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const profile = page.getByRole('button', { name: /^Test Reel Test Library/ });
    const identity = profile.getByText('Reel Test Library · Standard User', { exact: true });
    await expect(identity).toBeVisible();
    await expect.poll(() => profile.locator('p').evaluateAll((labels) =>
      Math.max(...labels.map((label) => label.scrollWidth - label.clientWidth))
    )).toBeLessThanOrEqual(1);

    await profile.focus();
    await expect(profile).toBeFocused();
    await expect.poll(() => profile.evaluate((button) => {
      const box = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    })).toBe(true);
    await profile.press('Enter');
    await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'All Settings', exact: true }).press('Enter');
    await expect(profile).toBeFocused();
  }
});

test('Account connection details and actions fit with enlarged text', async ({ page }) => {
  await installMediaFixture(page);
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/settings?section=account');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();

    const connection = page.getByText('Connected to Reel Test Library · Jellyfin v10.11.0', { exact: true });
    const switchProfile = page.getByRole('button', { name: 'Switch profile or server' });
    const signOut = page.getByRole('button', { name: 'Sign out', exact: true });
    await expect(connection).toBeVisible();
    await expect.poll(() => connection.evaluate((text) => text.scrollWidth - text.clientWidth)).toBeLessThanOrEqual(1);
    for (const action of [switchProfile, signOut]) {
      await action.focus();
      await expect(action).toBeFocused();
      await expect(action).toBeInViewport({ ratio: 0.99 });
      await expect.poll(() => action.evaluate((button) => {
        const box = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      })).toBe(true);
    }
  }
});

test('Account sign-out confirmation keeps Cancel visible with enlarged text', async ({ page }) => {
  await installMediaFixture(page);
  for (const viewport of [{ width: 320, height: 568 }, { width: 422, height: 195 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/settings?section=account');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const opener = page.getByRole('button', { name: 'Sign out', exact: true });
    await opener.press('Enter');

    const dialog = page.getByRole('alertdialog');
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    const confirm = dialog.getByRole('button', { name: 'Sign out', exact: true });
    await expect(cancel).toBeFocused();
    await expect(cancel).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => dialog.evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
    if (viewport.height === 195) {
      const details = dialog.getByRole('group', { name: 'Confirmation details' });
      await page.keyboard.press('Shift+Tab');
      await expect(details).toBeFocused();
      await page.keyboard.press('PageDown');
      await expect.poll(() => details.evaluate((region) => region.scrollTop)).toBeGreaterThan(0);
      await page.keyboard.press('Tab');
      await expect(cancel).toBeFocused();
      await expect(cancel).toBeInViewport({ ratio: 0.99 });
    }
    await page.keyboard.press('Tab');
    await expect(confirm).toBeFocused();
    await expect(confirm).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test('Restore defaults keeps Cancel and confirm reachable with enlarged text', async ({ page }) => {
  await installMediaFixture(page);
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 422, height: 195 },
    { width: 568, height: 320 }
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/settings?section=general');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const opener = page.getByRole('button', { name: 'Reset defaults' });
    await opener.press('Enter');

    const dialog = page.getByRole('alertdialog', { name: 'Restore default Reel preferences?' });
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    const confirm = dialog.getByRole('button', { name: 'Restore defaults' });
    await expect(cancel).toBeFocused();
    await expect(cancel).toBeInViewport({ ratio: 0.99 });
    await expect(confirm).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => dialog.evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);

    if (viewport.height === 195) {
      const details = dialog.getByRole('group', { name: 'Confirmation details' });
      await page.keyboard.press('Shift+Tab');
      await expect(details).toBeFocused();
      await page.keyboard.press('PageDown');
      await expect.poll(() => details.evaluate((region) => region.scrollTop)).toBeGreaterThan(0);
      await page.keyboard.press('Tab');
      await expect(cancel).toBeFocused();
      await expect(cancel).toBeInViewport({ ratio: 0.99 });
    }

    await page.keyboard.press('Tab');
    await expect(confirm).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test('mobile Settings names and summaries fit with enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installMediaFixture(page);
  await page.goto('/settings');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  const categories = page.getByRole('navigation', { name: 'Settings categories mobile' });
  const buttons = categories.getByRole('button');
  await expect(buttons).toHaveCount(5);
  await expect.poll(() => buttons.locator('p').evaluateAll((labels) =>
    Math.max(...labels.map((label) => label.scrollWidth - label.clientWidth))
  )).toBeLessThanOrEqual(1);

  await buttons.first().focus();
  for (let index = 0; index < 5; index++) {
    const category = buttons.nth(index);
    if (index > 0) await page.keyboard.press('Tab');
    await expect(category).toBeFocused();
    await expect(category).toHaveCSS('outline-offset', '-2px');
    await expect.poll(() => category.evaluate((button) => {
      const box = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    })).toBe(true);
  }
  const integrations = categories.getByRole('button', { name: /^Integrations/ });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Integrations', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'All Settings', exact: true }).press('Enter');
  await expect(integrations).toBeFocused();
});

test('scrolls focused Playback controls above the mobile navigation dock', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installMediaFixture(page);
  await page.goto('/settings?section=playback');

  await page.getByRole('heading', { name: 'Playback', exact: true }).focus();
  await page.keyboard.press('Tab');

  const quality = page.getByRole('combobox', { name: 'Maximum streaming quality' });
  await expect(quality).toBeFocused();
  const dock = page.getByRole('navigation', { name: 'Mobile navigation', exact: true });
  await expect.poll(async () => {
    const [control, navigation] = await Promise.all([quality.boundingBox(), dock.boundingBox()]);
    return control && navigation ? navigation.y - (control.y + control.height) : -Infinity;
  }).toBeGreaterThanOrEqual(0);
});

test('very short mobile views keep page and header controls reachable at enlarged text', async ({ page }) => {
  await installMediaFixture(page);
  for (const viewport of [{ width: 422, height: 195 }, { width: 568, height: 240 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/settings?section=playback');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.getByRole('heading', { name: 'Playback', exact: true }).focus();
    await page.keyboard.press('Tab');

    const quality = page.getByRole('combobox', { name: 'Maximum streaming quality' });
    const dock = page.getByRole('navigation', { name: 'Mobile navigation', exact: true });
    await expect(quality).toBeFocused();
    await expect.poll(async () => {
      const [control, navigation] = await Promise.all([quality.boundingBox(), dock.boundingBox()]);
      return control && navigation ? navigation.y - (control.y + control.height) : -Infinity;
    }).toBeGreaterThanOrEqual(0);
    await expect.poll(() => quality.evaluate((control) => {
      const box = control.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return control.contains(hit);
    })).toBe(true);

    const header = page.getByRole('navigation', { name: 'Primary navigation', exact: true });
    const search = header.getByRole('button', { name: 'Search library' });
    await search.focus();
    await expect(search).toBeInViewport({ ratio: 0.99 });
    await search.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(search).toBeFocused();
  }
});

test('Playback quality options stay readable while scrolling with enlarged text', async ({ page }) => {
  await installMediaFixture(page);
  for (const viewport of [
    { width: 422, height: 195 },
    { width: 568, height: 320 },
    { width: 720, height: 450 }
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/settings?section=playback');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const quality = page.getByRole('combobox', { name: 'Maximum streaming quality' });
    await quality.press('Enter');
    const list = page.getByRole('listbox');
    const first = list.getByRole('option').first();
    const last = list.getByRole('option').last();

    await page.keyboard.press('End');
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 0.97 });
    await page.keyboard.press('Home');
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport({ ratio: 0.97 });

    const options = list.locator('[data-radix-select-viewport]');
    await options.hover();
    const initialScroll = await options.evaluate((element) => element.scrollTop);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => options.evaluate((element) => element.scrollTop)).toBeGreaterThan(initialScroll);
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(quality).toBeFocused();
  }
});

test('keeps the newest local setting when an older Jellyfin save finishes', async ({ page }) => {
  await installMediaFixture(page);
  const firstSave = Promise.withResolvers<void>();
  const secondSave = Promise.withResolvers<void>();
  let savesStarted = 0;
  await page.route(`${MEDIA_SERVER}/DisplayPreferences/**`, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    savesStarted += 1;
    await (savesStarted === 1 ? firstSave.promise : secondSave.promise);
    await fulfillMedia(route, { status: 204 });
  });

  try {
    await page.goto('/settings');
    const techBadges = page.locator('#pref-tech-badges');
    await expect(techBadges).toHaveAttribute('aria-checked', 'true');
    await techBadges.click();
    await expect.poll(() => savesStarted).toBe(1);
    await techBadges.click();
    await expect(techBadges).toHaveAttribute('aria-checked', 'true');

    firstSave.resolve();
    await expect.poll(() => savesStarted).toBe(2);
    const savedLocally = await page.evaluate((server) => {
      const key = `obsidian.prefs.v2::${encodeURIComponent(server)}::fixture-user`;
      return JSON.parse(localStorage.getItem(key)!).showTechBadges;
    }, MEDIA_SERVER);
    expect(savedLocally).toBe(true);

    secondSave.resolve();
    await expect(page.getByRole('status').filter({ hasText: /^Synced ·/ }).first()).toBeVisible();
  } finally {
    firstSave.resolve();
    secondSave.resolve();
  }
});

function makeSvg(title: string, accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720" viewBox="0 0 480 720">
    <rect width="100%" height="100%" fill="#0C1017"/>
    <circle cx="240" cy="240" r="130" fill="${accent}" fill-opacity="0.28"/>
    <text x="36" y="640" fill="#F5F6F7" font-family="sans-serif" font-weight="700" font-size="28">${title}</text>
  </svg>`;
}

async function selectRadixOption(page: Page, triggerSelector: string, optionLabel: string | RegExp) {
  await page.locator(triggerSelector).click();
  await page.getByRole('option', { name: optionLabel }).click();
}

function startMockSettingsServers() {
  const openSockets = new Set<Socket>();
  const jellyfinCatalog: Array<Record<string, unknown>> = [
    {
      Id: 'jf-set-1',
      Name: 'Orbital Drift',
      Type: 'Movie',
      Genres: ['Sci-Fi', 'Thriller'],
      Overview: 'Deep orbit thriller.',
      ProductionYear: 2025,
      CommunityRating: 8.6,
      RunTimeTicks: 70_000_000_000,
      ProviderIds: { Tmdb: '5101' },
      DateCreated: '2026-10-01T10:00:00Z',
      BackdropImageTags: ['b1'],
      ImageTags: { Primary: 'p1' },
      UserData: { Key: 'jf-set-1', Played: true, IsFavorite: true, LastPlayedDate: '2026-11-01T10:00:00Z' }
    },
    {
      Id: 'jf-set-2',
      Name: 'Harbour Silence',
      Type: 'Movie',
      Genres: ['Drama', 'Mystery'],
      Overview: 'Coastal investigation.',
      ProductionYear: 2024,
      CommunityRating: 8.2,
      RunTimeTicks: 65_000_000_000,
      DateCreated: '2026-11-02T10:00:00Z',
      BackdropImageTags: ['b2'],
      ImageTags: { Primary: 'p2' },
      UserData: { Key: 'jf-set-2', Played: false, IsFavorite: false }
    }
  ];

  const users: Record<string, { id: string; name: string; token: string; isAdmin: boolean }> = {
    alice: { id: 'alice-set-admin', name: 'Alice', token: 'tok-alice-settings', isAdmin: true },
    bob: { id: 'bob-set-user', name: 'Bob', token: 'tok-bob-settings', isAdmin: false }
  };

  const displayPrefsByUser = new Map<string, Record<string, string>>();
  const state = {
    failDisplayPrefWrites: false,
    revokedTokens: new Set<string>(),
    seerrRequestPosts: 0
  };

  function resolveUser(req: http.IncomingMessage) {
    const xTok = String(req.headers['x-emby-token'] ?? '').trim();
    const authHdr = String(req.headers['authorization'] ?? '').trim();
    const match = /Token="?([^",]+)"?/i.exec(authHdr);
    const tok = xTok || match?.[1] || authHdr.replace(/^Bearer\s+/i, '');
    if (state.revokedTokens.has(tok)) return null;
    return Object.values(users).find((u) => u.token === tok) ?? null;
  }

  const jfServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (reqUrl.pathname === '/System/Info/Public') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Id: 'reel-settings-mock-jf', ServerName: 'Reel Mock Server', Version: '10.10.2' }));
        return;
      }
      if (reqUrl.pathname === '/System/Info') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Id: 'reel-settings-mock-jf', ServerName: 'Reel Mock Server', Version: '10.10.2', StartupWizardCompleted: true }));
        return;
      }
      if (reqUrl.pathname === '/Branding/Configuration') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({}));
        return;
      }
      if (reqUrl.pathname === '/QuickConnect/Enabled') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('false');
        return;
      }
      if (reqUrl.pathname === '/Users/Public') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify([
            { Id: users.alice!.id, Name: 'Alice', ServerId: 'reel-settings-mock-jf' },
            { Id: users.bob!.id, Name: 'Bob', ServerId: 'reel-settings-mock-jf' }
          ])
        );
        return;
      }
      if (reqUrl.pathname === '/Users/AuthenticateByName' && req.method === 'POST') {
        const parsed = JSON.parse(bodyStr || '{}') as { Username?: string };
        const u = users[(parsed.Username ?? '').toLowerCase()];
        if (!u) {
          res.writeHead(401);
          res.end('Unauthorized');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            AccessToken: u.token,
            User: {
              Id: u.id,
              Name: u.name,
              ServerId: 'reel-settings-mock-jf',
              Policy: { IsAdministrator: u.isAdmin, EnableAllFolders: true }
            }
          })
        );
        return;
      }
      if (
        reqUrl.pathname === '/Users/Me' ||
        (reqUrl.pathname.startsWith('/Users/') &&
          !reqUrl.pathname.includes('/Views') &&
          !reqUrl.pathname.includes('/Items'))
      ) {
        const u = resolveUser(req);
        if (!u) {
          res.writeHead(401);
          res.end('Unauthorized');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            Id: u.id,
            Name: u.name,
            Policy: { IsAdministrator: u.isAdmin, EnableAllFolders: true }
          })
        );
        return;
      }
      if (reqUrl.pathname === '/UserViews' || reqUrl.pathname.endsWith('/Views')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: [{ Id: 'lib-1', Name: 'Movies', Type: 'CollectionFolder' }], TotalRecordCount: 1 }));
        return;
      }
      if (
        reqUrl.pathname.endsWith('/Items/Resume') ||
        reqUrl.pathname === '/UserItems/Resume' ||
        reqUrl.pathname === '/Shows/NextUp'
      ) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: [], TotalRecordCount: 0 }));
        return;
      }
      if (reqUrl.pathname.endsWith('/Items/Latest')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(jellyfinCatalog));
        return;
      }
      if (reqUrl.pathname.endsWith('/Items')) {
        const inc = reqUrl.searchParams.get('IncludeItemTypes') || reqUrl.searchParams.get('includeItemTypes') || '';
        if (inc === 'Episode') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ Items: [], TotalRecordCount: 0 }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: jellyfinCatalog, TotalRecordCount: jellyfinCatalog.length }));
        return;
      }
      if (reqUrl.pathname.includes('/Images/')) {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        res.end(makeSvg('Reel', '#00A8E1'));
        return;
      }
      if (reqUrl.pathname.includes('/DisplayPreferences')) {
        const u = resolveUser(req);
        if (!u) {
          res.writeHead(401);
          res.end('Unauthorized');
          return;
        }
        const prefId = reqUrl.pathname.split('/DisplayPreferences/')[1]?.split('/')[0] ?? 'obsidian-prefs';
        const key = `${u.id}:${prefId}`;
        if (req.method === 'POST') {
          if (state.failDisplayPrefWrites) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Simulated DisplayPreferences failure' }));
            return;
          }
          const parsed = JSON.parse(bodyStr || '{}') as { CustomPrefs?: Record<string, string> };
          displayPrefsByUser.set(key, parsed.CustomPrefs ?? {});
          res.writeHead(204);
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            Id: prefId,
            CustomPrefs: displayPrefsByUser.get(key) ?? {}
          })
        );
        return;
      }
      if (reqUrl.pathname.includes('/Sessions/Logout')) {
        res.writeHead(204);
        res.end();
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ Items: [], TotalRecordCount: 0 }));
    });
  });

  jfServer.on('connection', (sock) => {
    openSockets.add(sock);
    sock.on('close', () => openSockets.delete(sock));
  });
  jfServer.on('upgrade', (req, sock) => {
    openSockets.add(sock as Socket);
    sock.on('close', () => openSockets.delete(sock as Socket));
    sock.on('error', () => {});
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      sock.destroy();
      return;
    }
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    sock.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
  });

  const seerrServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      if (reqUrl.pathname === '/api/v1/request' && req.method === 'POST') {
        state.seerrRequestPosts += 1;
      }
      if (req.headers['x-api-key'] !== 'seerr-secret-key-xyz') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Invalid API key' }));
        return;
      }
      if (reqUrl.pathname === '/api/v1/status') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ version: '2.4.0' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ results: [] }));
    });
  });

  seerrServer.on('connection', (sock) => {
    openSockets.add(sock);
    sock.on('close', () => openSockets.delete(sock));
  });

  return new Promise<{
    jfUrl: string;
    seerrUrl: string;
    state: typeof state;
    close: () => Promise<void>;
  }>((resolve) => {
    jfServer.listen(0, '127.0.0.1', () => {
      const jfPort = (jfServer.address() as AddressInfo).port;
      seerrServer.listen(0, '127.0.0.1', () => {
        const seerrPort = (seerrServer.address() as AddressInfo).port;
        resolve({
          jfUrl: `http://127.0.0.1:${jfPort}`,
          seerrUrl: `http://127.0.0.1:${seerrPort}`,
          state,
          close: async () => {
            for (const s of openSockets) s.destroy();
            openSockets.clear();
            jfServer.closeAllConnections?.();
            seerrServer.closeAllConnections?.();
            await Promise.all([
              new Promise<void>((r) => jfServer.close(() => r())),
              new Promise<void>((r) => seerrServer.close(() => r()))
            ]);
          }
        });
      });
    });
  });
}

test.describe('Reel Settings Complete Audit E2E', () => {
  test.beforeAll(() => {
    fs.mkdirSync(VISUAL_DIR, { recursive: true });
  });

  test('Live non-admin user (test/test): all categories, persistence across reload/navigation/re-login, rapid toggles, slow network, reduced motion & responsive mobile/tablet/desktop visual audit', async ({
    page
  }) => {
    test.skip(!process.env.REEL_LIVE_SERVER_URL, 'Opt in and configure a dedicated Jellyfin test server for live preference changes.');
    test.setTimeout(150_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const hydrationErrors: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      const txt = msg.text();
      if (/hydrat|didn't match|server rendered/i.test(txt)) hydrationErrors.push(txt);
      if (msg.type() === 'error') consoleErrors.push(txt);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login');
    await page.getByLabel('Username').fill(TEST_USER);
    await page.locator('#obsidian-password').fill(TEST_PASS);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL((u) => u.pathname === '/', { timeout: 25_000 });
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 25_000 });

    // Pin header node to verify seamless invisible client navigation to /settings
    await page.evaluate(() => {
      (window as unknown as { __settingsHeader?: Element | null }).__settingsHeader =
        document.querySelector('header');
    });

    await page.getByRole('button', { name: 'Account and settings menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await page.waitForURL((u) => u.pathname === '/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

    const navCheck = await page.evaluate(() => {
      const main = document.querySelector('#obsidian-main');
      return {
        sameHeader:
          document.querySelector('header') ===
          (window as unknown as { __settingsHeader?: Element | null }).__settingsHeader,
        anim: main ? getComputedStyle(main).animationName : 'missing'
      };
    });
    expect(navCheck.sameHeader).toBe(true);
    expect(navCheck.anim).toBe('none');

    const desktopNav = page.getByRole('navigation', { name: 'Settings categories' });
    // Strict permission isolation: Administration tab MUST be hidden for non-admin test user
    await expect(desktopNav.getByRole('button', { name: /Administration/i })).toHaveCount(0);

    // Direct ?section=administration URL falls back safely to General
    await page.goto('/settings?section=administration');
    await expect(page.getByRole('heading', { name: 'General', exact: true, level: 2 })).toBeVisible();
    await expect(desktopNav.getByRole('button', { name: /Administration/i })).toHaveCount(0);

    // 1. GENERAL SECTION: initial values, changes, persistence across reload/navigation/re-login, then restore
    await expect(page.getByRole('heading', { name: 'General', exact: true, level: 2 })).toBeVisible();
    await page.getByRole('radio', { name: 'Compact' }).click();
    await page.getByRole('radio', { name: 'Standard' }).click();
    await page.locator('#pref-reduce-motion').click();
    await expect(page.locator('html')).toHaveAttribute('data-obsidian-glass', 'standard');
    await expect(page.locator('html')).toHaveAttribute('data-reel-reduce-motion', 'true');
    await page.waitForTimeout(350);

    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-general.png') });

    // Reload persistence
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Compact' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: 'Standard' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#pref-reduce-motion')).toHaveAttribute('aria-checked', 'true');

    // Navigation persistence
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Movies', exact: true })
      .click();
    await page.waitForURL((u) => u.pathname === '/movies');
    await page.getByRole('button', { name: 'Account and settings menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await page.waitForURL((u) => u.pathname === '/settings');
    await expect(page.getByRole('radio', { name: 'Compact' })).toHaveAttribute('aria-checked', 'true');

    // Sign out and sign back in persistence
    await desktopNav.getByRole('button', { name: /Account/i }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL('/login');

    await page.getByLabel('Username').fill(TEST_USER);
    await page.locator('#obsidian-password').fill(TEST_PASS);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL((u) => u.pathname === '/', { timeout: 25_000 });

    await page.goto('/settings');
    await expect(page.getByRole('radio', { name: 'Compact' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-obsidian-glass', 'standard');

    // Restore General defaults via confirmed AlertDialog
    await page.getByRole('button', { name: 'Reset defaults' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restore defaults' }).click();
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await expect(page.getByRole('radio', { name: 'Comfortable' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: 'High' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#pref-reduce-motion')).toHaveAttribute('aria-checked', 'false');

    // 2. PLAYBACK SECTION: video, audio/subtitles, music crossfade/repeat/shuffle/volume + concurrent changes
    await desktopNav.getByRole('button', { name: /Playback/i }).click();
    await expect(page.getByRole('heading', { name: 'Playback', exact: true, level: 2 })).toBeVisible();

    await selectRadixOption(page, '#pref-bitrate', /1080p Saver \(8 Mbps\)/i);
    await selectRadixOption(page, '#pref-skip-mode', /Automatically skip segments/i);
    await selectRadixOption(page, '#pref-audio-lang', /^Japanese$/i);
    await selectRadixOption(page, '#pref-sub-lang', /^English$/i);
    await selectRadixOption(page, '#pref-sub-size', /Large \(120%\)/i);
    await page.locator('#pref-sub-preset').getByRole('radio', { name: /Classic Cinema/i }).click();
    await page.locator('#pref-autoplay').click();
    await page.getByRole('radio', { name: '2s' }).click();
    await selectRadixOption(page, '#pref-music-repeat', /Repeat queue/i);
    await page.locator('#pref-music-shuffle').click();

    await expect(page.getByTestId('subtitle-style-preview')).toContainText('120% scale');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-playback.png') });

    // Reload and verify Playback persistence (URL preserved via ?section=playback)
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Playback', exact: true, level: 2 })).toBeVisible();
    await expect(page.locator('#pref-bitrate')).toContainText('1080p Saver');
    await expect(page.locator('#pref-audio-lang')).toContainText('Japanese');
    await expect(page.locator('#pref-sub-lang')).toContainText('English');
    await expect(page.locator('#pref-autoplay')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('radio', { name: '2s' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#pref-music-repeat')).toContainText('Repeat queue');
    await expect(page.locator('#pref-music-shuffle')).toHaveAttribute('aria-checked', 'true');

    // Restore Playback + Music cleanly
    await selectRadixOption(page, '#pref-bitrate', /Original \/ Direct Play/i);
    await selectRadixOption(page, '#pref-skip-mode', /Show Skip button/i);
    await selectRadixOption(page, '#pref-audio-lang', /Server default/i);
    await selectRadixOption(page, '#pref-sub-lang', /Server default/i);
    await selectRadixOption(page, '#pref-sub-size', /Standard \(100%\)/i);
    await page.locator('#pref-sub-preset').getByRole('radio', { name: /Reel Signature/i }).click();
    await page.locator('#pref-autoplay').click();
    await page.getByRole('radio', { name: 'Off' }).click();
    await selectRadixOption(page, '#pref-music-repeat', /^Off$/i);
    await page.locator('#pref-music-shuffle').click();

    // 3. PERSONALIZATION SECTION (safe tuning without wiping test history)
    await desktopNav.getByRole('button', { name: /Personalization/i }).click();
    await expect(page.getByRole('heading', { name: /ORBIT Recommendations & Privacy/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Accessible Catalog')).toBeVisible({ timeout: 15_000 });

    const originalExpText = await page.locator('#orbit-exploration').innerText();
    await selectRadixOption(page, '#orbit-exploration', /20% — Curious discovery/i);
    await expect(page.locator('#orbit-exploration')).toContainText('20%');
    await expect(page.getByText(/^Saved$/i)).toBeVisible({ timeout: 10_000 });

    // Open Tune taste seeds dialog -> edit mode shows Cancel without skipping onboarding
    await page.getByRole('button', { name: 'Tune taste seeds' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Cancel' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-personalization.png') });

    // Reload & verify exploration persisted, then restore original value
    await page.reload();
    await expect(page.getByText('Accessible Catalog')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#orbit-exploration')).toContainText('20%');

    // Rapid toggling of tracking switch restores cleanly
    await page.locator('#orbit-tracking').click();
    await page.locator('#orbit-tracking').click();
    const restoreLabel = originalExpText.includes('0%')
      ? /0% — Pure taste match/i
      : originalExpText.includes('30%')
        ? /30% — Wide exploration/i
        : /12% — Balanced exploration/i;
    await selectRadixOption(page, '#orbit-exploration', restoreLabel);
    await expect(page.getByText(/^Saved$/i)).toBeVisible({ timeout: 10_000 });

    // 4. INTEGRATIONS SECTION: live Jellyfin connectivity probe + read-only Seerr status
    await desktopNav.getByRole('button', { name: /Integrations/i }).click();
    await expect(page.getByRole('heading', { name: 'Integrations', level: 2 })).toBeVisible();
    await page.getByRole('button', { name: 'Check connection' }).click();
    await expect(page.getByText(/Reachable · Jellyfin v/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#seerr-url')).toHaveCount(0);
    await expect(page.locator('#seerr-apikey')).toHaveCount(0);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-integrations.png') });

    // 5. ACCOUNT SECTION: profile display without exposing tokens
    await desktopNav.getByRole('button', { name: /Account/i }).click();
    await expect(page.getByRole('heading', { name: TEST_USER })).toBeVisible();
    await expect(page.getByText('Standard User')).toBeVisible();
    const secretToken = await page.evaluate(() => {
      const raw = window.localStorage.getItem('obsidian.auth.v1');
      const auth = JSON.parse(raw || '{}');
      const srv = auth.activeServerUrl;
      return String(auth.sessions?.[srv]?.accessToken || '');
    });
    expect(secretToken.length).toBeGreaterThan(4);
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain(secretToken);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-account.png') });

    // 6. VIEWPORT & INTERACTION COVERAGE: Tablet (768x1024), Mobile (390x844 & 320x568)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page
      .getByRole('navigation', { name: 'Settings categories tablet' })
      .getByRole('button', { name: /General/i })
      .click();
    await expect(page.getByRole('heading', { name: 'General', level: 2 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    ).toBe(false);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'tablet-general.png') });

    // Mobile 390x844: native category list -> Playback detail -> All Settings back button
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings');
    const mobileNav = page.getByRole('navigation', { name: 'Settings categories mobile' });
    await expect(mobileNav).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    ).toBe(false);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'mobile-category-list.png') });

    await mobileNav.getByRole('button', { name: /Playback/i }).click();
    await expect(page.getByRole('button', { name: 'All Settings' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Video Streaming', level: 2 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    ).toBe(false);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'mobile-playback-detail.png') });

    // Slow network + reduced motion category switch
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 200,
      downloadThroughput: (1.5 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8
    });
    await page.getByRole('button', { name: 'All Settings' }).click();
    await expect(mobileNav).toBeVisible();
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1
    });

    // Small iPhone 320px overflow check
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(mobileNav).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    ).toBe(false);

    expect(hydrationErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Isolated mock server: backend failure rollback, cross-user isolation, destructive ORBIT reset/delete, admin Seerr config/test, and 401 expiry', async ({
    page
  }) => {
    test.setTimeout(150_000);
    const { jfUrl, seerrUrl, state, close } = await startMockSettingsServers();
    const pageErrors: string[] = [];
    const hydrationErrors: string[] = [];
    const unexpectedConsoleErrors: string[] = [];
    let allowFaultHttpErrors = false;

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      const txt = msg.text();
      if (/hydrat|didn't match|server rendered/i.test(txt)) hydrationErrors.push(txt);
      if (msg.type() === 'error') {
        if (
          allowFaultHttpErrors &&
          /status of (401|500)|DisplayPreferences|ORBIT API error/i.test(txt)
        ) {
          return;
        }
        unexpectedConsoleErrors.push(txt);
      }
    });

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/login');
      await page.getByLabel('Jellyfin server URL').or(page.getByRole('button', { name: /Servers/i })).first().waitFor({ state: 'visible' });
      if (!(await page.getByLabel('Jellyfin server URL').isVisible())) {
        await page.getByRole('button', { name: /Servers/i }).click();
      }
      await page.getByLabel('Jellyfin server URL').fill(jfUrl);
      await page.getByRole('button', { name: 'Connect' }).click();
      await expect(page.getByRole('heading', { name: /Reel Mock Server/i })).toBeVisible();

      // 1. Login as Admin Alice -> set custom preferences
      await page.getByRole('button', { name: 'Alice' }).click();
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL('/');

      await page.goto('/settings');
      const desktopNav = page.getByRole('navigation', { name: 'Settings categories' });
      await expect(desktopNav.getByRole('button', { name: /Administration/i })).toBeVisible();

      await page.getByRole('radio', { name: 'Compact' }).click();
      await page.getByRole('radio', { name: 'Solid dark' }).click();
      await expect(page.getByText(/Synced/i).first()).toBeVisible({ timeout: 8_000 });

      // Backend 500 failure rollback test
      allowFaultHttpErrors = true;
      state.failDisplayPrefWrites = true;
      await page.locator('#pref-tech-badges').click();
      // Rolls back to checked=true after simulated 500 failure
      await expect(page.locator('#pref-tech-badges')).toHaveAttribute('aria-checked', 'true', { timeout: 8_000 });
      await expect(page.locator('[role="alert"]').first()).toContainText(/Unable to save preferences/i);
      state.failDisplayPrefWrites = false;
      allowFaultHttpErrors = false;

      // 2. Switch to Non-Admin Bob -> verify ZERO preference leakage & strict Admin isolation
      await desktopNav.getByRole('button', { name: /Account/i }).click();
      await page.getByRole('button', { name: 'Switch profile or server' }).click();
      await page.waitForURL('/login');
      await page.getByRole('button', { name: 'Bob' }).click();
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL('/');

      await page.goto('/settings');
      await expect(page.getByRole('radio', { name: 'Comfortable' })).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByRole('radio', { name: 'High' })).toHaveAttribute('aria-checked', 'true');
      await expect(desktopNav.getByRole('button', { name: /Administration/i })).toHaveCount(0);

      // Switch back to Admin Alice -> verify Alice's Compact & Solid dark remained intact
      await desktopNav.getByRole('button', { name: /Account/i }).click();
      await page.getByRole('button', { name: 'Switch profile or server' }).click();
      await page.waitForURL('/login');
      await page.getByRole('button', { name: 'Alice' }).click();
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL('/');

      await page.goto('/settings');
      await expect(page.getByRole('radio', { name: 'Compact' })).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByRole('radio', { name: 'Solid dark' })).toHaveAttribute('aria-checked', 'true');

      // 3. Destructive ORBIT Reset + Delete with backend failure guard
      await desktopNav.getByRole('button', { name: /Personalization/i }).click();
      await expect(page.getByText('Accessible Catalog')).toBeVisible({ timeout: 10_000 });

      await page.getByRole('button', { name: 'Reset learned preferences' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Reset preferences' }).click();
      await expect(page.getByRole('alertdialog')).toBeHidden({ timeout: 8_000 });
      await expect(page.locator('p', { hasText: /reset to cold start/i }).first()).toBeVisible();

      // Simulate DELETE failure first -> dialog MUST stay open and surface error
      allowFaultHttpErrors = true;
      await page.route('**/api/recommendations/preferences?mode=history', async (route) => {
        if (route.request().method() === 'DELETE') {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'Simulated history delete error' })
          });
        } else {
          await route.continue();
        }
      });
      await page.getByRole('button', { name: 'Delete local ORBIT history' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete history' }).click();
      await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText(/Simulated history delete error/i);
      await page.unroute('**/api/recommendations/preferences?mode=history');
      allowFaultHttpErrors = false;

      // Retry DELETE cleanly -> closes dialog & confirms deletion
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete history' }).click();
      await expect(page.getByRole('alertdialog')).toBeHidden({ timeout: 8_000 });
      await expect(page.locator('p', { hasText: /Local ORBIT recommendation history deleted/i }).first()).toBeVisible();
      await expect(page.getByText('0 events')).toBeVisible();

      // 4. Administration: Seerr disabled by default, Test Connection, Save, Reload Persistence, zero media requests
      await desktopNav.getByRole('button', { name: /Administration/i }).click();
      await expect(page.getByRole('heading', { name: /ORBIT → Seerr Integration/i })).toBeVisible();
      await expect(page.locator('#seerr-enable')).toHaveAttribute('aria-checked', 'false');
      await expect(page.locator('#seerr-ext-recs')).toBeDisabled();

      // URL validation & bad API key test failure
      await page.locator('#seerr-url').fill('ftp://invalid-scheme');
      await expect(page.locator('#seerr-url-error')).toBeVisible();
      await page.locator('#seerr-url').fill(seerrUrl);
      await page.locator('#seerr-apikey').fill('wrong-key');
      await page.getByRole('button', { name: 'Test Connection' }).click();
      await expect(page.getByText(/Invalid API key/i).first()).toBeVisible({ timeout: 8_000 });

      // Enable Seerr + valid credentials + Test Connection + Auto-request quota -> Save & Reload
      await page.locator('#seerr-enable').click();
      await page.locator('#seerr-apikey').fill('seerr-secret-key-xyz');
      // Typing clears stale inline failure badge before re-testing
      await expect(page.getByTestId('seerr-test-result')).toHaveCount(0);

      await page.getByRole('button', { name: 'Test Connection' }).click();
      await expect(page.locator('p', { hasText: /Connected to Seerr v2\.4\.0/i }).first()).toBeVisible({ timeout: 8_000 });

      await page.locator('#seerr-ext-recs').click();
      await page.locator('#seerr-auto-req').click();
      await page.getByRole('button', { name: 'Save Seerr Settings' }).click();
      await expect(page.locator('p', { hasText: /ORBIT × Seerr settings saved/i }).first()).toBeVisible({ timeout: 8_000 });

      await page.reload();
      await expect(page.getByRole('heading', { name: /ORBIT → Seerr Integration/i })).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('#seerr-enable')).toHaveAttribute('aria-checked', 'true');
      await expect(page.locator('#seerr-url')).toHaveValue(seerrUrl);
      await expect(page.locator('#seerr-auto-req')).toHaveAttribute('aria-checked', 'true');
      await expect(page.locator('body')).not.toContainText('seerr-secret-key-xyz');
      expect(state.seerrRequestPosts).toBe(0);

      // Run ORBIT cache rebuild + offline eval in Administration
      await page.getByRole('button', { name: 'Run evaluation' }).click();
      await expect(
        page.locator('p', { hasText: /ORBIT offline benchmark evaluation completed/i }).first()
      ).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('orbit-eval-result')).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-admin-seerr.png') });

      // Cleanly disable Seerr and confirm disable persists across reload
      await page.locator('#seerr-enable').click();
      await page.getByRole('button', { name: 'Save Seerr Settings' }).click();
      await expect(page.locator('p', { hasText: /ORBIT × Seerr settings saved/i }).first()).toBeVisible({ timeout: 8_000 });
      await page.reload();
      await expect(page.locator('#seerr-enable')).toHaveAttribute('aria-checked', 'false');

      // 5. Expired Session (401) graceful handling (both inline ORBIT 401 and global Jellyfin token revocation)
      allowFaultHttpErrors = true;
      await page.route('**/api/recommendations/status*', async (route) => {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Jellyfin authentication rejected or expired.' })
        });
      });
      await page.goto('/settings?section=personalization');
      await expect(page.getByText(/Your Jellyfin session has expired/i)).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('button', { name: 'Sign in again' })).toBeVisible();
      await page.unroute('**/api/recommendations/status*');

      state.revokedTokens.add('tok-alice-settings');
      await page.goto('/');
      await page.waitForURL('/login', { timeout: 10_000 });
      await expect(page.locator('#login-error')).toContainText(/Your Jellyfin session expired/i);

      expect(hydrationErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(unexpectedConsoleErrors).toEqual([]);
    } finally {
      await close();
    }
  });
});

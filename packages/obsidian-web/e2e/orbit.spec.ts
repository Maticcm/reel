import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import type { AddressInfo, Socket } from 'node:net';
import { expect, test } from '@playwright/test';

const VISUAL_DIR = path.resolve(import.meta.dirname, '../test-results/visual');

interface TestUserRecord {
  id: string;
  name: string;
  token: string;
  isAdmin: boolean;
  allowedItemIds: Set<string>;
}

function makeTestSvg(title: string, accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720" viewBox="0 0 480 720">
    <rect width="100%" height="100%" fill="#0C1017"/>
    <circle cx="320" cy="220" r="140" fill="${accent}" fill-opacity="0.22"/>
    <text x="36" y="640" fill="#F5F6F7" font-family="sans-serif" font-weight="700" font-size="28">${title}</text>
  </svg>`;
}

interface TestItemDto {
  Id: string;
  Name: string;
  Type: string;
  Genres: string[];
  Overview: string;
  ProductionYear: number;
  CommunityRating: number;
  RunTimeTicks?: number;
  DateCreated: string;
  People?: Array<{ Name: string; Type: string }>;
  BackdropImageTags: string[];
  ImageTags: { Primary: string };
  UserData?: { Key: string; Played: boolean; IsFavorite: boolean; LastPlayedDate?: string };
  MediaSources?: Array<{ Id: string; Container: string; SupportsDirectPlay: boolean; SupportsDirectStream: boolean; MediaStreams: unknown[] }>;
}

const ALL_CATALOG: TestItemDto[] = [
  {
    Id: 'seed-sci-1',
    Name: 'Solaris Echo',
    Type: 'Movie',
    Genres: ['Sci-Fi', 'Thriller'],
    Overview: 'An isolated astronaut experiences haunting memories aboard a deep space station.',
    ProductionYear: 2023,
    CommunityRating: 8.6,
    RunTimeTicks: 72_000_000_000,
    DateCreated: '2025-11-01T10:00:00Z',
    People: [{ Name: 'Nora Vance', Type: 'Director' }],
    BackdropImageTags: ['b1'],
    ImageTags: { Primary: 'p1' },
    UserData: { Key: 'seed-sci-1', Played: true, IsFavorite: true, LastPlayedDate: '2026-10-01T10:00:00Z' }
  },
  {
    Id: 'seed-sci-2',
    Name: 'Glass Orbit',
    Type: 'Movie',
    Genres: ['Sci-Fi', 'Mystery'],
    Overview: 'A time paradox investigation uncovers political intrigue across off-world colonies.',
    ProductionYear: 2024,
    CommunityRating: 8.4,
    RunTimeTicks: 68_000_000_000,
    DateCreated: '2025-11-05T10:00:00Z',
    People: [{ Name: 'Nora Vance', Type: 'Director' }],
    BackdropImageTags: ['b2'],
    ImageTags: { Primary: 'p2' },
    UserData: { Key: 'seed-sci-2', Played: true, IsFavorite: true, LastPlayedDate: '2026-10-12T10:00:00Z' }
  },
  {
    Id: 'cand-sci-1',
    Name: 'Chrono Paradox',
    Type: 'Movie',
    Genres: ['Sci-Fi', 'Thriller'],
    Overview: 'Stranded orbital researchers confront paranoia and survival during a time loop.',
    ProductionYear: 2025,
    CommunityRating: 8.7,
    RunTimeTicks: 75_000_000_000,
    DateCreated: '2026-11-10T10:00:00Z',
    People: [{ Name: 'Nora Vance', Type: 'Director' }],
    BackdropImageTags: ['b3'],
    ImageTags: { Primary: 'p3' },
    MediaSources: [{ Id: 'src-c1', Container: 'mp4', SupportsDirectPlay: true, SupportsDirectStream: true, MediaStreams: [] }]
  },
  {
    Id: 'cand-sci-2',
    Name: 'Orbital Silence',
    Type: 'Movie',
    Genres: ['Sci-Fi', 'Mystery'],
    Overview: 'A forensic analyst investigates a missing crew inside a deep space observatory.',
    ProductionYear: 2025,
    CommunityRating: 8.2,
    RunTimeTicks: 70_000_000_000,
    DateCreated: '2026-11-12T10:00:00Z',
    BackdropImageTags: ['b4'],
    ImageTags: { Primary: 'p4' },
    MediaSources: [{ Id: 'src-c2', Container: 'mp4', SupportsDirectPlay: true, SupportsDirectStream: true, MediaStreams: [] }]
  },
  {
    Id: 'cand-sci-3',
    Name: 'Void Station',
    Type: 'Movie',
    Genres: ['Sci-Fi', 'Drama'],
    Overview: 'Alone in lunar orbit, an engineer intercepts a mysterious distress transmission.',
    ProductionYear: 2024,
    CommunityRating: 7.9,
    RunTimeTicks: 64_000_000_000,
    DateCreated: '2026-11-08T10:00:00Z',
    BackdropImageTags: ['b5'],
    ImageTags: { Primary: 'p5' },
    MediaSources: [{ Id: 'src-c3', Container: 'mp4', SupportsDirectPlay: true, SupportsDirectStream: true, MediaStreams: [] }]
  },
  {
    Id: 'cand-gem-1',
    Name: 'Quiet Observatory',
    Type: 'Movie',
    Genres: ['Mystery', 'Thriller'],
    Overview: 'Isolated winter scientists decode strange atmospheric signals causing paranoia.',
    ProductionYear: 2022,
    CommunityRating: 8.3,
    RunTimeTicks: 62_000_000_000,
    DateCreated: '2025-10-01T10:00:00Z',
    BackdropImageTags: ['b6'],
    ImageTags: { Primary: 'p6' },
    MediaSources: [{ Id: 'src-g1', Container: 'mp4', SupportsDirectPlay: true, SupportsDirectStream: true, MediaStreams: [] }]
  },
  {
    Id: 'cand-exp-1',
    Name: 'Harbour Notes',
    Type: 'Movie',
    Genres: ['Music', 'Biography'],
    Overview: 'A virtuoso cellist chases artistic perfection while healing from family grief.',
    ProductionYear: 2021,
    CommunityRating: 7.8,
    RunTimeTicks: 60_000_000_000,
    DateCreated: '2026-09-01T10:00:00Z',
    BackdropImageTags: ['b7'],
    ImageTags: { Primary: 'p7' }
  },
  {
    Id: 'cand-exp-2',
    Name: 'Alpine Detour',
    Type: 'Movie',
    Genres: ['Adventure', 'Comedy'],
    Overview: 'Two siblings embark on a cross-country mountain road trip.',
    ProductionYear: 2023,
    CommunityRating: 7.4,
    RunTimeTicks: 58_000_000_000,
    DateCreated: '2026-10-15T10:00:00Z',
    BackdropImageTags: ['b8'],
    ImageTags: { Primary: 'p8' }
  },
  {
    Id: 'series-orbit-1',
    Name: 'Deep Signal Protocol',
    Type: 'Series',
    Genres: ['Sci-Fi', 'Thriller'],
    Overview: 'Conspiracy agents uncover a surveillance simulation in near-future Geneva.',
    ProductionYear: 2025,
    CommunityRating: 8.5,
    DateCreated: '2026-11-09T10:00:00Z',
    BackdropImageTags: ['b9'],
    ImageTags: { Primary: 'p9' }
  },
  {
    Id: 'alice-secret-film',
    Name: 'Classified Admin Archive',
    Type: 'Movie',
    Genres: ['Sci-Fi', 'Thriller'],
    Overview: 'Strictly admin-only archival documentary on deep space time experiments.',
    ProductionYear: 2026,
    CommunityRating: 9.1,
    RunTimeTicks: 60_000_000_000,
    DateCreated: '2026-11-18T10:00:00Z',
    BackdropImageTags: ['b10'],
    ImageTags: { Primary: 'p10' }
  }
];

function startMultiUserTestServer() {
  const users: Record<string, TestUserRecord> = {
    alice: {
      id: 'alice-user-id',
      name: 'Alice',
      token: 'tok-alice-secret',
      isAdmin: true,
      allowedItemIds: new Set(ALL_CATALOG.map((i) => i.Id))
    },
    bob: {
      id: 'bob-user-id',
      name: 'Bob',
      token: 'tok-bob-secret',
      isAdmin: false,
      allowedItemIds: new Set(ALL_CATALOG.filter((i) => i.Id !== 'alice-secret-film').map((i) => i.Id))
    }
  };

  function resolveUserByToken(req: http.IncomingMessage): TestUserRecord | null {
    const xTok = String(req.headers['x-emby-token'] ?? '').trim();
    const authHdr = String(req.headers['authorization'] ?? '').trim();
    const match = /Token="?([^",]+)"?/i.exec(authHdr);
    const tok = xTok || match?.[1] || authHdr.replace(/^Bearer\s+/i, '');
    return Object.values(users).find((u) => u.token === tok) ?? null;
  }

  const server = http.createServer((req, res) => {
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
        res.end(JSON.stringify({ Id: 'orbit-test-srv', ServerName: 'ORBIT MultiUser Server', Version: '10.10.0' }));
        return;
      }
      if (reqUrl.pathname === '/System/Info') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Id: 'orbit-test-srv', ServerName: 'ORBIT MultiUser Server', Version: '10.10.0', StartupWizardCompleted: true }));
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
        res.end(JSON.stringify([
          { Id: users.alice!.id, Name: 'Alice', ServerId: 'orbit-test-srv' },
          { Id: users.bob!.id, Name: 'Bob', ServerId: 'orbit-test-srv' }
        ]));
        return;
      }
      if (reqUrl.pathname === '/Users/AuthenticateByName' && req.method === 'POST') {
        const body = JSON.parse(bodyStr || '{}') as { Username?: string };
        const key = (body.Username ?? '').trim().toLowerCase();
        const u = users[key];
        if (!u) {
          res.writeHead(401);
          res.end('Unauthorized');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          AccessToken: u.token,
          User: {
            Id: u.id,
            Name: u.name,
            ServerId: 'orbit-test-srv',
            Policy: {
              IsAdministrator: u.isAdmin,
              EnableAllFolders: u.isAdmin,
              EnabledFolders: u.isAdmin ? [] : ['public-folder']
            }
          }
        }));
        return;
      }
      if (reqUrl.pathname === '/Users/Me' || (reqUrl.pathname.startsWith('/Users/') && !reqUrl.pathname.includes('/Views') && !reqUrl.pathname.includes('/Items'))) {
        const u = resolveUserByToken(req);
        if (!u) {
          res.writeHead(401);
          res.end('Unauthorized');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          Id: u.id,
          Name: u.name,
          Policy: {
            IsAdministrator: u.isAdmin,
            EnableAllFolders: u.isAdmin,
            EnabledFolders: u.isAdmin ? [] : ['public-folder']
          }
        }));
        return;
      }
      if (reqUrl.pathname === '/UserViews' || reqUrl.pathname.endsWith('/Views')) {
        const u = resolveUserByToken(req);
        if (!u) { res.writeHead(401); res.end('Unauthorized'); return; }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: [{ Id: 'lib-1', Name: 'Movies', Type: 'CollectionFolder' }], TotalRecordCount: 1 }));
        return;
      }
      if (reqUrl.pathname.endsWith('/Items/Resume') || reqUrl.pathname === '/UserItems/Resume') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: [], TotalRecordCount: 0 }));
        return;
      }
      if (reqUrl.pathname.endsWith('/Items/Latest')) {
        const u = resolveUserByToken(req);
        if (!u) { res.writeHead(401); res.end('Unauthorized'); return; }
        const reqTypes = (reqUrl.searchParams.get('includeItemTypes') || reqUrl.searchParams.get('IncludeItemTypes') || '').split(',').filter(Boolean);
        let items = ALL_CATALOG.filter((i) => u.allowedItemIds.has(i.Id));
        if (reqTypes.length > 0) {
          items = items.filter((i) => reqTypes.includes(i.Type));
        }
        if (u.id === users.bob!.id) {
          items = items.map((i) => ({ ...i, UserData: { Key: i.Id, Played: false, IsFavorite: false } }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(items.slice(0, 6)));
        return;
      }
      if (reqUrl.pathname.endsWith('/Items')) {
        const u = resolveUserByToken(req);
        if (!u) { res.writeHead(401); res.end('Unauthorized'); return; }
        const incTypes = reqUrl.searchParams.get('IncludeItemTypes') || reqUrl.searchParams.get('includeItemTypes') || '';
        if (incTypes === 'Episode') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ Items: [], TotalRecordCount: 0 }));
          return;
        }
        let items = ALL_CATALOG.filter((i) => u.allowedItemIds.has(i.Id));
        if (incTypes) {
          const allowedTypes = new Set(incTypes.split(','));
          items = items.filter((i) => allowedTypes.has(i.Type));
        }
        if (u.id === users.bob!.id) {
          items = items.map((i) => ({ ...i, UserData: { Key: i.Id, Played: false, IsFavorite: false } }));
        }
        const filters = reqUrl.searchParams.get('Filters') || reqUrl.searchParams.get('filters') || '';
        if (filters.includes('IsPlayed') || reqUrl.searchParams.get('isPlayed') === 'true') {
          items = items.filter((i) => i.UserData?.Played);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: items, TotalRecordCount: items.length }));
        return;
      }
      if (reqUrl.pathname.includes('/Items/') && !reqUrl.pathname.includes('/Images/') && !reqUrl.pathname.includes('/Similar') && !reqUrl.pathname.includes('/PlaybackInfo')) {
        const u = resolveUserByToken(req);
        if (!u) { res.writeHead(401); res.end('Unauthorized'); return; }
        const itemId = reqUrl.pathname.split('/Items/')[1]?.split('/')[0] ?? '';
        const found = ALL_CATALOG.find((i) => i.Id === itemId && u.allowedItemIds.has(i.Id));
        if (!found) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(found));
        return;
      }
      if (reqUrl.pathname === '/Shows/NextUp') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: [], TotalRecordCount: 0 }));
        return;
      }
      if (reqUrl.pathname.includes('/Similar')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: ALL_CATALOG.slice(2, 5), TotalRecordCount: 3 }));
        return;
      }
      if (reqUrl.pathname.includes('/Images/')) {
        const id = reqUrl.pathname.split('/Items/')[1]?.split('/')[0] ?? 'item';
        const match = ALL_CATALOG.find((i) => i.Id === id);
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
        res.end(makeTestSvg(match?.Name ?? 'Obsidian', id.includes('secret') ? '#F16A70' : '#00A8E1'));
        return;
      }
      if (reqUrl.pathname === '/Genres') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: [{ Name: 'Sci-Fi' }, { Name: 'Thriller' }, { Name: 'Mystery' }], TotalRecordCount: 3 }));
        return;
      }
      if (reqUrl.pathname.includes('/DisplayPreferences')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Id: 'obsidian', CustomPrefs: {} }));
        return;
      }
      if (reqUrl.pathname.includes('/PlaybackInfo')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          PlaySessionId: 'play-orbit-1',
          MediaSources: [{ Id: 'src-c1', Container: 'mp4', SupportsDirectPlay: true, SupportsDirectStream: true, MediaStreams: [] }]
        }));
        return;
      }
      if (reqUrl.pathname.includes('/Videos/') && reqUrl.pathname.includes('/stream')) {
        res.writeHead(200, { 'Content-Type': 'video/mp4' });
        res.end(Buffer.alloc(0));
        return;
      }
      if (reqUrl.pathname.includes('/Sessions/')) {
        res.writeHead(204);
        res.end();
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({}));
    });
  });

  const openSockets = new Set<Socket>();
  server.on('connection', (socket) => {
    openSockets.add(socket);
    socket.on('close', () => openSockets.delete(socket));
  });

  server.on('upgrade', (req, socket) => {
    openSockets.add(socket as Socket);
    socket.on('close', () => openSockets.delete(socket as Socket));
    socket.on('error', () => {});
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
  });

  const close = () =>
    new Promise<void>((resolve) => {
      for (const sock of openSockets) {
        sock.destroy();
      }
      openSockets.clear();
      server.closeAllConnections?.();
      server.close(() => resolve());
    });

  return new Promise<{ server: http.Server; baseUrl: string; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}`, close });
    });
  });
}

test('Project ORBIT multi-user E2E: personalization, feedback, playback, Not Interested, Reset & strict permission isolation', async ({
  page
}) => {
  test.setTimeout(120_000);
  const { baseUrl: jfUrl, close: closeServer } = await startMultiUserTestServer();
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const hydrationErrors: string[] = [];

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    const text = msg.text();
    if (/hydrat|didn't match|server rendered/i.test(text)) hydrationErrors.push(text);
    if (msg.type() === 'error') consoleErrors.push(text);
  });

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login');

    // Connect to the ephemeral multi-user local Jellyfin test server
    await page.getByLabel('Jellyfin server URL').or(page.getByRole('button', { name: /Servers/i })).first().waitFor({ state: 'visible' });
    if (!(await page.getByLabel('Jellyfin server URL').isVisible())) {
      await page.getByRole('button', { name: /Servers/i }).click();
    }
    await page.getByLabel('Jellyfin server URL').fill(jfUrl);
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByRole('heading', { name: /Sign in to ORBIT MultiUser Server/i })).toBeVisible();

    // 1. Login as Alice (has watched Sci-Fi/Thriller seeds + access to Classified Admin Archive)
    await page.getByRole('button', { name: 'Alice' }).click();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('/');

    // 2. Verify ORBIT discovery shelves & evidence explanations render
    await expect(page.getByRole('heading', { name: 'Top Picks for You' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Chrono Paradox/i).first()).toBeVisible();
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'orbit-home-desktop.png'), fullPage: false });

    // 3. Submit positive "Like" feedback from card and verify toast + query update
    const likeBtn = page.getByRole('button', { name: /Like Chrono Paradox/i }).first();
    await likeBtn.click({ force: true });
    await expect(page.locator('p', { hasText: /Tuned ORBIT/i }).first()).toBeVisible({ timeout: 8_000 });

    // 4. Open recommended movie Details -> verify explanation pill & More Like This -> open player
    await page.getByRole('link', { name: 'Chrono Paradox' }).first().click();
    await expect(page.getByRole('heading', { name: 'Chrono Paradox', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'More Like This' })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('link', { name: /Play/i }).first().click();
    await page.waitForURL('/watch/cand-sci-1');
    await expect(page.getByRole('heading', { name: 'Chrono Paradox', level: 1 })).toBeVisible();
    await page.evaluate(() => {
      const video = document.querySelector('video');
      if (video) {
        Object.defineProperty(video, 'duration', { value: 3600, configurable: true });
        Object.defineProperty(video, 'currentTime', { value: 920, configurable: true });
        video.dispatchEvent(new Event('timeupdate'));
      }
    });
    await page.waitForTimeout(1600);

    // 5. Return home & mark a recommended title Not Interested -> verify immediate disappearance from ORBIT shelves & persistence across reload
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Top Picks for You' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: /Not interested in Orbital Silence/i }).first()).toBeVisible();
    await page.getByRole('button', { name: /Not interested in Orbital Silence/i }).first().click({ force: true });
    await expect(page.getByRole('button', { name: /Not interested in Orbital Silence/i })).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Top Picks for You' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: /Not interested in Orbital Silence/i })).toHaveCount(0);

    // Capture mobile view
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'orbit-home-mobile.png'), fullPage: false });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 6. Settings -> ORBIT Personalization & Privacy panel + Reset learned preferences
    await page.goto('/settings');
    await page.getByRole('navigation', { name: 'Settings categories' }).getByRole('button', { name: /Personalization/i }).click();
    await expect(page.getByRole('heading', { name: /ORBIT Recommendations & Privacy/i })).toBeVisible();
    await expect(page.getByText(/Accessible Catalog/i)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'orbit-settings-desktop.png'), fullPage: false });

    await page.getByRole('button', { name: 'Reset learned preferences' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reset preferences' }).click();
    await expect(page.locator('p', { hasText: /reset to cold start/i }).first()).toBeVisible({ timeout: 8_000 });

    // 7. Sign out / Switch profile to restricted user Bob -> verify zero cross-user leakage of Alice-only title
    await page.getByRole('navigation', { name: 'Settings categories' }).getByRole('button', { name: /Account/i }).click();
    await page.getByRole('button', { name: 'Switch profile or server' }).click();
    await page.waitForURL('/login');
    await page.getByRole('button', { name: 'Bob' }).click();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('/');

    await expect(page.getByRole('heading', { name: 'Top Picks for You' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Classified Admin Archive/i)).toHaveCount(0);

    // Direct API security check: Bob requesting explain/similar for restricted ID MUST be 404
    const bobToken = await page.evaluate((srv) => {
      const authRaw = window.localStorage.getItem('obsidian.auth.v1');
      const auth = JSON.parse(authRaw || '{}');
      return String(auth.sessions?.[srv]?.accessToken || '');
    }, jfUrl);
    const bobExplainRes = await page.request.get('/api/recommendations/explain/alice-secret-film', {
      headers: { 'X-Obsidian-Server': jfUrl, Authorization: `Bearer ${bobToken}` }
    });
    expect(bobExplainRes.status()).toBe(404);
    const bobSimilarRes = await page.request.get('/api/recommendations/similar/alice-secret-film', {
      headers: { 'X-Obsidian-Server': jfUrl, Authorization: `Bearer ${bobToken}` }
    });
    expect(bobSimilarRes.status()).toBe(404);

    // Sign out cleanly
    await page.goto('/settings');
    await page.getByRole('navigation', { name: 'Settings categories' }).getByRole('button', { name: /Account/i }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL('/login');

    expect(hydrationErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await closeServer();
  }
});

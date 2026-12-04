import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import type { AddressInfo, Socket } from 'node:net';
import { expect, test } from '@playwright/test';

const VISUAL_DIR = path.resolve(import.meta.dirname, '../test-results/visual');

function makeSvg(title: string, accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720" viewBox="0 0 480 720">
    <rect width="100%" height="100%" fill="#0C1017"/>
    <circle cx="240" cy="240" r="130" fill="${accent}" fill-opacity="0.28"/>
    <text x="36" y="640" fill="#F5F6F7" font-family="sans-serif" font-weight="700" font-size="28">${title}</text>
  </svg>`;
}

function startMockServers() {
  const openSockets = new Set<Socket>();
  const jellyfinCatalog: Array<Record<string, unknown>> = [
    {
      Id: 'jf-solaris',
      Name: 'Solaris Echo',
      Type: 'Movie',
      Genres: ['Sci-Fi', 'Thriller'],
      Overview: 'Deep space astronaut experiences isolation.',
      ProductionYear: 2024,
      CommunityRating: 8.7,
      RunTimeTicks: 70_000_000_000,
      ProviderIds: { Tmdb: '5001' },
      DateCreated: '2026-10-01T10:00:00Z',
      BackdropImageTags: ['b1'],
      ImageTags: { Primary: 'p1' },
      UserData: { Key: 'jf-solaris', Played: true, IsFavorite: true, LastPlayedDate: '2026-11-01T10:00:00Z' }
    },
    {
      Id: 'jf-void',
      Name: 'Void Station',
      Type: 'Movie',
      Genres: ['Sci-Fi', 'Drama'],
      Overview: 'Lunar orbit distress signal.',
      ProductionYear: 2025,
      CommunityRating: 8.1,
      RunTimeTicks: 65_000_000_000,
      DateCreated: '2026-11-02T10:00:00Z',
      BackdropImageTags: ['b2'],
      ImageTags: { Primary: 'p2' },
      UserData: { Key: 'jf-void', Played: false, IsFavorite: false }
    }
  ];

  const seerrRequests: Array<{
    id: number;
    status: number;
    type: 'movie' | 'tv';
    tmdbId: number;
    seasons?: number[];
  }> = [];
  let seerrBaseUrl = '';

  const users: Record<string, { id: string; name: string; token: string; isAdmin: boolean }> = {
    alice: { id: 'alice-seerr-admin', name: 'Alice', token: 'tok-alice-seerr', isAdmin: true },
    bob: { id: 'bob-seerr-user', name: 'Bob', token: 'tok-bob-seerr', isAdmin: false }
  };

  function resolveUser(req: http.IncomingMessage) {
    const xTok = String(req.headers['x-emby-token'] ?? '').trim();
    const authHdr = String(req.headers['authorization'] ?? '').trim();
    const match = /Token="?([^",]+)"?/i.exec(authHdr);
    const tok = xTok || match?.[1] || authHdr.replace(/^Bearer\s+/i, '');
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
        res.end(JSON.stringify({ Id: 'seerr-e2e-jf', ServerName: 'Obsidian Seerr Test JF', Version: '10.10.0' }));
        return;
      }
      if (reqUrl.pathname === '/System/Info') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Id: 'seerr-e2e-jf', ServerName: 'Obsidian Seerr Test JF', StartupWizardCompleted: true }));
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
            { Id: users.alice!.id, Name: 'Alice', ServerId: 'seerr-e2e-jf' },
            { Id: users.bob!.id, Name: 'Bob', ServerId: 'seerr-e2e-jf' }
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
              ServerId: 'seerr-e2e-jf',
              Policy: { IsAdministrator: u.isAdmin, EnableAllFolders: true }
            }
          })
        );
        return;
      }
      if (reqUrl.pathname === '/Users/Me' || (reqUrl.pathname.startsWith('/Users/') && !reqUrl.pathname.includes('/Views') && !reqUrl.pathname.includes('/Items'))) {
        const u = resolveUser(req);
        if (!u) {
          res.writeHead(401);
          res.end('Unauthorized');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Id: u.id, Name: u.name, Policy: { IsAdministrator: u.isAdmin, EnableAllFolders: true } }));
        return;
      }
      if (reqUrl.pathname === '/UserViews' || reqUrl.pathname.endsWith('/Views')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Items: [{ Id: 'lib-1', Name: 'Movies', Type: 'CollectionFolder' }], TotalRecordCount: 1 }));
        return;
      }
      if (reqUrl.pathname.endsWith('/Items/Resume') || reqUrl.pathname === '/UserItems/Resume' || reqUrl.pathname === '/Shows/NextUp') {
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
        res.end(makeSvg('Obsidian', '#00A8E1'));
        return;
      }
      if (reqUrl.pathname.includes('/DisplayPreferences')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Id: 'obsidian', CustomPrefs: {} }));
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
    const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  });

  const seerrServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname.startsWith('/poster/')) {
      const label = reqUrl.pathname.includes('9902') ? 'Signal Archive' : 'Horizon Nine';
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      res.end(makeSvg(label, '#38BDF8'));
      return;
    }

    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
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
      if (reqUrl.pathname.startsWith('/api/v1/user/jellyfin/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 7, jellyfinUserId: reqUrl.pathname.split('/').pop(), username: 'mapped' }));
        return;
      }
      if (reqUrl.pathname === '/api/v1/discover/trending') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            results: [
              {
                id: 5001,
                mediaType: 'movie',
                title: 'Solaris Echo',
                genreIds: [878, 53],
                overview: 'Duplicate title already in Jellyfin.',
                releaseDate: '2024-01-01',
                voteAverage: 8.7,
                posterPath: `${seerrBaseUrl}/poster/9901.svg`
              },
              {
                id: 9901,
                mediaType: 'movie',
                title: 'Horizon Nine',
                genreIds: [878, 53],
                overview: 'A time paradox expedition stranded beyond Saturn.',
                releaseDate: '2025-07-12',
                voteAverage: 8.5,
                posterPath: `${seerrBaseUrl}/poster/9901.svg`,
                backdropPath: `${seerrBaseUrl}/poster/9901.svg`,
                mediaInfo: seerrRequests.find((r) => r.tmdbId === 9901)
                  ? { id: 901, tmdbId: 9901, status: 3, requests: [{ id: 1, status: 2 }] }
                  : undefined
              },
              {
                id: 9902,
                mediaType: 'tv',
                name: 'Signal Archive',
                genreIds: [878, 9648],
                overview: 'Investigators decode deep-space transmissions across timelines.',
                firstAirDate: '2025-09-10',
                voteAverage: 8.3,
                posterPath: `${seerrBaseUrl}/poster/9902.svg`,
                backdropPath: `${seerrBaseUrl}/poster/9902.svg`
              }
            ]
          })
        );
        return;
      }
      if (reqUrl.pathname.startsWith('/api/v1/discover/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ results: [] }));
        return;
      }
      if (reqUrl.pathname === '/api/v1/movie/9901') {
        const existing = seerrRequests.find((r) => r.tmdbId === 9901);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            id: 9901,
            title: 'Horizon Nine',
            tagline: 'Time does not wait in deep orbit.',
            overview: 'A time paradox expedition stranded beyond Saturn.',
            releaseDate: '2025-07-12',
            runtime: 124,
            voteAverage: 8.5,
            genres: [{ id: 878, name: 'Sci-Fi' }, { id: 53, name: 'Thriller' }],
            posterPath: `${seerrBaseUrl}/poster/9901.svg`,
            backdropPath: `${seerrBaseUrl}/poster/9901.svg`,
            credits: { cast: [{ name: 'Elena Vance', character: 'Commander Rhea' }], crew: [{ name: 'Nora Vance', job: 'Director' }] },
            mediaInfo: existing ? { id: 901, tmdbId: 9901, status: 3, requests: [{ id: existing.id, status: existing.status }] } : undefined
          })
        );
        return;
      }
      if (reqUrl.pathname === '/api/v1/tv/9902') {
        const reqs = seerrRequests.filter((r) => r.tmdbId === 9902);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            id: 9902,
            name: 'Signal Archive',
            overview: 'Investigators decode deep-space transmissions across timelines.',
            firstAirDate: '2025-09-10',
            voteAverage: 8.3,
            genres: [{ id: 878, name: 'Sci-Fi' }],
            posterPath: `${seerrBaseUrl}/poster/9902.svg`,
            backdropPath: `${seerrBaseUrl}/poster/9902.svg`,
            seasons: [
              { seasonNumber: 1, name: 'Season 1', episodeCount: 8 },
              { seasonNumber: 2, name: 'Season 2', episodeCount: 10 }
            ],
            mediaInfo: reqs.length
              ? {
                  id: 902,
                  tmdbId: 9902,
                  status: 3,
                  requests: reqs.map((r) => ({
                    id: r.id,
                    status: r.status,
                    seasons: (r.seasons ?? []).map((s) => ({ seasonNumber: s, status: r.status }))
                  })),
                  seasons: reqs.flatMap((r) => (r.seasons ?? []).map((s) => ({ seasonNumber: s, status: 3 })))
                }
              : undefined
          })
        );
        return;
      }
      if (reqUrl.pathname === '/api/v1/request' && req.method === 'POST') {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
          mediaType: 'movie' | 'tv';
          mediaId: number;
          seasons?: number[];
        };
        const created = {
          id: 500 + seerrRequests.length,
          status: 2,
          type: body.mediaType,
          tmdbId: body.mediaId,
          seasons: body.seasons
        };
        seerrRequests.push(created);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: created.id, status: created.status, type: created.type, media: { id: 900, status: 3 } }));
        return;
      }
      if (reqUrl.pathname === '/api/v1/request' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            results: seerrRequests.map((r) => ({
              id: r.id,
              status: r.status,
              type: r.type,
              media: { id: 900, tmdbId: r.tmdbId, status: 3 }
            }))
          })
        );
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });
  });

  seerrServer.on('connection', (sock) => {
    openSockets.add(sock);
    sock.on('close', () => openSockets.delete(sock));
  });

  return new Promise<{
    jfUrl: string;
    seerrUrl: string;
    addJellyfinHorizon: () => void;
    close: () => Promise<void>;
  }>((resolve) => {
    jfServer.listen(0, '127.0.0.1', () => {
      const jfPort = (jfServer.address() as AddressInfo).port;
      seerrServer.listen(0, '127.0.0.1', () => {
        const seerrPort = (seerrServer.address() as AddressInfo).port;
        seerrBaseUrl = `http://127.0.0.1:${seerrPort}`;
        resolve({
          jfUrl: `http://127.0.0.1:${jfPort}`,
          seerrUrl: seerrBaseUrl,
          addJellyfinHorizon: () => {
            jellyfinCatalog.push({
              Id: 'jf-horizon-imported',
              Name: 'Horizon Nine',
              Type: 'Movie',
              Genres: ['Sci-Fi', 'Thriller'],
              ProductionYear: 2025,
              ProviderIds: { Tmdb: '9901' },
              DateCreated: new Date().toISOString(),
              BackdropImageTags: ['b9'],
              ImageTags: { Primary: 'p9' }
            });
          },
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

test('ORBIT x Seerr E2E: disabled by default, admin config, external discovery, requests & availability transition', async ({
  page
}) => {
  test.setTimeout(120_000);
  const { jfUrl, seerrUrl, addJellyfinHorizon, close } = await startMockServers();
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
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
    await expect(page.getByRole('heading', { name: /Sign in to Obsidian Seerr Test JF/i })).toBeVisible();

    // 1. Non-admin Bob sees Seerr disabled by default and receives 403 on admin config route
    await page.getByRole('button', { name: 'Bob' }).click();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('/');
    await expect(page.getByRole('heading', { name: 'Top Picks for You' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Discover Beyond Your Library' })).toHaveCount(0);

    const bobToken = await page.evaluate((srv) => {
      const raw = window.localStorage.getItem('obsidian.auth.v1');
      const auth = JSON.parse(raw || '{}');
      return String(auth.sessions?.[srv]?.accessToken || '');
    }, jfUrl);

    const bobCfgRes = await page.request.get('/api/orbit/seerr/config', {
      headers: { 'X-Obsidian-Server': jfUrl, Authorization: `Bearer ${bobToken}` }
    });
    expect(bobCfgRes.status()).toBe(403);

    await page.goto('/settings');
    await expect(
      page.getByRole('navigation', { name: 'Settings categories' }).getByRole('button', { name: /Administration/i })
    ).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /ORBIT → Seerr Integration/i })).toHaveCount(0);

    // 2. Switch to Admin Alice & configure Seerr securely
    await page.getByRole('navigation', { name: 'Settings categories' }).getByRole('button', { name: /Account/i }).click();
    await page.getByRole('button', { name: 'Switch profile or server' }).click();
    await page.waitForURL('/login');
    await page.getByRole('button', { name: 'Alice' }).click();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('/');

    await page.goto('/settings');
    await page.getByRole('navigation', { name: 'Settings categories' }).getByRole('button', { name: /Administration/i }).click();
    await expect(page.getByRole('heading', { name: /ORBIT → Seerr Integration/i })).toBeVisible();
    await page.locator('#seerr-enable').click();
    await page.locator('#seerr-url').fill(seerrUrl);
    await page.locator('#seerr-apikey').fill('seerr-secret-key-xyz');
    await page.locator('#seerr-ext-recs').click();

    await page.getByRole('button', { name: 'Test Connection' }).click();
    await expect(page.locator('p', { hasText: /Connected to Seerr v2\.4\.0/i }).first()).toBeVisible({ timeout: 8_000 });

    await page.getByRole('button', { name: 'Save Seerr Settings' }).click();
    await expect(page.locator('p', { hasText: /ORBIT × Seerr settings saved/i }).first()).toBeVisible({ timeout: 8_000 });

    // Confirm raw API key is never returned in admin config GET response or browser storage
    const aliceToken = await page.evaluate((srv) => {
      const raw = window.localStorage.getItem('obsidian.auth.v1');
      const auth = JSON.parse(raw || '{}');
      return String(auth.sessions?.[srv]?.accessToken || '');
    }, jfUrl);
    const aliceCfgRes = await page.request.get('/api/orbit/seerr/config', {
      headers: { 'X-Obsidian-Server': jfUrl, Authorization: `Bearer ${aliceToken}` }
    });
    expect(aliceCfgRes.status()).toBe(200);
    const aliceCfgBody = await aliceCfgRes.text();
    expect(aliceCfgBody).not.toContain('seerr-secret-key-xyz');

    // 3. Homepage renders "Discover Beyond Your Library" with Horizon Nine & Signal Archive, deduping Solaris Echo
    await page.goto('/');
    const discoverRegion = page.getByRole('region', { name: 'Discover Beyond Your Library' });
    await expect(discoverRegion).toBeVisible({ timeout: 15_000 });
    await expect(discoverRegion.getByRole('link', { name: 'Horizon Nine' }).first()).toBeVisible();
    await expect(discoverRegion.getByRole('link', { name: 'Signal Archive' }).first()).toBeVisible();
    await expect(discoverRegion.getByRole('link', { name: 'Solaris Echo' })).toHaveCount(0);
    await discoverRegion.scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'seerr-discover-desktop.png'), fullPage: false });

    // 4. Request Movie (Horizon Nine) -> verify Requested state & duplicate prevention
    await discoverRegion.getByRole('button', { name: 'Request Horizon Nine' }).click({ force: true });
    await page.getByRole('dialog').getByRole('button', { name: 'Submit Request' }).click();
    await expect(page.locator('p', { hasText: /Requested "Horizon Nine"/i }).first()).toBeVisible({ timeout: 8_000 });

    const dupRes = await page.request.post('/api/orbit/seerr/request', {
      headers: {
        'X-Obsidian-Server': jfUrl,
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json'
      },
      data: { mediaType: 'movie', tmdbId: 9901 }
    });
    expect(dupRes.status()).toBe(409);

    // 5. Open external TV series detail (/discover/tv/9902) -> request Season 1
    await page.goto('/discover/tv/9902');
    await expect(page.getByRole('heading', { name: 'Signal Archive', level: 1 })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Request Seasons' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Request 1 Season/i }).click();
    await expect(page.locator('p', { hasText: /Requested "Signal Archive"/i }).first()).toBeVisible({ timeout: 8_000 });

    // 6. Simulate Jellyfin acquiring Horizon Nine (tmdbId 9901) -> Play button becomes available!
    addJellyfinHorizon();
    await page.request.get('/api/recommendations?refresh=1', {
      headers: { 'X-Obsidian-Server': jfUrl, Authorization: `Bearer ${aliceToken}` }
    });
    await page.goto('/discover/movie/9901');
    await expect(page.getByRole('link', { name: /Play in Reel/i })).toBeVisible({ timeout: 10_000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await close();
  }
});

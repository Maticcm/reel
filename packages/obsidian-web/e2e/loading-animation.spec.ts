import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo, Socket } from 'node:net';
import { expect, test } from '@playwright/test';

const VISUAL_DIR = path.join('test-results', 'visual-loading');
const videoFixture = fs.readFileSync(new URL('./fixtures/player-preview.mp4', import.meta.url));

function createWavBuffer(durationSec = 20, sampleRate = 8000): Buffer {
  const numSamples = durationSec * sampleRate;
  const dataSize = numSamples;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.round(128 + 28 * Math.sin((2 * Math.PI * 330 * i) / sampleRate));
    buf.writeUInt8(Math.max(0, Math.min(255, sample)), 44 + i);
  }
  return buf;
}

function makeArtworkSvg(title: string, accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720" viewBox="0 0 480 720">
    <rect width="100%" height="100%" fill="#0C1017"/>
    <circle cx="240" cy="240" r="130" fill="${accent}" fill-opacity="0.26"/>
    <text x="36" y="640" fill="#F5F6F7" font-family="sans-serif" font-weight="700" font-size="28">${title}</text>
  </svg>`;
}

interface MockController {
  url: string;
  setAuthHold: (release: Promise<void> | null) => void;
  setBrowseDelay: (ms: number) => void;
  setFailSeries: (fail: boolean) => void;
  setAudioHold: (release: Promise<void> | null) => void;
  setPlaybackInfoHold: (release: Promise<void> | null) => void;
  close: () => Promise<void>;
}

async function startMockJellyfinServer(): Promise<MockController> {
  const sockets = new Set<Socket>();
  const wavBuf = createWavBuffer(25);
  let authHold: Promise<void> | null = null;
  let browseDelayMs = 0;
  let failSeries = false;
  let audioHold: Promise<void> | null = null;
  let playbackInfoHold: Promise<void> | null = null;

  const movieItem = {
    Id: 'movie-1',
    Name: 'Meridian Protocol',
    Type: 'Movie',
    ProductionYear: 2025,
    OfficialRating: 'PG-13',
    CommunityRating: 8.6,
    RunTimeTicks: 72_000_000_000,
    Genres: ['Sci-Fi', 'Thriller'],
    Overview: 'Deep-space observatory signal reconstruction.',
    BackdropImageTags: ['bd-mov-1'],
    ImageTags: { Primary: 'pr-mov-1' },
    MediaSources: [
      {
        Id: 'src-mov-1',
        Container: 'mp4',
        SupportsDirectPlay: true,
        SupportsDirectStream: true,
        MediaStreams: [
          { Index: 0, Type: 'Video', Width: 1920, Height: 1080, Codec: 'h264' },
          { Index: 1, Type: 'Audio', IsDefault: true, Language: 'eng', Codec: 'aac' }
        ]
      }
    ]
  };

  const seriesItem = {
    Id: 'series-1',
    Name: 'Dark Glass',
    Type: 'Series',
    ProductionYear: 2025,
    OfficialRating: 'TV-MA',
    CommunityRating: 8.8,
    Genres: ['Sci-Fi', 'Mystery'],
    Overview: 'Subsurface sonar telemetry anomalies.',
    BackdropImageTags: ['bd-ser-1'],
    ImageTags: { Primary: 'pr-ser-1' }
  };

  const albumItem = {
    Id: 'alb-1',
    Name: 'Nocturne Telemetry',
    Type: 'MusicAlbum',
    ProductionYear: 2025,
    AlbumArtist: 'Aural Tide',
    ArtistItems: [{ Id: 'art-1', Name: 'Aural Tide' }],
    AlbumArtists: [{ Id: 'art-1', Name: 'Aural Tide' }],
    Genres: ['Ambient'],
    ImageTags: { Primary: 'pr-alb-1' }
  };

  const artistItem = {
    Id: 'art-1',
    Name: 'Aural Tide',
    Type: 'MusicArtist',
    Genres: ['Ambient'],
    ImageTags: { Primary: 'pr-art-1' }
  };

  const trackItem = {
    Id: 'trk-1',
    Name: 'Zero Latency',
    Type: 'Audio',
    AlbumId: 'alb-1',
    Album: 'Nocturne Telemetry',
    AlbumArtist: 'Aural Tide',
    Artists: ['Aural Tide'],
    ArtistItems: [{ Id: 'art-1', Name: 'Aural Tide' }],
    IndexNumber: 1,
    ParentIndexNumber: 1,
    RunTimeTicks: 250_000_000,
    MediaSources: [{ Id: 'src-trk-1', Container: 'wav', SupportsDirectPlay: true }],
    ImageTags: { Primary: 'pr-alb-1' }
  };

  const trackItem2 = {
    Id: 'trk-2',
    Name: 'Orbital Signal',
    Type: 'Audio',
    AlbumId: 'alb-1',
    Album: 'Nocturne Telemetry',
    AlbumArtist: 'Aural Tide',
    Artists: ['Aural Tide'],
    ArtistItems: [{ Id: 'art-1', Name: 'Aural Tide' }],
    IndexNumber: 2,
    ParentIndexNumber: 1,
    RunTimeTicks: 250_000_000,
    MediaSources: [{ Id: 'src-trk-2', Container: 'wav', SupportsDirectPlay: true }],
    ImageTags: { Primary: 'pr-alb-1' }
  };

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      void (async () => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const sendJson = (payload: unknown, code = 200) => {
          res.writeHead(code, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(payload));
        };

        const p = reqUrl.pathname;
        if (p === '/System/Info/Public') {
          sendJson({ Id: 'srv-load', ServerName: 'MockReelVault', Version: '10.10.6', StartupWizardCompleted: true });
          return;
        }
        if (p === '/Users/Public') {
          sendJson([]);
          return;
        }
        if (p === '/QuickConnect/Enabled' || p === '/Branding/Configuration') {
          sendJson(p === '/QuickConnect/Enabled' ? false : {});
          return;
        }
        if (p === '/Users/AuthenticateByName') {
          if (authHold) await authHold;
          sendJson({
            AccessToken: 'tok-load',
            User: { Id: 'u-load', Name: 'Viewer', Policy: { IsAdministrator: true } }
          });
          return;
        }
        if (p === '/Users/Me' || /^\/Users\/[^/]+$/.test(p)) {
          sendJson({ Id: 'u-load', Name: 'Viewer', Policy: { IsAdministrator: true } });
          return;
        }
        if (p.startsWith('/DisplayPreferences/')) {
          if (req.method === 'POST') {
            res.writeHead(204);
            res.end();
            return;
          }
          sendJson({ Id: 'prefs', CustomPrefs: {} });
          return;
        }
        if (p === '/UserViews' || p.endsWith('/Views')) {
          sendJson({
            Items: [
              { Id: 'lib-mov', Name: 'Movies', CollectionType: 'movies' },
              { Id: 'lib-ser', Name: 'Series', CollectionType: 'tvshows' },
              { Id: 'lib-mus', Name: 'Music', CollectionType: 'music' }
            ]
          });
          return;
        }
        if (p.includes('/Audio/') && (p.endsWith('/universal') || p.endsWith('/stream.mp3'))) {
          if (p.includes('trk-2') && audioHold) {
            await audioHold;
          }
          res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': String(wavBuf.length) });
          res.end(wavBuf);
          return;
        }
        if (p.includes('/Videos/')) {
          res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': videoFixture.length });
          res.end(videoFixture);
          return;
        }
        if (p.includes('/Images/')) {
          res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
          res.end(makeArtworkSvg('Reel', '#00A8E1'));
          return;
        }
        if (p.endsWith('/PlaybackInfo')) {
          if (playbackInfoHold) await playbackInfoHold;
          sendJson({
            MediaSources: movieItem.MediaSources,
            PlaySessionId: 'play-sess-1'
          });
          return;
        }
        if (p.includes('/MediaSegments/')) {
          sendJson({ Items: [] });
          return;
        }
        if (p.endsWith('/Items/movie-1')) {
          sendJson(movieItem);
          return;
        }
        if (p.endsWith('/Items/series-1')) {
          sendJson(seriesItem);
          return;
        }
        if (p.endsWith('/Items/alb-1')) {
          sendJson(albumItem);
          return;
        }
        if (p.endsWith('/Items/art-1')) {
          sendJson(artistItem);
          return;
        }
        if (p === '/Genres' || p === '/MusicGenres') {
          sendJson({ Items: [{ Name: 'Sci-Fi' }, { Name: 'Ambient' }] });
          return;
        }
        if (p === '/Artists/AlbumArtists' || p === '/Artists' || p.includes('/Similar')) {
          sendJson({ Items: [artistItem], TotalRecordCount: 1 });
          return;
        }
        if (p === '/Items/Latest' || p.endsWith('/Items/Latest')) {
          const types =
            reqUrl.searchParams.get('includeItemTypes') ?? reqUrl.searchParams.get('IncludeItemTypes') ?? '';
          if (types.includes('Series')) {
            sendJson([seriesItem]);
            return;
          }
          if (types.includes('MusicAlbum')) {
            sendJson([albumItem]);
            return;
          }
          if (types.includes('Audio')) {
            sendJson([trackItem, trackItem2]);
            return;
          }
          sendJson([movieItem]);
          return;
        }
        if (p.endsWith('/Resume') || p === '/Shows/NextUp') {
          sendJson({ Items: [], TotalRecordCount: 0 });
          return;
        }
        if (p === '/Items') {
          const types =
            reqUrl.searchParams.get('includeItemTypes') ?? reqUrl.searchParams.get('IncludeItemTypes') ?? '';
          if (types.includes('Series') && failSeries) {
            res.writeHead(503);
            res.end('Simulated Jellyfin catalog outage');
            return;
          }
          if (browseDelayMs > 0) {
            await new Promise((r) => setTimeout(r, browseDelayMs));
          }
          if (types.includes('Audio')) {
            sendJson({ Items: [trackItem, trackItem2], TotalRecordCount: 2 });
            return;
          }
          if (types.includes('MusicAlbum')) {
            sendJson({ Items: [albumItem], TotalRecordCount: 1 });
            return;
          }
          if (types.includes('MusicArtist')) {
            sendJson({ Items: [artistItem], TotalRecordCount: 1 });
            return;
          }
          if (types.includes('Series')) {
            sendJson({ Items: [seriesItem], TotalRecordCount: 1 });
            return;
          }
          sendJson({ Items: [movieItem], TotalRecordCount: 1 });
          return;
        }
        sendJson({ Items: [], TotalRecordCount: 0 });
      })();
    });
  });

  server.on('connection', (sock) => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
  });

  server.on('upgrade', (req, socket) => {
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
    sockets.add(socket as Socket);
    socket.on('close', () => sockets.delete(socket as Socket));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${addr.port}`,
    setAuthHold: (release) => {
      authHold = release;
    },
    setBrowseDelay: (ms) => {
      browseDelayMs = ms;
    },
    setFailSeries: (fail) => {
      failSeries = fail;
    },
    setAudioHold: (release) => {
      audioHold = release;
    },
    setPlaybackInfoHold: (release) => {
      playbackInfoHold = release;
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      })
  };
}

test.describe('Reel Signature Loading Animation ("The Infinite Reel")', () => {
  test.beforeAll(() => {
    fs.mkdirSync(VISUAL_DIR, { recursive: true });
  });

  test('startup screen threshold, synchronized GPU motion under 4x CPU throttling, mobile layout, reduced motion, and stall recovery', async ({
    page
  }) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let gateMode: 'hold' | 'immediate' = 'hold';
    let releaseRuntime!: () => void;
    let runtimePromise = new Promise<void>((resolve) => {
      releaseRuntime = resolve;
    });

    await page.route('**/api/runtime-config', async (route) => {
      if (gateMode === 'hold') {
        await runtimePromise;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ defaultServerUrls: [], allowServerSelection: true })
      });
    });

    // 1. Desktop (1440x900) cold startup past 180ms threshold
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const startupScreen = page.locator('[data-slot="reel-startup-screen"]');
    await expect(startupScreen).toBeAttached();

    const fullscreenLoader = page.locator('[data-variant="fullscreen"]');
    await expect(fullscreenLoader).toBeVisible({ timeout: 5000 });
    await expect(fullscreenLoader).toHaveAttribute('data-reel-motion', 'active');
    await expect(fullscreenLoader).toHaveAttribute('data-reel-paused', 'false');

    await page.screenshot({ path: path.join(VISUAL_DIR, 'startup-desktop-frame1.png') });
    await page.waitForTimeout(240);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'startup-desktop-frame2.png') });

    // Verify real running animations + smooth continuous progression across frames
    const motionSampleA = await page.evaluate(() => {
      const loader = document.querySelector('[data-variant="fullscreen"]');
      const rotor = loader?.querySelector('.reel-rotor-cw');
      const tape = loader?.querySelector('.reel-tape-flow');
      const anims = loader?.getAnimations({ subtree: true }) ?? [];
      return {
        animCount: anims.length,
        allRunning: anims.length >= 4 && anims.every((a) => a.playState === 'running'),
        rotorTransform: rotor ? getComputedStyle(rotor).transform : '',
        tapeOffset: tape ? getComputedStyle(tape).strokeDashoffset : ''
      };
    });
    expect(motionSampleA.allRunning).toBe(true);

    await page.waitForTimeout(220);
    const motionSampleB = await page.evaluate(() => {
      const loader = document.querySelector('[data-variant="fullscreen"]');
      const rotor = loader?.querySelector('.reel-rotor-cw');
      const tape = loader?.querySelector('.reel-tape-flow');
      return {
        rotorTransform: rotor ? getComputedStyle(rotor).transform : '',
        tapeOffset: tape ? getComputedStyle(tape).strokeDashoffset : ''
      };
    });
    expect(motionSampleB.rotorTransform).not.toBe(motionSampleA.rotorTransform);
    expect(motionSampleB.tapeOffset).not.toBe(motionSampleA.tapeOffset);

    // 2. Verify continuous compositor animation stability under 4x CDP CPU throttling
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const throttledHealth = await page.evaluate(
      () =>
        new Promise<{ frames: number; stillRunning: boolean }>((resolve) => {
          let frames = 0;
          const step = () => {
            frames += 1;
            if (frames >= 12) {
              const loader = document.querySelector('[data-variant="fullscreen"]');
              const anims = loader?.getAnimations({ subtree: true }) ?? [];
              resolve({
                frames,
                stillRunning: anims.length >= 4 && anims.every((a) => a.playState === 'running')
              });
              return;
            }
            window.requestAnimationFrame(step);
          };
          window.requestAnimationFrame(step);
        })
    );
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    expect(throttledHealth.frames).toBe(12);
    expect(throttledHealth.stillRunning).toBe(true);

    // 3. Mobile layout check while active (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileOverflow).toBe(false);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'startup-mobile.png') });

    // Release startup -> redirects cleanly to /login without lingering startup loader
    gateMode = 'immediate';
    releaseRuntime();
    await page.waitForURL((u) => u.pathname === '/login', { timeout: 15_000 });
    await expect(startupScreen).toHaveCount(0);

    // 4. Reduced motion emblem + stall recovery CTA after 8s threshold
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    gateMode = 'hold';
    runtimePromise = new Promise<void>((resolve) => {
      releaseRuntime = resolve;
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(fullscreenLoader).toBeVisible({ timeout: 5000 });
    await expect(fullscreenLoader).toHaveAttribute('data-reel-motion', 'reduced');
    expect(await page.locator('[data-variant="fullscreen"] .reel-rotor-cw').count()).toBe(0);
    expect(await page.locator('[data-variant="fullscreen"] .reel-tape-flow').count()).toBe(0);
    await expect(
      page.locator('[data-variant="fullscreen"] path[d="M 45 18.584 L 75 45.416"]')
    ).toBeVisible();
    await page.screenshot({ path: path.join(VISUAL_DIR, 'startup-reduced-motion.png') });

    // Verify calm stall recovery actions surface automatically and escape cleanly to /login
    const fallbackBtn = page.getByRole('button', { name: 'Open Sign In' });
    await expect(fallbackBtn).toBeVisible({ timeout: 11_000 });
    await page.screenshot({ path: path.join(VISUAL_DIR, 'startup-stall-recovery.png') });

    await fallbackBtn.click();
    await page.waitForURL((u) => u.pathname === '/login', { timeout: 15_000 });
    gateMode = 'immediate';
    releaseRuntime();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('contextual loaders, fixed button geometry, ORBIT & Seerr error retry, music & video buffering thresholds, and invisible navigation', async ({
    page
  }) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const hydrationWarnings: string[] = [];

    page.on('console', (msg) => {
      const text = msg.text();
      if (text.toLowerCase().includes('hydration') || text.includes('did not match')) {
        hydrationWarnings.push(text);
      }
      if (msg.type() === 'error' && !text.includes('503')) {
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const mock = await startMockJellyfinServer();
    try {
      await page.route('**/api/runtime-config', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ defaultServerUrls: [mock.url], allowServerSelection: true })
        });
      });

      let holdOrbitHome = true;
      let releaseOrbitHome!: () => void;
      const orbitHomeHold = new Promise<void>((resolve) => {
        releaseOrbitHome = resolve;
      });
      await page.route('**/api/recommendations**', async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/api/recommendations') {
          if (holdOrbitHome) {
            await orbitHomeHold;
          }
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              modelVersion: 'orbit-hybrid-v1.0.0',
              generatedAt: Date.now(),
              cacheHit: false,
              latencyMs: 12,
              coldStart: false,
              onboardingRecommended: false,
              confidence: { score: 0.72, tier: 'warm', uniqueTitles: 4, signalStrength: 0.7, recency: 0.8, consistency: 0.7, diversity: 0.6, metadataCompleteness: 0.9 },
              shelves: [],
              externalShelves: [
                {
                  id: 'orbit-external',
                  title: 'Discover via Seerr',
                  subtitle: 'Available to request',
                  items: [
                    {
                      externalId: 'seerr:tv:5002',
                      mediaType: 'tv',
                      tmdbId: 5002,
                      title: 'Starlight Relay',
                      releaseYear: 2026,
                      overview: 'Orbital relay mystery series.',
                      posterUrl: `${mock.url}/Items/ext-5002/Images/Primary`,
                      availability: 'requestable'
                    }
                  ]
                }
              ],
              excludedIds: [],
              items: []
            })
          });
          return;
        }
        if (url.pathname === '/api/recommendations/music') {
          await new Promise((r) => setTimeout(r, 550));
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ shelves: [] })
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ preferences: { onboardingSkipped: true }, confidence: null, shelves: [], items: [] })
        });
      });

      let releaseSeerrRetry!: () => void;
      const seerrRetryHold = new Promise<void>((resolve) => {
        releaseSeerrRetry = resolve;
      });
      let releaseSeerrSubmit!: () => void;
      const seerrSubmitHold = new Promise<void>((resolve) => {
        releaseSeerrSubmit = resolve;
      });
      let allowSeerrRetry = false;
      await page.route('**/api/orbit/seerr/**', async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/api/orbit/seerr/status') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ enabled: true, configured: true, canRequest: true })
          });
          return;
        }
        if (url.pathname === '/api/orbit/seerr/title/tv/5002') {
          if (!allowSeerrRetry) {
            await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Seerr unreachable' }) });
            return;
          }
          await seerrRetryHold;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              tmdbId: 5002,
              mediaType: 'tv',
              title: 'Starlight Relay',
              seasons: [{ seasonNumber: 1, name: 'Season 1', episodeCount: 8, status: 'requestable' }]
            })
          });
          return;
        }
        if (url.pathname === '/api/orbit/seerr/request') {
          await seerrSubmitHold;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              request: { id: 1, mediaType: 'tv', tmdbId: 5002, status: 'pending' },
              availability: 'pending_approval',
              pendingApproval: true
            })
          });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      });

      // 1. Login submission button preserves exact dimensions with ReelButtonLoader
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: /MockReelVault/i })).toBeVisible({ timeout: 10_000 });

      const signInBtn = page.locator('form button[type="submit"]');
      const idleBtnBox = await signInBtn.boundingBox();
      expect(idleBtnBox).not.toBeNull();

      let releaseAuth!: () => void;
      mock.setAuthHold(
        new Promise<void>((resolve) => {
          releaseAuth = resolve;
        })
      );

      await page.getByLabel('Username').fill('viewer');
      await page.locator('#obsidian-password').fill('pass');
      await signInBtn.click();

      await expect(signInBtn).toHaveAttribute('aria-busy', 'true');
      await expect(signInBtn.locator('[data-variant="button"]')).toBeVisible();
      const loadingBtnBox = await signInBtn.boundingBox();
      expect(Math.abs((loadingBtnBox?.width ?? 0) - (idleBtnBox?.width ?? 0))).toBeLessThanOrEqual(1);
      expect(Math.abs((loadingBtnBox?.height ?? 0) - (idleBtnBox?.height ?? 0))).toBeLessThanOrEqual(1);
      await page.screenshot({ path: path.join(VISUAL_DIR, 'button-loading.png') });

      releaseAuth();
      mock.setAuthHold(null);
      await page.waitForURL((u) => u.pathname === '/', { timeout: 15_000 });

      // 2. ORBIT delayed contextual loader on Home -> resolves into Seerr card
      const orbitLoader = page.locator('[data-slot="reel-compact-loader"]', {
        hasText: 'Personalizing ORBIT picks'
      });
      await expect(orbitLoader).toBeVisible({ timeout: 5000 });
      await page.screenshot({ path: path.join(VISUAL_DIR, 'orbit-inline-loading.png') });
      holdOrbitHome = false;
      releaseOrbitHome();
      await expect(page.getByRole('heading', { name: 'Discover via Seerr' })).toBeVisible({ timeout: 10_000 });
      await expect(orbitLoader).toHaveCount(0);

      // 3. Seerr request dialog season load error + Retry + submit button loading
      await page.getByRole('link', { name: 'Starlight Relay' }).first().hover();
      await page.getByRole('button', { name: 'Request Starlight Relay' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Unable to load season availability from Seerr');
      allowSeerrRetry = true;
      await page.getByRole('dialog').getByRole('button', { name: 'Retry' }).click();
      const seerrSeasonLoader = page.getByRole('dialog').locator('[data-variant="compact"]');
      await expect(seerrSeasonLoader).toBeVisible({ timeout: 3000 });
      await page.screenshot({ path: path.join(VISUAL_DIR, 'seerr-dialog-loading.png') });
      releaseSeerrRetry();
      await expect(page.getByText('Season 1')).toBeVisible({ timeout: 5000 });

      const requestSubmitBtn = page.getByRole('button', { name: 'Request 1 Season' });
      await requestSubmitBtn.click();
      await expect(requestSubmitBtn.locator('[data-variant="button"]')).toBeVisible();
      releaseSeerrSubmit();
      await expect(page.getByRole('dialog')).toBeHidden({ timeout: 5000 });

      // 4. Slow Movies filter + Series error Retry while internal nav stays 100% invisible
      await page.evaluate(() => {
        const w = window as unknown as { __hdr?: Element | null };
        w.__hdr = document.querySelector('header');
      });

      await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Movies', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/movies');
      expect(await page.locator('[data-slot="reel-startup-screen"]').count()).toBe(0);
      expect(await page.evaluate(() => document.querySelector('header') === (window as unknown as { __hdr?: Element | null }).__hdr)).toBe(true);
      await expect(page.getByRole('link', { name: 'Meridian Protocol' }).first()).toBeVisible();

      mock.setBrowseDelay(650);
      await page.getByRole('radio', { name: 'A–Z' }).click();
      const updatingStatus = page.getByText('Updating…');
      await expect(updatingStatus).toBeVisible({ timeout: 3000 });
      await expect(updatingStatus).toBeHidden({ timeout: 5000 });

      // Series failure -> error alert Retry -> recovery
      mock.setFailSeries(true);
      await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Series', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/series');
      await expect(page.getByRole('main').getByRole('alert')).toContainText('Unable to load Series', { timeout: 10_000 });
      mock.setFailSeries(false);
      mock.setBrowseDelay(300);
      await page.getByRole('main').getByRole('button', { name: 'Retry' }).click();
      await expect(page.getByRole('link', { name: 'Dark Glass' }).first()).toBeVisible({ timeout: 10_000 });
      mock.setBrowseDelay(0);

      // 5. Music buffering via real network stream hold on Next Track (without artwork occlusion)
      await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Music', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/music');
      await expect(page.getByRole('heading', { name: 'Listen Now' })).toBeVisible();
      await page.getByRole('button', { name: 'Play Mix' }).click();
      await expect(page.getByTestId('music-mini-player')).toBeVisible();
      await page.waitForFunction(() => {
        const audio = document.querySelector<HTMLAudioElement>('audio[data-obsidian-audio="true"]');
        return Boolean(audio && !audio.paused && audio.readyState >= 3);
      });

      let releaseAudio!: () => void;
      mock.setAudioHold(
        new Promise<void>((resolve) => {
          releaseAudio = resolve;
        })
      );

      await page.getByRole('button', { name: 'Next track' }).click();
      await expect(page.getByTestId('music-mini-buffering')).toBeVisible({ timeout: 3000 });
      await expect(page.getByTestId('music-mini-buffering').locator('[data-variant="buffering"]')).toBeVisible();

      await page.getByRole('button', { name: 'Open Now Playing' }).click();
      await expect(page.getByTestId('now-playing-buffering')).toBeVisible({ timeout: 3000 });
      await page.screenshot({ path: path.join(VISUAL_DIR, 'music-now-playing-buffering.png') });
      releaseAudio();
      mock.setAudioHold(null);
      await expect(page.getByTestId('now-playing-buffering')).toBeHidden({ timeout: 5000 });
      await page.getByRole('button', { name: 'Minimize Now Playing' }).click();

      // 6. Video initial stream loader + micro-stall immunity (<200ms) + sustained buffering indicator
      let releasePlayback!: () => void;
      mock.setPlaybackInfoHold(
        new Promise<void>((resolve) => {
          releasePlayback = resolve;
        })
      );

      await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Home', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/');
      await page.getByRole('link', { name: 'Meridian Protocol' }).first().click();
      await page.waitForURL((u) => u.pathname === '/item/movie-1');
      await page.getByRole('link', { name: /Play/i }).first().click();
      await page.waitForURL((u) => u.pathname === '/watch/movie-1');

      const videoInit = page.getByTestId('video-initial-loader');
      await expect(videoInit).toBeVisible({ timeout: 5000 });
      await expect(videoInit.locator('[data-variant="compact"]')).toBeVisible();
      await page.screenshot({ path: path.join(VISUAL_DIR, 'video-initial-loading.png') });

      releasePlayback();
      mock.setPlaybackInfoHold(null);
      await expect(videoInit).toBeHidden({ timeout: 5000 });
      const video = page.locator('video');
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0 && v.readyState >= 3)).toBe(true);

      const stallVideo = () => video.evaluate((v: HTMLVideoElement) => {
        const time = v.currentTime;
        Object.defineProperty(v, 'currentTime', { configurable: true, get: () => time });
        Object.defineProperty(v, 'readyState', { configurable: true, get: () => HTMLMediaElement.HAVE_CURRENT_DATA });
        v.dispatchEvent(new Event('timeupdate'));
        v.dispatchEvent(new Event('waiting'));
      });
      const resumeVideo = () => video.evaluate((v) => {
        Reflect.deleteProperty(v, 'currentTime');
        Reflect.deleteProperty(v, 'readyState');
        v.dispatchEvent(new Event('playing'));
      });

      const videoBuf = page.getByTestId('video-buffering-indicator');
      await stallVideo();
      await page.waitForTimeout(160);
      await resumeVideo();
      await page.waitForTimeout(250);
      await expect(videoBuf).toHaveCount(0);

      await stallVideo();
      await expect(videoBuf).toBeVisible({ timeout: 3000 });
      await expect(videoBuf.locator('[data-variant="buffering"]')).toBeVisible();
      const bufBox = await videoBuf.locator('div').first().boundingBox();
      const timelineBox = await page.getByRole('slider', { name: 'Seek timeline' }).boundingBox();
      expect((bufBox?.y ?? 0) + (bufBox?.height ?? 0)).toBeLessThan(timelineBox?.y ?? 999);
      await page.screenshot({ path: path.join(VISUAL_DIR, 'video-buffering.png') });

      await resumeVideo();
      await expect(videoBuf).toBeHidden({ timeout: 3000 });

      // 7. Mobile invisible internal route transitions (zero startup loader & zero overflow)
      await page.goto('/movies');
      await page.setViewportSize({ width: 390, height: 844 });
      for (const item of [
        { label: 'Series', path: '/series' },
        { label: 'Music', path: '/music' },
        { label: 'Home', path: '/' }
      ]) {
        await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('link', { name: item.label, exact: true }).click();
        await page.waitForURL((u) => u.pathname === item.path);
        expect(await page.locator('[data-slot="reel-startup-screen"]').count()).toBe(0);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(overflow).toBe(false);
      }

      expect(hydrationWarnings).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await mock.close();
    }
  });
});

import http from 'node:http';
import crypto from 'node:crypto';
import type { Socket } from 'node:net';
import path from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import { installMediaFixture } from './fixtures/media-detail';

test('reveals the current Music section after a deep link and viewport resize', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installMediaFixture(page);
  await page.goto('/music/search');

  const sections = page.getByRole('navigation', { name: 'Music sections' });
  const selected = sections.getByRole('link', { name: 'Search Music', exact: true });
  await expect(selected).toHaveAttribute('aria-current', 'page');
  await expect(selected).toBeInViewport({ ratio: 0.98 });

  await page.setViewportSize({ width: 1440, height: 900 });
  const search = page.getByRole('textbox', { name: 'Search music library' });
  await search.focus();
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(selected).toBeInViewport({ ratio: 0.98 });
  await expect(search).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await sections.getByRole('link', { name: 'Favorites', exact: true }).press('Enter');
  await expect(page).toHaveURL('/music/favorites');
  await page.goBack();
  await expect(selected).toHaveAttribute('aria-current', 'page');
  await expect(selected).toBeInViewport({ ratio: 0.98 });
});

test('returns keyboard focus to Music Search after clearing the query', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installMediaFixture(page);
  await page.goto('/music/search');

  const search = page.getByRole('textbox', { name: 'Search music library' });
  await search.fill('first query');
  await page.keyboard.press('Tab');
  const clear = page.getByRole('button', { name: 'Clear music search' });
  await expect(clear).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(clear).toHaveCount(0);
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await page.keyboard.type('next query');
  await expect(search).toHaveValue('next query');
});

const VISUAL_DIR = path.resolve(import.meta.dirname, '../test-results/visual');
const PERCENT_GENRE = 'Field %2F Tape';
const PUNCTUATED_GENRE = 'C++ / Pré-1980 100%';

function createTestWav(durationSec = 4, sampleRate = 22050, freqHz = 330): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * 6000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

function createArtSvg(label: string, c1: string, c2: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="100%" stop-color="${c2}" />
      </linearGradient>
    </defs>
    <rect width="600" height="600" fill="url(#g)" />
    <circle cx="300" cy="270" r="145" fill="rgba(255,255,255,0.12)" />
    <text x="50%" y="520" text-anchor="middle" fill="rgba(255,255,255,0.85)" font-family="sans-serif" font-size="42" font-weight="700">${label}</text>
  </svg>`;
}

interface MockMusicEnv {
  url: string;
  addCatalogTrack: (track: Record<string, unknown> & { Id: string }) => void;
  setCatalogUnavailable: (unavailable: boolean) => void;
  holdNextCatalogScan: (until: Promise<void>) => Promise<void>;
  close: () => Promise<void>;
}

async function startMockJellyfinMusicServer(firstTrackName = 'Telemetry One'): Promise<MockMusicEnv> {
  const wavBuffer = createTestWav(6);
  const sockets = new Set<Socket>();

  const artists = [
    {
      Id: 'artist-a',
      Name: 'Kinetix Echo',
      Type: 'MusicArtist',
      Genres: ['Electronic', PERCENT_GENRE, 'Ambient'],
      Overview: [
        'A Berlin-based modular synth duo exploring textured polyrhythms and warm spatial electronics.',
        'Their early concerts paired live tape loops with analog percussion.',
        'They later recorded a set of pieces shaped by field recordings made beside rivers and on overnight trains.',
        'The duo returned to a small studio to finish the record, working through each arrangement with the lights down.',
        'The final session brought both members together for an unedited performance.'
      ].join(' '),
      DateCreated: '2026-01-10T00:00:00Z',
      ImageTags: { Primary: 'tag-artist-a' },
      UserData: { Key: 'artist-a', IsFavorite: true }
    },
    {
      Id: 'artist-b',
      Name: 'Harbor Strings',
      Type: 'MusicArtist',
      Genres: ['Indie', 'Acoustic'],
      Overview: 'Minimalist acoustic ensemble recorded live in harbor warehouses.',
      DateCreated: '2026-01-11T00:00:00Z',
      ImageTags: { Primary: 'tag-artist-b' },
      UserData: { Key: 'artist-b', IsFavorite: false }
    }
  ];

  const albums = [
    {
      Id: 'album-double',
      Name: 'Glass Horizons (Deluxe Edition)',
      Overview: [
        'Recorded in a converted observatory, these tracks were built around short, imperfect tape loops.',
        'The musicians worked through each arrangement with minimal overdubs and kept the room sound audible in the quieter passages.',
        'The first disc pairs the studio recordings with two pieces written during rehearsals for the following tour.',
        'The second disc preserves a complete live performance, including the transitions between tracks.',
        'The final recording uses the original room microphone.'
      ].join(' '),
      Type: 'MusicAlbum',
      AlbumArtist: 'Kinetix Echo',
      Artists: ['Kinetix Echo'],
      ArtistItems: [{ Id: 'artist-a', Name: 'Kinetix Echo' }],
      AlbumArtists: [{ Id: 'artist-a', Name: 'Kinetix Echo' }],
      Genres: ['Electronic', 'Ambient', PUNCTUATED_GENRE],
      ProductionYear: 2025,
      DateCreated: '2026-01-12T00:00:00Z',
      ImageTags: { Primary: 'tag-album-double' },
      UserData: { Key: 'album-double', IsFavorite: false }
    },
    {
      Id: 'album-comp',
      Name: 'Night Drive Anthology',
      Type: 'MusicAlbum',
      AlbumArtist: 'Various Artists',
      Artists: ['Kinetix Echo', 'Harbor Strings'],
      ArtistItems: [{ Id: 'artist-a', Name: 'Kinetix Echo' }],
      Genres: ['Electronic', 'Indie'],
      ProductionYear: 2024,
      DateCreated: '2026-01-08T00:00:00Z',
      ImageTags: { Primary: 'tag-album-comp' },
      UserData: { Key: 'album-comp', IsFavorite: true }
    }
  ];

  const tracks: Array<Record<string, unknown>> = [
    {
      Id: 'track-d1-1',
      Name: firstTrackName,
      Type: 'Audio',
      MediaType: 'Audio',
      ParentId: 'album-double',
      AlbumId: 'album-double',
      Album: 'Glass Horizons (Deluxe Edition)',
      AlbumPrimaryImageTag: 'tag-album-double',
      AlbumArtist: 'Kinetix Echo',
      Artists: ['Kinetix Echo'],
      ArtistItems: [{ Id: 'artist-a', Name: 'Kinetix Echo' }],
      AlbumArtists: [{ Id: 'artist-a', Name: 'Kinetix Echo' }],
      Genres: ['Electronic', PERCENT_GENRE, PUNCTUATED_GENRE],
      ProductionYear: 2025,
      ParentIndexNumber: 1,
      IndexNumber: 1,
      RunTimeTicks: 180 * 10_000_000,
      DateCreated: '2026-01-12T00:00:00Z',
      UserData: { Key: 'track-d1-1', Played: true, PlayCount: 5, IsFavorite: true }
    },
    {
      Id: 'track-d1-2',
      Name: 'Submerged Mirror',
      Type: 'Audio',
      MediaType: 'Audio',
      ParentId: 'album-double',
      AlbumId: 'album-double',
      Album: 'Glass Horizons (Deluxe Edition)',
      AlbumPrimaryImageTag: 'tag-album-double',
      AlbumArtist: 'Kinetix Echo',
      Artists: ['Kinetix Echo'],
      ArtistItems: [{ Id: 'artist-a', Name: 'Kinetix Echo' }],
      Genres: ['Ambient'],
      ProductionYear: 2025,
      ParentIndexNumber: 1,
      IndexNumber: 2,
      RunTimeTicks: 210 * 10_000_000,
      DateCreated: '2026-01-12T00:00:00Z',
      UserData: { Key: 'track-d1-2', Played: true, PlayCount: 2, IsFavorite: false }
    },
    {
      Id: 'track-d2-1',
      Name: 'Midnight Encore (Live)',
      Type: 'Audio',
      MediaType: 'Audio',
      ParentId: 'album-double',
      AlbumId: 'album-double',
      Album: 'Glass Horizons (Deluxe Edition)',
      AlbumPrimaryImageTag: 'tag-album-double',
      AlbumArtist: 'Kinetix Echo',
      Artists: ['Kinetix Echo'],
      ArtistItems: [{ Id: 'artist-a', Name: 'Kinetix Echo' }],
      Genres: ['Electronic'],
      ProductionYear: 2025,
      ParentIndexNumber: 2,
      IndexNumber: 1,
      RunTimeTicks: 245 * 10_000_000,
      DateCreated: '2026-01-12T00:00:00Z',
      UserData: { Key: 'track-d2-1', Played: false, PlayCount: 0, IsFavorite: false }
    },
    {
      Id: 'track-comp-1',
      Name: 'Harbor Fog',
      Type: 'Audio',
      MediaType: 'Audio',
      ParentId: 'album-comp',
      AlbumId: 'album-comp',
      Album: 'Night Drive Anthology',
      AlbumPrimaryImageTag: 'tag-album-comp',
      AlbumArtist: 'Various Artists',
      Artists: ['Harbor Strings'],
      ArtistItems: [{ Id: 'artist-b', Name: 'Harbor Strings' }],
      Genres: ['Indie'],
      ProductionYear: 2024,
      ParentIndexNumber: 1,
      IndexNumber: 1,
      RunTimeTicks: 195 * 10_000_000,
      DateCreated: '2026-01-08T00:00:00Z',
      UserData: { Key: 'track-comp-1', Played: false, PlayCount: 0, IsFavorite: false }
    }
  ];

  const movies = [
    {
      Id: 'movie-1',
      Name: 'Solaris Frame',
      Type: 'Movie',
      MediaType: 'Video',
      Genres: ['Sci-Fi'],
      ProductionYear: 2024,
      CommunityRating: 8.5,
      RunTimeTicks: 6000 * 10_000_000,
      DateCreated: '2026-01-05T00:00:00Z',
      ImageTags: { Primary: 'tag-movie-1' },
      UserData: { Key: 'movie-1', Played: false, IsFavorite: false }
    }
  ];

  const playlists: Array<{
    Id: string;
    Name: string;
    Type: 'Playlist';
    MediaType: 'Audio';
    ChildCount: number;
    entries: Array<{ entryId: string; itemId: string }>;
  }> = [
    {
      Id: 'pl-initial',
      Name: 'Late Night Focus',
      Type: 'Playlist',
      MediaType: 'Audio',
      ChildCount: 2,
      entries: [
        { entryId: 'entry-1', itemId: 'track-d1-1' },
        { entryId: 'entry-2', itemId: 'track-comp-1' }
      ]
    }
  ];

  const allItemsById = new Map<string, Record<string, unknown>>();
  for (const x of [...artists, ...albums, ...tracks, ...movies]) {
    allItemsById.set(String(x.Id), x);
  }

  const views = [
    { Id: 'lib-music', Name: 'Music', CollectionType: 'music', Type: 'CollectionFolder' },
    { Id: 'lib-movies', Name: 'Movies', CollectionType: 'movies', Type: 'CollectionFolder' }
  ];

  let catalogUnavailable = false;
  let nextCatalogScan: { started: () => void; until: Promise<void> } | undefined;
  let nextPlaylistCounter = 1;
  let nextEntryCounter = 10;

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url ?? '/', 'http://127.0.0.1');
    const p = u.pathname;

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const readJson = async () => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      const raw = Buffer.concat(chunks).toString('utf8');
      return raw ? JSON.parse(raw) : {};
    };

    const sendJson = (obj: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };

    const isCatalogScan = /^\/Users\/[^/]+\/Items$/.test(p) &&
      u.searchParams.get('IncludeItemTypes') === 'Audio,MusicAlbum,MusicArtist';
    if (isCatalogScan && catalogUnavailable) {
      return sendJson({ error: 'Fixture catalog unavailable' }, 503);
    }
    if (isCatalogScan && nextCatalogScan) {
      const { started, until } = nextCatalogScan;
      nextCatalogScan = undefined;
      const snapshot = [...artists, ...albums, ...tracks];
      started();
      await until;
      return sendJson({ Items: snapshot, TotalRecordCount: snapshot.length });
    }
    if (p === '/System/Info/Public') {
      return sendJson({ ServerName: 'MockMusic', Id: 'mock-music-srv', Version: '10.10.0' });
    }
    if (p === '/Users/AuthenticateByName' && req.method === 'POST') {
      const body = await readJson();
      return sendJson({
        AccessToken: 'mock-music-token',
        ServerId: 'mock-music-srv',
        User: { Id: 'user-music-1', Name: body.Username ?? 'listener', Policy: { IsAdministrator: false } }
      });
    }
    if (p === '/Users/Me') {
      return sendJson({ Id: 'user-music-1', Name: 'listener', Policy: { IsAdministrator: false } });
    }
    if (p.endsWith('/Views')) {
      return sendJson({ Items: views, TotalRecordCount: views.length });
    }
    if (p === '/Artists/AlbumArtists' || p === '/Artists') {
      const term = (u.searchParams.get('searchTerm') ?? '').toLowerCase();
      const filtered = term ? artists.filter((a) => a.Name.toLowerCase().includes(term)) : artists;
      return sendJson({ Items: filtered, TotalRecordCount: filtered.length });
    }
    if (p === '/Genres') {
      return sendJson({
        Items: [
          { Id: 'g-elec', Name: 'Electronic', Type: 'MusicGenre' },
          { Id: 'g-amb', Name: 'Ambient', Type: 'MusicGenre' },
          { Id: 'g-indie', Name: 'Indie', Type: 'MusicGenre' }
        ],
        TotalRecordCount: 3
      });
    }
    if (p.startsWith('/Audio/') && (p.endsWith('/universal') || p.endsWith('/stream.mp3'))) {
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(range);
        const start = m ? Number(m[1]) : 0;
        const end = m && m[2] ? Math.min(wavBuffer.length - 1, Number(m[2])) : wavBuffer.length - 1;
        res.writeHead(206, {
          'Content-Type': 'audio/wav',
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${wavBuffer.length}`,
          'Content-Length': String(end - start + 1)
        });
        res.end(wavBuffer.subarray(start, end + 1));
      } else {
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Accept-Ranges': 'bytes',
          'Content-Length': String(wavBuffer.length)
        });
        res.end(wavBuffer);
      }
      return;
    }
    if (p.startsWith('/Audio/') && p.endsWith('/Lyrics')) {
      return sendJson({
        Lyrics: [
          { Text: 'Glass horizons drift above the bay', Start: 0 },
          { Text: 'Signal humming through the quiet night', Start: 20_000_000 }
        ]
      });
    }
    if (p.includes('/Images/')) {
      const id = p.split('/')[2] ?? 'art';
      const svg = createArtSvg(id.replace('track-', '').replace('album-', '').toUpperCase(), '#132742', '#0B111C');
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      res.end(svg);
      return;
    }
    if (p.startsWith('/UserFavoriteItems/')) {
      const id = p.split('/')[2] ?? '';
      const item = allItemsById.get(id);
      if (item) {
        const ud = (item.UserData ?? {}) as Record<string, unknown>;
        ud.IsFavorite = req.method === 'POST';
        item.UserData = ud;
        return sendJson(ud);
      }
      return sendJson({ IsFavorite: req.method === 'POST' });
    }
    if (p.startsWith('/Artists/') && p.endsWith('/Similar')) {
      const id = p.split('/')[2];
      return sendJson({ Items: artists.filter((a) => a.Id !== id), TotalRecordCount: 1 });
    }
    if (p.startsWith('/Items/') && p.endsWith('/InstantMix')) {
      return sendJson({ Items: tracks, TotalRecordCount: tracks.length });
    }
    if (p === '/Playlists' && req.method === 'POST') {
      const body = await readJson();
      const name = u.searchParams.get('name') ?? body.Name ?? 'Untitled';
      const idsParam = u.searchParams.get('ids');
      const ids: string[] = idsParam ? idsParam.split(',').filter(Boolean) : (body.Ids ?? []);
      const plId = `pl-${nextPlaylistCounter++}`;
      playlists.push({
        Id: plId,
        Name: name,
        Type: 'Playlist',
        MediaType: 'Audio',
        ChildCount: ids.length,
        entries: ids.map((itemId) => ({ entryId: `entry-${nextEntryCounter++}`, itemId }))
      });
      return sendJson({ Id: plId });
    }
    if (/^\/Playlists\/([^/]+)\/Items\/([^/]+)\/Move\/(\d+)$/.test(p) && req.method === 'POST') {
      const [, plId, entryId, newIdxStr] = /^\/Playlists\/([^/]+)\/Items\/([^/]+)\/Move\/(\d+)$/.exec(p)!;
      const pl = playlists.find((x) => x.Id === plId);
      if (pl) {
        const fromIdx = pl.entries.findIndex((e) => e.entryId === entryId);
        const toIdx = Math.max(0, Math.min(pl.entries.length - 1, Number(newIdxStr)));
        if (fromIdx >= 0) {
          const [moved] = pl.entries.splice(fromIdx, 1);
          if (moved) pl.entries.splice(toIdx, 0, moved);
        }
      }
      return sendJson({}, 204);
    }
    if (/^\/Playlists\/([^/]+)\/Items$/.test(p)) {
      const plId = p.split('/')[2];
      const pl = playlists.find((x) => x.Id === plId);
      if (!pl) return sendJson({ Items: [], TotalRecordCount: 0 });

      if (req.method === 'POST') {
        const idsParam = u.searchParams.get('ids') ?? '';
        const ids = idsParam.split(',').filter(Boolean);
        for (const itemId of ids) {
          pl.entries.push({ entryId: `entry-${nextEntryCounter++}`, itemId });
        }
        pl.ChildCount = pl.entries.length;
        return sendJson({}, 204);
      }
      if (req.method === 'DELETE') {
        const entryIds = new Set((u.searchParams.get('entryIds') ?? '').split(',').filter(Boolean));
        pl.entries = pl.entries.filter((e) => !entryIds.has(e.entryId));
        pl.ChildCount = pl.entries.length;
        return sendJson({}, 204);
      }
      const plItems = pl.entries
        .map((e) => {
          const base = allItemsById.get(e.itemId);
          return base ? { ...base, PlaylistItemId: e.entryId } : null;
        })
        .filter(Boolean);
      return sendJson({ Items: plItems, TotalRecordCount: plItems.length });
    }
    if (p.startsWith('/Items/')) {
      const id = p.split('/')[2] ?? '';
      const pl = playlists.find((x) => x.Id === id);
      if (pl) return sendJson(pl);
      const item = allItemsById.get(id);
      return item ? sendJson(item) : sendJson({}, 404);
    }
    if (p === '/Items' || /^\/Users\/[^/]+\/Items$/.test(p) || p === '/Items/Latest' || p === '/UserItems/Resume') {
      const includeTypes = (u.searchParams.get('includeItemTypes') ?? '').split(',').filter(Boolean);
      const parentId = u.searchParams.get('parentId');
      const albumArtistIds = (u.searchParams.get('albumArtistIds') ?? '').split(',').filter(Boolean);
      const artistIds = (u.searchParams.get('artistIds') ?? '').split(',').filter(Boolean);
      const genreFilter = (u.searchParams.get('genres') ?? '').toLowerCase();
      const term = (u.searchParams.get('searchTerm') ?? '').toLowerCase();
      const isFav = u.searchParams.get('isFavorite');

      const pool: Array<Record<string, unknown>> = [
        ...movies,
        ...artists,
        ...albums,
        ...tracks,
        ...playlists
      ];

      let out = pool.filter((item) => {
        if (includeTypes.length > 0 && !includeTypes.includes(String(item.Type))) return false;
        if (parentId && parentId !== 'lib-music' && parentId !== 'lib-movies' && item.ParentId !== parentId && item.AlbumId !== parentId) {
          return false;
        }
        if (albumArtistIds.length > 0) {
          const itemArtistIds = ((item.ArtistItems as Array<{ Id: string }>) ?? []).map((a) => a.Id);
          if (!albumArtistIds.some((id) => itemArtistIds.includes(id))) return false;
        }
        if (artistIds.length > 0) {
          const itemArtistIds = ((item.ArtistItems as Array<{ Id: string }>) ?? []).map((a) => a.Id);
          if (!artistIds.some((id) => itemArtistIds.includes(id))) return false;
        }
        if (genreFilter) {
          const gs = ((item.Genres as string[]) ?? []).map((g) => g.toLowerCase());
          if (!gs.some((g) => genreFilter.split('|').includes(g))) return false;
        }
        if (term && !String(item.Name ?? '').toLowerCase().includes(term)) return false;
        if (isFav === 'true' && !(item.UserData as { IsFavorite?: boolean })?.IsFavorite) return false;
        return true;
      });

      if (p === '/UserItems/Resume') out = [];
      return sendJson({ Items: out, TotalRecordCount: out.length });
    }
    if (p.startsWith('/Sessions/Playing')) {
      return sendJson({}, 204);
    }

    return sendJson({ Items: [], TotalRecordCount: 0 });
  });

  server.on('connection', (sock) => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
  });

  server.on('upgrade', (req, sock) => {
    const acceptKey = req.headers['sec-websocket-key'];
    if (!acceptKey) {
      sock.destroy();
      return;
    }
    const hash = crypto
      .createHash('sha1')
      .update(`${acceptKey}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    sock.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${hash}\r\n\r\n`
    );
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind mock music server');

  return {
    url: `http://127.0.0.1:${addr.port}`,
    setCatalogUnavailable: (unavailable) => { catalogUnavailable = unavailable; },
    holdNextCatalogScan: (until) => {
      const started = Promise.withResolvers<void>();
      nextCatalogScan = { started: started.resolve, until };
      return started.promise;
    },
    addCatalogTrack: (track) => {
      tracks.push(track);
      allItemsById.set(track.Id, track);
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.destroy();
        server.closeAllConnections?.();
        server.close(() => resolve());
      })
  };
}

test.describe('Obsidian Music & Persistent Audio Engine', () => {
  test('shows the full names of artists with a shared prefix in the Related Artists grid', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    const mock = await startMockJellyfinMusicServer();
    const names = ['Harbor Strings, North Pier Ensemble', 'Harbor Strings, South Pier Quartet'];
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.route(`${mock.url}/Artists/artist-a/Similar?**`, (route) => route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: {
          Items: names.map((Name, index) => ({ Id: `related-${index}`, Name, Type: 'MusicArtist' })),
          TotalRecordCount: names.length
        }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/artist/artist-a');

      const related = page.getByRole('region', { name: 'Related Artists' });
      await expect(related.getByRole('link')).toHaveCount(names.length);
      for (const name of names) {
        const label = related.getByText(name, { exact: true });
        await expect(label).toBeVisible();
        await label.evaluate(() => document.fonts.ready.then(() => undefined));
        const fits = await label.evaluate((element) => {
          const text = document.createRange();
          text.selectNodeContents(element);
          const box = element.getBoundingClientRect();
          return Array.from(text.getClientRects()).every(({ left, right, bottom }) =>
            left >= box.left - 1 && right <= box.right + 1 && bottom <= box.bottom + 1
          );
        });
        expect(fits).toBe(true);
      }
    } finally {
      await mock.close();
    }
  });

  test('exposes the Related Artists link name once when the portrait is present', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/artist/artist-a');

      const related = page.getByRole('region', { name: 'Related Artists' });
      const artist = related.getByRole('link');
      await expect(artist.locator('img')).toBeVisible();
      await expect(artist).toHaveAccessibleName('Harbor Strings Artist');
      await artist.press('Enter');
      await expect(page.getByRole('heading', { name: 'Harbor Strings', exact: true })).toBeVisible();
    } finally {
      await mock.close();
    }
  });

  test('wraps a long unbroken query inside the Music Search no-match message', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/search');

      const query = 'BehindTheScenesDeluxeAnniversarySoundtrackDigitalRemasterBonusTrackDiscThree';
      await page.getByRole('textbox', { name: 'Search music library' }).fill(query);
      const message = page.getByText(/^No music matches/);
      await expect(message).toContainText(query);
      expect(await message.evaluate((element) => {
        const text = document.createRange();
        text.selectNodeContents(element);
        const box = element.getBoundingClientRect();
        return Array.from(text.getClientRects()).every(({ left, right }) =>
          left >= box.left - 1 && right <= box.right + 1
        );
      })).toBe(true);
    } finally {
      await mock.close();
    }
  });

  test('shows the full Now Playing track title at 320 pixels', async ({ page }) => {
    const trackTitle = 'Telemetry One — RecordingFromTheFarSideOfTheObservatory (Extended Mix)';
    const mock = await startMockJellyfinMusicServer(trackTitle);
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/album/album-double');
      await page.getByRole('button', { name: 'Play ' + trackTitle, exact: true }).click();
      await page.getByRole('button', { name: 'Open Now Playing', exact: true }).click();
      const heading = page.getByRole('heading', { name: trackTitle, exact: true });
      await expect(heading).toBeVisible();
      await expect.poll(() => heading.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(1);
    } finally {
      await mock.close();
    }
  });

  test('refreshes the recommendation catalog on demand', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      const isMusicResponse = (response: { url: () => string }) =>
        new URL(response.url()).pathname === '/api/recommendations/music';
      const initialRequest = page.waitForResponse(isMusicResponse);
      await page.goto('/music');
      const initial = await initialRequest;
      expect(new URL(initial.url()).searchParams.has('refresh')).toBe(false);
      expect(initial.ok()).toBe(true);
      const initialData = await initial.json();
      const discovery = page.getByTestId('orbit-music-shelf-discover_new_music');
      await expect(discovery).toBeVisible();

      mock.addCatalogTrack({
        Id: 'new-catalog-track',
        Name: 'New Catalog Track',
        Type: 'Audio',
        MediaType: 'Audio',
        Genres: ['Electronic'],
        DateCreated: new Date().toISOString()
      });
      await expect(discovery.getByText('New Catalog Track', { exact: true })).toBeHidden();

      const refreshRequest = page.waitForResponse(isMusicResponse);
      await page.getByRole('button', { name: 'Refresh Picks' }).press('Enter');
      const refreshed = await refreshRequest;
      expect(new URL(refreshed.url()).searchParams.get('refresh')).toBe('1');
      expect(refreshed.ok()).toBe(true);
      expect((await refreshed.json()).itemCount).toBe(initialData.itemCount + 1);
      await expect(discovery.getByText('New Catalog Track', { exact: true })).toBeVisible();
    } finally {
      await mock.close();
    }
  });

  test('keeps new catalog tracks after concurrent refreshes from two tabs', async ({ context, page }) => {
    const mock = await startMockJellyfinMusicServer();
    const releaseScan = Promise.withResolvers<void>();
    try {
      await context.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music');
      const shelfId = 'orbit-music-shelf-discover_new_music';
      await expect(page.getByTestId(shelfId)).toBeVisible();

      const secondPage = await context.newPage();
      await secondPage.goto('/music');
      await expect(secondPage.getByTestId(shelfId)).toBeVisible();

      const started = mock.holdNextCatalogScan(releaseScan.promise);
      const isManualRefresh = (request: { url: () => string }) => {
        const url = new URL(request.url());
        return url.pathname === '/api/recommendations/music' && url.searchParams.get('refresh') === '1';
      };
      const olderRefresh = page.waitForResponse(isManualRefresh);
      await page.getByRole('button', { name: 'Refresh Picks' }).press('Enter');
      await started;

      mock.addCatalogTrack({
        Id: 'concurrent-catalog-track',
        Name: 'Concurrent Catalog Track',
        Type: 'Audio',
        MediaType: 'Audio',
        DateCreated: new Date().toISOString()
      });
      const newerRequested = secondPage.waitForRequest(isManualRefresh);
      const newerRefresh = secondPage.waitForResponse(isManualRefresh);
      await secondPage.getByRole('button', { name: 'Refresh Picks' }).press('Enter');
      await newerRequested;
      releaseScan.resolve();

      const older = await olderRefresh;
      const newer = await newerRefresh;
      expect(older.ok()).toBe(true);
      expect(newer.ok()).toBe(true);
      expect((await newer.json()).itemCount).toBe((await older.json()).itemCount + 1);
      const newTrack = secondPage.getByTestId(shelfId).getByText('Concurrent Catalog Track', { exact: true });
      await expect(newTrack).toBeVisible();
      await secondPage.reload();
      await expect(newTrack).toBeVisible();
    } finally {
      releaseScan.resolve();
      await mock.close();
    }
  });

  test('reports an upstream catalog outage on manual refresh and keeps cached picks', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music');
      const shelf = page.getByTestId('orbit-music-shelf-made_for_you');
      await expect(shelf).toBeVisible();

      mock.setCatalogUnavailable(true);
      const isManualRefresh = (response: { url: () => string }) => {
        const url = new URL(response.url());
        return url.pathname === '/api/recommendations/music' && url.searchParams.get('refresh') === '1';
      };
      const attempts: number[] = [];
      page.on('response', (response) => {
        if (isManualRefresh(response)) attempts.push(response.status());
      });
      const refresh = page.getByRole('button', { name: 'Refresh Picks' });
      await refresh.press('Enter');

      const error = page.getByRole('alert').filter({ hasText: 'Unable to refresh music picks' });
      await expect(error).toContainText('Showing your previous picks.');
      expect(attempts).toEqual([500, 500]);
      await expect(shelf).toBeVisible();
      await expect(page.getByRole('region', { name: 'Browse Music Genres' })).toBeVisible();

      mock.setCatalogUnavailable(false);
      const recovered = page.waitForResponse(isManualRefresh);
      await refresh.press('Enter');
      expect((await recovered).ok()).toBe(true);
      await expect(error).toBeHidden();
      await expect(shelf).toBeVisible();
    } finally {
      await mock.close();
    }
  });

  test('reports failed picks refreshes and keeps the previous recommendations available', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      let pickTitle: string | null = null;
      await page.route((url) => url.pathname === '/api/recommendations/music', (route) => {
        if (!pickTitle) return route.fulfill({ status: 503, json: { error: 'Picks temporarily unavailable' } });
        return route.fulfill({
          json: {
            domain: 'music',
            generatedAt: 1,
            itemCount: 1,
            shelves: [{
              id: 'made_for_you',
              title: pickTitle,
              subtitle: 'Music from your library',
              items: [{
                item: { Id: 'album-double', Name: 'Glass Horizons (Deluxe Edition)', Type: 'MusicAlbum' },
                kind: 'MusicAlbum',
                shelfId: 'made_for_you',
                reason: 'Picked from your listening history',
                userFeedback: null
              }]
            }]
          }
        });
      });
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music');

      const genres = page.getByRole('region', { name: 'Browse Music Genres' });
      const alert = page.getByRole('alert').filter({ hasText: /Unable to (?:load|refresh) music picks/ });
      const refresh = page.getByRole('button', { name: 'Refresh Picks' });
      await expect(alert).toContainText('Unable to load music picks. Use Refresh Picks to try again.');
      await expect(genres).toBeVisible();

      pickTitle = 'Original Picks';
      await refresh.press('Enter');
      const shelf = page.getByTestId('orbit-music-shelf-made_for_you');
      await expect(shelf).toContainText('Original Picks');
      await expect(alert).toBeHidden();

      pickTitle = null;
      await refresh.press('Enter');
      await expect(alert).toContainText('Unable to refresh music picks. Showing your previous picks.');
      await expect(shelf).toContainText('Original Picks');
      await expect(genres).toBeVisible();

      pickTitle = 'Recovered Picks';
      await refresh.press('Enter');
      await expect(shelf).toContainText('Recovered Picks');
      await expect(alert).toBeHidden();
    } finally {
      await mock.close();
    }
  });

  test('clears a shared music query without losing input focus or adding a history entry', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music');
      await page.goto('/music/search?q=Telemetry&source=library#music-search');

      const input = page.getByRole('textbox', { name: 'Search music library' });
      await expect(input).toHaveValue('Telemetry');
      await page.getByRole('button', { name: 'Clear music search' }).press('Enter');
      await expect(input).toHaveValue('');
      await expect(input).toBeFocused();
      await expect(page).toHaveURL(/\/music\/search\?source=library#music-search$/);
      await page.reload();
      await expect(input).toHaveValue('');
      await page.goBack();
      await expect(page).toHaveURL(/\/music$/);
      await page.goForward();
      await expect(input).toHaveValue('');

      await page.evaluate(() => window.history.pushState(null, '', '/music/search?q=Harbor'));
      await expect(input).toHaveValue('Harbor');
      await input.fill('');
      await expect(page).toHaveURL(/\/music\/search$/);
      await expect(input).toBeFocused();
    } finally {
      await mock.close();
    }
  });

  test('keeps queue focus through reordering, reload, and clearing', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/album/album-double');

      for (const track of ['Telemetry One', 'Submerged Mirror', 'Midnight Encore (Live)']) {
        await page.getByRole('button', { name: `More actions for ${track}`, exact: true }).click();
        await page.getByRole('menuitem', { name: 'Add to Queue', exact: true }).click();
      }
      const mini = page.getByTestId('music-mini-player');
      const queue = page.getByRole('dialog', { name: 'Up Next Queue' });
      const openQueue = mini.getByRole('button', { name: 'Open music queue' });
      await openQueue.click();
      const names = () => queue.evaluate((panel) =>
        Array.from(panel.querySelectorAll('button[aria-label^="Play "][aria-label$=" from queue"]'),
          (button) => button.getAttribute('aria-label'))
      );
      const verifyBoundary = async (direction: string) => {
        const move = queue.getByRole('button', { name: direction, exact: true });
        await move.press('Enter');
        await expect(move).toBeDisabled();
        const focusStayed = await move.evaluate(async (button) => {
          for (let frame = 0; frame < 12; frame++) {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            if (document.activeElement !== button) return false;
          }
          return true;
        });
        expect(focusStayed).toBe(true);
        const order = await names();
        await page.keyboard.press('Enter');
        expect(await names()).toEqual(order);
      };
      await verifyBoundary('Move Submerged Mirror up');
      await verifyBoundary('Move Telemetry One down');
      const reordered = [
        'Play Submerged Mirror from queue',
        'Play Midnight Encore (Live) from queue',
        'Play Telemetry One from queue'
      ];
      expect(await names()).toEqual(reordered);

      await page.reload();
      await expect(mini.getByRole('button', { name: 'Play music', exact: true })).toBeVisible();
      await expect(mini.getByText('Telemetry One', { exact: true })).toBeVisible();
      await openQueue.click();
      await expect.poll(names).toEqual(reordered);

      const close = queue.getByRole('button', { name: 'Close queue', exact: true });
      await queue.getByRole('button', { name: 'Clear', exact: true }).press('Enter');
      await expect(queue.getByText('Your music queue is empty.')).toBeVisible();
      await expect(mini).toBeHidden();
      await expect(close).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(queue).toBeHidden();
      await expect(page.getByRole('main')).toBeFocused();
    } finally {
      await mock.close();
    }
  });

  test('keeps focus at the playlist list after retrying a failed load', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    const retryStarted = Promise.withResolvers<void>();
    const releaseRetry = Promise.withResolvers<void>();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      let response: 'error' | 'empty' | 'normal' = 'error';
      let holdNext = false;
      await page.route((url) =>
        url.origin === mock.url && url.pathname === '/Items' &&
        url.searchParams.get('includeItemTypes') === 'Playlist',
      async (route) => {
        if (holdNext) {
          holdNext = false;
          retryStarted.resolve();
          await releaseRetry.promise;
        }
        if (response === 'normal') return route.continue();
        if (response === 'empty') return route.fulfill({ json: { Items: [] } });
        return route.fulfill({ status: 503 });
      });

      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      const trigger = page.getByRole('button', { name: 'Add to Playlist', exact: true });
      const openWithListError = async () => {
        response = 'error';
        await page.goto('/music/album/album-double');
        await trigger.press('Enter');
        await expect(retry).toBeVisible();
      };
      const dialog = page.getByRole('dialog', { name: 'Add to Playlist' });
      const list = dialog.getByRole('group', { name: 'Existing playlists' });
      const retry = list.getByRole('button', { name: 'Retry' });

      await openWithListError();
      holdNext = true;
      await retry.press('Enter');
      await retryStarted.promise;
      await expect(list).toBeFocused();
      await expect(list).toHaveAttribute('aria-busy', 'true');
      releaseRetry.resolve();

      await expect(retry).toBeVisible();
      await expect(list).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(retry).toBeFocused();
      response = 'normal';
      await page.keyboard.press('Enter');
      const firstPlaylist = list.getByRole('button', { name: /Late Night Focus/ });
      await expect(firstPlaylist).toBeVisible();
      await expect(list).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(firstPlaylist).toBeFocused();

      await openWithListError();
      response = 'empty';
      await retry.press('Enter');
      await expect(list.getByText('No existing playlists found.', { exact: false })).toBeVisible();
      await expect(list).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    } finally {
      releaseRetry.resolve();
      await mock.close();
    }
  });

  test('recovers a playlist after a temporary Jellyfin failure', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    let playlistUnavailable = true;
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.route(`${mock.url}/Playlists/pl-initial/Items?**`, async (route) => {
        if (playlistUnavailable && route.request().method() === 'GET') {
          await route.fulfill({
            status: 503,
            headers: { 'Access-Control-Allow-Origin': '*' },
            json: { message: 'Temporary outage' }
          });
        } else {
          await route.fallback();
        }
      });

      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/playlists/pl-initial');

      const error = page.getByRole('alert').filter({ hasText: 'Unable to load playlist' });
      await expect(error).toBeVisible({ timeout: 5_000 });
      playlistUnavailable = false;
      await page.getByRole('button', { name: 'Retry', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Late Night Focus' })).toBeVisible();
      await expect(page.getByText('Telemetry One', { exact: true })).toBeVisible();

      await page.goto('/music/playlists/unavailable-playlist');
      await expect(page.getByText('Playlist not found.')).toBeVisible();
    } finally {
      await mock.close();
    }
  });

  test('keeps music search results visible when a category fails and recovers on retry', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    const retryStarted = Promise.withResolvers<void>();
    const releaseRetry = Promise.withResolvers<void>();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      let failSearch = true;
      let holdNext = false;
      await page.route((url) => {
        if (url.origin !== mock.url) return false;
        const term = url.searchParams.get('searchTerm');
        return (term === 'Harbor' && url.pathname === '/Artists')
          || (term === 'Glass Horizons' && url.searchParams.get('includeItemTypes') === 'MusicAlbum')
          || (term === 'missing-note-123' && (/\/Items$/.test(url.pathname) || url.pathname === '/Artists'));
      }, async (route) => {
        if (holdNext) {
          holdNext = false;
          retryStarted.resolve();
          await releaseRetry.promise;
        }
        return failSearch ? route.fulfill({ status: 503 }) : route.continue();
      });

      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      await page.goto('/music/search?q=Harbor');
      const partialError = page.getByRole('alert').filter({ hasText: 'Some music results are unavailable' });
      await expect(partialError).toContainText('Artists');
      const song = page.getByRole('button', { name: 'Play Harbor Fog' });
      await expect(song).toBeVisible();
      const results = page.getByRole('region', { name: 'Music search results' });
      const partialRetry = partialError.getByRole('button', { name: 'Retry' });
      holdNext = true;
      await partialRetry.press('Enter');
      await retryStarted.promise;
      await expect(results).toBeFocused();
      await expect(results).toHaveAttribute('aria-busy', 'true');
      releaseRetry.resolve();

      await expect(results).toHaveAttribute('aria-busy', 'false');
      await expect(partialError).toContainText('Artists');
      await page.keyboard.press('Tab');
      await expect(partialRetry).toBeFocused();
      failSearch = false;
      await page.keyboard.press('Enter');
      await expect(page.getByRole('region', { name: 'Artists' }).getByText('Harbor Strings')).toBeVisible();
      await expect(partialError).toBeHidden();
      await expect(results).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(song).toBeFocused();

      failSearch = true;
      const input = page.getByRole('textbox', { name: 'Search music library' });
      await input.fill('Glass Horizons');
      await expect(partialError).toContainText('Albums');
      const emptyState = page.getByText(/^No music matches/);
      await expect(emptyState).toBeHidden();

      await input.fill('missing-note-123');
      const fullError = page.getByRole('alert').filter({ hasText: 'Unable to search your music library' });
      await expect(fullError).toBeVisible();
      await expect(emptyState).toBeHidden();
      failSearch = false;
      await fullError.getByRole('button', { name: 'Retry' }).press('Enter');
      await expect(emptyState).toBeVisible();
      await expect(results).toBeFocused();
    } finally {
      releaseRetry.resolve();
      await mock.close();
    }
  });

  test('preserves genre names with URL-sensitive characters through link navigation and reload', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      const filters = new Set<string>();
      page.on('request', (request) => {
        const url = new URL(request.url());
        const filter = url.searchParams.get('genres');
        if (url.origin === mock.url && url.searchParams.get('includeItemTypes') === 'Audio' && filter) {
          filters.add(filter);
        }
      });

      for (const { path, genre } of [
        { path: '/music/artist/artist-a', genre: PERCENT_GENRE },
        { path: '/music/album/album-double', genre: PUNCTUATED_GENRE }
      ]) {
        await page.goto(path);
        filters.clear();
        const link = page.getByRole('link', { name: genre, exact: true });
        await expect(link).toHaveAttribute('href', '/music/genre/' + encodeURIComponent(genre));
        await link.click();
        const heading = page.getByRole('heading', { name: genre, exact: true, level: 1 });
        const song = page.getByRole('region', { name: 'Songs' }).getByText('Telemetry One', { exact: true });
        await expect(heading).toBeVisible();
        await expect(song).toBeVisible();
        expect([...filters]).toEqual([genre]);

        filters.clear();
        await page.reload();
        await expect(heading).toBeVisible();
        await expect(song).toBeVisible();
        expect([...filters]).toEqual([genre]);
      }
    } finally {
      await mock.close();
    }
  });

  test('keeps available genre sections and playback controls usable during a partial outage', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      let failedType: 'MusicAlbum' | 'Audio' | null = 'MusicAlbum';
      await page.route((url) =>
        url.origin === mock.url && /\/Items$/.test(url.pathname) && url.searchParams.get('genres') === 'Electronic',
      (route) => failedType === new URL(route.request().url()).searchParams.get('includeItemTypes')
        ? route.fulfill({ status: 503 })
        : route.continue());

      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      await page.goto('/music');
      const genre = page.getByRole('region', { name: 'Browse Music Genres' }).getByRole('link', { name: 'Electronic', exact: true });
      await genre.click();

      const alert = page.getByRole('alert').filter({ hasText: 'Some genre results are unavailable' });
      const playGenre = page.getByRole('button', { name: 'Play Genre' });
      const albums = page.getByRole('region', { name: 'Albums' });
      const songs = page.getByRole('region', { name: 'Songs' });
      await expect(alert).toContainText('Albums');
      await expect(playGenre).toBeEnabled();
      await expect(songs.getByRole('button', { name: 'Play Telemetry One' })).toBeVisible();

      failedType = 'Audio';
      await alert.getByRole('button', { name: 'Retry' }).click();
      await expect(alert).toContainText('Songs');
      await expect(albums.getByText('Glass Horizons (Deluxe Edition)')).toBeVisible();
      await expect(playGenre).toBeHidden();

      failedType = null;
      await alert.getByRole('button', { name: 'Retry' }).click();
      await expect(alert).toBeHidden();
      await expect(albums).toBeVisible();
      await expect(songs).toBeVisible();
      await page.goBack();
      await expect(genre).toBeVisible();
    } finally {
      await mock.close();
    }
  });

  test('exposes the Popular Songs disclosure state while keeping keyboard focus', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      const tracks = Array.from({ length: 10 }, (_, index) => ({
        Id: `popular-${index + 1}`,
        Name: `Popular Track ${index + 1}`,
        Type: 'Audio',
        MediaType: 'Audio'
      }));
      await page.route((url) =>
        url.origin === mock.url && url.pathname === '/Items' &&
        url.searchParams.get('artistIds') === 'artist-a' &&
        url.searchParams.get('includeItemTypes') === 'Audio',
      (route) => route.fulfill({ json: { Items: tracks, TotalRecordCount: tracks.length } }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/artist/artist-a');

      const popular = page.getByRole('region', { name: 'Popular Tracks' });
      const expand = popular.getByRole('button', { name: 'See All (10)', expanded: false });
      await expect(expand).toHaveAttribute('aria-expanded', 'false');
      const listId = await expand.getAttribute('aria-controls');
      expect(listId).toBeTruthy();
      const list = popular.locator(`[id="${listId}"]`);
      const rows = list.getByRole('button', { name: /^More actions for Popular Track / });
      await expect(rows).toHaveCount(8);

      await page.getByRole('button', { name: 'Artist Radio' }).focus();
      await page.keyboard.press('Tab');
      await expect(expand).toBeFocused();
      expect(await expand.evaluate((button) => button.matches(':focus-visible'))).toBe(true);
      await page.keyboard.press('Enter');

      const collapse = popular.getByRole('button', { name: 'Show Less', expanded: true });
      await expect(collapse).toBeFocused();
      expect(await collapse.ariaSnapshot()).toContain('[expanded]');
      await expect(collapse).toHaveAttribute('aria-controls', listId!);
      await expect(rows).toHaveCount(10);
      await page.keyboard.press('Space');
      await expect(expand).toBeFocused();
      await expect(rows).toHaveCount(8);
    } finally {
      await mock.close();
    }
  });

  test('reveals the full artist biography with the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      await page.goto('/music/artist/artist-a');
      await expect(page.getByRole('heading', { name: 'Kinetix Echo' })).toBeVisible();
      const paragraph = page.getByText('The final session brought both members together', { exact: false });
      const disclosure = page.locator('summary').filter({ hasText: 'Biography' });
      await expect(disclosure).toBeVisible();
      await expect(paragraph).toBeHidden();
      await page.getByRole('link', { name: 'Ambient', exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(disclosure).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(paragraph).toBeVisible();
      expect(await paragraph.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
      await page.keyboard.press('Space');
      await expect(paragraph).toBeHidden();
      await expect(disclosure).toBeFocused();
    } finally {
      await mock.close();
    }
  });

  test('reveals full album notes with the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      await page.goto('/music/album/album-double');
      await expect(page.getByRole('heading', { name: 'Glass Horizons (Deluxe Edition)' })).toBeVisible();
      const paragraph = page.getByText('The final recording uses the original room microphone.', { exact: false });
      const disclosure = page.locator('summary').filter({ hasText: 'Album notes' });
      await expect(disclosure).toBeVisible();
      await expect(paragraph).toBeHidden();
      await page.getByRole('link', { name: 'Kinetix Echo', exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(disclosure).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(paragraph).toBeVisible();
      expect(await paragraph.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
      await page.keyboard.press('Space');
      await expect(paragraph).toBeHidden();
      await expect(disclosure).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Play Album', exact: true })).toBeFocused();
      await expect(page.getByRole('region', { name: 'Tracklist' }).getByText('Telemetry One', { exact: true })).toBeVisible();

      await page.goto('/music/album/album-comp');
      await expect(page.getByRole('heading', { name: 'Night Drive Anthology', exact: true })).toBeVisible();
      await expect(disclosure).toHaveCount(0);
    } finally {
      await mock.close();
    }
  });

  test('announces empty mixes without replacing the paused music queue', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.route((url) => url.origin === mock.url && /^\/Items\/[^/]+\/InstantMix$/.test(url.pathname), (route) => route.fulfill({
        json: { Items: [], TotalRecordCount: 0 }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/album/album-double');

      const tracks = ['Submerged Mirror', 'Telemetry One'];
      for (const track of tracks) {
        await page.getByRole('button', { name: `More actions for ${track}`, exact: true }).click();
        await page.getByRole('menuitem', { name: 'Add to Queue', exact: true }).click();
      }
      const mini = page.getByTestId('music-mini-player');
      const paused = mini.getByRole('button', { name: 'Play music', exact: true });
      const announcement = page.locator('[role="status"][aria-live="polite"]');
      const verifyNotice = async (action: Locator, message: string) => {
        await expect(page.locator('p').filter({ hasText: message })).toBeVisible();
        await expect(announcement.filter({ hasText: message })).toHaveText(message);
        await expect(action).toBeFocused();
        await expect(paused).toBeVisible();
        await expect(mini.getByText('Submerged Mirror', { exact: true })).toBeVisible();
      };

      const albumMix = page.getByRole('button', { name: 'Instant Mix', exact: true });
      await albumMix.press('Enter');
      await verifyNotice(albumMix, 'No tracks available for this Instant Mix.');

      const trackActions = page.getByRole('button', { name: 'More actions for Telemetry One', exact: true });
      await trackActions.press('Enter');
      const trackMix = page.getByRole('menuitem', { name: 'Instant Mix', exact: true });
      await trackMix.press('Enter');
      await expect(trackMix).toBeHidden();
      await verifyNotice(trackActions, 'No tracks available for a mix from this song.');

      await page.getByRole('link', { name: 'Kinetix Echo', exact: true }).click();
      const artistRadio = page.getByRole('button', { name: 'Artist Radio', exact: true });
      await artistRadio.press('Enter');
      await verifyNotice(artistRadio, 'No tracks available for Artist Radio.');

      await mini.getByRole('button', { name: 'Open music queue' }).click();
      const queue = page.getByRole('dialog', { name: 'Up Next Queue' });
      await expect(queue.getByRole('button', { name: /^Play .* from queue$/ })).toHaveCount(tracks.length);
      const queuedTracks = await queue.evaluate((panel) =>
        Array.from(panel.querySelectorAll('button[aria-label^="Play "][aria-label$=" from queue"]'),
          (button) => button.getAttribute('aria-label'))
      );
      expect(queuedTracks).toEqual(tracks.map((track) => `Play ${track} from queue`));
    } finally {
      await mock.close();
    }
  });

  test('keeps a newer track selection when an earlier music mix finishes', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      const mixes = [
        { route: '/music/album/album-double', id: 'album-double', label: 'Instant Mix' },
        { route: '/music/artist/artist-a', id: 'artist-a', label: 'Artist Radio' },
        { route: '/music/album/album-double', id: 'track-d1-1', label: 'Instant Mix', trackMenu: true }
      ];

      for (const mix of mixes) {
        const requested = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const endpoint = new URL(`/Items/${mix.id}/InstantMix`, mock.url);
        const matchesMix = (url: URL) => url.origin === endpoint.origin && url.pathname === endpoint.pathname;
        await page.route(matchesMix, async (route) => {
          requested.resolve();
          await release.promise;
          await route.continue();
        }, { times: 1 });

        try {
          await page.goto(mix.route);
          if (mix.trackMenu) {
            await page.getByRole('button', { name: 'More actions for Telemetry One', exact: true }).click();
            await page.getByRole('menuitem', { name: mix.label, exact: true }).click();
          } else {
            await page.getByRole('button', { name: mix.label, exact: true }).click();
          }
          await requested.promise;
          await page.getByRole('button', { name: 'Play Submerged Mirror', exact: true }).click();
          const mini = page.getByTestId('music-mini-player');
          const selected = mini.getByText('Submerged Mirror', { exact: true });
          await expect(selected).toBeVisible();

          const sent = page.waitForResponse((response) => matchesMix(new URL(response.url())));
          release.resolve();
          const response = await sent;
          expect(response.ok()).toBe(true);
          await response.finished();
          await page.evaluate(() => new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          ));

          await expect(selected).toBeVisible();
          await expect(mini.getByText('Telemetry One', { exact: true })).toBeHidden();
        } finally {
          release.resolve();
        }
      }
    } finally {
      await mock.close();
    }
  });

  test('returns to the track menu button after closing Add to Playlist', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/album/album-double');

      const trigger = page.getByRole('button', { name: 'More actions for Telemetry One', exact: true });
      const menu = page.getByRole('menu');
      const dialog = page.getByRole('dialog', { name: 'Add to Playlist', exact: true });
      const menuSurface = page.locator('[data-slot="dropdown-menu-content"]');
      await page.addStyleTag({
        content: '[data-slot="dropdown-menu-content"][data-state="closed"] { animation-duration: 600ms !important; }'
      });
      for (const dismiss of ['Escape', 'Close']) {
        await trigger.press('Enter');
        await expect(menu.getByRole('menuitem', { name: 'Play Next', exact: true })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(menu.getByRole('menuitem', { name: 'Add to Queue', exact: true })).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(menu.getByRole('menuitem', { name: /^Add to Playlist/ })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(dialog.getByRole('textbox', { name: 'New playlist name' })).toBeFocused();
        await expect(menuSurface).toHaveCount(0);
        if (dismiss === 'Escape') {
          await page.keyboard.press('Escape');
        } else {
          await dialog.getByRole('button', { name: 'Close', exact: true }).press('Enter');
        }
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();
      }

      const albumAction = page.getByRole('button', { name: 'Add to Playlist', exact: true });
      await albumAction.press('Enter');
      await expect(dialog.getByRole('textbox', { name: 'New playlist name' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(albumAction).toBeFocused();
    } finally {
      await mock.close();
    }
  });

  test('waits for one playlist move before accepting another', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    const moveStarted = Promise.withResolvers<void>();
    const releaseMove = Promise.withResolvers<void>();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.route(`${mock.url}/Playlists/pl-initial/Items/*/Move/*`, async (route) => {
        if (route.request().method() === 'POST') {
          moveStarted.resolve();
          await releaseMove.promise;
        }
        await route.continue();
      });

      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/playlists/pl-initial');

      await page.getByRole('button', { name: 'Move Telemetry One later in playlist' }).click();
      await moveStarted.promise;
      await expect(page.getByRole('button', { name: 'Move Harbor Fog earlier in playlist' }))
        .toBeDisabled({ timeout: 1_500 });
      const harborActions = page.getByRole('button', { name: 'More actions for Harbor Fog' });
      const remove = page.getByRole('menuitem', { name: 'Remove from Playlist' });
      await harborActions.click();
      await expect(remove).toHaveCount(0);
      await page.keyboard.press('Escape');

      releaseMove.resolve();
      await expect(page.getByRole('button', { name: 'Move Harbor Fog later in playlist' })).toBeEnabled();
      await harborActions.click();
      await expect(remove).toBeVisible();
    } finally {
      releaseMove.resolve();
      await mock.close();
    }
  });

  test('keeps artist track titles readable beside their controls at 320 pixels', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', (route) => route.fulfill({
        json: { defaultServerUrls: [mock.url], allowServerSelection: true }
      }));
      await page.goto('/login');
      await page.getByRole('textbox', { name: 'Username' }).fill('listener');
      await page.getByRole('textbox', { name: 'Password' }).fill('pass123');
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');
      await page.goto('/music/artist/artist-a');

      const tracks = page.getByRole('region', { name: 'Popular Tracks' });
      const title = tracks.getByRole('button', { name: 'Telemetry One', exact: true });
      await expect(title).toBeVisible();
      await title.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      for (const name of ['Play Telemetry One', 'Unfavorite Telemetry One', 'More actions for Telemetry One']) {
        const control = tracks.getByRole('button', { name, exact: true });
        await expect(control).toBeEnabled();
        expect((await control.boundingBox())!.width).toBeGreaterThanOrEqual(40);
      }
    } finally {
      await mock.close();
    }
  });

  test('supports ORBIT music discovery, multi-disc albums, uninterrupted cross-route playback, now playing, queue & playlists', async ({ page }) => {
    const mock = await startMockJellyfinMusicServer();
    try {
      await page.route('**/api/runtime-config', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ defaultServerUrls: [mock.url], allowServerSelection: true })
        });
      });

      // 1. Authenticate
      await page.goto('/login');
      const userBox = page.getByRole('textbox', { name: 'Username' });
      const passBox = page.getByRole('textbox', { name: 'Password' });
      await expect(userBox).toBeVisible({ timeout: 10_000 });
      await userBox.fill('listener');
      await passBox.fill('pass123');
      await expect(page.getByRole('heading', { name: /MockMusic/i })).toBeVisible({ timeout: 10_000 });
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/');

      // Dismiss ORBIT onboarding if shown
      const skipBtn = page.getByRole('button', { name: /skip/i });
      if (await skipBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
        await skipBtn.click();
      }

      // 2. Navigate via Music nav link & check ORBIT Music shelves + Music Home
      await page.getByRole('link', { name: 'Music', exact: true }).first().click();
      await page.waitForURL('**/music');
      await expect(page.getByRole('heading', { name: 'Listen Now' })).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('[data-testid^="orbit-music-shelf-"]').first()).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Glass Horizons (Deluxe Edition)').first()).toBeVisible({ timeout: 10_000 });

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(VISUAL_DIR, 'music-home-desktop.png') });

      // 3. Open Multi-Disc Album & verify Disc 1 / Disc 2 sections
      await page.getByRole('link', { name: 'Glass Horizons (Deluxe Edition)' }).first().click();
      await page.waitForURL('**/music/album/album-double');
      await expect(page.getByText(/Disc 1/i)).toBeVisible();
      await expect(page.getByText(/Disc 2/i)).toBeVisible();

      // 4. Play album track -> verify real HTML5 <audio> plays and mini-player persists across route navigation
      await page.getByRole('button', { name: /Play Telemetry One/i }).first().click();
      const miniPlayer = page.getByTestId('music-mini-player');
      await expect(miniPlayer).toBeVisible();

      await page.waitForFunction(() => {
        const audio = document.querySelector<HTMLAudioElement>('audio[data-obsidian-audio="true"]');
        return Boolean(audio && !audio.paused && audio.readyState >= 2 && audio.currentTime > 0.08);
      });

      // Navigate across unrelated pages via client-side navigation and verify uninterrupted audio
      await page.getByRole('link', { name: 'Movies', exact: true }).first().click();
      await page.waitForURL('**/movies');
      await expect(miniPlayer).toBeVisible();
      const timeOnMovies = await page.evaluate(() => {
        const a = document.querySelector<HTMLAudioElement>('audio[data-obsidian-audio="true"]');
        return { paused: a?.paused ?? true, time: a?.currentTime ?? 0 };
      });
      expect(timeOnMovies.paused).toBe(false);
      expect(timeOnMovies.time).toBeGreaterThan(0.05);

      await page.getByRole('link', { name: 'Home', exact: true }).first().click();
      await page.waitForURL((url) => new URL(url).pathname === '/');
      await page.waitForTimeout(300);
      const timeOnHome = await page.evaluate(() => {
        const a = document.querySelector<HTMLAudioElement>('audio[data-obsidian-audio="true"]');
        return { paused: a?.paused ?? true, time: a?.currentTime ?? 0 };
      });
      expect(timeOnHome.paused).toBe(false);
      expect(timeOnHome.time).toBeGreaterThanOrEqual(timeOnMovies.time);

      // 5. Open Fullscreen Now Playing, test Queue drawer, and capture screenshot
      await page.getByRole('button', { name: 'Open Now Playing' }).click();
      const nowPlaying = page.getByTestId('now-playing-overlay');
      await expect(nowPlaying).toBeVisible();
      let lyricsUnavailable = true;
      await page.route(`${mock.url}/Audio/**/Lyrics`, async (route) => {
        if (lyricsUnavailable && route.request().method() === 'GET') {
          await route.fulfill({
            status: 503,
            headers: { 'Access-Control-Allow-Origin': '*' },
            json: { message: 'Temporary outage' }
          });
        } else {
          await route.fallback();
        }
      });
      await page.getByRole('button', { name: 'Lyrics' }).click();
      await expect(nowPlaying.getByRole('alert').filter({ hasText: 'Unable to load lyrics.' }))
        .toBeVisible();
      lyricsUnavailable = false;
      await nowPlaying.getByRole('button', { name: 'Retry lyrics' }).click();
      await expect(page.getByText('Glass horizons drift above the bay')).toBeVisible();
      await page.screenshot({ path: path.join(VISUAL_DIR, 'music-now-playing.png') });

      await page.route(`${mock.url}/Audio/track-d1-2/Lyrics`, (route) => route.fulfill({
        status: 404,
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: { message: 'No lyrics' }
      }));
      await nowPlaying.getByRole('button', { name: 'Next track' }).click();
      await expect(nowPlaying.getByRole('heading', { name: 'Submerged Mirror' })).toBeVisible();
      await expect(nowPlaying.getByText('Synchronized lyrics are not available for this track on Jellyfin.'))
        .toBeVisible();
      await expect(nowPlaying.getByRole('button', { name: 'Retry lyrics' })).toHaveCount(0);

      await page.getByRole('button', { name: /Queue \(/i }).click();
      const queue = page.getByRole('dialog', { name: 'Up Next Queue' });
      await expect(queue.getByRole('heading', { name: 'Play Queue' })).toBeVisible();
      const removeMirror = queue.getByRole('button', { name: 'Remove Submerged Mirror from queue' });
      const removeEncore = queue.getByRole('button', { name: 'Remove Midnight Encore (Live) from queue' });
      await removeMirror.focus();
      await page.keyboard.press('Enter');
      await expect(removeMirror).toHaveCount(0);
      await expect(removeEncore).toBeFocused({ timeout: 1_500 });
      await page.keyboard.press('Enter');
      await expect(removeEncore).toHaveCount(0);
      await expect(queue.getByRole('button', { name: 'Remove Telemetry One from queue' })).toBeFocused();
      await queue.getByRole('button', { name: 'Close queue' }).click();

      // Minimize Now Playing, check Playlist creation via SPA navigation
      await page.getByRole('button', { name: 'Minimize Now Playing' }).click();
      await expect(nowPlaying).toBeHidden();

      await page.getByRole('link', { name: 'Music', exact: true }).first().click();
      await page.waitForURL('**/music');
      await expect(page.locator('[data-testid^="orbit-music-shelf-"]').first()).toBeVisible({ timeout: 10_000 });
      await page.getByRole('link', { name: 'Playlists', exact: true }).first().click();
      await page.waitForURL('**/music/playlists');
      await page.getByLabel('New playlist name').fill('Weekend Synth');
      await page.getByRole('button', { name: 'Create Playlist' }).click();
      await expect(page.getByRole('link', { name: /Weekend Synth/i })).toBeVisible({ timeout: 8000 });

      // Mobile viewport layout check on /music
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('link', { name: 'Discover', exact: true }).first().click();
      await page.waitForURL('**/music');
      await page.waitForTimeout(350);
      const overflowX = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflowX).toBeLessThanOrEqual(2);
      await page.screenshot({ path: path.join(VISUAL_DIR, 'music-mobile.png') });

      await page.getByRole('button', { name: 'Open Now Playing' }).click();
      await page.getByRole('button', { name: /Queue \(/i }).click();
      await queue.getByRole('button', { name: 'Remove Telemetry One from queue' }).focus();
      await page.keyboard.press('Enter');
      await expect(queue.getByText('Your music queue is empty.')).toBeVisible();
      await expect(queue.getByRole('button', { name: 'Close queue' })).toBeFocused();
    } finally {
      await mock.close();
    }
  });
});

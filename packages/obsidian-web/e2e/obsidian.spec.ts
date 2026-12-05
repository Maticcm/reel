import path from 'node:path';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { fulfillMedia, installMediaFixture, MEDIA_SERVER, movie } from './fixtures/media-detail';

const VISUAL_DIR = path.resolve(import.meta.dirname, '../test-results/visual');

const MOCK_SERVER_URL = 'https://mock-jellyfin.local';

function createArtworkSvg(
  width: number,
  height: number,
  c1: string,
  c2: string,
  accent: string,
  title: string
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="58%" stop-color="${c2}" />
        <stop offset="100%" stop-color="#08090B" />
      </linearGradient>
      <radialGradient id="glow" cx="72%" cy="32%" r="58%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.62" />
        <stop offset="65%" stop-color="${accent}" stop-opacity="0.12" />
        <stop offset="100%" stop-color="#08090B" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)" />
    <rect width="100%" height="100%" fill="url(#glow)" />
    <circle cx="${Math.round(width * 0.72)}" cy="${Math.round(height * 0.34)}" r="${Math.round(Math.min(width, height) * 0.24)}" fill="${accent}" fill-opacity="0.22" />
    <polygon points="0,${height} ${Math.round(width * 0.42)},${Math.round(height * 0.56)} ${width},${height}" fill="#08090B" fill-opacity="0.45" />
    <text x="${Math.round(width * 0.08)}" y="${Math.round(height * 0.84)}" fill="rgba(245,246,247,0.18)" font-family="sans-serif" font-weight="700" font-size="${Math.round(Math.min(width, height) * 0.1)}">${title}</text>
  </svg>`;
}

const ARTWORK_PALETTES: Record<string, [string, string, string, string]> = {
  'movie-1': ['#102235', '#0D131D', '#00A8E1', 'MERIDIAN'],
  'movie-2': ['#2A1A14', '#161114', '#E8B65B', 'HARBOUR'],
  'movie-3': ['#182436', '#0A0F18', '#38BDF8', 'SOLSTICE'],
  'movie-4': ['#201B32', '#0D0C14', '#A78BFA', 'VALENCE'],
  'movie-5': ['#132B24', '#0A1210', '#32C48D', 'ESTUARY'],
  'movie-6': ['#2C1C1B', '#140C0D', '#F16A70', 'REDLINE'],
  'movie-7': ['#1A2935', '#0B1117', '#00A8E1', 'VECTORS'],
  'movie-8': ['#282315', '#12100B', '#E8B65B', 'LANTERN'],
  'movie-9': ['#162238', '#0A0E16', '#38BDF8', 'APOGEE'],
  'series-1': ['#102925', '#0B1216', '#32C48D', 'DARK GLASS'],
  'ep-1': ['#17253B', '#0B0F17', '#38BDF8', 'RESONANCE'],
  'ep-2': ['#2D1B2A', '#120D14', '#F16A70', 'CHAMBER'],
  'lib-movies': ['#132334', '#0A0D12', '#00A8E1', 'CINEMA'],
  'lib-tv': ['#182924', '#0A0D12', '#32C48D', 'SERIES']
};

async function installMockJellyfinServer(page: Page) {
  await page.routeWebSocket('wss://mock-jellyfin.local/**', () => {});
  const counts = new Map<string, number>();

  await page.route('**/api/runtime-config', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        defaultServerUrls: [MOCK_SERVER_URL],
        allowServerSelection: true
      })
    });
  });

  await page.route('**/api/recommendations**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/recommendations/preferences') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ preferences: { onboardingSkipped: true }, confidence: null })
      });
      return;
    }
    if (url.pathname === '/api/recommendations/status') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          healthy: true,
          modelVersion: 'orbit-hybrid-v1.0.0',
          semanticProvider: 'local-hybrid',
          indexedItems: 9,
          accessibleItems: 9,
          embeddedItems: 9,
          eventCount: 0,
          feedbackCount: 0,
          lastSyncAt: Date.now(),
          lastWorkerRunAt: null,
          confidence: {
            score: 0,
            tier: 'cold_start',
            uniqueTitles: 0,
            signalStrength: 0,
            recency: 0,
            consistency: 0,
            diversity: 0,
            metadataCompleteness: 0
          },
          metrics: {
            qualifiedDiscoveryRate: 0,
            clickThroughRate: 0,
            recToPlayConversion: 0,
            positiveFeedbackRate: 0,
            negativeFeedbackRate: 0,
            intraListDiversity: 0,
            catalogCoverage: 0,
            repeatFatigueRate: 0,
            latencyP50Ms: 0,
            latencyP95Ms: 0,
            sampleImpressions: 0,
            sampleInteractions: 0,
            offlineRecallAt10: null,
            offlineNdcgAt10: null,
            modelVersion: 'orbit-hybrid-v1.0.0',
            evaluatedAt: Date.now()
          },
          latency: { p50Ms: 0, p95Ms: 0, sampleCount: 0 },
          preferences: {
            personalizationEnabled: true,
            detailedTrackingEnabled: true,
            explorationRatio: 0.12,
            retentionDays: 180,
            onboardingCompleted: false,
            onboardingSkipped: true,
            favoriteGenres: [],
            seedItemIds: [],
            dislikedItemIds: [],
            preferredMediaTypes: ['Movie', 'Series'],
            updatedAt: Date.now()
          },
          profileSummary: null
        })
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        modelVersion: 'orbit-hybrid-v1.0.0',
        generatedAt: Date.now(),
        cacheHit: false,
        latencyMs: 1,
        coldStart: true,
        onboardingRecommended: false,
        confidence: {
          score: 0,
          tier: 'cold_start',
          uniqueTitles: 0,
          signalStrength: 0,
          recency: 0,
          consistency: 0,
          diversity: 0,
          metadataCompleteness: 0
        },
        shelves: [],
        excludedIds: [],
        items: []
      })
    });
  });

  const sampleMovies = [
    {
      Id: 'movie-1',
      Name: 'Meridian Protocol',
      Type: 'Movie',
      ProductionYear: 2025,
      OfficialRating: 'PG-13',
      CommunityRating: 8.4,
      RunTimeTicks: 75_000_000_000,
      Genres: ['Sci-Fi', 'Thriller'],
      Overview:
        'An orbital station archivist reconstructs a lost signal only to discover it originates from Earth five minutes in the future.',
      BackdropImageTags: ['backdrop-tag-1'],
      ImageTags: { Primary: 'primary-tag-1' },
      MediaSources: [
        {
          Id: 'source-1',
          Container: 'mp4',
          SupportsDirectPlay: true,
          SupportsDirectStream: true,
          Bitrate: 24_500_000,
          Size: 12_884_901_888,
          MediaStreams: [
            {
              Index: 0,
              Type: 'Video',
              Width: 3840,
              Height: 2160,
              Codec: 'hevc',
              VideoRangeType: 'DOVIWithHDR10',
              DisplayTitle: '4K HEVC Dolby Vision'
            },
            {
              Index: 1,
              Type: 'Audio',
              IsDefault: true,
              Language: 'eng',
              Codec: 'eac3',
              ChannelLayout: '5.1',
              DisplayTitle: 'English (Dolby Digital+ 5.1)'
            },
            {
              Index: 2,
              Type: 'Subtitle',
              Codec: 'vtt',
              Language: 'eng',
              DisplayTitle: 'English (WebVTT)'
            }
          ]
        }
      ],
      Chapters: [
        { Name: 'Cold Open', StartPositionTicks: 0 },
        { Name: 'The Relay Breach', StartPositionTicks: 1_200_000_000 }
      ],
      People: [
        { Id: 'person-1', Name: 'Elena Rostova', Role: 'Commander Mirek', Type: 'Actor' },
        { Id: 'person-2', Name: 'Darius Vance', Role: 'Director', Type: 'Director' }
      ],
      UserData: {
        Key: 'movie-1',
        PlaybackPositionTicks: 18_000_000_000,
        PlayedPercentage: 24,
        Played: false
      }
    },
    {
      Id: 'movie-2',
      Name: 'Silver Harbour',
      Type: 'Movie',
      ProductionYear: 2024,
      OfficialRating: 'R',
      CommunityRating: 7.9,
      RunTimeTicks: 66_000_000_000,
      Genres: ['Drama', 'Mystery'],
      Overview:
        'A coastal surveyor uncovers forgotten maritime records inside a decommissioned lighthouse.',
      BackdropImageTags: ['backdrop-tag-2'],
      ImageTags: { Primary: 'primary-tag-2' },
      MediaStreams: [{ Type: 'Video', Width: 1920, Height: 1080, Codec: 'h264' }],
      UserData: { Key: 'movie-2', Played: false }
    },
    ...[
      'Solstice Array',
      'Valence Drift',
      'Estuary Nine',
      'Redline Archive',
      'Vector North',
      'Lantern Bay',
      'Apogee'
    ].map((name, i) => ({
      Id: `movie-${i + 3}`,
      Name: name,
      Type: 'Movie',
      ProductionYear: 2023 - (i % 4),
      OfficialRating: i % 2 === 0 ? 'PG-13' : 'R',
      CommunityRating: Number((8.2 - i * 0.1).toFixed(1)),
      Genres: [i % 2 === 0 ? 'Sci-Fi' : 'Drama'],
      Overview: `${name} catalog feature entry.`,
      BackdropImageTags: [`b-${i + 3}`],
      ImageTags: { Primary: `p-${i + 3}` },
      UserData: { Key: `movie-${i + 3}`, Played: false }
    }))
  ];

  const sampleSeries = [
    {
      Id: 'series-1',
      Name: 'Dark Glass',
      Type: 'Series',
      ProductionYear: 2025,
      OfficialRating: 'TV-14',
      CommunityRating: 8.8,
      Genres: ['Sci-Fi', 'Mystery'],
      Overview: 'A forensic acoustics team maps echoes inside subterranean transit tunnels.',
      BackdropImageTags: ['series-backdrop-1'],
      ImageTags: { Primary: 'series-primary-1' },
      UserData: { Key: 'series-1', Played: false }
    }
  ];

  const sampleEpisodes = [
    {
      Id: 'ep-1',
      SeriesId: 'series-1',
      SeriesName: 'Dark Glass',
      Name: 'Resonance',
      Type: 'Episode',
      ParentIndexNumber: 1,
      IndexNumber: 1,
      RunTimeTicks: 30_000_000_000,
      Overview: 'First acoustic sweep reveals an anomalous signal beneath Sector 4.',
      ImageTags: { Primary: 'ep-primary-1' },
      MediaSources: [
        {
          Id: 'ep-source-1',
          Container: 'mp4',
          SupportsDirectPlay: true,
          MediaStreams: [
            { Index: 0, Type: 'Video', Width: 1920, Height: 1080, Codec: 'h264' },
            {
              Index: 1,
              Type: 'Audio',
              IsDefault: true,
              Language: 'eng',
              Codec: 'aac',
              DisplayTitle: 'English AAC'
            },
            {
              Index: 2,
              Type: 'Subtitle',
              Codec: 'vtt',
              Language: 'eng',
              DisplayTitle: 'English WebVTT'
            }
          ]
        }
      ],
      UserData: {
        Key: 'ep-1',
        PlaybackPositionTicks: 3_000_000_000,
        PlayedPercentage: 10,
        Played: false
      }
    },
    {
      Id: 'ep-2',
      SeriesId: 'series-1',
      SeriesName: 'Dark Glass',
      Name: 'Echo Chamber',
      Type: 'Episode',
      ParentIndexNumber: 1,
      IndexNumber: 2,
      RunTimeTicks: 31_000_000_000,
      Overview: 'The team follows the sub-bass hum past locked bulkhead doors.',
      ImageTags: { Primary: 'ep-primary-2' },
      UserData: { Key: 'ep-2', Played: false }
    }
  ];

  await page.route(`${MOCK_SERVER_URL}/**`, async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    counts.set(pathname, (counts.get(pathname) ?? 0) + 1);

    if (pathname.includes('/Images/')) {
      const segments = pathname.split('/');
      const itemIdIdx = segments.indexOf('Items');
      const id = itemIdIdx >= 0 ? (segments[itemIdIdx + 1] ?? 'movie-1') : 'movie-1';
      const [c1, c2, accent, label] = ARTWORK_PALETTES[id] ?? [
        '#14202E',
        '#0A0D12',
        '#00A8E1',
        'OBSIDIAN'
      ];
      const isBackdrop = pathname.includes('Backdrop') || pathname.includes('Thumb');
      const svg = createArtworkSvg(
        isBackdrop ? 1600 : 600,
        isBackdrop ? 900 : 900,
        c1,
        c2,
        accent,
        label
      );

      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: svg
      });
      return;
    }

    if (pathname.includes('/Subtitles/')) {
      await route.fulfill({
        status: 200,
        contentType: 'text/vtt',
        body: 'WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nObsidian subtitle check.\n'
      });
      return;
    }

    if (pathname.includes('/Videos/')) {
      await route.fulfill({
        status: 200,
        contentType: 'video/mp4',
        body: readFileSync(path.resolve(import.meta.dirname, 'fixtures/silent-test-video.mp4'))
      });
      return;
    }

    if (pathname === '/System/Info/Public') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          Id: 'mock-srv-id',
          ServerName: 'Obsidian Demo Vault',
          Version: '12.4.0',
          StartupWizardCompleted: true
        })
      });
      return;
    }

    if (pathname === '/Branding/Configuration') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      return;
    }

    if (pathname === '/Users/Public') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ Id: 'user-1', Name: 'Alex', HasPassword: false }])
      });
      return;
    }

    if (pathname === '/QuickConnect/Enabled') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: 'false' });
      return;
    }

    if (pathname === '/QuickConnect/Initiate') {
      await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
      return;
    }

    if (pathname === '/Users/AuthenticateByName') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          AccessToken: 'mock-token-123',
          User: { Id: 'user-1', Name: 'Alex' }
        })
      });
      return;
    }

    if (pathname === '/Users/Me') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Id: 'user-1', Name: 'Alex' })
      });
      return;
    }

    if (pathname === '/UserViews') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          Items: [
            {
              Id: 'lib-movies',
              Name: 'Cinema',
              CollectionType: 'movies',
              ImageTags: { Primary: 'p-1' }
            },
            {
              Id: 'lib-tv',
              Name: 'Series',
              CollectionType: 'tvshows',
              ImageTags: { Primary: 'p-2' }
            }
          ],
          TotalRecordCount: 2
        })
      });
      return;
    }

    if (pathname === '/UserItems/Resume') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Items: [sampleMovies[0]], TotalRecordCount: 1 })
      });
      return;
    }

    if (pathname === '/Shows/NextUp') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Items: [sampleEpisodes[0]], TotalRecordCount: 1 })
      });
      return;
    }

    if (pathname === '/Items/Latest') {
      const types = url.searchParams.get('includeItemTypes') ?? '';
      const payload = types.includes('Series') ? sampleSeries : sampleMovies;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload)
      });
      return;
    }

    if (pathname === '/Items/movie-1' || pathname === '/Users/user-1/Items/movie-1') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sampleMovies[0])
      });
      return;
    }

    if (pathname === '/Items/series-1' || pathname === '/Users/user-1/Items/series-1') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sampleSeries[0])
      });
      return;
    }

    if (pathname.endsWith('/Similar')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Items: [sampleMovies[1]], TotalRecordCount: 1 })
      });
      return;
    }

    if (pathname === '/Shows/series-1/Seasons') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          Items: [{ Id: 'season-1', Name: 'Season 1', Type: 'Season' }],
          TotalRecordCount: 1
        })
      });
      return;
    }

    if (pathname === '/Shows/series-1/Episodes') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Items: sampleEpisodes, TotalRecordCount: 2 })
      });
      return;
    }

    if (pathname.includes('/PlaybackInfo')) {
      const firstMovie = sampleMovies[0] as { MediaSources?: unknown[] } | undefined;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          PlaySessionId: 'play-sess-1',
          MediaSources: firstMovie?.MediaSources ?? []
        })
      });
      return;
    }

    if (pathname.includes('/MediaSegments/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          Items: [
            {
              Id: 'seg-intro-1',
              ItemId: 'movie-1',
              Type: 'Intro',
              StartTicks: 10_000_000,
              EndTicks: 900_000_000
            }
          ]
        })
      });
      return;
    }

    if (pathname === '/Items/Filters') {
      // Simulate real-server network ordering to catch stale-cancellation loops.
      await new Promise((r) => setTimeout(r, 35));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Genres: ['Sci-Fi', 'Thriller', 'Drama', 'Mystery'] })
      });
      return;
    }

    if (pathname === '/Genres') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          Items: [
            { Id: 'g-1', Name: 'Sci-Fi' },
            { Id: 'g-2', Name: 'Mystery' }
          ]
        })
      });
      return;
    }

    if (pathname.startsWith('/DisplayPreferences/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Id: 'obsidian-prefs', Client: 'obsidian', CustomPrefs: {} })
      });
      return;
    }

    if (pathname === '/Items') {
      // Realistic latency ensures request cancellation regressions show up immediately.
      await new Promise((r) => setTimeout(r, 75));
      const types = url.searchParams.get('includeItemTypes') ?? '';
      const ids = url.searchParams.get('ids');
      const genre = url.searchParams.get('genres');
      let list = [...sampleMovies, ...sampleSeries];
      if (ids) {
        const set = new Set(ids.split(','));
        list = list.filter((i) => set.has(i.Id));
      } else if (types === 'Movie') {
        list = sampleMovies;
      } else if (types === 'Series') {
        list = sampleSeries;
      }
      if (genre) {
        list = list.filter((i) => i.Genres?.includes(genre));
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Items: list, TotalRecordCount: list.length })
      });
      return;
    }

    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  return {
    getCount: (pathname: string) => counts.get(pathname) ?? 0,
    resetCounts: () => counts.clear()
  };
}

test('keeps Featured rotation paused after keyboard focus until explicitly resumed', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await installMediaFixture(page);
  await page.route(`${MEDIA_SERVER}/Items/Latest?**`, (route) =>
    fulfillMedia(route, {
      json: [movie, { ...movie, Id: 'second-feature', Name: 'Second Feature' }]
    })
  );
  await page.goto('/');

  const featured = page.getByRole('region', { name: 'Featured media' });
  const info = featured.getByRole('link', { name: 'More info' });
  const pause = featured.getByRole('button', { name: 'Pause featured rotation' });
  const resume = featured.getByRole('button', { name: 'Resume featured rotation' });
  await expect(pause).toBeVisible();
  const firstDestination = (await info.getAttribute('href'))!;
  await page.keyboard.press('Shift');
  await info.focus();
  await page.clock.fastForward(9_200);
  await expect(info).toHaveAttribute('href', firstDestination);
  await expect(info).toBeFocused();

  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.clock.fastForward(9_200);
  await expect(info).toHaveAttribute('href', firstDestination);
  await resume.press('Enter');
  await expect(pause).toBeFocused();
  await page.clock.fastForward(9_200);
  await expect(info).not.toHaveAttribute('href', firstDestination);

  const firstSlide = featured.getByRole('group', { name: 'Featured slides' }).getByRole('button').first();
  await firstSlide.press('Enter');
  await expect(firstSlide).toHaveAttribute('aria-pressed', 'true');
  await expect(info).toHaveAttribute('href', firstDestination);
  await page.clock.fastForward(9_200);
  await expect(info).toHaveAttribute('href', firstDestination);
});

test('live runtime config connects to configured Jellyfin server without errors or horizontal overflow', async ({
  page
}) => {
  test.skip(!process.env.REEL_LIVE_SERVER_URL, 'Opt in and configure a dedicated Jellyfin test server for the live runtime check.');
  const errors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  const runtimeRes = await page.request.get('/api/runtime-config');
  expect(runtimeRes.ok()).toBe(true);
  const runtimeJson = (await runtimeRes.json()) as { defaultServerUrls: string[] };
  expect(runtimeJson.defaultServerUrls.length).toBeGreaterThan(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await expect(page.locator('header')).toContainText(/Jellyfin/i, { timeout: 15_000 });

  await page.setViewportSize({ width: 320, height: 568 });
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(hasOverflow).toBe(false);
  expect(errors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('updates the Featured title and its actions in the same render', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installMediaFixture(page);
  await page.route(`${MEDIA_SERVER}/Items/Latest?**`, (route) =>
    fulfillMedia(route, {
      json: [movie, { ...movie, Id: 'second-feature', Name: 'Second Feature' }]
    })
  );
  await page.goto('/');

  const featured = page.getByRole('region', { name: 'Featured media' });
  const title = featured.getByRole('heading', { level: 1 });
  await expect(title).toHaveText(movie.Name!);
  await featured.evaluate((region, name) => {
    const expected = new Map([[name, 'film'], ['Second Feature', 'second-feature']]);
    const observer = new MutationObserver(() => {
      const currentTitle = region.querySelector('h1')?.textContent ?? '';
      const id = expected.get(currentTitle);
      const info = region.querySelector('a[href^="/item/"]')?.getAttribute('href');
      const play = region.querySelector('a[href^="/watch/"]')?.getAttribute('href');
      const list = region.querySelector('button[aria-label$="My List"]')?.getAttribute('aria-label');
      if (id && (info !== `/item/${id}` || !play?.startsWith(`/watch/${id}`) || !list?.includes(currentTitle))) {
        region.setAttribute('data-test-action-mismatch', currentTitle);
        observer.disconnect();
      }
    });
    observer.observe(region, { subtree: true, childList: true, attributes: true, attributeFilter: ['href', 'aria-label'] });
  }, movie.Name!);

  const next = featured.getByRole('button', { name: 'Show Second Feature' });
  await next.press('Enter');
  await expect(title).toHaveText('Second Feature');
  await expect(featured.getByRole('link', { name: 'More info' })).toHaveAttribute('href', '/item/second-feature');
  await expect(next).toBeFocused();
  expect(await featured.getAttribute('data-test-action-mismatch')).toBeNull();
});

test('full Obsidian E2E: Apple TV login, Movies/Series non-looping loads, Liquid Glass menus, Embla carousel, typography, and viewports', async ({
  page
}) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  const tracker = await installMockJellyfinServer(page);

  // Desktop 1440x900
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: /Obsidian Demo Vault/i })).toBeVisible();

  // Verify Inter & JetBrains Mono web fonts are loaded consistently
  const loadedFonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts)
      .filter((f) => f.status === 'loaded')
      .map((f) => f.family);
  });
  expect(loadedFonts.some((f) => f.includes('Inter'))).toBe(true);

  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'login-desktop.png'), fullPage: false });

  await page.getByRole('button', { name: 'Alex' }).click();
  const arrival = page.locator('[data-reel-login-arrival]');
  const reveal = arrival.waitFor({ state: 'attached' });
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');
  await reveal;
  await expect(arrival).toHaveCount(0);

  await expect(page).toHaveTitle(/Reel/);
  await expect(page.getByRole('link', { name: 'Reel Home' })).toBeVisible();
  await expect(page.locator('[data-slot="reel-ambient-backdrop"]')).toBeVisible();

  const [manifestRes, faviconRes, iconRes, ogRes] = await Promise.all([
    page.request.get('/manifest.webmanifest'),
    page.request.get('/favicon.svg'),
    page.request.get('/icon-192.png'),
    page.request.get('/og-image.png')
  ]);
  expect(manifestRes.status()).toBe(200);
  const manifestJson = (await manifestRes.json()) as { name?: string; short_name?: string };
  expect(manifestJson.name).toBe('Reel');
  expect(manifestJson.short_name).toBe('Reel');
  expect(faviconRes.status()).toBe(200);
  expect(iconRes.status()).toBe(200);
  expect(ogRes.status()).toBe(200);

  await expect(page.getByRole('heading', { name: 'Meridian Protocol', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Continue Watching' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause featured rotation' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Meridian Protocol' }).first()).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'home-desktop.png'), fullPage: false });

  // Verify Embla Carousel scroll interaction & Liquid Glass Account DropdownMenu
  const scrollMoviesRight = page.getByRole('button', {
    name: 'Scroll Recently Added Movies right'
  });
  await expect(scrollMoviesRight).toBeEnabled();
  await scrollMoviesRight.click();

  await page.getByRole('button', { name: 'Account and settings menu' }).click();
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeHidden();

  // My List toggle
  await page
    .getByRole('button', { name: /Add .* to My List/i })
    .first()
    .click();

  // CRITICAL: Movies catalog must resolve cleanly out of "Loading titles..." with zero loop
  tracker.resetCounts();
  await page.goto('/movies');
  await expect(page.getByRole('heading', { name: 'Movies', level: 1 })).toBeVisible();
  await expect(page.getByText('9 titles in your library')).toBeVisible({ timeout: 8_000 });
  await expect(page.getByRole('link', { name: 'Meridian Protocol' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Silver Harbour' }).first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(tracker.getCount('/Items')).toBeLessThanOrEqual(2);
  expect(tracker.getCount('/Items/Filters')).toBeLessThanOrEqual(1);

  // Liquid Glass Filter Popover open + bounds check + Escape dismissal
  await page.getByRole('button', { name: 'Genre' }).click();
  const genreHeading = page.getByText('Filter by genre');
  await expect(genreHeading).toBeVisible();
  const popoverBox = await page.locator('[data-slot="popover-content"]').boundingBox();
  expect(popoverBox).not.toBeNull();
  expect(popoverBox!.y).toBeGreaterThanOrEqual(0);
  expect(popoverBox!.y + popoverBox!.height).toBeLessThanOrEqual(900);
  await page.waitForTimeout(220);
  await page.screenshot({
    path: path.join(VISUAL_DIR, 'movies-dropdown-open.png'),
    fullPage: false
  });
  await page.keyboard.press('Escape');
  await expect(genreHeading).toBeHidden();

  const topRatedControl = page
    .getByRole('radio', { name: 'Top rated' })
    .or(page.getByRole('tab', { name: 'Top rated' }));
  await topRatedControl.click();
  await expect(
    page
      .getByRole('radio', { name: 'Top rated', checked: true })
      .or(page.getByRole('tab', { name: 'Top rated', selected: true }))
  ).toBeVisible();
  await page.waitForTimeout(260);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'movies-desktop.png'), fullPage: false });

  // CRITICAL: Series catalog must also resolve cleanly out of "Loading titles..." with zero loop
  tracker.resetCounts();
  await page.goto('/series');
  await expect(page.getByRole('heading', { name: 'Series', level: 1 })).toBeVisible();
  await expect(page.getByText('1 title in your library')).toBeVisible({ timeout: 8_000 });
  await expect(page.getByRole('link', { name: 'Dark Glass' }).first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(tracker.getCount('/Items')).toBeLessThanOrEqual(2);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'series-desktop.png'), fullPage: false });

  // Details page (Series with Season tabs & Episodes)
  await page.goto('/item/series-1');
  await expect(page.getByRole('heading', { name: 'Dark Glass', level: 1 })).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: 'Episode list' })
      .getByRole('link', { name: 'Resonance', exact: true })
  ).toBeVisible();
  await page.screenshot({ path: path.join(VISUAL_DIR, 'details-desktop.png'), fullPage: false });

  // Search Ctrl+K Command Palette & My List
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/my-list');
  await expect(page.getByRole('heading', { name: 'My List', level: 1 })).toBeVisible();

  // Player + Full-bleed viewport + Aspect Ratio + Settings menu + MediaSegments Skip Intro trigger
  await page.goto('/watch/movie-1');
  await expect(page.getByRole('heading', { name: 'Meridian Protocol', level: 1 })).toBeVisible();
  await expect(page.locator('[data-slot="reel-ambient-backdrop"]')).toBeHidden();
  await expect(page.getByRole('slider', { name: 'Seek timeline' })).toBeVisible();

  const playerDesktopBox = await page.locator('[data-slot="obsidian-player-root"]').boundingBox();
  expect(playerDesktopBox?.width).toBe(1440);
  expect(playerDesktopBox?.height).toBe(900);

  await page.evaluate(() => {
    const video = document.querySelector('video');
    if (video) {
      Object.defineProperty(video, 'currentTime', { value: 15, configurable: true });
      video.dispatchEvent(new Event('timeupdate'));
    }
  });
  await expect(page.getByRole('button', { name: 'Skip intro' })).toBeVisible();

  // Cycle Fit -> Fill -> Fit and verify menu popover
  const aspectBtn = page.getByRole('button', { name: /Aspect ratio mode/i });
  await aspectBtn.click();
  await expect(aspectBtn).toHaveAttribute('aria-label', /Fill/i);
  await aspectBtn.click();
  await aspectBtn.click();
  await expect(aspectBtn).toHaveAttribute('aria-label', /Fit/i);

  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'player-desktop.png'), fullPage: false });

  await page.getByRole('button', { name: 'Audio and subtitle tracks' }).click();
  await expect(page.getByText('Caption size')).toBeVisible();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'player-menu-open.png'), fullPage: false });
  await page.keyboard.press('Escape');
  await expect(page.getByText('Caption size')).toBeHidden();

  // Settings + Liquid Glass fidelity toggle
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await page
    .getByRole('radio', { name: 'Solid dark' })
    .or(page.getByRole('tab', { name: 'Solid dark' }))
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-obsidian-glass', 'reduced');
  await page
    .getByRole('radio', { name: 'High' })
    .or(page.getByRole('tab', { name: 'High' }))
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-obsidian-glass', 'high');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
  await page.waitForTimeout(240);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'settings-desktop.png'), fullPage: false });

  // Ultrawide 2560x1080
  await page.setViewportSize({ width: 2560, height: 1080 });
  await page.goto('/watch/movie-1');
  await expect(page.getByRole('slider', { name: 'Seek timeline' })).toBeVisible();
  const playerUltrawideBox = await page.locator('[data-slot="obsidian-player-root"]').boundingBox();
  expect(playerUltrawideBox?.width).toBe(2560);
  expect(playerUltrawideBox?.height).toBe(1080);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'player-ultrawide.png'), fullPage: false });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Meridian Protocol', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Meridian Protocol' }).first()).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'home-ultrawide.png'), fullPage: false });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    )
  ).toBe(false);

  // Tablet 768x1024
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Meridian Protocol', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Meridian Protocol' }).first()).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'home-tablet.png'), fullPage: false });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    )
  ).toBe(false);

  await page.goto('/item/series-1');
  await expect(page.getByRole('heading', { name: 'Dark Glass', level: 1 })).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'details-tablet.png'), fullPage: false });

  // Reduced motion verification (while still signed in)
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Meridian Protocol', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Meridian Protocol' }).first()).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({
    path: path.join(VISUAL_DIR, 'home-reduced-motion.png'),
    fullPage: false
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Mobile 390x844 & 320px overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Meridian Protocol', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Meridian Protocol' }).first()).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'home-mobile.png'), fullPage: false });

  await page.goto('/watch/movie-1');
  await expect(page.getByRole('slider', { name: 'Seek timeline' })).toBeVisible();
  const playerMobileBox = await page.locator('[data-slot="obsidian-player-root"]').boundingBox();
  expect(playerMobileBox?.width).toBe(390);
  expect(playerMobileBox?.height).toBe(844);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'player-mobile.png'), fullPage: false });

  // Mobile landscape 844x390 full-bleed check
  await page.setViewportSize({ width: 844, height: 390 });
  const playerLandscapeBox = await page.locator('[data-slot="obsidian-player-root"]').boundingBox();
  expect(playerLandscapeBox?.width).toBe(844);
  expect(playerLandscapeBox?.height).toBe(390);
  await page.waitForTimeout(200);
  await page.screenshot({
    path: path.join(VISUAL_DIR, 'player-mobile-landscape.png'),
    fullPage: false
  });
  await page.setViewportSize({ width: 390, height: 844 });

  await page.evaluate(() => window.localStorage.removeItem('obsidian.auth.v1'));
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: /Obsidian Demo Vault/i })).toBeVisible();
  await page.waitForTimeout(260);
  await page.screenshot({ path: path.join(VISUAL_DIR, 'login-mobile.png'), fullPage: false });

  await page.setViewportSize({ width: 320, height: 568 });
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(mobileOverflow).toBe(false);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('holds Featured rotation while hovered and respects explicit pause after leaving', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await installMediaFixture(page);
  await page.route(`${MEDIA_SERVER}/Items/Latest?**`, (route) =>
    fulfillMedia(route, {
      json: [movie, { ...movie, Id: 'second-feature', Name: 'Second Feature' }]
    })
  );
  await page.goto('/');

  const featured = page.getByRole('region', { name: 'Featured media' });
  const info = featured.getByRole('link', { name: 'More info' });
  const pause = featured.getByRole('button', { name: 'Pause featured rotation' });
  const resume = featured.getByRole('button', { name: 'Resume featured rotation' });

  await expect(info).toHaveAttribute('href', '/item/film');
  await info.hover();
  await page.clock.fastForward(9_200);
  await expect(info).toHaveAttribute('href', '/item/film');

  await page.mouse.move(1435, 895);
  await page.clock.fastForward(9_200);
  await expect(info).toHaveAttribute('href', '/item/second-feature');

  await pause.click();
  await expect(resume).toBeVisible();
  await page.mouse.move(1435, 895);
  await page.clock.fastForward(9_200);
  await expect(info).toHaveAttribute('href', '/item/second-feature');
});

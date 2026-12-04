import type { Page, Route } from '@playwright/test';
import type { BaseItemDto, MediaSourceInfo } from '@jellyfin/sdk/lib/generated-client';

export const MEDIA_SERVER = 'https://media-fixture.local';
export const TICKS = 10_000_000;
export function fulfillMedia(route: Route, response: Parameters<Route['fulfill']>[0]) {
  return route.fulfill({
    ...response,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers':
        'Authorization, Content-Type, X-Emby-Authorization, X-Emby-Token',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      ...response?.headers
    }
  });
}
const source = (id: string, name: string): MediaSourceInfo => ({
  Id: id,
  Name: name,
  Container: 'mkv',
  RunTimeTicks: 5400 * TICKS,
  SupportsDirectPlay: true,
  SupportsDirectStream: true,
  SupportsTranscoding: false,
  MediaStreams: [
    { Type: 'Video', Index: 0, Codec: 'hevc', Width: 3840, Height: 2160, VideoRangeType: 'HDR10' },
    {
      Type: 'Audio',
      Index: 1,
      Language: 'eng',
      Codec: 'aac',
      DisplayTitle: 'English 5.1',
      IsDefault: true
    },
    { Type: 'Subtitle', Index: 2, Language: 'slv', Codec: 'srt', DisplayTitle: 'Slovenian' }
  ]
});
const data = (played = false, position = 0) => ({
  Key: 'fixture',
  Played: played,
  IsFavorite: false,
  PlaybackPositionTicks: position
});
const base = {
  Overview:
    'A ferry captain returns to a remote coastal town and discovers a message carried by the winter tide. As the last crossing approaches, two families must decide what they are prepared to leave behind.',
  Genres: ['Drama', 'Mystery'],
  ImageTags: { Primary: 'poster' },
  BackdropImageTags: ['backdrop'],
  ProductionYear: 2025,
  OfficialRating: 'PG-13',
  CommunityRating: 8.2
};
export const movie: BaseItemDto = {
  ...base,
  Id: 'film',
  Name: 'Night Crossing',
  Type: 'Movie' as const,
  RunTimeTicks: 5400 * TICKS,
  UserData: data(false, 600 * TICKS),
  MediaSources: [
    source('theatrical', 'Theatrical version'),
    source('directors-cut', "Director's cut")
  ],
  Studios: [{ Id: 'studio', Name: 'Harbour Pictures' }],
  People: [
    {
      Id: 'actor',
      Name: 'Mara Ellis',
      Type: 'Actor',
      Role: 'The Captain',
      PrimaryImageTag: 'cast'
    },
    { Id: 'director', Name: 'Alex Ward', Type: 'Director' }
  ],
  RemoteTrailers: [{ Url: 'https://example.com/trailer' }],
  Chapters: [
    { Name: 'The last ferry', StartPositionTicks: 0, ImageTag: 'chapter' },
    { Name: 'A message ashore', StartPositionTicks: 1200 * TICKS, ImageTag: 'chapter' }
  ]
};
export const show: BaseItemDto = {
  ...base,
  Id: 'show',
  Name: 'The Quiet Coast',
  Type: 'Series',
  Status: 'Continuing',
  UserData: data()
};
export const seasons: BaseItemDto[] = [
  {
    Id: 'specials',
    Type: 'Season',
    Name: 'Specials',
    IndexNumber: 0,
    SeriesId: 'show',
    SeriesName: 'The Quiet Coast',
    ParentId: 'show'
  },
  {
    Id: 'season-one',
    Type: 'Season',
    Name: 'Season 1',
    IndexNumber: 1,
    SeriesId: 'show',
    SeriesName: 'The Quiet Coast',
    ParentId: 'show',
    Overview: 'A homecoming unsettles a town that has learned to keep its secrets.',
    ProductionYear: 2025,
    BackdropImageTags: ['season'],
    ImageTags: { Primary: 'poster' }
  },
  {
    Id: 'season-two',
    Type: 'Season',
    Name: 'Season 2',
    IndexNumber: 2,
    SeriesId: 'show',
    SeriesName: 'The Quiet Coast',
    ParentId: 'show'
  },
  {
    Id: 'empty-season',
    Type: 'Season',
    Name: 'Season 3',
    IndexNumber: 3,
    SeriesId: 'show',
    SeriesName: 'The Quiet Coast',
    ParentId: 'show'
  }
];
export const episodes: BaseItemDto[] = [
  {
    Id: 'special',
    Name: 'Before the tide',
    ParentId: 'specials',
    SeasonId: 'specials',
    ParentIndexNumber: 0,
    IndexNumber: 1
  },
  {
    Id: 'episode-one',
    Name: 'Homecoming',
    ParentId: 'season-one',
    SeasonId: 'season-one',
    ParentIndexNumber: 1,
    IndexNumber: 1
  },
  {
    Id: 'episode-two',
    Name: 'Homecoming',
    ParentId: 'season-one',
    SeasonId: 'season-one',
    ParentIndexNumber: 1,
    IndexNumber: 2
  },
  {
    Id: 'episode-three',
    Name: 'The crossing',
    ParentId: 'season-two',
    SeasonId: 'season-two',
    ParentIndexNumber: 2,
    IndexNumber: 1,
    IndexNumberEnd: 2
  },
  {
    Id: 'missing-episode',
    Name: 'The lost signal',
    ParentId: 'season-two',
    SeasonId: 'season-two',
    ParentIndexNumber: 2,
    IndexNumber: 3,
    LocationType: 'Virtual' as const,
    IsPlaceHolder: true
  }
].map((item) => ({
  ...item,
  Type: 'Episode' as const,
  SeriesId: 'show',
  SeriesName: 'The Quiet Coast',
  Overview: 'A new arrival at the harbour changes the balance of a fragile community.',
  RunTimeTicks: 2700 * TICKS,
  PremiereDate: '2025-01-12T00:00:00Z',
  ImageTags: { Primary: 'episode' },
  UserData: data(item.Id === 'episode-one', item.Id === 'episode-two' ? 420 * TICKS : 0),
  MediaSources: [source(`source-${item.Id}`, '1080p')]
}));

const artwork = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><defs><linearGradient id="sky" x2="1" y2="1"><stop stop-color="#264252"/><stop offset=".6" stop-color="#597d87"/><stop offset="1" stop-color="#d6c4a4"/></linearGradient></defs><rect width="1600" height="900" fill="url(#sky)"/><circle cx="1190" cy="240" r="94" fill="#ece3d0"/><path d="M0 570L170 420 350 540 640 390 850 590 1180 500 1600 600V900H0Z" fill="#213b44"/><path d="M0 700Q430 560 820 730T1600 650V900H0" fill="#102a36"/><path d="M1010 660H1380L1320 720H1075Z" fill="#080f17"/><path d="M1220 370V665M1225 385L1225 625 1360 625Z" stroke="#10232f" stroke-width="12" fill="#a9a18c"/></svg>`;
export interface MediaFixtureOptions {
  noResume?: boolean;
  noNextUp?: boolean;
  optionalDelay?: number;
  failSeasons?: boolean;
  failFavorite?: boolean;
  failEpisodes?: boolean;
}

export async function installMediaFixture(page: Page, options: MediaFixtureOptions = {}) {
  await page.routeWebSocket('wss://media-fixture.local/**', () => {});
  const counts = new Map<string, number>();
  const writes: Array<{ path: string; body: unknown }> = [];
  const records = new Map<string, BaseItemDto>(
    [
      movie,
      show,
      ...seasons,
      ...episodes,
      { ...movie, Id: 'completed', Name: 'After the Crossing', UserData: data(true, 5000 * TICKS) },
      {
        Id: 'sparse',
        Name: 'Uncatalogued film',
        Type: 'Movie' as const,
        UserData: data(),
        PlayAccess: 'None' as const
      }
    ].map((item) => [item.Id!, structuredClone(item)])
  );
  if (options.noResume)
    for (const item of records.values()) if (item.Type === 'Episode') item.UserData = data();
  await page.addInitScript(
    ({ server }) => {
      localStorage.setItem(
        'obsidian.auth.v1',
        JSON.stringify({
          servers: [
            {
              url: server,
              id: 'fixture-server',
              name: 'Reel Test Library',
              version: '10.11.0',
              publicUsers: [],
              branding: {},
              startupWizardCompleted: true,
              quickConnectEnabled: false
            }
          ],
          activeServerUrl: server,
          sessions: {
            [server]: { accessToken: 'fixture-token', user: { Id: 'fixture-user', Name: 'Test' } }
          }
        })
      );
    },
    { server: MEDIA_SERVER }
  );
  await page.route('**/api/runtime-config', (route) =>
    fulfillMedia(route, { json: { defaultServerUrls: [MEDIA_SERVER], allowServerSelection: true } })
  );
  await page.route('**/api/recommendations**', async (route) => {
    const url = new URL(route.request().url());
    if (
      options.optionalDelay &&
      (url.pathname.includes('/similar/') || url.pathname.includes('/explain/'))
    )
      await new Promise((resolve) => setTimeout(resolve, options.optionalDelay));
    if (url.pathname.includes('/similar/'))
      return fulfillMedia(route, {
        json: {
          items: [
            { item: movie },
            { item: { ...movie, Id: 'related', Name: 'Low Tide' } },
            { item: { ...movie, Id: 'related', Name: 'Low Tide' } },
            {
              item: { ...movie, Id: 'restricted', Name: 'Restricted', PlayAccess: 'None' as const }
            }
          ]
        }
      });
    if (url.pathname.includes('/explain/'))
      return fulfillMedia(route, {
        json: { explanation: { summary: 'A match for your interest in coastal mysteries.' } }
      });
    if (route.request().method() !== 'GET')
      writes.push({ path: url.pathname, body: route.request().postDataJSON() });
    return fulfillMedia(route, {
      json: { shelves: [], preferences: { onboardingSkipped: true }, updated: true }
    });
  });
  await page.route(`${MEDIA_SERVER}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() === 'OPTIONS') return fulfillMedia(route, { status: 204 });
    counts.set(path, (counts.get(path) ?? 0) + 1);
    if (request.method() !== 'GET') writes.push({ path, body: request.postDataJSON() });
    if (path.includes('/Images/'))
      return fulfillMedia(route, { contentType: 'image/svg+xml', body: artwork });
    if (path === '/Users/Me')
      return fulfillMedia(route, { json: { Id: 'fixture-user', Name: 'Test' } });
    if (path.includes('/DisplayPreferences/'))
      return fulfillMedia(route, { json: { CustomPrefs: {} } });
    if (path === '/UserItems/Resume')
      return fulfillMedia(route, {
        json: {
          Items: options.noResume ? [] : [records.get('episode-two')],
          TotalRecordCount: options.noResume ? 0 : 1
        }
      });
    if (path === '/Shows/NextUp')
      return fulfillMedia(route, {
        json: {
          Items: options.noNextUp ? [] : [records.get('episode-three')],
          TotalRecordCount: options.noNextUp ? 0 : 1
        }
      });
    if (path === '/Shows/show/Seasons')
      return fulfillMedia(
        route,
        options.failSeasons
          ? { status: 503, json: { message: 'Unavailable' } }
          : { json: { Items: seasons, TotalRecordCount: seasons.length } }
      );
    if (path === '/Shows/show/Episodes')
      return fulfillMedia(
        route,
        options.failEpisodes
          ? { status: 503, json: {} }
          : {
              json: {
                Items: [...episodes].reverse().map((entry) => records.get(entry.Id!)),
                TotalRecordCount: episodes.length
              }
            }
      );
    if (path.includes('/UserFavoriteItems/') || path.includes('/FavoriteItems/'))
      return fulfillMedia(route, options.failFavorite ? { status: 500, json: {} } : { json: {} });
    if (path.includes('/PlayedItems/')) return fulfillMedia(route, { json: {} });
    if (path.endsWith('/PlaybackInfo'))
      return fulfillMedia(route, {
        json: { PlaySessionId: 'fixture-play', MediaSources: movie.MediaSources }
      });
    if (path.endsWith('/Similar')) return fulfillMedia(route, { json: { Items: [] } });
    const match = path.match(/\/Items\/([^/]+)$/);
    if (match) {
      const item = records.get(match[1]!);
      return fulfillMedia(
        route,
        item ? { json: item } : { status: 404, json: { message: 'Not found' } }
      );
    }
    if (path.includes('/Videos/'))
      return fulfillMedia(route, { status: 200, contentType: 'video/mp4', body: Buffer.alloc(0) });
    return fulfillMedia(route, { json: { Items: [], TotalRecordCount: 0 } });
  });
  return { counts, writes, records };
}

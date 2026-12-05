import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { GET as getSeerrTitleRoute } from '@/app/api/orbit/seerr/title/[mediaType]/[tmdbId]/route';
import { POST as postSeerrRequestRoute } from '@/app/api/orbit/seerr/request/route';
import { clearAuthVerificationCache } from '../ingestion/jellyfin-auth';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { OrbitService } from '../learning/pipeline';
import { OrbitMemoryCache } from '../cache/memory-cache';
import { DEFAULT_RANKING_CONFIG } from '../core/config';
import { runOrbitWorkerPass } from '../workers/scheduler';
import { extractDownloadProgress, mapSeerrAvailability, SeerrClient } from '../seerr/client';
import { decryptSecret, encryptSecret } from '../seerr/crypto';
import type { VerifiedJellyfinUser } from '../core/types';

const tempDirs: string[] = [];

afterEach(() => {
  clearAuthVerificationCache();
  closeOrbitDb();
  vi.unstubAllGlobals();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

interface MockSeerrState {
  requests: Array<{
    id: number;
    status: number;
    type: 'movie' | 'tv';
    tmdbId: number;
    seasons?: number[];
  }>;
  approvalMode: 'auto' | 'pending';
  downloadActiveForTmdb: Set<number>;
  offline: boolean;
  callsMade: number;
}

function makeTestEnv(options?: { withExistingHorizon?: boolean }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-seerr-test-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'orbit.sqlite');
  const db = openOrbitDb(dbPath);
  const repo = new OrbitRepository(db);

  const jfItems: BaseItemDto[] = [
    {
      Id: 'jf-solaris',
      Name: 'Solaris Echo',
      Type: 'Movie',
      Genres: ['Sci-Fi', 'Thriller'],
      Overview: 'Deep space psychological paranoia.',
      ProductionYear: 2024,
      CommunityRating: 8.6,
      ProviderIds: { Tmdb: '5001' },
      DateCreated: new Date().toISOString(),
      UserData: { Key: 'jf-solaris', Played: true, IsFavorite: true }
    },
    ...(options?.withExistingHorizon
      ? [
          {
            Id: 'jf-horizon-imported',
            Name: 'Horizon Nine',
            Type: 'Movie' as const,
            Genres: ['Sci-Fi', 'Mystery'],
            ProductionYear: 2025,
            ProviderIds: { Tmdb: '9901' },
            DateCreated: new Date().toISOString(),
            UserData: { Key: 'jf-horizon-imported', Played: false, IsFavorite: false }
          }
        ]
      : [])
  ];

  const seerrState: MockSeerrState = {
    requests: [],
    approvalMode: 'auto',
    downloadActiveForTmdb: new Set(),
    offline: false,
    callsMade: 0
  };

  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    // Jellyfin endpoints
    if (url.startsWith('https://jf.local')) {
      if (url.includes('IncludeItemTypes=Episode')) {
        return new Response(JSON.stringify({ Items: [], TotalRecordCount: 0 }), { status: 200 });
      }
      if (url.includes('/Items')) {
        return new Response(JSON.stringify({ Items: jfItems, TotalRecordCount: jfItems.length }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }

    // Seerr endpoints
    seerrState.callsMade += 1;
    if (seerrState.offline) {
      return new Response('Seerr offline', { status: 503 });
    }

    const headers = init?.headers as Record<string, string> | undefined;
    const apiKey = headers?.['X-Api-Key'] ?? headers?.['x-api-key'];
    if (apiKey !== 'valid-seerr-secret-key') {
      return new Response(JSON.stringify({ message: 'Forbidden' }), { status: 401 });
    }

    if (url.endsWith('/api/v1/status')) {
      return new Response(JSON.stringify({ version: '2.4.0' }), { status: 200 });
    }
    if (url.includes('/api/v1/user/jellyfin/')) {
      if (url.endsWith('/unmapped-user')) {
        return new Response('Not found', { status: 404 });
      }
      return new Response(JSON.stringify({ id: 42, username: 'alice' }), { status: 200 });
    }
    if (url.includes('/api/v1/user?')) {
      return new Response(JSON.stringify({ results: [{ id: 42, jellyfinUserId: 'admin-1', username: 'alice' }] }), {
        status: 200
      });
    }
    const allDiscoverItems = [
      {
        id: 5001,
        mediaType: 'movie' as const,
        title: 'Solaris Echo',
        genreIds: [878, 53],
        overview: 'Already in Jellyfin (must deduplicate).',
        releaseDate: '2024-01-01',
        voteAverage: 8.6,
        posterPath: '/p5001.jpg'
      },
      {
        id: 9901,
        mediaType: 'movie' as const,
        title: 'Horizon Nine',
        genreIds: [878, 53],
        overview: 'Isolated astronaut uncovers time paradox in orbit.',
        releaseDate: '2025-05-01',
        voteAverage: 8.4,
        posterPath: '/p9901.jpg'
      },
      {
        id: 9902,
        mediaType: 'tv' as const,
        name: 'Signal Archive',
        genreIds: [878, 9648],
        overview: 'Deep space forensic investigation across two timelines.',
        firstAirDate: '2025-09-10',
        voteAverage: 8.2,
        posterPath: '/p9902.jpg'
      },
      {
        id: 9903,
        mediaType: 'movie' as const,
        title: 'Alpine Slapstick',
        genreIds: [35],
        overview: 'Comedy wedding road trip.',
        releaseDate: '2024-03-01',
        voteAverage: 6.1,
        posterPath: '/p9903.jpg'
      }
    ];
    if (url.includes('/api/v1/search?')) {
      return new Response(JSON.stringify({ results: [...allDiscoverItems, { id: 888, mediaType: 'person', name: 'Actor' }] }), { status: 200 });
    }
    if (url.includes('/api/v1/discover/trending')) {
      return new Response(JSON.stringify({ results: allDiscoverItems }), { status: 200 });
    }
    if (url.includes('/api/v1/discover/movies')) {
      return new Response(
        JSON.stringify({ results: allDiscoverItems.filter((i) => i.mediaType === 'movie') }),
        { status: 200 }
      );
    }
    if (url.includes('/api/v1/discover/tv')) {
      return new Response(
        JSON.stringify({ results: allDiscoverItems.filter((i) => i.mediaType === 'tv') }),
        { status: 200 }
      );
    }
    if (url.includes('/recommendations')) {
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    }
    if (/\/api\/v1\/movie\/\d+$/.test(url)) {
      const movieId = Number(url.split('/').pop());
      const req = seerrState.requests.find((r) => r.type === 'movie' && r.tmdbId === movieId);
      const isDl = seerrState.downloadActiveForTmdb.has(movieId);
      return new Response(
        JSON.stringify({
          id: movieId,
          title: movieId === 9901 ? 'Horizon Nine' : `Movie ${movieId}`,
          overview: 'Isolated astronaut uncovers time paradox.',
          releaseDate: '2025-05-01',
          voteAverage: 8.4,
          genres: [{ id: 878, name: 'Sci-Fi' }],
          mediaInfo: req
            ? {
                id: 700 + movieId,
                tmdbId: movieId,
                status: req.status === 1 ? 2 : 3,
                requests: [{ id: req.id, status: req.status }],
                downloadStatus: isDl ? [{ size: 1000, sizeLeft: 250 }] : []
              }
            : undefined
        }),
        { status: 200 }
      );
    }
    if (url.includes('/api/v1/tv/9902')) {
      const reqs = seerrState.requests.filter((r) => r.type === 'tv' && r.tmdbId === 9902);
      return new Response(
        JSON.stringify({
          id: 9902,
          name: 'Signal Archive',
          overview: 'Two-season sci-fi thriller.',
          firstAirDate: '2025-08-01',
          voteAverage: 8.2,
          genres: [{ id: 878, name: 'Sci-Fi' }],
          seasons: [
            { seasonNumber: 1, name: 'Season 1', episodeCount: 8 },
            { seasonNumber: 2, name: 'Season 2', episodeCount: 10 }
          ],
          mediaInfo: reqs.length
            ? {
                id: 701,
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
        }),
        { status: 200 }
      );
    }
    if (url.endsWith('/api/v1/request') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body ?? '{}')) as {
        mediaType: 'movie' | 'tv';
        mediaId: number;
        seasons?: number[];
      };
      const status = seerrState.approvalMode === 'pending' ? 1 : 2;
      const newReq = {
        id: 100 + seerrState.requests.length,
        status,
        type: body.mediaType,
        tmdbId: body.mediaId,
        seasons: body.seasons
      };
      seerrState.requests.push(newReq);
      return new Response(
        JSON.stringify({
          id: newReq.id,
          status,
          type: body.mediaType,
          media: { id: 800, status: status === 1 ? 2 : 3 }
        }),
        { status: 201 }
      );
    }
    if (url.includes('/api/v1/request?')) {
      return new Response(
        JSON.stringify({
          results: seerrState.requests.map((r) => ({
            id: r.id,
            status: r.status,
            type: r.type,
            media: {
              id: 800,
              tmdbId: r.tmdbId,
              status: r.status === 1 ? 2 : 3,
              downloadStatus: seerrState.downloadActiveForTmdb.has(r.tmdbId)
                ? [{ size: 1000, sizeLeft: 500 }]
                : []
            }
          }))
        }),
        { status: 200 }
      );
    }

    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  const service = new OrbitService(repo, new OrbitMemoryCache(), DEFAULT_RANKING_CONFIG, dbPath);
  // Inject mockFetch cleanly onto seerr service via reflection-free helper test override
  const adminUser: VerifiedJellyfinUser = {
    serverUrl: 'https://jf.local',
    serverKey: 'srv-seerr-1',
    serverId: 'srv-seerr-1',
    serverName: 'Home',
    userId: 'admin-1',
    username: 'Alice',
    isAdmin: true,
    policyHash: 'pol-admin'
  };
  const regularUser: VerifiedJellyfinUser = {
    serverUrl: 'https://jf.local',
    serverKey: 'srv-seerr-1',
    serverId: 'srv-seerr-1',
    serverName: 'Home',
    userId: 'user-2',
    username: 'Bob',
    isAdmin: false,
    policyHash: 'pol-bob'
  };
  const unmappedUser: VerifiedJellyfinUser = {
    ...regularUser,
    userId: 'unmapped-user',
    username: 'UnmappedStranger'
  };

  return { dir, dbPath, repo, service, jfItems, seerrState, mockFetch, adminUser, regularUser, unmappedUser };
}

describe('ORBIT x Seerr Integration (Opt-In, Encrypted Secrets, Deduplication, Requests & Policies)', () => {
  it('searches external titles read-only and deduplicates only the current user accessible index', async () => {
    const { service, adminUser, regularUser, unmappedUser, mockFetch, seerrState } = makeTestEnv();
    await expect(service.seerr.search(regularUser, 'Solaris', mockFetch)).rejects.toThrow(/unavailable/i);
    service.seerr.updateAdminConfig(adminUser, { enabled: true, baseUrl: 'http://seerr.local:5055', apiKey: 'valid-seerr-secret-key', externalRecsEnabled: true, allowNonAdminRequests: false });
    await service.getHomeRecommendations(regularUser, 'tok', { forceRefresh: true, fetchImpl: mockFetch });
    const result = await service.seerr.search(regularUser, 'Solaris', mockFetch);
    expect(result.items.some((item) => item.tmdbId === 5001)).toBe(false);
    expect(result.items.some((item) => item.tmdbId === 9901)).toBe(true);
    expect(result.items.some((item) => item.tmdbId === 888)).toBe(false);
    const other = await service.seerr.search(unmappedUser, 'Solaris', mockFetch);
    expect(other.items.some((item) => item.tmdbId === 5001)).toBe(true);
    expect(JSON.stringify(other)).not.toContain('jf-solaris');
    expect(seerrState.requests).toEqual([]);
    expect(service.seerr.getPublicStatus(regularUser).canRequest).toBe(false);
  });
  it('remains disabled by default, makes zero external calls until configured, and never exposes API keys', async () => {
    const { service, adminUser, regularUser, seerrState, mockFetch } = makeTestEnv();

    // Disabled by default
    expect(service.seerr.getPublicStatus(regularUser).enabled).toBe(false);
    const homeDisabled = await service.getHomeRecommendations(regularUser, 'tok', { fetchImpl: mockFetch });
    expect(homeDisabled.seerrEnabled).toBe(false);
    expect(homeDisabled.externalShelves ?? []).toEqual([]);
    expect(seerrState.callsMade).toBe(0);

    // Non-admin blocked from viewing or modifying Seerr admin config
    expect(() => service.seerr.getAdminConfig(regularUser)).toThrow();
    expect(() => service.seerr.updateAdminConfig(regularUser, { enabled: true })).toThrow();

    // Encrypt / decrypt verification & SSRF check
    const cipher = encryptSecret('seerr-top-secret');
    expect(cipher).not.toContain('seerr-top-secret');
    expect(decryptSecret(cipher)).toBe('seerr-top-secret');

    expect(() =>
      service.seerr.updateAdminConfig(adminUser, {
        enabled: true,
        baseUrl: 'http://169.254.169.254/latest',
        apiKey: 'valid-seerr-secret-key'
      })
    ).toThrow();

    // Admin saves config -> returns hasApiKey: true and NEVER leaks plaintext key
    const publicCfg = service.seerr.updateAdminConfig(adminUser, {
      enabled: true,
      baseUrl: 'http://seerr.local:5055',
      apiKey: 'valid-seerr-secret-key',
      externalRecsEnabled: true
    });
    expect(publicCfg.enabled).toBe(true);
    expect(publicCfg.hasApiKey).toBe(true);
    expect(JSON.stringify(publicCfg)).not.toContain('valid-seerr-secret-key');

    const testRes = await service.seerr.testConnection(adminUser, undefined, mockFetch);
    expect(testRes.ok).toBe(true);
    expect(testRes.version).toBe('2.4.0');
  });

  it('deduplicates Jellyfin TMDB titles, ranks external candidates with taste fit, and respects approval/duplicate/download states', async () => {
    const { repo, service, adminUser, regularUser, unmappedUser, seerrState, mockFetch, jfItems } =
      makeTestEnv();

    service.seerr.updateAdminConfig(adminUser, {
      enabled: true,
      baseUrl: 'http://seerr.local:5055',
      apiKey: 'valid-seerr-secret-key',
      externalRecsEnabled: true,
      requestPolicy: 'mapped_user_only'
    });

    // Fetch home -> Solaris Echo (tmdbId 5001) MUST be deduplicated; Horizon Nine (9901) ranked ahead of comedy
    const home = await service.getHomeRecommendations(regularUser, 'tok', {
      forceRefresh: true,
      fetchImpl: mockFetch
    });
    expect(home.seerrEnabled).toBe(true);
    expect(home.externalShelves).toHaveLength(1);
    const extItems = home.externalShelves![0]!.items;
    expect(extItems.some((i) => i.tmdbId === 5001)).toBe(false);
    expect(extItems.some((i) => i.tmdbId === 9901)).toBe(true);
    expect(extItems[0]?.tmdbId).toBe(9901); // Sci-Fi Thriller matches watched Solaris Echo better than Comedy

    // Strict mapped_user_only policy blocks unmapped user cleanly without bypassing Seerr permissions
    await expect(
      service.seerr.requestTitle(unmappedUser, { mediaType: 'movie', tmdbId: 9901 }, mockFetch)
    ).rejects.toThrow(/not mapped/i);

    // Pending approval workflow preserved truthfully
    seerrState.approvalMode = 'pending';
    const movieReq = await service.seerr.requestTitle(
      regularUser,
      { mediaType: 'movie', tmdbId: 9901 },
      mockFetch
    );
    expect(movieReq.pendingApproval).toBe(true);
    expect(movieReq.availability).toBe('pending_approval');

    // Duplicate movie request rejected
    await expect(
      service.seerr.requestTitle(regularUser, { mediaType: 'movie', tmdbId: 9901 }, mockFetch)
    ).rejects.toThrow(/already been requested/i);

    // Downloading state ONLY reported when downloadStatus is non-empty
    const withoutDl = mapSeerrAvailability({
      mediaInfo: { status: 3, downloadStatus: [] }
    });
    expect(withoutDl.state).toBe('requested');
    expect(withoutDl.isDownloading).toBe(false);

    seerrState.requests[0]!.status = 2; // approved
    seerrState.downloadActiveForTmdb.add(9901);
    const dlDetail = await service.seerr.getTitleDetail(regularUser, 'movie', 9901, mockFetch);
    expect(dlDetail.availability).toBe('downloading');
    expect(dlDetail.downloadProgress).toBe(75);

    // TV season request: Season 1 only, rejects duplicate Season 1, allows Season 2 separately
    seerrState.approvalMode = 'auto';
    const tvS1 = await service.seerr.requestTitle(
      regularUser,
      { mediaType: 'tv', tmdbId: 9902, seasons: [1] },
      mockFetch
    );
    expect(tvS1.availability).toBe('requested');
    expect(tvS1.request.seasons).toEqual([1]);

    await expect(
      service.seerr.requestTitle(regularUser, { mediaType: 'tv', tmdbId: 9902, seasons: [1] }, mockFetch)
    ).rejects.toThrow(/already been requested/i);

    const tvS2 = await service.seerr.requestTitle(
      regularUser,
      { mediaType: 'tv', tmdbId: 9902, seasons: [2] },
      mockFetch
    );
    expect(tvS2.request.seasons).toEqual([2]);

    // Availability transition: once Jellyfin imports tmdbId 9901, status flips to Available + jellyfinItemId
    jfItems.push({
      Id: 'jf-horizon-9',
      Name: 'Horizon Nine',
      Type: 'Movie',
      Genres: ['Sci-Fi'],
      ProviderIds: { Tmdb: '9901' },
      DateCreated: new Date().toISOString()
    });
    repo.clearSeerrCache(regularUser.serverKey);
    await service.getHomeRecommendations(regularUser, 'tok', {
      forceRefresh: true,
      fetchImpl: mockFetch
    });
    const detailAfterImport = await service.seerr.getTitleDetail(regularUser, 'movie', 9901, mockFetch);
    expect(detailAfterImport.availability).toBe('available');
    expect(detailAfterImport.jellyfinItemId).toBe('jf-horizon-9');

    // Sync updates persisted request record
    const synced = await service.seerr.syncUserRequests(regularUser, mockFetch);
    expect(synced.find((r) => r.tmdbId === 9901)?.requestStatus).toBe('available');

    // Opt-in auto-request respects disabled default and enforces daily quota when enabled
    const autoOff = await service.seerr.runOptInAutoRequestCheck(
      regularUser,
      [{ mediaType: 'movie', tmdbId: 9903 }],
      mockFetch
    );
    expect(autoOff.skippedReason).toBe('auto_request_disabled');

    service.seerr.updateAdminConfig(adminUser, {
      autoRequestEnabled: true,
      autoRequestQuotaDaily: 1
    });
    const autoOn = await service.seerr.runOptInAutoRequestCheck(
      regularUser,
      [
        { mediaType: 'movie', tmdbId: 9903 },
        { mediaType: 'movie', tmdbId: 9904 }
      ],
      mockFetch
    );
    expect(autoOn.requestedCount).toBe(1);

    // Seerr outage never breaks Jellyfin local ORBIT shelves
    seerrState.offline = true;
    repo.clearSeerrCache(regularUser.serverKey);
    const homeOffline = await service.getHomeRecommendations(regularUser, 'tok', {
      forceRefresh: true,
      fetchImpl: mockFetch
    });
    expect(homeOffline.shelves.length).toBeGreaterThan(0);
    expect(homeOffline.externalShelves ?? []).toEqual([]);
  });

  it('rejects restricted SSRF URLs in testConnection overrides and strips non-HTTP trailer URLs (BH-18)', async () => {
    const { repo, service, adminUser, mockFetch, seerrState } = makeTestEnv();

    await expect(
      service.seerr.testConnection(
        adminUser,
        { baseUrl: 'http://169.254.169.254/latest/meta-data', apiKey: 'valid-seerr-secret-key' },
        mockFetch
      )
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(seerrState.callsMade).toBe(0);

    service.seerr.updateAdminConfig(adminUser, {
      enabled: true,
      baseUrl: 'https://seerr.local',
      apiKey: 'valid-seerr-secret-key'
    });
    repo.saveSeerrCache(
      adminUser.serverKey,
      'detail:movie:777',
      {
        id: 777,
        title: 'XSS Trailer Test',
        relatedVideos: [{ type: 'Trailer', url: 'javascript:alert(1)' }]
      },
      60_000,
      Date.now()
    );

    const detail = await service.seerr.getTitleDetail(adminUser, 'movie', 777, mockFetch);
    expect(detail.trailerUrl).toBeNull();
  });

  it('aborts stalled Seerr response bodies after timeoutMs instead of hanging (BH-29)', async () => {
    const stalledFetch = ((_input: string | URL | Request, init?: RequestInit) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          })
      } as unknown as Response)) as typeof fetch;

    const client = new SeerrClient('https://seerr.local', 'valid-key', stalledFetch);
    await expect(
      (client as unknown as {
        requestJson: (p: string, opts?: { method?: 'POST'; timeoutMs?: number }) => Promise<unknown>;
      }).requestJson('/api/v1/request', { method: 'POST', timeoutMs: 25 })
    ).rejects.toMatchObject({ statusCode: 503 });
  });

  it('guards Seerr download progress math, filters trending person entries, and normalizes hyphenated Jellyfin user IDs (BH-55)', async () => {
    expect(extractDownloadProgress([{ size: 1000 }])).toBe(0);
    expect(extractDownloadProgress([{ size: 1000, sizeLeft: Number.NaN }])).toBe(0);
    expect(extractDownloadProgress([{ size: Number.POSITIVE_INFINITY, sizeLeft: 100 }])).toBe(0);
    expect(
      extractDownloadProgress([
        { size: 1000, sizeLeft: 5000 },
        { size: 1000, sizeLeft: 0 }
      ])
    ).toBe(50);
    expect(
      extractDownloadProgress([
        { size: 1000, sizeLeft: 250 },
        { size: 1000, sizeLeft: 750 }
      ])
    ).toBe(50);

    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/discover/trending')) {
        return new Response(
          JSON.stringify({
            results: [
              { id: 1, mediaType: 'person', name: 'Famous Director' },
              { id: 2, mediaType: 'movie', title: 'Orbital Drift' },
              { id: 3, mediaType: 'tv', name: 'Signal Watch' },
              { id: 4, title: 'Typeless Movie' }
            ]
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v1/user/jellyfin/')) {
        return new Response('Not found', { status: 404 });
      }
      if (url.includes('/api/v1/user?')) {
        return new Response(
          JSON.stringify({
            results: [{ id: 77, jellyfinUserId: 'a1b2c3d4e5f67890abcdef1234567890', username: 'alice' }]
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch;

    const client = new SeerrClient('https://seerr.local', 'valid-key', mockFetch);
    const trending = await client.getTrending(1);
    expect(trending.map((item) => item.id)).toEqual([2, 3, 4]);

    const mapped = await client.findUserByJellyfin('A1B2C3D4-E5F6-7890-ABCD-EF1234567890');
    expect(mapped?.id).toBe(77);
  });

  it('isolates per-user Seerr seed recommendations so one user never inherits another user watch history (BH-74)', async () => {
    const env = makeTestEnv();
    env.service.seerr.updateAdminConfig(env.adminUser, {
      enabled: true,
      baseUrl: 'http://seerr.local:5055',
      apiKey: 'valid-seerr-secret-key',
      externalRecsEnabled: true
    });

    const aliceItems: BaseItemDto[] = [
      ...env.jfItems,
      {
        Id: 'jf-private-seed',
        Name: 'Private Restricted Thriller',
        Type: 'Movie',
        Genres: ['Thriller', 'Mystery'],
        Overview: 'Strictly restricted to Alice.',
        ProductionYear: 2024,
        CommunityRating: 9.1,
        ProviderIds: { Tmdb: '8801' },
        DateCreated: new Date().toISOString(),
        UserData: { Key: 'jf-private-seed', Played: true, IsFavorite: true }
      }
    ];
    const bobItems: BaseItemDto[] = env.jfItems.map((item) => ({
      ...item,
      UserData: { Key: item.Id!, Played: false, IsFavorite: false }
    }));

    const isolatedFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://jf.local')) {
        const headers = init?.headers as Record<string, string> | undefined;
        const token = headers?.['X-Emby-Token'] ?? headers?.['x-emby-token'] ?? '';
        if (url.includes('IncludeItemTypes=Episode')) {
          return new Response(JSON.stringify({ Items: [], TotalRecordCount: 0 }), { status: 200 });
        }
        if (url.includes('/Items')) {
          const items = token === 'tok-alice' ? aliceItems : bobItems;
          return new Response(JSON.stringify({ Items: items, TotalRecordCount: items.length }), { status: 200 });
        }
      }
      if (url.includes('/api/v1/movie/8801/recommendations')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 9950,
                mediaType: 'movie',
                title: 'Dark Secret Sequel',
                genreIds: [53, 9648],
                overview: 'Only suggested via Alice private watched seed.',
                releaseDate: '2025-10-01',
                voteAverage: 9.0,
                posterPath: '/p9950.jpg'
              }
            ]
          }),
          { status: 200 }
        );
      }
      return env.mockFetch(input, init);
    }) as typeof fetch;

    const aliceHome = await env.service.getHomeRecommendations(env.adminUser, 'tok-alice', {
      forceRefresh: true,
      fetchImpl: isolatedFetch
    });
    const aliceExtItems = aliceHome.externalShelves?.flatMap((shelf) => shelf.items) ?? [];
    const aliceSeedRec = aliceExtItems.find((item) => item.tmdbId === 9950);
    expect(aliceSeedRec).toBeDefined();
    expect(aliceSeedRec?.explanation.summary).toContain('Private Restricted Thriller');

    // Now Bob loads Home on the same server while Seerr SQLite caches are warm
    const bobHome = await env.service.getHomeRecommendations(env.regularUser, 'tok-bob', {
      forceRefresh: true,
      fetchImpl: isolatedFetch
    });
    const bobExtItems = bobHome.externalShelves?.flatMap((shelf) => shelf.items) ?? [];
    expect(bobExtItems.length).toBeGreaterThan(0);
    expect(bobExtItems.some((item) => item.tmdbId === 9950)).toBe(false);
    expect(
      bobExtItems.some((item) => item.explanation.summary.includes('Private Restricted Thriller'))
    ).toBe(false);
  });

  it('prevents stored Seerr API key exfiltration across server URL overrides and clears secret on URL change (BH-75)', async () => {
    const { service, adminUser, mockFetch } = makeTestEnv();
    service.seerr.updateAdminConfig(adminUser, {
      enabled: true,
      baseUrl: 'http://seerr.local:5055',
      apiKey: 'valid-seerr-secret-key'
    });

    const spyCalls: Array<{ url: string; apiKey: string | undefined }> = [];
    const spyFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = init?.headers as Record<string, string> | undefined;
      spyCalls.push({ url, apiKey: headers?.['X-Api-Key'] ?? headers?.['x-api-key'] });
      return mockFetch(input, init);
    }) as typeof fetch;

    // 1. Testing a different URL without supplying an explicit API key must fail cleanly with zero calls
    await expect(
      service.seerr.testConnection(
        adminUser,
        { baseUrl: 'http://attacker.example:5055' },
        spyFetch
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/Enter an API key to test a different Seerr server URL/i)
    });
    expect(spyCalls).toHaveLength(0);

    // 2. Testing the same normalized saved URL still uses the stored encrypted key cleanly
    const sameUrlRes = await service.seerr.testConnection(
      adminUser,
      { baseUrl: 'http://seerr.local:5055/' },
      spyFetch
    );
    expect(sameUrlRes.ok).toBe(true);
    expect(spyCalls).toHaveLength(1);
    expect(spyCalls[0]?.apiKey).toBe('valid-seerr-secret-key');

    // 3. Updating baseUrl while enabled without entering a new key must reject and keep saved URL/key intact
    expect(() =>
      service.seerr.updateAdminConfig(adminUser, {
        baseUrl: 'http://attacker.example:5055'
      })
    ).toThrow(/requires entering an API key/i);
    const preserved = service.seerr.getAdminConfig(adminUser);
    expect(preserved.baseUrl).toBe('http://seerr.local:5055');
    expect(preserved.hasApiKey).toBe(true);

    // 4. Switching baseUrl while disabled wipes the prior server's encrypted API key
    const wiped = service.seerr.updateAdminConfig(adminUser, {
      enabled: false,
      baseUrl: 'http://new-seerr.local:5055'
    });
    expect(wiped.enabled).toBe(false);
    expect(wiped.baseUrl).toBe('http://new-seerr.local:5055');
    expect(wiped.hasApiKey).toBe(false);
  });

  it('BH-79: blocks TVDB-matched duplicate TV requests, clears revoked jellyfinItemId & updates downloadProgress in syncUserRequests, and enforces strict Seerr route input validation', async () => {
    const env = makeTestEnv();
    env.jfItems.push({
      Id: 'jf-tvdb-show',
      Name: 'TVDB Only Show',
      Type: 'Series',
      Genres: ['Drama'],
      ProviderIds: { Tvdb: '777001' },
      DateCreated: new Date().toISOString()
    });

    env.service.seerr.updateAdminConfig(env.adminUser, {
      enabled: true,
      baseUrl: 'http://seerr.local:5055',
      apiKey: 'valid-seerr-secret-key',
      externalRecsEnabled: true,
      allowNonAdminRequests: true
    });

    await env.service.getHomeRecommendations(env.regularUser, 'tok-bob', {
      forceRefresh: true,
      fetchImpl: env.mockFetch
    });

    let createCalls = 0;
    const tvdbFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/search?')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 9955,
                mediaType: 'tv',
                name: 'TVDB Only Show',
                mediaInfo: { tvdbId: 777001 }
              },
              {
                id: 9956,
                mediaType: 'tv',
                name: 'Brand New Show'
              }
            ]
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v1/tv/9955')) {
        return new Response(
          JSON.stringify({
            id: 9955,
            name: 'TVDB Only Show',
            externalIds: { tvdbId: 777001 },
            seasons: [{ seasonNumber: 1, name: 'Season 1' }]
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v1/request') && init?.method === 'POST') {
        createCalls += 1;
      }
      return env.mockFetch(input, init);
    }) as typeof fetch;

    const searchRes = await env.service.seerr.search(env.regularUser, 'Show', tvdbFetch);
    expect(searchRes.items.some((item) => item.tmdbId === 9955)).toBe(false);
    expect(searchRes.items.some((item) => item.tmdbId === 9956)).toBe(true);

    await expect(
      env.service.seerr.requestTitle(env.regularUser, { mediaType: 'tv', tmdbId: 9955, seasons: [1] }, tvdbFetch)
    ).rejects.toMatchObject({
      statusCode: 409,
      extra: expect.objectContaining({ alreadyAvailable: true, jellyfinItemId: 'jf-tvdb-show' })
    });
    expect(createCalls).toBe(0);

    // syncUserRequests clears stale jellyfinItemId when removed/revoked from catalog and syncs downloadProgress
    env.repo.upsertSeerrRequest({
      serverKey: env.regularUser.serverKey,
      userId: env.regularUser.userId,
      mediaType: 'movie',
      tmdbId: 8801,
      seasonsKey: 'movie',
      seerrRequestId: 501,
      seerrMediaId: 601,
      title: 'Revoked Film',
      seasons: [],
      requestStatus: 'available',
      mediaStatus: 5,
      isDownloading: false,
      downloadProgress: null,
      jellyfinItemId: 'jf-removed',
      isAutoRequested: false,
      requestedAt: Date.now() - 10_000,
      updatedAt: Date.now() - 10_000
    });
    env.repo.upsertSeerrRequest({
      serverKey: env.regularUser.serverKey,
      userId: env.regularUser.userId,
      mediaType: 'movie',
      tmdbId: 8802,
      seasonsKey: 'movie',
      seerrRequestId: 502,
      seerrMediaId: 602,
      title: 'Active Download',
      seasons: [],
      requestStatus: 'approved',
      mediaStatus: 3,
      isDownloading: false,
      downloadProgress: null,
      jellyfinItemId: null,
      isAutoRequested: false,
      requestedAt: Date.now() - 10_000,
      updatedAt: Date.now() - 10_000
    });

    const syncFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/request?')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 502,
                status: 2,
                media: { status: 3, downloadStatus: [{ size: 1000, sizeLeft: 250 }] }
              }
            ]
          }),
          { status: 200 }
        );
      }
      return env.mockFetch(input, init);
    }) as typeof fetch;

    const synced = await env.service.seerr.syncUserRequests(env.regularUser, syncFetch);
    const revokedRec = synced.find((r) => r.tmdbId === 8801);
    const downloadingRec = synced.find((r) => r.tmdbId === 8802);
    expect(revokedRec?.jellyfinItemId).toBeNull();
    expect(revokedRec?.requestStatus).toBe('approved');
    expect(downloadingRec?.isDownloading).toBe(true);
    expect(downloadingRec?.downloadProgress).toBe(75);

    // Route-level strict tmdbId and seasons validation
    for (const badId of ['550abc', '0', '12.3']) {
      const res = await getSeerrTitleRoute(
        new NextRequest(`https://reel.example.test/api/orbit/seerr/title/movie/${badId}`),
        { params: Promise.resolve({ mediaType: 'movie', tmdbId: badId }) }
      );
      expect(res.status, badId).toBe(400);
    }

    vi.stubGlobal('fetch', (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/Users/Me')) {
        return Response.json({ Id: 'user-2', Name: 'Bob', Policy: { IsAdministrator: false } });
      }
      if (url.endsWith('/System/Info/Public')) {
        return Response.json({ Id: 'srv-seerr-1', ServerName: 'Home' });
      }
      return env.mockFetch(input, init);
    }) as typeof fetch);
    for (const badBody of [
      { mediaType: 'movie', tmdbId: 550.5 },
      { mediaType: 'movie', tmdbId: '550abc' },
      { mediaType: 'tv', tmdbId: 1399, seasons: 'all' },
      { mediaType: 'tv', tmdbId: 1399, seasons: [1.5] }
    ]) {
      const res = await postSeerrRequestRoute(
        new NextRequest('https://reel.example.test/api/orbit/seerr/request', {
          method: 'POST',
          headers: {
            'X-Obsidian-Server': 'https://jf.local',
            Authorization: 'Bearer tok-valid',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(badBody)
        })
      );
      expect(res.status, JSON.stringify(badBody)).toBe(400);
    }
  });

  it('BH-82: worker pass forwards dbPathHint for Seerr decryption and isolates per-user Seerr sync failures', async () => {
    const env = makeTestEnv();

    // Save Seerr API key encrypted into env.dbPath directory (custom db path, not global env ORBIT_DB_PATH).
    env.service.seerr.updateAdminConfig(env.adminUser, {
      enabled: true,
      baseUrl: 'http://seerr.local:5055',
      apiKey: 'valid-seerr-secret-key',
      allowNonAdminRequests: true
    });

    const now = Date.now();
    for (const userId of ['user-fail', 'user-ok']) {
      env.repo.upsertSyncState({
        serverKey: env.adminUser.serverKey,
        userId,
        lastSyncAt: now,
        lastFullSyncAt: now,
        lastWorkerRunAt: null,
        policyHash: `hash-${userId}`,
        itemCount: 1,
        status: 'ready',
        lastError: null
      });
    }

    env.repo.upsertSeerrRequest({
      serverKey: env.adminUser.serverKey,
      userId: 'user-fail',
      mediaType: 'movie',
      tmdbId: 9101,
      seasonsKey: 'movie',
      seerrRequestId: 601,
      seerrMediaId: 701,
      title: 'Failing User Movie',
      seasons: [],
      requestStatus: 'pending_approval',
      mediaStatus: 2,
      isDownloading: false,
      downloadProgress: null,
      jellyfinItemId: null,
      isAutoRequested: false,
      requestedAt: now,
      updatedAt: now
    });
    env.repo.upsertSeerrRequest({
      serverKey: env.adminUser.serverKey,
      userId: 'user-ok',
      mediaType: 'movie',
      tmdbId: 9102,
      seasonsKey: 'movie',
      seerrRequestId: 602,
      seerrMediaId: 702,
      title: 'Healthy User Movie',
      seasons: [],
      requestStatus: 'pending_approval',
      mediaStatus: 2,
      isDownloading: false,
      downloadProgress: null,
      jellyfinItemId: null,
      isAutoRequested: false,
      requestedAt: now,
      updatedAt: now
    });

    const origGetAccessible = env.repo.getAccessibleExternalIdIndex.bind(env.repo);
    vi.spyOn(env.repo, 'getAccessibleExternalIdIndex').mockImplementation((sk, uid) => {
      if (uid === 'user-fail') {
        throw new Error('corrupt user index');
      }
      return origGetAccessible(sk, uid);
    });

    const workerFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/v1/request?')) {
        const headers = init?.headers as Record<string, string> | undefined;
        const apiKey = headers?.['X-Api-Key'] ?? headers?.['x-api-key'];
        if (apiKey !== 'valid-seerr-secret-key') {
          return new Response(JSON.stringify({ message: 'Forbidden' }), { status: 401 });
        }
        return Response.json({
          results: [{ id: 602, status: 2, media: { status: 5 } }]
        });
      }
      return env.mockFetch(input, init);
    }) as typeof fetch;

    const report = await runOrbitWorkerPass(env.repo, undefined, {
      dbPathHint: env.dbPath,
      fetchImpl: workerFetch
    });

    expect(report.usersProcessed).toBe(2);
    expect(report.errors.some((e) => e.includes('seerr:user-fail: corrupt user index'))).toBe(true);
    const updatedOk = env.repo
      .getSeerrRequestsForUser(env.adminUser.serverKey, 'user-ok')
      .find((r) => r.tmdbId === 9102);
    expect(updatedOk?.mediaStatus).toBe(5);
    expect(updatedOk?.requestStatus).toBe('approved');
  });
});

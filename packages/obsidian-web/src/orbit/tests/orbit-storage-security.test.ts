import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { OrbitService } from '../learning/pipeline';
import { OrbitMemoryCache } from '../cache/memory-cache';
import {
  clearAuthVerificationCache,
  extractAuthCredentials,
  verifyJellyfinRequestAuth
} from '../ingestion/jellyfin-auth';
import { parseAndValidateEvents } from '../ingestion/events';
import { normalizeServerUrl, isValidMediaId } from '../core/utilities';
import { runOrbitWorkerPass } from '../workers/scheduler';
import type { VerifiedJellyfinUser } from '../core/types';

const tempDirs: string[] = [];

function createTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-sec-test-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'orbit.sqlite');
  const db = openOrbitDb(dbPath);
  const repo = new OrbitRepository(db);
  return { dbPath, repo };
}

function makeMockJellyfinFetch(userCatalogs: Record<string, { user: Record<string, unknown>; items: BaseItemDto[] }>) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const token =
      init?.headers && !Array.isArray(init.headers) && 'X-Emby-Token' in init.headers
        ? String((init.headers as Record<string, string>)['X-Emby-Token'])
        : '';

    const record = userCatalogs[token];
    if (url.endsWith('/System/Info/Public')) {
      return new Response(JSON.stringify({ Id: 'server-test-1', ServerName: 'Test Vault' }), { status: 200 });
    }
    if (!record) {
      return new Response('Unauthorized', { status: 401 });
    }
    if (url.endsWith('/Users/Me')) {
      return new Response(JSON.stringify(record.user), { status: 200 });
    }
    if (url.includes('/Items')) {
      const parsed = new URL(url);
      if (parsed.searchParams.get('IncludeItemTypes') === 'Episode') {
        return new Response(JSON.stringify({ Items: [], TotalRecordCount: 0 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ Items: record.items, TotalRecordCount: record.items.length }),
        { status: 200 }
      );
    }
    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;
}

afterEach(() => {
  closeOrbitDb();
  clearAuthVerificationCache();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ORBIT SQLite storage, authentication, privacy, multi-user isolation & worker execution', () => {
  const aliceCatalog: BaseItemDto[] = [
    {
      Id: 'shared-1',
      Name: 'Orbital Drift',
      Type: 'Movie',
      Genres: ['Sci-Fi', 'Thriller'],
      Overview: 'Time paradox and isolation aboard a research station.',
      ProductionYear: 2024,
      CommunityRating: 8.3,
      DateCreated: new Date().toISOString(),
      UserData: { Key: 'shared-1', Played: true, IsFavorite: true }
    },
    {
      Id: 'shared-2',
      Name: 'Quantum Horizon',
      Type: 'Movie',
      Genres: ['Sci-Fi', 'Mystery'],
      Overview: 'Time paradox in deep space leads to political intrigue.',
      ProductionYear: 2025,
      CommunityRating: 8.1,
      DateCreated: new Date().toISOString()
    },
    {
      Id: 'shared-3',
      Name: 'Hidden Signal',
      Type: 'Movie',
      Genres: ['Sci-Fi'],
      Overview: 'Astronaut trapped in orbit sends a coded distress beacon.',
      ProductionYear: 2023,
      CommunityRating: 7.8,
      DateCreated: new Date().toISOString()
    },
    {
      Id: 'alice-secret-1',
      Name: 'Restricted Archive Film',
      Type: 'Movie',
      Genres: ['Sci-Fi', 'Thriller'],
      Overview: 'Restricted title only accessible to Alice.',
      ProductionYear: 2025,
      CommunityRating: 9.0,
      DateCreated: new Date().toISOString()
    }
  ];

  const bobCatalog = aliceCatalog
    .filter((i) => i.Id !== 'alice-secret-1')
    .map((i) => ({ ...i, UserData: { Key: i.Id!, Played: false, IsFavorite: false } }));

  const mockFetch = makeMockJellyfinFetch({
    'token-alice': {
      user: { Id: 'alice-id', Name: 'Alice', Policy: { IsAdministrator: true, EnableAllFolders: true } },
      items: aliceCatalog
    },
    'token-bob': {
      user: {
        Id: 'bob-id',
        Name: 'Bob',
        Policy: { IsAdministrator: false, EnableAllFolders: false, EnabledFolders: ['public-lib'] }
      },
      items: bobCatalog
    }
  });

  const aliceUser: VerifiedJellyfinUser = {
    serverUrl: 'https://vault.example.test',
    serverKey: 'srv-hash-1',
    serverId: 'server-test-1',
    serverName: 'Test Vault',
    userId: 'alice-id',
    username: 'Alice',
    isAdmin: true,
    policyHash: 'alice-pol'
  };

  const bobUser: VerifiedJellyfinUser = {
    serverUrl: 'https://vault.example.test',
    serverKey: 'srv-hash-1',
    serverId: 'server-test-1',
    serverName: 'Test Vault',
    userId: 'bob-id',
    username: 'Bob',
    isAdmin: false,
    policyHash: 'bob-pol'
  };

  it('rejects spoofing, SSRF metadata hosts, invalid media IDs & unauthenticated tokens', async () => {
    expect(normalizeServerUrl('http://169.254.169.254/latest/meta-data')).toBeNull();
    expect(normalizeServerUrl('ftp://nas.local')).toBeNull();
    expect(isValidMediaId('movie-123_abc')).toBe(true);
    expect(isValidMediaId('../etc/passwd')).toBe(false);

    const badReq = new Request('http://localhost/api/recommendations', {
      headers: {
        'X-Obsidian-Server': 'https://vault.example.test',
        Authorization: 'Bearer invalid-token'
      }
    });
    await expect(verifyJellyfinRequestAuth(badReq, mockFetch)).rejects.toThrow();

    const goodReq = new Request('http://localhost/api/recommendations', {
      headers: {
        'X-Obsidian-Server': 'https://vault.example.test',
        Authorization: 'Bearer token-bob'
      }
    });
    const auth = await verifyJellyfinRequestAuth(goodReq, mockFetch);
    expect(auth.user.userId).toBe('bob-id');
  });

  it('strictly isolates User A vs User B permissions, blocks restricted IDs & updates cleanly on Not Interested + Reset + Delete', async () => {
    const { repo } = createTempRepo();
    const service = new OrbitService(repo, new OrbitMemoryCache());

    // 1. Sync & fetch home for Alice (who has access to alice-secret-1)
    const aliceHome = await service.getHomeRecommendations(aliceUser, 'token-alice', {
      fetchImpl: mockFetch
    });
    expect(aliceHome.shelves.length).toBeGreaterThan(0);

    // 2. Fetch home & similar for Bob (who must NEVER see alice-secret-1)
    const bobHome = await service.getHomeRecommendations(bobUser, 'token-bob', {
      fetchImpl: mockFetch
    });
    const bobAllIds = bobHome.shelves.flatMap((s) => s.items.map((i) => i.item.Id));
    expect(bobAllIds).not.toContain('alice-secret-1');

    // Accessing similar or explanation for restricted title as Bob must throw 404/403
    await expect(
      service.getSimilarRecommendations(bobUser, 'token-bob', 'alice-secret-1', 10, mockFetch)
    ).rejects.toThrow();
    await expect(
      service.explainRecommendation(bobUser, 'token-bob', 'alice-secret-1', mockFetch)
    ).rejects.toThrow();

    // 3. Feedback exclusion removes item immediately even from warm cache
    await service.submitFeedback(bobUser, 'token-bob', {
      itemId: 'shared-2',
      feedbackType: 'not_interested'
    }, mockFetch);

    const bobAfterNotInterested = await service.getHomeRecommendations(bobUser, 'token-bob', {
      fetchImpl: mockFetch
    });
    const bobIdsAfter = bobAfterNotInterested.shelves.flatMap((s) => s.items.map((i) => i.item.Id));
    expect(bobIdsAfter).not.toContain('shared-2');

    // 4. Event deduplication + privacy tracking toggle + worker run + reset + history wipe
    const validated = parseAndValidateEvents([
      { eventId: 'ev-dup-1', sessionId: 's1', eventType: 'details_open', itemId: 'shared-1' },
      { eventId: 'ev-dup-1', sessionId: 's1', eventType: 'details_open', itemId: 'shared-1' }
    ]);
    const ingestRes = service.ingestEvents(bobUser, validated);
    expect(ingestRes.accepted).toBe(1);
    expect(ingestRes.deduplicated).toBe(1);

    // Disabling detailed tracking drops passive click events
    service.updatePreferences(bobUser, { detailedTrackingEnabled: false });
    const dropped = service.ingestEvents(
      bobUser,
      parseAndValidateEvents([{ sessionId: 's1', eventType: 'click', itemId: 'shared-1' }])
    );
    expect(dropped.droppedByPrivacy).toBe(1);

    // Worker pass runs cleanly across synced users
    const workerReport = await runOrbitWorkerPass(repo, service.memoryCache);
    expect(workerReport.usersProcessed).toBe(2);
    expect(workerReport.errors).toEqual([]);

    // Reset profile restores cold-start tier & clears feedback; Delete erases events
    service.resetUserProfile(bobUser);
    expect(repo.getUserFeedback(bobUser.serverKey, bobUser.userId)).toHaveLength(0);
    service.deleteUserHistory(bobUser);
    expect(repo.getUserEvents(bobUser.serverKey, bobUser.userId)).toHaveLength(0);
  });

  it('blocks extended cloud metadata SSRF vectors and header-injectable tokens while allowing LAN/local hosts (BH-12)', () => {
    const blockedUrls = [
      'http://169.254.169.254',
      'http://169.254.169.254.',
      'http://169.254.170.2',
      'http://100.100.100.200',
      'http://[::ffff:169.254.169.254]',
      'http://[::ffff:a9fe:a9fe]',
      'http://[fd00:ec2::254]',
      'http://[fe80::1]',
      'http://metadata.google.internal.',
      'http://metadata.goog',
      'http://0.0.0.0:8096'
    ];
    for (const url of blockedUrls) {
      expect(normalizeServerUrl(url), `expected ${url} to be blocked`).toBeNull();
    }

    expect(normalizeServerUrl('http://127.0.0.1:8096/')).toBe('http://127.0.0.1:8096');
    expect(normalizeServerUrl('https://192.168.1.50:8920')).toBe('https://192.168.1.50:8920');

    const badTokenReq = new Request('http://localhost/api/recommendations', {
      headers: {
        'X-Obsidian-Server': 'https://192.168.1.50:8920',
        'X-Obsidian-Token': 'abc"123'
      }
    });
    expect(() => extractAuthCredentials(badTokenReq)).toThrow();

    const spaceTokenReq = new Request('http://localhost/api/recommendations', {
      headers: {
        'X-Obsidian-Server': 'https://192.168.1.50:8920',
        'X-Obsidian-Token': 'abc 123'
      }
    });
    expect(() => extractAuthCredentials(spaceTokenReq)).toThrow();

    const syntheticNewlineReq = {
      headers: {
        get: (name: string) =>
          name.toLowerCase() === 'x-obsidian-server'
            ? 'https://192.168.1.50:8920'
            : name.toLowerCase() === 'x-obsidian-token'
              ? 'abc\ndef'
              : null
      }
    } as unknown as Request;
    expect(() => extractAuthCredentials(syntheticNewlineReq)).toThrow();
  });

  it('fails closed on policy revocation during Jellyfin outage and isolates preferredMediaTypes session filters (BH-74)', async () => {
    const fullItems: BaseItemDto[] = [
      ...aliceCatalog,
      {
        Id: 'series-1',
        Name: 'Deep Relay',
        Type: 'Series',
        Genres: ['Sci-Fi', 'Drama'],
        Overview: 'Long-range communications station investigates anomalies.',
        ProductionYear: 2024,
        CommunityRating: 8.4,
        DateCreated: new Date().toISOString(),
        UserData: { Key: 'series-1', Played: true, IsFavorite: true }
      }
    ];
    const restrictedItems = fullItems.filter((item) => item.Id !== 'alice-secret-1');
    let serveRestricted = false;
    let simulateOutage = false;

    const dynamicFetch = makeMockJellyfinFetch({
      'token-dyn': {
        user: { Id: 'alice-id', Name: 'Alice', Policy: { IsAdministrator: false, EnableAllFolders: false } },
        items: fullItems
      }
    });

    const controlledFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/Items') && simulateOutage) {
        return new Response('Jellyfin temporarily unavailable', { status: 500 });
      }
      if (url.includes('/Items')) {
        const parsed = new URL(url);
        if (parsed.searchParams.get('IncludeItemTypes') === 'Episode') {
          return new Response(JSON.stringify({ Items: [], TotalRecordCount: 0 }), { status: 200 });
        }
        const payload = serveRestricted ? restrictedItems : fullItems;
        return new Response(JSON.stringify({ Items: payload, TotalRecordCount: payload.length }), { status: 200 });
      }
      return dynamicFetch(input, init);
    }) as typeof fetch;

    const { repo } = createTempRepo();
    const service = new OrbitService(repo, new OrbitMemoryCache());

    // 1. preferredMediaTypes boost on a cold cache must NOT poison the default unfiltered home cache
    const moviesBoosted = await service.getHomeRecommendations(aliceUser, 'token-dyn', {
      sessionContext: { preferredMediaTypes: ['Movie'] },
      fetchImpl: controlledFetch
    });
    expect(moviesBoosted.cacheHit).toBe(false);
    expect(moviesBoosted.shelves.length).toBeGreaterThan(0);
    expect(repo.getRecommendationCache(aliceUser.serverKey, aliceUser.userId, 'home_default')).toBeNull();
    expect(service.memoryCache.get(aliceUser.serverKey, aliceUser.userId, 'home_default')).toBeNull();

    // Next unfiltered request must still compute default unfiltered shelves rather than hitting session cache
    const unfiltered = await service.getHomeRecommendations(aliceUser, 'token-dyn', {
      fetchImpl: controlledFetch
    });
    expect(unfiltered.cacheHit).toBe(false);
    const unfilteredIds = unfiltered.shelves.flatMap((s) => s.items.map((entry) => entry.item.Id));
    expect(unfilteredIds).toContain('series-1');
    expect(unfilteredIds).toContain('alice-secret-1');

    // Warm default cache should now hit for unfiltered calls, but bypass when preferredMediaTypes is provided
    const warmHit = await service.getHomeRecommendations(aliceUser, 'token-dyn', {
      fetchImpl: controlledFetch
    });
    expect(warmHit.cacheHit).toBe(true);

    const seriesBoosted = await service.getHomeRecommendations(aliceUser, 'token-dyn', {
      sessionContext: { preferredMediaTypes: ['Series'] },
      fetchImpl: controlledFetch
    });
    expect(seriesBoosted.cacheHit).toBe(false);
    expect(seriesBoosted.shelves.length).toBeGreaterThan(0);

    // 2. When admin restricts policyHash, SWR fast-path must bypass warm cache & enforce updated Jellyfin access
    serveRestricted = true;
    const restrictedUser: VerifiedJellyfinUser = {
      ...aliceUser,
      policyHash: 'alice-pol-restricted'
    };
    const afterRestriction = await service.getHomeRecommendations(restrictedUser, 'token-dyn', {
      fetchImpl: controlledFetch
    });
    expect(afterRestriction.cacheHit).toBe(false);
    const restrictedIds = afterRestriction.shelves.flatMap((s) => s.items.map((entry) => entry.item.Id));
    expect(restrictedIds).not.toContain('alice-secret-1');

    // 3. When policy changes again while Jellyfin sync is failing, fail closed instead of returning stale snapshot
    simulateOutage = true;
    const strictKidsUser: VerifiedJellyfinUser = {
      ...aliceUser,
      policyHash: 'alice-pol-strict-kids'
    };
    const degradedHome = await service.getHomeRecommendations(strictKidsUser, 'token-dyn', {
      fetchImpl: controlledFetch
    });
    expect(degradedHome.shelves).toEqual([]);
    expect(degradedHome.fallbackReason).toBe('policy_sync_unavailable');

    await expect(
      service.getSimilarRecommendations(strictKidsUser, 'token-dyn', 'shared-1', 10, controlledFetch)
    ).rejects.toMatchObject({ statusCode: 503 });
    await expect(
      service.explainRecommendation(strictKidsUser, 'token-dyn', 'shared-1', controlledFetch)
    ).rejects.toMatchObject({ statusCode: 503 });
    await expect(
      service.submitFeedback(
        strictKidsUser,
        'token-dyn',
        { itemId: 'shared-1', feedbackType: 'like' },
        controlledFetch
      )
    ).rejects.toMatchObject({ statusCode: 503 });
  });

  it('blocks IPv6-mapped, IPv4-compatible, NAT64 metadata & 0.0.0.0/8 SSRF bypasses while keeping homelab hosts (BH-77)', () => {
    const blockedUrls = [
      'http://0.0.0.0:8096',
      'http://0.1.2.3:8096',
      'http://[::ffff:0.0.0.0]:8096',
      'http://[::ffff:0:0]:8096',
      'http://[::ffff:0.0.0.1]:8096',
      'http://[::169.254.169.254]/latest/meta-data',
      'http://[::ffff:169.254.169.254]/latest/meta-data',
      'http://[::ffff:a9fe:a9fe]/latest/meta-data',
      'http://[::ffff:0:169.254.169.254]/latest/meta-data',
      'http://[64:ff9b::169.254.169.254]/latest/meta-data',
      'http://[64:ff9b:1::169.254.169.254]/latest/meta-data',
      'http://[::100.100.100.200]/latest/meta-data',
      'http://[64:ff9b::100.100.100.200]/latest/meta-data',
      'http://[fe80::1]:8096',
      'http://[fd00:ec2::254]/latest/meta-data'
    ];

    for (const raw of blockedUrls) {
      expect(normalizeServerUrl(raw), raw).toBeNull();
    }

    const allowedUrls = [
      'http://[::1]:8096',
      'http://[::ffff:192.168.1.50]:8096',
      'http://[fd12:3456:789a::1]:8096',
      'http://192.168.1.50:8096',
      'http://10.0.0.5:8096',
      'http://100.64.0.1:8096',
      'https://jellyfin.home.arpa'
    ];

    for (const raw of allowedUrls) {
      expect(normalizeServerUrl(raw), raw).not.toBeNull();
    }
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { OrbitMemoryCache } from '../cache/memory-cache';
import type { VerifiedJellyfinUser } from '../core/types';
import {
  clearAuthVerificationCache,
  verifyJellyfinRequestAuth
} from '../ingestion/jellyfin-auth';
import { getOrbitService, OrbitService } from '../learning/pipeline';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';

const tempDirs: string[] = [];

function createTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-perf-test-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'orbit.sqlite');
  const db = openOrbitDb(dbPath);
  const repo = new OrbitRepository(db);
  return { dbPath, repo };
}

afterEach(() => {
  closeOrbitDb();
  clearAuthVerificationCache();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ORBIT auth deduplication & SWR cache fast path', () => {
  it('deduplicates concurrent identical Jellyfin token verifications while isolating distinct users', async () => {
    let usersMeCalls = 0;

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const token =
        init?.headers && !Array.isArray(init.headers) && 'X-Emby-Token' in init.headers
          ? String((init.headers as Record<string, string>)['X-Emby-Token'])
          : '';

      if (url.endsWith('/System/Info/Public')) {
        return new Response(JSON.stringify({ Id: 'srv-perf', ServerName: 'Perf Vault' }), { status: 200 });
      }
      if (url.endsWith('/Users/Me')) {
        usersMeCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        if (token === 'token-alice') {
          return new Response(
            JSON.stringify({ Id: 'alice-id', Name: 'Alice', Policy: { IsAdministrator: true } }),
            { status: 200 }
          );
        }
        if (token === 'token-bob') {
          return new Response(
            JSON.stringify({ Id: 'bob-id', Name: 'Bob', Policy: { IsAdministrator: false } }),
            { status: 200 }
          );
        }
        return new Response('Unauthorized', { status: 401 });
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    const makeReq = (token: string) =>
      new Request('http://localhost/api/recommendations', {
        headers: {
          'X-Obsidian-Server': 'https://vault.example.test',
          Authorization: `Bearer ${token}`
        }
      });

    const [a1, a2, a3, bobRes] = await Promise.all([
      verifyJellyfinRequestAuth(makeReq('token-alice'), mockFetch),
      verifyJellyfinRequestAuth(makeReq('token-alice'), mockFetch),
      verifyJellyfinRequestAuth(makeReq('token-alice'), mockFetch),
      verifyJellyfinRequestAuth(makeReq('token-bob'), mockFetch)
    ]);

    expect(a1.user.userId).toBe('alice-id');
    expect(a2.user.userId).toBe('alice-id');
    expect(a3.user.userId).toBe('alice-id');
    expect(bobRes.user.userId).toBe('bob-id');
    // Five+ concurrent requests collapsed to 1 call per unique token (2 total, never 4)
    expect(usersMeCalls).toBe(2);
  });

  it('keeps the identity cache bounded while retaining recently accessed entries', async () => {
    let identityRequests = 0;
    const fetchIdentity: typeof fetch = async (input) => {
      if (String(input).endsWith('/Users/Me')) {
        identityRequests += 1;
        return Response.json({ Id: 'fixture-user' });
      }
      return Response.json({ Id: 'fixture-server' });
    };
    const verify = (session: number) => verifyJellyfinRequestAuth(
      new Request('http://localhost/api/recommendations', {
        headers: {
          'X-Obsidian-Server': 'https://vault.example.test',
          Authorization: `Bearer fixture-session-${session}`
        }
      }),
      fetchIdentity
    );

    for (let session = 0; session < 512; session += 1) await verify(session);
    await verify(0);
    await verify(512);
    await verify(0);
    expect(identityRequests).toBe(513);

    await verify(1);
    expect(identityRequests).toBe(514);
  });

  it('returns cached home shelves immediately on stale sync (SWR) without leaking across users', async () => {
    const aliceCatalog: BaseItemDto[] = [
      {
        Id: 'mov-1',
        Name: 'Solaris',
        Type: 'Movie',
        Genres: ['Sci-Fi'],
        ProductionYear: 2024,
        CommunityRating: 8.2,
        DateCreated: new Date().toISOString()
      },
      {
        Id: 'mov-2',
        Name: 'Arrival',
        Type: 'Movie',
        Genres: ['Sci-Fi', 'Drama'],
        ProductionYear: 2023,
        CommunityRating: 8.4,
        DateCreated: new Date().toISOString()
      },
      {
        Id: 'mov-3',
        Name: 'Alice Vault Only',
        Type: 'Movie',
        Genres: ['Mystery'],
        ProductionYear: 2025,
        CommunityRating: 8.9,
        DateCreated: new Date().toISOString()
      }
    ];

    const bobCatalog = aliceCatalog.filter((item) => item.Id !== 'mov-3');
    let syncDelayMs = 0;

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const token =
        init?.headers && !Array.isArray(init.headers) && 'X-Emby-Token' in init.headers
          ? String((init.headers as Record<string, string>)['X-Emby-Token'])
          : '';
      const items = token === 'token-alice' ? aliceCatalog : bobCatalog;

      if (syncDelayMs > 0) {
        await new Promise((r) => setTimeout(r, syncDelayMs));
      }

      if (url.includes('/Items')) {
        const parsed = new URL(url);
        if (parsed.searchParams.get('IncludeItemTypes') === 'Episode') {
          return new Response(JSON.stringify({ Items: [], TotalRecordCount: 0 }), { status: 200 });
        }
        return new Response(JSON.stringify({ Items: items, TotalRecordCount: items.length }), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    const aliceUser: VerifiedJellyfinUser = {
      serverUrl: 'https://vault.example.test',
      serverKey: 'srv-perf',
      serverId: 'srv-perf',
      serverName: 'Perf Vault',
      userId: 'alice-id',
      username: 'Alice',
      isAdmin: true,
      policyHash: 'alice-pol'
    };

    const bobUser: VerifiedJellyfinUser = {
      serverUrl: 'https://vault.example.test',
      serverKey: 'srv-perf',
      serverId: 'srv-perf',
      serverName: 'Perf Vault',
      userId: 'bob-id',
      username: 'Bob',
      isAdmin: false,
      policyHash: 'bob-pol'
    };

    const { repo } = createTempRepo();
    const memoryCache = new OrbitMemoryCache();
    const service = new OrbitService(repo, memoryCache);

    // 1. Prime Alice and mark sync state stale, then evict memory cache so SQLite cache serves SWR
    const initialAlice = await service.getHomeRecommendations(aliceUser, 'token-alice', {
      fetchImpl: mockFetch
    });
    expect(initialAlice.cacheHit).toBe(false);
    expect(initialAlice.shelves.length).toBeGreaterThan(0);

    const prevSync = repo.getSyncState(aliceUser.serverKey, aliceUser.userId);
    expect(prevSync).not.toBeNull();
    repo.upsertSyncState({
      ...prevSync!,
      lastSyncAt: Date.now() - 86_400_000
    });
    memoryCache.invalidateUser(aliceUser.serverKey, aliceUser.userId);

    // Add artificial network delay; SWR fast-path must return SQLite cached snapshot immediately
    syncDelayMs = 250;
    const t0 = performance.now();
    const staleServed = await service.getHomeRecommendations(aliceUser, 'token-alice', {
      fetchImpl: mockFetch
    });
    const swrElapsed = performance.now() - t0;

    expect(staleServed.cacheHit).toBe(true);
    expect(swrElapsed).toBeLessThan(150);

    // 2. Bob must never inherit Alice's cached shelves or restricted items
    syncDelayMs = 0;
    const bobHome = await service.getHomeRecommendations(bobUser, 'token-bob', {
      fetchImpl: mockFetch
    });
    const bobIds = bobHome.shelves.flatMap((s) => s.items.map((i) => i.item.Id));
    expect(bobIds).not.toContain('mov-3');

    // Allow in-flight background SWR sync to settle cleanly before temp dir cleanup
    await new Promise((r) => setTimeout(r, 320));
  });

  it('coalesces concurrent cold-start foreground syncs and recovers getOrbitService after DB close (BH-25)', async () => {
    let itemsFetchCount = 0;
    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/Items')) {
        const parsed = new URL(url);
        if (parsed.searchParams.get('IncludeItemTypes') === 'Episode') {
          return new Response(JSON.stringify({ Items: [], TotalRecordCount: 0 }), { status: 200 });
        }
        itemsFetchCount += 1;
        await new Promise((r) => setTimeout(r, 25));
        return new Response(
          JSON.stringify({
            Items: [
              {
                Id: 'mov-co-1',
                Name: 'Coalesced Horizon',
                Type: 'Movie',
                Genres: ['Sci-Fi'],
                ProductionYear: 2024,
                CommunityRating: 8.5,
                DateCreated: new Date().toISOString()
              }
            ],
            TotalRecordCount: 1
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    const user: VerifiedJellyfinUser = {
      serverUrl: 'https://vault.example.test',
      serverKey: 'srv-coalesce',
      serverId: 'srv-coalesce',
      serverName: 'Coalesce Vault',
      userId: 'user-co',
      username: 'User Co',
      isAdmin: false,
      policyHash: 'pol-co'
    };

    const { dbPath, repo } = createTempRepo();
    const service = new OrbitService(repo, new OrbitMemoryCache());

    // Launch getHomeRecommendations and getStatus concurrently on an unsynced cold cache
    const [home, status] = await Promise.all([
      service.getHomeRecommendations(user, 'tok-co', { fetchImpl: mockFetch }),
      service.getStatus(user, 'tok-co', { fetchImpl: mockFetch })
    ]);
    expect(home.shelves.length).toBeGreaterThan(0);
    expect(status.healthy).toBe(true);
    // Both callers awaited the same single coalesced sync request
    expect(itemsFetchCount).toBe(1);

    // Verify getOrbitService(dbPath) transparently reopens after closeOrbitDb(dbPath)
    const s1 = getOrbitService(dbPath);
    expect(s1.repo.getUserCounts(user.serverKey, user.userId).accessibleItems).toBe(1);
    closeOrbitDb(dbPath);
    const s2 = getOrbitService(dbPath);
    expect(s2).not.toBe(s1);
    expect(s2.repo.getUserCounts(user.serverKey, user.userId).accessibleItems).toBe(1);
  });
});

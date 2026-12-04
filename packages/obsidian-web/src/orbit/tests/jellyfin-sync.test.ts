import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { syncUserJellyfinCatalog } from '../ingestion/jellyfin-sync';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import type { VerifiedJellyfinUser } from '../core/types';

const tempDirs: string[] = [];

const testUser: VerifiedJellyfinUser = {
  serverUrl: 'https://jf.local',
  serverKey: 'srv-sync',
  serverId: 'srv-sync',
  serverName: 'SyncTest',
  userId: 'u-sync',
  username: 'sync',
  isAdmin: false,
  policyHash: 'pol-sync'
};

function setupRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-sync-test-'));
  tempDirs.push(dir);
  const db = openOrbitDb(path.join(dir, 'orbit.sqlite'));
  return new OrbitRepository(db);
}

afterEach(() => {
  vi.restoreAllMocks();
  closeOrbitDb();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('syncUserJellyfinCatalog (BH-31)', () => {
  it('handles non-numeric Retry-After without NaN delay and keeps timeout signal armed across res.json()', async () => {
    const repo = setupRepo();
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    let bodySignalAbortedOnFinish = true;
    let calls = 0;

    const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      if (calls === 1) {
        return new Response('Too many requests', {
          status: 429,
          headers: { 'Retry-After': 'Wed, 04 Dec 2026 00:00:00 GMT' }
        });
      }
      if (String(_url).includes('IncludeItemTypes=Episode')) {
        return new Response(JSON.stringify({ Items: [] }), { status: 200 });
      }
      return {
        ok: true,
        status: 200,
        json: async () => {
          bodySignalAbortedOnFinish = Boolean(init?.signal?.aborted);
          return {
            Items: [
              {
                Id: 'mov-sync-1',
                Name: 'Sync Resilience',
                Type: 'Movie',
                DateCreated: new Date().toISOString()
              }
            ],
            TotalRecordCount: 1
          };
        }
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const result = await syncUserJellyfinCatalog(repo, testUser, 'tok-sync', { fetchImpl: mockFetch });
    expect(result.degraded).toBe(false);
    expect(result.accessibleCount).toBe(1);
    expect(bodySignalAbortedOnFinish).toBe(false);
    // Ensure zero NaN timer delays were scheduled when parsing Retry-After
    for (const [, ms] of timeoutSpy.mock.calls) {
      if (ms !== undefined) expect(Number.isNaN(ms)).toBe(false);
    }
  });

  it('terminates retry loop cleanly and records degraded sync status after final retry failure', async () => {
    const repo = setupRepo();
    let calls = 0;

    const failingFetch = (async () => {
      calls += 1;
      return new Response('Upstream error', { status: 500 });
    }) as unknown as typeof fetch;

    const result = await syncUserJellyfinCatalog(repo, testUser, 'tok-sync', {
      fetchImpl: failingFetch
    });
    expect(result.degraded).toBe(true);
    expect(calls).toBe(3); // 1 initial attempt + 2 retries, never an infinite loop
  });
});

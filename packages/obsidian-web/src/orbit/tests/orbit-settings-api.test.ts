import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  DELETE as deletePrefsRoute,
  POST as postPrefsRoute
} from '@/app/api/recommendations/preferences/route';
import { clearAuthVerificationCache } from '../ingestion/jellyfin-auth';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { OrbitService } from '../learning/pipeline';
import { OrbitMemoryCache } from '../cache/memory-cache';
import { DEFAULT_RANKING_CONFIG } from '../core/config';
import type { VerifiedJellyfinUser } from '../core/types';

const tempDirs: string[] = [];

afterEach(() => {
  clearAuthVerificationCache();
  vi.unstubAllGlobals();
  delete process.env.ORBIT_DB_PATH;
  closeOrbitDb();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function setupOrbitSettingsTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-settings-api-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'orbit.sqlite');
  const db = openOrbitDb(dbPath);
  const repo = new OrbitRepository(db);
  const service = new OrbitService(repo, new OrbitMemoryCache(), DEFAULT_RANKING_CONFIG, dbPath);

  const admin: VerifiedJellyfinUser = {
    serverUrl: 'https://jf.settings.local',
    serverKey: 'srv-settings-1',
    serverId: 'srv-settings-1',
    serverName: 'Reel Test Server',
    userId: 'admin-1',
    username: 'Alice',
    isAdmin: true,
    policyHash: 'pol-admin'
  };

  const member: VerifiedJellyfinUser = {
    ...admin,
    userId: 'member-2',
    username: 'Bob',
    isAdmin: false,
    policyHash: 'pol-bob'
  };

  return { dbPath, repo, service, admin, member };
}

describe('ORBIT & Seerr Settings Backend Reliability', () => {
  it('enforces retention pruning immediately on preference save and cleans history on delete', () => {
    const { repo, service, member } = setupOrbitSettingsTest();
    const now = Date.now();
    const oldTs = now - 60 * 24 * 60 * 60 * 1000;
    const recentTs = now - 2 * 24 * 60 * 60 * 1000;

    repo.insertEvents([
      {
        eventId: 'ev-old',
        serverKey: member.serverKey,
        userId: member.userId,
        sessionId: 's1',
        eventType: 'click',
        itemId: 'item-1',
        timestamp: oldTs,
        metadata: {}
      },
      {
        eventId: 'ev-recent',
        serverKey: member.serverKey,
        userId: member.userId,
        sessionId: 's1',
        eventType: 'click',
        itemId: 'item-2',
        timestamp: recentTs,
        metadata: {}
      }
    ]);
    expect(repo.getUserCounts(member.serverKey, member.userId).eventCount).toBe(2);

    // Lowering retentionDays to 30 immediately prunes events older than 30 days
    service.updatePreferences(member, { retentionDays: 30 });
    const afterPrune = repo.getUserCounts(member.serverKey, member.userId);
    expect(afterPrune.eventCount).toBe(1);

    // Full history deletion wipes remaining local ORBIT telemetry cleanly
    service.deleteUserHistory(member);
    const afterDelete = repo.getUserCounts(member.serverKey, member.userId);
    expect(afterDelete.eventCount).toBe(0);
    expect(afterDelete.feedbackCount).toBe(0);
    expect(repo.getProfileSnapshot(member.serverKey, member.userId)).toBeNull();
  });

  it('preserves saved Seerr health when testing an override URL and clears stale health on credential change', async () => {
    const { service, admin, member } = setupOrbitSettingsTest();

    service.seerr.updateAdminConfig(admin, {
      enabled: true,
      baseUrl: 'https://saved-seerr.local:5055',
      apiKey: 'secret-live-key'
    });

    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://saved-seerr.local:5055')) {
        return new Response(JSON.stringify({ version: '2.5.0' }), { status: 200 });
      }
      return new Response('Bad gateway', { status: 502 });
    }) as typeof fetch;

    const okTest = await service.seerr.testConnection(admin, undefined, mockFetch);
    expect(okTest.ok).toBe(true);
    expect(typeof okTest.latencyMs).toBe('number');
    expect(service.seerr.getAdminConfig(admin).lastHealthStatus).toBe('ok');

    // Testing an unrelated unsaved override URL must NOT clobber the saved server health badge
    const unsavedFail = await service.seerr.testConnection(
      admin,
      { baseUrl: 'https://staging-seerr.local:5055', apiKey: 'other' },
      mockFetch
    );
    expect(unsavedFail.ok).toBe(false);
    expect(service.seerr.getAdminConfig(admin).lastHealthStatus).toBe('ok');

    // Disabling or clearing stored key resets stale health metadata and blocks non-admins
    const disabled = service.seerr.updateAdminConfig(admin, {
      enabled: false,
      clearApiKey: true
    });
    expect(disabled.enabled).toBe(false);
    expect(disabled.hasApiKey).toBe(false);
    expect(disabled.lastHealthStatus).toBeNull();

    await expect(service.seerr.testConnection(member, undefined, mockFetch)).rejects.toThrow(
      /Administrator/i
    );
  });

  it('BH-84: /api/recommendations/preferences rejects array payloads on POST and invalid deletion modes on DELETE', async () => {
    const { dbPath, repo, member } = setupOrbitSettingsTest();
    process.env.ORBIT_DB_PATH = dbPath;

    repo.insertEvents([
      {
        eventId: 'ev-keep',
        serverKey: member.serverKey,
        userId: member.userId,
        sessionId: 's1',
        eventType: 'click',
        itemId: 'item-keep',
        timestamp: Date.now(),
        metadata: {}
      }
    ]);

    vi.stubGlobal('fetch', (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/Users/Me')) {
        return Response.json({
          Id: member.userId,
          Name: member.username,
          Policy: { IsAdministrator: false }
        });
      }
      if (url.endsWith('/System/Info/Public')) {
        return Response.json({ Id: member.serverId, ServerName: member.serverName });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch);

    const headers = {
      'X-Obsidian-Server': member.serverUrl,
      Authorization: 'Bearer tok-member',
      'Content-Type': 'application/json'
    };

    const arrayRes = await postPrefsRoute(
      new NextRequest('https://reel.example.test/api/recommendations/preferences', {
        method: 'POST',
        headers,
        body: JSON.stringify(['invalid-array-body'])
      })
    );
    expect(arrayRes.status).toBe(400);

    const typoDeleteRes = await deletePrefsRoute(
      new NextRequest('https://reel.example.test/api/recommendations/preferences?mode=typo', {
        method: 'DELETE',
        headers
      })
    );
    expect(typoDeleteRes.status).toBe(400);
    // Watch history must stay intact when mode validation rejects the request
    expect(repo.getUserCounts(member.serverKey, member.userId).eventCount).toBe(1);
  });
});

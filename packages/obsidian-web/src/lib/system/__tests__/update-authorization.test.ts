import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/system/update/route';
import { clearAuthVerificationCache, extractAuthCredentials } from '@/orbit/ingestion/jellyfin-auth';
import { checkForUpdates, triggerSystemUpdate } from '../updater';

vi.mock('../updater', () => ({
  checkForUpdates: vi.fn(async () => ({ hasUpdate: false })),
  triggerSystemUpdate: vi.fn(),
  UpdaterConflictError: class extends Error {},
  UpdaterConfigError: class extends Error {}
}));

const configuredServer = 'https://library.example.test/jellyfin';

function updateRequest(server: string, method = 'GET') {
  return new NextRequest('https://reel.example.test/api/system/update', {
    method,
    headers: { 'X-Obsidian-Server': server, Authorization: 'Bearer fixture-token' }
  });
}

describe('instance update authorization', () => {
  beforeEach(() => {
    vi.stubEnv('REEL_DEFAULT_SERVER_URLS', configuredServer);
    vi.stubEnv('REEL_DEV_SERVER_URL', '');
    vi.stubEnv('REEL_ALLOW_SERVER_SELECTION', 'true');
  });

  afterEach(() => {
    clearAuthVerificationCache();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('requires a configured identity provider before any network verification', async () => {
    const fetchIdentity = vi.fn();
    vi.stubGlobal('fetch', fetchIdentity);

    expect((await GET(updateRequest('https://other.example.test'))).status).toBe(403);
    expect((await POST(updateRequest('https://other.example.test', 'POST'))).status).toBe(403);
    expect(fetchIdentity).not.toHaveBeenCalled();
    expect(checkForUpdates).not.toHaveBeenCalled();
    expect(triggerSystemUpdate).not.toHaveBeenCalled();
  });

  it('keeps server selection locked when no default has been configured', () => {
    vi.stubEnv('REEL_DEFAULT_SERVER_URLS', '');
    vi.stubEnv('REEL_ALLOW_SERVER_SELECTION', 'false');

    expect(() => extractAuthCredentials(updateRequest(configuredServer))).toThrow('Server selection is restricted');
  });

  it('allows status checks for a verified administrator and requires direct identity responses', async () => {
    const fetchIdentity = vi.fn()
      .mockResolvedValueOnce(Response.json({ Id: 'admin', Policy: { IsAdministrator: true } }))
      .mockResolvedValueOnce(Response.json({ Id: 'jellyfin' }));
    vi.stubGlobal('fetch', fetchIdentity);

    expect((await GET(updateRequest(`${configuredServer}/`))).status).toBe(200);
    expect(fetchIdentity).toHaveBeenCalledWith(
      `${configuredServer}/Users/Me`, expect.objectContaining({ redirect: 'error' })
    );
    expect(checkForUpdates).toHaveBeenCalledOnce();
    expect(triggerSystemUpdate).not.toHaveBeenCalled();
  });

  it.each([
    ['a viewer', { IsAdministrator: false }],
    ['a disabled administrator', { IsAdministrator: true, IsDisabled: true }]
  ])('rejects %s', async (_label, policy) => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ Id: 'fixture-user', Policy: policy }))
      .mockResolvedValueOnce(Response.json({ Id: 'jellyfin' })));

    expect((await POST(updateRequest(configuredServer, 'POST'))).status).toBe(403);
    expect(triggerSystemUpdate).not.toHaveBeenCalled();
  });
});

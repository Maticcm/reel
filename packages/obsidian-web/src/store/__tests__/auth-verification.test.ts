import { afterEach, describe, expect, it, vi } from 'vitest';
import { Api } from '@jellyfin/sdk';
import { useAuthStore } from '../auth-store';
import type { UserDto } from '@jellyfin/sdk/lib/generated-client';

const currentUser = vi.hoisted(() => vi.fn());
const authenticateByName = vi.hoisted(() => vi.fn());
const probeServerMock = vi.hoisted(() =>
  vi.fn(async (rawUrl: string) => {
    const normalized = rawUrl.trim().replace(/\/+$/, '');
    return {
      url: normalized,
      id: normalized,
      name: 'Mock Jellyfin',
      version: '10.10.0',
      startupWizardCompleted: true,
      quickConnectEnabled: false,
      branding: {},
      publicUsers: []
    };
  })
);
vi.mock('@jellyfin/sdk/lib/utils/api/user-api', () => ({ getUserApi: () => ({ getCurrentUser: currentUser }) }));
vi.mock('@jellyfin/sdk/lib/utils/api/authentication-api', () => ({
  getAuthenticationApi: () => ({ authenticateUserByName: authenticateByName })
}));
vi.mock('@/lib/jellyfin/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/jellyfin/client')>();
  return {
    ...actual,
    probeJellyfinServer: probeServerMock
  };
});
vi.mock('@/lib/jellyfin/socket', () => ({ obsidianSocket: { connect: vi.fn(), disconnect: vi.fn() } }));
const initial = useAuthStore.getState();
afterEach(() => { useAuthStore.setState(initial); localStorage.clear(); vi.unstubAllGlobals(); });
function setup() {
  const server = (url: string) => ({ url, id: url, name: 'Test', version: '12', publicUsers: [], branding: {}, startupWizardCompleted: true, quickConnectEnabled: false });
  const auth = { servers: [server('https://first.test'), server('https://second.test')], activeServerUrl: 'https://first.test', sessions: { 'https://first.test': { accessToken: 'first', user: { Id: 'first-user' } }, 'https://second.test': { accessToken: 'second', user: { Id: 'second-user' } } } };
  localStorage.setItem('obsidian.auth.v1', JSON.stringify(auth));
  useAuthStore.setState({ initialized: false, initializing: false, sessions: {}, servers: [], activeServerUrl: null });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ defaultServerUrls: [], allowServerSelection: true }))));
  let resolve!: (value: { data: UserDto }) => void;
  const response = new Promise<{ data: UserDto }>((done) => { resolve = done; });
  currentUser.mockReturnValue(response);
  return { resolve, response };
}
describe('background session verification', () => {
  it('preserves the selected server when an earlier server finishes verification', async () => {
    const request = setup(); await useAuthStore.getState().initialize();
    useAuthStore.setState({ activeServerUrl: 'https://second.test' });
    request.resolve({ data: { Id: 'first-user', Name: 'Verified' } }); await request.response;
    expect(JSON.parse(localStorage.getItem('obsidian.auth.v1')!).activeServerUrl).toBe('https://second.test');
  });
  it('cannot restore a session after logout', async () => {
    const request = setup(); await useAuthStore.getState().initialize();
    useAuthStore.setState({ sessions: {} });
    request.resolve({ data: { Id: 'first-user' } }); await request.response;
    expect(useAuthStore.getState().sessions).toEqual({});
  });

  it('clears session immediately on logout and protects rapid re-login, ignores stale login server switch, and clears quickConnect on removeServer (BH-30)', async () => {
    const serverA = {
      url: 'https://first.test',
      id: 'first',
      name: 'First',
      version: '12',
      publicUsers: [],
      branding: {},
      startupWizardCompleted: true,
      quickConnectEnabled: false
    };
    const serverB = { ...serverA, url: 'https://second.test', id: 'second', name: 'Second' };

    useAuthStore.setState({
      servers: [serverA, serverB],
      activeServerUrl: 'https://first.test',
      sessions: { 'https://first.test': { accessToken: 'tok-old', user: { Id: 'u-old' } as UserDto } },
      quickConnect: { secret: 'sec', code: '1234', authenticated: false }
    });

    let resolveLogout!: () => void;
    const logoutSpy = vi
      .spyOn(Api.prototype, 'logout')
      .mockImplementation(() => new Promise((done) => { resolveLogout = done as () => void; }) as never);

    const logoutPromise = useAuthStore.getState().logout();
    // Session is cleared synchronously before network logout completes
    expect(useAuthStore.getState().sessions['https://first.test']).toBeUndefined();
    expect(useAuthStore.getState().quickConnect).toBeNull();

    // User logs back in immediately while prior api.logout() is still in flight
    authenticateByName.mockResolvedValueOnce({
      data: { AccessToken: 'tok-new', User: { Id: 'u-new' } }
    });
    const ok = await useAuthStore.getState().loginWithCredentials('alice', 'pass');
    expect(ok).toBe(true);

    resolveLogout();
    await logoutPromise;
    expect(useAuthStore.getState().sessions['https://first.test']?.accessToken).toBe('tok-new');
    logoutSpy.mockRestore();

    // Stale login response after switching activeServerUrl must be discarded
    let resolveStaleLogin!: (v: unknown) => void;
    authenticateByName.mockReturnValueOnce(new Promise((done) => { resolveStaleLogin = done; }));
    const loginFirst = useAuthStore.getState().loginWithCredentials('bob', 'pass');
    useAuthStore.setState({ activeServerUrl: 'https://second.test' });
    resolveStaleLogin({ data: { AccessToken: 'tok-stale', User: { Id: 'u-stale' } } });
    expect(await loginFirst).toBe(false);
    expect(useAuthStore.getState().sessions['https://first.test']?.accessToken).toBe('tok-new');
    expect(useAuthStore.getState().authenticating).toBe(false);

    // removeServer on active server clears quickConnect and falls back to remaining server
    useAuthStore.setState({ quickConnect: { secret: 's2', code: '9999', authenticated: false } });
    useAuthStore.getState().removeServer('https://second.test');
    expect(useAuthStore.getState().quickConnect).toBeNull();
    expect(useAuthStore.getState().activeServerUrl).toBe('https://first.test');
  });

  it('enforces allowServerSelection=false on fast-boot, cold-boot, and connectServer (BH-77)', async () => {
    const { obsidianSocket } = await import('@/lib/jellyfin/socket');
    probeServerMock.mockClear();
    vi.mocked(obsidianSocket.disconnect).mockClear();

    const srv = (url: string) => ({
      url,
      id: url,
      name: 'Server',
      version: '10.10.0',
      publicUsers: [],
      branding: {},
      startupWizardCompleted: true,
      quickConnectEnabled: false
    });

    // 1. Fast-boot with persisted disallowed server & session -> runtime-config scrubs them
    localStorage.setItem(
      'obsidian.auth.v1',
      JSON.stringify({
        servers: [srv('https://disallowed.test')],
        activeServerUrl: 'https://disallowed.test',
        sessions: {
          'https://disallowed.test': { accessToken: 'tok-disallowed', user: { Id: 'u-dis' } }
        }
      })
    );
    useAuthStore.setState({
      initialized: false,
      initializing: false,
      servers: [],
      sessions: {},
      activeServerUrl: null,
      error: null
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              defaultServerUrls: ['https://allowed.test'],
              allowServerSelection: false
            }),
            { status: 200 }
          )
        )
      )
    );
    currentUser.mockResolvedValue({ data: { Id: 'u-dis' } });

    await useAuthStore.getState().initialize();
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 10));

    expect(useAuthStore.getState().activeServerUrl).toBe('https://allowed.test');
    expect(useAuthStore.getState().sessions['https://disallowed.test']).toBeUndefined();
    expect(useAuthStore.getState().servers.some((s) => s.url === 'https://disallowed.test')).toBe(false);
    expect(vi.mocked(obsidianSocket.disconnect)).toHaveBeenCalled();

    const persistedFast = JSON.parse(localStorage.getItem('obsidian.auth.v1')!);
    expect(persistedFast.activeServerUrl).toBe('https://allowed.test');
    expect(persistedFast.sessions['https://disallowed.test']).toBeUndefined();
    expect(persistedFast.servers.some((s: { url: string }) => s.url === 'https://disallowed.test')).toBe(false);

    // 2. Direct connectServer to a disallowed server must be blocked before probing
    probeServerMock.mockClear();
    const blocked = await useAuthStore.getState().connectServer('https://disallowed.test');
    expect(blocked).toBeNull();
    expect(useAuthStore.getState().error).toBe('Server selection is restricted on this Reel instance.');
    expect(probeServerMock).not.toHaveBeenCalled();

    // 3. Cold-boot without session scrubs disallowed servers from persisted state before selecting default
    localStorage.setItem(
      'obsidian.auth.v1',
      JSON.stringify({
        servers: [srv('https://disallowed.test'), srv('https://allowed.test')],
        activeServerUrl: 'https://disallowed.test',
        sessions: {}
      })
    );
    useAuthStore.setState({
      initialized: false,
      initializing: false,
      servers: [],
      sessions: {},
      activeServerUrl: null,
      error: null
    });

    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().activeServerUrl).toBe('https://allowed.test');
    expect(useAuthStore.getState().servers.map((s) => s.url)).toEqual(['https://allowed.test']);
    const persistedCold = JSON.parse(localStorage.getItem('obsidian.auth.v1')!);
    expect(persistedCold.servers.map((s: { url: string }) => s.url)).toEqual(['https://allowed.test']);
    expect(persistedCold.activeServerUrl).toBe('https://allowed.test');

    // 4. BH-85: removeServer must not delete operator-configured servers when allowServerSelection=false
    useAuthStore.getState().removeServer('https://allowed.test');
    expect(useAuthStore.getState().servers.map((s) => s.url)).toEqual(['https://allowed.test']);
    expect(useAuthStore.getState().activeServerUrl).toBe('https://allowed.test');
  });
});

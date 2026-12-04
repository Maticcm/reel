import { afterEach, describe, expect, it, vi } from 'vitest';
import { Api } from '@jellyfin/sdk';
import { useAuthStore } from '../auth-store';
import type { UserDto } from '@jellyfin/sdk/lib/generated-client';

const currentUser = vi.hoisted(() => vi.fn());
const authenticateByName = vi.hoisted(() => vi.fn());
vi.mock('@jellyfin/sdk/lib/utils/api/user-api', () => ({ getUserApi: () => ({ getCurrentUser: currentUser }) }));
vi.mock('@jellyfin/sdk/lib/utils/api/authentication-api', () => ({
  getAuthenticationApi: () => ({ authenticateUserByName: authenticateByName })
}));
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
});

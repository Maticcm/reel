import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../auth-store';
import type { UserDto } from '@jellyfin/sdk/lib/generated-client';

const currentUser = vi.hoisted(() => vi.fn());
vi.mock('@jellyfin/sdk/lib/utils/api/user-api', () => ({ getUserApi: () => ({ getCurrentUser: currentUser }) }));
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
});

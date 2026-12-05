import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store/auth-store';
import {
  fetchOrbitHome,
  fetchSeerrStatus,
  flushOrbitEvents,
  getOrbitSessionId,
  getRecentAttribution,
  recordRecommendationAttribution,
  resetOrbitClientForSessionChange,
  trackOrbitEvent
} from '../client/orbit-client';

function activateUser(serverUrl: string, userId: string, token: string): void {
  useAuthStore.setState({
    servers: [
      {
        url: serverUrl,
        id: serverUrl,
        name: 'Vault',
        version: '10.11.0',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      }
    ],
    activeServerUrl: serverUrl,
    sessions: {
      [serverUrl]: {
        accessToken: token,
        user: { Id: userId, Name: userId }
      } as never
    }
  });
}

describe('orbit-client telemetry isolation & flush bounds (BH-24)', () => {
  const initialAuth = useAuthStore.getState();

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    resetOrbitClientForSessionChange();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    resetOrbitClientForSessionChange();
    useAuthStore.setState(initialAuth);
    vi.unstubAllGlobals();
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('drops buffered events from a prior user if flushed after switching accounts', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    activateUser('https://media.test', 'user-a', 'token-a');
    recordRecommendationAttribution('movie-1', {
      recommendationId: 'rec-a',
      shelfId: 'top_picks',
      position: 0
    });
    expect(getRecentAttribution('movie-1')?.recommendationId).toBe('rec-a');

    // Buffer an event for User A (fewer than 12 -> queued on timer)
    trackOrbitEvent({ eventType: 'details_open', itemId: 'movie-1' });
    expect(fetchMock).not.toHaveBeenCalled();

    // Switch directly to User B before timer fires; even direct flushOrbitEvents must drop User A's batch
    activateUser('https://media.test', 'user-b', 'token-b');
    flushOrbitEvents();
    expect(fetchMock).not.toHaveBeenCalled();

    // And queuing a new event for User B sends only User B's event under token-b without User A's event
    trackOrbitEvent({ eventType: 'details_open', itemId: 'movie-2', immediate: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer token-b');
    const body = JSON.parse((init as RequestInit).body as string) as { events: Array<{ itemId: string }> };
    expect(body.events.map((e) => e.itemId)).toEqual(['movie-2']);
  });

  it('resets sessionStorage session ID and attribution entries on resetOrbitClientForSessionChange', () => {
    activateUser('https://media.test', 'user-a', 'token-a');
    const firstSid = getOrbitSessionId();
    recordRecommendationAttribution('movie-9', {
      recommendationId: 'rec-9',
      shelfId: 'because',
      position: 1
    });

    resetOrbitClientForSessionChange();
    expect(getRecentAttribution('movie-9')).toBeNull();
    expect(getOrbitSessionId()).not.toBe(firstSid);
  });

  it('drains bursts larger than 40 queued events across chunked flushes', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    activateUser('https://media.test', 'user-a', 'token-a');
    for (let i = 0; i < 45; i += 1) {
      // Push without immediate until batching flushes every 12 items, or queue then keepalive flush:
      trackOrbitEvent({ eventType: 'impression', itemId: `item-${i}` });
    }
    flushOrbitEvents(true);

    const totalSent = fetchMock.mock.calls.reduce((sum, [, init]) => {
      const parsed = JSON.parse((init as RequestInit).body as string) as { events: unknown[] };
      return sum + parsed.events.length;
    }, 0);
    expect(totalSent).toBe(45);
  });

  it('revokes the active Jellyfin session only when ORBIT returns 401 with X-Obsidian-Auth-Expired (BH-76)', async () => {
    activateUser('https://media.test', 'user-a', 'token-a');

    // Upstream Seerr 401 without X-Obsidian-Auth-Expired must keep Jellyfin session intact
    const seerrErrFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Upstream Seerr key rejected' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      })
    );
    vi.stubGlobal('fetch', seerrErrFetch);
    await expect(fetchSeerrStatus()).rejects.toThrow(/Seerr key rejected/i);
    expect(useAuthStore.getState().sessions['https://media.test']?.accessToken).toBe('token-a');

    // ORBIT Jellyfin auth expiry (X-Obsidian-Auth-Expired: 1) must revoke matching session cleanly
    const jfExpiredFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Token expired' }), {
        status: 401,
        headers: {
          'Content-Type': 'application/json',
          'X-Obsidian-Auth-Expired': '1'
        }
      })
    );
    vi.stubGlobal('fetch', jfExpiredFetch);
    await expect(fetchOrbitHome()).rejects.toThrow(/Token expired/i);
    expect(useAuthStore.getState().sessions['https://media.test']).toBeUndefined();
    expect(useAuthStore.getState().error).toMatch(/session expired/i);
  });
});

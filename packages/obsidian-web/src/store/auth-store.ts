'use client';

import { create } from 'zustand';
import type { UserDto } from '@jellyfin/sdk/lib/generated-client';
import type { Api } from '@jellyfin/sdk';
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api';
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api';
import {
  clearJellyfinApiCache,
  createJellyfinApi,
  getObsidianDeviceId,
  normalizeServerUrl,
  probeJellyfinServer,
  setUnauthorizedHandler,
  type ServerEntry
} from '@/lib/jellyfin/client';
import { obsidianSocket } from '@/lib/jellyfin/socket';
import type { ObsidianRuntimeConfig } from '@/app/api/runtime-config/route';
import { useNavStateStore } from './nav-state-store';
import { unauthorizedSessionTarget } from '@/lib/jellyfin/session';

const AUTH_STORAGE_KEY = 'obsidian.auth.v1';

export interface StoredSession {
  user: UserDto;
  accessToken: string;
}

interface PersistedAuthState {
  servers: ServerEntry[];
  activeServerUrl: string | null;
  sessions: Record<string, StoredSession>;
}

export interface QuickConnectState {
  secret: string;
  code: string;
  authenticated: boolean;
}

export interface AuthStoreState {
  initialized: boolean;
  initializing: boolean;
  connectingServer: boolean;
  authenticating: boolean;
  error: string | null;
  runtimeConfig: ObsidianRuntimeConfig;
  servers: ServerEntry[];
  activeServerUrl: string | null;
  sessions: Record<string, StoredSession>;
  quickConnect: QuickConnectState | null;

  getActiveServer: () => ServerEntry | null;
  getActiveSession: () => StoredSession | null;
  getApi: () => Api | null;

  initialize: (options?: { force?: boolean }) => Promise<void>;
  connectServer: (rawUrl: string, options?: { silent?: boolean }) => Promise<ServerEntry | null>;
  removeServer: (url: string) => void;
  loginWithCredentials: (username: string, password: string) => Promise<boolean>;
  startQuickConnect: () => Promise<QuickConnectState | null>;
  pollQuickConnect: () => Promise<boolean>;
  cancelQuickConnect: () => void;
  switchUser: () => void;
  logout: () => Promise<void>;
  clearError: () => void;
}

export function selectActiveServer(state: AuthStoreState): ServerEntry | null {
  const { servers, activeServerUrl } = state;
  if (!activeServerUrl) {
    return servers[0] ?? null;
  }
  return servers.find((s) => s.url === activeServerUrl) ?? servers[0] ?? null;
}

export function selectActiveSession(state: AuthStoreState): StoredSession | null {
  const { sessions, activeServerUrl } = state;
  if (!activeServerUrl) {
    return null;
  }
  return sessions[activeServerUrl] ?? null;
}

export function selectCanManageUpdates(state: AuthStoreState): boolean {
  const server = selectActiveServer(state);
  const session = selectActiveSession(state);
  return Boolean(server && session?.accessToken && session.user.Policy?.IsAdministrator &&
    state.runtimeConfig.defaultServerUrls.includes(server.url));
}

function readPersistedAuth(): PersistedAuthState {
  if (typeof window === 'undefined') {
    return { servers: [], activeServerUrl: null, sessions: {} };
  }

  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);

    if (!raw) {
      return { servers: [], activeServerUrl: null, sessions: {} };
    }

    const parsed = JSON.parse(raw) as Partial<PersistedAuthState>;

    return {
      servers: Array.isArray(parsed.servers) ? parsed.servers : [],
      activeServerUrl: parsed.activeServerUrl ?? null,
      sessions: parsed.sessions ?? {}
    };
  } catch {
    return { servers: [], activeServerUrl: null, sessions: {} };
  }
}

function writePersistedAuth(state: PersistedAuthState): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const slimState: PersistedAuthState = {
      ...state,
      servers: state.servers.map((server) => ({
        ...server,
        branding: server.branding?.LoginDisclaimer
          ? { LoginDisclaimer: server.branding.LoginDisclaimer }
          : {}
      }))
    };
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(slimState));
  } catch {
    // Ignore storage quota issues cleanly.
  }
}

function canonicalizeServerUrl(url: string): string {
  try {
    return normalizeServerUrl(url);
  } catch {
    return url.trim().replace(/\/+$/, '');
  }
}

function filterPersistedByRuntimeConfig(
  state: {
    servers: ServerEntry[];
    activeServerUrl: string | null;
    sessions: Record<string, StoredSession>;
  },
  runtimeConfig: ObsidianRuntimeConfig
): {
  servers: ServerEntry[];
  activeServerUrl: string | null;
  sessions: Record<string, StoredSession>;
  changed: boolean;
} {
  if (runtimeConfig.allowServerSelection !== false) {
    return { ...state, changed: false };
  }

  const allowedSet = new Set(runtimeConfig.defaultServerUrls.map(canonicalizeServerUrl));
  const servers = state.servers.filter((server) => allowedSet.has(canonicalizeServerUrl(server.url)));
  const sessions = Object.fromEntries(
    Object.entries(state.sessions).filter(([url]) => allowedSet.has(canonicalizeServerUrl(url)))
  );
  const currentActive = state.activeServerUrl ? canonicalizeServerUrl(state.activeServerUrl) : null;
  const activeServerUrl =
    currentActive && allowedSet.has(currentActive)
      ? state.activeServerUrl
      : (runtimeConfig.defaultServerUrls[0] ?? null);

  const changed =
    servers.length !== state.servers.length ||
    Object.keys(sessions).length !== Object.keys(state.sessions).length ||
    activeServerUrl !== state.activeServerUrl;

  return { servers, activeServerUrl, sessions, changed };
}

export const useAuthStore = create<AuthStoreState>((set, get) => {
  let quickConnectRequest = 0;

  function enforceServerSelectionPolicy(runtimeConfig: ObsidianRuntimeConfig): {
    activeChanged: boolean;
    nextActiveServerUrl: string | null;
  } {
    const curr = get();
    const prevActive = curr.activeServerUrl;
    const filtered = filterPersistedByRuntimeConfig(
      {
        servers: curr.servers,
        activeServerUrl: curr.activeServerUrl,
        sessions: curr.sessions
      },
      runtimeConfig
    );
    const activeChanged = filtered.activeServerUrl !== prevActive;

    if (activeChanged) {
      obsidianSocket.disconnect();
      clearJellyfinApiCache();
    }

    set({
      runtimeConfig,
      ...(filtered.changed
        ? {
            servers: filtered.servers,
            sessions: filtered.sessions,
            activeServerUrl: filtered.activeServerUrl,
            ...(activeChanged ? { quickConnect: null } : {})
          }
        : {})
    });

    if (filtered.changed) {
      writePersistedAuth({
        servers: filtered.servers,
        activeServerUrl: filtered.activeServerUrl,
        sessions: filtered.sessions
      });
    }

    return {
      activeChanged,
      nextActiveServerUrl: filtered.activeServerUrl
    };
  }

  function refreshStoredUser(serverUrl: string, accessToken: string, user: UserDto): boolean {
    const current = get();
    const saved = readPersistedAuth();
    if (current.sessions[serverUrl]?.accessToken !== accessToken ||
        saved.sessions[serverUrl]?.accessToken !== accessToken) return false;

    const session = { user, accessToken };
    set({ sessions: { ...current.sessions, [serverUrl]: session } });
    writePersistedAuth({
      servers: current.servers,
      activeServerUrl: current.activeServerUrl,
      sessions: { ...saved.sessions, [serverUrl]: session }
    });
    return true;
  }

  setUnauthorizedHandler((failedBaseUrl, failedToken) => {
    const { activeServerUrl, sessions } = get();
    const targetUrl = unauthorizedSessionTarget(
      sessions,
      activeServerUrl,
      failedBaseUrl,
      failedToken
    );

    if (!targetUrl || !sessions[targetUrl]) {
      return;
    }

    const nextSessions = { ...sessions };
    delete nextSessions[targetUrl];

    if (targetUrl === activeServerUrl) obsidianSocket.disconnect();
    clearJellyfinApiCache();

    set({
      sessions: nextSessions,
      ...(targetUrl === activeServerUrl
        ? { error: 'Your Jellyfin session expired. Sign in again to continue.' }
        : {})
    });

    const current = get();
    writePersistedAuth({
      servers: current.servers,
      activeServerUrl: current.activeServerUrl,
      sessions: nextSessions
    });
  });

  return {
    initialized: false,
    initializing: false,
    connectingServer: false,
    authenticating: false,
    error: null,
    runtimeConfig: {
      defaultServerUrls: [],
      allowServerSelection: true
    },
    servers: [],
    activeServerUrl: null,
    sessions: {},
    quickConnect: null,

    getActiveServer: () => {
      const { servers, activeServerUrl } = get();
      if (!activeServerUrl) {
        return servers[0] ?? null;
      }
      return servers.find((s) => s.url === activeServerUrl) ?? servers[0] ?? null;
    },

    getActiveSession: () => {
      const { sessions, activeServerUrl } = get();
      if (!activeServerUrl) {
        return null;
      }
      return sessions[activeServerUrl] ?? null;
    },

    getApi: () => {
      const server = get().getActiveServer();

      if (!server) {
        return null;
      }

      const session = get().sessions[server.url];
      return createJellyfinApi(server.url, session?.accessToken);
    },

    initialize: async (options) => {
      if (!options?.force && (get().initialized || get().initializing)) {
        return;
      }

      set({
        ...(options?.force ? { initialized: false, error: null } : {}),
        initializing: true
      });
      const persisted = readPersistedAuth();

      const fastServerUrl = persisted.activeServerUrl;
      const fastSession = fastServerUrl ? persisted.sessions[fastServerUrl] : null;
      const hasFastServer = Boolean(
        fastServerUrl && persisted.servers.some((s) => s.url === fastServerUrl)
      );

      // Non-blocking boot for returning authenticated profiles: render immediately and verify silently in background
      if (hasFastServer && fastServerUrl && fastSession?.accessToken) {
        set({
          servers: persisted.servers,
          activeServerUrl: fastServerUrl,
          sessions: persisted.sessions,
          initialized: true,
          initializing: false
        });

        obsidianSocket.connect(fastServerUrl, fastSession.accessToken, getObsidianDeviceId());

        void fetch('/api/runtime-config', { cache: 'no-store' })
          .then(async (res) => {
            if (res.ok) {
              const runtimeConfig = (await res.json()) as ObsidianRuntimeConfig;
              const { activeChanged, nextActiveServerUrl } =
                enforceServerSelectionPolicy(runtimeConfig);
              if (activeChanged && nextActiveServerUrl) {
                const nextSession = get().sessions[nextActiveServerUrl];
                if (nextSession?.accessToken) {
                  obsidianSocket.connect(
                    nextActiveServerUrl,
                    nextSession.accessToken,
                    getObsidianDeviceId()
                  );
                }
                if (
                  !get().servers.some(
                    (s) => canonicalizeServerUrl(s.url) === canonicalizeServerUrl(nextActiveServerUrl)
                  )
                ) {
                  void get().connectServer(nextActiveServerUrl, { silent: true });
                }
              }
            }
          })
          .catch(() => {});

        void (async () => {
          try {
            const api = createJellyfinApi(fastServerUrl, fastSession.accessToken);
            const userRes = await getUserApi(api).getCurrentUser();
            refreshStoredUser(fastServerUrl, fastSession.accessToken, userRes.data);
          } catch {
            // Keep persisted session intact on transient offline failures; 401 interceptor handles revocation.
          }
        })();

        return;
      }

      let runtimeConfig: ObsidianRuntimeConfig = {
        defaultServerUrls: [],
        allowServerSelection: true
      };

      try {
        const res = await fetch('/api/runtime-config', { cache: 'no-store' });

        if (res.ok) {
          runtimeConfig = (await res.json()) as ObsidianRuntimeConfig;
        }
      } catch {
        // Offline or static runtime fallback.
      }

      const filtered = filterPersistedByRuntimeConfig(persisted, runtimeConfig);
      if (filtered.changed) {
        writePersistedAuth({
          servers: filtered.servers,
          activeServerUrl: filtered.activeServerUrl,
          sessions: filtered.sessions
        });
      }

      const initialServerUrl =
        filtered.activeServerUrl ?? runtimeConfig.defaultServerUrls[0] ?? null;

      set({
        runtimeConfig,
        servers: filtered.servers,
        activeServerUrl: initialServerUrl,
        sessions: filtered.sessions
      });

      if (initialServerUrl) {
        const existingSession = filtered.sessions[initialServerUrl];

        if (existingSession?.accessToken) {
          try {
            const api = createJellyfinApi(initialServerUrl, existingSession.accessToken);
            const userRes = await getUserApi(api).getCurrentUser();
            if (refreshStoredUser(initialServerUrl, existingSession.accessToken, userRes.data)) {
              obsidianSocket.connect(
                initialServerUrl,
                existingSession.accessToken,
                getObsidianDeviceId()
              );
            }
          } catch {
            // Keep persisted session intact cleanly.
          }
        }

        await get().connectServer(initialServerUrl, { silent: true });
      }

      set({ initialized: true, initializing: false });
    },

    connectServer: async (rawUrl, options) => {
      const { runtimeConfig } = get();
      if (runtimeConfig.allowServerSelection === false) {
        let candidateUrl = '';
        try {
          candidateUrl = normalizeServerUrl(rawUrl);
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Unable to connect to the Jellyfin server.';
          set({
            connectingServer: false,
            error: options?.silent ? get().error : message
          });
          return null;
        }
        const allowedSet = new Set(runtimeConfig.defaultServerUrls.map(canonicalizeServerUrl));
        if (!allowedSet.has(candidateUrl)) {
          set({
            connectingServer: false,
            error: options?.silent
              ? get().error
              : 'Server selection is restricted on this Reel instance.'
          });
          return null;
        }
      }

      set({
        connectingServer: true,
        error: options?.silent ? get().error : null
      });

      try {
        const entry = await probeJellyfinServer(rawUrl);
        const existingServers = get().servers.filter((s) => s.url !== entry.url);
        const nextServers = [entry, ...existingServers];

        set({
          servers: nextServers,
          activeServerUrl: entry.url,
          connectingServer: false,
          quickConnect: null
        });

        writePersistedAuth({
          servers: nextServers,
          activeServerUrl: entry.url,
          sessions: get().sessions
        });

        return entry;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to connect to the Jellyfin server.';

        set({
          connectingServer: false,
          error: options?.silent ? get().error : message
        });

        return null;
      }
    },

    removeServer: (url) => {
      const { runtimeConfig } = get();
      if (runtimeConfig.allowServerSelection === false) {
        const canonicalTarget = canonicalizeServerUrl(url);
        const configuredUrls = new Set(runtimeConfig.defaultServerUrls.map(canonicalizeServerUrl));
        if (configuredUrls.has(canonicalTarget)) {
          return;
        }
      }

      const nextServers = get().servers.filter((s) => s.url !== url);
      const nextSessions = { ...get().sessions };
      delete nextSessions[url];
      const removingActive = get().activeServerUrl === url;
      const nextActive = removingActive ? (nextServers[0]?.url ?? null) : get().activeServerUrl;

      if (removingActive) {
        obsidianSocket.disconnect();
      }
      clearJellyfinApiCache();

      set({
        servers: nextServers,
        sessions: nextSessions,
        activeServerUrl: nextActive,
        ...(removingActive ? { quickConnect: null } : {})
      });

      writePersistedAuth({
        servers: nextServers,
        activeServerUrl: nextActive,
        sessions: nextSessions
      });
    },

    loginWithCredentials: async (username, password) => {
      const server = get().getActiveServer();

      if (!server) {
        set({ error: 'Connect to a Jellyfin server first.' });
        return false;
      }

      const isSameActiveServer = () =>
        get().activeServerUrl === server.url && get().servers.some((s) => s.url === server.url);

      set({ authenticating: true, error: null });

      try {
        const api = createJellyfinApi(server.url);
        const res = await getAuthenticationApi(api).authenticateUserByName({
          authenticateUserByName: {
            Username: username.trim(),
            Pw: password
          }
        });

        if (!isSameActiveServer()) {
          set({ authenticating: false });
          return false;
        }

        const token = res.data.AccessToken;
        const user = res.data.User;

        if (!token || !user) {
          throw new Error('Authentication succeeded without a valid session token.');
        }

        const nextSessions = {
          ...get().sessions,
          [server.url]: { user, accessToken: token }
        };

        set({
          sessions: nextSessions,
          authenticating: false,
          error: null,
          quickConnect: null
        });

        writePersistedAuth({
          servers: get().servers,
          activeServerUrl: server.url,
          sessions: nextSessions
        });

        obsidianSocket.connect(server.url, token, getObsidianDeviceId());
        return true;
      } catch (err) {
        if (!isSameActiveServer()) {
          set({ authenticating: false });
          return false;
        }

        const message =
          err instanceof Error && err.message.includes('401')
            ? 'Invalid username or password. Check your credentials and try again.'
            : 'Sign in failed. Verify your username, password, and server connection.';

        set({
          authenticating: false,
          error: message
        });
        return false;
      }
    },

    startQuickConnect: async () => {
      const server = get().getActiveServer();

      if (!server) {
        set({ error: 'Connect to a Jellyfin server first.' });
        return null;
      }

      const request = ++quickConnectRequest;
      const isCurrent = () => request === quickConnectRequest && get().activeServerUrl === server.url;
      set({ error: null });

      try {
        const api = createJellyfinApi(server.url);
        const res = await getAuthenticationApi(api).initiateQuickConnect();
        if (!isCurrent()) return null;

        if (!res.data.Secret || !res.data.Code) {
          throw new Error('Quick Connect is disabled on this Jellyfin server.');
        }

        const nextState: QuickConnectState = {
          secret: res.data.Secret,
          code: res.data.Code,
          authenticated: Boolean(res.data.Authenticated)
        };

        set({ quickConnect: nextState });
        return nextState;
      } catch {
        if (!isCurrent()) return null;
        set({
          error:
            'Quick Connect is not available on this Jellyfin server. Sign in with username and password instead.'
        });
        return null;
      }
    },

    pollQuickConnect: async () => {
      const server = get().getActiveServer();
      const qc = get().quickConnect;

      if (!server || !qc) {
        return false;
      }

      const isCurrent = () => get().quickConnect === qc && get().activeServerUrl === server.url;
      try {
        const api = createJellyfinApi(server.url);
        const authApi = getAuthenticationApi(api);
        const stateRes = await authApi.getQuickConnectState({ secret: qc.secret });

        if (!stateRes.data.Authenticated || !isCurrent()) {
          return false;
        }

        const loginRes = await authApi.authenticateWithQuickConnect({
          quickConnectDto: { Secret: qc.secret }
        });

        const token = loginRes.data.AccessToken;
        const user = loginRes.data.User;

        if (!token || !user || !isCurrent()) {
          return false;
        }

        const nextSessions = {
          ...get().sessions,
          [server.url]: { user, accessToken: token }
        };

        set({
          sessions: nextSessions,
          quickConnect: null,
          error: null
        });

        writePersistedAuth({
          servers: get().servers,
          activeServerUrl: server.url,
          sessions: nextSessions
        });

        obsidianSocket.connect(server.url, token, getObsidianDeviceId());
        return true;
      } catch {
        return false;
      }
    },

    cancelQuickConnect: () => {
      quickConnectRequest += 1;
      set({ quickConnect: null });
    },

    switchUser: () => {
      const server = get().getActiveServer();
      obsidianSocket.disconnect();
      clearJellyfinApiCache();
      useNavStateStore.getState().resetNavigationState();

      if (!server) {
        return;
      }

      const nextSessions = { ...get().sessions };
      delete nextSessions[server.url];

      set({ sessions: nextSessions, error: null });
      writePersistedAuth({
        servers: get().servers,
        activeServerUrl: server.url,
        sessions: nextSessions
      });
    },

    logout: async () => {
      const api = get().getApi();
      const server = get().getActiveServer();

      obsidianSocket.disconnect();
      clearJellyfinApiCache();
      useNavStateStore.getState().resetNavigationState();

      if (server) {
        const nextSessions = { ...get().sessions };
        delete nextSessions[server.url];

        set({ sessions: nextSessions, quickConnect: null, error: null });
        writePersistedAuth({
          servers: get().servers,
          activeServerUrl: server.url,
          sessions: nextSessions
        });
      }

      if (api) {
        try {
          await api.logout();
        } catch {
          // Proceed cleanly even if server is offline during logout.
        }
      }
    },

    clearError: () => set({ error: null })
  };
});

export function subscribeToAuthRevocations(): () => void {
  const syncSessions = (event: StorageEvent) => {
    if (event.storageArea !== window.localStorage ||
        (event.key !== AUTH_STORAGE_KEY && event.key !== null)) return;

    const { sessions, activeServerUrl } = useAuthStore.getState();
    const savedSessions = readPersistedAuth().sessions;
    const retained = Object.entries(sessions).filter(
      ([url, session]) => savedSessions[url]?.accessToken === session.accessToken
    );
    if (retained.length === Object.keys(sessions).length) return;

    const nextSessions = Object.fromEntries(retained);
    const activeRevoked = activeServerUrl && sessions[activeServerUrl] && !nextSessions[activeServerUrl];
    if (activeRevoked) {
      obsidianSocket.disconnect();
      useNavStateStore.getState().resetNavigationState();
    }
    clearJellyfinApiCache();
    useAuthStore.setState({
      sessions: nextSessions,
      ...(activeRevoked ? { quickConnect: null, error: null } : {})
    });
  };

  window.addEventListener('storage', syncSessions);
  return () => window.removeEventListener('storage', syncSessions);
}

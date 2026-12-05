import { Jellyfin, type Api } from '@jellyfin/sdk';
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api';
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api';
import type {
  BrandingOptionsDto,
  PublicSystemInfo,
  UserDto
} from '@jellyfin/sdk/lib/generated-client';
import axios, { type AxiosInstance } from 'axios';
import { v4 as uuidv4 } from 'uuid';

const DEVICE_ID_STORAGE_KEY = 'obsidian.deviceId.v1';
const MAX_CACHED_APIS = 32;

let unauthorizedCallback: ((serverUrl: string, accessToken?: string) => void) | null = null;
let cachedDeviceId: string | null = null;

const apiInstanceCache = new Map<string, Api>();

export function setUnauthorizedHandler(
  handler: (serverUrl: string, accessToken?: string) => void
): void {
  unauthorizedCallback = handler;
}

export function reportUnauthorizedSession(serverUrl: string, accessToken?: string): void {
  unauthorizedCallback?.(serverUrl, accessToken);
}

export function clearJellyfinApiCache(): void {
  apiInstanceCache.clear();
}

export function getObsidianDeviceId(): string {
  if (cachedDeviceId) {
    return cachedDeviceId;
  }

  if (typeof window !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);

      if (existing) {
        cachedDeviceId = existing;
        return existing;
      }
    } catch {
      // Storage may be inaccessible (e.g., restricted private browsing).
    }

    const created = uuidv4();
    try {
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    } catch {
      // Ignore storage quota or security restrictions cleanly.
    }
    cachedDeviceId = created;
    return created;
  }

  return 'obsidian-ssr-device';
}

let sharedAxios: AxiosInstance | null = null;
let sharedSdk: Jellyfin | null = null;

function readHeaderCaseInsensitive(headers: unknown, targetName: string): string {
  if (!headers || typeof headers !== 'object') return '';
  const maybeAxiosHeaders = headers as { get?: (name: string) => unknown };
  if (typeof maybeAxiosHeaders.get === 'function') {
    const val = maybeAxiosHeaders.get(targetName);
    if (typeof val === 'string') return val;
  }
  const needle = targetName.toLowerCase();
  for (const [key, val] of Object.entries(headers as Record<string, unknown>)) {
    if (key.toLowerCase() === needle && typeof val === 'string') {
      return val;
    }
  }
  return '';
}

function extractUnauthorizedToken(config?: {
  url?: string;
  headers?: unknown;
  params?: unknown;
}): string | undefined {
  if (!config) return undefined;

  const authHeader =
    readHeaderCaseInsensitive(config.headers, 'Authorization') ||
    readHeaderCaseInsensitive(config.headers, 'X-Emby-Authorization');
  if (authHeader) {
    const headerToken =
      authHeader.match(/\bToken="([^"]+)"/i)?.[1] ??
      authHeader.match(/^Bearer\s+(.+)$/i)?.[1];
    if (headerToken?.trim()) return headerToken.trim();
  }

  const embyToken = readHeaderCaseInsensitive(config.headers, 'X-Emby-Token');
  if (embyToken.trim()) return embyToken.trim();

  const rawUrl = String(config.url ?? '');
  const queryMatch = rawUrl.match(/[?&](?:api_key|ApiKey)=([^&#]+)/i);
  if (queryMatch?.[1]) {
    try {
      return decodeURIComponent(queryMatch[1]);
    } catch {
      return queryMatch[1];
    }
  }

  if (config.params && typeof config.params === 'object') {
    const params = config.params as Record<string, unknown>;
    const paramToken = params.api_key ?? params.ApiKey;
    if (typeof paramToken === 'string' && paramToken.trim()) {
      return paramToken.trim();
    }
  }

  return undefined;
}

function getSharedAxios(): AxiosInstance {
  if (!sharedAxios) {
    sharedAxios = axios.create({
      timeout: 15_000
    });

    sharedAxios.interceptors.response.use(
      (response) => response,
      (error: unknown) => {
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          const requestUrl = String(error.config?.url ?? '');
          const base = String(error.config?.baseURL ?? '');
          const isAuthCall =
            requestUrl.includes('Authenticate') || requestUrl.includes('QuickConnect');

          if (!isAuthCall && unauthorizedCallback) {
            const token = extractUnauthorizedToken(error.config);
            unauthorizedCallback(base || requestUrl, token);
          }
        }

        return Promise.reject(error);
      }
    );
  }

  return sharedAxios;
}

export function getJellyfinSdk(): Jellyfin {
  if (!sharedSdk) {
    sharedSdk = new Jellyfin({
      clientInfo: {
        name: 'Reel',
        version: '1.0.0'
      },
      deviceInfo: {
        name: 'Reel Web',
        id: getObsidianDeviceId()
      }
    });
  }

  return sharedSdk;
}

export function normalizeServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');

  if (!trimmed) {
    throw new Error('Enter your Jellyfin server URL.');
  }

  if (/^(javascript|data|file|vbscript|ftp):/i.test(trimmed) || (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) && !/^https?:\/\//i.test(trimmed))) {
    throw new Error('Server URL must start with http:// or https://.');
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withScheme);

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Server URL must start with http:// or https://.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Server URL must not include embedded credentials.');
  }

  parsed.search = '';
  parsed.hash = '';
  return parsed.toString().replace(/\/+$/, '');
}

/**
 * Returns a memoized, referentially stable Jellyfin Api instance per (serverUrl, accessToken) pair.
 * Prevents React hook dependency churn and infinite re-fetch loops.
 */
export function createJellyfinApi(serverUrl: string, accessToken?: string): Api {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const cacheKey = `${cleanUrl}::${accessToken ?? ''}`;
  const cached = apiInstanceCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  if (apiInstanceCache.size >= MAX_CACHED_APIS) {
    const oldestKey = apiInstanceCache.keys().next().value;
    if (oldestKey) {
      apiInstanceCache.delete(oldestKey);
    }
  }

  const instance = getJellyfinSdk().createApi(cleanUrl, accessToken, getSharedAxios());
  apiInstanceCache.set(cacheKey, instance);
  return instance;
}

export interface ServerEntry {
  url: string;
  id: string;
  name: string;
  version: string;
  startupWizardCompleted: boolean;
  quickConnectEnabled: boolean;
  branding: BrandingOptionsDto;
  publicUsers: UserDto[];
}

export async function probeJellyfinServer(rawUrl: string): Promise<ServerEntry> {
  const normalized = normalizeServerUrl(rawUrl);
  const api = createJellyfinApi(normalized);
  const systemApi = getSystemApi(api);
  const userApi = getUserApi(api);

  const [sysRes, usersRes, qcRes] = await Promise.allSettled([
    systemApi.getPublicSystemInfo(),
    userApi.getPublicUsers(),
    api.axiosInstance.get<boolean>(`${normalized}/QuickConnect/Enabled`)
  ]);

  if (sysRes.status !== 'fulfilled') {
    throw new Error(
      `Unable to reach Jellyfin at ${normalized}. Check the server address and network connection.`
    );
  }

  const info: PublicSystemInfo = sysRes.value.data;

  const qcSupported = qcRes.status === 'fulfilled' && Boolean(qcRes.value.data);

  return {
    url: normalized,
    id: info.Id ?? normalized,
    name: info.ServerName ?? 'Jellyfin Server',
    version: info.Version ?? 'Unknown',
    startupWizardCompleted: info.StartupWizardCompleted ?? true,
    quickConnectEnabled: qcSupported,
    branding: {},
    publicUsers: usersRes.status === 'fulfilled' ? usersRes.value.data : []
  };
}

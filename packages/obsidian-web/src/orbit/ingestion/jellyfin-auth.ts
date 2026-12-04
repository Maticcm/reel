import { CACHE_TTL_MS } from '../core/config';
import { buildServerKey, normalizeServerUrl, sha256Hex } from '../core/utilities';
import type { VerifiedJellyfinUser } from '../core/types';

export class OrbitAuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 401 | 403 | 503 = 401
  ) {
    super(message);
    this.name = 'OrbitAuthError';
  }
}

interface CachedIdentity {
  user: VerifiedJellyfinUser;
  expiresAt: number;
}

const verifiedCache = new Map<string, CachedIdentity>();
const inFlightVerifications = new Map<string, Promise<VerifiedJellyfinUser>>();

export function clearAuthVerificationCache(): void {
  verifiedCache.clear();
  inFlightVerifications.clear();
}

export function extractAuthCredentials(request: Request): {
  serverUrl: string;
  accessToken: string;
} {
  const headers = request.headers;
  const rawServer = headers.get('x-obsidian-server') ?? '';
  const serverUrl = normalizeServerUrl(rawServer);

  if (!serverUrl) {
    throw new OrbitAuthError('Missing or invalid Jellyfin server header.', 401);
  }

  const allowSelection =
    (process.env.REEL_ALLOW_SERVER_SELECTION ?? process.env.OBSIDIAN_ALLOW_SERVER_SELECTION) !== 'false';
  if (!allowSelection) {
    const allowedConfigured = [
      process.env.REEL_DEV_SERVER_URL ?? process.env.OBSIDIAN_DEV_SERVER_URL ?? '',
      ...(process.env.REEL_DEFAULT_SERVER_URLS ?? process.env.OBSIDIAN_DEFAULT_SERVER_URLS ?? '').split(',')
    ]
      .map((entry) => normalizeServerUrl(entry))
      .filter((entry): entry is string => entry !== null);

    if (allowedConfigured.length > 0 && !allowedConfigured.includes(serverUrl)) {
      throw new OrbitAuthError('Server selection is restricted on this Reel instance.', 403);
    }
  }

  let token = headers.get('x-obsidian-token')?.trim() ?? '';
  const authHeader = headers.get('authorization')?.trim() ?? '';
  if (!token && authHeader) {
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const match = /Token="?([^",]+)"?/i.exec(authHeader);
      if (match?.[1]) {
        token = match[1].trim();
      }
    }
  }

  if (!token || token.length < 4 || token.length > 512) {
    throw new OrbitAuthError('Missing or invalid Jellyfin authentication token.', 401);
  }

  return { serverUrl, accessToken: token };
}

interface JellyfinUserResponse {
  Id?: string;
  Name?: string;
  Policy?: {
    IsAdministrator?: boolean;
    IsDisabled?: boolean;
    EnableAllFolders?: boolean;
    EnabledFolders?: string[];
    BlockedChannels?: string[];
    BlockedTags?: string[];
    AllowedTags?: string[];
    MaxParentalRating?: number | null;
  };
}

interface JellyfinSystemInfoPublic {
  Id?: string;
  ServerName?: string;
}

export async function verifyJellyfinRequestAuth(
  request: Request,
  fetchImpl: typeof fetch = fetch
): Promise<{ user: VerifiedJellyfinUser; accessToken: string }> {
  const { serverUrl, accessToken } = extractAuthCredentials(request);
  const cacheKey = sha256Hex(`${serverUrl}::${accessToken}`);
  const now = Date.now();

  const cached = verifiedCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { user: cached.user, accessToken };
  }

  const existingFlight = inFlightVerifications.get(cacheKey);
  if (existingFlight) {
    const user = await existingFlight;
    return { user, accessToken };
  }

  const verifyPromise = (async (): Promise<VerifiedJellyfinUser> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const mediaBrowserAuth = `MediaBrowser Client="Reel", Device="Reel ORBIT", DeviceId="obsidian-orbit-server", Version="1.0.0", Token="${accessToken}"`;
      const [userRes, infoRes] = await Promise.all([
        fetchImpl(`${serverUrl}/Users/Me`, {
          headers: {
            Accept: 'application/json',
            Authorization: mediaBrowserAuth,
            'X-Emby-Token': accessToken
          },
          signal: controller.signal
        }),
        fetchImpl(`${serverUrl}/System/Info/Public`, {
          headers: { Accept: 'application/json' },
          signal: controller.signal
        }).catch(() => null)
      ]);

      if (userRes.status === 401 || userRes.status === 403) {
        verifiedCache.delete(cacheKey);
        throw new OrbitAuthError('Jellyfin authentication rejected or expired.', 401);
      }

      if (!userRes.ok) {
        throw new OrbitAuthError('Unable to verify user identity with Jellyfin.', 503);
      }

      const userJson = (await userRes.json()) as JellyfinUserResponse;
      if (!userJson.Id) {
        throw new OrbitAuthError('Jellyfin returned an incomplete user record.', 401);
      }

      if (userJson.Policy?.IsDisabled) {
        throw new OrbitAuthError('This Jellyfin user account is disabled.', 403);
      }

      let serverId = '';
      let serverName = 'Jellyfin';
      if (infoRes && infoRes.ok) {
        try {
          const infoJson = (await infoRes.json()) as JellyfinSystemInfoPublic;
          serverId = infoJson.Id ?? '';
          serverName = infoJson.ServerName ?? 'Jellyfin';
        } catch {
          // Proceed cleanly without optional public info.
        }
      }

      const policyFingerprint = JSON.stringify({
        userId: userJson.Id,
        isAdmin: Boolean(userJson.Policy?.IsAdministrator),
        enableAllFolders: userJson.Policy?.EnableAllFolders ?? true,
        enabledFolders: [...(userJson.Policy?.EnabledFolders ?? [])].sort(),
        blockedChannels: [...(userJson.Policy?.BlockedChannels ?? [])].sort(),
        blockedTags: [...(userJson.Policy?.BlockedTags ?? [])].sort(),
        allowedTags: [...(userJson.Policy?.AllowedTags ?? [])].sort(),
        maxParentalRating: userJson.Policy?.MaxParentalRating ?? null
      });

      const verified: VerifiedJellyfinUser = {
        serverUrl,
        serverKey: buildServerKey(serverUrl, serverId),
        serverId,
        serverName,
        userId: userJson.Id,
        username: userJson.Name ?? 'User',
        isAdmin: Boolean(userJson.Policy?.IsAdministrator),
        policyHash: sha256Hex(policyFingerprint).slice(0, 24)
      };

      const doneAt = Date.now();
      verifiedCache.set(cacheKey, {
        user: verified,
        expiresAt: doneAt + CACHE_TTL_MS.authIdentityMs
      });

      if (verifiedCache.size > 512) {
        for (const [k, v] of verifiedCache.entries()) {
          if (v.expiresAt <= doneAt) {
            verifiedCache.delete(k);
          }
        }
      }

      return verified;
    } catch (err) {
      if (err instanceof OrbitAuthError) {
        throw err;
      }
      throw new OrbitAuthError('Jellyfin server unavailable for identity verification.', 503);
    } finally {
      clearTimeout(timer);
      inFlightVerifications.delete(cacheKey);
    }
  })();

  inFlightVerifications.set(cacheKey, verifyPromise);
  const user = await verifyPromise;
  return { user, accessToken };
}

import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { extractUserItemState, normalizeJellyfinItem } from '../features/metadata';
import type { OrbitRepository } from '../storage/repositories';
import type { MediaFeatureRecord, UserAccessibleItemState, VerifiedJellyfinUser } from '../core/types';
import { OrbitAuthError } from './jellyfin-auth';

interface ItemsApiResponse {
  Items?: BaseItemDto[];
  TotalRecordCount?: number;
}

export interface SyncResult {
  syncedAt: number;
  changedFeatures: number;
  accessibleCount: number;
  policyHash: string;
  permissionsChanged: boolean;
  degraded: boolean;
}

const ITEM_FIELDS = [
  'Overview',
  'Genres',
  'Tags',
  'People',
  'Studios',
  'ProductionYear',
  'PremiereDate',
  'RunTimeTicks',
  'CommunityRating',
  'CriticRating',
  'OfficialRating',
  'DateCreated',
  'DateLastSaved',
  'ParentId',
  'ProviderIds',
  'MediaSources'
].join(',');

function parseRetryAfterMs(raw: string | null): number {
  const trimmed = raw?.trim();
  if (!trimmed) return 1000;
  if (/^\d+$/.test(trimmed)) {
    const sec = Number.parseInt(trimmed, 10);
    return Math.min(5000, Math.max(250, sec * 1000));
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.min(5000, Math.max(250, dateMs - Date.now()));
  }
  return 1000;
}

async function fetchJsonWithRetry<T>(
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch,
  retries = 2
): Promise<T> {
  let attempt = 0;
  let lastError: unknown;

  while (attempt <= retries) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const mediaBrowserAuth = `MediaBrowser Client="Obsidian", Device="Obsidian ORBIT", DeviceId="obsidian-orbit-server", Version="1.0.0", Token="${accessToken}"`;
      const res = await fetchImpl(url, {
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          Authorization: mediaBrowserAuth,
          'X-Emby-Token': accessToken
        },
        signal: controller.signal
      });

      if (res.status === 401 || res.status === 403) {
        throw new OrbitAuthError('Session expired while syncing catalog.', res.status);
      }
      if (res.status === 429 && attempt < retries) {
        await new Promise((r) => setTimeout(r, parseRetryAfterMs(res.headers.get('retry-after'))));
        attempt += 1;
        continue;
      }
      if (!res.ok) {
        throw new Error(`Jellyfin returned HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof OrbitAuthError) {
        throw err;
      }
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
        attempt += 1;
        continue;
      }
      break;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to sync Jellyfin items');
}

export async function syncUserJellyfinCatalog(
  repo: OrbitRepository,
  user: VerifiedJellyfinUser,
  accessToken: string,
  options?: {
    fetchImpl?: typeof fetch;
    maxItems?: number;
    workerRunAt?: number;
  }
): Promise<SyncResult> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const maxItems = Math.max(50, Math.min(options?.maxItems ?? 5000, 15_000));
  const now = Date.now();
  const prevSync = repo.getSyncState(user.serverKey, user.userId);
  const previousCompositeHash = prevSync?.policyHash ?? '';

  const pageSize = 250;
  let startIndex = 0;
  let totalCount = Number.POSITIVE_INFINITY;
  const rawItems: BaseItemDto[] = [];

  try {
    while (startIndex < totalCount && rawItems.length < maxItems) {
      const params = new URLSearchParams({
        IncludeItemTypes: 'Movie,Series',
        Recursive: 'true',
        StartIndex: String(startIndex),
        Limit: String(pageSize),
        SortBy: 'DateCreated,SortName',
        SortOrder: 'Descending',
        Fields: ITEM_FIELDS
      });
      const url = `${user.serverUrl}/Users/${encodeURIComponent(user.userId)}/Items?${params.toString()}`;
      const page = await fetchJsonWithRetry<ItemsApiResponse>(url, accessToken, fetchImpl);
      const batch = page.Items ?? [];
      rawItems.push(...batch);
      totalCount = typeof page.TotalRecordCount === 'number' ? page.TotalRecordCount : batch.length;
      if (batch.length === 0 || batch.length < pageSize) {
        break;
      }
      startIndex += batch.length;
    }

    // Pull user played/resumable episodes to compute diminishing-return series signals
    const seriesAgg = new Map<string, { completed: number; inProgress: number; lastPlayedMs: number | null }>();
    try {
      const epParams = new URLSearchParams({
        IncludeItemTypes: 'Episode',
        Recursive: 'true',
        Filters: 'IsPlayed,IsResumable',
        Limit: '400',
        Fields: 'SeriesId'
      });
      const epUrl = `${user.serverUrl}/Users/${encodeURIComponent(user.userId)}/Items?${epParams.toString()}`;
      const epPage = await fetchJsonWithRetry<ItemsApiResponse>(epUrl, accessToken, fetchImpl, 1);
      for (const ep of epPage.Items ?? []) {
        if (!ep.SeriesId) continue;
        const curr = seriesAgg.get(ep.SeriesId) ?? { completed: 0, inProgress: 0, lastPlayedMs: null };
        if (ep.UserData?.Played) curr.completed += 1;
        else if ((ep.UserData?.PlaybackPositionTicks ?? 0) > 0) curr.inProgress += 1;
        const ts = ep.UserData?.LastPlayedDate ? Date.parse(ep.UserData.LastPlayedDate) || null : null;
        if (ts && (!curr.lastPlayedMs || ts > curr.lastPlayedMs)) {
          curr.lastPlayedMs = ts;
        }
        seriesAgg.set(ep.SeriesId, curr);
      }
    } catch {
      // Non-fatal: proceed cleanly without optional episode rollup if server omits it.
    }

    const normalizedFeatures: MediaFeatureRecord[] = [];
    const userStates: UserAccessibleItemState[] = [];

    for (const dto of rawItems) {
      const feature = normalizeJellyfinItem(user.serverKey, dto, now);
      if (!feature) continue;
      const state = extractUserItemState(dto, seriesAgg.get(feature.itemId), now);
      if (!state) continue;
      normalizedFeatures.push(feature);
      userStates.push(state);
    }

    const changedFeatures = repo.upsertMediaFeatures(normalizedFeatures);
    const { accessibleHash, count } = repo.replaceUserAccessibleSnapshot(
      user.serverKey,
      user.userId,
      userStates
    );

    const compositePolicyHash = `${user.policyHash}:${accessibleHash}`;
    const permissionsChanged = Boolean(previousCompositeHash && previousCompositeHash !== compositePolicyHash);

    if (permissionsChanged) {
      repo.invalidateRecommendationCache(user.serverKey, user.userId);
    }

    repo.upsertSyncState({
      serverKey: user.serverKey,
      userId: user.userId,
      lastSyncAt: now,
      lastFullSyncAt: now,
      lastWorkerRunAt: options?.workerRunAt ?? prevSync?.lastWorkerRunAt ?? null,
      policyHash: compositePolicyHash,
      itemCount: count,
      status: 'ok',
      lastError: null
    });

    return {
      syncedAt: now,
      changedFeatures,
      accessibleCount: count,
      policyHash: compositePolicyHash,
      permissionsChanged,
      degraded: false
    };
  } catch (err) {
    if (err instanceof OrbitAuthError) {
      throw err;
    }

    const message = err instanceof Error ? err.message : 'Sync failed';
    repo.upsertSyncState({
      serverKey: user.serverKey,
      userId: user.userId,
      lastSyncAt: prevSync?.lastSyncAt ?? null,
      lastFullSyncAt: prevSync?.lastFullSyncAt ?? null,
      lastWorkerRunAt: options?.workerRunAt ?? prevSync?.lastWorkerRunAt ?? null,
      policyHash: previousCompositeHash || user.policyHash,
      itemCount: prevSync?.itemCount ?? 0,
      status: 'degraded',
      lastError: message.slice(0, 240)
    });

    return {
      syncedAt: prevSync?.lastSyncAt ?? now,
      changedFeatures: 0,
      accessibleCount: prevSync?.itemCount ?? 0,
      policyHash: previousCompositeHash || user.policyHash,
      permissionsChanged: false,
      degraded: true
    };
  }
}

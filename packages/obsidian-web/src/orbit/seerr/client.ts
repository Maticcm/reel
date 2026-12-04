import { normalizeServerUrl, SlidingWindowRateLimiter } from '../core/utilities';
import type { SeerrAvailabilityState, SeerrMediaType, SeerrRequestRecord } from './types';

export interface SeerrStatusPayload {
  version?: string;
  commitTag?: string;
  updateAvailable?: boolean;
}

export interface SeerrUserDto {
  id: number;
  email?: string;
  username?: string;
  jellyfinUserId?: string;
  jellyfinUsername?: string;
  displayName?: string;
  permissions?: number;
}

export interface SeerrMediaInfoRequestDto {
  id: number;
  status: number; // 1 = pending approval, 2 = approved, 3 = declined
  requestedBy?: { id?: number; jellyfinUserId?: string; displayName?: string };
  seasons?: Array<{ seasonNumber: number; status?: number }>;
  createdAt?: string;
}

export interface SeerrDownloadStatusItem {
  title?: string;
  size?: number;
  sizeLeft?: number;
  status?: string;
  estimatedCompletionTime?: string;
}

export interface SeerrMediaInfoDto {
  id?: number;
  tmdbId?: number;
  tvdbId?: number;
  status?: number; // 1=unknown, 2=pending, 3=processing, 4=partially_available, 5=available
  requests?: SeerrMediaInfoRequestDto[];
  downloadStatus?: SeerrDownloadStatusItem[];
  seasons?: Array<{ seasonNumber: number; status?: number }>;
}

export interface SeerrDiscoverItemDto {
  id: number;
  mediaType?: 'movie' | 'tv';
  title?: string;
  name?: string;
  originalTitle?: string;
  originalName?: string;
  overview?: string;
  releaseDate?: string;
  firstAirDate?: string;
  voteAverage?: number;
  voteCount?: number;
  popularity?: number;
  genreIds?: number[];
  posterPath?: string | null;
  backdropPath?: string | null;
  mediaInfo?: SeerrMediaInfoDto;
}

export interface SeerrDetailDto {
  id: number;
  title?: string;
  name?: string;
  tagline?: string;
  overview?: string;
  releaseDate?: string;
  firstAirDate?: string;
  voteAverage?: number;
  runtime?: number;
  episodeRunTime?: number[];
  posterPath?: string | null;
  backdropPath?: string | null;
  genres?: Array<{ id: number; name: string }>;
  externalIds?: { tvdbId?: number; imdbId?: string };
  credits?: {
    cast?: Array<{ name?: string; character?: string; profilePath?: string | null }>;
    crew?: Array<{ name?: string; job?: string }>;
  };
  relatedVideos?: Array<{ url?: string; key?: string; site?: string; type?: string; name?: string }>;
  seasons?: Array<{
    seasonNumber: number;
    name?: string;
    episodeCount?: number;
    airDate?: string | null;
    posterPath?: string | null;
    overview?: string;
  }>;
  mediaInfo?: SeerrMediaInfoDto;
}

export class SeerrHttpError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = 'SeerrHttpError';
  }
}

const seerrLimiter = new SlidingWindowRateLimiter(120, 60_000);

export function resolveTmdbImageUrl(
  rawPath: string | null | undefined,
  size: 'w500' | 'w780' | 'w1280' | 'original' | 'w185' | 'w342' | 'h632' = 'w780'
): string | null {
  if (!rawPath) return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  const clean = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `https://image.tmdb.org/t/p/${size}${clean}`;
}

export function extractDownloadProgress(
  downloadStatus?: SeerrDownloadStatusItem[] | null
): number | null {
  if (!Array.isArray(downloadStatus) || downloadStatus.length === 0) {
    return null;
  }
  let total = 0;
  let left = 0;
  for (const item of downloadStatus) {
    if (
      typeof item.size === 'number' &&
      Number.isFinite(item.size) &&
      item.size > 0 &&
      typeof item.sizeLeft === 'number' &&
      Number.isFinite(item.sizeLeft)
    ) {
      total += item.size;
      left += Math.max(0, Math.min(item.size, item.sizeLeft));
    }
  }
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((total - left) / total) * 100)));
}

/**
 * Maps Jellyfin availability, Seerr mediaInfo, and local request tracking into a single
 * truthful UI availability state. Never fabricates "downloading" unless Seerr reports
 * active items in downloadStatus.
 */
export function mapSeerrAvailability(input: {
  jellyfinItemId?: string | null;
  mediaInfo?: SeerrMediaInfoDto | null;
  localRequests?: SeerrRequestRecord[];
}): {
  state: SeerrAvailabilityState;
  isDownloading: boolean;
  downloadProgress: number | null;
} {
  if (input.jellyfinItemId) {
    return { state: 'available', isDownloading: false, downloadProgress: null };
  }

  const downloadItems = Array.isArray(input.mediaInfo?.downloadStatus)
    ? input.mediaInfo.downloadStatus
    : [];
  const hasActiveDownload = downloadItems.length > 0;
  const progress = extractDownloadProgress(downloadItems);

  if (hasActiveDownload) {
    return { state: 'downloading', isDownloading: true, downloadProgress: progress };
  }

  const mStatus = input.mediaInfo?.status;
  if (mStatus === 5 || mStatus === 4) {
    return { state: 'available_soon', isDownloading: false, downloadProgress: null };
  }

  const seerrRequests = input.mediaInfo?.requests ?? [];
  if (seerrRequests.some((r) => r.status === 2) || mStatus === 2 || mStatus === 3) {
    return { state: 'requested', isDownloading: false, downloadProgress: null };
  }
  if (seerrRequests.some((r) => r.status === 1)) {
    return { state: 'pending_approval', isDownloading: false, downloadProgress: null };
  }

  const locals = input.localRequests ?? [];
  if (locals.some((r) => r.requestStatus === 'approved')) {
    return { state: 'requested', isDownloading: false, downloadProgress: null };
  }
  if (locals.some((r) => r.requestStatus === 'pending_approval')) {
    return { state: 'pending_approval', isDownloading: false, downloadProgress: null };
  }

  return { state: 'requestable', isDownloading: false, downloadProgress: null };
}

export class SeerrClient {
  public readonly baseUrl: string;

  constructor(
    rawBaseUrl: string,
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    const normalized = normalizeServerUrl(rawBaseUrl);
    if (!normalized) {
      throw new SeerrHttpError('Invalid Seerr server URL.', 400);
    }
    if (!apiKey.trim()) {
      throw new SeerrHttpError('Seerr API key is not configured.', 400);
    }
    this.baseUrl = normalized;
  }

  private async requestJson<T>(
    endpointPath: string,
    options?: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number }
  ): Promise<T> {
    const method = options?.method ?? 'GET';
    if (!seerrLimiter.allow(this.baseUrl)) {
      throw new SeerrHttpError('Seerr request rate limit exceeded.', 429);
    }

    const url = `${this.baseUrl}${endpointPath}`;
    const maxAttempts = method === 'GET' ? 2 : 1;
    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 8000);
      try {
        const res = await this.fetchImpl(url, {
          method,
          redirect: 'error',
          headers: {
            Accept: 'application/json',
            'X-Api-Key': this.apiKey,
            ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {})
          },
          body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller.signal
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
          const msg = errJson?.message || errJson?.error || `Seerr returned HTTP ${res.status}`;
          if (res.status >= 500 && attempt + 1 < maxAttempts) {
            lastError = new SeerrHttpError(msg, res.status);
            continue;
          }
          throw new SeerrHttpError(msg, res.status);
        }

        return (await res.json()) as T;
      } catch (err) {
        if (err instanceof SeerrHttpError && err.statusCode < 500) {
          throw err;
        }
        lastError = err;
        if (attempt + 1 < maxAttempts) {
          await new Promise((r) => setTimeout(r, 200));
          continue;
        }
      } finally {
        clearTimeout(timer);
      }
    }

    if (lastError instanceof SeerrHttpError) {
      throw lastError;
    }
    throw new SeerrHttpError(
      lastError instanceof Error ? lastError.message : 'Unable to reach Seerr server.',
      503
    );
  }

  async getStatus(): Promise<SeerrStatusPayload> {
    return this.requestJson<SeerrStatusPayload>('/api/v1/status', { timeoutMs: 5000 });
  }

  async search(query: string): Promise<SeerrDiscoverItemDto[]> {
    const result = await this.requestJson<{ results?: SeerrDiscoverItemDto[] }>(
      `/api/v1/search?query=${encodeURIComponent(query)}&page=1`
    );
    return (result.results ?? []).filter((item) => item.mediaType === 'movie' || item.mediaType === 'tv').slice(0, 20);
  }

  async findUserByJellyfin(jellyfinUserId: string, username?: string): Promise<SeerrUserDto | null> {
    try {
      const direct = await this.requestJson<SeerrUserDto>(
        `/api/v1/user/jellyfin/${encodeURIComponent(jellyfinUserId)}`
      );
      if (direct && typeof direct.id === 'number') {
        return direct;
      }
    } catch {
      // Fall back to /api/v1/user listing below if endpoint is unavailable.
    }

    try {
      const list = await this.requestJson<{ results?: SeerrUserDto[] }>('/api/v1/user?take=100');
      const users = list.results ?? [];
      const normalizeId = (value?: string) =>
        value?.replaceAll('-', '').trim().toLowerCase() ?? '';
      const targetNormalizedId = normalizeId(jellyfinUserId);
      const exactId = targetNormalizedId
        ? users.find((u) => normalizeId(u.jellyfinUserId) === targetNormalizedId)
        : undefined;
      if (exactId) return exactId;
      if (username) {
        const lower = username.trim().toLowerCase();
        const byName = users.find(
          (u) =>
            u.jellyfinUsername?.trim().toLowerCase() === lower
            || u.username?.trim().toLowerCase() === lower
        );
        if (byName) return byName;
      }
      return null;
    } catch {
      return null;
    }
  }

  async discoverMovies(page = 1): Promise<SeerrDiscoverItemDto[]> {
    const res = await this.requestJson<{ results?: SeerrDiscoverItemDto[] }>(
      `/api/v1/discover/movies?page=${page}`
    );
    return (res.results ?? []).map((item) => ({ ...item, mediaType: 'movie' }));
  }

  async discoverTv(page = 1): Promise<SeerrDiscoverItemDto[]> {
    const res = await this.requestJson<{ results?: SeerrDiscoverItemDto[] }>(
      `/api/v1/discover/tv?page=${page}`
    );
    return (res.results ?? []).map((item) => ({ ...item, mediaType: 'tv' }));
  }

  async getTrending(page = 1): Promise<SeerrDiscoverItemDto[]> {
    const res = await this.requestJson<{ results?: SeerrDiscoverItemDto[] }>(
      `/api/v1/discover/trending?page=${page}`
    );
    return (res.results ?? []).filter((item): item is SeerrDiscoverItemDto => {
      const rawType = (item as { mediaType?: string }).mediaType;
      if (typeof rawType === 'string' && rawType.length > 0) {
        return rawType === 'movie' || rawType === 'tv';
      }
      return Boolean(item.title || item.name);
    });
  }

  async getRecommendationsForSeed(
    mediaType: SeerrMediaType,
    tmdbId: number
  ): Promise<SeerrDiscoverItemDto[]> {
    const pathSeg = mediaType === 'movie' ? 'movie' : 'tv';
    const res = await this.requestJson<{ results?: SeerrDiscoverItemDto[] }>(
      `/api/v1/${pathSeg}/${tmdbId}/recommendations`
    );
    return (res.results ?? []).map((item) => ({ ...item, mediaType }));
  }

  async getMovieDetail(tmdbId: number): Promise<SeerrDetailDto> {
    return this.requestJson<SeerrDetailDto>(`/api/v1/movie/${tmdbId}`);
  }

  async getTvDetail(tmdbId: number): Promise<SeerrDetailDto> {
    return this.requestJson<SeerrDetailDto>(`/api/v1/tv/${tmdbId}`);
  }

  async createRequest(input: {
    mediaType: SeerrMediaType;
    mediaId: number;
    tvdbId?: number | null;
    seasons?: number[];
    userId?: number;
  }): Promise<{
    id: number;
    status: number;
    type: SeerrMediaType;
    media?: SeerrMediaInfoDto;
    seasons?: Array<{ seasonNumber: number; status?: number }>;
  }> {
    const payload: Record<string, unknown> = {
      mediaType: input.mediaType,
      mediaId: input.mediaId
    };
    if (input.mediaType === 'tv' && Array.isArray(input.seasons) && input.seasons.length > 0) {
      payload.seasons = input.seasons;
    }
    if (typeof input.tvdbId === 'number' && input.tvdbId > 0) {
      payload.tvdbId = input.tvdbId;
    }
    if (typeof input.userId === 'number' && input.userId > 0) {
      payload.userId = input.userId;
    }

    return this.requestJson('/api/v1/request', {
      method: 'POST',
      body: payload,
      timeoutMs: 10_000
    });
  }

  async listRequests(take = 50): Promise<
    Array<{
      id: number;
      status: number;
      type: SeerrMediaType;
      media?: SeerrMediaInfoDto;
      seasons?: Array<{ seasonNumber: number; status?: number }>;
    }>
  > {
    const res = await this.requestJson<{
      results?: Array<{
        id: number;
        status: number;
        type: SeerrMediaType;
        media?: SeerrMediaInfoDto;
        seasons?: Array<{ seasonNumber: number; status?: number }>;
      }>;
    }>(`/api/v1/request?take=${take}&skip=0&sort=added`);
    return res.results ?? [];
  }
}

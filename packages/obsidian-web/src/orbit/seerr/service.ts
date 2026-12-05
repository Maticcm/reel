import type { VerifiedJellyfinUser } from '../core/types';
import { normalizeServerUrl } from '../core/utilities';
import type { OrbitRepository } from '../storage/repositories';
import {
  extractDownloadProgress,
  mapSeerrAvailability,
  resolveTmdbImageUrl,
  SeerrClient,
  SeerrHttpError,
  type SeerrDetailDto
} from './client';
import { decryptSecret, encryptSecret } from './crypto';
import type {
  SeerrAdminConfigPublic,
  SeerrAvailabilityState,
  SeerrConfigRecord,
  SeerrMediaType,
  SeerrPublicStatus,
  SeerrRequestPolicy,
  SeerrRequestRecord,
  SeerrSeasonInfo,
  SeerrTitleDetail
} from './types';

export class OrbitSeerrError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly extra?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'OrbitSeerrError';
  }
}

function toPublicAdminConfig(cfg: SeerrConfigRecord, dbDirHint?: string): SeerrAdminConfigPublic {
  const hasApiKey = Boolean(cfg.apiKeyEnc && decryptSecret(cfg.apiKeyEnc, dbDirHint));
  return {
    enabled: cfg.enabled,
    baseUrl: cfg.baseUrl,
    hasApiKey,
    externalRecsEnabled: cfg.externalRecsEnabled,
    mixInExistingShelves: cfg.mixInExistingShelves,
    externalQuotaRatio: cfg.externalQuotaRatio,
    requestPolicy: cfg.requestPolicy,
    allowNonAdminRequests: cfg.allowNonAdminRequests,
    autoRequestEnabled: cfg.autoRequestEnabled,
    autoRequestQuotaDaily: cfg.autoRequestQuotaDaily,
    syncIntervalMinutes: cfg.syncIntervalMinutes,
    cacheTtlMinutes: cfg.cacheTtlMinutes,
    lastHealthStatus: cfg.lastHealthStatus,
    lastHealthCheckedAt: cfg.lastHealthCheckedAt,
    lastError: cfg.lastError,
    updatedAt: cfg.updatedAt
  };
}

function sanitizeHttpTrailerUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed trailer URLs cleanly.
  }
  return null;
}

function resolveJellyfinIdForExternal(
  repo: OrbitRepository,
  serverKey: string,
  userId: string,
  mediaType: SeerrMediaType,
  tmdbId: number,
  tvdbId?: number | null
): string | null {
  const index = repo.getAccessibleExternalIdIndex(serverKey, userId);
  if (mediaType === 'movie') {
    return index.byTmdbMovie.get(tmdbId) ?? null;
  }
  return index.byTmdbSeries.get(tmdbId) ?? (tvdbId ? index.byTvdbSeries.get(tvdbId) ?? null : null);
}

export class OrbitSeerrService {
  constructor(
    private readonly repo: OrbitRepository,
    private readonly dbPathHint?: string,
    private readonly defaultFetch: typeof fetch = fetch,
    private readonly onInvalidateCache?: (serverKey: string, userId?: string) => void
  ) {}

  createClient(serverKey: string, fetchImpl?: typeof fetch): SeerrClient | null {
    const cfg = this.repo.getSeerrConfig(serverKey);
    if (!cfg.enabled || !cfg.baseUrl) return null;
    const apiKey = decryptSecret(cfg.apiKeyEnc, this.dbPathHint);
    if (!apiKey) return null;
    return new SeerrClient(cfg.baseUrl, apiKey, fetchImpl ?? this.defaultFetch);
  }

  async search(user: VerifiedJellyfinUser, query: string, fetchImpl?: typeof fetch) {
    const client = this.createClient(user.serverKey, fetchImpl);
    if (!client) throw new OrbitSeerrError('Seerr search is unavailable.', 503);
    const results = await client.search(query);
    const index = this.repo.getAccessibleExternalIdIndex(user.serverKey, user.userId);
    return { items: results.flatMap((item) => {
      const mediaType = item.mediaType;
      if (mediaType !== 'movie' && mediaType !== 'tv') return [];
      // Resolve only through this user's accessible index. Never expose a server-wide
      // Jellyfin ID or infer playback permission from Seerr's global availability.
      const jellyfinItemId =
        mediaType === 'movie'
          ? index.byTmdbMovie.get(item.id)
          : index.byTmdbSeries.get(item.id)
            ?? (item.mediaInfo?.tvdbId ? index.byTvdbSeries.get(item.mediaInfo.tvdbId) : undefined);
      if (jellyfinItemId) return [];
      const availability = mapSeerrAvailability({ jellyfinItemId: null, mediaInfo: item.mediaInfo, localRequests: this.repo.getSeerrRequestsForTitle(user.serverKey, mediaType, item.id) });
      const date = item.releaseDate || item.firstAirDate;
      return [{ tmdbId: item.id, mediaType, title: item.title || item.name || item.originalTitle || item.originalName || 'Untitled', releaseYear: date ? Number.parseInt(date.slice(0, 4), 10) || null : null, posterUrl: resolveTmdbImageUrl(item.posterPath), availability: availability.state }];
    }) };
  }

  getPublicStatus(user: VerifiedJellyfinUser): SeerrPublicStatus {
    const cfg = this.repo.getSeerrConfig(user.serverKey);
    return {
      enabled: cfg.enabled,
      externalRecsEnabled: cfg.enabled && cfg.externalRecsEnabled,
      mixInExistingShelves: cfg.enabled && cfg.mixInExistingShelves,
      canRequest: cfg.enabled && (user.isAdmin || cfg.allowNonAdminRequests),
      requestPolicy: cfg.requestPolicy,
      healthy: cfg.enabled && cfg.lastHealthStatus === 'ok',
      lastHealthCheckedAt: cfg.lastHealthCheckedAt,
      lastError: cfg.lastError
    };
  }

  getAdminConfig(user: VerifiedJellyfinUser): SeerrAdminConfigPublic {
    if (!user.isAdmin) {
      throw new OrbitSeerrError('Administrator privileges required for Seerr configuration.', 403);
    }
    const cfg = this.repo.getSeerrConfig(user.serverKey);
    return toPublicAdminConfig(cfg, this.dbPathHint);
  }

  updateAdminConfig(
    user: VerifiedJellyfinUser,
    patch: {
      enabled?: boolean;
      baseUrl?: string;
      apiKey?: string;
      clearApiKey?: boolean;
      externalRecsEnabled?: boolean;
      mixInExistingShelves?: boolean;
      externalQuotaRatio?: number;
      requestPolicy?: SeerrRequestPolicy;
      allowNonAdminRequests?: boolean;
      autoRequestEnabled?: boolean;
      autoRequestQuotaDaily?: number;
      syncIntervalMinutes?: number;
      cacheTtlMinutes?: number;
    }
  ): SeerrAdminConfigPublic {
    if (!user.isAdmin) {
      throw new OrbitSeerrError('Administrator privileges required to modify Seerr settings.', 403);
    }

    const current = this.repo.getSeerrConfig(user.serverKey);
    let nextBaseUrl = current.baseUrl;
    if (typeof patch.baseUrl === 'string') {
      const trimmed = patch.baseUrl.trim();
      if (!trimmed) {
        nextBaseUrl = '';
      } else {
        const normalized = normalizeServerUrl(trimmed);
        if (!normalized) {
          throw new OrbitSeerrError('Invalid or restricted Seerr server URL.', 400);
        }
        nextBaseUrl = normalized;
      }
    }

    const baseUrlChanged = Boolean(current.baseUrl && nextBaseUrl !== current.baseUrl);
    const suppliedNewApiKey = typeof patch.apiKey === 'string' && patch.apiKey.trim().length > 0;

    let nextApiKeyEnc = current.apiKeyEnc;
    if (patch.clearApiKey) {
      nextApiKeyEnc = null;
    } else if (suppliedNewApiKey) {
      nextApiKeyEnc = encryptSecret(patch.apiKey!.trim(), this.dbPathHint);
    } else if (baseUrlChanged && current.apiKeyEnc) {
      // Never carry a stored Seerr API key across to a different server URL.
      nextApiKeyEnc = null;
    }

    const nextEnabled = typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled;
    if (nextEnabled && (!nextBaseUrl || !nextApiKeyEnc)) {
      throw new OrbitSeerrError(
        baseUrlChanged && !suppliedNewApiKey
          ? 'Changing the Seerr server URL requires entering an API key for the new server.'
          : 'Seerr URL and API key are required before enabling integration.',
        400
      );
    }

    const credentialsOrUrlChanged =
      nextBaseUrl !== current.baseUrl
      || Boolean(patch.clearApiKey)
      || suppliedNewApiKey
      || !nextEnabled;

    const updated: SeerrConfigRecord = {
      ...current,
      enabled: nextEnabled,
      baseUrl: nextBaseUrl,
      apiKeyEnc: nextApiKeyEnc,
      lastHealthStatus: credentialsOrUrlChanged ? null : current.lastHealthStatus,
      lastHealthCheckedAt: credentialsOrUrlChanged ? null : current.lastHealthCheckedAt,
      lastError: credentialsOrUrlChanged ? null : current.lastError,
      externalRecsEnabled:
        typeof patch.externalRecsEnabled === 'boolean'
          ? patch.externalRecsEnabled
          : current.externalRecsEnabled,
      mixInExistingShelves:
        typeof patch.mixInExistingShelves === 'boolean'
          ? patch.mixInExistingShelves
          : current.mixInExistingShelves,
      externalQuotaRatio:
        typeof patch.externalQuotaRatio === 'number' && Number.isFinite(patch.externalQuotaRatio)
          ? Math.max(0.05, Math.min(0.5, patch.externalQuotaRatio))
          : current.externalQuotaRatio,
      requestPolicy:
        patch.requestPolicy === 'admin_managed_proxy' || patch.requestPolicy === 'mapped_user_only'
          ? patch.requestPolicy
          : current.requestPolicy,
      allowNonAdminRequests:
        typeof patch.allowNonAdminRequests === 'boolean'
          ? patch.allowNonAdminRequests
          : current.allowNonAdminRequests,
      autoRequestEnabled:
        typeof patch.autoRequestEnabled === 'boolean'
          ? patch.autoRequestEnabled
          : current.autoRequestEnabled,
      autoRequestQuotaDaily:
        typeof patch.autoRequestQuotaDaily === 'number' && Number.isFinite(patch.autoRequestQuotaDaily)
          ? Math.max(0, Math.min(20, Math.round(patch.autoRequestQuotaDaily)))
          : current.autoRequestQuotaDaily,
      syncIntervalMinutes:
        typeof patch.syncIntervalMinutes === 'number' && Number.isFinite(patch.syncIntervalMinutes)
          ? Math.max(5, Math.min(240, Math.round(patch.syncIntervalMinutes)))
          : current.syncIntervalMinutes,
      cacheTtlMinutes:
        typeof patch.cacheTtlMinutes === 'number' && Number.isFinite(patch.cacheTtlMinutes)
          ? Math.max(5, Math.min(240, Math.round(patch.cacheTtlMinutes)))
          : current.cacheTtlMinutes,
      updatedAt: Date.now()
    };

    this.repo.saveSeerrConfig(updated);
    this.repo.clearSeerrCache(user.serverKey);
    this.repo.invalidateRecommendationCache(user.serverKey);
    this.onInvalidateCache?.(user.serverKey);

    return toPublicAdminConfig(updated, this.dbPathHint);
  }

  async testConnection(
    user: VerifiedJellyfinUser,
    override?: { baseUrl?: string; apiKey?: string },
    fetchImpl?: typeof fetch
  ): Promise<{ ok: boolean; version?: string; message: string; checkedAt: number; latencyMs: number }> {
    if (!user.isAdmin) {
      throw new OrbitSeerrError('Administrator privileges required to test Seerr connection.', 403);
    }

    const cfg = this.repo.getSeerrConfig(user.serverKey);
    const trimmedOverrideUrl = override?.baseUrl?.trim();
    const overrideNormalized = trimmedOverrideUrl ? normalizeServerUrl(trimmedOverrideUrl) : null;
    if (trimmedOverrideUrl && !overrideNormalized) {
      throw new OrbitSeerrError('Invalid or restricted Seerr server URL.', 400);
    }
    const url = overrideNormalized || cfg.baseUrl;
    if (!url) {
      throw new OrbitSeerrError('Seerr server URL is required before testing the connection.', 400);
    }
    const hasSavedUrl = Boolean(cfg.baseUrl);
    const matchesSavedTarget =
      hasSavedUrl && (!overrideNormalized || overrideNormalized === cfg.baseUrl);
    const explicitKey = override?.apiKey?.trim() || '';
    if (!explicitKey && !matchesSavedTarget) {
      throw new OrbitSeerrError(
        hasSavedUrl
          ? 'Enter an API key to test a different Seerr server URL.'
          : 'Seerr API key is required before testing the connection.',
        400
      );
    }
    const rawKey = explicitKey || decryptSecret(cfg.apiKeyEnc, this.dbPathHint) || '';
    if (!rawKey) {
      throw new OrbitSeerrError('Seerr API key is required before testing the connection.', 400);
    }

    const startedAt = performance.now();
    const checkedAt = Date.now();
    try {
      const client = new SeerrClient(url, rawKey, fetchImpl ?? this.defaultFetch);
      const status = await client.getStatus();
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (matchesSavedTarget) {
        this.repo.saveSeerrConfig({
          ...cfg,
          lastHealthStatus: 'ok',
          lastHealthCheckedAt: checkedAt,
          lastError: null,
          updatedAt: cfg.updatedAt
        });
      }
      return {
        ok: true,
        version: status.version,
        message: status.version ? `Connected to Seerr v${status.version}` : 'Connected to Seerr',
        checkedAt,
        latencyMs
      };
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      const message = err instanceof Error ? err.message : 'Connection failed';
      if (matchesSavedTarget) {
        this.repo.saveSeerrConfig({
          ...cfg,
          lastHealthStatus: 'error',
          lastHealthCheckedAt: checkedAt,
          lastError: message.slice(0, 200),
          updatedAt: cfg.updatedAt
        });
      }
      return {
        ok: false,
        message,
        checkedAt,
        latencyMs
      };
    }
  }

  async getTitleDetail(
    user: VerifiedJellyfinUser,
    mediaType: SeerrMediaType,
    tmdbId: number,
    fetchImpl?: typeof fetch
  ): Promise<SeerrTitleDetail> {
    const cfg = this.repo.getSeerrConfig(user.serverKey);
    if (!cfg.enabled) {
      throw new OrbitSeerrError('Seerr integration is currently disabled.', 403);
    }

    const cacheKey = `detail:${mediaType}:${tmdbId}`;
    const now = Date.now();
    let detail = this.repo.getSeerrCache<SeerrDetailDto>(user.serverKey, cacheKey, now);

    if (!detail) {
      const client = this.createClient(user.serverKey, fetchImpl);
      if (!client) {
        throw new OrbitSeerrError('Seerr connection credentials are incomplete.', 503);
      }
      detail =
        mediaType === 'movie'
          ? await client.getMovieDetail(tmdbId)
          : await client.getTvDetail(tmdbId);
      this.repo.saveSeerrCache(
        user.serverKey,
        cacheKey,
        detail,
        cfg.cacheTtlMinutes * 60_000,
        now
      );
    }

    const tvdbId = detail.externalIds?.tvdbId ?? detail.mediaInfo?.tvdbId ?? null;
    const jellyfinItemId = resolveJellyfinIdForExternal(
      this.repo,
      user.serverKey,
      user.userId,
      mediaType,
      tmdbId,
      tvdbId
    );

    const localRequests = this.repo
      .getSeerrRequestsForTitle(user.serverKey, mediaType, tmdbId);

    const avail = mapSeerrAvailability({
      jellyfinItemId,
      mediaInfo: detail.mediaInfo,
      localRequests
    });

    const title = (detail.title || detail.name || 'Untitled').trim();
    const releaseStr = detail.releaseDate || detail.firstAirDate || '';
    const releaseYear = releaseStr ? Number.parseInt(releaseStr.slice(0, 4), 10) || null : null;

    const trailerEntry = (detail.relatedVideos ?? []).find(
      (v) => (v.type ?? '').toLowerCase() === 'trailer' && (v.url || v.key)
    );
    const safeTrailerDirect = sanitizeHttpTrailerUrl(trailerEntry?.url);
    const trailerUrl = safeTrailerDirect
      ? safeTrailerDirect
      : trailerEntry?.key && (trailerEntry.site ?? '').toLowerCase().includes('youtube')
        ? `https://www.youtube.com/watch?v=${encodeURIComponent(trailerEntry.key)}`
        : null;

    const seasons: SeerrSeasonInfo[] = (detail.seasons ?? [])
      .filter((s) => s.seasonNumber > 0)
      .map((s) => {
        const mediaSeasonStatus = detail.mediaInfo?.seasons?.find(
          (ms) => ms.seasonNumber === s.seasonNumber
        )?.status;
        const localHasSeason = localRequests.find(
          (r) => r.seasons.includes(s.seasonNumber) && r.requestStatus !== 'declined'
        );
        const seerrReqSeason = (detail.mediaInfo?.requests ?? []).find((req) =>
          (req.seasons ?? []).some((rs) => rs.seasonNumber === s.seasonNumber)
        );

        let status: SeerrAvailabilityState = 'requestable';
        if (jellyfinItemId && mediaSeasonStatus === 5) {
          status = 'available';
        } else if (mediaSeasonStatus === 5 || mediaSeasonStatus === 4) {
          status = 'available_soon';
        } else if (seerrReqSeason?.status === 1 || localHasSeason?.requestStatus === 'pending_approval') {
          status = 'pending_approval';
        } else if (
          seerrReqSeason?.status === 2
          || mediaSeasonStatus === 2
          || mediaSeasonStatus === 3
          || localHasSeason?.requestStatus === 'approved'
        ) {
          status = 'requested';
        }

        return {
          seasonNumber: s.seasonNumber,
          name: s.name || `Season ${s.seasonNumber}`,
          episodeCount: s.episodeCount ?? 0,
          airDate: s.airDate ?? null,
          posterUrl: resolveTmdbImageUrl(s.posterPath, 'w780'),
          overview: s.overview ?? '',
          status
        };
      });

    const feedbackRecord = this.repo
      .getUserFeedback(user.serverKey, user.userId)
      .find((f) => f.itemId === `ext:${mediaType}:${tmdbId}`);

    return {
      externalId: `ext:${mediaType}:${tmdbId}`,
      mediaType,
      tmdbId,
      tvdbId,
      title,
      tagline: detail.tagline ?? '',
      overview: detail.overview ?? '',
      releaseYear,
      runtimeMinutes: detail.runtime ?? detail.episodeRunTime?.[0] ?? null,
      rating: typeof detail.voteAverage === 'number' ? detail.voteAverage : null,
      genres: (detail.genres ?? []).map((g) => g.name).filter(Boolean),
      posterUrl: resolveTmdbImageUrl(detail.posterPath, 'w780'),
      backdropUrl: resolveTmdbImageUrl(detail.backdropPath, 'original'),
      trailerUrl,
      cast: (detail.credits?.cast ?? [])
        .slice(0, 12)
        .map((c) => ({
          name: c.name ?? 'Unknown',
          character: c.character,
          profileUrl: resolveTmdbImageUrl(c.profilePath, 'h632')
        })),
      directors: (detail.credits?.crew ?? [])
        .filter((c) => (c.job ?? '').toLowerCase() === 'director' && c.name)
        .map((c) => c.name!)
        .slice(0, 4),
      seasons,
      availability: avail.state,
      jellyfinItemId,
      downloadProgress: avail.downloadProgress,
      explanation: {
        summary: jellyfinItemId
          ? 'Now available to stream in your Jellyfin library'
          : 'Discovered outside your Jellyfin library via ORBIT × Seerr',
        reasonCode: 'taste_match',
        evidenceTags: (detail.genres ?? []).map((g) => g.name).slice(0, 3),
        confidenceLabel: 'moderate'
      },
      userFeedback: feedbackRecord?.feedbackType ?? null
    };
  }

  async requestTitle(
    user: VerifiedJellyfinUser,
    input: {
      mediaType: SeerrMediaType;
      tmdbId: number;
      seasons?: number[];
      isAutoRequested?: boolean;
    },
    fetchImpl?: typeof fetch
  ): Promise<{
    request: SeerrRequestRecord;
    availability: SeerrAvailabilityState;
    pendingApproval: boolean;
  }> {
    const cfg = this.repo.getSeerrConfig(user.serverKey);
    if (!cfg.enabled) {
      throw new OrbitSeerrError('Seerr integration is disabled.', 403);
    }
    if (!user.isAdmin && !cfg.allowNonAdminRequests) {
      throw new OrbitSeerrError('Media requests are restricted to administrators.', 403);
    }

    const existingJellyfinId = resolveJellyfinIdForExternal(
      this.repo,
      user.serverKey,
      user.userId,
      input.mediaType,
      input.tmdbId
    );
    if (existingJellyfinId) {
      throw new OrbitSeerrError('This title is already available in your Jellyfin library.', 409, {
        alreadyAvailable: true,
        jellyfinItemId: existingJellyfinId
      });
    }

    const client = this.createClient(user.serverKey, fetchImpl);
    if (!client) {
      throw new OrbitSeerrError('Seerr server credentials are not configured.', 503);
    }

    const detail =
      input.mediaType === 'movie'
        ? await client.getMovieDetail(input.tmdbId)
        : await client.getTvDetail(input.tmdbId);
    const title = (detail.title || detail.name || `TMDB ${input.tmdbId}`).trim();
    const tvdbId = detail.externalIds?.tvdbId ?? detail.mediaInfo?.tvdbId ?? null;
    if (input.mediaType === 'tv' && tvdbId) {
      const tvdbMatchedId = resolveJellyfinIdForExternal(
        this.repo,
        user.serverKey,
        user.userId,
        'tv',
        input.tmdbId,
        tvdbId
      );
      if (tvdbMatchedId) {
        throw new OrbitSeerrError('This title is already available in your Jellyfin library.', 409, {
          alreadyAvailable: true,
          jellyfinItemId: tvdbMatchedId
        });
      }
    }

    const existingReqs = this.repo.getSeerrRequestsForTitle(
      user.serverKey,
      input.mediaType,
      input.tmdbId
    );

    let normalizedSeasons: number[] = [];
    if (input.mediaType === 'tv') {
      const requestedSeasons = (input.seasons ?? [])
        .map((n) => Math.round(n))
        .filter((n) => Number.isFinite(n) && n > 0);
      normalizedSeasons = [...new Set(requestedSeasons)].sort((a, b) => a - b);
      if (normalizedSeasons.length === 0) {
        const availableSeasons = (detail.seasons ?? [])
          .map((s) => s.seasonNumber)
          .filter((n) => n > 0);
        if (availableSeasons.length === 1) {
          normalizedSeasons = [availableSeasons[0]!];
        } else {
          throw new OrbitSeerrError('Select at least one season to request this series.', 400);
        }
      }

      const covered = new Set<number>();
      for (const req of existingReqs) {
        if (req.requestStatus !== 'declined') {
          for (const s of req.seasons) covered.add(s);
        }
      }
      for (const req of detail.mediaInfo?.requests ?? []) {
        if (req.status !== 3) {
          for (const s of req.seasons ?? []) covered.add(s.seasonNumber);
        }
      }
      const unrequestedSeasons = normalizedSeasons.filter((s) => !covered.has(s));
      if (unrequestedSeasons.length === 0) {
        throw new OrbitSeerrError('Selected seasons have already been requested in Seerr.', 409);
      }
      normalizedSeasons = unrequestedSeasons;
    } else {
      const activeMovieReq = existingReqs.find((r) => r.requestStatus !== 'declined');
      const mStatus = detail.mediaInfo?.status;
      if (
        activeMovieReq
        || mStatus === 2
        || mStatus === 3
        || mStatus === 4
        || mStatus === 5
      ) {
        throw new OrbitSeerrError('This movie has already been requested or is available in Seerr.', 409);
      }
    }

    // Resolve user mapping per admin policy — never silently bypass Seerr approvals or permissions
    const seerrUser = await client.findUserByJellyfin(user.userId, user.username);
    if (cfg.requestPolicy === 'mapped_user_only' && !seerrUser) {
      throw new OrbitSeerrError(
        'Your Jellyfin user is not mapped to a Seerr account. Ask an administrator to import Jellyfin users in Seerr or adjust request policy.',
        422
      );
    }

    let seerrResponse: Awaited<ReturnType<SeerrClient['createRequest']>>;
    try {
      seerrResponse = await client.createRequest({
        mediaType: input.mediaType,
        mediaId: input.tmdbId,
        tvdbId,
        seasons: input.mediaType === 'tv' ? normalizedSeasons : undefined,
        userId: seerrUser?.id
      });
    } catch (err) {
      if (err instanceof SeerrHttpError) {
        throw new OrbitSeerrError(err.message, err.statusCode);
      }
      throw err;
    }

    const now = Date.now();
    const pendingApproval = seerrResponse.status === 1;
    const seasonsKey =
      input.mediaType === 'tv' ? `tv:${normalizedSeasons.join(',')}` : 'movie';

    const record: SeerrRequestRecord = {
      serverKey: user.serverKey,
      userId: user.userId,
      mediaType: input.mediaType,
      tmdbId: input.tmdbId,
      seasonsKey,
      seerrRequestId: seerrResponse.id ?? null,
      seerrMediaId: seerrResponse.media?.id ?? null,
      title,
      seasons: normalizedSeasons,
      requestStatus: pendingApproval ? 'pending_approval' : 'approved',
      mediaStatus: seerrResponse.media?.status ?? (pendingApproval ? 2 : 3),
      isDownloading: Array.isArray(seerrResponse.media?.downloadStatus)
        && seerrResponse.media.downloadStatus.length > 0,
      downloadProgress: null,
      jellyfinItemId: null,
      isAutoRequested: Boolean(input.isAutoRequested),
      requestedAt: now,
      updatedAt: now
    };

    this.repo.upsertSeerrRequest(record);
    this.repo.clearSeerrCache(user.serverKey);
    this.repo.invalidateRecommendationCache(user.serverKey, user.userId);
    this.onInvalidateCache?.(user.serverKey, user.userId);

    return {
      request: record,
      availability: pendingApproval ? 'pending_approval' : 'requested',
      pendingApproval
    };
  }

  async syncUserRequests(
    user: VerifiedJellyfinUser,
    fetchImpl?: typeof fetch
  ): Promise<SeerrRequestRecord[]> {
    const cfg = this.repo.getSeerrConfig(user.serverKey);
    const records = this.repo.getSeerrRequestsForUser(user.serverKey, user.userId);
    if (!cfg.enabled || records.length === 0) {
      return records;
    }

    const client = this.createClient(user.serverKey, fetchImpl);
    const liveRequests = client ? await client.listRequests(50).catch(() => []) : [];
    const liveByReqId = new Map<number, (typeof liveRequests)[number]>();
    for (const lr of liveRequests) {
      liveByReqId.set(lr.id, lr);
    }

    const now = Date.now();
    const hasSyncedCatalog = this.repo.getUserCounts(user.serverKey, user.userId).accessibleItems > 0;
    const updated: SeerrRequestRecord[] = [];
    for (const rec of records) {
      const jfId = resolveJellyfinIdForExternal(
        this.repo,
        user.serverKey,
        user.userId,
        rec.mediaType,
        rec.tmdbId
      );
      const live = rec.seerrRequestId ? liveByReqId.get(rec.seerrRequestId) : undefined;
      const downloadArr = live?.media?.downloadStatus;
      const isDownloading = !jfId && Array.isArray(downloadArr) && downloadArr.length > 0;
      const nextDownloadProgress = isDownloading ? extractDownloadProgress(downloadArr) : null;
      const nextJellyfinItemId = jfId ?? (hasSyncedCatalog ? null : rec.jellyfinItemId);
      const nextStatus: SeerrRequestRecord['requestStatus'] = jfId
        ? 'available'
        : live?.status === 3
          ? 'declined'
          : live?.status === 1
            ? 'pending_approval'
            : live?.status === 2
              ? 'approved'
              : hasSyncedCatalog && rec.requestStatus === 'available'
                ? 'approved'
                : rec.requestStatus;

      const next: SeerrRequestRecord = {
        ...rec,
        requestStatus: nextStatus,
        mediaStatus: live?.media?.status ?? rec.mediaStatus,
        isDownloading,
        downloadProgress: nextDownloadProgress,
        jellyfinItemId: nextJellyfinItemId,
        updatedAt: now
      };
      this.repo.upsertSeerrRequest(next);
      updated.push(next);
    }
    return updated;
  }

  async syncAllActiveSeerrRequests(
    fetchImpl?: typeof fetch,
    onError?: (err: unknown, context: { serverKey: string; userId: string }) => void
  ): Promise<number> {
    const serverKeys = this.repo.getEnabledSeerrServerKeys();
    let synced = 0;
    for (const serverKey of serverKeys) {
      const pairs = this.repo.getAllSyncedUserPairs().filter((p) => p.serverKey === serverKey);
      for (const p of pairs) {
        const cfg = this.repo.getSeerrConfig(serverKey);
        if (!cfg.enabled) continue;
        try {
          await this.syncUserRequests(
            {
              serverUrl: cfg.baseUrl,
              serverKey,
              serverId: '',
              serverName: 'Jellyfin',
              userId: p.userId,
              username: p.userId,
              isAdmin: false,
              policyHash: ''
            },
            fetchImpl
          );
          synced += 1;
        } catch (err) {
          onError?.(err, { serverKey, userId: p.userId });
        }
      }
    }
    return synced;
  }

  /**
   * Explicitly opt-in, quota-guarded automatic request mode.
   * Disabled by default; never invoked from browse, scroll, or GET /api/recommendations.
   */
  async runOptInAutoRequestCheck(
    user: VerifiedJellyfinUser,
    candidates: Array<{ mediaType: SeerrMediaType; tmdbId: number }>,
    fetchImpl?: typeof fetch
  ): Promise<{ requestedCount: number; skippedReason?: string }> {
    const cfg = this.repo.getSeerrConfig(user.serverKey);
    if (!cfg.enabled || !cfg.autoRequestEnabled) {
      return { requestedCount: 0, skippedReason: 'auto_request_disabled' };
    }
    if (cfg.autoRequestQuotaDaily <= 0) {
      return { requestedCount: 0, skippedReason: 'zero_daily_quota' };
    }

    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const usedToday = this.repo.countAutoRequestsSince(user.serverKey, user.userId, dayAgo);
    let remaining = Math.max(0, cfg.autoRequestQuotaDaily - usedToday);
    if (remaining === 0) {
      return { requestedCount: 0, skippedReason: 'daily_quota_reached' };
    }

    let requestedCount = 0;
    for (const cand of candidates) {
      if (remaining <= 0) break;
      if (cand.mediaType === 'tv') continue; // Auto-requests avoid guessing multi-season TV selections
      try {
        await this.requestTitle(
          user,
          { mediaType: cand.mediaType, tmdbId: cand.tmdbId, isAutoRequested: true },
          fetchImpl
        );
        requestedCount += 1;
        remaining -= 1;
      } catch {
        // Duplicate or unmapped user skips cleanly.
      }
    }
    return { requestedCount };
  }
}

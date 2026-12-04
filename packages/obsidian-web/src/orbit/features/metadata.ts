import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { computeMetadataCompleteness } from '../core/normalization';
import { sha256Hex } from '../core/utilities';
import type { MediaFeatureRecord, UserAccessibleItemState } from '../core/types';

function toDecade(year: number | null): number | null {
  if (!year || year < 1880 || year > 2100) return null;
  return Math.floor(year / 10) * 10;
}

function parseProviderInt(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function ticksToMinutes(ticks?: number | null): number | null {
  if (typeof ticks !== 'number' || !Number.isFinite(ticks) || ticks <= 0) {
    return null;
  }
  return Math.round(ticks / 600_000_000);
}

function uniqueClean(values: Array<string | null | undefined>, max = 16): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= max) break;
  }
  return out;
}

function buildNeutralSummaryDto(dto: BaseItemDto): BaseItemDto {
  return {
    Id: dto.Id,
    Name: dto.Name,
    Type: dto.Type,
    Overview: typeof dto.Overview === 'string' ? dto.Overview.slice(0, 600) : undefined,
    Genres: dto.Genres?.slice(0, 8),
    Studios: dto.Studios?.slice(0, 4).map((s) => ({ Id: s.Id, Name: s.Name })),
    ProductionYear: dto.ProductionYear,
    PremiereDate: dto.PremiereDate,
    DateCreated: dto.DateCreated,
    OfficialRating: dto.OfficialRating,
    CommunityRating: dto.CommunityRating,
    CriticRating: dto.CriticRating,
    RunTimeTicks: dto.RunTimeTicks,
    ImageTags: dto.ImageTags,
    BackdropImageTags: dto.BackdropImageTags,
    ImageBlurHashes: dto.ImageBlurHashes,
    MediaSources: dto.MediaSources?.slice(0, 1).map((ms) => ({
      Id: ms.Id,
      Container: ms.Container,
      VideoType: ms.VideoType,
      MediaStreams: ms.MediaStreams?.slice(0, 4).map((stream) => ({
        Type: stream.Type,
        Codec: stream.Codec,
        Width: stream.Width,
        Height: stream.Height,
        VideoRangeType: stream.VideoRangeType,
        VideoRange: stream.VideoRange,
        ChannelLayout: stream.ChannelLayout
      }))
    }))
  };
}

export function normalizeJellyfinItem(
  serverKey: string,
  dto: BaseItemDto,
  now = Date.now()
): MediaFeatureRecord | null {
  if (!dto.Id) return null;
  if (dto.Type !== 'Movie' && dto.Type !== 'Series') return null;

  const title = (dto.Name ?? 'Untitled').trim() || 'Untitled';
  const overview = typeof dto.Overview === 'string' ? dto.Overview.trim() : '';
  const genres = uniqueClean(dto.Genres ?? [], 10);
  const tags = uniqueClean(dto.Tags ?? [], 16);

  const people = dto.People ?? [];
  const directors = uniqueClean(
    people
      .filter((p) => (p.Type ?? '').toLowerCase() === 'director')
      .map((p) => p.Name),
    4
  );
  const cast = uniqueClean(
    people
      .filter((p) => {
        const t = (p.Type ?? '').toLowerCase();
        return t === 'actor' || t === 'gueststar' || t === '';
      })
      .map((p) => p.Name),
    8
  );

  const studios = uniqueClean((dto.Studios ?? []).map((s) => s.Name), 6);
  const productionYear =
    typeof dto.ProductionYear === 'number' && Number.isFinite(dto.ProductionYear)
      ? dto.ProductionYear
      : null;
  const decade = toDecade(productionYear);
  const runtimeMinutes = ticksToMinutes(dto.RunTimeTicks);
  const communityRating =
    typeof dto.CommunityRating === 'number' && Number.isFinite(dto.CommunityRating)
      ? dto.CommunityRating
      : null;
  const criticRating =
    typeof dto.CriticRating === 'number' && Number.isFinite(dto.CriticRating)
      ? dto.CriticRating
      : null;
  const dateCreatedMs = dto.DateCreated ? Date.parse(dto.DateCreated) || 0 : 0;

  const collectionId = dto.ParentId ?? dto.SeriesId ?? null;
  const collectionName = (dto as { ParentLogoItemId?: string; SeriesName?: string }).SeriesName ?? null;
  const providerIds = dto.ProviderIds ?? {};
  const tmdbId = parseProviderInt(providerIds.Tmdb ?? providerIds.tmdb);
  const tvdbId = parseProviderInt(providerIds.Tvdb ?? providerIds.tvdb);

  const completeness = computeMetadataCompleteness({
    overview,
    genres,
    tags,
    directors,
    cast,
    studios,
    productionYear,
    runtimeMinutes
  });

  const contentPayload = JSON.stringify({
    title,
    mediaType: dto.Type,
    overview,
    genres,
    tags,
    directors,
    cast,
    studios,
    productionYear,
    runtimeMinutes,
    communityRating,
    criticRating,
    officialRating: dto.OfficialRating ?? null,
    collectionId,
    tmdbId,
    tvdbId
  });

  const contentHash = sha256Hex(contentPayload).slice(0, 24);
  const neutralSummary = buildNeutralSummaryDto(dto);

  return {
    itemId: dto.Id,
    serverKey,
    mediaType: dto.Type,
    title,
    overview,
    genres,
    tags,
    directors,
    cast,
    studios,
    collectionId,
    collectionName,
    tmdbId,
    tvdbId,
    productionYear,
    premiereDate: dto.PremiereDate ?? null,
    decade,
    runtimeMinutes,
    communityRating,
    criticRating,
    officialRating: dto.OfficialRating ?? null,
    dateCreatedMs,
    hasPrimaryImage: Boolean(dto.ImageTags?.Primary),
    hasBackdropImage: Boolean(dto.BackdropImageTags?.length),
    hasThumbImage: Boolean(dto.ImageTags?.Thumb),
    completeness,
    contentHash,
    rawSummaryJson: JSON.stringify(neutralSummary),
    updatedAt: now,
    isDeleted: false
  };
}

export function extractUserItemState(
  dto: BaseItemDto,
  seriesEpisodeAgg?: { completed: number; inProgress: number; lastPlayedMs: number | null },
  now = Date.now()
): UserAccessibleItemState | null {
  if (!dto.Id) return null;
  const ud = dto.UserData;
  const ownLastPlayed = ud?.LastPlayedDate ? Date.parse(ud.LastPlayedDate) || null : null;
  const lastPlayedMs =
    ownLastPlayed && seriesEpisodeAgg?.lastPlayedMs
      ? Math.max(ownLastPlayed, seriesEpisodeAgg.lastPlayedMs)
      : (ownLastPlayed ?? seriesEpisodeAgg?.lastPlayedMs ?? null);

  return {
    itemId: dto.Id,
    played: Boolean(ud?.Played),
    isFavorite: Boolean(ud?.IsFavorite),
    likes: typeof ud?.Likes === 'boolean' ? ud.Likes : null,
    playCount: typeof ud?.PlayCount === 'number' ? ud.PlayCount : 0,
    lastPlayedMs,
    playbackPositionTicks: typeof ud?.PlaybackPositionTicks === 'number' ? ud.PlaybackPositionTicks : 0,
    completedEpisodeCount: seriesEpisodeAgg?.completed ?? 0,
    inProgressEpisodeCount: seriesEpisodeAgg?.inProgress ?? 0,
    updatedAt: now
  };
}

export function materializeItemDto(
  feature: MediaFeatureRecord,
  userState: UserAccessibleItemState
): BaseItemDto {
  let base: BaseItemDto;
  try {
    base = JSON.parse(feature.rawSummaryJson) as BaseItemDto;
  } catch {
    base = {
      Id: feature.itemId,
      Name: feature.title,
      Type: feature.mediaType
    };
  }

  return {
    ...base,
    Id: feature.itemId,
    Name: base.Name ?? feature.title,
    Type: base.Type ?? feature.mediaType,
    Genres: base.Genres ?? feature.genres,
    UserData: {
      Key: feature.itemId,
      Played: userState.played,
      IsFavorite: userState.isFavorite,
      Likes: userState.likes,
      PlayCount: userState.playCount,
      LastPlayedDate: userState.lastPlayedMs
        ? new Date(userState.lastPlayedMs).toISOString()
        : undefined,
      PlaybackPositionTicks: userState.playbackPositionTicks
    }
  };
}

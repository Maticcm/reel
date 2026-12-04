import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import type { VerifiedJellyfinUser } from '../core/types';
import { OrbitAuthError } from '../ingestion/jellyfin-auth';
import type { OrbitMusicRepository } from './repository';
import type { MusicFeatureRecord, MusicUserItemState, OrbitMusicKind } from './types';

function compactMusicDto(dto: BaseItemDto): BaseItemDto {
  return {
    Id: dto.Id,
    Name: dto.Name,
    Type: dto.Type,
    Artists: dto.Artists?.slice(0, 6),
    AlbumArtist: dto.AlbumArtist,
    ArtistItems: dto.ArtistItems?.slice(0, 6),
    AlbumArtists: dto.AlbumArtists?.slice(0, 4),
    Album: dto.Album,
    AlbumId: dto.AlbumId,
    AlbumPrimaryImageTag: dto.AlbumPrimaryImageTag,
    Genres: dto.Genres?.slice(0, 6),
    ProductionYear: dto.ProductionYear,
    IndexNumber: dto.IndexNumber,
    ParentIndexNumber: dto.ParentIndexNumber,
    RunTimeTicks: dto.RunTimeTicks,
    ImageTags: dto.ImageTags,
    BackdropImageTags: dto.BackdropImageTags?.slice(0, 1),
    ImageBlurHashes: dto.ImageBlurHashes,
    DateCreated: dto.DateCreated,
    UserData: dto.UserData
  };
}

export function normalizeMusicDto(
  serverKey: string,
  dto: BaseItemDto,
  now = Date.now()
): { feature: MusicFeatureRecord; userState: MusicUserItemState } | null {
  if (!dto.Id) return null;
  if (dto.Type !== 'Audio' && dto.Type !== 'MusicAlbum' && dto.Type !== 'MusicArtist') {
    return null;
  }

  const artistNames = [
    ...(dto.Artists ?? []),
    ...(dto.AlbumArtists ?? []).map((a) => a.Name ?? ''),
    ...(dto.ArtistItems ?? []).map((a) => a.Name ?? ''),
    dto.AlbumArtist ?? ''
  ]
    .map((s) => s.trim())
    .filter((s, idx, arr) => Boolean(s) && arr.indexOf(s) === idx)
    .slice(0, 8);

  const artistIds = [
    ...(dto.AlbumArtists ?? []).map((a) => a.Id ?? ''),
    ...(dto.ArtistItems ?? []).map((a) => a.Id ?? '')
  ]
    .map((s) => s.trim())
    .filter((s, idx, arr) => Boolean(s) && arr.indexOf(s) === idx)
    .slice(0, 8);

  const compact = compactMusicDto(dto);
  const ud = dto.UserData;

  return {
    feature: {
      serverKey,
      itemId: dto.Id,
      kind: dto.Type as OrbitMusicKind,
      title: (dto.Name ?? 'Untitled').trim() || 'Untitled',
      artistNames,
      artistIds,
      albumId: dto.AlbumId ?? null,
      albumName: dto.Album ?? null,
      genres: (dto.Genres ?? []).map((g) => g.trim()).filter(Boolean).slice(0, 8),
      productionYear: typeof dto.ProductionYear === 'number' ? dto.ProductionYear : null,
      trackNumber: typeof dto.IndexNumber === 'number' ? dto.IndexNumber : null,
      discNumber: typeof dto.ParentIndexNumber === 'number' ? dto.ParentIndexNumber : null,
      runtimeTicks: typeof dto.RunTimeTicks === 'number' ? dto.RunTimeTicks : null,
      dateCreatedMs: dto.DateCreated ? Date.parse(dto.DateCreated) || 0 : 0,
      rawDtoJson: JSON.stringify(compact),
      updatedAt: now
    },
    userState: {
      itemId: dto.Id,
      played: Boolean(ud?.Played),
      isFavorite: Boolean(ud?.IsFavorite),
      playCount: typeof ud?.PlayCount === 'number' ? ud.PlayCount : 0,
      lastPlayedMs: ud?.LastPlayedDate ? Date.parse(ud.LastPlayedDate) || null : null,
      updatedAt: now
    }
  };
}

export async function syncUserMusicCatalog(
  repo: OrbitMusicRepository,
  user: VerifiedJellyfinUser,
  accessToken: string,
  options?: { fetchImpl?: typeof fetch; maxItems?: number }
): Promise<{ itemCount: number; policyHash: string }> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const maxItems = options?.maxItems ?? 1500;
  const now = Date.now();
  const pageSize = 300;
  let startIndex = 0;
  let total = Number.POSITIVE_INFINITY;
  const raw: BaseItemDto[] = [];

  const authHeaders = {
    Accept: 'application/json',
    Authorization: `MediaBrowser Client="Obsidian", Device="Obsidian ORBIT Music", DeviceId="obsidian-orbit-server", Version="1.0.0", Token="${accessToken}"`,
    'X-Emby-Token': accessToken
  };

  while (startIndex < total && raw.length < maxItems) {
    const params = new URLSearchParams({
      IncludeItemTypes: 'Audio,MusicAlbum,MusicArtist',
      Recursive: 'true',
      StartIndex: String(startIndex),
      Limit: String(pageSize),
      SortBy: 'DateCreated,SortName',
      SortOrder: 'Descending',
      Fields: 'Genres,DateCreated,ParentId,MediaSources'
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await fetchImpl(
        `${user.serverUrl}/Users/${encodeURIComponent(user.userId)}/Items?${params.toString()}`,
        { headers: authHeaders, redirect: 'error', signal: controller.signal }
      );
      if (res.status === 401 || res.status === 403) {
        throw new OrbitAuthError('Session expired syncing music library.', res.status);
      }
      if (!res.ok) {
        throw new Error(`Jellyfin returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as { Items?: BaseItemDto[]; TotalRecordCount?: number };
      const batch = data.Items ?? [];
      raw.push(...batch);
      total = typeof data.TotalRecordCount === 'number' ? data.TotalRecordCount : batch.length;
      if (batch.length === 0 || batch.length < pageSize) break;
      startIndex += batch.length;
    } finally {
      clearTimeout(timer);
    }
  }

  const features: MusicFeatureRecord[] = [];
  const states: MusicUserItemState[] = [];
  for (const dto of raw) {
    const norm = normalizeMusicDto(user.serverKey, dto, now);
    if (!norm) continue;
    features.push(norm.feature);
    states.push(norm.userState);
  }

  repo.upsertMusicFeatures(features);
  const snap = repo.replaceUserMusicSnapshot(user.serverKey, user.userId, states);
  const compositePolicyHash = `${user.policyHash}:${snap.accessibleHash}`;
  repo.saveSyncState(user.serverKey, user.userId, now, snap.count, compositePolicyHash);

  return { itemCount: snap.count, policyHash: compositePolicyHash };
}

import type { Api } from '@jellyfin/sdk';
import { isAxiosError } from 'axios';
import {
  BaseItemKind,
  ItemFields,
  ItemFilter,
  ItemSortBy,
  MediaType,
  SortOrder,
  type BaseItemDto,
  type LyricDto
} from '@jellyfin/sdk/lib/generated-client';
import { getArtistApi } from '@jellyfin/sdk/lib/utils/api/artist-api';
import { getGenreApi } from '@jellyfin/sdk/lib/utils/api/genre-api';
import { getInstantMixApi } from '@jellyfin/sdk/lib/utils/api/instant-mix-api';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getLyricApi } from '@jellyfin/sdk/lib/utils/api/lyric-api';
import { getPlaylistApi } from '@jellyfin/sdk/lib/utils/api/playlist-api';
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api';
import { getUserViewApi } from '@jellyfin/sdk/lib/utils/api/user-view-api';
import { isSymbolOnlySearch, matchesLiteralSymbolQuery } from './search';

const MUSIC_ITEM_FIELDS: ItemFields[] = [
  ItemFields.Genres,
  ItemFields.MediaSources,
  ItemFields.PrimaryImageAspectRatio
];

export const musicQueryKeys = {
  all: ['obsidian', 'music'] as const,
  home: (serverUrl: string | undefined, userId: string | undefined) =>
    ['obsidian', 'music', 'home', serverUrl ?? '', userId ?? ''] as const,
  album: (serverUrl: string | undefined, userId: string | undefined, albumId: string) =>
    ['obsidian', 'music', 'album', serverUrl ?? '', userId ?? '', albumId] as const,
  artist: (serverUrl: string | undefined, userId: string | undefined, artistId: string) =>
    ['obsidian', 'music', 'artist', serverUrl ?? '', userId ?? '', artistId] as const,
  genre: (serverUrl: string | undefined, userId: string | undefined, genreName: string) =>
    ['obsidian', 'music', 'genre', serverUrl ?? '', userId ?? '', genreName] as const,
  search: (serverUrl: string | undefined, userId: string | undefined, term: string) =>
    ['obsidian', 'music', 'search', serverUrl ?? '', userId ?? '', term] as const,
  favorites: (serverUrl: string | undefined, userId: string | undefined) =>
    ['obsidian', 'music', 'favorites', serverUrl ?? '', userId ?? ''] as const,
  playlists: (serverUrl: string | undefined, userId: string | undefined) =>
    ['obsidian', 'music', 'playlists', serverUrl ?? '', userId ?? ''] as const,
  playlistDetail: (serverUrl: string | undefined, userId: string | undefined, playlistId: string) =>
    ['obsidian', 'music', 'playlist', serverUrl ?? '', userId ?? '', playlistId] as const
};

export function getTrackArtistLabel(item: Pick<BaseItemDto, 'Artists' | 'ArtistItems' | 'AlbumArtist' | 'AlbumArtists'>): string {
  if (item.Artists && item.Artists.length > 0) {
    return item.Artists.join(', ');
  }
  const artistNames = (item.ArtistItems ?? [])
    .map((a) => a.Name)
    .filter((name): name is string => Boolean(name));
  if (artistNames.length > 0) {
    return artistNames.join(', ');
  }
  if (item.AlbumArtist) {
    return item.AlbumArtist;
  }
  const albumArtistNames = (item.AlbumArtists ?? [])
    .map((a) => a.Name)
    .filter((name): name is string => Boolean(name));
  if (albumArtistNames.length > 0) {
    return albumArtistNames.join(', ');
  }
  return 'Unknown Artist';
}

export function sortAlbumTracks(tracks: BaseItemDto[]): BaseItemDto[] {
  return [...tracks].sort((a, b) => {
    const discA = a.ParentIndexNumber && a.ParentIndexNumber > 0 ? a.ParentIndexNumber : 1;
    const discB = b.ParentIndexNumber && b.ParentIndexNumber > 0 ? b.ParentIndexNumber : 1;
    if (discA !== discB) return discA - discB;

    const idxA = a.IndexNumber ?? Number.MAX_SAFE_INTEGER;
    const idxB = b.IndexNumber ?? Number.MAX_SAFE_INTEGER;
    if (idxA !== idxB) return idxA - idxB;

    return (a.Name ?? '').localeCompare(b.Name ?? '', undefined, { numeric: true });
  });
}

export interface DiscTrackGroup {
  discNumber: number;
  label: string;
  tracks: BaseItemDto[];
}

export function groupTracksByDisc(tracks: BaseItemDto[]): DiscTrackGroup[] {
  const sorted = sortAlbumTracks(tracks);
  const byDisc = new Map<number, BaseItemDto[]>();

  for (const track of sorted) {
    const disc = track.ParentIndexNumber && track.ParentIndexNumber > 0 ? track.ParentIndexNumber : 1;
    const list = byDisc.get(disc);
    if (list) {
      list.push(track);
    } else {
      byDisc.set(disc, [track]);
    }
  }

  return Array.from(byDisc.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([discNumber, discTracks]) => ({
      discNumber,
      label: `Disc ${discNumber}`,
      tracks: discTracks
    }));
}

export function normalizeMusicGenres(rawGenres: string[], maxCount = 18): string[] {
  const seen = new Map<string, string>();

  for (const entry of rawGenres) {
    for (const part of entry.split(/[;,]/)) {
      const cleaned = part.replace(/\s+/g, ' ').trim();
      if (!cleaned || cleaned.length > 28) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, cleaned);
      }
      if (seen.size >= maxCount) {
        return Array.from(seen.values());
      }
    }
  }

  return Array.from(seen.values());
}

export function buildMusicStreamUrl(
  serverUrl: string,
  accessToken: string,
  deviceId: string,
  userId: string,
  trackId: string,
  fallbackTranscode = false
): string {
  const cleanServer = serverUrl.replace(/\/+$/, '');
  if (fallbackTranscode) {
    const params = new URLSearchParams({
      Static: 'false',
      AudioCodec: 'mp3',
      AudioBitRate: '320000',
      DeviceId: deviceId,
      ApiKey: accessToken
    });
    return `${cleanServer}/Audio/${encodeURIComponent(trackId)}/stream.mp3?${params.toString()}`;
  }

  const params = new URLSearchParams({
    UserId: userId,
    DeviceId: deviceId,
    MaxStreamingBitrate: '140000000',
    Container: 'opus,webm|opus,mp3,aac,m4a|aac,m4b|aac,flac,alac,m4a|alac,webma,webm|webma,wav,ogg',
    TranscodingContainer: 'mp3',
    TranscodingProtocol: 'http',
    AudioCodec: 'mp3',
    AudioBitRate: '320000',
    ApiKey: accessToken
  });
  return `${cleanServer}/Audio/${encodeURIComponent(trackId)}/universal?${params.toString()}`;
}

export interface MusicHomeData {
  musicLibraryId: string | null;
  recentAlbums: BaseItemDto[];
  frequentTracks: BaseItemDto[];
  recentlyPlayedTracks: BaseItemDto[];
  artists: BaseItemDto[];
  genres: string[];
  playlists: BaseItemDto[];
  totalAlbumCount: number;
}

export async function fetchMusicHome(
  api: Api,
  userId: string,
  signal?: AbortSignal
): Promise<MusicHomeData> {
  const userViewApi = getUserViewApi(api);
  const libraryApi = getLibraryApi(api);
  const artistApi = getArtistApi(api);
  const genreApi = getGenreApi(api);

  const viewsRes = await userViewApi.getUserViews({ userId }, { signal }).catch(() => null);
  const musicView = (viewsRes?.data.Items ?? []).find((v) => v.CollectionType === 'music') ?? null;
  const musicLibraryId = musicView?.Id ?? null;

  const [
    recentAlbumsRes,
    frequentTracksRes,
    recentPlayedRes,
    artistsRes,
    playlistsRes,
    genresRes
  ] = await Promise.all([
    libraryApi.getItems(
      {
        userId,
        parentId: musicLibraryId ?? undefined,
        includeItemTypes: [BaseItemKind.MusicAlbum],
        recursive: true,
        sortBy: [ItemSortBy.DateCreated, ItemSortBy.SortName],
        sortOrder: [SortOrder.Descending, SortOrder.Ascending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 18
      },
      { signal }
    ),
    libraryApi.getItems(
      {
        userId,
        parentId: musicLibraryId ?? undefined,
        includeItemTypes: [BaseItemKind.Audio],
        recursive: true,
        sortBy: [ItemSortBy.PlayCount, ItemSortBy.Random],
        sortOrder: [SortOrder.Descending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 20
      },
      { signal }
    ),
    libraryApi.getItems(
      {
        userId,
        parentId: musicLibraryId ?? undefined,
        includeItemTypes: [BaseItemKind.Audio],
        recursive: true,
        filters: [ItemFilter.IsPlayed],
        sortBy: [ItemSortBy.DatePlayed, ItemSortBy.DateCreated],
        sortOrder: [SortOrder.Descending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 16
      },
      { signal }
    ),
    artistApi
      .getAlbumArtists(
        {
          userId,
          parentId: musicLibraryId ?? undefined,
          sortBy: [ItemSortBy.SortName],
          sortOrder: [SortOrder.Ascending],
          enableUserData: true,
          limit: 18
        },
        { signal }
      )
      .catch(() => null),
    libraryApi.getItems(
      {
        userId,
        includeItemTypes: [BaseItemKind.Playlist],
        recursive: true,
        sortBy: [ItemSortBy.DateCreated, ItemSortBy.SortName],
        sortOrder: [SortOrder.Descending, SortOrder.Ascending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 12
      },
      { signal }
    ),
    genreApi
      .getGenres(
        {
          userId,
          parentId: musicLibraryId ?? undefined,
          includeItemTypes: [BaseItemKind.MusicAlbum, BaseItemKind.Audio],
          sortBy: [ItemSortBy.SortName],
          sortOrder: [SortOrder.Ascending],
          limit: 24
        },
        { signal }
      )
      .catch(() => null)
  ]);

  const recentAlbums = recentAlbumsRes.data.Items ?? [];
  const frequentTracks = frequentTracksRes.data.Items ?? [];
  const recentlyPlayedTracks = recentPlayedRes.data.Items ?? [];
  let artists = artistsRes?.data.Items ?? [];

  if (artists.length === 0) {
    const fallbackArtists = await artistApi
      .getArtists(
        {
          userId,
          parentId: musicLibraryId ?? undefined,
          sortBy: [ItemSortBy.SortName],
          sortOrder: [SortOrder.Ascending],
          enableUserData: true,
          limit: 18
        },
        { signal }
      )
      .catch(() => null);
    artists = fallbackArtists?.data.Items ?? [];
  }

  const playlists = (playlistsRes.data.Items ?? []).filter(
    (p) => !p.MediaType || p.MediaType === MediaType.Audio
  );

  const rawGenres: string[] = [];
  for (const g of genresRes?.data.Items ?? []) {
    if (g.Name) rawGenres.push(g.Name);
  }
  for (const item of [...recentAlbums, ...frequentTracks]) {
    for (const g of item.Genres ?? []) {
      if (g) rawGenres.push(g);
    }
  }

  return {
    musicLibraryId,
    recentAlbums,
    frequentTracks,
    recentlyPlayedTracks,
    artists,
    genres: normalizeMusicGenres(rawGenres, 18),
    playlists,
    totalAlbumCount: recentAlbumsRes.data.TotalRecordCount ?? recentAlbums.length
  };
}

export interface AlbumDetailData {
  album: BaseItemDto;
  tracks: BaseItemDto[];
  artistId: string | null;
  moreByArtist: BaseItemDto[];
}

export async function fetchAlbumDetail(
  api: Api,
  userId: string,
  albumId: string,
  signal?: AbortSignal
): Promise<AlbumDetailData> {
  const libraryApi = getLibraryApi(api);
  const [albumRes, tracksRes] = await Promise.all([
    libraryApi.getItem({ itemId: albumId, userId }, { signal }),
    libraryApi.getItems(
      {
        userId,
        parentId: albumId,
        includeItemTypes: [BaseItemKind.Audio],
        recursive: true,
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 500
      },
      { signal }
    )
  ]);

  const album = albumRes.data;
  const tracks = sortAlbumTracks(tracksRes.data.Items ?? []);
  const artistId = album.AlbumArtists?.[0]?.Id ?? album.ArtistItems?.[0]?.Id ?? tracks[0]?.AlbumArtists?.[0]?.Id ?? tracks[0]?.ArtistItems?.[0]?.Id ?? null;

  let moreByArtist: BaseItemDto[] = [];
  if (artistId) {
    const moreRes = await libraryApi
      .getItems(
        {
          userId,
          albumArtistIds: [artistId],
          includeItemTypes: [BaseItemKind.MusicAlbum],
          recursive: true,
          fields: MUSIC_ITEM_FIELDS,
          enableUserData: true,
          limit: 12
        },
        { signal }
      )
      .catch(() => null);
    moreByArtist = (moreRes?.data.Items ?? []).filter((a) => a.Id !== albumId);
  }

  return { album, tracks, artistId, moreByArtist };
}

export interface ArtistDetailData {
  artist: BaseItemDto;
  topTracks: BaseItemDto[];
  albums: BaseItemDto[];
  similarArtists: BaseItemDto[];
}

export async function fetchArtistDetail(
  api: Api,
  userId: string,
  artistId: string,
  signal?: AbortSignal
): Promise<ArtistDetailData> {
  const libraryApi = getLibraryApi(api);
  const [artistRes, tracksRes, albumsRes, similarRes] = await Promise.all([
    libraryApi.getItem({ itemId: artistId, userId }, { signal }),
    libraryApi.getItems(
      {
        userId,
        artistIds: [artistId],
        includeItemTypes: [BaseItemKind.Audio],
        recursive: true,
        sortBy: [ItemSortBy.PlayCount, ItemSortBy.SortName],
        sortOrder: [SortOrder.Descending, SortOrder.Ascending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 25
      },
      { signal }
    ),
    libraryApi.getItems(
      {
        userId,
        albumArtistIds: [artistId],
        includeItemTypes: [BaseItemKind.MusicAlbum],
        recursive: true,
        sortBy: [ItemSortBy.PremiereDate, ItemSortBy.SortName],
        sortOrder: [SortOrder.Descending, SortOrder.Ascending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 50
      },
      { signal }
    ),
    libraryApi.getSimilarArtists({ itemId: artistId, userId, limit: 12 }, { signal }).catch(() => null)
  ]);

  let albums = albumsRes.data.Items ?? [];
  if (albums.length === 0) {
    const fallbackAlbums = await libraryApi
      .getItems(
        {
          userId,
          artistIds: [artistId],
          includeItemTypes: [BaseItemKind.MusicAlbum],
          recursive: true,
          sortBy: [ItemSortBy.PremiereDate, ItemSortBy.SortName],
          sortOrder: [SortOrder.Descending, SortOrder.Ascending],
          fields: MUSIC_ITEM_FIELDS,
          enableUserData: true,
          limit: 50
        },
        { signal }
      )
      .catch(() => null);
    albums = fallbackAlbums?.data.Items ?? [];
  }

  return {
    artist: artistRes.data,
    topTracks: tracksRes.data.Items ?? [],
    albums,
    similarArtists: similarRes?.data.Items ?? []
  };
}

export interface MusicGenreData {
  genreName: string;
  failedCategory: 'Albums' | 'Songs' | null;
  albums: BaseItemDto[];
  tracks: BaseItemDto[];
}

export async function fetchMusicGenreDetail(
  api: Api,
  userId: string,
  genreName: string,
  signal?: AbortSignal
): Promise<MusicGenreData> {
  const libraryApi = getLibraryApi(api);
  const [albumsRes, tracksRes] = await Promise.allSettled([
    libraryApi.getItems(
      {
        userId,
        genres: [genreName],
        includeItemTypes: [BaseItemKind.MusicAlbum],
        recursive: true,
        sortBy: [ItemSortBy.SortName],
        sortOrder: [SortOrder.Ascending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 36
      },
      { signal }
    ),
    libraryApi.getItems(
      {
        userId,
        genres: [genreName],
        includeItemTypes: [BaseItemKind.Audio],
        recursive: true,
        sortBy: [ItemSortBy.PlayCount, ItemSortBy.SortName],
        sortOrder: [SortOrder.Descending, SortOrder.Ascending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 40
      },
      { signal }
    )
  ]);

  signal?.throwIfAborted();
  for (const result of [albumsRes, tracksRes]) {
    if (result.status === 'rejected' && isAxiosError(result.reason) && result.reason.response?.status === 401) {
      throw result.reason;
    }
  }
  if (albumsRes.status === 'rejected' && tracksRes.status === 'rejected') throw albumsRes.reason;

  return {
    genreName,
    failedCategory: albumsRes.status === 'rejected' ? 'Albums' : tracksRes.status === 'rejected' ? 'Songs' : null,
    albums: albumsRes.status === 'fulfilled' ? albumsRes.value.data.Items ?? [] : [],
    tracks: tracksRes.status === 'fulfilled' ? tracksRes.value.data.Items ?? [] : []
  };
}

export interface MusicSearchData {
  failedCategories: string[];
  tracks: BaseItemDto[];
  albums: BaseItemDto[];
  artists: BaseItemDto[];
  playlists: BaseItemDto[];
}

export async function fetchMusicSearch(
  api: Api,
  userId: string,
  term: string,
  signal?: AbortSignal
): Promise<MusicSearchData> {
  const clean = term.trim();
  if (!clean) {
    return { tracks: [], albums: [], artists: [], playlists: [], failedCategories: [] };
  }

  const libraryApi = getLibraryApi(api);
  const artistApi = getArtistApi(api);

  const results = await Promise.allSettled([
    libraryApi.getItems(
      {
        userId,
        searchTerm: clean,
        includeItemTypes: [BaseItemKind.Audio],
        recursive: true,
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 30
      },
      { signal }
    ),
    libraryApi.getItems(
      {
        userId,
        searchTerm: clean,
        includeItemTypes: [BaseItemKind.MusicAlbum],
        recursive: true,
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 24
      },
      { signal }
    ),
    artistApi.getArtists(
      {
        userId,
        searchTerm: clean,
        enableUserData: true,
        limit: 18
      },
      { signal }
    ),
    libraryApi.getItems(
      {
        userId,
        searchTerm: clean,
        includeItemTypes: [BaseItemKind.Playlist],
        recursive: true,
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 12
      },
      { signal }
    )
  ]);

  signal?.throwIfAborted();
  for (const result of results) {
    if (result.status === 'rejected' && isAxiosError(result.reason) && result.reason.response?.status === 401) {
      throw result.reason;
    }
  }
  const [tracksRes, albumsRes, artistsRes, playlistsRes] = results;
  if (tracksRes.status === 'rejected' && results.every((result) => result.status === 'rejected')) {
    throw tracksRes.reason;
  }

  const failedCategories = Object.entries({
    Songs: tracksRes,
    Albums: albumsRes,
    Artists: artistsRes,
    Playlists: playlistsRes
  }).flatMap(([category, result]) => result.status === 'rejected' ? [category] : []);
  const getItems = (result: typeof tracksRes) =>
    result.status === 'fulfilled' ? result.value.data.Items ?? [] : [];
  const symbolOnly = isSymbolOnlySearch(clean);
  const filterItems = (items: BaseItemDto[]) =>
    symbolOnly ? items.filter((item) => matchesLiteralSymbolQuery(item, clean)) : items;

  return {
    tracks: filterItems(getItems(tracksRes)),
    albums: filterItems(getItems(albumsRes)),
    artists: filterItems(getItems(artistsRes)),
    playlists: filterItems(
      getItems(playlistsRes).filter((p) => !p.MediaType || p.MediaType === MediaType.Audio)
    ),
    failedCategories
  };
}

export interface MusicFavoritesData {
  tracks: BaseItemDto[];
  albums: BaseItemDto[];
  artists: BaseItemDto[];
}

export async function fetchMusicFavorites(
  api: Api,
  userId: string,
  signal?: AbortSignal
): Promise<MusicFavoritesData> {
  const libraryApi = getLibraryApi(api);
  const artistApi = getArtistApi(api);

  const [tracksRes, albumsRes, artistsRes] = await Promise.all([
    libraryApi.getItems(
      {
        userId,
        includeItemTypes: [BaseItemKind.Audio],
        isFavorite: true,
        recursive: true,
        sortBy: [ItemSortBy.SortName],
        sortOrder: [SortOrder.Ascending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 100
      },
      { signal }
    ),
    libraryApi.getItems(
      {
        userId,
        includeItemTypes: [BaseItemKind.MusicAlbum],
        isFavorite: true,
        recursive: true,
        sortBy: [ItemSortBy.SortName],
        sortOrder: [SortOrder.Ascending],
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true,
        limit: 50
      },
      { signal }
    ),
    artistApi
      .getArtists(
        {
          userId,
          isFavorite: true,
          sortBy: [ItemSortBy.SortName],
          sortOrder: [SortOrder.Ascending],
          enableUserData: true,
          limit: 50
        },
        { signal }
      )
      .catch(() => null)
  ]);

  return {
    tracks: tracksRes.data.Items ?? [],
    albums: albumsRes.data.Items ?? [],
    artists: artistsRes?.data.Items ?? []
  };
}

export async function fetchMusicPlaylists(
  api: Api,
  userId: string,
  signal?: AbortSignal
): Promise<BaseItemDto[]> {
  const libraryApi = getLibraryApi(api);
  const res = await libraryApi.getItems(
    {
      userId,
      includeItemTypes: [BaseItemKind.Playlist],
      recursive: true,
      sortBy: [ItemSortBy.SortName],
      sortOrder: [SortOrder.Ascending],
      fields: MUSIC_ITEM_FIELDS,
      enableUserData: true,
      limit: 100
    },
    { signal }
  );
  return (res.data.Items ?? []).filter((p) => !p.MediaType || p.MediaType === MediaType.Audio);
}

export interface PlaylistDetailData {
  playlist: BaseItemDto;
  tracks: BaseItemDto[];
}

export async function fetchPlaylistDetail(
  api: Api,
  userId: string,
  playlistId: string,
  signal?: AbortSignal
): Promise<PlaylistDetailData> {
  const libraryApi = getLibraryApi(api);
  const playlistApi = getPlaylistApi(api);

  const [playlistRes, itemsRes] = await Promise.all([
    libraryApi.getItem({ itemId: playlistId, userId }, { signal }),
    playlistApi.getPlaylistItems(
      {
        playlistId,
        userId,
        fields: MUSIC_ITEM_FIELDS,
        enableUserData: true
      },
      { signal }
    )
  ]);

  return {
    playlist: playlistRes.data,
    tracks: itemsRes.data.Items ?? []
  };
}

export async function createMusicPlaylist(
  api: Api,
  userId: string,
  name: string,
  ids: string[] = []
): Promise<string | null> {
  const playlistApi = getPlaylistApi(api);
  const res = await playlistApi.createPlaylist({
    name,
    userId,
    ids: ids.length > 0 ? ids : undefined,
    mediaType: MediaType.Audio,
    createPlaylistDto: {
      Name: name,
      Ids: ids,
      UserId: userId,
      MediaType: MediaType.Audio
    }
  });
  return res.data.Id ?? null;
}

export async function addTracksToPlaylist(
  api: Api,
  playlistId: string,
  userId: string,
  ids: string[]
): Promise<void> {
  if (ids.length === 0) return;
  const playlistApi = getPlaylistApi(api);
  await playlistApi.addItemToPlaylist({
    playlistId,
    userId,
    ids
  });
}

export async function removeTracksFromPlaylist(
  api: Api,
  playlistId: string,
  entryIds: string[]
): Promise<void> {
  if (entryIds.length === 0) return;
  const playlistApi = getPlaylistApi(api);
  await playlistApi.removeItemFromPlaylist({
    playlistId,
    entryIds
  });
}

export async function movePlaylistTrack(
  api: Api,
  playlistId: string,
  entryId: string,
  newIndex: number
): Promise<void> {
  const playlistApi = getPlaylistApi(api);
  await playlistApi.moveItem({
    playlistId,
    itemId: entryId,
    newIndex
  });
}

export async function toggleMusicFavorite(
  api: Api,
  userId: string,
  itemId: string,
  nextFav: boolean
): Promise<void> {
  const userDataApi = getUserDataApi(api);
  if (nextFav) {
    await userDataApi.markFavoriteItem({ itemId, userId });
  } else {
    await userDataApi.unmarkFavoriteItem({ itemId, userId });
  }
}

export async function fetchInstantMix(
  api: Api,
  userId: string,
  itemId: string,
  limit = 25,
  signal?: AbortSignal
): Promise<BaseItemDto[]> {
  const instantMixApi = getInstantMixApi(api);
  const res = await instantMixApi.getInstantMixFromItem(
    {
      itemId,
      userId,
      limit,
      fields: MUSIC_ITEM_FIELDS,
      enableUserData: true
    },
    { signal }
  );
  return res.data.Items ?? [];
}

export async function fetchTrackLyrics(
  api: Api,
  itemId: string,
  signal?: AbortSignal
): Promise<LyricDto | null> {
  const lyricApi = getLyricApi(api);
  try {
    const res = await lyricApi.getLyrics({ itemId }, { signal });
    return res.data;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

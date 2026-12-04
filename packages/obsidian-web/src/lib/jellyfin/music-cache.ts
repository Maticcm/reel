import type { QueryClient } from '@tanstack/react-query';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import {
  musicQueryKeys,
  type AlbumDetailData,
  type ArtistDetailData,
  type MusicFavoritesData,
  type MusicGenreData,
  type MusicHomeData,
  type MusicSearchData,
  type PlaylistDetailData
} from './music-queries';
import { orbitQueryKeys } from '@/orbit/client/orbit-client';
import type { OrbitHomeResponse } from '@/orbit/core/types';
import type { OrbitMusicHomeResponse } from '@/orbit/music/types';
import type { SeerrMediaType, SeerrTitleDetail } from '@/orbit/seerr/types';

function matchItemById(items: Array<BaseItemDto | undefined> | undefined, id: string): BaseItemDto | undefined {
  return items?.find((entry) => entry?.Id === id);
}

export function getCachedAlbumPreview(
  queryClient: QueryClient,
  serverUrl: string | undefined,
  userId: string | undefined,
  albumId: string
): AlbumDetailData | undefined {
  if (!serverUrl || !userId || !albumId) return undefined;

  const home = queryClient.getQueryData<MusicHomeData>(musicQueryKeys.home(serverUrl, userId));
  const favs = queryClient.getQueryData<MusicFavoritesData>(musicQueryKeys.favorites(serverUrl, userId));
  const orbitMusic = queryClient.getQueryData<OrbitMusicHomeResponse>(orbitQueryKeys.musicHome(serverUrl, userId));

  let album =
    matchItemById(home?.recentAlbums, albumId) ??
    matchItemById(favs?.albums, albumId) ??
    orbitMusic?.shelves
      .flatMap((s) => s.items)
      .find((entry) => entry.kind === 'MusicAlbum' && entry.item.Id === albumId)?.item;

  if (!album) {
    const artistCaches = queryClient.getQueriesData<ArtistDetailData>({
      queryKey: ['obsidian', 'music', 'artist', serverUrl, userId]
    });
    for (const [, data] of artistCaches) {
      album = matchItemById(data?.albums, albumId);
      if (album) break;
    }
  }

  if (!album) {
    const genreCaches = queryClient.getQueriesData<MusicGenreData>({
      queryKey: ['obsidian', 'music', 'genre', serverUrl, userId]
    });
    for (const [, data] of genreCaches) {
      album = matchItemById(data?.albums, albumId);
      if (album) break;
    }
  }

  if (!album) {
    const searchCaches = queryClient.getQueriesData<MusicSearchData>({
      queryKey: ['obsidian', 'music', 'search', serverUrl, userId]
    });
    for (const [, data] of searchCaches) {
      album = matchItemById(data?.albums, albumId);
      if (album) break;
    }
  }

  if (!album) return undefined;

  return {
    album,
    tracks: [],
    artistId: album.AlbumArtists?.[0]?.Id ?? album.ArtistItems?.[0]?.Id ?? null,
    moreByArtist: []
  };
}

export function getCachedArtistPreview(
  queryClient: QueryClient,
  serverUrl: string | undefined,
  userId: string | undefined,
  artistId: string
): ArtistDetailData | undefined {
  if (!serverUrl || !userId || !artistId) return undefined;

  const home = queryClient.getQueryData<MusicHomeData>(musicQueryKeys.home(serverUrl, userId));
  const favs = queryClient.getQueryData<MusicFavoritesData>(musicQueryKeys.favorites(serverUrl, userId));
  const orbitMusic = queryClient.getQueryData<OrbitMusicHomeResponse>(orbitQueryKeys.musicHome(serverUrl, userId));

  let artist =
    matchItemById(home?.artists, artistId) ??
    matchItemById(favs?.artists, artistId) ??
    orbitMusic?.shelves
      .flatMap((s) => s.items)
      .find((entry) => entry.kind === 'MusicArtist' && entry.item.Id === artistId)?.item;

  if (!artist) {
    const searchCaches = queryClient.getQueriesData<MusicSearchData>({
      queryKey: ['obsidian', 'music', 'search', serverUrl, userId]
    });
    for (const [, data] of searchCaches) {
      artist = matchItemById(data?.artists, artistId);
      if (artist) break;
    }
  }

  if (!artist) return undefined;

  return {
    artist,
    topTracks: [],
    albums: [],
    similarArtists: []
  };
}

export function getCachedPlaylistPreview(
  queryClient: QueryClient,
  serverUrl: string | undefined,
  userId: string | undefined,
  playlistId: string
): PlaylistDetailData | undefined {
  if (!serverUrl || !userId || !playlistId) return undefined;

  const playlists = queryClient.getQueryData<BaseItemDto[]>(musicQueryKeys.playlists(serverUrl, userId));
  const home = queryClient.getQueryData<MusicHomeData>(musicQueryKeys.home(serverUrl, userId));

  const playlist =
    matchItemById(playlists, playlistId) ??
    matchItemById(home?.playlists, playlistId);

  if (!playlist) return undefined;

  return {
    playlist,
    tracks: []
  };
}

export function getCachedExternalPreview(
  queryClient: QueryClient,
  serverUrl: string | undefined,
  userId: string | undefined,
  mediaType: SeerrMediaType,
  tmdbId: number
): SeerrTitleDetail | undefined {
  if (!serverUrl || !userId || !Number.isFinite(tmdbId)) return undefined;

  const orbitHome = queryClient.getQueryData<OrbitHomeResponse>(orbitQueryKeys.home(serverUrl, userId));
  const hit = (orbitHome?.externalShelves ?? [])
    .flatMap((shelf) => shelf.items)
    .find((ext) => ext.mediaType === mediaType && ext.tmdbId === tmdbId);

  if (!hit) return undefined;

  return {
    externalId: hit.externalId,
    tmdbId: hit.tmdbId,
    tvdbId: hit.tvdbId,
    mediaType: hit.mediaType,
    title: hit.title,
    tagline: '',
    overview: hit.overview,
    genres: hit.genres,
    releaseYear: hit.releaseYear,
    runtimeMinutes: null,
    rating: hit.rating,
    posterUrl: hit.posterUrl,
    backdropUrl: hit.backdropUrl,
    directors: [],
    cast: [],
    trailerUrl: null,
    availability: hit.availability,
    jellyfinItemId: hit.jellyfinItemId,
    downloadProgress: hit.downloadProgress,
    userFeedback: hit.userFeedback ?? null,
    seasons: [],
    explanation: hit.explanation
  };
}

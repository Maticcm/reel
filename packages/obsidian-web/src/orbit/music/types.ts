import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import type { SparseFeatureVector } from '../core/types';

export type OrbitMusicKind = 'Audio' | 'MusicAlbum' | 'MusicArtist';

export type OrbitMusicShelfId =
  | 'made_for_you'
  | 'recently_played'
  | 'favorite_artists'
  | 'because_you_listened'
  | 'discover_new_music'
  | 'albums_you_might_like'
  | 'rediscover_favorites'
  | 'similar_artists';

export type OrbitMusicEventType =
  | 'music_play_start'
  | 'music_play_progress'
  | 'music_play_complete'
  | 'music_skip'
  | 'music_favorite';

export type OrbitMusicFeedbackType = 'like' | 'dislike' | 'not_interested';

export interface MusicFeatureRecord {
  serverKey: string;
  itemId: string;
  kind: OrbitMusicKind;
  title: string;
  artistNames: string[];
  artistIds: string[];
  albumId: string | null;
  albumName: string | null;
  genres: string[];
  productionYear: number | null;
  trackNumber: number | null;
  discNumber: number | null;
  runtimeTicks: number | null;
  dateCreatedMs: number;
  rawDtoJson: string;
  updatedAt: number;
}

export interface MusicUserItemState {
  itemId: string;
  played: boolean;
  isFavorite: boolean;
  playCount: number;
  lastPlayedMs: number | null;
  updatedAt: number;
}

export interface MusicTasteProfile {
  serverKey: string;
  userId: string;
  tasteVector: SparseFeatureVector;
  negativeVector: SparseFeatureVector;
  topGenres: Array<{ name: string; weight: number }>;
  topArtists: Array<{ name: string; weight: number }>;
  recentTrackIds: string[];
  favoriteTrackIds: string[];
  updatedAt: number;
}

export interface OrbitMusicRecommendedEntry {
  item: BaseItemDto;
  kind: OrbitMusicKind;
  shelfId: OrbitMusicShelfId;
  reason: string;
  userFeedback: OrbitMusicFeedbackType | null;
}

export interface OrbitMusicShelf {
  id: OrbitMusicShelfId;
  title: string;
  subtitle: string;
  items: OrbitMusicRecommendedEntry[];
}

export interface OrbitMusicHomeResponse {
  domain: 'music';
  generatedAt: number;
  itemCount: number;
  shelves: OrbitMusicShelf[];
}

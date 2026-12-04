import type { OrbitExplanation, OrbitFeedbackType } from '../core/types';

export type SeerrMediaType = 'movie' | 'tv';

export type SeerrAvailabilityState =
  | 'available'
  | 'available_soon'
  | 'downloading'
  | 'requested'
  | 'pending_approval'
  | 'requestable';

export type SeerrRequestPolicy = 'mapped_user_only' | 'admin_managed_proxy';

export interface SeerrConfigRecord {
  serverKey: string;
  enabled: boolean;
  baseUrl: string;
  apiKeyEnc: string | null;
  externalRecsEnabled: boolean;
  mixInExistingShelves: boolean;
  externalQuotaRatio: number;
  requestPolicy: SeerrRequestPolicy;
  allowNonAdminRequests: boolean;
  autoRequestEnabled: boolean;
  autoRequestQuotaDaily: number;
  syncIntervalMinutes: number;
  cacheTtlMinutes: number;
  lastHealthStatus: string | null;
  lastHealthCheckedAt: number | null;
  lastError: string | null;
  updatedAt: number;
}

export interface SeerrAdminConfigPublic {
  enabled: boolean;
  baseUrl: string;
  hasApiKey: boolean;
  externalRecsEnabled: boolean;
  mixInExistingShelves: boolean;
  externalQuotaRatio: number;
  requestPolicy: SeerrRequestPolicy;
  allowNonAdminRequests: boolean;
  autoRequestEnabled: boolean;
  autoRequestQuotaDaily: number;
  syncIntervalMinutes: number;
  cacheTtlMinutes: number;
  lastHealthStatus: string | null;
  lastHealthCheckedAt: number | null;
  lastError: string | null;
  updatedAt: number;
}

export interface SeerrPublicStatus {
  enabled: boolean;
  externalRecsEnabled: boolean;
  mixInExistingShelves: boolean;
  canRequest: boolean;
  requestPolicy: SeerrRequestPolicy;
  healthy: boolean;
  lastHealthCheckedAt: number | null;
  lastError: string | null;
}

export interface SeerrRequestRecord {
  serverKey: string;
  userId: string;
  mediaType: SeerrMediaType;
  tmdbId: number;
  seasonsKey: string;
  seerrRequestId: number | null;
  seerrMediaId: number | null;
  title: string;
  seasons: number[];
  requestStatus: 'pending_approval' | 'approved' | 'declined' | 'available';
  mediaStatus: number | null;
  isDownloading: boolean;
  downloadProgress: number | null;
  jellyfinItemId: string | null;
  isAutoRequested: boolean;
  requestedAt: number;
  updatedAt: number;
}

export interface SeerrSeasonInfo {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate: string | null;
  posterUrl: string | null;
  overview: string;
  status: SeerrAvailabilityState;
}

export interface SeerrExternalItem {
  externalId: string; // ext:movie:123 or ext:tv:456
  mediaType: SeerrMediaType;
  tmdbId: number;
  tvdbId: number | null;
  title: string;
  overview: string;
  releaseYear: number | null;
  rating: number | null;
  genres: string[];
  posterUrl: string | null;
  backdropUrl: string | null;
  availability: SeerrAvailabilityState;
  jellyfinItemId: string | null;
  downloadProgress: number | null;
  explanation: OrbitExplanation;
  position: number;
  shelfId: string;
  recommendationId: string;
  userFeedback: OrbitFeedbackType | null;
}

export interface OrbitExternalShelf {
  id: 'discover_beyond_library';
  title: string;
  subtitle: string;
  recommendationId: string;
  strategy: string;
  items: SeerrExternalItem[];
}

export interface SeerrTitleDetail extends Omit<SeerrExternalItem, 'position' | 'shelfId' | 'recommendationId'> {
  tagline: string;
  runtimeMinutes: number | null;
  trailerUrl: string | null;
  cast: Array<{ name: string; character?: string; profileUrl?: string | null }>;
  directors: string[];
  seasons: SeerrSeasonInfo[];
}

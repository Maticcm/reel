import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import type { OrbitExternalShelf } from '../seerr/types';

export type OrbitMediaType = 'Movie' | 'Series';

export type OrbitEventType =
  | 'impression'
  | 'click'
  | 'details_open'
  | 'playback_start'
  | 'playback_progress'
  | 'playback_complete'
  | 'rewatch'
  | 'favorite'
  | 'unfavorite'
  | 'dislike'
  | 'not_interested'
  | 'hide'
  | 'watchlist_add'
  | 'watchlist_remove'
  | 'search_query'
  | 'search_to_play'
  | 'autoplay_preview'
  | 'playback_error';

export type OrbitFeedbackType = 'like' | 'dislike' | 'not_interested' | 'hide';

export type OrbitShelfId =
  | 'top_picks'
  | 'because_you_watched'
  | 'your_kind_of_movies'
  | 'recently_into'
  | 'hidden_gems'
  | 'explore_something_different'
  | 'new_for_you'
  | 'worth_rewatching'
  | 'discover_beyond_library';

export type CandidateSource =
  | 'taste'
  | 'similarity'
  | 'recent'
  | 'freshness'
  | 'hidden_gems'
  | 'exploration'
  | 'collaborative'
  | 'seerr_discovery';

export type SparseFeatureVector = Record<string, number>;

export interface OrbitEventInput {
  eventId?: string;
  sessionId: string;
  eventType: OrbitEventType;
  itemId: string;
  timestamp?: number;
  recommendationId?: string;
  shelfId?: string;
  position?: number;
  metadata?: Record<string, unknown>;
}

export interface OrbitEvent {
  eventId: string;
  serverKey: string;
  userId: string;
  sessionId: string;
  eventType: OrbitEventType;
  itemId: string;
  timestamp: number;
  recommendationId?: string;
  shelfId?: string;
  position?: number;
  metadata: Record<string, unknown>;
}

export interface OrbitFeedbackRecord {
  serverKey: string;
  userId: string;
  itemId: string;
  feedbackType: OrbitFeedbackType;
  reason?: string;
  updatedAt: number;
}

export interface MediaFeatureRecord {
  itemId: string;
  serverKey: string;
  mediaType: OrbitMediaType;
  title: string;
  overview: string;
  genres: string[];
  tags: string[];
  directors: string[];
  cast: string[];
  studios: string[];
  collectionId: string | null;
  collectionName: string | null;
  tmdbId: number | null;
  tvdbId: number | null;
  productionYear: number | null;
  premiereDate: string | null;
  decade: number | null;
  runtimeMinutes: number | null;
  communityRating: number | null;
  criticRating: number | null;
  officialRating: string | null;
  dateCreatedMs: number;
  hasPrimaryImage: boolean;
  hasBackdropImage: boolean;
  hasThumbImage: boolean;
  completeness: number;
  contentHash: string;
  rawSummaryJson: string;
  updatedAt: number;
  isDeleted: boolean;
}

export interface MediaEmbeddingRecord {
  itemId: string;
  serverKey: string;
  modelVersion: string;
  contentHash: string;
  dimensions: number;
  vector: number[];
  updatedAt: number;
}

export interface UserAccessibleItemState {
  itemId: string;
  played: boolean;
  isFavorite: boolean;
  likes: boolean | null;
  playCount: number;
  lastPlayedMs: number | null;
  playbackPositionTicks: number;
  completedEpisodeCount: number;
  inProgressEpisodeCount: number;
  updatedAt: number;
}

export interface OrbitUserPreferences {
  personalizationEnabled: boolean;
  detailedTrackingEnabled: boolean;
  explorationRatio: number;
  retentionDays: number;
  onboardingCompleted: boolean;
  onboardingSkipped: boolean;
  favoriteGenres: string[];
  seedItemIds: string[];
  dislikedItemIds: string[];
  preferredMediaTypes: OrbitMediaType[];
  updatedAt: number;
}

export interface OrbitSessionContext {
  recentSearchTerms?: string[];
  selectedGenre?: string | null;
  preferredMediaTypes?: OrbitMediaType[];
  maxRuntimeMinutes?: number | null;
  moodKeywords?: string[];
}

export type ConfidenceTier = 'cold_start' | 'emerging' | 'established' | 'strong';

export interface ConfidenceEstimate {
  score: number;
  tier: ConfidenceTier;
  uniqueTitles: number;
  signalStrength: number;
  recency: number;
  consistency: number;
  diversity: number;
  metadataCompleteness: number;
}

export interface UserProfileSnapshot {
  serverKey: string;
  userId: string;
  modelVersion: string;
  longTermVector: SparseFeatureVector;
  recentVector: SparseFeatureVector;
  sessionVector: SparseFeatureVector;
  negativeVector: SparseFeatureVector;
  longTermEmbedding: number[];
  recentEmbedding: number[];
  topGenres: Array<{ name: string; weight: number }>;
  topDirectors: Array<{ name: string; weight: number }>;
  topThemes: Array<{ name: string; weight: number }>;
  likedSeedIds: string[];
  recentSeedIds: string[];
  confidence: ConfidenceEstimate;
  updatedAt: number;
}

export interface SimilarityEvidence {
  overall: number;
  structuredCosine: number;
  jaccardScore: number;
  semanticCosine: number;
  sharedGenres: string[];
  sharedThemes: string[];
  sharedDirectors: string[];
  sharedCast: string[];
  sharedCollection: string | null;
}

export interface CandidateItem {
  itemId: string;
  feature: MediaFeatureRecord;
  userState: UserAccessibleItemState;
  sources: CandidateSource[];
  sourceScores: Partial<Record<CandidateSource, number>>;
  seedItemId?: string;
  seedTitle?: string;
  similarityEvidence?: SimilarityEvidence;
  isExploration?: boolean;
}

export interface ScoreBreakdown {
  tasteSimilarity: number;
  likedContentSimilarity: number;
  contextualRelevance: number;
  qualityPrior: number;
  novelty: number;
  freshness: number;
  penalties: number;
  penaltyReasons: string[];
  rawScore: number;
  mmrScore?: number;
  modelVersion: string;
}

export interface RankingConfig {
  modelVersion: string;
  weights: {
    tasteSimilarity: number;
    likedContentSimilarity: number;
    contextualRelevance: number;
    qualityPrior: number;
    novelty: number;
    freshness: number;
  };
  penalties: {
    explicitDislike: number;
    ignoredImpressionsWeight: number;
    excessExposureWeight: number;
    repeatedFranchiseWeight: number;
    genreClusterWeight: number;
  };
  mmrLambda: number;
  explorationRatio: number;
  longTermHalfLifeDays: number;
  recentHalfLifeDays: number;
  sessionWindowMs: number;
  freshnessHalfLifeDays: number;
  qualifiedPlayMinSeconds: number;
  qualifiedPlayMinRatio: number;
  shortContentMaxMinutes: number;
  retentionDays: number;
}

export interface OrbitExplanation {
  summary: string;
  reasonCode:
    | 'similar_to_liked'
    | 'taste_match'
    | 'recent_interest'
    | 'new_in_library'
    | 'hidden_gem'
    | 'exploration'
    | 'rewatch'
    | 'cold_start';
  seedItemId?: string;
  seedTitle?: string;
  evidenceTags: string[];
  confidenceLabel: 'high' | 'moderate' | 'exploratory';
}

export interface RankedRecommendation {
  itemId: string;
  candidate: CandidateItem;
  breakdown: ScoreBreakdown;
  explanation: OrbitExplanation;
  isExploration: boolean;
}

export interface OrbitRecommendedItem {
  item: BaseItemDto;
  recommendationId: string;
  shelfId: OrbitShelfId;
  position: number;
  explanation: OrbitExplanation;
  isExploration: boolean;
  userFeedback: OrbitFeedbackType | null;
}

export interface OrbitShelf {
  id: OrbitShelfId;
  title: string;
  subtitle: string;
  recommendationId: string;
  strategy: string;
  items: OrbitRecommendedItem[];
}

export interface OrbitHomeResponse {
  modelVersion: string;
  generatedAt: number;
  cacheHit: boolean;
  latencyMs: number;
  coldStart: boolean;
  onboardingRecommended: boolean;
  confidence: ConfidenceEstimate;
  shelves: OrbitShelf[];
  externalShelves?: OrbitExternalShelf[];
  seerrEnabled?: boolean;
  excludedIds: string[];
  fallbackReason?: string;
}

export interface OrbitSimilarResponse {
  seedItemId: string;
  seedTitle: string;
  modelVersion: string;
  generatedAt: number;
  items: OrbitRecommendedItem[];
}

export interface VerifiedJellyfinUser {
  serverUrl: string;
  serverKey: string;
  serverId: string;
  serverName: string;
  userId: string;
  username: string;
  isAdmin: boolean;
  policyHash: string;
}

export interface EvaluationMetrics {
  modelVersion: string;
  evaluatedAt: number;
  qualifiedDiscoveryRate: number;
  clickThroughRate: number;
  recToPlayConversion: number;
  positiveFeedbackRate: number;
  negativeFeedbackRate: number;
  intraListDiversity: number;
  catalogCoverage: number;
  repeatFatigueRate: number;
  offlineRecallAt10: number | null;
  offlineNdcgAt10: number | null;
  latencyP50Ms: number;
  latencyP95Ms: number;
  sampleImpressions: number;
  sampleInteractions: number;
}

export interface BaselineComparisonResult {
  name: 'orbit_hybrid' | 'recently_added' | 'metadata_similarity' | 'simple_genre' | 'confidence_rating';
  recallAt10: number;
  ndcgAt10: number;
  coverage: number;
  intraListDiversity: number;
  novelty: number;
}

export interface OrbitStatusResponse {
  healthy: boolean;
  modelVersion: string;
  semanticProvider: string;
  indexedItems: number;
  accessibleItems: number;
  embeddedItems: number;
  eventCount: number;
  feedbackCount: number;
  lastSyncAt: number | null;
  lastWorkerRunAt: number | null;
  confidence: ConfidenceEstimate | null;
  metrics: EvaluationMetrics | null;
  latency: {
    p50Ms: number;
    p95Ms: number;
    sampleCount: number;
  };
}

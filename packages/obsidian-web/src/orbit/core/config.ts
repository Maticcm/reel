import path from 'node:path';
import type { OrbitUserPreferences, RankingConfig } from './types';

export const DEFAULT_MODEL_VERSION = 'orbit-hybrid-v1.0.0';
export const FEATURE_REPRESENTATION_VERSION = 'orbit-features-v1.0.0';
export const DEFAULT_LOCAL_EMBEDDING_MODEL = 'orbit-local-semantic-v1';

export const DEFAULT_RANKING_CONFIG: RankingConfig = {
  modelVersion: DEFAULT_MODEL_VERSION,
  weights: {
    tasteSimilarity: 0.35,
    likedContentSimilarity: 0.25,
    contextualRelevance: 0.15,
    qualityPrior: 0.10,
    novelty: 0.10,
    freshness: 0.05
  },
  penalties: {
    explicitDislike: 0.85,
    ignoredImpressionsWeight: 0.07,
    excessExposureWeight: 0.05,
    repeatedFranchiseWeight: 0.08,
    genreClusterWeight: 0.06
  },
  mmrLambda: 0.75,
  explorationRatio: 0.12,
  longTermHalfLifeDays: 180,
  recentHalfLifeDays: 21,
  sessionWindowMs: 2 * 60 * 60 * 1000,
  freshnessHalfLifeDays: 45,
  qualifiedPlayMinSeconds: 600,
  qualifiedPlayMinRatio: 0.25,
  shortContentMaxMinutes: 20,
  retentionDays: 180
};

export const DEFAULT_USER_PREFERENCES: OrbitUserPreferences = {
  personalizationEnabled: true,
  detailedTrackingEnabled: true,
  explorationRatio: DEFAULT_RANKING_CONFIG.explorationRatio,
  retentionDays: DEFAULT_RANKING_CONFIG.retentionDays,
  onboardingCompleted: false,
  onboardingSkipped: false,
  favoriteGenres: [],
  seedItemIds: [],
  dislikedItemIds: [],
  preferredMediaTypes: ['Movie', 'Series'],
  updatedAt: 0
};

export const CACHE_TTL_MS = {
  authIdentityMs: 60_000,
  homeRecommendationsMs: 10 * 60 * 1000,
  similarItemsMs: 20 * 60 * 1000,
  syncFreshnessMs: 15 * 60 * 1000
} as const;

export function getOrbitDbPath(): string {
  const configured = process.env.ORBIT_DB_PATH?.trim();
  if (configured) {
    return configured === ':memory:' ? ':memory:' : path.resolve(configured);
  }
  return path.resolve(process.cwd(), '.orbit-data', 'orbit.sqlite');
}

export function getSemanticProviderMode(): 'local-hybrid' | 'ollama' | 'transformers' | 'disabled' {
  const raw = process.env.ORBIT_SEMANTIC_PROVIDER?.trim().toLowerCase();
  if (raw === 'ollama' || raw === 'transformers' || raw === 'disabled') {
    return raw;
  }
  return 'local-hybrid';
}

export function getEmbeddingEndpoint(): string | null {
  const url = process.env.ORBIT_EMBEDDING_ENDPOINT?.trim();
  return url && url.length > 0 ? url : null;
}

export function getEmbeddingModelName(): string {
  const configured = process.env.ORBIT_EMBEDDING_MODEL?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }
  return getSemanticProviderMode() === 'ollama' ? 'nomic-embed-text' : DEFAULT_LOCAL_EMBEDDING_MODEL;
}

export function getWorkerIntervalMs(): number {
  const raw = Number.parseInt(process.env.ORBIT_WORKER_INTERVAL_MS ?? '', 10);
  if (Number.isFinite(raw) && raw >= 5_000) {
    return raw;
  }
  return 5 * 60 * 1000;
}

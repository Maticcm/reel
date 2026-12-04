import { DEFAULT_MODEL_VERSION, DEFAULT_RANKING_CONFIG } from '../core/config';
import {
  accumulateSparseVector,
  canonicalToken,
  clamp,
  exponentialDecay,
  normalizeDenseVector,
  normalizeSparseVector
} from '../core/normalization';
import type {
  MediaEmbeddingRecord,
  MediaFeatureRecord,
  OrbitEvent,
  OrbitFeedbackRecord,
  OrbitSessionContext,
  OrbitUserPreferences,
  RankingConfig,
  SparseFeatureVector,
  UserAccessibleItemState,
  UserProfileSnapshot
} from '../core/types';
import { extractSemanticThemes, LOCAL_SEMANTIC_DIMENSIONS } from '../features/semantic';
import { estimatePreferenceConfidence } from './confidence';

export interface BuildProfileInput {
  serverKey: string;
  userId: string;
  catalog: Array<{ feature: MediaFeatureRecord; userState: UserAccessibleItemState }>;
  featureVectors: Map<string, SparseFeatureVector>;
  embeddings: Map<string, MediaEmbeddingRecord>;
  events: OrbitEvent[];
  feedback: OrbitFeedbackRecord[];
  preferences: OrbitUserPreferences;
  sessionContext?: OrbitSessionContext;
  config?: RankingConfig;
  now?: number;
}

type TokenDisplayPrefix = 'genre:' | 'dir:' | 'tag:' | 'cast:' | 'studio:';

function prettifyToken(raw: string): string {
  return raw
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function accumulateDense(target: number[], vec: number[] | undefined, scalar: number): void {
  if (!vec || vec.length === 0 || !Number.isFinite(scalar) || scalar === 0) return;
  for (let i = 0; i < Math.min(target.length, vec.length); i += 1) {
    target[i] = (target[i] ?? 0) + (vec[i] ?? 0) * scalar;
  }
}

export function buildUserProfileSnapshot(input: BuildProfileInput): UserProfileSnapshot {
  const now = input.now ?? Date.now();
  const cfg = input.config ?? DEFAULT_RANKING_CONFIG;

  const catalogById = new Map(input.catalog.map((c) => [c.feature.itemId, c]));
  const feedbackByItem = new Map(input.feedback.map((f) => [f.itemId, f]));

  const longTermRaw: SparseFeatureVector = {};
  const recentRaw: SparseFeatureVector = {};
  const sessionRaw: SparseFeatureVector = {};
  const negativeRaw: SparseFeatureVector = {};

  const embDims =
    [...input.embeddings.values()][0]?.dimensions || LOCAL_SEMANTIC_DIMENSIONS;
  const longTermEmbRaw = new Array<number>(embDims).fill(0);
  const recentEmbRaw = new Array<number>(embDims).fill(0);

  const itemWeights = new Map<string, number>();
  const likedSeedScores = new Map<string, number>();
  const recentSeedScores = new Map<string, number>();
  const touchedGenres = new Set<string>();
  const themeScores = new Map<string, number>();
  const displayNameByToken = new Map<string, string>();

  let positiveSignalCount = 0;
  let negativeSignalCount = 0;
  let newestSignalTs = 0;
  let completenessSum = 0;
  let completenessCount = 0;

  const addPositiveItemEvidence = (
    itemId: string,
    strength: number,
    timestampMs: number,
    includeRecentSeed: boolean
  ) => {
    const entry = catalogById.get(itemId);
    const vec = input.featureVectors.get(itemId);
    if (!entry || !vec || strength <= 0) return;

    const ageMs = Math.max(0, now - timestampMs);
    const longDecay = exponentialDecay(ageMs, cfg.longTermHalfLifeDays);
    const recentDecay = exponentialDecay(ageMs, cfg.recentHalfLifeDays);

    accumulateSparseVector(longTermRaw, vec, strength * longDecay);
    accumulateSparseVector(recentRaw, vec, strength * recentDecay);

    if (ageMs <= cfg.sessionWindowMs) {
      accumulateSparseVector(sessionRaw, vec, strength * 0.85);
    }

    const emb = input.embeddings.get(itemId)?.vector;
    accumulateDense(longTermEmbRaw, emb, strength * longDecay);
    accumulateDense(recentEmbRaw, emb, strength * recentDecay);

    // Track per-title capped weight & confidence metadata
    const prev = itemWeights.get(itemId) ?? 0;
    itemWeights.set(itemId, Math.min(6.0, prev + strength));
    positiveSignalCount += 1;
    if (timestampMs > newestSignalTs) newestSignalTs = timestampMs;

    for (const g of entry.feature.genres) {
      touchedGenres.add(g.toLowerCase());
      displayNameByToken.set(`genre:${canonicalToken(g)}`, g);
    }
    for (const d of entry.feature.directors) {
      displayNameByToken.set(`dir:${canonicalToken(d)}`, d);
    }
    for (const theme of extractSemanticThemes(entry.feature)) {
      themeScores.set(theme, (themeScores.get(theme) ?? 0) + strength * recentDecay);
    }

    completenessSum += entry.feature.completeness;
    completenessCount += 1;

    likedSeedScores.set(itemId, (likedSeedScores.get(itemId) ?? 0) + strength * (0.4 + 0.6 * longDecay));
    if (includeRecentSeed && recentDecay > 0.25) {
      recentSeedScores.set(itemId, (recentSeedScores.get(itemId) ?? 0) + strength * recentDecay);
    }
  };

  // 1. Catalog Jellyfin user states (Favorites, Likes, Played, Diminishing Series Episode Rollup)
  for (const { feature, userState } of input.catalog) {
    const fb = feedbackByItem.get(feature.itemId);
    if (fb?.feedbackType === 'dislike' || fb?.feedbackType === 'not_interested') {
      continue;
    }

    const ts = userState.lastPlayedMs ?? (userState.isFavorite ? now - 7 * 86_400_000 : now - 30 * 86_400_000);
    let signal = 0;

    if (userState.likes === true) signal += 2.6;
    if (userState.isFavorite) signal += 2.2;
    if (userState.played) {
      const rewatchBonus = userState.playCount > 1 ? Math.min(1.4, (userState.playCount - 1) * 0.7) : 0;
      signal += 1.5 + rewatchBonus;
    }

    if (feature.mediaType === 'Series' && (userState.completedEpisodeCount > 0 || userState.inProgressEpisodeCount > 0)) {
      // Logarithmic cap prevents 200-episode sitcoms from hijacking the user vector
      const cappedSeriesMultiplier = Math.min(2.6, 0.7 + Math.log1p(userState.completedEpisodeCount) * 0.85);
      signal += cappedSeriesMultiplier + Math.min(0.6, userState.inProgressEpisodeCount * 0.25);
    }

    if (signal > 0) {
      addPositiveItemEvidence(feature.itemId, signal, ts, true);
    }

    if (userState.likes === false) {
      const vec = input.featureVectors.get(feature.itemId);
      if (vec) {
        accumulateSparseVector(negativeRaw, vec, 1.5);
        negativeSignalCount += 1;
      }
    }
  }

  // 2. Explicit ORBIT feedback records (like / dislike / not_interested / hide)
  for (const fb of input.feedback) {
    const vec = input.featureVectors.get(fb.itemId);
    if (fb.feedbackType === 'like') {
      addPositiveItemEvidence(fb.itemId, 3.0, fb.updatedAt || now, true);
    } else if (fb.feedbackType === 'dislike' || fb.feedbackType === 'not_interested') {
      if (vec) {
        const weight = fb.feedbackType === 'dislike' ? 2.4 : 1.7;
        accumulateSparseVector(negativeRaw, vec, weight);
        negativeSignalCount += 1;
      }
    }
  }

  // 3. Implicit & explicit ORBIT behavioral events (with technical-failure & autoplay guards)
  const earlyAbandonCounts = new Map<string, Set<string>>();

  for (const ev of input.events) {
    if (ev.metadata?.technicalError === true || ev.metadata?.isAutoplayPreview === true) {
      continue;
    }
    if (ev.eventType === 'playback_error' || ev.eventType === 'autoplay_preview') {
      continue;
    }

    const ts = ev.timestamp || now;
    switch (ev.eventType) {
      case 'rewatch':
        addPositiveItemEvidence(ev.itemId, 2.4, ts, true);
        break;
      case 'playback_complete':
        addPositiveItemEvidence(ev.itemId, 2.0, ts, true);
        break;
      case 'playback_progress': {
        const pos = typeof ev.metadata.positionSec === 'number' ? ev.metadata.positionSec : 0;
        const dur = typeof ev.metadata.durationSec === 'number' ? ev.metadata.durationSec : 0;
        const ratio = dur > 0 ? pos / dur : 0;
        if (pos >= cfg.qualifiedPlayMinSeconds || ratio >= cfg.qualifiedPlayMinRatio) {
          addPositiveItemEvidence(ev.itemId, 1.45, ts, true);
        } else if (ratio >= 0.08) {
          addPositiveItemEvidence(ev.itemId, 0.35, ts, false);
        } else if (pos > 15 && ratio > 0 && ratio < 0.08) {
          const sessions = earlyAbandonCounts.get(ev.itemId) ?? new Set<string>();
          sessions.add(ev.sessionId);
          earlyAbandonCounts.set(ev.itemId, sessions);
        }
        break;
      }
      case 'watchlist_add':
        addPositiveItemEvidence(ev.itemId, 0.95, ts, true);
        break;
      case 'search_to_play':
        addPositiveItemEvidence(ev.itemId, 1.3, ts, true);
        break;
      case 'details_open':
        addPositiveItemEvidence(ev.itemId, 0.45, ts, false);
        break;
      case 'click':
        addPositiveItemEvidence(ev.itemId, 0.5, ts, false);
        break;
      case 'search_query': {
        const q = typeof ev.metadata.query === 'string' ? canonicalToken(ev.metadata.query) : '';
        if (q && now - ts <= cfg.sessionWindowMs) {
          sessionRaw[`genre:${q}`] = (sessionRaw[`genre:${q}`] ?? 0) + 0.7;
          sessionRaw[`tag:${q}`] = (sessionRaw[`tag:${q}`] ?? 0) + 0.6;
        }
        break;
      }
      default:
        break;
    }
  }

  // Only count early abandonment as a weak negative after repeated independent sessions
  for (const [itemId, sessions] of earlyAbandonCounts.entries()) {
    if (sessions.size >= 2) {
      const vec = input.featureVectors.get(itemId);
      if (vec) {
        accumulateSparseVector(negativeRaw, vec, 0.55);
        negativeSignalCount += 1;
      }
    }
  }

  // 4. Cold-start / explicit onboarding seed preferences
  for (const genre of input.preferences.favoriteGenres) {
    const token = `genre:${canonicalToken(genre)}`;
    if (token !== 'genre:') {
      longTermRaw[token] = (longTermRaw[token] ?? 0) + 1.45;
      recentRaw[token] = (recentRaw[token] ?? 0) + 1.1;
      displayNameByToken.set(token, genre);
      touchedGenres.add(genre.toLowerCase());
    }
  }

  for (const seedId of input.preferences.seedItemIds) {
    if (catalogById.has(seedId)) {
      addPositiveItemEvidence(seedId, 2.1, input.preferences.updatedAt || now, true);
    }
  }

  for (const dislikedId of input.preferences.dislikedItemIds) {
    const vec = input.featureVectors.get(dislikedId);
    if (vec) {
      accumulateSparseVector(negativeRaw, vec, 1.8);
      negativeSignalCount += 1;
    }
  }

  // 5. Explicit Session Context overrides (temporary, never alters longTermRaw)
  if (input.sessionContext) {
    if (input.sessionContext.selectedGenre) {
      const gTok = `genre:${canonicalToken(input.sessionContext.selectedGenre)}`;
      sessionRaw[gTok] = (sessionRaw[gTok] ?? 0) + 1.4;
      displayNameByToken.set(gTok, input.sessionContext.selectedGenre);
    }
    for (const term of input.sessionContext.recentSearchTerms ?? []) {
      const tok = canonicalToken(term);
      if (!tok) continue;
      sessionRaw[`genre:${tok}`] = (sessionRaw[`genre:${tok}`] ?? 0) + 0.95;
      sessionRaw[`tag:${tok}`] = (sessionRaw[`tag:${tok}`] ?? 0) + 0.9;
    }
    for (const mType of input.sessionContext.preferredMediaTypes ?? []) {
      const tTok = `type:${mType.toLowerCase()}`;
      sessionRaw[tTok] = (sessionRaw[tTok] ?? 0) + 0.65;
    }
  }

  const longTermVector = normalizeSparseVector(longTermRaw);
  const recentVector = normalizeSparseVector(recentRaw);
  const sessionVector = normalizeSparseVector(sessionRaw);
  const negativeVector = normalizeSparseVector(negativeRaw);

  const topByPrefix = (prefix: TokenDisplayPrefix, limit: number) =>
    Object.entries(longTermVector)
      .filter(([k, v]) => k.startsWith(prefix) && v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k, v]) => ({
        name: displayNameByToken.get(k) ?? prettifyToken(k.slice(prefix.length)),
        weight: Math.round(v * 1000) / 1000
      }));

  const sortedLikedSeeds = [...likedSeedScores.entries()]
    .filter(([id]) => {
      const fb = feedbackByItem.get(id);
      return fb?.feedbackType !== 'dislike' && fb?.feedbackType !== 'not_interested';
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id]) => id);

  const sortedRecentSeeds = [...recentSeedScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id]) => id);

  const topThemes = [...themeScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, weight]) => ({ name, weight: Math.round(weight * 1000) / 1000 }));

  const newestAgeDays = newestSignalTs > 0 ? (now - newestSignalTs) / 86_400_000 : 365;
  const totalSignals = positiveSignalCount + negativeSignalCount;
  const confidence = estimatePreferenceConfidence({
    itemInteractionWeights: itemWeights,
    mostRecentSignalAgeDays: newestAgeDays,
    genresTouchedCount: touchedGenres.size,
    positiveSignalRatio: totalSignals === 0 ? 0.5 : clamp(positiveSignalCount / totalSignals, 0, 1),
    avgCompleteness: completenessCount > 0 ? completenessSum / completenessCount : 0.65,
    hasOnboardingPrefs:
      input.preferences.favoriteGenres.length > 0 || input.preferences.seedItemIds.length > 0
  });

  return {
    serverKey: input.serverKey,
    userId: input.userId,
    modelVersion: cfg.modelVersion || DEFAULT_MODEL_VERSION,
    longTermVector,
    recentVector,
    sessionVector,
    negativeVector,
    longTermEmbedding: normalizeDenseVector(longTermEmbRaw),
    recentEmbedding: normalizeDenseVector(recentEmbRaw),
    topGenres: topByPrefix('genre:', 6),
    topDirectors: topByPrefix('dir:', 4),
    topThemes,
    likedSeedIds: sortedLikedSeeds,
    recentSeedIds: sortedRecentSeeds,
    confidence,
    updatedAt: now
  };
}

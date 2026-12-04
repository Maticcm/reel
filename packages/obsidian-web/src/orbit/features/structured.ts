import { canonicalToken, normalizeSparseVector } from '../core/normalization';
import type { MediaFeatureRecord, SparseFeatureVector } from '../core/types';

export type CorpusIdfMap = Map<string, number>;

const FIELD_WEIGHTS = {
  genre: 1.5,
  tag: 1.1,
  director: 1.65,
  cast: 0.9,
  studio: 0.75,
  era: 0.55,
  runtime: 0.35,
  collection: 1.4,
  type: 0.45
} as const;

export function getRuntimeBucket(runtimeMinutes: number | null): string | null {
  if (!runtimeMinutes || runtimeMinutes <= 0) return null;
  if (runtimeMinutes < 45) return 'short';
  if (runtimeMinutes <= 95) return 'compact';
  if (runtimeMinutes <= 135) return 'feature';
  return 'epic';
}

export function extractRawTokens(feature: MediaFeatureRecord): string[] {
  const tokens: string[] = [`type:${feature.mediaType.toLowerCase()}`];

  for (const g of feature.genres) {
    const t = canonicalToken(g);
    if (t) tokens.push(`genre:${t}`);
  }
  for (const tag of feature.tags) {
    const t = canonicalToken(tag);
    if (t) tokens.push(`tag:${t}`);
  }
  for (const d of feature.directors) {
    const t = canonicalToken(d);
    if (t) tokens.push(`dir:${t}`);
  }
  for (const c of feature.cast) {
    const t = canonicalToken(c);
    if (t) tokens.push(`cast:${t}`);
  }
  for (const s of feature.studios) {
    const t = canonicalToken(s);
    if (t) tokens.push(`studio:${t}`);
  }
  if (feature.decade !== null) {
    tokens.push(`era:${feature.decade}`);
  }
  const rtBucket = getRuntimeBucket(feature.runtimeMinutes);
  if (rtBucket) {
    tokens.push(`runtime:${rtBucket}`);
  }
  if (feature.collectionId) {
    tokens.push(`col:${feature.collectionId}`);
  }

  return tokens;
}

/**
 * Smooth TF-IDF weighting prevents ubiquitous genres (e.g. "Drama") or broad studio tags
 * from dominating similarity scores over distinctive signals.
 */
export function buildCorpusIdf(features: MediaFeatureRecord[]): CorpusIdfMap {
  const df = new Map<string, number>();
  const n = Math.max(1, features.length);

  for (const feature of features) {
    const unique = new Set(extractRawTokens(feature));
    for (const token of unique) {
      df.set(token, (df.get(token) ?? 0) + 1);
    }
  }

  const idf = new Map<string, number>();
  for (const [token, count] of df.entries()) {
    // Sublinear bounded IDF in [0.55, 2.4]
    const rawIdf = Math.log(1 + (n + 1) / (count + 0.5));
    idf.set(token, Math.max(0.55, Math.min(2.4, rawIdf)));
  }

  return idf;
}

function getFieldBaseWeight(token: string): number {
  if (token.startsWith('genre:')) return FIELD_WEIGHTS.genre;
  if (token.startsWith('tag:')) return FIELD_WEIGHTS.tag;
  if (token.startsWith('dir:')) return FIELD_WEIGHTS.director;
  if (token.startsWith('cast:')) return FIELD_WEIGHTS.cast;
  if (token.startsWith('studio:')) return FIELD_WEIGHTS.studio;
  if (token.startsWith('era:')) return FIELD_WEIGHTS.era;
  if (token.startsWith('runtime:')) return FIELD_WEIGHTS.runtime;
  if (token.startsWith('col:')) return FIELD_WEIGHTS.collection;
  return FIELD_WEIGHTS.type;
}

export function buildStructuredFeatureVector(
  feature: MediaFeatureRecord,
  idfMap?: CorpusIdfMap
): SparseFeatureVector {
  const raw: SparseFeatureVector = {};
  const tokens = extractRawTokens(feature);

  for (const token of tokens) {
    const baseWeight = getFieldBaseWeight(token);
    const idf = idfMap?.get(token) ?? 1.0;
    raw[token] = Math.max(raw[token] ?? 0, baseWeight * idf);
  }

  return normalizeSparseVector(raw);
}

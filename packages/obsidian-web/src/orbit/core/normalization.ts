import type { SparseFeatureVector } from './types';

export function clamp(value: number, min = 0, max = 1): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function canonicalToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '');
}

export function l2NormSparse(vec: SparseFeatureVector): number {
  let sumSq = 0;
  for (const val of Object.values(vec)) {
    if (Number.isFinite(val)) {
      sumSq += val * val;
    }
  }
  return Math.sqrt(sumSq);
}

export function normalizeSparseVector(vec: SparseFeatureVector): SparseFeatureVector {
  const norm = l2NormSparse(vec);
  if (norm <= 1e-12) {
    return {};
  }
  const out: SparseFeatureVector = {};
  for (const [k, v] of Object.entries(vec)) {
    if (Number.isFinite(v) && v !== 0) {
      out[k] = v / norm;
    }
  }
  return out;
}

export function dotSparseVectors(a: SparseFeatureVector, b: SparseFeatureVector): number {
  const entriesA = Object.entries(a);
  const entriesB = Object.entries(b);
  if (entriesA.length === 0 || entriesB.length === 0) return 0;

  const [smaller, larger] = entriesA.length <= entriesB.length ? [entriesA, b] : [entriesB, a];
  let sum = 0;
  for (const [key, val] of smaller) {
    const other = larger[key];
    if (other !== undefined && Number.isFinite(val) && Number.isFinite(other)) {
      sum += val * other;
    }
  }
  return sum;
}

export function cosineSparseVectors(a: SparseFeatureVector, b: SparseFeatureVector): number {
  const normA = l2NormSparse(a);
  const normB = l2NormSparse(b);
  if (normA <= 1e-12 || normB <= 1e-12) return 0;
  return clamp(dotSparseVectors(a, b) / (normA * normB), -1, 1);
}

export function accumulateSparseVector(
  target: SparseFeatureVector,
  source: SparseFeatureVector,
  scalar: number
): void {
  if (!Number.isFinite(scalar) || scalar === 0) return;
  for (const [k, v] of Object.entries(source)) {
    if (!Number.isFinite(v) || v === 0) continue;
    target[k] = (target[k] ?? 0) + v * scalar;
  }
}

export function normalizeDenseVector(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const v = vec[i] ?? 0;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (norm <= 1e-12) {
    return vec.map(() => 0);
  }
  return vec.map((v) => v / norm);
}

export function cosineDenseVectors(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom <= 1e-12) return 0;
  return clamp(dot / denom, -1, 1);
}

/**
 * Bayesian-smoothed quality prior in [0, 1].
 * Missing ratings regress cleanly to neutral prior m=0.62 without penalizing unrated media.
 */
export function computeBayesianQualityPrior(
  communityRating: number | null | undefined,
  criticRating: number | null | undefined,
  priorMean = 0.62,
  priorStrength = 2.0
): number {
  let ratingSum = 0;
  let observations = 0;

  if (typeof communityRating === 'number' && Number.isFinite(communityRating) && communityRating > 0) {
    ratingSum += clamp(communityRating / 10, 0, 1) * 2.0;
    observations += 2.0;
  }
  if (typeof criticRating === 'number' && Number.isFinite(criticRating) && criticRating > 0) {
    ratingSum += clamp(criticRating / 100, 0, 1) * 1.5;
    observations += 1.5;
  }

  return clamp((priorStrength * priorMean + ratingSum) / (priorStrength + observations), 0, 1);
}

export function exponentialDecay(ageMs: number, halfLifeDays: number): number {
  if (ageMs <= 0) return 1;
  const halfLifeMs = Math.max(halfLifeDays, 0.1) * 24 * 60 * 60 * 1000;
  return Math.exp((-Math.LN2 * ageMs) / halfLifeMs);
}

export function computeMetadataCompleteness(input: {
  overview: string;
  genres: string[];
  tags: string[];
  directors: string[];
  cast: string[];
  studios: string[];
  productionYear: number | null;
  runtimeMinutes: number | null;
}): number {
  let points = 0;
  if (input.overview.trim().length >= 24) points += 0.25;
  if (input.genres.length > 0) points += 0.2;
  if (input.tags.length > 0) points += 0.12;
  if (input.directors.length > 0) points += 0.13;
  if (input.cast.length > 0) points += 0.12;
  if (input.studios.length > 0) points += 0.08;
  if (input.productionYear !== null) points += 0.05;
  if (input.runtimeMinutes !== null) points += 0.05;
  return clamp(points, 0, 1);
}

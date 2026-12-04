import { clamp, cosineDenseVectors, cosineSparseVectors } from './normalization';
import type { MediaFeatureRecord, SimilarityEvidence, SparseFeatureVector } from './types';
import { extractSemanticThemes } from '../features/semantic';

export function weightedSetJaccard(a: string[], b: string[]): { score: number; overlap: string[] } {
  if (a.length === 0 || b.length === 0) {
    return { score: 0, overlap: [] };
  }
  const setA = new Set(a.map((s) => s.trim().toLowerCase()));
  const displayByLower = new Map<string, string>();
  for (const s of a) displayByLower.set(s.trim().toLowerCase(), s.trim());

  const setB = new Set(b.map((s) => s.trim().toLowerCase()));
  const overlap: string[] = [];
  for (const item of setA) {
    if (setB.has(item)) {
      overlap.push(displayByLower.get(item) ?? item);
    }
  }
  const unionSize = new Set([...setA, ...setB]).size;
  return {
    score: unionSize === 0 ? 0 : overlap.length / unionSize,
    overlap
  };
}

function temporalProximity(yearA: number | null, yearB: number | null): number {
  if (!yearA || !yearB) return 0.5;
  const diff = Math.abs(yearA - yearB);
  return Math.exp(-(diff * diff) / (2 * 15 * 15));
}

function runtimeProximity(rtA: number | null, rtB: number | null): number {
  if (!rtA || !rtB) return 0.5;
  const diff = Math.abs(rtA - rtB);
  return Math.exp(-(diff * diff) / (2 * 35 * 35));
}

export function computeItemSimilarity(input: {
  a: MediaFeatureRecord;
  b: MediaFeatureRecord;
  vecA: SparseFeatureVector;
  vecB: SparseFeatureVector;
  embA?: number[];
  embB?: number[];
}): SimilarityEvidence {
  const structuredCosine = clamp(cosineSparseVectors(input.vecA, input.vecB), 0, 1);
  const genres = weightedSetJaccard(input.a.genres, input.b.genres);
  const tags = weightedSetJaccard(input.a.tags, input.b.tags);
  const directors = weightedSetJaccard(input.a.directors, input.b.directors);
  const cast = weightedSetJaccard(input.a.cast, input.b.cast);

  const jaccardScore = clamp(
    0.45 * genres.score
      + 0.25 * tags.score
      + 0.18 * directors.score
      + 0.12 * cast.score,
    0,
    1
  );

  const hasSemantic = Boolean(
    input.embA
    && input.embB
    && input.embA.length > 0
    && input.embA.length === input.embB.length
  );
  const semanticCosine = hasSemantic
    ? clamp((cosineDenseVectors(input.embA!, input.embB!) + 0.15) / 1.15, 0, 1)
    : 0;

  const yearProx = temporalProximity(input.a.productionYear, input.b.productionYear);
  const rtProx = runtimeProximity(input.a.runtimeMinutes, input.b.runtimeMinutes);
  const sameCollection =
    Boolean(input.a.collectionId && input.b.collectionId && input.a.collectionId === input.b.collectionId);
  const sameType = input.a.mediaType === input.b.mediaType ? 1 : 0.72;

  const themesA = new Set(extractSemanticThemes(input.a));
  const sharedThemes = extractSemanticThemes(input.b).filter((t) => themesA.has(t));
  const themeBonus = Math.min(0.16, sharedThemes.length * 0.08);

  // Dynamic blend: reward shared narrative themes & semantics while damping bare generic genre collisions
  const contentBlend = hasSemantic
    ? 0.36 * structuredCosine + 0.16 * jaccardScore + 0.40 * semanticCosine + 0.08 * ((yearProx + rtProx) / 2)
    : 0.56 * structuredCosine + 0.32 * jaccardScore + 0.12 * ((yearProx + rtProx) / 2);

  const collectionBonus = sameCollection ? 0.1 : 0;
  const overall = clamp(contentBlend * sameType + collectionBonus + themeBonus, 0, 1);

  return {
    overall,
    structuredCosine,
    jaccardScore,
    semanticCosine,
    sharedGenres: genres.overlap,
    sharedThemes,
    sharedDirectors: directors.overlap,
    sharedCast: cast.overlap,
    sharedCollection: sameCollection ? (input.a.collectionName ?? 'Same collection') : null
  };
}

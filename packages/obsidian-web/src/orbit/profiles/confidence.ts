import { clamp } from '../core/normalization';
import type { ConfidenceEstimate, ConfidenceTier } from '../core/types';

export interface ConfidenceInput {
  itemInteractionWeights: Map<string, number>;
  mostRecentSignalAgeDays: number;
  genresTouchedCount: number;
  positiveSignalRatio: number;
  avgCompleteness: number;
  hasOnboardingPrefs: boolean;
}

export function estimatePreferenceConfidence(input: ConfidenceInput): ConfidenceEstimate {
  const uniqueTitles = input.itemInteractionWeights.size;

  // Diminishing returns per title: a single title maxes out its contribution at 1.0
  let cappedWeightSum = 0;
  for (const w of input.itemInteractionWeights.values()) {
    cappedWeightSum += clamp(w / 3.0, 0.15, 1.0);
  }

  const titleFactor = clamp(uniqueTitles / 12, 0, 1);
  const signalStrength = clamp(cappedWeightSum / 10, 0, 1);
  const recency =
    uniqueTitles === 0
      ? 0
      : clamp(Math.exp(-Math.max(0, input.mostRecentSignalAgeDays) / 45), 0.15, 1);
  const consistency = clamp(input.positiveSignalRatio, 0, 1);
  const diversity = clamp(input.genresTouchedCount / 6, 0, 1);
  const metadataCompleteness = clamp(input.avgCompleteness, 0, 1);

  let rawScore =
    0.28 * titleFactor
    + 0.24 * signalStrength
    + 0.18 * recency
    + 0.12 * consistency
    + 0.10 * diversity
    + 0.08 * metadataCompleteness;

  if (input.hasOnboardingPrefs && rawScore < 0.28) {
    rawScore = Math.max(rawScore, 0.28);
  }

  const score = clamp(rawScore, 0, 1);
  let tier: ConfidenceTier = 'cold_start';
  if (score >= 0.72) tier = 'strong';
  else if (score >= 0.44) tier = 'established';
  else if (score >= 0.18) tier = 'emerging';

  return {
    score: Math.round(score * 1000) / 1000,
    tier,
    uniqueTitles,
    signalStrength: Math.round(signalStrength * 1000) / 1000,
    recency: Math.round(recency * 1000) / 1000,
    consistency: Math.round(consistency * 1000) / 1000,
    diversity: Math.round(diversity * 1000) / 1000,
    metadataCompleteness: Math.round(metadataCompleteness * 1000) / 1000
  };
}

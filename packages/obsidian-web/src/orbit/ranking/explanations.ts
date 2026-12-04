import type {
  OrbitExplanation,
  RankedRecommendation,
  UserProfileSnapshot
} from '../core/types';
import { extractSemanticThemes } from '../features/semantic';

export function buildEvidenceExplanation(
  rec: Pick<RankedRecommendation, 'candidate' | 'breakdown' | 'isExploration'>,
  profile: UserProfileSnapshot
): OrbitExplanation {
  const { candidate, breakdown } = rec;
  const feature = candidate.feature;
  const evidence = candidate.similarityEvidence;

  const isColdStart = profile.confidence.tier === 'cold_start';

  // 1. Seed similarity explanation (strictly grounded in actual similarity evidence)
  if (candidate.seedTitle && evidence && evidence.overall >= 0.16 && breakdown.likedContentSimilarity >= 0.16) {
    const tags: string[] = [];
    if (evidence.sharedGenres.length > 0) tags.push(...evidence.sharedGenres.slice(0, 2));
    if (evidence.sharedDirectors.length > 0) tags.push(evidence.sharedDirectors[0]!);
    if (evidence.sharedThemes.length > 0) tags.push(evidence.sharedThemes[0]!);

    const basis =
      evidence.sharedDirectors.length > 0
        ? `Directed by ${evidence.sharedDirectors[0]}`
        : evidence.sharedThemes.length > 0
          ? evidence.sharedThemes[0]
          : evidence.sharedGenres.slice(0, 2).join(' & ');

    return {
      summary: basis
        ? `Because you watched ${candidate.seedTitle} · ${basis}`
        : `Similar to ${candidate.seedTitle}`,
      reasonCode: 'similar_to_liked',
      seedItemId: candidate.seedItemId,
      seedTitle: candidate.seedTitle,
      evidenceTags: tags.slice(0, 3),
      confidenceLabel: breakdown.rawScore >= 0.45 ? 'high' : 'moderate'
    };
  }

  // 2. Exploration explanation (thematic bridge or fresh discovery outside main genre)
  if (rec.isExploration) {
    const itemThemes = extractSemanticThemes(feature);
    const matchingTheme = itemThemes.find((t) =>
      profile.topThemes.some((pt) => pt.name === t)
    );
    const leadTag = matchingTheme ?? feature.genres[0] ?? feature.mediaType;
    return {
      summary: matchingTheme
        ? `Explore beyond your usual genres · shares ${matchingTheme.toLowerCase()}`
        : `Something different in ${leadTag} curated for discovery`,
      reasonCode: 'exploration',
      evidenceTags: [leadTag, ...feature.genres.slice(0, 2)].slice(0, 3),
      confidenceLabel: 'exploratory'
    };
  }

  // 3. Recent & Session Interest explanation
  if (
    candidate.sources.includes('recent')
    && breakdown.contextualRelevance >= breakdown.tasteSimilarity
    && breakdown.contextualRelevance >= 0.18
  ) {
    const topGenre = feature.genres.find((g) =>
      profile.topGenres.some((pg) => pg.name.toLowerCase() === g.toLowerCase())
    ) ?? feature.genres[0];
    return {
      summary: topGenre
        ? `Matches your recent interest in ${topGenre}`
        : 'Matches what you have been exploring recently',
      reasonCode: 'recent_interest',
      evidenceTags: feature.genres.slice(0, 3),
      confidenceLabel: 'moderate'
    };
  }

  // 4. Hidden gem explanation
  if (candidate.sources.includes('hidden_gems') && breakdown.novelty >= 0.65 && !isColdStart) {
    const sharedGenre = feature.genres[0];
    return {
      summary: sharedGenre
        ? `Unseen ${sharedGenre} pick aligned with your taste`
        : 'Under-the-radar title in your library aligned with your taste',
      reasonCode: 'hidden_gem',
      evidenceTags: feature.genres.slice(0, 3),
      confidenceLabel: 'moderate'
    };
  }

  // 5. New in library explanation
  if (candidate.sources.includes('freshness') && breakdown.freshness >= 0.55) {
    const sharedGenre = feature.genres.find((g) =>
      profile.topGenres.some((pg) => pg.name.toLowerCase() === g.toLowerCase())
    );
    return {
      summary: sharedGenre
        ? `New in your library · fits your ${sharedGenre} taste`
        : 'Recently added to your Jellyfin library',
      reasonCode: 'new_in_library',
      evidenceTags: feature.genres.slice(0, 3),
      confidenceLabel: 'moderate'
    };
  }

  // 6. Strong established taste match
  if (!isColdStart) {
    const matchedGenres = feature.genres
      .filter((g) => profile.topGenres.some((pg) => pg.name.toLowerCase() === g.toLowerCase()))
      .slice(0, 2);
    const matchedDir = feature.directors.find((d) =>
      profile.topDirectors.some((pd) => pd.name.toLowerCase() === d.toLowerCase())
    );
    if (matchedDir) {
      return {
        summary: `From director ${matchedDir}, aligned with your taste profile`,
        reasonCode: 'taste_match',
        evidenceTags: [matchedDir, ...matchedGenres].slice(0, 3),
        confidenceLabel: 'high'
      };
    }
    if (matchedGenres.length > 0) {
      return {
        summary: `Fits your affinity for ${matchedGenres.join(' & ')}`,
        reasonCode: 'taste_match',
        evidenceTags: matchedGenres,
        confidenceLabel: profile.confidence.score >= 0.45 ? 'high' : 'moderate'
      };
    }
  }

  // 7. Honest cold-start fallback (never invents false personalization claims)
  const lead = feature.genres.slice(0, 2).join(' · ');
  return {
    summary: feature.communityRating && feature.communityRating >= 7.2
      ? `Well-regarded ${lead || feature.mediaType.toLowerCase()} in your library`
      : `Selected from your ${lead || 'accessible'} library catalog`,
    reasonCode: 'cold_start',
    evidenceTags: feature.genres.slice(0, 3),
    confidenceLabel: 'exploratory'
  };
}

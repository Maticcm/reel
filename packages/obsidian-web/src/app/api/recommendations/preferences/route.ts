import { NextRequest } from 'next/server';
import { isValidMediaId } from '@/orbit/core/utilities';
import type { OrbitMediaType, OrbitUserPreferences } from '@/orbit/core/types';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '../_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const service = getOrbitService();
    const preferences = service.repo.getPreferences(user.serverKey, user.userId);
    const profile = service.repo.getProfileSnapshot(user.serverKey, user.userId);
    const feedback = service.repo.getUserFeedback(user.serverKey, user.userId);

    return jsonNoStore({
      preferences,
      confidence: profile?.confidence ?? null,
      profileSummary: profile
        ? {
            topGenres: profile.topGenres,
            topDirectors: profile.topDirectors,
            topThemes: profile.topThemes
          }
        : null,
      feedbackCount: feedback.length
    });
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonNoStore({ error: 'Invalid preferences payload.' }, 400);
    }

    const service = getOrbitService();
    if (body.action === 'reset_profile') {
      service.resetUserProfile(user);
      return jsonNoStore({
        reset: true,
        preferences: service.repo.getPreferences(user.serverKey, user.userId)
      });
    }

    const patch: Partial<OrbitUserPreferences> = {};
    if (typeof body.personalizationEnabled === 'boolean') {
      patch.personalizationEnabled = body.personalizationEnabled;
    }
    if (typeof body.detailedTrackingEnabled === 'boolean') {
      patch.detailedTrackingEnabled = body.detailedTrackingEnabled;
    }
    if (typeof body.explorationRatio === 'number' && Number.isFinite(body.explorationRatio)) {
      patch.explorationRatio = Math.max(0, Math.min(0.35, body.explorationRatio));
    }
    if (typeof body.retentionDays === 'number' && Number.isFinite(body.retentionDays)) {
      patch.retentionDays = Math.max(7, Math.min(730, Math.round(body.retentionDays)));
    }
    if (typeof body.onboardingCompleted === 'boolean') {
      patch.onboardingCompleted = body.onboardingCompleted;
    }
    if (typeof body.onboardingSkipped === 'boolean') {
      patch.onboardingSkipped = body.onboardingSkipped;
    }
    if (Array.isArray(body.favoriteGenres)) {
      patch.favoriteGenres = body.favoriteGenres
        .filter((g): g is string => typeof g === 'string')
        .map((g) => g.trim().slice(0, 64))
        .filter(Boolean)
        .slice(0, 12);
    }
    if (Array.isArray(body.seedItemIds)) {
      patch.seedItemIds = body.seedItemIds
        .filter((id): id is string => typeof id === 'string' && isValidMediaId(id))
        .slice(0, 12);
    }
    if (Array.isArray(body.dislikedItemIds)) {
      patch.dislikedItemIds = body.dislikedItemIds
        .filter((id): id is string => typeof id === 'string' && isValidMediaId(id))
        .slice(0, 20);
    }
    if (Array.isArray(body.preferredMediaTypes)) {
      const validTypes = body.preferredMediaTypes.filter(
        (t): t is OrbitMediaType => t === 'Movie' || t === 'Series'
      );
      if (validTypes.length > 0) {
        patch.preferredMediaTypes = validTypes;
      }
    }

    const updated = service.updatePreferences(user, patch);
    return jsonNoStore({ preferences: updated });
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const service = getOrbitService();
    const rawMode = request.nextUrl.searchParams.get('mode');
    const mode = rawMode === null || rawMode === '' ? 'history' : rawMode;
    if (mode !== 'history' && mode !== 'profile') {
      return jsonNoStore(
        { error: 'Invalid deletion mode. Expected "history" or "profile".' },
        400
      );
    }
    if (mode === 'profile') {
      service.resetUserProfile(user);
    } else {
      service.deleteUserHistory(user);
    }

    const counts = service.repo.getUserCounts(user.serverKey, user.userId);
    return jsonNoStore({
      deleted: true,
      mode,
      remainingEvents: counts.eventCount,
      remainingFeedback: counts.feedbackCount
    });
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

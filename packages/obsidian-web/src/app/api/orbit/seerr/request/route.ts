import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '@/app/api/recommendations/_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const mediaType = body?.mediaType;
    const tmdbId = Number(body?.tmdbId);

    if (mediaType !== 'movie' && mediaType !== 'tv') {
      return jsonNoStore({ error: 'mediaType must be movie or tv.' }, 400);
    }
    if (!Number.isFinite(tmdbId) || tmdbId <= 0) {
      return jsonNoStore({ error: 'Valid numeric tmdbId is required.' }, 400);
    }

    const seasons = Array.isArray(body?.seasons)
      ? body.seasons.map((s) => Number(s)).filter((n) => Number.isFinite(n) && n > 0)
      : undefined;

    const service = getOrbitService();
    const res = await service.seerr.requestTitle(user, {
      mediaType,
      tmdbId: Math.round(tmdbId),
      seasons
    });
    return jsonNoStore(res, 201);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

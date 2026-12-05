import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '@/app/api/recommendations/_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ mediaType: string; tmdbId: string }> }
) {
  try {
    const { mediaType, tmdbId } = await context.params;
    if (mediaType !== 'movie' && mediaType !== 'tv') {
      return jsonNoStore({ error: 'Invalid mediaType.' }, 400);
    }
    if (!/^\d{1,12}$/.test(tmdbId)) {
      return jsonNoStore({ error: 'Invalid tmdbId.' }, 400);
    }
    const idNum = Number(tmdbId);
    if (!Number.isSafeInteger(idNum) || idNum <= 0) {
      return jsonNoStore({ error: 'Invalid tmdbId.' }, 400);
    }

    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const service = getOrbitService();
    const detail = await service.seerr.getTitleDetail(user, mediaType, idNum);
    return jsonNoStore(detail);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

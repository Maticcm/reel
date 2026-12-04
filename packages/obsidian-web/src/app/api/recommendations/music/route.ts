import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitMusicService } from '@/orbit/music/service';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '../_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { user, accessToken } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const refresh = request.nextUrl.searchParams.get('refresh') === '1';
    const service = getOrbitMusicService();
    const res = await service.getMusicRecommendations(user, accessToken, { forceRefresh: refresh });
    return jsonNoStore(res);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

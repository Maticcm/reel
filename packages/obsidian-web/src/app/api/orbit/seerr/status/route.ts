import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '@/app/api/recommendations/_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const service = getOrbitService();
    return jsonNoStore(service.seerr.getPublicStatus(user));
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '../_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { user, accessToken } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const runEval = request.nextUrl.searchParams.get('eval') === '1';
    const service = getOrbitService();
    const status = await service.getStatus(user, accessToken, { runEval });
    return jsonNoStore(status);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

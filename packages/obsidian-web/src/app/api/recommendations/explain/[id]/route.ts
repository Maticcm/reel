import { NextRequest } from 'next/server';
import { isValidMediaId } from '@/orbit/core/utilities';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '../../_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!isValidMediaId(id)) {
      return jsonNoStore({ error: 'Invalid media ID.' }, 400);
    }

    const { user, accessToken } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const service = getOrbitService();
    const res = await service.explainRecommendation(user, accessToken, id);
    return jsonNoStore(res);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

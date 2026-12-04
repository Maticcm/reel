import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '@/app/api/recommendations/_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    if (!user.isAdmin) {
      return jsonNoStore({ error: 'Administrator privileges required.' }, 403);
    }
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const service = getOrbitService();
    const res = await service.seerr.testConnection(user, {
      baseUrl: typeof body?.baseUrl === 'string' ? body.baseUrl : undefined,
      apiKey: typeof body?.apiKey === 'string' ? body.apiKey : undefined
    });
    return jsonNoStore(res);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

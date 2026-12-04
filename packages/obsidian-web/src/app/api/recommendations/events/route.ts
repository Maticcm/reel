import { NextRequest } from 'next/server';
import { parseAndValidateEvents } from '@/orbit/ingestion/events';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '../_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as unknown;
    const events = parseAndValidateEvents(body);

    const service = getOrbitService();
    const res = service.ingestEvents(user, events);
    return jsonNoStore(res);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

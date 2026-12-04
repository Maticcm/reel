import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '@/app/api/recommendations/_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    if (!user.isAdmin) {
      return jsonNoStore({ error: 'Administrator privileges required.' }, 403);
    }
    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const service = getOrbitService();
    return jsonNoStore(service.seerr.getAdminConfig(user));
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    if (!user.isAdmin) {
      return jsonNoStore({ error: 'Administrator privileges required.' }, 403);
    }
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid configuration payload.' }, 400);
    }

    const service = getOrbitService();
    const updated = service.seerr.updateAdminConfig(user, {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      clearApiKey: body.clearApiKey === true,
      externalRecsEnabled:
        typeof body.externalRecsEnabled === 'boolean' ? body.externalRecsEnabled : undefined,
      mixInExistingShelves:
        typeof body.mixInExistingShelves === 'boolean' ? body.mixInExistingShelves : undefined,
      externalQuotaRatio:
        typeof body.externalQuotaRatio === 'number' ? body.externalQuotaRatio : undefined,
      requestPolicy:
        body.requestPolicy === 'admin_managed_proxy' || body.requestPolicy === 'mapped_user_only'
          ? body.requestPolicy
          : undefined,
      allowNonAdminRequests:
        typeof body.allowNonAdminRequests === 'boolean' ? body.allowNonAdminRequests : undefined,
      autoRequestEnabled:
        typeof body.autoRequestEnabled === 'boolean' ? body.autoRequestEnabled : undefined,
      autoRequestQuotaDaily:
        typeof body.autoRequestQuotaDaily === 'number' ? body.autoRequestQuotaDaily : undefined,
      syncIntervalMinutes:
        typeof body.syncIntervalMinutes === 'number' ? body.syncIntervalMinutes : undefined,
      cacheTtlMinutes:
        typeof body.cacheTtlMinutes === 'number' ? body.cacheTtlMinutes : undefined
    });

    return jsonNoStore(updated);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

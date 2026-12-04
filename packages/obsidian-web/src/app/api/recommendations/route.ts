import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import type { OrbitMediaType } from '@/orbit/core/types';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from './_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { user, accessToken } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const sp = request.nextUrl.searchParams;
    const refresh = sp.get('refresh') === '1' || sp.get('refresh') === 'true';
    const genre = sp.get('genre')?.trim() || null;
    const query = sp.get('search')?.trim() || '';
    const mediaTypeParam = sp.get('type')?.trim();
    const preferredMediaTypes: OrbitMediaType[] | undefined =
      mediaTypeParam === 'Movie' || mediaTypeParam === 'Series'
        ? [mediaTypeParam]
        : undefined;

    const maxRuntimeRaw = Number.parseInt(sp.get('maxRuntime') ?? '', 10);
    const maxRuntimeMinutes =
      Number.isFinite(maxRuntimeRaw) && maxRuntimeRaw > 0 ? maxRuntimeRaw : null;

    const service = getOrbitService();
    const result = await service.getHomeRecommendations(user, accessToken, {
      forceRefresh: refresh,
      sessionContext:
        genre || query || preferredMediaTypes || maxRuntimeMinutes
          ? {
              selectedGenre: genre,
              recentSearchTerms: query ? [query] : undefined,
              preferredMediaTypes,
              maxRuntimeMinutes
            }
          : undefined
    });

    return jsonNoStore(result);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

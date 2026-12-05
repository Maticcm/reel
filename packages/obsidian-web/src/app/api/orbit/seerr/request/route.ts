import { NextRequest } from 'next/server';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '@/app/api/recommendations/_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 && raw <= 999_999_999_999 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d{1,12}$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const mediaType = body?.mediaType;
    const tmdbId = parsePositiveIntId(body?.tmdbId);

    if (mediaType !== 'movie' && mediaType !== 'tv') {
      return jsonNoStore({ error: 'mediaType must be movie or tv.' }, 400);
    }
    if (tmdbId === null) {
      return jsonNoStore({ error: 'Valid numeric tmdbId is required.' }, 400);
    }

    let seasons: number[] | undefined;
    if (body?.seasons !== undefined) {
      if (!Array.isArray(body.seasons)) {
        return jsonNoStore({ error: 'seasons must be an array of positive integer season numbers.' }, 400);
      }
      const parsedSeasons: number[] = [];
      for (const entry of body.seasons) {
        if (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < 1 || entry > 1000) {
          return jsonNoStore({ error: 'seasons must be an array of positive integer season numbers.' }, 400);
        }
        parsedSeasons.push(entry);
      }
      seasons = [...new Set(parsedSeasons)];
    }

    const service = getOrbitService();
    const res = await service.seerr.requestTitle(user, {
      mediaType,
      tmdbId,
      seasons
    });
    return jsonNoStore(res, 201);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

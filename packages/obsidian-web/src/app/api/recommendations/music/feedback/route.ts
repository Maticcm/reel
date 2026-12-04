import { NextRequest } from 'next/server';
import { isValidMediaId } from '@/orbit/core/utilities';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitMusicService } from '@/orbit/music/service';
import type { OrbitMusicFeedbackType } from '@/orbit/music/types';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '../../_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_MUSIC_FB = new Set(['like', 'dislike', 'not_interested', 'clear']);

export async function POST(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
    const feedbackType = String(body?.feedbackType ?? '');
    if (!isValidMediaId(itemId) || !VALID_MUSIC_FB.has(feedbackType)) {
      return jsonNoStore({ error: 'Invalid music feedback payload.' }, 400);
    }

    const service = getOrbitMusicService();
    service.submitFeedback(user, itemId, feedbackType as OrbitMusicFeedbackType | 'clear');
    return jsonNoStore({ updated: true, feedbackType: feedbackType === 'clear' ? null : feedbackType });
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

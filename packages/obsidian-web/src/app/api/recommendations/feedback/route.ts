import { NextRequest } from 'next/server';
import { isValidFeedbackItemId } from '@/orbit/core/utilities';
import type { OrbitFeedbackType } from '@/orbit/core/types';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitService } from '@/orbit/learning/pipeline';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '../_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_FEEDBACK = new Set<string>(['like', 'dislike', 'not_interested', 'hide', 'clear']);

export async function POST(request: NextRequest) {
  try {
    const { user, accessToken } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
    const feedbackType = typeof body?.feedbackType === 'string' ? body.feedbackType.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 120) : undefined;

    if (!isValidFeedbackItemId(itemId)) {
      return jsonNoStore({ error: 'Invalid itemId.' }, 400);
    }
    if (!VALID_FEEDBACK.has(feedbackType)) {
      return jsonNoStore({ error: 'Invalid feedbackType.' }, 400);
    }

    const service = getOrbitService();
    const res = await service.submitFeedback(user, accessToken, {
      itemId,
      feedbackType: feedbackType as OrbitFeedbackType | 'clear',
      reason
    });
    return jsonNoStore(res);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

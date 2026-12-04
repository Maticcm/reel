import { NextRequest } from 'next/server';
import { isValidMediaId, sanitizeMetadata } from '@/orbit/core/utilities';
import { verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import { getOrbitMusicService } from '@/orbit/music/service';
import type { OrbitMusicEventType } from '@/orbit/music/types';
import { enforceRateLimit, handleOrbitApiError, jsonNoStore } from '../../_utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_MUSIC_EVENTS = new Set<OrbitMusicEventType>([
  'music_play_start',
  'music_play_progress',
  'music_play_complete',
  'music_skip',
  'music_favorite'
]);

export async function POST(request: NextRequest) {
  try {
    const { user } = await verifyJellyfinRequestAuth(request);
    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
    const eventType = String(body?.eventType ?? '') as OrbitMusicEventType;
    if (!isValidMediaId(itemId)) {
      return jsonNoStore({ error: 'Invalid music itemId.' }, 400);
    }
    if (!VALID_MUSIC_EVENTS.has(eventType)) {
      return jsonNoStore({ error: 'Invalid music eventType.' }, 400);
    }

    const service = getOrbitMusicService();
    service.recordEvent(user, {
      eventId: typeof body?.eventId === 'string' ? body.eventId.slice(0, 128) : undefined,
      eventType,
      itemId,
      metadata: sanitizeMetadata(body?.metadata)
    });
    return jsonNoStore({ accepted: true });
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

import { NextResponse } from 'next/server';
import { SlidingWindowRateLimiter } from '@/orbit/core/utilities';
import { OrbitAuthError } from '@/orbit/ingestion/jellyfin-auth';
import { OrbitAccessError } from '@/orbit/learning/pipeline';
import { OrbitSeerrError } from '@/orbit/seerr/service';

const readLimiter = new SlidingWindowRateLimiter(120, 60_000);
const writeLimiter = new SlidingWindowRateLimiter(180, 60_000);

export function enforceRateLimit(
  serverKey: string,
  userId: string,
  kind: 'read' | 'write'
): NextResponse | null {
  const limiter = kind === 'read' ? readLimiter : writeLimiter;
  const ok = limiter.allow(`${kind}:${serverKey}:${userId}`);
  if (ok) return null;

  return NextResponse.json(
    { error: 'Rate limit exceeded. Retry shortly.' },
    { status: 429, headers: { 'Cache-Control': 'no-store' } }
  );
}

export function jsonNoStore<T>(
  data: T,
  status = 200,
  extraHeaders?: Record<string, string>
): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      ...(extraHeaders ?? {})
    }
  });
}

export function handleOrbitApiError(err: unknown): NextResponse {
  if (err instanceof OrbitAuthError) {
    return jsonNoStore(
      { error: err.message },
      err.statusCode,
      err.statusCode === 401 ? { 'X-Obsidian-Auth-Expired': '1' } : undefined
    );
  }
  if (err instanceof OrbitAccessError) {
    return jsonNoStore({ error: err.message }, err.statusCode);
  }
  if (err instanceof OrbitSeerrError) {
    return jsonNoStore({ error: err.message, ...(err.extra ?? {}) }, err.statusCode);
  }
  const message = err instanceof Error ? err.message : 'Recommendation request failed.';
  if (
    message.includes('Invalid')
    || message.includes('Unsupported')
    || message.includes('required')
    || message.includes('must contain')
  ) {
    return jsonNoStore({ error: message }, 400);
  }
  return jsonNoStore({ error: 'ORBIT recommendation service temporarily unavailable.' }, 500);
}

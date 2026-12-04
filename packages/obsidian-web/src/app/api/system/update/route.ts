import { NextRequest } from 'next/server';
import { getConfiguredJellyfinUrls } from '@/orbit/ingestion/jellyfin-config';
import { extractAuthCredentials, OrbitAuthError, verifyJellyfinRequestAuth } from '@/orbit/ingestion/jellyfin-auth';
import {
  enforceRateLimit,
  handleOrbitApiError,
  jsonNoStore
} from '@/app/api/recommendations/_utils';
import {
  UpdaterConfigError,
  UpdaterConflictError,
  checkForUpdates,
  triggerSystemUpdate
} from '@/lib/system/updater';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function requireUpdateAdmin(request: NextRequest) {
  const { serverUrl } = extractAuthCredentials(request);
  if (!getConfiguredJellyfinUrls().includes(serverUrl)) {
    throw new OrbitAuthError('Software updates require an administrator on a server configured by Reel.', 403);
  }

  const { user } = await verifyJellyfinRequestAuth(request);
  if (!user.isAdmin) throw new OrbitAuthError('Administrator privileges required.', 403);
  return user;
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireUpdateAdmin(request);

    const limited = enforceRateLimit(user.serverKey, user.userId, 'read');
    if (limited) return limited;

    const force = request.nextUrl.searchParams.get('force') === '1';
    const status = await checkForUpdates({ force });
    return jsonNoStore(status);
  } catch (err) {
    return handleOrbitApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireUpdateAdmin(request);

    const limited = enforceRateLimit(user.serverKey, user.userId, 'write');
    if (limited) return limited;

    const job = await triggerSystemUpdate();
    return jsonNoStore({ job }, job.state === 'failed' ? 502 : 202);
  } catch (err) {
    if (err instanceof UpdaterConflictError || err instanceof UpdaterConfigError) {
      return jsonNoStore({ error: err.message }, err.statusCode);
    }
    return handleOrbitApiError(err);
  }
}

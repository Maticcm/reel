'use client';

import type {
  SystemUpdateStatusResponse,
  UpdateJobSnapshot
} from './update-types';
import { reportUnauthorizedSession } from '@/lib/jellyfin/client';
import { useAuthStore } from '@/store/auth-store';

export const systemUpdateQueryKey = (serverUrl?: string, userId?: string) =>
  ['reel', 'system', 'update', serverUrl ?? '', userId ?? ''] as const;

export class SystemUpdateApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'SystemUpdateApiError';
  }
}

function getAuthHeaders(): Record<string, string> | null {
  const auth = useAuthStore.getState();
  const server = auth.getActiveServer();
  const session = auth.getActiveSession();
  if (!server?.url || !session?.accessToken) {
    return null;
  }
  return {
    'X-Obsidian-Server': server.url,
    Authorization: `Bearer ${session.accessToken}`
  };
}

function notifyIfAuthExpired(res: Response, headers: Record<string, string>): void {
  if (res.status === 401 && res.headers.get('x-obsidian-auth-expired') === '1') {
    const authHeader = headers.Authorization ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim() || undefined;
    reportUnauthorizedSession(headers['X-Obsidian-Server'] ?? '', token);
  }
}

export async function fetchSystemUpdateStatus(
  force = false,
  signal?: AbortSignal
): Promise<SystemUpdateStatusResponse> {
  const headers = getAuthHeaders();
  if (!headers) {
    throw new SystemUpdateApiError('Administrator session required.', 401);
  }

  const res = await fetch(`/api/system/update${force ? '?force=1' : ''}`, {
    method: 'GET',
    headers,
    signal,
    cache: 'no-store'
  });

  if (!res.ok) {
    notifyIfAuthExpired(res, headers);
    const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new SystemUpdateApiError(
      errJson?.error || `Failed to check for updates (HTTP ${res.status})`,
      res.status
    );
  }

  return (await res.json()) as SystemUpdateStatusResponse;
}

export async function triggerSystemUpdateRequest(): Promise<UpdateJobSnapshot> {
  const headers = getAuthHeaders();
  if (!headers) {
    throw new SystemUpdateApiError('Administrator session required.', 401);
  }

  const res = await fetch('/api/system/update', {
    method: 'POST',
    headers,
    cache: 'no-store'
  });

  const data = (await res.json().catch(() => null)) as
    | { job?: UpdateJobSnapshot; error?: string }
    | null;

  if (!res.ok || !data?.job) {
    notifyIfAuthExpired(res, headers);
    throw new SystemUpdateApiError(
      data?.error || `Failed to start update (HTTP ${res.status})`,
      res.status
    );
  }

  return data.job;
}

/**
 * Poll `/api/runtime-config` until Reel restarts and answers healthy again.
 * Triggers `onRecovered` once recovered (or if `previousSha` changes).
 */
export function startServerRecoveryPolling(options: {
  previousSha: string;
  onStatus?: (attempt: number) => void;
  onRecovered: (nextSha?: string) => void;
  onTimeout: () => void;
}): () => void {
  let cancelled = false;
  let sawDowntime = false;
  let attempts = 0;
  let timer: number | null = null;
  let activeController: AbortController | null = null;
  const maxAttempts = 45; // ~90s window for container rebuild/restart

  const poll = async () => {
    if (cancelled) return;
    attempts += 1;
    options.onStatus?.(attempts);

    const controller = new AbortController();
    activeController = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 3_000);

    try {
      const res = await fetch(`/api/runtime-config?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal
      });
      if (cancelled) return;

      if (res.ok) {
        const cfg = (await res.json()) as { commitSha?: string };
        if (cancelled) return;
        const changed =
          cfg.commitSha &&
          options.previousSha &&
          cfg.commitSha !== 'unknown' &&
          cfg.commitSha !== options.previousSha;

        if (changed || (sawDowntime && attempts >= 2)) {
          options.onRecovered(cfg.commitSha);
          return;
        }
      } else {
        sawDowntime = true;
      }
    } catch {
      if (cancelled) return;
      sawDowntime = true;
    } finally {
      window.clearTimeout(timeoutId);
      if (activeController === controller) {
        activeController = null;
      }
    }

    if (cancelled) return;

    if (attempts >= maxAttempts) {
      options.onTimeout();
      return;
    }

    timer = window.setTimeout(poll, 2_000);
  };

  timer = window.setTimeout(poll, 2_500);
  return () => {
    cancelled = true;
    activeController?.abort();
    activeController = null;
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };
}

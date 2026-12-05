'use client';

import { useEffect, useRef } from 'react';
import type {
  OrbitEventInput,
  OrbitEventType,
  OrbitExplanation,
  OrbitFeedbackType,
  OrbitHomeResponse,
  OrbitSimilarResponse,
  OrbitStatusResponse,
  OrbitUserPreferences,
  ScoreBreakdown
} from '@/orbit/core/types';
import type {
  SeerrAdminConfigPublic,
  SeerrAvailabilityState,
  SeerrMediaType,
  SeerrPublicStatus,
  SeerrRequestPolicy,
  SeerrRequestRecord,
  SeerrTitleDetail
} from '@/orbit/seerr/types';
import type {
  OrbitMusicEventType,
  OrbitMusicFeedbackType,
  OrbitMusicHomeResponse
} from '@/orbit/music/types';
import { reportUnauthorizedSession } from '@/lib/jellyfin/client';
import { useAuthStore } from '@/store/auth-store';

export const orbitQueryKeys = {
  root: ['obsidian', 'orbit'] as const,
  home: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'orbit', 'home', serverUrl ?? '', userId ?? ''] as const,
  similar: (serverUrl?: string, userId?: string, itemId?: string) =>
    ['obsidian', 'orbit', 'similar', serverUrl ?? '', userId ?? '', itemId ?? ''] as const,
  explain: (serverUrl?: string, userId?: string, itemId?: string) =>
    ['obsidian', 'orbit', 'explain', serverUrl ?? '', userId ?? '', itemId ?? ''] as const,
  status: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'orbit', 'status', serverUrl ?? '', userId ?? ''] as const,
  preferences: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'orbit', 'preferences', serverUrl ?? '', userId ?? ''] as const,
  seerrStatus: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'orbit', 'seerr', 'status', serverUrl ?? '', userId ?? ''] as const,
  seerrConfig: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'orbit', 'seerr', 'config', serverUrl ?? '', userId ?? ''] as const,
  seerrTitle: (serverUrl?: string, userId?: string, mediaType?: string, tmdbId?: number) =>
    ['obsidian', 'orbit', 'seerr', 'title', serverUrl ?? '', userId ?? '', mediaType ?? '', tmdbId ?? 0] as const,
  seerrRequests: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'orbit', 'seerr', 'requests', serverUrl ?? '', userId ?? ''] as const,
  musicHome: (serverUrl?: string, userId?: string) =>
    ['obsidian', 'orbit', 'music', 'home', serverUrl ?? '', userId ?? ''] as const
};

const SESSION_STORAGE_KEY = 'obsidian.orbit.session.v1';
const ATTRIBUTION_STORAGE_KEY = 'obsidian.orbit.attribution.v1';

interface StoredAttribution {
  recommendationId: string;
  shelfId: string;
  position: number;
  recordedAt: number;
}

export function getOrbitSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `orbit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'fallback-session';
  }
}

export function recordRecommendationAttribution(
  itemId: string,
  info: { recommendationId: string; shelfId: string; position: number }
): void {
  if (typeof window === 'undefined' || !itemId) return;
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, StoredAttribution>;
    const now = Date.now();
    // Prune expired entries > 45 minutes
    for (const [k, v] of Object.entries(map)) {
      if (now - v.recordedAt > 45 * 60_000) {
        delete map[k];
      }
    }
    map[itemId] = {
      recommendationId: info.recommendationId,
      shelfId: info.shelfId,
      position: info.position,
      recordedAt: now
    };
    window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors cleanly.
  }
}

export function getRecentAttribution(itemId: string): StoredAttribution | null {
  if (typeof window === 'undefined' || !itemId) return null;
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StoredAttribution>;
    const hit = map[itemId];
    if (!hit) return null;
    if (Date.now() - hit.recordedAt > 45 * 60_000) {
      return null;
    }
    return hit;
  } catch {
    return null;
  }
}

function getActiveAuthScope(): string | null {
  const auth = useAuthStore.getState();
  const server = auth.getActiveServer();
  const session = auth.getActiveSession();
  const userId = session?.user?.Id;
  if (!server?.url || !session?.accessToken || !userId) {
    return null;
  }
  return `${server.url.trim().replace(/\/+$/, '')}::${userId}`;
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

export class OrbitApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'OrbitApiError';
  }
}

async function orbitFetch<T>(
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
    keepalive?: boolean;
  }
): Promise<T> {
  const authHeaders = getAuthHeaders();
  if (!authHeaders) {
    throw new OrbitApiError('Not signed in to a Jellyfin server.', 401);
  }
  const serverUrl = authHeaders['X-Obsidian-Server'] ?? '';
  const accessToken = (authHeaders.Authorization ?? '').replace(/^Bearer\s+/i, '');

  const res = await fetch(path, {
    method: options?.method ?? 'GET',
    headers: {
      ...authHeaders,
      ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {})
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options?.signal,
    keepalive: options?.keepalive,
    cache: 'no-store'
  });

  if (!res.ok) {
    if (res.status === 401 && res.headers.get('X-Obsidian-Auth-Expired') === '1') {
      reportUnauthorizedSession(serverUrl, accessToken);
    }
    const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new OrbitApiError(errJson?.error || `ORBIT API error (${res.status})`, res.status);
  }

  return (await res.json()) as T;
}

export async function fetchOrbitHome(options?: {
  refresh?: boolean;
  genre?: string;
  search?: string;
  signal?: AbortSignal;
}): Promise<OrbitHomeResponse> {
  const params = new URLSearchParams();
  if (options?.refresh) params.set('refresh', '1');
  if (options?.genre) params.set('genre', options.genre);
  if (options?.search) params.set('search', options.search);
  const qs = params.toString();
  return orbitFetch<OrbitHomeResponse>(`/api/recommendations${qs ? `?${qs}` : ''}`, {
    signal: options?.signal
  });
}

export async function fetchOrbitSimilar(
  itemId: string,
  limit = 16,
  signal?: AbortSignal
): Promise<OrbitSimilarResponse> {
  const response = await orbitFetch<OrbitSimilarResponse | null>(
    `/api/recommendations/similar/${encodeURIComponent(itemId)}?limit=${limit}`,
    { signal }
  );
  if (!Array.isArray(response?.items)) {
    throw new Error('ORBIT returned an invalid similar items response.');
  }

  return {
    ...response,
    items: response.items.filter((entry) => typeof entry?.item?.Id === 'string' && entry.item.Id)
  };
}

export async function fetchOrbitExplanation(
  itemId: string,
  signal?: AbortSignal
): Promise<{
  itemId: string;
  title: string;
  explanation: OrbitExplanation;
  breakdown: ScoreBreakdown;
  topGenres: Array<{ name: string; weight: number }>;
}> {
  return orbitFetch(`/api/recommendations/explain/${encodeURIComponent(itemId)}`, { signal });
}

export async function submitOrbitFeedback(
  itemId: string,
  feedbackType: OrbitFeedbackType | 'clear',
  reason?: string
): Promise<{ updated: boolean; feedbackType: OrbitFeedbackType | null }> {
  return orbitFetch('/api/recommendations/feedback', {
    method: 'POST',
    body: { itemId, feedbackType, reason }
  });
}

export async function fetchOrbitPreferences(signal?: AbortSignal): Promise<{
  preferences: OrbitUserPreferences;
  confidence: OrbitHomeResponse['confidence'] | null;
  profileSummary: {
    topGenres: Array<{ name: string; weight: number }>;
    topDirectors: Array<{ name: string; weight: number }>;
    topThemes: Array<{ name: string; weight: number }>;
  } | null;
  feedbackCount: number;
}> {
  return orbitFetch('/api/recommendations/preferences', { signal });
}

export async function updateOrbitPreferences(
  patch: Partial<OrbitUserPreferences>
): Promise<{ preferences: OrbitUserPreferences }> {
  return orbitFetch('/api/recommendations/preferences', {
    method: 'POST',
    body: patch
  });
}

export async function resetOrbitProfile(): Promise<{ reset: boolean; preferences: OrbitUserPreferences }> {
  return orbitFetch('/api/recommendations/preferences', {
    method: 'POST',
    body: { action: 'reset_profile' }
  });
}

export async function deleteOrbitHistory(): Promise<{
  deleted: boolean;
  mode?: string;
  remainingEvents?: number;
  remainingFeedback?: number;
}> {
  return orbitFetch('/api/recommendations/preferences?mode=history', {
    method: 'DELETE'
  });
}

export async function fetchOrbitStatus(
  runEval = false,
  signal?: AbortSignal
): Promise<OrbitStatusResponse & {
  preferences: OrbitUserPreferences;
  profileSummary: {
    topGenres: Array<{ name: string; weight: number }>;
    topDirectors: Array<{ name: string; weight: number }>;
    topThemes: Array<{ name: string; weight: number }>;
  } | null;
}> {
  return orbitFetch(`/api/recommendations/status${runEval ? '?eval=1' : ''}`, { signal });
}

export async function fetchSeerrStatus(signal?: AbortSignal): Promise<SeerrPublicStatus> {
  return orbitFetch('/api/orbit/seerr/status', { signal });
}

export async function fetchSeerrSearch(query: string, signal?: AbortSignal): Promise<{ items: Array<{ tmdbId: number; mediaType: SeerrMediaType; title: string; releaseYear: number | null; posterUrl: string | null; availability: SeerrAvailabilityState }> }> {
  return orbitFetch(`/api/orbit/seerr/search?q=${encodeURIComponent(query)}`, { signal });
}

export async function fetchSeerrAdminConfig(signal?: AbortSignal): Promise<SeerrAdminConfigPublic> {
  return orbitFetch('/api/orbit/seerr/config', { signal });
}

export async function saveSeerrAdminConfig(patch: {
  enabled?: boolean;
  baseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  externalRecsEnabled?: boolean;
  mixInExistingShelves?: boolean;
  externalQuotaRatio?: number;
  requestPolicy?: SeerrRequestPolicy;
  allowNonAdminRequests?: boolean;
  autoRequestEnabled?: boolean;
  autoRequestQuotaDaily?: number;
  syncIntervalMinutes?: number;
  cacheTtlMinutes?: number;
}): Promise<SeerrAdminConfigPublic> {
  return orbitFetch('/api/orbit/seerr/config', {
    method: 'POST',
    body: patch
  });
}

export async function testSeerrConnection(override?: {
  baseUrl?: string;
  apiKey?: string;
}): Promise<{ ok: boolean; version?: string; message: string; checkedAt: number; latencyMs?: number }> {
  return orbitFetch('/api/orbit/seerr/test', {
    method: 'POST',
    body: override ?? {}
  });
}

export async function fetchSeerrTitleDetail(
  mediaType: SeerrMediaType,
  tmdbId: number,
  signal?: AbortSignal
): Promise<SeerrTitleDetail> {
  return orbitFetch(`/api/orbit/seerr/title/${mediaType}/${tmdbId}`, { signal });
}

export async function submitSeerrRequest(input: {
  mediaType: SeerrMediaType;
  tmdbId: number;
  seasons?: number[];
}): Promise<{
  request: SeerrRequestRecord;
  availability: SeerrAvailabilityState;
  pendingApproval: boolean;
}> {
  return orbitFetch('/api/orbit/seerr/request', {
    method: 'POST',
    body: input
  });
}

export async function fetchSeerrRequests(signal?: AbortSignal): Promise<{ requests: SeerrRequestRecord[] }> {
  return orbitFetch('/api/orbit/seerr/requests', { signal });
}

export async function fetchOrbitMusicHome(
  refresh = false,
  signal?: AbortSignal
): Promise<OrbitMusicHomeResponse> {
  return orbitFetch(`/api/recommendations/music${refresh ? '?refresh=1' : ''}`, { signal });
}

export async function trackOrbitMusicEvent(input: {
  eventType: OrbitMusicEventType;
  itemId: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (typeof window === 'undefined' || !getAuthHeaders()) return;
  try {
    await orbitFetch('/api/recommendations/music/events', {
      method: 'POST',
      body: input
    });
  } catch {
    // Telemetry is non-blocking.
  }
}

export async function submitOrbitMusicFeedback(
  itemId: string,
  feedbackType: OrbitMusicFeedbackType | 'clear'
): Promise<{ updated: boolean; feedbackType: OrbitMusicFeedbackType | null }> {
  return orbitFetch('/api/recommendations/music/feedback', {
    method: 'POST',
    body: { itemId, feedbackType }
  });
}

// Debounced Event Batcher
const MAX_SENT_IMPRESSIONS = 2000;
const pendingEvents: OrbitEventInput[] = [];
let pendingScope: string | null = null;
let flushTimer: number | null = null;
const sentImpressions = new Set<string>();
let lifecycleHookInstalled = false;

export function resetOrbitClientForSessionChange(): void {
  if (flushTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  pendingEvents.length = 0;
  pendingScope = null;
  sentImpressions.clear();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      window.sessionStorage.removeItem(ATTRIBUTION_STORAGE_KEY);
    } catch {
      // Ignore storage errors cleanly.
    }
  }
}

export function flushOrbitEvents(useKeepalive = false): void {
  if (typeof window === 'undefined' || pendingEvents.length === 0) return;
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }

  const headers = getAuthHeaders();
  const activeScope = getActiveAuthScope();
  if (!headers || !activeScope || pendingScope !== activeScope) {
    pendingEvents.length = 0;
    pendingScope = null;
    return;
  }

  if (useKeepalive) {
    while (pendingEvents.length > 0) {
      const batch = pendingEvents.splice(0, 40);
      void orbitFetch('/api/recommendations/events', {
        method: 'POST',
        body: { events: batch },
        keepalive: true
      }).catch(() => {
        // Telemetry is strictly non-blocking and must never disrupt UI.
      });
    }
    pendingScope = null;
    return;
  }

  const batch = pendingEvents.splice(0, 40);
  if (pendingEvents.length === 0) {
    pendingScope = null;
  } else {
    flushTimer = window.setTimeout(() => {
      flushTimer = null;
      flushOrbitEvents(false);
    }, 50);
  }

  void orbitFetch('/api/recommendations/events', {
    method: 'POST',
    body: { events: batch },
    keepalive: false
  }).catch(() => {
    // Telemetry is strictly non-blocking and must never disrupt UI.
  });
}

function ensureLifecycleFlushHook(): void {
  if (typeof window === 'undefined' || lifecycleHookInstalled) return;
  lifecycleHookInstalled = true;
  window.addEventListener('pagehide', () => flushOrbitEvents(true));
}

export function trackOrbitEvent(input: {
  eventType: OrbitEventType;
  itemId: string;
  recommendationId?: string;
  shelfId?: string;
  position?: number;
  metadata?: Record<string, unknown>;
  immediate?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  const activeScope = getActiveAuthScope();
  if (!getAuthHeaders() || !activeScope) return;
  ensureLifecycleFlushHook();

  if (pendingScope && pendingScope !== activeScope) {
    if (flushTimer !== null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    pendingEvents.length = 0;
  }
  pendingScope = activeScope;

  const sessionId = getOrbitSessionId();
  const recentAttr =
    !input.recommendationId && input.itemId && input.itemId !== '__search__'
      ? getRecentAttribution(input.itemId)
      : null;

  const event: OrbitEventInput = {
    eventId:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    sessionId,
    eventType: input.eventType,
    itemId: input.itemId,
    timestamp: Date.now(),
    recommendationId: input.recommendationId ?? recentAttr?.recommendationId,
    shelfId: input.shelfId ?? recentAttr?.shelfId,
    position: input.position ?? recentAttr?.position,
    metadata: input.metadata
  };

  pendingEvents.push(event);
  if (input.immediate || pendingEvents.length >= 12) {
    flushOrbitEvents(false);
    return;
  }

  if (flushTimer === null) {
    flushTimer = window.setTimeout(() => {
      flushTimer = null;
      flushOrbitEvents(false);
    }, 1200);
  }
}

export function useOrbitImpression(params: {
  itemId?: string | null;
  recommendationId?: string;
  shelfId?: string;
  position?: number;
  isExploration?: boolean;
  enabled: boolean;
}) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !params.enabled || !params.itemId || !params.recommendationId) {
      return;
    }
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }

    const sessionId = getOrbitSessionId();
    const dedupKey = `${sessionId}::${params.recommendationId}::${params.itemId}`;
    if (sentImpressions.has(dedupKey)) {
      return;
    }

    let timer: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        if (visible && timer === null) {
          timer = window.setTimeout(() => {
            timer = null;
            if (sentImpressions.has(dedupKey)) return;
            sentImpressions.add(dedupKey);
            if (sentImpressions.size > MAX_SENT_IMPRESSIONS) {
              const oldest = sentImpressions.values().next().value;
              if (oldest !== undefined) sentImpressions.delete(oldest);
            }
            trackOrbitEvent({
              eventType: 'impression',
              itemId: params.itemId!,
              recommendationId: params.recommendationId,
              shelfId: params.shelfId,
              position: params.position,
              metadata: {
                isExploration: Boolean(params.isExploration)
              }
            });
          }, 1000);
        } else if (!visible && timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
      },
      { threshold: 0.5 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, [
    params.enabled,
    params.itemId,
    params.recommendationId,
    params.shelfId,
    params.position,
    params.isExploration
  ]);

  return ref;
}

import { createHash } from 'node:crypto';

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Normalizes a user/client supplied Jellyfin base URL and blocks dangerous protocols
 * or cloud metadata endpoints while supporting legitimate LAN/local homelab hosts.
 */
export function normalizeServerUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    // Block cloud metadata service addresses, unspecified addresses, and IPv6 link-local scopes
    if (
      !host
      || host === '0.0.0.0'
      || host === '::'
      || /^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)
      || host === '100.100.100.200'
      || host === 'metadata.google.internal'
      || host === 'metadata.goog'
      || host.endsWith('.internal')
      || /^::ffff:(?:169\.254\.\d{1,3}\.\d{1,3}|a9fe:[0-9a-f]{1,4}|100\.100\.100\.200|6464:64c8|0\.0\.0\.0)$/i.test(host)
      || /^fd00:ec2::254$/i.test(host)
      || /^fe[89ab][0-9a-f]:/i.test(host)
    ) {
      return null;
    }

    if (parsed.username || parsed.password) {
      return null;
    }

    parsed.hash = '';
    parsed.search = '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function buildServerKey(serverUrl: string, serverId?: string | null): string {
  const canonicalUrl = normalizeServerUrl(serverUrl) ?? serverUrl.trim().toLowerCase();
  const base = serverId?.trim() ? `${serverId.trim()}::${canonicalUrl}` : canonicalUrl;
  return sha256Hex(base).slice(0, 32);
}

export function isValidMediaId(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return false;
  return /^[a-zA-Z0-9_-]+$/.test(trimmed);
}

export function isExternalMediaId(raw: string): boolean {
  return /^ext:(movie|tv):\d{1,12}$/.test(raw.trim());
}

export function isValidFeedbackItemId(raw: string): boolean {
  const trimmed = raw.trim();
  return isValidMediaId(trimmed) || isExternalMediaId(trimmed);
}

const BLOCKED_METADATA_KEYS = new Set([
  'token',
  'accesstoken',
  'access_token',
  'api_key',
  'apikey',
  'password',
  'secret',
  'authorization',
  'cookie'
]);

export function sanitizeMetadata(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const out: Record<string, unknown> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 24);
  for (const [k, v] of entries) {
    if (BLOCKED_METADATA_KEYS.has(k.toLowerCase())) {
      continue;
    }
    if (
      typeof v === 'string'
      || typeof v === 'number'
      || typeof v === 'boolean'
      || v === null
    ) {
      out[k] = typeof v === 'string' ? v.slice(0, 240) : v;
    } else if (Array.isArray(v)) {
      out[k] = v
        .slice(0, 12)
        .filter((entry) => typeof entry === 'string' || typeof entry === 'number');
    }
  }
  return out;
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly maxKeys = 4096
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const prev = this.hits.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    this.hits.delete(key);
    if (active.length >= this.maxRequests) {
      this.hits.set(key, active);
      return false;
    }
    active.push(now);
    this.hits.set(key, active);
    if (this.hits.size > this.maxKeys) {
      for (const [k, timestamps] of this.hits.entries()) {
        if ((timestamps[timestamps.length - 1] ?? 0) <= cutoff) {
          this.hits.delete(k);
        }
      }
      while (this.hits.size > this.maxKeys) {
        const oldestKey = this.hits.keys().next().value;
        if (oldestKey === undefined) break;
        this.hits.delete(oldestKey);
      }
    }
    return true;
  }
}

export function percentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1)
  );
  return Math.round((sortedValues[idx] ?? 0) * 100) / 100;
}

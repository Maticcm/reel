import { createHash } from 'node:crypto';

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function parseIpv4Octets(host: string): [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number.parseInt(part, 10);
    if (value < 0 || value > 255) return null;
    octets.push(value);
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

function isBlockedIpv4Octets([a, b, c, d]: [number, number, number, number]): boolean {
  if (a === 0) return true; // RFC 1122 "this network" (0.0.0.0/8)
  if (a === 169 && b === 254) return true; // Cloud/link-local metadata (169.254.0.0/16)
  if (a === 100 && b === 100 && c === 100 && d === 200) return true; // Alibaba Cloud IMDS
  return false;
}

function parseIpv6Hextets(host: string): number[] | null {
  if (!host || host.includes('%')) return null;
  const doubleColonParts = host.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(':');
    const out: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
      out.push(Number.parseInt(token, 16));
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseGroups(doubleColonParts[0] ?? '');
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseGroups(doubleColonParts[0] ?? '');
  const right = parseGroups(doubleColonParts[1] ?? '');
  if (!left || !right) return null;
  const zeroCount = 8 - (left.length + right.length);
  if (zeroCount < 1) return null;
  return [...left, ...new Array<number>(zeroCount).fill(0), ...right];
}

function isBlockedIpv6Host(host: string): boolean {
  const h = parseIpv6Hextets(host);
  if (!h) return true;

  if (h.every((group) => group === 0)) return true; // Unspecified ::
  if ((h[0]! & 0xffc0) === 0xfe80) return true; // Link-local fe80::/10
  if (
    h[0] === 0xfd00 &&
    h[1] === 0x0ec2 &&
    h[2] === 0 &&
    h[3] === 0 &&
    h[4] === 0 &&
    h[5] === 0 &&
    h[6] === 0 &&
    h[7] === 0x0254
  ) {
    return true; // AWS IPv6 IMDS (fd00:ec2::254)
  }

  const isIpv4Mapped = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff;
  const isSiit = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0xffff && h[5] === 0;
  const isIpv4Compatible =
    h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0 && !(h[6] === 0 && h[7] === 1);
  const isNat64WellKnown = h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0;
  const isNat64Local = h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0x0001 && h[3] === 0 && h[4] === 0 && h[5] === 0;

  if (isIpv4Mapped || isSiit || isIpv4Compatible || isNat64WellKnown || isNat64Local) {
    const embeddedV4: [number, number, number, number] = [
      (h[6]! >> 8) & 0xff,
      h[6]! & 0xff,
      (h[7]! >> 8) & 0xff,
      h[7]! & 0xff
    ];
    if (isBlockedIpv4Octets(embeddedV4)) return true;
  }

  return false;
}

function isBlockedServerHost(host: string): boolean {
  if (!host) return true;
  if (host === 'metadata.google.internal' || host === 'metadata.goog' || host.endsWith('.internal')) {
    return true;
  }
  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    return isBlockedIpv4Octets(ipv4);
  }
  if (host.includes(':')) {
    return isBlockedIpv6Host(host);
  }
  return false;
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
    // Block cloud metadata service addresses, unspecified/0.0.0.0/8 addresses, and IPv6 link-local/NAT64 bypasses
    if (isBlockedServerHost(host)) {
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

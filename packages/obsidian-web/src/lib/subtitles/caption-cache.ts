import type { ParsedSubtitleCue } from './caption-parser';

const MAX_PARSED_CACHE_ENTRIES = 10;
const parsedCueCache = new Map<string, ParsedSubtitleCue[]>();
const CREDENTIAL_PARAM_PATTERN = /^(api_key|apikey|token|x-emby-token)$/i;

/**
 * Strips credential query parameters so parsed cue cache keys never hold raw
 * Jellyfin tokens and hit cleanly after token refresh for the same session.
 */
export function buildCaptionCacheKey(codec: string, rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, 'https://reel.invalid');
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (CREDENTIAL_PARAM_PATTERN.test(key)) {
        parsed.searchParams.delete(key);
      }
    }
    const base =
      parsed.origin === 'https://reel.invalid'
        ? `${parsed.pathname}${parsed.search}`
        : parsed.toString();
    return `${codec}:${base}`;
  } catch {
    return `${codec}:${rawUrl.replace(/([?&])(api_key|ApiKey|token|X-Emby-Token)=[^&#]*/gi, '$1')}`;
  }
}

export function readReelCaptionCache(key: string): ParsedSubtitleCue[] | undefined {
  const cached = parsedCueCache.get(key);
  if (!cached) return undefined;
  // Refresh LRU order cleanly on hit
  parsedCueCache.delete(key);
  parsedCueCache.set(key, cached);
  return cached;
}

export function writeReelCaptionCache(key: string, cues: ParsedSubtitleCue[]): void {
  if (parsedCueCache.has(key)) {
    parsedCueCache.delete(key);
  }
  parsedCueCache.set(key, cues);
  if (parsedCueCache.size > MAX_PARSED_CACHE_ENTRIES) {
    const oldestKey = parsedCueCache.keys().next().value;
    if (oldestKey) parsedCueCache.delete(oldestKey);
  }
}

export function clearReelCaptionCache(): void {
  parsedCueCache.clear();
}

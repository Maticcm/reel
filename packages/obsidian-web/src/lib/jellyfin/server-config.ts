import { normalizeServerUrl } from '@/orbit/core/utilities';

export function getConfiguredJellyfinUrls(): string[] {
  const configured = [
    process.env.REEL_DEV_SERVER_URL ?? process.env.OBSIDIAN_DEV_SERVER_URL ?? '',
    ...(process.env.REEL_DEFAULT_SERVER_URLS ?? process.env.OBSIDIAN_DEFAULT_SERVER_URLS ?? '').split(',')
  ];

  return [...new Set(configured.map(normalizeServerUrl).filter((url): url is string => url !== null))];
}

export function allowsCustomJellyfinServers(): boolean {
  return (process.env.REEL_ALLOW_SERVER_SELECTION ?? process.env.OBSIDIAN_ALLOW_SERVER_SELECTION) !== 'false';
}

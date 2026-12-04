import { NextResponse } from 'next/server';
import { getBuildInfo } from '@/lib/system/updater';

export const dynamic = 'force-dynamic';

export interface ObsidianRuntimeConfig {
  defaultServerUrls: string[];
  allowServerSelection: boolean;
  version?: string;
  commitSha?: string;
}

function normalizeServerUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');

  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export async function GET(): Promise<NextResponse<ObsidianRuntimeConfig>> {
  const configured = [
    process.env.REEL_DEV_SERVER_URL ?? process.env.OBSIDIAN_DEV_SERVER_URL ?? '',
    ...(process.env.REEL_DEFAULT_SERVER_URLS ?? process.env.OBSIDIAN_DEFAULT_SERVER_URLS ?? '').split(',')
  ]
    .map(normalizeServerUrl)
    .filter((url): url is string => url !== null);

  const uniqueUrls = Array.from(new Set(configured));
  const allowSelection =
    (process.env.REEL_ALLOW_SERVER_SELECTION ?? process.env.OBSIDIAN_ALLOW_SERVER_SELECTION) !== 'false';
  const build = getBuildInfo();

  return NextResponse.json(
    {
      defaultServerUrls: uniqueUrls,
      allowServerSelection: allowSelection,
      version: build.version,
      commitSha: build.shortSha
    },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0'
      }
    }
  );
}

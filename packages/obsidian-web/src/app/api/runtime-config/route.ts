import { NextResponse } from 'next/server';
import { allowsCustomJellyfinServers, getConfiguredJellyfinUrls } from '@/orbit/ingestion/jellyfin-config';
import { getBuildInfo } from '@/lib/system/updater';

export const dynamic = 'force-dynamic';

export interface ObsidianRuntimeConfig {
  defaultServerUrls: string[];
  allowServerSelection: boolean;
  version?: string;
  commitSha?: string;
}

export async function GET(): Promise<NextResponse<ObsidianRuntimeConfig>> {
  const build = getBuildInfo();

  return NextResponse.json(
    {
      defaultServerUrls: getConfiguredJellyfinUrls(),
      allowServerSelection: allowsCustomJellyfinServers(),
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

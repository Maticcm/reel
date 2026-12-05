'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Play } from 'lucide-react';
import { ImageType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { Button } from '@/components/ui/button';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import {
  withUserData,
  episodeCode,
  formatMediaDate,
  isPlayableVideo,
  playbackHref,
  playbackLabel
} from '@/lib/jellyfin/media-detail';
import { getWatchedProgressPercent } from '@/lib/jellyfin/items';
import { formatClock, formatRuntime, ticksToSeconds } from '@/lib/jellyfin/time';
import { useWatchlistStore } from '@/store/watchlist-store';

function EpisodeRow({
  episode,
  serverUrl,
  token,
  currentId
}: {
  episode: BaseItemDto;
  serverUrl?: string;
  token?: string;
  currentId?: string;
}) {
  const override = useWatchlistStore((state) => state.userDataOverrides[episode.Id ?? '']);
  const togglePlayed = useWatchlistStore((state) => state.togglePlayed);
  const [busy, setBusy] = useState(false);
  const item = withUserData(episode, override);
  const playable = isPlayableVideo(item);
  const label = playbackLabel(item);
  const thumb = getItemImageUrl(serverUrl, token, item, ImageType.Primary, { maxWidth: 960 });
  const progress = item.UserData?.Played ? 100 : getWatchedProgressPercent(item);
  const code = episodeCode(item);
  const date = formatMediaDate(item.PremiereDate);
  return (
    <li
      className="reel-episode-row"
      aria-current={currentId === item.Id ? 'true' : undefined}
      data-testid={`episode-${item.Id}`}
    >
      <div className="reel-episode-thumb">
        <Link
          href={`/item/${item.Id}`}
          data-reel-return-focus={`episode-artwork:${item.Id}`}
          aria-label={`Details for ${code} ${item.Name ?? 'Episode'}`}
          className="block h-full w-full"
        >
          <JellyfinImage
            src={thumb.url}
            srcSet={thumb.srcSet}
            sizes="(min-width: 768px) 272px, 42vw"
            blurhash={thumb.blurhash}
            alt=""
            decorative
            fallbackLabel={item.Name ?? 'Episode'}
            className="h-full w-full !outline-none"
          />
        </Link>
        {progress > 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/25"
            aria-hidden="true"
          >
            <div
              className={item.UserData?.Played ? 'h-full bg-success' : 'h-full bg-accent'}
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 self-center">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary tabular-nums">
          {code && <span>{code}</span>}
          {formatRuntime(item.RunTimeTicks) && <span>{formatRuntime(item.RunTimeTicks)}</span>}
          {date && (
            <time dateTime={item.PremiereDate!} className="hidden sm:inline">
              {date}
            </time>
          )}
        </div>
        <h3 className="mt-1.5 text-sm font-semibold leading-snug sm:text-base">
          <Link
            href={`/item/${item.Id}`}
            data-reel-return-focus={`episode-title:${item.Id}`}
            className="hover:text-accent"
          >
            {item.Name ?? 'Episode'}
          </Link>
        </h3>
        {item.Overview && (
          <p className="mt-2 line-clamp-2 max-w-[65ch] text-sm leading-relaxed text-text-secondary max-sm:hidden">
            {item.Overview}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          {playable ? (
            <Button
              asChild
              variant="bare"
              size="custom"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-accent hover:text-accent-hover"
            >
              <Link
                href={playbackHref(item)}
                aria-label={`${label} ${code} ${item.Name ?? 'episode'}`}
              >
                <Play className="size-3.5" fill="currentColor" aria-hidden="true" />
                <span>
                  {label === 'Resume'
                    ? 'Resume episode'
                    : label === 'Watch Again'
                      ? 'Watch again'
                      : 'Play episode'}
                </span>
              </Link>
            </Button>
          ) : (
            <span className="text-sm text-text-secondary">Unavailable</span>
          )}
          {label === 'Resume' && (
            <span className="text-xs text-text-secondary tabular-nums">
              {formatClock(ticksToSeconds(item.UserData?.PlaybackPositionTicks))} watched
            </span>
          )}
        </div>
      </div>
      <Button
        variant="ghost"
        size="icon"
        disabled={busy || !item.Id}
        aria-label={
          item.UserData?.Played
            ? `Mark ${item.Name ?? 'episode'} unwatched`
            : `Mark ${item.Name ?? 'episode'} watched`
        }
        aria-pressed={Boolean(item.UserData?.Played)}
        className="self-center"
        onClick={async () => {
          setBusy(true);
          try {
            await togglePlayed(item);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Check
          className={item.UserData?.Played ? 'size-5 text-success' : 'size-5'}
          aria-hidden="true"
        />
      </Button>
    </li>
  );
}

export function EpisodeList({
  episodes,
  serverUrl,
  token,
  currentId
}: {
  episodes: BaseItemDto[];
  serverUrl?: string;
  token?: string;
  currentId?: string;
}) {
  return (
    <ol className="mt-5 divide-y divide-white/10" aria-label="Episode list">
      {episodes.map((episode) => (
        <EpisodeRow
          key={episode.Id}
          episode={episode}
          serverUrl={serverUrl}
          token={token}
          currentId={currentId}
        />
      ))}
    </ol>
  );
}

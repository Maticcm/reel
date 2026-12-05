'use client';

import { isPlayableVideo, withUserData } from '@/lib/jellyfin/media-detail';
import { Button } from '@/components/ui/button';
import { memo, type PointerEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ImageType, BaseItemKind, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { Check, EyeOff, Info, Play, ThumbsUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { extractMediaBadges } from '@/lib/jellyfin/media-badges';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import { useIntentPrefetch } from '@/lib/navigation/prefetch';
import {
  getDisplayTitle,
  getEpisodeSubtitle,
  getWatchedProgressPercent
} from '@/lib/jellyfin/items';
import type { OrbitExplanation, OrbitFeedbackType } from '@/orbit/core/types';
import {
  recordRecommendationAttribution,
  trackOrbitEvent,
  useOrbitImpression
} from '@/orbit/client/orbit-client';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { useMusicPlayerStore } from '@/store/music-player-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { useWatchlistStore } from '@/store/watchlist-store';
import { useUiStore } from '@/store/ui-store';
import { InteractiveIcon } from '@/components/obsidian/interactive-icon';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';

export interface MediaCardOrbitProps {
  recommendationId: string;
  shelfId: string;
  position: number;
  explanation?: OrbitExplanation;
  isExploration?: boolean;
  userFeedback?: OrbitFeedbackType | null;
  onFeedback?: (item: BaseItemDto, feedbackType: OrbitFeedbackType | 'clear') => void;
}

export interface MediaCardProps {
  item: BaseItemDto;
  variant?: 'poster' | 'backdrop' | 'grid';
  priority?: boolean;
  orbit?: MediaCardOrbitProps;
}

function MediaCardInner({ item, variant = 'poster', priority = false, orbit }: MediaCardProps) {
  const router = useRouter();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const showTechBadges = usePreferencesStore((s) => s.showTechBadges);
  const cardDensity = usePreferencesStore((s) => s.cardDensity);
  const isInMyList = useWatchlistStore((s) => s.isInMyList(item.Id));
  const userDataOverride = useWatchlistStore((s) =>
    item.Id ? s.userDataOverrides[item.Id] : undefined
  );
  const toggleMyList = useWatchlistStore((s) => s.toggleMyList);
  const openQuickInfo = useUiStore((s) => s.openQuickInfo);

  const effectiveItem = withUserData(item, userDataOverride);
  const isPlayed = Boolean(effectiveItem.UserData?.Played);

  const impressionRef = useOrbitImpression({
    itemId: item.Id,
    recommendationId: orbit?.recommendationId,
    shelfId: orbit?.shelfId,
    position: orbit?.position,
    isExploration: orbit?.isExploration,
    enabled: Boolean(orbit?.recommendationId && item.Id)
  });

  const isWide = variant === 'backdrop' || item.Type === BaseItemKind.Episode;
  const playable = isPlayableVideo(item);
  const container = item.Type === BaseItemKind.Series || item.Type === BaseItemKind.Season || item.Type === BaseItemKind.BoxSet;
  const isMusic =
    item.Type === BaseItemKind.Audio ||
    item.Type === BaseItemKind.MusicAlbum ||
    item.Type === BaseItemKind.MusicArtist;
  const itemHref =
    item.Type === BaseItemKind.MusicArtist && item.Id
      ? `/music/artist/${item.Id}`
      : item.Type === BaseItemKind.MusicAlbum && item.Id
        ? `/music/album/${item.Id}`
        : item.Type === BaseItemKind.Audio
          ? item.AlbumId
            ? `/music/album/${item.AlbumId}`
            : `/music/search?q=${encodeURIComponent(item.Name ?? '')}`
          : `/item/${item.Id}`;
  const { handlers: prefetchHandlers } = useIntentPrefetch(itemHref);
  const imageType = isWide && !isMusic && item.Type !== BaseItemKind.Episode ? ImageType.Thumb : ImageType.Primary;
  const imgData = getItemImageUrl(server?.url, session?.accessToken, item, imageType, {
    maxWidth: isWide ? 1080 : 720
  });
  const fallbackBackdrop =
    isWide && !imgData.url
      ? getItemImageUrl(server?.url, session?.accessToken, item, ImageType.Backdrop, {
          maxWidth: 1080
        })
      : imgData;
  const fallbackPrimary =
    isWide && !fallbackBackdrop.url
      ? getItemImageUrl(server?.url, session?.accessToken, item, ImageType.Primary, {
          maxWidth: 1080
        })
      : fallbackBackdrop;

  const finalImage = fallbackPrimary.url ? fallbackPrimary : imgData;
  const badges = extractMediaBadges(item);
  const progress = isPlayed ? 0 : getWatchedProgressPercent(effectiveItem);
  const title = isWide ? getDisplayTitle(item) : (item.Name ?? 'Untitled');
  const subtitle = isWide
    ? getEpisodeSubtitle(item) || String(item.ProductionYear ?? '')
    : [item.ProductionYear, item.OfficialRating].filter(Boolean).join(' · ');

  const widthClass =
    variant === 'grid'
      ? 'w-full'
      : isWide
        ? cardDensity === 'compact'
          ? 'w-[240px] sm:w-[272px]'
          : 'w-[272px] sm:w-[316px] 2xl:w-[340px]'
        : cardDensity === 'compact'
          ? 'w-[144px] sm:w-[164px]'
          : 'w-[160px] sm:w-[186px] lg:w-[204px] 2xl:w-[216px]';

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    const y = ((event.clientY - rect.top) / Math.max(rect.height, 1)) * 100;

    event.currentTarget.style.setProperty('--card-x', `${x.toFixed(1)}%`);
    event.currentTarget.style.setProperty('--card-y', `${y.toFixed(1)}%`);
  };

  const handleRecommendationEngage = () => {
    if (!item.Id || !orbit) return;
    recordRecommendationAttribution(item.Id, {
      recommendationId: orbit.recommendationId,
      shelfId: orbit.shelfId,
      position: orbit.position
    });
    trackOrbitEvent({
      eventType: 'click',
      itemId: item.Id,
      recommendationId: orbit.recommendationId,
      shelfId: orbit.shelfId,
      position: orbit.position,
      immediate: true
    });
  };

  const isLiked = orbit?.userFeedback === 'like';

  return (
    <article
      ref={(node) => {
        impressionRef.current = node;
      }}
      onPointerMove={handlePointerMove}
      className={cn('group relative shrink-0', widthClass)}
    >
      {/* Artwork Surface with Apple TV 10-foot focus & spring hover elevation */}
      <div
        className={cn(
          'relative overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-obsidian-card)]',
          'reel-media-surface transition-[translate,box-shadow] duration-[280ms] ease-[cubic-bezier(0.2,0,0,1)]',
          'group-hover:-translate-y-1 group-hover:shadow-[var(--shadow-obsidian-focus)]',
          'group-focus-within:-translate-y-1 group-focus-within:ring-2 group-focus-within:ring-accent group-focus-within:shadow-[var(--shadow-obsidian-focus)]',
          isWide && !isMusic ? 'aspect-video' : isMusic ? 'aspect-square' : 'aspect-[2/3]'
        )}
      >
        <Link
          href={itemHref}
          aria-label={item.Name ?? 'Open details'}
          onClick={handleRecommendationEngage}
          {...prefetchHandlers}
          className="block h-full w-full transition-transform duration-150 ease-out active:scale-[0.985] focus-visible:outline-none"
        >
          <JellyfinImage
            src={finalImage.url}
            srcSet={finalImage.srcSet}
            sizes={
              variant === 'grid'
                ? isWide
                  ? '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
                  : '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, (max-width: 1536px) 20vw, 17vw'
                : isWide
                  ? '(max-width: 640px) 272px, (max-width: 1536px) 316px, 340px'
                  : '(max-width: 640px) 160px, (max-width: 1024px) 186px, 216px'
            }
            blurhash={finalImage.blurhash}
            alt={item.Name ?? 'Media artwork'}
            fallbackLabel={item.Name ?? 'Untitled'}
            priority={priority}
            className="h-full w-full"
            imgClassName="reel-media-image transition-[opacity,scale] duration-[280ms] ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.025]"
          />
        </Link>

        {/* Pointer-tracked spotlight edge sheen (desktop hover pointers only) */}
        <span
          aria-hidden="true"
          className="hidden [@media(hover:hover)]:block pointer-events-none absolute inset-0 z-20 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
          style={{
            background:
              'radial-gradient(200px circle at var(--card-x, 50%) var(--card-y, 20%), rgba(255,255,255,0.14), transparent 68%)'
          }}
        />

        {/* Subtle bottom scrim ensuring quick-action controls stay crisp over bright artwork */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-24 bg-gradient-to-t from-black/75 via-black/25 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-90"
        />

        {/* ORBIT Quick Feedback Controls (top-left on hover/focus) */}
        {orbit?.onFeedback && item.Id ? (
          <div
            data-reel-media-actions="true"
            className={cn(
              'pointer-events-none absolute left-2 top-2 z-30 flex items-center gap-1',
              'transition-opacity duration-200',
              isLiked
                ? 'pointer-events-auto opacity-100'
                : 'opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100'
            )}
          >
            <Button
              variant="bare"
              size="custom"
              type="button"
              aria-label={`Like ${item.Name ?? 'recommendation'}`}
              aria-pressed={isLiked}
              onClick={() => orbit.onFeedback?.(item, isLiked ? 'clear' : 'like')}
              className={cn(
                'inline-flex size-11 items-center justify-center rounded-full border transition-transform active:scale-[0.96] cursor-pointer',
                isLiked
                  ? 'border-accent bg-accent text-accent-ink'
                  : 'border-white/15 bg-black/80 text-text-primary hover:border-white/35'
              )}
            >
              <ThumbsUp className="size-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              aria-label={`Not interested in ${item.Name ?? 'recommendation'}`}
              onClick={() => orbit.onFeedback?.(item, 'not_interested')}
              className="border border-white/15 bg-black/80 text-text-primary hover:border-error/60 hover:text-error"
            >
              <EyeOff className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        {/* Minimal corner indicator (watched check or 4K badge) */}
        <div className="pointer-events-none absolute right-2 top-2 z-20 flex items-center gap-1.5">
          {isPlayed ? (
            <span
              title="Watched"
              className="inline-flex size-6 items-center justify-center rounded-full border border-white/15 bg-black/80 text-success"
            >
              <Check className="size-3.5" aria-hidden="true" />
            </span>
          ) : showTechBadges && badges.resolution === '4K' ? (
            <span className="rounded-md border border-white/15 bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-text-primary">
              4K
            </span>
          ) : null}
        </div>

        {/* Watch progress bar */}
        {progress > 0 && progress < 99 ? (
          <div
            role="progressbar"
            aria-label="Watched progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-1 bg-white/20"
          >
            <div
              className="h-full bg-accent transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        ) : null}

        {/* Sibling Quick Actions (never nested inside <Link>) */}
        <div
          data-reel-media-actions="true"
          className={cn(
            'pointer-events-none absolute inset-x-2 bottom-2.5 z-30 flex items-center justify-between gap-1.5',
            'opacity-0 translate-y-1 transition-[opacity,translate] duration-[240ms] ease-[cubic-bezier(0.2,0,0,1)]',
            'group-hover:pointer-events-auto group-hover:opacity-100 group-hover:translate-y-0',
            'group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-focus-within:translate-y-0'
          )}
        >
          {(playable || isMusic || container) && <Button
            variant="ghost"
            size="icon"
            type="button"
            aria-label={`${container ? 'Explore' : 'Play'} ${item.Name ?? 'title'}`}
            onClick={() => {
              handleRecommendationEngage();
              if (item.Type === BaseItemKind.Audio) {
                useMusicPlayerStore.getState().playTrack(item);
                return;
              }
              if (isMusic) {
                router.push(itemHref);
                return;
              }
              router.push(container ? itemHref : `/watch/${item.Id}`);
            }}
            className="bg-accent text-accent-ink shadow-md hover:bg-accent-hover"
          >
            <Play className="size-4 translate-x-[1px]" fill="currentColor" aria-hidden="true" />
          </Button>}

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              type="button"
              aria-label={
                isInMyList ? `Remove ${item.Name} from My List` : `Add ${item.Name} to My List`
              }
              onClick={() => void toggleMyList(item)}
              className="obsidian-glass-prominent text-text-primary hover:border-white/30"
            >
              <InteractiveIcon kind="bookmark" active={isInMyList} />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              type="button"
              aria-label={`Technical info for ${item.Name ?? 'title'}`}
              onClick={() => openQuickInfo(item)}
              className="obsidian-glass-prominent text-text-primary hover:border-white/30"
            >
              <Info className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      {/* Metadata underneath artwork */}
      <div className="mt-2.5 px-0.5">
        <Link
          href={itemHref}
          onClick={handleRecommendationEngage}
          className="block truncate obsidian-type-card text-text-primary transition-colors hover:text-accent"
        >
          {title}
        </Link>
        {subtitle ? (
          <p className="mt-0.5 truncate obsidian-type-meta text-text-muted">{subtitle}</p>
        ) : null}
      </div>
    </article>
  );
}

export const MediaCard = memo(MediaCardInner);

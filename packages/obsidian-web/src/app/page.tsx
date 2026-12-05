'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { Api } from '@jellyfin/sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { FolderOpen, Sparkles } from 'lucide-react';
import { useRequireAuth, PageLoadingShell } from '@/components/auth/auth-guard';
import { ReelCompactLoader } from '@/components/brand/reel-loader';
import { HeroBillboard } from '@/components/media/hero-billboard';
import { MediaCarousel } from '@/components/media/media-carousel';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { notify } from '@/components/obsidian/toast-provider';
import { Button } from '@/components/ui/button';
import type { ServerEntry } from '@/lib/jellyfin/client';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import {
  fetchHomeFallbackShelves,
  fetchHomeShelves,
  fetchOrderedItemsByIds,
  getLibraryHref,
  obsidianQueryKeys,
  type HomeShelvesPayload
} from '@/lib/jellyfin/queries';

const OrbitOnboardingDialog = dynamic(
  () => import('@/components/orbit/orbit-onboarding-dialog').then((m) => m.OrbitOnboardingDialog),
  { ssr: false }
);
const ExternalMediaCard = dynamic(
  () => import('@/components/orbit/external-media-card').then((m) => m.ExternalMediaCard),
  { ssr: false }
);
import { buildTopPicks } from '@/lib/jellyfin/recommendations';
import type {
  OrbitFeedbackType,
  OrbitMediaType,
  OrbitRecommendedItem
} from '@/orbit/core/types';
import {
  fetchOrbitHome,
  fetchSeerrStatus,
  orbitQueryKeys,
  submitOrbitFeedback,
  updateOrbitPreferences
} from '@/orbit/client/orbit-client';
import type { StoredSession } from '@/store/auth-store';
import { useWatchlistStore } from '@/store/watchlist-store';
import { usePreferencesStore } from '@/store/preferences-store';

const EMPTY_HOME: HomeShelvesPayload = {
  hasUnavailableShelves: false,
  libraries: [],
  resumeItems: [],
  nextUpItems: [],
  latestMovies: [],
  latestSeries: [],
  catalogPool: [],
  historyItems: [],
  becauseYouWatched: null
};

export default function HomePage() {
  const { initialized, authenticated, api, server, session } = useRequireAuth();
  if (!initialized || !authenticated || !api || !server || !session?.user.Id) {
    return <PageLoadingShell />;
  }

  return (
    <HomeContent
      key={`${server.url}::${session.user.Id}`}
      api={api}
      server={server}
      session={session}
    />
  );
}

function HomeContent({
  api,
  server,
  session
}: {
  api: Api;
  server: ServerEntry;
  session: StoredSession;
}) {
  const queryClient = useQueryClient();
  const userId = session.user.Id!;
  const serverUrl = server.url;
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const cardDensity = usePreferencesStore((s) => s.cardDensity);
  const myListIds = useWatchlistStore((s) => s.myListIds);
  const myListIdsKey = myListIds.join(',');

  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [feedbackOverrides, setFeedbackOverrides] = useState<Record<string, OrbitFeedbackType | null>>({});
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingBannerDismissed, setOnboardingBannerDismissed] = useState(false);
  const [skippingOnboarding, setSkippingOnboarding] = useState(false);

  const homeQuery = useQuery({
    queryKey: obsidianQueryKeys.home(serverUrl, userId),
    queryFn: ({ signal }) => fetchHomeShelves(api, userId, signal),
    enabled: Boolean(userId)
  });

  const orbitQuery = useQuery({
    queryKey: orbitQueryKeys.home(serverUrl, userId),
    queryFn: ({ signal }) => fetchOrbitHome({ signal }),
    enabled: Boolean(serverUrl && session.accessToken),
    retry: 0,
    staleTime: 2 * 60_000
  });

  const seerrStatusQuery = useQuery({
    queryKey: orbitQueryKeys.seerrStatus(serverUrl, userId),
    queryFn: ({ signal }) => fetchSeerrStatus(signal),
    enabled: Boolean(serverUrl && session.accessToken && orbitQuery.data?.seerrEnabled),
    retry: 0,
    staleTime: 60_000
  });

  const myListQuery = useQuery({
    queryKey: obsidianQueryKeys.myListItems(serverUrl, userId, myListIdsKey),
    queryFn: ({ signal }) => fetchOrderedItemsByIds(api, userId, myListIds, signal),
    enabled: myListIds.length > 0
  });

  const needsFallbackShelves = Boolean(
    userId && (orbitQuery.isError || orbitQuery.data?.fallbackReason === 'personalization_disabled')
  );

  const fallbackQuery = useQuery({
    queryKey: ['obsidian', 'homeFallback', serverUrl, userId],
    queryFn: ({ signal }) => fetchHomeFallbackShelves(api, userId, signal),
    enabled: needsFallbackShelves,
    staleTime: 2 * 60_000
  });

  const baseData = homeQuery.data ?? EMPTY_HOME;
  const data: HomeShelvesPayload = useMemo(
    () =>
      fallbackQuery.data
        ? { ...baseData, ...fallbackQuery.data }
        : baseData,
    [baseData, fallbackQuery.data]
  );
  const loading = homeQuery.isPending;
  const displayedMyList = myListIds.length > 0 ? (myListQuery.data ?? []) : [];

  const setItemDismissed = (id: string, dismissed: boolean) => {
    setDismissedIds((prev) => {
      if (dismissed) return { ...prev, [id]: true };
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const dismissWithUndo = async (
    id: string,
    feedbackType: OrbitFeedbackType,
    displayTitle: string,
    successMessage: string
  ) => {
    setItemDismissed(id, true);
    try {
      await submitOrbitFeedback(id, feedbackType);
      void queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
      notify(successMessage, {
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () => {
          setItemDismissed(id, false);
          void submitOrbitFeedback(id, 'clear')
            .then(() => queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root }))
            .catch(() => {
              setItemDismissed(id, true);
              notify(`Unable to restore "${displayTitle}" right now.`, {
                tone: 'error',
                persistent: false
              });
            });
        }
      });
    } catch {
      setItemDismissed(id, false);
      notify('Unable to update recommendation feedback. Try again.', {
        tone: 'error',
        persistent: false
      });
    }
  };

  const handleOrbitFeedback = async (
    item: BaseItemDto,
    feedbackType: OrbitFeedbackType | 'clear'
  ) => {
    const id = item.Id;
    if (!id) return;

    if (feedbackType === 'not_interested' || feedbackType === 'hide' || feedbackType === 'dislike') {
      const title = item.Name ?? 'title';
      await dismissWithUndo(
        id,
        feedbackType,
        title,
        `Hidden "${title}" from ORBIT recommendations`
      );
      return;
    }

    const hadPrev = Object.prototype.hasOwnProperty.call(feedbackOverrides, id);
    const prevValue = feedbackOverrides[id];
    setFeedbackOverrides((prev) => ({
      ...prev,
      [id]: feedbackType === 'clear' ? null : feedbackType
    }));
    try {
      await submitOrbitFeedback(id, feedbackType);
      void queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
      if (feedbackType === 'like') {
        notify(`Tuned ORBIT with "${item.Name ?? 'title'}"`, {
          tone: 'success',
          persistent: false
        });
      }
    } catch {
      setFeedbackOverrides((prev) => {
        const next = { ...prev };
        if (hadPrev) {
          next[id] = prevValue ?? null;
        } else {
          delete next[id];
        }
        return next;
      });
      notify('Unable to update recommendation feedback. Try again.', {
        tone: 'error',
        persistent: false
      });
    }
  };

  const handleSkipOnboardingBanner = async () => {
    if (skippingOnboarding) return;
    setSkippingOnboarding(true);
    setOnboardingBannerDismissed(true);
    try {
      await updateOrbitPreferences({ onboardingSkipped: true });
      void queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
    } catch {
      setOnboardingBannerDismissed(false);
      notify('Unable to save onboarding preference. Try again.', {
        tone: 'error',
        persistent: false
      });
    } finally {
      setSkippingOnboarding(false);
    }
  };

  const handleDismissExternal = async (dismissed: { externalId: string; title: string }) => {
    await dismissWithUndo(
      dismissed.externalId,
      'not_interested',
      dismissed.title,
      `Hidden "${dismissed.title}" from external recommendations`
    );
  };

  const heroItems = useMemo(() => {
    const combined = [
      ...(Array.isArray(data.latestMovies) ? data.latestMovies : []),
      ...(Array.isArray(data.latestSeries) ? data.latestSeries : []),
      ...(Array.isArray(data.catalogPool) ? data.catalogPool : [])
    ];
    const seen = new Set<string>();
    const picked = [];

    for (const item of combined) {
      if (!item.Id || seen.has(item.Id) || dismissedIds[item.Id]) continue;
      if (!item.BackdropImageTags?.length) continue;
      seen.add(item.Id);
      picked.push(item);
      if (picked.length >= 5) break;
    }

    return picked.length > 0 ? picked : combined.slice(0, 5);
  }, [data.latestMovies, data.latestSeries, data.catalogPool, dismissedIds]);

  const fallbackTopPicks = useMemo(() => {
    const shownIds = new Set<string>(
      [
        ...heroItems,
        ...data.resumeItems,
        ...data.nextUpItems
      ]
        .map((i) => i.Id)
        .filter((id): id is string => Boolean(id))
    );

    return buildTopPicks(data.catalogPool, data.historyItems, shownIds, 16);
  }, [heroItems, data.resumeItems, data.nextUpItems, data.catalogPool, data.historyItems]);

  const onboardingPool = useMemo(() => {
    const combined = [
      ...(Array.isArray(data.catalogPool) ? data.catalogPool : []),
      ...(Array.isArray(data.latestMovies) ? data.latestMovies : []),
      ...(Array.isArray(data.latestSeries) ? data.latestSeries : [])
    ];
    const seen = new Set<string>();
    const out: BaseItemDto[] = [];
    for (const item of combined) {
      if (!item.Id || seen.has(item.Id)) continue;
      seen.add(item.Id);
      out.push(item);
    }
    return out;
  }, [data.catalogPool, data.latestMovies, data.latestSeries]);

  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    for (const item of onboardingPool) {
      for (const g of item.Genres ?? []) {
        set.add(g);
      }
    }
    return [...set].sort();
  }, [onboardingPool]);

  const orbitShelves = (orbitQuery.data?.shelves ?? []).filter((shelf) => shelf.items.length > 0);
  const usingOrbit = orbitShelves.length > 0 && orbitQuery.data?.fallbackReason !== 'personalization_disabled';

  const topPicksShelf = orbitShelves.find((s) => s.id === 'top_picks');
  const becauseShelf = orbitShelves.find((s) => s.id === 'because_you_watched');
  const remainingOrbitShelves = orbitShelves.filter(
    (s) => s.id !== 'top_picks' && s.id !== 'because_you_watched'
  );

  const renderOrbitShelf = (shelf: (typeof orbitShelves)[number]) => {
    const visibleEntries = shelf.items
      .filter((entry) => entry.item.Id && !dismissedIds[entry.item.Id])
      .map((entry) => ({
        ...entry,
        userFeedback:
          entry.item.Id && entry.item.Id in feedbackOverrides
            ? (feedbackOverrides[entry.item.Id] ?? null)
            : entry.userFeedback
      }));

    if (visibleEntries.length === 0) return null;

    const entriesById = new Map<string, OrbitRecommendedItem>(
      visibleEntries
        .filter((e) => Boolean(e.item.Id))
        .map((e) => [e.item.Id!, e])
    );

    return (
      <MediaCarousel
        key={shelf.id}
        title={shelf.title}
        subtitle={shelf.subtitle}
        items={visibleEntries.map((e) => e.item)}
        orbitMeta={{
          recommendationId: shelf.recommendationId,
          shelfId: shelf.id,
          entriesById,
          onFeedback: (item, fb) => void handleOrbitFeedback(item, fb)
        }}
      />
    );
  };

  return (
    <div className="min-h-dvh w-full">
      <HeroBillboard items={heroItems} loading={loading} />

      <div className="relative z-10 -mt-6 space-y-2 pb-12">
        {(homeQuery.isError || data.hasUnavailableShelves) ? (
          <div className="mx-auto max-w-[1680px] 2xl:max-w-[1920px] px-4 sm:px-8 lg:px-12">
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-panel)] border border-error/40 bg-error/12 px-5 py-4 text-sm text-error"
            >
              <span>
                {homeQuery.isError
                  ? 'Unable to load your Jellyfin home shelves. Check your connection and retry.'
                  : 'Some Jellyfin home shelves could not load. Retry to load them.'}
              </span>
              <Button
                variant="secondary"
                size="sm"
                loading={homeQuery.isFetching}
                onClick={() => void homeQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          </div>
        ) : null}

        {/* Optional Cold-Start ORBIT Discovery Banner (never blocks browsing) */}
        {orbitQuery.data?.onboardingRecommended && !onboardingBannerDismissed ? (
          <div className="mx-auto max-w-[1680px] 2xl:max-w-[1920px] px-4 pb-2 sm:px-8 lg:px-12">
            <LiquidGlassSurface
              tier="medium"
              glassQuality={glassQuality}
              className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-panel)] px-5 py-4 ring-1 ring-accent/30"
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/18 text-accent">
                  <Sparkles className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-text-primary">
                    Tailor your ORBIT recommendations
                  </h2>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Pick a few genres or favorites from your library so Reel can personalize discovery right away.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={skippingOnboarding}
                  onClick={() => void handleSkipOnboardingBanner()}
                >
                  Skip
                </Button>
                <Button size="sm" onClick={() => setOnboardingOpen(true)}>
                  Personalize ORBIT
                </Button>
              </div>
            </LiquidGlassSurface>
          </div>
        ) : null}

        {/* Continue Watching & Next Up remain strictly preserved and separate */}
        {!loading && data.resumeItems.length > 0 ? (
          <MediaCarousel
            title="Continue Watching"
            items={data.resumeItems}
            variant="backdrop"
            priorityFirst
          />
        ) : null}

        <MediaCarousel
          title="Next Up"
          items={data.nextUpItems}
          variant="backdrop"
          loading={loading}
          priorityFirst
        />

        {displayedMyList.length > 0 ? (
          <MediaCarousel
            title="My List"
            items={displayedMyList}
            viewAllHref="/my-list"
          />
        ) : null}

        {/* ORBIT Primary Personalized Shelves */}
        {!loading && orbitQuery.isPending ? (
          <div className="mx-auto max-w-[1680px] 2xl:max-w-[1920px] px-4 sm:px-8 lg:px-12">
            <ReelCompactLoader
              layout="inline"
              size="sm"
              active
              delayMs={280}
              label="Personalizing ORBIT picks…"
              className="py-1"
            />
          </div>
        ) : null}
        {usingOrbit && topPicksShelf ? renderOrbitShelf(topPicksShelf) : null}
        {usingOrbit && becauseShelf ? renderOrbitShelf(becauseShelf) : null}

        <MediaCarousel
          title="Recently Added Movies"
          items={data.latestMovies}
          viewAllHref="/movies"
          loading={loading}
        />

        <MediaCarousel
          title="Recently Added Series"
          items={data.latestSeries}
          viewAllHref="/series"
          loading={loading}
        />

        {/* Additional ORBIT Hybrid Shelves or Fallback Taste Shelves */}
        {usingOrbit ? (
          remainingOrbitShelves.map(renderOrbitShelf)
        ) : (
          <>
            {data.becauseYouWatched ? (
              <MediaCarousel
                title={`Because you watched ${data.becauseYouWatched.seedItem.Name}`}
                items={data.becauseYouWatched.items}
              />
            ) : null}

            {fallbackTopPicks.length > 0 ? (
              <MediaCarousel
                title="Top Picks for You"
                items={fallbackTopPicks}
              />
            ) : null}
          </>
        )}

        {/* Opt-In ORBIT x Seerr External Discovery Shelf (strictly hidden when disabled) */}
        {(orbitQuery.data?.externalShelves ?? []).map((extShelf) => {
          const visibleExt = extShelf.items.filter((it) => !dismissedIds[it.externalId]);
          if (visibleExt.length === 0) return null;
          return (
            <section
              key={extShelf.id}
              aria-label={extShelf.title}
              className="relative py-4 sm:py-5"
            >
              <div className="mx-auto flex max-w-[1680px] 2xl:max-w-[1920px] items-baseline justify-between gap-4 px-4 sm:px-8 lg:px-12">
                <div className="min-w-0">
                  <h2 className="obsidian-type-section text-text-primary text-balance">
                    {extShelf.title}
                  </h2>
                  <p className="mt-0.5 truncate text-xs text-text-muted">
                    {extShelf.subtitle}
                  </p>
                </div>
              </div>
              <div className="mx-auto mt-3.5 max-w-[1680px] 2xl:max-w-[1920px] px-4 sm:px-8 lg:px-12">
                <div className="flex gap-3.5 sm:gap-4 overflow-x-auto obsidian-scrollbar-hidden pb-2 pt-1">
                  {visibleExt.map((extItem) => (
                    <ExternalMediaCard
                      key={extItem.externalId}
                      item={extItem}
                      canRequest={Boolean(
                        seerrStatusQuery.data?.enabled && seerrStatusQuery.data?.canRequest
                      )}
                      cardDensity={cardDensity}
                      onDismiss={(dismissed) => void handleDismissExternal(dismissed)}
                    />
                  ))}
                </div>
              </div>
            </section>
          );
        })}

        {/* Library Folders Row */}
        {data.libraries.length > 0 ? (
          <section className="mx-auto max-w-[1680px] 2xl:max-w-[1920px] px-4 py-5 sm:px-8 lg:px-12">
            <h2 className="obsidian-type-section text-text-primary">
              Your Libraries
            </h2>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-6 gap-3.5">
              {data.libraries.map((lib) => {
                const img = getItemImageUrl(server?.url, session?.accessToken, lib, ImageType.Primary, {
                  maxWidth: 960
                });

                return (
                  <Link
                    key={lib.Id}
                    href={getLibraryHref(lib)}
                    className="group relative flex aspect-[16/10] items-end overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-obsidian-card)] transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    {img.url ? (
                      <JellyfinImage
                        src={img.url}
                        srcSet={img.srcSet}
                        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                        blurhash={img.blurhash}
                        alt=""
                        decorative
                        className="absolute inset-0 h-full w-full outline-none"
                        imgClassName="transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-elevated">
                        <FolderOpen className="size-7 text-text-muted" aria-hidden="true" />
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent"
                    />
                    <span className="relative z-10 w-full truncate p-3.5 text-sm font-semibold text-text-primary">
                      {lib.Name}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>

      {onboardingOpen ? (
        <OrbitOnboardingDialog
          open={onboardingOpen}
          onOpenChange={setOnboardingOpen}
          availableItems={onboardingPool}
          availableGenres={availableGenres}
          onSave={async (payload: {
            favoriteGenres: string[];
            seedItemIds: string[];
            preferredMediaTypes: OrbitMediaType[];
          }) => {
            await updateOrbitPreferences({
              ...payload,
              onboardingCompleted: true,
              onboardingSkipped: false
            });
            setOnboardingBannerDismissed(true);
            await queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
            notify('ORBIT discovery preferences saved', { tone: 'success', persistent: false });
          }}
          onSkip={async () => {
            await updateOrbitPreferences({ onboardingSkipped: true });
            setOnboardingBannerDismissed(true);
            void queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
          }}
        />
      ) : null}
    </div>
  );
}

'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Plug,
  Shield,
  SlidersHorizontal,
  Sparkles,
  UserCircle2,
  type LucideIcon
} from 'lucide-react';
import { PageLoadingShell, useRequireAuth } from '@/components/auth/auth-guard';
import { AccountSection } from '@/components/settings/account-section';
import { GeneralSection } from '@/components/settings/general-section';
import { IntegrationsSection } from '@/components/settings/integrations-section';
import { PersonalizationSection } from '@/components/settings/personalization-section';
import { PlaybackSection } from '@/components/settings/playback-section';
import { revealFocusedSettingAction, SettingsCategoryIcon, SyncStatusBadge } from '@/components/settings/settings-primitives';
import { Button } from '@/components/ui/button';
import type { SettingsCategoryId } from '@/lib/settings/registry';
import { fetchSystemUpdateStatus, systemUpdateQueryKey } from '@/lib/system/update-client';
import { cn } from '@/lib/utils';
import { selectCanManageUpdates, useAuthStore } from '@/store/auth-store';
import { usePreferencesStore } from '@/store/preferences-store';

const AdministrationSection = dynamic(
  () =>
    import('@/components/settings/administration-section').then((m) => m.AdministrationSection),
  { ssr: false }
);

interface CategoryItem {
  id: SettingsCategoryId;
  label: string;
  description: string;
  icon: LucideIcon;
  tone: 'blue' | 'indigo' | 'emerald' | 'amber' | 'slate' | 'rose';
  adminOnly?: boolean;
}

const SETTINGS_CATEGORIES: readonly CategoryItem[] = [
  {
    id: 'general',
    label: 'General',
    description: 'Interface density, Liquid Glass, motion, and keyboard shortcuts',
    icon: SlidersHorizontal,
    tone: 'slate'
  },
  {
    id: 'playback',
    label: 'Playback',
    description: 'Video quality, audio/subtitle defaults, captions, and music audio',
    icon: Play,
    tone: 'blue'
  },
  {
    id: 'personalization',
    label: 'Personalization',
    description: 'ORBIT recommendations, taste seeds, retention, and privacy controls',
    icon: Sparkles,
    tone: 'indigo'
  },
  {
    id: 'account',
    label: 'Account',
    description: 'Profile identity, active server session, and sign out',
    icon: UserCircle2,
    tone: 'emerald'
  },
  {
    id: 'integrations',
    label: 'Integrations',
    description: 'Jellyfin connectivity, ORBIT status, and Seerr availability',
    icon: Plug,
    tone: 'amber'
  },
  {
    id: 'administration',
    label: 'Administration',
    description: 'System updates, Seerr credentials, ORBIT cache, and diagnostics',
    icon: Shield,
    tone: 'rose',
    adminOnly: true
  }
];

const VALID_CATEGORIES = new Set<SettingsCategoryId>([
  'general',
  'playback',
  'personalization',
  'account',
  'integrations',
  'administration'
]);

function subscribePopState(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
}

function readCategoryFromUrl(): SettingsCategoryId | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('section');
  if (raw && VALID_CATEGORIES.has(raw as SettingsCategoryId)) {
    return raw as SettingsCategoryId;
  }
  return null;
}

function getMobileSummary(
  id: SettingsCategoryId,
  opts: {
    cardDensity: string;
    glassQuality: string;
    maxStreamingBitrate: number;
    autoPlayNext: boolean;
    username: string;
    serverName: string;
  }
): string {
  switch (id) {
    case 'general':
      return `${opts.cardDensity === 'compact' ? 'Compact' : 'Comfortable'} grid · ${opts.glassQuality === 'reduced' ? 'Solid dark' : opts.glassQuality === 'standard' ? 'Standard' : 'High'} glass`;
    case 'playback':
      return `${Math.round(opts.maxStreamingBitrate / 1_000_000)} Mbps max · Auto-play ${opts.autoPlayNext ? 'on' : 'off'}`;
    case 'personalization':
      return 'ORBIT engine, taste seeds, and privacy';
    case 'account':
      return `${opts.username} · ${opts.serverName}`;
    case 'integrations':
      return 'Jellyfin, ORBIT, and Seerr status';
    case 'administration':
      return 'Updates, Seerr config, and diagnostics';
  }
}

export default function SettingsPage() {
  const reduced = useReducedMotion();
  const { initialized, authenticated, server, session } = useRequireAuth();

  const cardDensity = usePreferencesStore((s) => s.cardDensity);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const maxStreamingBitrate = usePreferencesStore((s) => s.maxStreamingBitrate);
  const autoPlayNext = usePreferencesStore((s) => s.autoPlayNext);
  const syncStatus = usePreferencesStore((s) => s.syncStatus);
  const lastSavedAt = usePreferencesStore((s) => s.lastSavedAt);

  const isAdmin = Boolean(session?.user.Policy?.IsAdministrator);
  const canManageUpdates = useAuthStore(selectCanManageUpdates);
  const username = session?.user.Name ?? 'Profile';
  const serverName = server?.name ?? 'Jellyfin';
  const initials = username.slice(0, 2).toUpperCase();

  const adminUpdateQuery = useQuery({
    queryKey: systemUpdateQueryKey(server?.url, session?.user.Id),
    queryFn: ({ signal }) => fetchSystemUpdateStatus(false, signal),
    enabled: canManageUpdates,
    staleTime: 10 * 60_000,
    retry: 0
  });
  const hasSystemUpdate = Boolean(canManageUpdates && adminUpdateQuery.data?.updateAvailable);

  const urlCategory = useSyncExternalStore(subscribePopState, readCategoryFromUrl, () => null);
  const [selectedCategory, setSelectedCategory] = useState<SettingsCategoryId | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState<boolean | null>(null);
  const mobileTriggerId = useRef<string | null>(null);
  const focusDetailOnNavigation = useRef(false);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const restoreFromHistory = () => {
      focusDetailOnNavigation.current = false;
      mobileTriggerId.current = null;
      setSelectedCategory(null);
      setMobileDetailOpen(null);
    };
    window.addEventListener('popstate', restoreFromHistory);
    return () => window.removeEventListener('popstate', restoreFromHistory);
  }, []);

  const visibleCategories = SETTINGS_CATEGORIES.filter((cat) => !cat.adminOnly || isAdmin);
  const rawCategory = selectedCategory ?? urlCategory ?? 'general';
  const activeCategory: SettingsCategoryId =
    rawCategory === 'administration' && !isAdmin ? 'general' : rawCategory;

  const isMobileDetailActive =
    mobileDetailOpen !== null
      ? mobileDetailOpen
      : Boolean(urlCategory && (urlCategory !== 'administration' || isAdmin));

  useEffect(() => {
    if (focusDetailOnNavigation.current) {
      focusDetailOnNavigation.current = false;
      detailHeadingRef.current?.focus();
    } else if (!isMobileDetailActive && mobileTriggerId.current) {
      document.getElementById(mobileTriggerId.current)?.focus();
      mobileTriggerId.current = null;
    }
  }, [activeCategory, isMobileDetailActive]);

  const activeMeta =
    visibleCategories.find((c) => c.id === activeCategory) ?? visibleCategories[0]!;

  const handleSelectCategory = (id: SettingsCategoryId, focusHeading = false) => {
    const resolved: SettingsCategoryId =
      id === 'administration' && !isAdmin ? 'general' : id;
    focusDetailOnNavigation.current =
      focusHeading && (resolved !== activeCategory || !isMobileDetailActive);
    setSelectedCategory(resolved);
    setMobileDetailOpen(true);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('section', resolved);
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  };

  const handleBackToMobileList = () => {
    mobileTriggerId.current ??= `settings-mobile-${activeCategory}`;
    setMobileDetailOpen(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('section');
      const qs = url.searchParams.toString();
      window.history.replaceState(null, '', `${url.pathname}${qs ? `?${qs}` : ''}`);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  };

  if (!initialized || !authenticated) {
    return <PageLoadingShell />;
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[1280px] px-4 pt-20 pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-24 md:pb-24">
      {/* Page Header */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="min-w-0">
          {isMobileDetailActive ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleBackToMobileList}
              className="mb-2 -ml-2 md:hidden text-accent hover:text-accent-hover"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>All Settings</span>
            </Button>
          ) : null}

          <h1 className="obsidian-type-page text-text-primary">Settings</h1>
          <p className="mt-1 text-sm text-text-secondary text-pretty">
            Configure your Reel interface, playback preferences, ORBIT intelligence, and connected services.
          </p>
        </div>

        <SyncStatusBadge
          syncStatus={syncStatus}
          lastSavedAt={lastSavedAt}
          className="hidden sm:inline-flex"
        />
      </div>

      {/* Tablet Category Strip (md to lg) */}
      <nav
        aria-label="Settings categories tablet"
        className="mb-6 hidden md:flex lg:hidden items-center gap-1.5 overflow-x-auto obsidian-scrollbar-hidden rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/85 p-1.5"
      >
        {visibleCategories.map((cat) => {
          const Icon = cat.icon;
          const active = cat.id === activeCategory;
          return (
            <button
              key={cat.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => handleSelectCategory(cat.id)}
              className={cn(
                'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                active
                  ? 'bg-elevated text-text-primary shadow-[0_1px_0_0_rgba(255,255,255,0.12)_inset]'
                  : 'text-text-secondary hover:bg-white/[0.06] hover:text-text-primary'
              )}
            >
              <Icon
                className={cn('size-4', active ? 'text-accent' : 'text-text-muted')}
                aria-hidden="true"
              />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Native Category List (< md when not inside detail view) */}
      {!isMobileDetailActive ? (
        <div className="@container space-y-4 md:hidden">
          <button
            id="settings-mobile-profile"
            type="button"
            onFocus={revealFocusedSettingAction}
            onClick={(event) => {
              mobileTriggerId.current = event.currentTarget.id;
              handleSelectCategory('account', true);
            }}
            className="flex w-full items-center justify-between gap-[min(0.75rem,3vw)] rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/90 p-[min(1rem,4vw)] text-left transition-colors hover:bg-white/[0.04] cursor-pointer"
          >
            <div className="flex min-w-0 items-center gap-[min(0.875rem,3vw)]">
              <div
                aria-hidden="true"
                className="flex size-[min(3rem,48px)] shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/18 text-[min(1rem,16px)] font-semibold text-accent @max-[10.5rem]:hidden"
              >
                {initials}
              </div>
              <div className="min-w-0 wrap-anywhere">
                <p className="text-base font-semibold text-text-primary">{username}</p>
                <p className="text-xs text-text-secondary">
                  {serverName} · {isAdmin ? 'Administrator' : 'Standard User'}
                </p>
              </div>
            </div>
            <ChevronRight className="size-[min(1rem,16px)] shrink-0 text-text-muted @max-[10.5rem]:hidden" aria-hidden="true" />
          </button>

          <nav
            aria-label="Settings categories mobile"
            className="overflow-hidden rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/90 divide-y divide-white/[0.07]"
          >
            {visibleCategories.map((cat) => (
              <button
                key={cat.id}
                id={`settings-mobile-${cat.id}`}
                type="button"
                onFocus={revealFocusedSettingAction}
                onClick={(event) => {
                  mobileTriggerId.current = event.currentTarget.id;
                  handleSelectCategory(cat.id, true);
                }}
                className="flex min-h-14 w-full items-center justify-between gap-3 px-[min(1rem,4vw)] py-3 text-left transition-colors hover:bg-white/[0.04] active:bg-white/[0.07] focus-visible:-outline-offset-2! cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-[min(0.75rem,3vw)]">
                  <SettingsCategoryIcon icon={cat.icon} tone={cat.tone} className="size-[min(2rem,32px)] [&>svg]:size-[min(1rem,16px)] @max-[10.5rem]:hidden" />
                  <div className="min-w-0 wrap-anywhere">
                    <p className="text-sm font-medium text-text-primary">{cat.label}</p>
                    <p className="text-xs text-text-secondary">
                      {getMobileSummary(cat.id, {
                        cardDensity,
                        glassQuality,
                        maxStreamingBitrate,
                        autoPlayNext,
                        username,
                        serverName
                      })}
                    </p>
                  </div>
                </div>
                <ChevronRight className="size-[min(1rem,16px)] shrink-0 text-text-muted @max-[10.5rem]:hidden" aria-hidden="true" />
              </button>
            ))}
          </nav>

          <div className="flex justify-center pt-1">
            <SyncStatusBadge syncStatus={syncStatus} lastSavedAt={lastSavedAt} />
          </div>
        </div>
      ) : null}

      {/* Desktop Split Pane (lg+) + Tablet/Mobile Detail Pane */}
      <div
        className={cn(
          'grid grid-cols-1 gap-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start',
          !isMobileDetailActive && 'hidden md:grid'
        )}
      >
        {/* Desktop Sidebar Navigation */}
        <aside className="hidden lg:block sticky top-24 space-y-4">
          <div className="flex items-center gap-3 rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/85 p-3.5">
            <div
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/18 text-sm font-semibold text-accent"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text-primary">{username}</p>
              <p className="truncate text-xs text-text-secondary">
                {serverName} · {isAdmin ? 'Admin' : 'Member'}
              </p>
            </div>
          </div>

          <nav
            aria-label="Settings categories"
            className="space-y-1 rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/85 p-2"
          >
            {visibleCategories.map((cat) => {
              const active = cat.id === activeCategory;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleSelectCategory(cat.id)}
                  className={cn(
                    'relative flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-left text-sm font-medium transition-colors cursor-pointer',
                    active ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary'
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="settings-sidebar-active"
                      transition={
                        reduced
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 460, damping: 36, mass: 0.8 }
                      }
                      aria-hidden="true"
                      className="absolute inset-0 rounded-[var(--radius-control)] bg-elevated shadow-[0_1px_0_0_rgba(255,255,255,0.12)_inset]"
                    />
                  ) : null}
                  <SettingsCategoryIcon
                    icon={cat.icon}
                    tone={cat.tone}
                    className="relative z-10 size-7 rounded-lg"
                  />
                  <span className="relative z-10 truncate">{cat.label}</span>
                  {cat.id === 'administration' && hasSystemUpdate ? (
                    <span
                      title="Update available"
                      className="relative z-10 ml-auto size-2 shrink-0 rounded-full bg-accent shadow-[0_0_8px_rgba(0,168,225,0.65)]"
                    />
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Category Content Pane */}
        <div className="min-w-0 space-y-6">
          <div className="flex items-center gap-3 px-1">
            <SettingsCategoryIcon icon={activeMeta.icon} tone={activeMeta.tone} />
            <div className="min-w-0">
              <h2 ref={detailHeadingRef} tabIndex={-1} className="obsidian-type-section text-text-primary">
                {activeMeta.label}
              </h2>
              <p className="text-xs text-text-secondary text-pretty">{activeMeta.description}</p>
            </div>
          </div>

          {activeCategory === 'general' ? <GeneralSection /> : null}
          {activeCategory === 'playback' ? <PlaybackSection /> : null}
          {activeCategory === 'personalization' ? <PersonalizationSection /> : null}
          {activeCategory === 'account' ? <AccountSection /> : null}
          {activeCategory === 'integrations' ? (
            <IntegrationsSection
              isAdmin={isAdmin}
              onNavigateSection={(target) => handleSelectCategory(target, true)}
            />
          ) : null}
          {activeCategory === 'administration' && isAdmin ? <AdministrationSection /> : null}
        </div>
      </div>
    </div>
  );
}

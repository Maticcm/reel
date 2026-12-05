'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import {
  Bookmark,
  Clapperboard,
  Home,
  LogOut,
  Music2,
  Search,
  Settings,
  Tv,
  Users
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { createJellyfinApi } from '@/lib/jellyfin/client';
import { getUserAvatarUrl } from '@/lib/jellyfin/images';
import { prefetchRouteWithData } from '@/lib/navigation/prefetch';
import {
  selectActiveServer,
  selectActiveSession,
  useAuthStore
} from '@/store/auth-store';
import { usePreferencesStore } from '@/store/preferences-store';
import { useUiStore } from '@/store/ui-store';
import { useWatchlistStore } from '@/store/watchlist-store';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { ReelLogo } from '@/components/brand/reel-logo';
import { SpringTabs } from '@/components/obsidian/motion-primitives';
import { useNavStateStore } from '@/store/nav-state-store';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', href: '/' },
  { id: 'movies', label: 'Movies', href: '/movies' },
  { id: 'series', label: 'Series', href: '/series' },
  { id: 'music', label: 'Music', href: '/music' },
  { id: 'my-list', label: 'My List', href: '/my-list' }
];

function resolveActiveNavId(pathname: string): string {
  if (pathname.startsWith('/movies')) return 'movies';
  if (pathname.startsWith('/series')) return 'series';
  if (pathname.startsWith('/music')) return 'music';
  if (pathname.startsWith('/my-list')) return 'my-list';
  if (pathname === '/') return 'home';
  return '';
}

export function FloatingNav() {
  const pathname = usePathname();
  const renderedPath = useNavStateStore((state) => state.renderedPath) ?? pathname;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [scrolled, setScrolled] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);

  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const setCommandSearchOpen = useUiStore((s) => s.setCommandSearchOpen);
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const switchUser = useAuthStore((s) => s.switchUser);
  const logout = useAuthStore((s) => s.logout);
  const myListIds = useWatchlistStore((s) => s.myListIds);

  const serverUrl = server?.url;
  const accessToken = session?.accessToken;
  const userId = session?.user.Id;
  const api = useMemo(
    () => (serverUrl ? createJellyfinApi(serverUrl, accessToken) : null),
    [serverUrl, accessToken]
  );

  const prefetchHref = useCallback(
    (href: string) => {
      prefetchRouteWithData({
        href,
        router,
        queryClient,
        api,
        serverUrl,
        userId,
        myListIds
      });
    },
    [router, queryClient, api, serverUrl, userId, myListIds]
  );

  const user = session?.user;
  const avatarUrl =
    server && session
      ? getUserAvatarUrl(server.url, session.accessToken, user)
      : null;
  const showAvatarImg = Boolean(avatarUrl && failedAvatarUrl !== avatarUrl);

  useEffect(() => {
    const updateScrollState = () => {
      rafRef.current = null;
      const next = window.scrollY > 28;
      setScrolled((prev) => (prev === next ? prev : next));
    };

    const onScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(updateScrollState);
    };

    updateScrollState();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const activeNavId = resolveActiveNavId(renderedPath);
  const reducedMotion = useReducedMotion();
  const userInitials = (user?.Name ?? 'R').slice(0, 2).toUpperCase();

  return (
    <>
      {/* Desktop & top mobile header */}
      <header className="reel-shell-header pointer-events-none fixed inset-x-0 top-0 z-40 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 lg:px-10">
        <LiquidGlassSurface
          as="nav"
          aria-label="Primary navigation"
          tier={scrolled ? 'prominent' : 'medium'}
          glassQuality={glassQuality}
          className={cn(
            'pointer-events-auto mx-auto rounded-full transition-[max-width,padding] duration-200 ease-out',
            scrolled ? 'max-w-5xl px-3.5 py-1.5' : 'max-w-[1680px] 2xl:max-w-[1920px] px-4 py-2 sm:px-5'
          )}
        >
          <div className="flex w-full items-center justify-between gap-3">
            <Link
              href="/"
              aria-label="Reel Home"
              className="inline-flex min-h-10 items-center rounded-full px-1.5 transition-transform duration-150 ease-out active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <ReelLogo variant="nav" />
            </Link>

            <div className="hidden md:flex md:items-center">
              <SpringTabs
                items={NAV_ITEMS}
                activeId={activeNavId}
                layoutId="obsidian-nav-pill"
                onItemPrefetch={(item) => {
                  if (item.href) prefetchHref(item.href);
                }}
              />
            </div>

            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm"
                type="button"
                onClick={() => setCommandSearchOpen(true)}
                aria-label="Search library"
                className={cn(
                  'inline-flex min-h-10 items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3.5 text-sm text-text-secondary',
                  'transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]',
                  'hover:bg-white/12 hover:text-text-primary cursor-pointer'
                )}
              >
                <Search className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden lg:inline-flex items-center rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-medium text-text-muted">
                  Ctrl+K
                </kbd>
              </Button>

              <DropdownMenu
                onOpenChange={(open) => {
                  if (open) {
                    prefetchHref('/settings');
                    prefetchHref('/my-list');
                  }
                }}
              >
                <DropdownMenuTrigger asChild>
                  <Button variant="icon" size="icon"
                    type="button"
                    aria-label="Account and settings menu"
                    className={cn(
                      'inline-flex size-11 items-center justify-center overflow-hidden rounded-full border border-white/16 bg-elevated text-xs font-semibold text-text-primary',
                      'transition-[border-color,transform] duration-150 ease-out active:scale-[0.96] hover:border-white/30 cursor-pointer'
                    )}
                  >
                    {showAvatarImg ? (
                      <img
                        src={avatarUrl!}
                        alt={user?.Name ?? 'Profile'}
                        onError={() => setFailedAvatarUrl(avatarUrl)}
                        className="size-full object-cover"
                      />
                    ) : (
                      <span>{userInitials}</span>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-text-primary">
                        {user?.Name ?? 'Guest'}
                      </span>
                      <span className="text-xs text-text-muted">
                        {server?.name ?? 'No server connected'}
                      </span>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="my-1.5 h-px bg-white/10" />
                  <DropdownMenuItem onSelect={() => router.push('/my-list')} className="md:hidden">
                    <Bookmark className="size-4 text-text-secondary" aria-hidden="true" />
                    <span>My List</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => router.push('/settings')}>
                    <Settings className="size-4 text-text-secondary" aria-hidden="true" />
                    <span>Settings</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={switchUser}
                  >
                    <Users className="size-4 text-text-secondary" aria-hidden="true" />
                    <span>Switch profile</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="my-1.5 h-px bg-white/10" />
                  <DropdownMenuItem
                    className="text-error data-[highlighted]:bg-error/18 data-[highlighted]:text-error"
                    onSelect={() => void logout()}
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    <span>Sign out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </LiquidGlassSurface>
      </header>

      {/* Mobile bottom floating Liquid Glass dock */}
      <nav
        aria-label="Mobile navigation"
        data-mobile-navigation=""
        className="fixed inset-x-0 bottom-0 z-40 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
      >
        <LiquidGlassSurface
          tier="prominent"
          glassQuality={glassQuality}
          className="reel-mobile-dock-surface mx-auto max-w-md rounded-full px-2 py-1.5"
        >
          <div className="grid w-full grid-cols-5 gap-1">
            {[
              { id: 'home', label: 'Home', href: '/', icon: Home },
              { id: 'movies', label: 'Movies', href: '/movies', icon: Clapperboard },
              { id: 'series', label: 'Series', href: '/series', icon: Tv },
              { id: 'music', label: 'Music', href: '/music', icon: Music2 }
            ].map((entry) => {
              const Icon = entry.icon;
              const active = activeNavId === entry.id;

              return (
                <Link
                  key={entry.id}
                  href={entry.href}
                  aria-current={active ? 'page' : undefined}
                  onMouseEnter={() => prefetchHref(entry.href)}
                  onFocus={() => prefetchHref(entry.href)}
                  onTouchStart={() => prefetchHref(entry.href)}
                  className={cn(
                    'relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-medium transition-[color,transform] duration-150 ease-out active:scale-[0.96]',
                    active ? 'text-accent' : 'text-text-secondary hover:text-text-primary'
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="reel-mobile-nav-pill"
                      transition={reducedMotion ? { duration: 0.08 } : { type: 'spring', duration: 0.24, bounce: 0 }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-elevated shadow-[0_1px_0_0_rgba(255,255,255,0.1)_inset]"
                    />
                  ) : null}
                  <Icon
                    className={cn(
                      'relative z-10 size-4 transition-transform duration-150 ease-out',
                      active && '-translate-y-[0.5px]'
                    )}
                    aria-hidden="true"
                  />
                  <span className="relative z-10 truncate">{entry.label}</span>
                </Link>
              );
            })}
            <Button variant="bare" size="custom"
              type="button"
              onClick={() => setCommandSearchOpen(true)}
              aria-label="Search library"
              className="relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-medium text-text-secondary transition-[color,transform] duration-150 ease-out active:scale-[0.96] hover:text-text-primary cursor-pointer"
            >
              <Search className="size-4" aria-hidden="true" />
              <span className="truncate">Search</span>
            </Button>
          </div>
        </LiquidGlassSurface>
      </nav>
    </>
  );
}

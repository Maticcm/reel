'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import { useIntentPrefetch } from '@/lib/navigation/prefetch';
import { cn } from '@/lib/utils';

const MUSIC_TABS = [
  { href: '/music', label: 'Discover', exact: true },
  { href: '/music/favorites', label: 'Favorites', exact: false },
  { href: '/music/playlists', label: 'Playlists', exact: false },
  { href: '/music/search', label: 'Search Music', exact: false }
];

function MusicSubnavLink({
  href,
  label,
  active,
  reducedMotion
}: {
  href: string;
  label: string;
  active: boolean;
  reducedMotion: boolean | null;
}) {
  const { handlers } = useIntentPrefetch(href);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      {...handlers}
      className={cn(
        'relative inline-flex min-h-10 items-center justify-center rounded-full px-4 py-1.5 text-xs font-semibold transition-[color,transform] duration-150 ease-out active:scale-[0.96]',
        active ? 'text-accent-ink' : 'text-text-secondary hover:text-text-primary'
      )}
    >
      {active ? (
        <motion.span
          layoutId="reel-music-subnav-pill"
          transition={
            reducedMotion ? { duration: 0.08 } : { type: 'spring', stiffness: 460, damping: 34 }
          }
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-accent shadow-[0_1px_0_0_rgba(255,255,255,0.28)_inset]"
        />
      ) : null}
      <span className="relative z-10 whitespace-nowrap">{label}</span>
    </Link>
  );
}

export function MusicSubnav() {
  const pathname = usePathname();
  const reducedMotion = useReducedMotion();

  return (
    <nav
      aria-label="Music sections"
      className="inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto obsidian-scrollbar-hidden rounded-full border border-white/12 bg-surface/90 p-1"
    >
      {MUSIC_TABS.map((tab) => {
        const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <MusicSubnavLink
            key={tab.href}
            href={tab.href}
            label={tab.label}
            active={active}
            reducedMotion={reducedMotion}
          />
        );
      })}
    </nav>
  );
}

import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { Button } from '@/components/ui/button';
import { HeroBillboard } from '@/components/media/hero-billboard';
import { MediaCard } from '@/components/media/media-card';
import { MediaCarousel } from '@/components/media/media-carousel';
import { MusicAlbumCard } from '@/components/music/music-cards';
import { ReelLogo } from '@/components/brand/reel-logo';
import { ReelAmbientBackdrop } from '@/components/brand/reel-ambient-backdrop';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import {
  LiquidGlassSurface,
  supportsOpticalSvgRefraction
} from '@/components/obsidian/liquid-glass';
import { ContextualIconSwap } from '@/components/obsidian/motion-primitives';
import { ToastViewport, notify, useToastStore } from '@/components/obsidian/toast-provider';
import { usePreferencesStore } from '@/store/preferences-store';
import { useWatchlistStore } from '@/store/watchlist-store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn()
  })
}));

describe('Obsidian UI components', () => {
  it('renders Button variants cleanly with accessible press and disabled states', () => {
    const { rerender } = render(<Button variant="primary">Play</Button>);
    const btn = screen.getByRole('button', { name: 'Play' });
    expect(btn).toBeEnabled();
    expect(btn.className).toContain('bg-accent');
    expect(btn.className).toContain('text-accent-ink');
    expect(btn.className).toContain('active:scale-[0.96]');

    rerender(
      <Button variant="glass" static disabled>
        Unavailable
      </Button>
    );
    const disabledBtn = screen.getByRole('button', { name: 'Unavailable' });
    expect(disabledBtn).toBeDisabled();
    expect(disabledBtn.className).not.toContain('active:scale-[0.96]');
  });

  it('provides WCAG pause control and primary actions on HeroBillboard', () => {
    const items: BaseItemDto[] = [
      {
        Id: 'hero-1',
        Name: 'Obsidian Horizon',
        ProductionYear: 2025,
        Overview: 'A deep-space archival thriller.'
      },
      {
        Id: 'hero-2',
        Name: 'Nightfall Dispatch',
        ProductionYear: 2024
      }
    ];

    render(<HeroBillboard items={items} />);
    expect(screen.getByRole('heading', { name: 'Obsidian Horizon', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Play' })).toHaveAttribute('href', '/watch/hero-1');

    const pauseBtn = screen.getByRole('button', { name: 'Pause featured rotation' });
    fireEvent.click(pauseBtn);
    expect(screen.getByRole('button', { name: 'Resume featured rotation' })).toBeInTheDocument();
  });

  it('keeps MediaCard link and sibling quick-action buttons non-nested', () => {
    const item: BaseItemDto = {
      Id: 'card-1',
      Type: 'Movie',
      Name: 'Glass Harbour',
      ProductionYear: 2024
    };

    render(<MediaCard item={item} />);
    const [detailsLink] = screen.getAllByRole('link', { name: 'Glass Harbour' });
    const playBtn = screen.getByRole('button', { name: 'Play Glass Harbour' });
    expect(detailsLink?.contains(playBtn)).toBe(false);
  });

  it('omits blue recommendation explanation text underneath MediaCard', () => {
    const item: BaseItemDto = {
      Id: 'card-orbit-1',
      Name: 'Solaris Echo',
      ProductionYear: 2023
    };

    render(
      <MediaCard
        item={item}
        orbit={{
          recommendationId: 'rec-1',
          shelfId: 'top_picks',
          position: 0,
          explanation: {
            summary: 'Because you watched Arrival',
            reasonCode: 'similar_to_liked',
            evidenceTags: ['Sci-Fi'],
            confidenceLabel: 'high'
          }
        }}
      />
    );

    expect(screen.getAllByRole('link', { name: 'Solaris Echo' }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Because you watched Arrival/i)).toBeNull();
  });

  it('renders ReelLogo across nav, hero, splash, compact, and dark/light tones', () => {
    const { rerender } = render(<ReelLogo variant="nav" />);
    expect(screen.getByText('Reel')).toBeInTheDocument();

    rerender(<ReelLogo variant="hero" showTagline />);
    expect(screen.getByText('Reel')).toBeInTheDocument();
    expect(screen.getByText(/Cinema & Music/i)).toBeInTheDocument();

    rerender(<ReelLogo variant="splash" tone="light" compact />);
    expect(screen.queryByText('Reel')).toBeNull();
    rerender(<ReelLogo variant="splash" tone="dark" />);
    expect(screen.getByText('Reel')).toBeInTheDocument();
  });

  it('renders ReelAmbientBackdrop with reduced-motion preference support and animated JellyfinImage fallback', () => {
    act(() => {
      usePreferencesStore.setState({ reduceMotionOverride: true, glassQuality: 'high' });
    });
    const { container: backdropContainer, unmount } = render(<ReelAmbientBackdrop />);
    const backdrop = backdropContainer.querySelector('[data-slot="reel-ambient-backdrop"]');
    expect(backdrop).not.toBeNull();
    expect(backdrop).toHaveAttribute('aria-hidden', 'true');
    expect(backdrop).toHaveAttribute('data-reel-motion', 'reduced');
    unmount();
    act(() => {
      usePreferencesStore.setState({ reduceMotionOverride: false });
    });

    const { container: imgContainer } = render(
      <JellyfinImage src={null} alt="Missing poster" fallbackLabel="Untitled Feature" />
    );
    expect(imgContainer.querySelector('[data-slot="reel-poster-fallback"]')).not.toBeNull();
    expect(screen.getByText('Untitled Feature')).toBeInTheDocument();
  });

  it('passes responsive srcSet, sizes, and fetchPriority="high" on priority JellyfinImage', () => {
    render(
      <JellyfinImage
        src="https://img.local/poster.webp?maxWidth=480"
        srcSet="https://img.local/poster.webp?maxWidth=200 200w, https://img.local/poster.webp?maxWidth=480 480w"
        sizes="(max-width: 640px) 160px, 240px"
        alt="Priority Artwork"
        priority
      />
    );

    const img = screen.getByRole('img', { name: 'Priority Artwork' });
    expect(img).toHaveAttribute('srcset', expect.stringContaining('200w'));
    expect(img).toHaveAttribute('sizes', '(max-width: 640px) 160px, 240px');
    expect(img).toHaveAttribute('fetchpriority', 'high');
    expect(img).toHaveAttribute('loading', 'eager');
  });

  it('integrates @zakisheriff/liquid-glass classes when high quality and omits them in reduced mode', () => {
    const { rerender } = render(
      <LiquidGlassSurface data-testid="glass-panel" glassQuality="high" tier="prominent">
        <span>Glass body</span>
      </LiquidGlassSurface>
    );

    const highSurface = screen.getByTestId('glass-panel');
    expect(highSurface).toHaveAttribute('data-liquid-glass', '');
    expect(highSurface.className).toContain('lg-glass');
    expect(highSurface.className).toContain('lg-glass--host');

    rerender(
      <LiquidGlassSurface data-testid="glass-panel" glassQuality="reduced" tier="prominent">
        <span>Glass body</span>
      </LiquidGlassSurface>
    );

    const reducedSurface = screen.getByTestId('glass-panel');
    expect(reducedSurface).not.toHaveAttribute('data-liquid-glass');
    expect(reducedSurface.className).not.toContain('lg-glass');
  });

  it('cross-fades ContextualIconSwap state keys cleanly', () => {
    const { rerender } = render(
      <ContextualIconSwap stateKey="play">
        <span data-testid="swap-child">Play</span>
      </ContextualIconSwap>
    );
    expect(screen.getByTestId('swap-child')).toHaveTextContent('Play');

    rerender(
      <ContextualIconSwap stateKey="pause">
        <span data-testid="swap-child">Pause</span>
      </ContextualIconSwap>
    );
    const matches = screen.getAllByTestId('swap-child');
    expect(matches.some((el) => el.textContent === 'Pause')).toBe(true);
  });

  it('keeps MusicAlbumCard link and action button non-nested', () => {
    const album: BaseItemDto = {
      Id: 'alb-ui-1',
      Name: 'Tidal Glass',
      Type: 'MusicAlbum',
      ProductionYear: 2025
    };
    render(<MusicAlbumCard album={album} />);
    const [detailsLink] = screen.getAllByRole('link', { name: /Tidal Glass/ });
    const playBtn = screen.getByRole('button', { name: 'Play album Tidal Glass' });
    expect(detailsLink?.contains(playBtn)).toBe(false);
  });

  it('renders warning ToastCard and pauses auto-dismiss countdown while hovered', () => {
    vi.useFakeTimers();
    act(() => {
      useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
    });
    render(<ToastViewport />);
    act(() => {
      notify('Slow network detected', { tone: 'warning', persistent: false });
    });

    const msg = screen.getAllByText('Slow network detected').find((el) => el.tagName === 'P');
    expect(msg).toBeDefined();
    const card = msg!.closest('div');
    expect(card).not.toBeNull();

    fireEvent.mouseEnter(card!);
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(useToastStore.getState().toasts).toHaveLength(1);

    fireEvent.mouseLeave(card!);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(useToastStore.getState().toasts).toHaveLength(0);
    vi.useRealTimers();
  });

  it('does not cancel a movie click after hovering across the carousel', () => {
    const items: BaseItemDto[] = [
      { Id: 'drag-1', Type: 'Movie', Name: 'Drift', ProductionYear: 2024 }
    ];
    const { container } = render(<MediaCarousel title="Featured" items={items} />);
    const viewport = container.querySelector('.overflow-hidden.-mt-1') as HTMLElement;
    expect(viewport).not.toBeNull();

    const [link] = screen.getAllByRole('link', { name: 'Drift' });
    expect(link).toBeDefined();
    // Real drag suppression is exercised with Embla in carousel-interaction.spec.ts.
    // Moving the pointer without pressing must never suppress navigation.
    fireEvent.pointerMove(viewport, { clientX: 120, clientY: 102 });
    const notCancelled = fireEvent.click(link!);
    expect(notCancelled).toBe(true);
  });

  it('BH-66: honors in-app reduceMotionOverride across HeroBillboard and LiquidGlassSurface', async () => {
    vi.useFakeTimers();
    const originalMatchMedia = window.matchMedia;
    const originalCssDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'CSS');
    const originalScrollYDescriptor = Object.getOwnPropertyDescriptor(window, 'scrollY');

    try {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('min-width: 1024px') && query.includes('no-preference'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn()
      })) as unknown as typeof window.matchMedia;

      Object.defineProperty(globalThis, 'CSS', {
        value: { supports: () => true },
        configurable: true,
        writable: true
      });
      Object.defineProperty(window, 'scrollY', {
        value: 300,
        configurable: true,
        writable: true
      });

      act(() => {
        usePreferencesStore.setState({ reduceMotionOverride: true });
      });

      const heroItems: BaseItemDto[] = [
        { Id: 'hero-1', Name: 'Obsidian Horizon', ProductionYear: 2025 },
        { Id: 'hero-2', Name: 'Nightfall Dispatch', ProductionYear: 2024 }
      ];
      const { container } = render(<HeroBillboard items={heroItems} />);

      expect(screen.queryByRole('button', { name: 'Pause featured rotation' })).toBeNull();

      act(() => {
        vi.advanceTimersByTime(10000);
      });
      expect(screen.getByRole('heading', { name: 'Obsidian Horizon', level: 1 })).toBeInTheDocument();

      fireEvent(window, new Event('scroll'));
      act(() => {
        vi.advanceTimersByTime(50);
      });
      const parallax = container.querySelector('[data-slot="hero-backdrop-parallax"]') as HTMLElement | null;
      expect(parallax).not.toBeNull();
      expect(parallax?.style.transform).toBe('');

      vi.useRealTimers();

      fireEvent.click(screen.getByRole('button', { name: 'Show Nightfall Dispatch' }));
      expect(screen.getByRole('link', { name: 'Play' })).toHaveAttribute('href', '/watch/hero-2');
      expect(
        await screen.findByRole('heading', { name: 'Nightfall Dispatch', level: 1 })
      ).toBeInTheDocument();

      expect(supportsOpticalSvgRefraction()).toBe(false);
      const { container: glassContainer } = render(
        <LiquidGlassSurface refraction glassQuality="high">
          <span>Glass Body</span>
        </LiquidGlassSurface>
      );
      expect(glassContainer.querySelector('.obsidian-glass-refract')).toBeNull();

      act(() => {
        usePreferencesStore.setState({ reduceMotionOverride: false });
      });
      expect(supportsOpticalSvgRefraction()).toBe(true);
      expect(glassContainer.querySelector('.obsidian-glass-refract')).not.toBeNull();
    } finally {
      act(() => {
        usePreferencesStore.setState({ reduceMotionOverride: false });
      });
      window.matchMedia = originalMatchMedia;
      if (originalCssDescriptor) {
        Object.defineProperty(globalThis, 'CSS', originalCssDescriptor);
      } else {
        delete (globalThis as { CSS?: unknown }).CSS;
      }
      if (originalScrollYDescriptor) {
        Object.defineProperty(window, 'scrollY', originalScrollYDescriptor);
      } else {
        delete (window as unknown as { scrollY?: number }).scrollY;
      }
      vi.useRealTimers();
    }
  });

  it('BH-71: MediaCard and HeroBillboard reflect userDataOverrides for progress and resume state', () => {
    try {
      const cardItem: BaseItemDto = {
        Id: 'card-progress-1',
        Type: 'Movie',
        Name: 'Signal Lost',
        ProductionYear: 2025,
        RunTimeTicks: 60_000_000_000,
        UserData: {
          Key: 'card-progress-1',
          Played: false,
          PlaybackPositionTicks: 15_000_000_000,
          PlayedPercentage: 25
        }
      };

      const { rerender } = render(<MediaCard item={cardItem} />);
      expect(screen.getByRole('progressbar', { name: 'Watched progress' })).toHaveAttribute(
        'aria-valuenow',
        '25'
      );

      act(() => {
        useWatchlistStore.getState().patchUserData('card-progress-1', {
          PlaybackPositionTicks: 30_000_000_000,
          PlayedPercentage: 50
        });
      });
      expect(screen.getByRole('progressbar', { name: 'Watched progress' })).toHaveAttribute(
        'aria-valuenow',
        '50'
      );

      act(() => {
        useWatchlistStore.getState().patchUserData('card-progress-1', {
          Played: true,
          PlaybackPositionTicks: 0,
          PlayedPercentage: 100
        });
      });
      expect(screen.queryByRole('progressbar', { name: 'Watched progress' })).toBeNull();
      expect(screen.getByTitle('Watched')).toBeInTheDocument();

      const heroItems: BaseItemDto[] = [
        {
          Id: 'hero-progress-1',
          Type: 'Movie',
          Name: 'Aurora Frame',
          ProductionYear: 2025,
          RunTimeTicks: 60_000_000_000,
          UserData: {
            Key: 'hero-progress-1',
            Played: false,
            PlaybackPositionTicks: 0
          }
        }
      ];

      rerender(<HeroBillboard items={heroItems} />);
      expect(screen.getByRole('link', { name: 'Play' })).toBeInTheDocument();

      act(() => {
        useWatchlistStore.getState().patchUserData('hero-progress-1', {
          Played: false,
          PlaybackPositionTicks: 12_000_000_000,
          PlayedPercentage: 20
        });
      });
      expect(screen.getByRole('link', { name: 'Resume' })).toBeInTheDocument();

      act(() => {
        useWatchlistStore.getState().patchUserData('hero-progress-1', {
          Played: true,
          PlaybackPositionTicks: 12_000_000_000,
          PlayedPercentage: 100
        });
      });
      expect(screen.getByRole('link', { name: 'Play' })).toBeInTheDocument();
    } finally {
      act(() => {
        useWatchlistStore.getState().resetForSessionChange();
      });
    }
  });
});

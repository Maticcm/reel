import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import {
  ReelBufferingIndicator,
  ReelButtonLoader,
  ReelCompactLoader,
  ReelLoader,
  ReelStartupScreen
} from '@/components/brand/reel-loader';
import { Button } from '@/components/ui/button';
import { useDelayedLoading } from '@/lib/loading/use-delayed-loading';
import { usePreferencesStore } from '@/store/preferences-store';

describe('Reel signature loading animation system', () => {
  const originalVisibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');

  beforeEach(() => {
    vi.useFakeTimers();
    act(() => {
      usePreferencesStore.setState({ reduceMotionOverride: false });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalVisibilityDescriptor) {
      Object.defineProperty(document, 'visibilityState', originalVisibilityDescriptor);
    }
    act(() => {
      usePreferencesStore.setState({ reduceMotionOverride: false });
    });
  });

  it('defers fast loads via useDelayedLoading and clears synchronously on completion', () => {
    const { result, rerender } = renderHook(
      ({ active, delayMs }) => useDelayedLoading(active, delayMs),
      { initialProps: { active: true, delayMs: 180 } }
    );

    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(179);
    });
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);

    // Exiting active clears immediately without artificial hold
    rerender({ active: false, delayMs: 180 });
    expect(result.current).toBe(false);

    // Short load (<180ms) never flashes
    rerender({ active: true, delayMs: 180 });
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(90);
    });
    rerender({ active: false, delayMs: 180 });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current).toBe(false);
  });

  it('renders all 4 Infinite Reel variants with unique SVG gradient IDs', () => {
    const { container } = render(
      <div>
        <ReelLoader variant="fullscreen" label="Starting first" />
        <ReelLoader variant="fullscreen" label="Starting second" />
        <ReelLoader variant="compact" label="Loading section" />
        <ReelLoader variant="button" decorative />
        <ReelLoader variant="buffering" decorative />
      </div>
    );

    const loaders = container.querySelectorAll('[data-slot="reel-loader"]');
    expect(loaders).toHaveLength(5);
    expect(loaders[0]).toHaveAttribute('data-variant', 'fullscreen');
    expect(loaders[2]).toHaveAttribute('data-variant', 'compact');
    expect(loaders[3]).toHaveAttribute('data-variant', 'button');
    expect(loaders[4]).toHaveAttribute('data-variant', 'buffering');

    expect(container.querySelectorAll('.reel-rotor-cw')).toHaveLength(3);
    expect(container.querySelectorAll('.reel-rotor-ccw')).toHaveLength(3);
    expect(container.querySelectorAll('.reel-spool-spin')).toHaveLength(2);

    const gradIds = Array.from(container.querySelectorAll('linearGradient, radialGradient')).map(
      (node) => node.id
    );
    expect(gradIds.length).toBeGreaterThanOrEqual(5);
    expect(new Set(gradIds).size).toBe(gradIds.length);
  });

  it('delays startup screen past threshold, surfaces stall recovery, and replaces spinner on error', () => {
    const onRetry = vi.fn();
    const onFallback = vi.fn();

    const { rerender, container } = render(
      <ReelStartupScreen
        label="Restoring your session…"
        delayMs={180}
        stallTimeoutMs={1200}
        onRetry={onRetry}
        onFallback={onFallback}
      />
    );

    // Accessible live status exists at t=0, while heavy visual loader waits 180ms
    expect(container.querySelector('[data-variant="fullscreen"]')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Restoring your session…');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(container.querySelector('[data-variant="fullscreen"]')).not.toBeNull();

    // After stall timeout, calm recovery controls appear
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open Sign In' }));
    expect(onFallback).toHaveBeenCalledTimes(1);

    // Explicit error clears spinner immediately and renders alert + retry
    rerender(
      <ReelStartupScreen
        label="Restoring your session…"
        error="Could not contact Jellyfin server."
        onRetry={onRetry}
        onFallback={onFallback}
      />
    );
    expect(container.querySelector('[data-variant="fullscreen"]')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not contact Jellyfin server.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('preserves Button geometry with ReelButtonLoader and renders ReelCompactLoader error Retry', () => {
    const onRetry = vi.fn();
    const { container } = render(
      <div>
        <Button loading>Create Playlist</Button>
        <ReelCompactLoader
          active
          delayMs={150}
          label="Loading details…"
          error={null}
        />
        <ReelCompactLoader
          active={false}
          error="Timed out fetching picks."
          onRetry={onRetry}
        />
        <ReelBufferingIndicator
          surface="music"
          active
          delayMs={200}
          label="Buffering"
          dataTestId="music-buf"
        />
      </div>
    );

    const btn = screen.getByRole('button', { name: 'Create Playlist' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn.querySelector('[data-variant="button"]')).not.toBeNull();
    expect(btn.querySelector('.invisible')).toHaveTextContent('Create Playlist');

    expect(screen.queryByTestId('music-buf')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Timed out fetching picks.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(screen.getByTestId('music-buf')).toHaveTextContent('Buffering');
    expect(container.querySelector('[data-variant="compact"]')).not.toBeNull();
  });

  it('renders static reduced-motion emblem when in-app reduceMotionOverride is enabled and pauses when document is hidden', () => {
    act(() => {
      usePreferencesStore.setState({ reduceMotionOverride: true });
    });

    const { container, rerender } = render(<ReelLoader variant="fullscreen" decorative />);
    const reducedEl = container.querySelector('[data-slot="reel-loader"]');
    expect(reducedEl).toHaveAttribute('data-reel-motion', 'reduced');
    expect(container.querySelector('.reel-rotor-cw')).toBeNull();
    expect(container.querySelector('.reel-tape-flow')).toBeNull();

    // Restore motion and verify visibilitychange pauses CSS animations
    act(() => {
      usePreferencesStore.setState({ reduceMotionOverride: false });
    });
    rerender(<ReelLoader variant="fullscreen" decorative />);

    const activeEl = container.querySelector('[data-slot="reel-loader"]');
    expect(activeEl).toHaveAttribute('data-reel-motion', 'active');
    expect(activeEl).toHaveAttribute('data-reel-paused', 'false');

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden'
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(activeEl).toHaveAttribute('data-reel-paused', 'true');

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible'
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(activeEl).toHaveAttribute('data-reel-paused', 'false');
  });

  it('exposes ReelButtonLoader cleanly as a compact standalone unit', () => {
    const { container } = render(<ReelButtonLoader tone="brand" />);
    expect(container.querySelector('[data-variant="button"]')).not.toBeNull();
  });
});

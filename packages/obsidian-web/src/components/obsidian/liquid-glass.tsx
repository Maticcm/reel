'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type ElementType,
  type PointerEvent
} from 'react';
import {
  canRefractBackdrop,
  GlassButton,
  GlassCard,
  GlassInput,
  GlassMenu,
  GlassNav,
  GlassSegmented,
  GlassSheet,
  GlassSlider,
  GlassSwitch,
  setGlassQuality,
  useRefraction,
  type GlassShape
} from '@zakisheriff/liquid-glass';
import { cn } from '@/lib/utils';
import { usePreferencesStore } from '@/store/preferences-store';

export {
  canRefractBackdrop,
  GlassButton,
  GlassCard,
  GlassInput,
  GlassMenu,
  GlassNav,
  GlassSegmented,
  GlassSheet,
  GlassSlider,
  GlassSwitch,
  setGlassQuality,
  useRefraction
};

export type LiquidGlassTier = 'subtle' | 'medium' | 'prominent';

export function supportsOpticalSvgRefraction(): boolean {
  if (typeof window === 'undefined' || typeof CSS === 'undefined') {
    return false;
  }

  const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
  const storeReduceMotion =
    typeof usePreferencesStore?.getState === 'function'
      ? usePreferencesStore.getState().reduceMotionOverride
      : false;
  const reducedMotion =
    window.matchMedia('(prefers-reduced-motion: reduce)').matches || storeReduceMotion;

  return (
    !isTouchDevice &&
    !reducedMotion &&
    (canRefractBackdrop() || CSS.supports('backdrop-filter', 'blur(20px)'))
  );
}

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', callback);
  const unsubscribePreferences =
    typeof usePreferencesStore?.subscribe === 'function'
      ? usePreferencesStore.subscribe(callback)
      : () => {};
  return () => {
    mq.removeEventListener('change', callback);
    unsubscribePreferences();
  };
}

function useOpticalRefraction(enabled: boolean): boolean {
  const reduceMotionOverride = usePreferencesStore((s) => s.reduceMotionOverride);
  const clientSupported = useSyncExternalStore(
    subscribeReducedMotion,
    supportsOpticalSvgRefraction,
    () => false
  );

  return enabled && !reduceMotionOverride && clientSupported;
}

/**
 * Preserved export compatibility; @zakisheriff/liquid-glass manages per-surface
 * refraction kernels directly on each host element via useRefraction.
 */
export function LiquidGlassFilterDefs() {
  return null;
}

export type LiquidGlassSurfaceProps<T extends ElementType = 'div'> = {
  as?: T;
  tier?: LiquidGlassTier;
  interactiveSheen?: boolean;
  refraction?: boolean;
  glassQuality?: 'high' | 'standard' | 'reduced';
  className?: string;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'className'>;

const tierClasses: Record<LiquidGlassTier, string> = {
  subtle: 'obsidian-glass-subtle',
  medium: 'obsidian-glass-medium',
  prominent: 'obsidian-glass-prominent'
};

export function LiquidGlassSurface<T extends ElementType = 'div'>({
  as,
  tier = 'medium',
  interactiveSheen = false,
  refraction = false,
  glassQuality = 'high',
  className,
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}: LiquidGlassSurfaceProps<T>) {
  const Component = (as ?? 'div') as ElementType;
  const hostRef = useRef<HTMLElement | null>(null);
  const canRefract = useOpticalRefraction(refraction && glassQuality === 'high');
  const desktopRefractionEligible = useOpticalRefraction(glassQuality === 'high');
  const useLiquidGlass = glassQuality !== 'reduced';
  const [refractionArmed, setRefractionArmed] = useState(false);

  useEffect(() => {
    if (!desktopRefractionEligible) {
      return;
    }

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(() => setRefractionArmed(true), { timeout: 1200 });
      return () => window.cancelIdleCallback(idleId);
    }

    const timer = window.setTimeout(() => setRefractionArmed(true), 350);
    return () => window.clearTimeout(timer);
  }, [desktopRefractionEligible]);

  const shape = useMemo<GlassShape>(() => {
    if (tier === 'subtle') {
      return {
        kind: 'surface',
        strength: refraction ? 0.65 : 0.45,
        bezel: 12,
        thickness: 14
      };
    }
    if (tier === 'prominent') {
      return {
        kind: 'surface',
        strength: refraction ? 1.15 : 0.95,
        bezel: 20,
        thickness: 26
      };
    }
    return {
      kind: 'surface',
      strength: refraction ? 0.95 : 0.75,
      bezel: 16,
      thickness: 20
    };
  }, [tier, refraction]);

  useRefraction(
    hostRef,
    shape,
    desktopRefractionEligible && refractionArmed && typeof ResizeObserver === 'function'
  );

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    onPointerMove?.(event as never);

    if (!interactiveSheen || glassQuality === 'reduced') {
      return;
    }

    if (event.pointerType === 'touch' || !hostRef.current) {
      return;
    }

    const rect = hostRef.current.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    const y = ((event.clientY - rect.top) / Math.max(rect.height, 1)) * 100;

    hostRef.current.style.setProperty('--obsidian-gx', `${x.toFixed(1)}%`);
    hostRef.current.style.setProperty('--obsidian-gy', `${y.toFixed(1)}%`);
    hostRef.current.style.setProperty('--obsidian-sheen-opacity', '1');
  };

  const handlePointerLeave = (event: PointerEvent<HTMLElement>) => {
    onPointerLeave?.(event as never);

    if (hostRef.current) {
      hostRef.current.style.setProperty('--obsidian-sheen-opacity', '0');
    }
  };

  return (
    <Component
      ref={hostRef}
      data-liquid-glass={useLiquidGlass ? '' : undefined}
      className={cn(
        'relative overflow-hidden',
        useLiquidGlass && 'lg-glass lg-glass--host lg-card lg-card--regular',
        tierClasses[tier],
        canRefract && 'obsidian-glass-refract',
        className
      )}
      onPointerMove={interactiveSheen ? handlePointerMove : onPointerMove}
      onPointerLeave={interactiveSheen ? handlePointerLeave : onPointerLeave}
      {...rest}
    >
      {tier !== 'subtle' && glassQuality !== 'reduced' ? (
        <span
          aria-hidden="true"
          className="obsidian-glass-overlay pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />
      ) : null}

      {interactiveSheen ? (
        <span
          aria-hidden="true"
          className="obsidian-glass-overlay pointer-events-none absolute inset-0 transition-opacity duration-200 ease-out"
          style={{
            opacity: 'var(--obsidian-sheen-opacity, 0)',
            background:
              'radial-gradient(240px circle at var(--obsidian-gx, 50%) var(--obsidian-gy, 0%), rgba(255,255,255,0.12), rgba(0,168,225,0.06) 45%, transparent 72%)'
          }}
        />
      ) : null}
      <div className="relative z-10 flex h-full w-full flex-col">{children}</div>
    </Component>
  );
}

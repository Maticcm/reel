'use client';

import { cn } from '@/lib/utils';
import { usePreferencesStore } from '@/store/preferences-store';

/**
 * Full-viewport GPU-composited shader-style color blooms rendered behind non-player
 * app routes so top, mid-scroll, and bottom views carry gentle cinema atmosphere.
 */
export function ReelAmbientBackdrop() {
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const reduceMotionOverride = usePreferencesStore((s) => s.reduceMotionOverride);

  return (
    <div
      aria-hidden="true"
      data-slot="reel-ambient-backdrop"
      data-reel-motion={reduceMotionOverride ? 'reduced' : 'active'}
      className={cn(
        'pointer-events-none fixed inset-0 z-0 select-none overflow-hidden',
        glassQuality === 'reduced' ? 'opacity-45' : 'opacity-100'
      )}
    >
      {/* Slowly revolving wide shader mist masked toward viewport edges */}
      <div
        className="absolute inset-[-35%] opacity-85"
        style={{
          WebkitMaskImage:
            'radial-gradient(ellipse 80% 75% at 50% 50%, #000 10%, transparent 80%)',
          maskImage:
            'radial-gradient(ellipse 80% 75% at 50% 50%, #000 10%, transparent 80%)'
        }}
      >
        <div
          className="reel-shader-spin h-full w-full"
          style={{
            background:
              'conic-gradient(from 0deg at 50% 50%, rgba(0, 168, 225, 0.065), rgba(99, 102, 241, 0.055), rgba(14, 165, 233, 0.03), rgba(56, 97, 232, 0.06), rgba(0, 168, 225, 0.065))'
          }}
        />
      </div>

      {/* Bloom 1: Upper-left oceanic cyan */}
      <div
        className="reel-bloom-1 absolute -top-[16%] -left-[12%] h-[62vh] w-[66vw] min-w-[380px] rounded-full"
        style={{
          background:
            'radial-gradient(circle at center, rgba(0, 168, 225, 0.14) 0%, rgba(12, 74, 110, 0.07) 44%, transparent 72%)'
        }}
      />

      {/* Bloom 2: Upper/mid-right deep indigo-sapphire */}
      <div
        className="reel-bloom-2 absolute top-[10%] -right-[14%] h-[64vh] w-[66vw] min-w-[380px] rounded-full"
        style={{
          background:
            'radial-gradient(circle at center, rgba(56, 97, 232, 0.13) 0%, rgba(30, 58, 138, 0.06) 45%, transparent 74%)'
        }}
      />

      {/* Bloom 3: Center-mid soft teal/violet veil across middle viewport */}
      <div
        className="reel-bloom-3 absolute top-[28%] left-[16%] h-[58vh] w-[62vw] min-w-[360px] rounded-full"
        style={{
          background:
            'radial-gradient(circle at center, rgba(14, 165, 233, 0.095) 0%, rgba(99, 102, 241, 0.05) 44%, transparent 74%)'
        }}
      />

      {/* Bloom 4: Lower-left dusk cerulean */}
      <div
        className="reel-bloom-4 absolute -bottom-[18%] -left-[6%] h-[64vh] w-[66vw] min-w-[380px] rounded-full"
        style={{
          background:
            'radial-gradient(circle at center, rgba(0, 168, 225, 0.14) 0%, rgba(15, 23, 42, 0.08) 45%, transparent 74%)'
        }}
      />

      {/* Bloom 5: Lower-right deep midnight-cobalt */}
      <div
        className="reel-bloom-5 absolute -bottom-[16%] -right-[10%] h-[66vh] w-[68vw] min-w-[380px] rounded-full"
        style={{
          background:
            'radial-gradient(circle at center, rgba(37, 99, 235, 0.13) 0%, rgba(6, 182, 212, 0.05) 45%, transparent 74%)'
        }}
      />
    </div>
  );
}

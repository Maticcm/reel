# Obsidian Design System

Obsidian blends Netflix content-first discovery, Amazon Prime Video disciplined dark restraint, and Apple TV / tvOS Liquid Glass materials and spring choreography.

## 1. Color Palette (`src/app/globals.css` `@theme inline`)
| Role | Token | Value | Notes |
|---|---|---|---|
| Canvas | `--color-canvas` | `#08090B` | Primary viewport background; keeps UI near-black so film art supplies color |
| Surface | `--color-surface` | `#141619` | Cards, settings sections, input fills |
| Elevated | `--color-elevated` | `#25282D` | Selected pill containers, active controls |
| Prime Accent | `--color-accent` | `#00A8E1` | Primary CTA fills, progress bars, focus outlines |
| Accent Hover | `--color-accent-hover` | `#1FB8EC` | Primary hover tint |
| Accent Ink | `--color-accent-ink` | `#08090B` | High-contrast dark ink on `#00A8E1` primary buttons (~7.6:1 WCAG AAA) |
| Primary Text | `--color-text-primary` | `#F5F6F7` | Titles, headings, body copy |
| Secondary Text | `--color-text-secondary` | `#A8ABB2` | Synopses, subtitles, secondary actions |
| Muted Text | `--color-text-muted` | `#8C919B` | Metadata lines ensuring >=4.5:1 AA contrast on `#141619`/`#25282D` |
| Hairline Border | `--color-border-hairline` | `rgba(255, 255, 255, 0.09)` | Structural separation |
| Glass Border | `--color-border-glass` | `rgba(255, 255, 255, 0.15)` | Translucent floating surface rims |
| Glass Highlight | `--color-glass-highlight` | `rgba(255, 255, 255, 0.22)` | Top specular inset edge highlight |
| Success / Warning / Error | `--color-success` / `warning` / `error` | `#32C48D` / `#E8B65B` / `#F16A70` | Watched status, ratings, errors |

## 2. Unified Typography Scale
- **Font Families (`src/app/layout.tsx` & `globals.css`):**
  - Primary Sans: Variable `Inter` (`--font-inter`) via `next/font/google` with full weight spectrum + optical metrics (`antialiased` applied at root `<html>`).
  - Monospace (`--font-mono`): `JetBrains Mono` (`--font-jetbrains-mono`) bound across `kbd`, `code`, Quick Connect verification codes, and shortcut badges.
  - Native controls inherit `font-family: inherit` cleanly inside `@layer base`.
- **Semantic Fluid Scale Classes:**
  - `.obsidian-type-hero`: `clamp(2.125rem, 1.45rem + 2.4vw, 3.85rem)` (`700`, `1.05`, `-0.035em`)
  - `.obsidian-type-page`: `clamp(1.75rem, 1.35rem + 1.15vw, 2.5rem)` (`700`, `1.12`, `-0.03em`)
  - `.obsidian-type-section`: `clamp(1.125rem, 1.02rem + 0.35vw, 1.375rem)` (`600`, `1.24`, `-0.02em`)
  - `.obsidian-type-card`: `0.875rem` (`500`, `1.35`, `-0.01em`)
  - `.obsidian-type-meta`: `0.75rem` (`500`, `1.4`, `tabular-nums`)
- **Typographic Rules:** `text-wrap: balance` on headings, `text-wrap: pretty` on synopses (`max-w-[65ch]`), `tabular-nums` on durations/years/counts/clocks, `scrollbar-gutter: stable` on `html` to prevent horizontal layout jumps when modals open, and `text-base sm:text-sm` (`16px` mobile) on form inputs.

## 3. Liquid Glass Surface System & Overlays (`src/components/obsidian/liquid-glass.tsx`)
Three GPU-composited surface tiers plus top specular bevels keep rendering locked at 60 FPS across scrolled headers, carousels, and Radix overlays:
1. **`subtle` (`.obsidian-glass-subtle`):** `14px` blur, lightweight translucent charcoal (`rgba(20, 22, 25, 0.66)`), crisp hairline rim — used for utility buttons, status pills, settings panels.
2. **`medium` (`.obsidian-glass-medium`):** `22px` blur, vertical specular wash, layered inset rim highlight — used for floating nav at rest, glass action buttons, top player bar.
3. **`prominent` (`.obsidian-glass-prominent`):** `30px` blur, elevated specular bevel (`1px` top light catch), `ring-1 ring-white/10` — used for scrolled floating nav, `/login` Apple TV card, mobile dock, bottom player HUD, Up Next card, and animated Radix DropdownMenu / Popover / Select / Dialog / Sheet overlays (`.obsidian-anim-popover`, `.obsidian-anim-dialog`, `.obsidian-anim-sheet-*` with `collisionPadding={16}`).
- **Solid Dark Fallback (`html[data-obsidian-glass="reduced"]`):** Switches all glass tiers cleanly to opaque `#141619` (`0.96`) with zero backdrop blur for user accessibility/performance choice.

## 4. Motion, Media Presentation & WCAG 2.2 AA Compliance
- **SSR & Reduced-Motion Safety:** CSS route transitions (`.obsidian-page-enter`), `BlurFade`, `LoginPage`, and `ContextualIconSwap` keep SSR and client trees structurally identical with zero React 19 hydration mismatches under OS `prefers-reduced-motion: reduce`.
- **GSAP Cinematic Hero & Atmospheric Login:** `HeroBillboard` uses `useGSAP` + `ScrollTrigger` for subtle desktop backdrop parallax + crisp staggered reveal (`280ms` duration, disabled automatically under `reducedMotion`); `LoginPage` animates subtle background studio light cones with `gsap.matchMedia()`.
- **Flicker-Free Imagery & Card Protection:** `JellyfinImage` caches loaded URLs in memory (`loadedImageUrlCache`) and inspects `imgRef.current.complete` so revisited posters render instantaneously without blanking; `.obsidian-img-outline` applies a subtle `1px` inset edge outline (`oklch(1 0 0 / 0.1)`).
- **Accessibility & TV Navigation:** `HeroBillboard` includes a WCAG 2.2.2 Pause/Play rotation toggle, `FloatingNav` respects safe-area insets across `320px` mobile to `2560px` ultrawide viewports, `MediaCarousel` synchronizes keyboard focus with Embla scroll positions, and `MediaCard` provides a visible `ring-2 ring-accent` 10-foot focus halo.

## 5. Full-Bleed Cinema Video Player (`src/components/player/` & `globals.css`)
- **Viewport & Fullscreen Geometry:** Mounting `VideoPlayer` activates `html[data-obsidian-player="active"]` (`scrollbar-gutter: auto; overflow: hidden`) so the stage spans the exact `100dvh × 100dvw` viewport (and `100vw × 100vh` inside `.obsidian-player-root:fullscreen`) across phones, tablets, desktops, and ultrawides without scrollbar gaps or clipping, while HUD bars honor `env(safe-area-inset-*)` notch/home-bar padding.
- **Aspect Modes:** Preserves natural proportions by default (`Fit / Original` `object-contain`), with one-click or `z`-key cycling into `Fill Screen` (`object-cover`) and ultrawide `Cinema Zoom` (`object-cover scale-[1.14]`).
- **HUD Scrims, Timeline & Styled Subtitles:** Top and bottom Liquid Glass docks sit over gradient scrims with mouse hover persistence (`hudHovered`), `PlayerTimeline` renders buffered ranges, segment highlights, chapter ticks, and a scrub-preview thumbnail popover, `PlayerTracksMenu` / `PlayerSettingsMenu` float cleanly above the dock (`sideOffset={74}`) inside the active fullscreen portal (`container={portalHost}`), and WebVTT captions bind `video.obsidian-video::cue` to `--obsidian-cue-size`, `--obsidian-cue-bg`, and `--obsidian-cue-shadow`.

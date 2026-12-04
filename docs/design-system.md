# Design System

Reel pairs dark cinematic restraint with GPU-composited **Liquid Glass** surfaces, keeping video artwork and typography at center stage.

## Color System (`packages/obsidian-web/src/app/globals.css`)

| Token | Hex / Value | Role |
| --- | --- | --- |
| `--color-canvas` | `#08090B` | Primary dark background stage so media art carries color |
| `--color-surface` | `#141619` | Cards, panels, settings rows, input containers |
| `--color-elevated` | `#25282D` | Active nav indicators, selected chips, raised menus |
| `--color-accent` | `#00A8E1` | Primary CTAs, progress rails, focus rings, speaker accent bar |
| `--color-accent-hover` | `#1FB8EC` | Interactive hover accent state |
| `--color-accent-ink` | `#08090B` | High-contrast ink paired on solid `#00A8E1` buttons |
| `--color-text-primary` | `#F5F6F7` | Titles, primary copy, Reel Signature caption ink |
| `--color-text-secondary` | `#A8ABB2` | Synopses, subtitles, secondary actions |
| `--color-text-muted` | `#8C919B` | Metadata lines tuned to meet WCAG AA contrast on dark surfaces |
| `--color-success` / `warning` / `error` | `#32C48D` / `#E8B65B` / `#F16A70` | Status feedback, badges, and alerts |

## Typography (`app/layout.tsx` & `globals.css`)

Loaded via `next/font/google` cleanly with zero font-synthesis artifacts:

- **Interface Sans (`--font-inter`):** `Inter` (`latin`, `latin-ext`) for UI hierarchy and fluid headings (`.obsidian-type-hero`, `.obsidian-type-page`, `.obsidian-type-section`).
- **Caption Sans (`--font-reel-captions` / `--font-captions`):** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`; `latin`, `latin-ext`) specifically selected for **Reel Captions**, featuring open apertures, balanced wrapping (`text-wrap: balance`), `1.38` line height, and crisp Central European diacritics (`Č, Š, Ž`).
- **Monospace (`--font-mono`):** `JetBrains Mono` for Quick Connect codes, keyboard shortcuts, commit SHAs, and numeric readouts (`tabular-nums`).

## Liquid Glass Surface Tiers (`liquid-glass.tsx`)

| Tier | Class / Purpose | Fidelity Scaling |
| --- | --- | --- |
| **Subtle** | `.obsidian-glass-subtle` — Utility pills, inline panels, secondary triggers | Scales down to solid `#141619` under `reduced` mode |
| **Medium** | `.obsidian-glass-medium` — Top navigation, player header bar, touch triggers | Balanced `backdrop-filter` blur + hairline specular edge |
| **Prominent** | `.obsidian-glass-prominent` — Scrolled nav, Login stage, Bottom HUD dock, Popovers | Top `1px` specular bevel + `ring-1` rim |

Users can switch glass fidelity between **High**, **Standard**, and **Reduced (Solid Dark)** per device in **Settings → General**.

## Reel Captions Visual Presets

| Preset | Default Ink | Backdrop Veil | Signature Treatment |
| --- | --- | --- | --- |
| **Reel Signature** (default) | Soft White (`#F5F6F7`) | `42%` obsidian blur veil | Subtle two-stage shadow + `#00A8E1` speaker marker bar |
| **Classic Cinema** | Warm Cream (`#F4EDE0`) | `0%` open frame | High-definition sculpted contact & ambient text shadows |
| **Minimal** | Soft White (`#F5F6F7`) | `0%` open frame | Weightless typography at `95%` scale |
| **High Contrast** | Pure White (`#FFFFFF`) | `88%` dense scrim | Semibold `600` weight + maximum bright-scene separation |

## Motion & Accessibility

- **Infinite Reel Signature Loader (`components/brand/reel-loader.tsx`):** Geometric dual-spool $C^1$-continuous tape loop supporting `fullscreen`, `compact`, `button`, and `buffering` variants.
- **Reduced Motion:** Honors both OS `(prefers-reduced-motion: reduce)` and Reel's in-app **Reduce animations** toggle (`html[data-reel-reduce-motion="true"]`), disabling continuous rotor/halo animations and GSAP motion paths while preserving subtle opacity fades.
- **High Contrast & Forced Colors:** `@media (forced-colors: active)` and `prefers-contrast: more` elevate caption plates, controls, switches, sliders, and focus outlines to system colors cleanly.

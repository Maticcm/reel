# Reel component system audit

Audit date: 22 November 2026. Active application: `packages/obsidian-web` (Next.js 16, React 19, Tailwind CSS v4, Radix UI, Motion). The Vue frontend and ui-toolkit are legacy applications; their controls are not loaded by Reel.

## Inventory and original problems

[REEL_COMPONENT_INVENTORY.md](REEL_COMPONENT_INVENTORY.md) records every static interactive JSX usage with source locations. Regenerate with `node packages/obsidian-web/scripts/inventory-controls.mjs`. Mapped controls retain their original data bindings and handlers.

The repository already had Radix-based primitives, CVA button variants, Tailwind v4 `@theme inline`, three Liquid Glass tiers, and a persistent audio engine. The overhaul extends those APIs rather than installing a second component framework.

Problems found and addressed:

- Buttons and icons repeated their geometry, disabled behavior and press styling throughout authentication, browsing, search, music, ORBIT and playback. Loading affordances changed labels or icon widths.
- Menus shared z-index 50 with dialogs; available viewport dimensions were not consistently enforced. Selects lacked dedicated scroll controls. Ad hoc music overlays lacked modal semantics, scroll locking, focus trapping and restoration.
- The music mini-player seek rail was a clickable 2px div. Expanded music progress advertised a slider but lacked keyboard and drag behavior. Native music volume sliders did not match the video player.
- The shared slider rendered one thumb even with multiple values. Video scrubbing did not focus on pointer input and treated canceled pointer coordinates as a seek.
- Callback segments advertised tabs without associated panels or arrow-key selection. Carousel indicators advertised tabs without panels. Season selections drew checkbox pictures inside buttons.
- Remote preference failures were swallowed. Rapid saves could arrive out of order. ORBIT settings lacked optimistic feedback, rollback and handled errors. ORBIT onboarding save failures escaped without feedback.
- A three-keyframe spring animation crashed the app when a bookmark became active. The splash logo rendered different initial styles under reduced motion during hydration. A dangling login stage ref also broke rendering during verification.
- Touch controls could be 28px; poster quick actions depended on hover. Error borders and autofill styling were inconsistent.
- The route template animated every navigation, contrary to the seamless-navigation requirement.

## Design contract

The existing canvas `#08090B`, surface `#141619`, elevated `#25282D`, accent `#00A8E1`, primary text `#F5F6F7`, and secondary text `#A8ABB2` are preserved.

`src/app/globals.css` owns control height (36/44/48px), radii, icon size, spacing, border, shadow, focus, pressed/hover surfaces, disabled treatment, semantic error/success colors, overlay layers and motion tokens. Buttons consume the height tokens. Fields and unselected selection controls use `#616875` borders: 3.23:1 against `#141619`. Secondary text is 7.88:1 and placeholder text is 5.73:1 against that surface; the accent focus color is 6.64:1. These values concern the specified solid surfaces, not every composited backdrop.

Press feedback is immediate with an 80ms settling duration. Hover is 150ms, menus/switches 180ms and dialogs 220ms. Springs use stiffness 420 and damping 32. Reduced motion (OS or the app preference) suppresses control transforms and animations. Forced-colors rules preserve control boundaries and focus. Glass remains on cinematic chrome and explicit glass buttons; reading and menu surfaces are nearly opaque for legibility.

Layer tokens: dialog 60, popover/select/menu 70, tooltip 80, toast 90. Portals retain Radix collision avoidance, available-height limits, focus management and dismissal. Player popovers retain their fullscreen portal container.

## Shared library and integration

| Area | Result |
| --- | --- |
| Buttons | Existing `Button` supports primary, secondary, glass, ghost, destructive, icon, playback, floating and compositional bare variants; sizes, native disabled behavior, guarded disabled links, pointer/keyboard focus and geometry-preserving loading. All app actions use it. Bare/custom preserves artwork, list rows and media-specific geometry while sharing the behavior contract. |
| Inputs | Shared dark/autofill treatment, invalid borders, focus, disabled state and touch font size; login errors reference their announcement; password visibility retains labels and autocomplete. Added reusable `Textarea`. |
| Selection | Radix checkbox with checked/mixed/unchecked states; radio group; refined switch; segmented settings use Radix RadioGroup with roving focus and arrow selection. Seerr season selections and library refine filters use real checkboxes. |
| Selects/pickers | Portal select with collision limits, selected states, long-list scroll controls and touch-sized options. Searchable combobox supplies filtering, active-descendant keyboard navigation, disabled options, empty feedback and focus restoration; library genre filtering uses it. Existing profile, track, subtitle, aspect and speed selections retain state bindings and expose selected states. |
| Sliders | Multiple accessible thumbs, orientation support, 44px interaction area, precise updates without interpolating the value. All music seek/volume controls use the same Radix slider. Video retains its buffered/played/unplayed timeline and chapter previews. |
| Overlays | Refined dialog, sheet, popover, tooltip and dropdown menu; added Radix alert dialog for sign-out/history confirmations. Now Playing and the queue use shared modal primitives. Explicit focus capture handles programmatic dialogs and Safari's clicked-button focus behavior. |
| Feedback | Existing toast system uses shared buttons/layering, persistent error defaults, stable live regions and safe-area positioning. Onboarding and preference failures have visible feedback. |
| Navigation | Route template has no entrance/fade/slide. Persistent audio engine remains in Providers. Component changes preserve Next links, queries, stores, backend calls and fullscreen hosts. |
| Mobile | 44px coarse-pointer targets, safe-area sheets/toasts, bounded menus, touch-visible poster actions and native input keyboards. |

The audit found no application date picker, time picker, color picker, context menu or custom calendar to migrate. Those were not invented. The existing administrator interface is Seerr configuration within Settings; Reel has no separate admin-dashboard route.

## Persistence and error handling

Preference edits remain immediate. Supported server saves are serialized; failures restore only fields still owned by the failed operation, to the last saved values. Newer unrelated edits survive. A session version prevents queued work from being applied after profile changes. If display-preference sync is unsupported, local persistence remains available and a notification states its scope. Reset success feedback is only shown after a successful reset.

ORBIT preference mutations cancel conflicting reads, update the query cache, disable concurrent edits, restore the old cache on failure, announce the error, then revalidate. Seerr season request and existing request payloads are unchanged. No live content, requests or administrative settings were changed during the live-account check.

## Showcase and reproducible checks

Development route: `/dev/components`. It demonstrates working variants/sizes, loading, disabled/mixed/error states, searchable and long-list selections, multi-thumb sliders, media timelines, nested dialogs/selects, bottom sheets, confirmation focus, toasts and actual tab panels. Its server entry checks `NODE_ENV` before dynamically importing the showcase and calls `notFound()` in production.

Commands (from repository root, with a development server running):

```powershell
pnpm --filter @obsidian/web check:types
pnpm --filter @obsidian/web lint
pnpm --filter @obsidian/web test
$env:OBSIDIAN_E2E_URL='http://localhost:3102'
pnpm --filter @obsidian/web exec playwright test --config=playwright.controls.config.ts
pnpm --filter @obsidian/web exec playwright test e2e/obsidian.spec.ts e2e/music.spec.ts e2e/orbit.spec.ts e2e/seerr.spec.ts
$env:REEL_LIVE_SERVER_URL='https://your-jellyfin-server.example'
pnpm --filter @obsidian/web exec playwright test e2e/reel-live.spec.ts
pnpm --filter @obsidian/web build
```

The opt-in live test uses the supplied `test` profile for sign-in, browsing, opening/dismissing controls and responsive inspection. Live mutations, playback reporting, requests, deletion and administration are excluded. Other integration tests use route fixtures or ephemeral mock servers.

Browser dependencies: `pnpm --filter @obsidian/web exec playwright install chromium firefox webkit`. Nine engine-specific screenshot baselines live beside `e2e/reel-components.spec.ts`. Review intentional changes before regenerating them. Axe-core is a pinned development dependency. The component suite records console errors from navigation onward and fails on them.

## Verification results

| Check | Result |
| --- | --- |
| TypeScript | Passed (`check:types`) |
| ESLint | Passed, no warnings |
| Vitest | 40 tests passed in 16 files |
| Component browser suite | 31 passed across Chromium, Firefox and WebKit; two CDP-specific touch checks intentionally skipped outside Chromium |
| Visual regression | Nine baseline comparisons passed: three viewport sizes per engine |
| Axe accessibility | Zero A/AA violations in the showcase on all three engines |
| Browser console | Component suite passed with errors recorded from page navigation onward |
| Integration/browser flows | Six passed: music persistence/playlists, runtime configuration, full app/viewports/player, ORBIT multi-user isolation, live test-account browsing, and Seerr admin/requests |
| Production build | Passed; built server returned HTTP 404 for `/dev/components`, with no showcase markup or heading in the response |
| Design detector | No findings (`[]`) for the shared control library, showcase and global styles |
| Source inventory | 336 static usages; regenerated after integration |
| Patch whitespace | `git diff --check` passed |

The full app flow checks desktop, tablet, mobile, landscape, reduced motion, 320px overflow, fullscreen player sizing and menu bounds. Cross-browser controls additionally cover repeated dismissal, typeahead, nested focus restoration, disabled/mixed states, loading geometry, radio keys, real tab panels and seek/range values. Chromium touch injection verifies actual touch dragging and tap controls. Unit tests cover failed saves, rapid same-field and independent-field edits, local-only persistence and canceled seeking.

During verification, a concurrent image optimization changed default image output to WebP at quality 82. Its deterministic URL test was reconciled with that existing change; the image implementation was preserved.

## Remaining limits

Browser automation covers Chromium, Firefox and Playwright WebKit, portrait/landscape and Chromium touch injection; it does not certify physical iPhone/Android hardware, VoiceOver/NVDA or installed-PWA OS behavior. Automated axe checks cover the showcase and do not establish a whole-application WCAG conformance claim. Live account checks verify browsing and control presentation, not every server codec, subtitle format or permission policy. Error rollback is tested through mocks instead of deliberately interrupting the user's production Jellyfin server.

The existing build may emit the repository's metadataBase warning and Node's experimental SQLite notice. They are separate from control behavior. Existing artwork, branding work and ambient visuals were preserved, with only the logo's hydration-unsafe entrance/loop removed. Large decorated page compositions were not replaced.

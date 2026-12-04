# Reel navigation verification

## What changed

Reel already used the App Router and retained the outgoing page for some data-bound routes. The navigation shell still reacted to the requested URL before the destination rendered. Entering Cinema removed the navigation, ambient backdrop and mini-player from the tree. Scroll restoration keyed off the pathname and could run while the old page was still visible. Authentication redirects were issued by individual pages and account actions, and the player treated any browser history as a Reel history entry.

- **Committed route.** The App Router’s existing persistent layout and Suspense boundary now coordinate with a separate rendered-route signal. Chrome, active navigation, and history restoration follow the committed content. The last revealed page remains interactive while the destination’s essential requests settle. Short opacity changes acknowledge browsing transitions. Detail pages add a small vertical lift. In-page filters, browser query changes, reduced motion, and the established sign-in reveal each follow their own behavior.
- **Persistent shell and cinema.** Navigation, ambience, and the mini-player retain their DOM identity when entering Cinema. They become hidden and inert while the player owns the viewport. The player reuses cached title artwork during initial stream preparation where available and only goes Back when it was entered from an in-app route. A direct player visit exits to the title within Reel.
- **Authentication and recovery.** One boundary owns protected-route redirects and removes protected content as soon as the session is lost. A protected deep link can resume after sign-in with its query and fragment. Account actions no longer issue competing redirects. A themed retry view and missing-page view keep the shell’s visual context.
- **History and prefetch.** Scroll positions are recorded against a rendered pathname and query. History restores scroll when that destination commits. Click or focus prefetch uses account-scoped cooldowns, honors constrained connections, and retries speculation that missed the concurrency budget. Slow-route feedback follows actual essential preparation.

This uses Next.js client routing, React Suspense, and small Web Animations API effects on the route surface. React’s View Transition integration was considered. Reel keeps full-screen screenshots and experimental router integration out of its navigation path so the persistent chrome, existing overlays, and input handling remain independent. [React View Transition](https://react.dev/reference/react/ViewTransition), [Next.js integration notes](https://nextjs.org/blog/next-15-2)

## Files and components

| Area | Main source paths under `packages/obsidian-web/src` |
| --- | --- |
| Route preparation, feedback, and history | `components/navigation/route-ready.tsx`, `components/navigation/navigation-runtime.tsx`, `lib/navigation/prefetch.ts`, `lib/navigation/route-location.ts`, `store/nav-state-store.ts` |
| Persistent chrome and player handoff | `components/providers.tsx`, `components/layout/floating-nav.tsx`, `components/player/video-player.tsx` |
| Sign-in, profile changes, settings history | `app/login/page.tsx`, `app/settings/page.tsx`, `components/auth/auth-guard.tsx`, account, integrations, and personalization settings components |
| Error and missing-page views | `app/error.tsx`, `app/not-found.tsx`, `components/navigation/route-message.tsx` |

## Browser checks

Coverage includes initial startup, password and Quick Connect flows, protected deep links, expired sessions, Home and library navigation, search, settings and profile changes, title details, navigation into and out of Cinema, active music across routes, error and retry, browser history, reloads, reduced motion, and overlapping slow and fast navigations. Existing hover, button, card, modal, and Liquid Glass animations remain part of the regression suite.

Two instrumented Chromium runs at 1,440 px and 390 px sampled a detail-to-catalog navigation with the first catalog response held. Both saw the outgoing detail route followed by the destination and recorded zero blank frames. Browser screenshots were inspected at both sizes. These local fixture runs test continuity and do not establish a frame-rate guarantee on every device.

## Remaining limits

- A manual refresh or a deployment update still creates a new document. The shared canvas and themed startup keep those paths consistent, and a fresh media stream can still need buffering.
- History restoration uses positions recorded in the current document. Separate visits with the same pathname and query share a position, and earlier document entries use browser behavior.
- Fixture tests covered the auth and catalog flows. Opt-in checks against a live Jellyfin instance and TV hardware require that environment.

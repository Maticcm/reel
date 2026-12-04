# Getting Started

This guide covers setting up Reel locally for development, testing, and production verification.

## Prerequisites

| Dependency | Required Version | Reason |
| --- | --- | --- |
| **Node.js** | `>= 24.11.0 < 25.0.0` | Required for built-in `node:sqlite` (`DatabaseSync`) used by ORBIT. |
| **pnpm** | `12.15.0` | Workspace package manager (`corepack enable`). |
| **Jellyfin Server** | `10.9+` (recommended) | Connected dynamically at runtime — never hardcoded into source. |

## Local Setup

```bash
corepack enable
pnpm install
```

Copy `.env.example` to `.env` in the repository root or `packages/obsidian-web/` if you want pre-configured runtime defaults:

```bash
cp .env.example .env
```

Start the development server on `http://localhost:3000`:

```bash
pnpm dev
```

To point your local session at a remote Jellyfin server during development:

**Bash:**
```bash
REEL_DEFAULT_SERVER_URLS=https://jellyfin.example.com pnpm dev
```

**PowerShell:**
```powershell
$env:REEL_DEFAULT_SERVER_URLS = "https://jellyfin.example.com"
pnpm dev
```

You can verify active server discovery at `GET http://localhost:3000/api/runtime-config`.

## Workspace Scripts

All root scripts delegate cleanly to `packages/obsidian-web`:

| Script | Action |
| --- | --- |
| `pnpm dev` | Starts Next.js 16 dev server on port `3000`. |
| `pnpm build` | Builds the Next.js standalone bundle (`packages/obsidian-web/.next`). |
| `pnpm build:worker` | Compiles `tsconfig.worker.json` into `packages/obsidian-web/dist-worker/`. |
| `pnpm orbit:worker` | Runs the compiled ORBIT background maintenance daemon. |
| `pnpm start` | Serves the production Next.js build on port `3000`. |
| `pnpm check:types` | Runs TypeScript (`tsc --noEmit`). |
| `pnpm lint` | Runs ESLint across all workspace source and test files. |
| `pnpm test` | Runs the Vitest unit and React Testing Library suite. |
| `pnpm test:e2e` | Runs Playwright end-to-end tests (`packages/obsidian-web/e2e/`). |

## Running Tests

### Unit & Component Suite (Vitest)

```bash
pnpm test
```

### End-to-End Suites (Playwright)

With the dev server running on port `3000` (or `OBSIDIAN_E2E_URL` set):

```bash
# Default Playwright suite
pnpm test:e2e

# Cinema player & Reel Captions visual suite
pnpm --filter @obsidian/web exec playwright test e2e/reel-captions.spec.ts
```

> **Note:** Several suites (`playwright.media.config.ts`, `reel-captions.spec.ts`) run against deterministic local H.264/AAC & subtitle fixtures so they do not require a live Jellyfin server.

The default browser run uses fixtures and skips the live Jellyfin scenarios. To run the live scenarios, set `REEL_LIVE_SERVER_URL` for Playwright and configure the running Reel app's `REEL_DEFAULT_SERVER_URLS` to point to that same dedicated Jellyfin test server. Set `OBSIDIAN_TEST_USER` and `OBSIDIAN_TEST_PASS` for suites that accept configurable credentials. The live settings audit changes preferences on the test account.

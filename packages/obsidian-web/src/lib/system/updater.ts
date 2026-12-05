import { execFile as execFileCb, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  ReelBuildInfo,
  RemoteCommitInfo,
  RemoteReleaseInfo,
  SystemUpdateStatusResponse,
  UpdateJobSnapshot,
  UpdateMode
} from './update-types';

const execFileAsync = promisify(execFileCb);

const DEFAULT_REPO = 'Maticcm/reel';
const DEFAULT_BRANCH = 'main';
const CHECK_CACHE_TTL_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_LOG_LINES = 80;

export class UpdaterConflictError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'UpdaterConflictError';
  }
}

export class UpdaterConfigError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'UpdaterConfigError';
  }
}

interface InternalUpdaterState {
  cachedCheck: {
    key: string;
    expiresAt: number;
    value: Omit<SystemUpdateStatusResponse, 'job'>;
  } | null;
  cachedGitSha: string | null;
  job: UpdateJobSnapshot;
}

const UPDATER_STATE_SYMBOL = Symbol.for('reel.systemUpdaterState');

function getGlobalState(): InternalUpdaterState {
  const host = globalThis as typeof globalThis & {
    [UPDATER_STATE_SYMBOL]?: InternalUpdaterState;
  };

  if (!host[UPDATER_STATE_SYMBOL]) {
    host[UPDATER_STATE_SYMBOL] = {
      cachedCheck: null,
      cachedGitSha: null,
      job: {
        id: null,
        state: 'idle',
        mode: 'manual',
        startedAt: null,
        finishedAt: null,
        targetVersion: null,
        targetSha: null,
        message: null,
        error: null,
        logs: []
      }
    };
  }
  return host[UPDATER_STATE_SYMBOL];
}

export function resetUpdaterStateForTests(): void {
  const state = getGlobalState();
  state.cachedCheck = null;
  state.cachedGitSha = null;
  state.job = {
    id: null,
    state: 'idle',
    mode: 'manual',
    startedAt: null,
    finishedAt: null,
    targetVersion: null,
    targetSha: null,
    message: null,
    error: null,
    logs: []
  };
}

function appendJobLog(line: string): void {
  const state = getGlobalState();
  const stamped = `[${new Date().toISOString().slice(11, 19)}] ${line}`;
  state.job.logs = [...state.job.logs.slice(-(MAX_LOG_LINES - 1)), stamped];
}

function normalizeRepoSlug(raw?: string): string {
  const candidate = raw?.trim() || DEFAULT_REPO;
  return /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(candidate) ? candidate : DEFAULT_REPO;
}

function normalizeBranchName(raw?: string): string {
  const candidate = raw?.trim() || DEFAULT_BRANCH;
  return /^[A-Za-z0-9._/-]+$/.test(candidate) ? candidate : DEFAULT_BRANCH;
}

function findWorkspaceRoot(): string | null {
  const cwd = process.cwd();
  const candidates = [
    cwd,
    path.resolve(/*turbopackIgnore: true*/ cwd, '..'),
    path.resolve(/*turbopackIgnore: true*/ cwd, '..', '..')
  ];
  for (const dir of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, '.git'))) {
      return dir;
    }
  }
  return null;
}

function readPackageVersion(): string {
  const cwd = process.cwd();
  const candidates = [
    path.join(/*turbopackIgnore: true*/ cwd, 'package.json'),
    path.join(/*turbopackIgnore: true*/ cwd, 'packages', 'obsidian-web', 'package.json'),
    path.resolve(/*turbopackIgnore: true*/ cwd, '..', '..', 'packages', 'obsidian-web', 'package.json')
  ];

  for (const file of candidates) {
    try {
      if (!fs.existsSync(/*turbopackIgnore: true*/ file)) continue;
      const parsed = JSON.parse(
        fs.readFileSync(/*turbopackIgnore: true*/ file, 'utf8')
      ) as {
        name?: string;
        version?: string;
      };
      if (parsed.version && (!parsed.name || parsed.name === '@obsidian/web' || parsed.name === 'reel')) {
        return parsed.version;
      }
    } catch {
      // Try next candidate.
    }
  }
  return '1.0.0';
}

function readLocalGitSha(): string {
  const envSha = process.env.REEL_BUILD_SHA?.trim();
  if (envSha && envSha !== 'unknown' && /^[0-9a-f]{7,40}$/i.test(envSha)) {
    return envSha;
  }

  const state = getGlobalState();
  if (state.cachedGitSha) {
    return state.cachedGitSha;
  }

  const root = findWorkspaceRoot();
  if (!root) return 'unknown';

  try {
    const out = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 3_000,
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    if (/^[0-9a-f]{7,40}$/i.test(out)) {
      state.cachedGitSha = out;
      return out;
    }
  } catch {
    // Git CLI may be absent in container runners.
  }

  return 'unknown';
}

function parseWebhookUrl(): URL | null {
  const raw = process.env.REEL_UPDATE_WEBHOOK_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getUpdateMode(): UpdateMode {
  if (parseWebhookUrl()) return 'webhook';
  if (process.env.REEL_ENABLE_SELF_UPDATE === 'true' && findWorkspaceRoot()) {
    return 'git-local';
  }
  return 'manual';
}

export function getBuildInfo(): ReelBuildInfo {
  const commitSha = readLocalGitSha();
  return {
    version: readPackageVersion(),
    commitSha,
    shortSha: commitSha === 'unknown' ? 'unknown' : commitSha.slice(0, 7),
    buildTime: process.env.REEL_BUILD_TIME?.trim() || null,
    repo: normalizeRepoSlug(process.env.REEL_UPDATE_REPO),
    branch: normalizeBranchName(process.env.REEL_UPDATE_BRANCH)
  };
}

function normalizeSemver(raw: string): [number, number, number] | null {
  const clean = raw.trim().replace(/^v/i, '').split('-')[0] ?? '';
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  return [parts[0]!, parts[1]!, parts[2]!];
}

export function isNewerSemver(candidate: string, current: string): boolean {
  const a = normalizeSemver(candidate);
  const b = normalizeSemver(current);
  if (!a || !b) return false;
  if (a[0] !== b[0]) return a[0] > b[0];
  if (a[1] !== b[1]) return a[1] > b[1];
  return a[2] > b[2];
}

function buildGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Reel-Updater/1.0'
  };
  const token = process.env.REEL_GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function checkForUpdates(options?: {
  force?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<SystemUpdateStatusResponse> {
  const state = getGlobalState();
  const build = getBuildInfo();
  const mode = getUpdateMode();
  const cacheKey = `${build.repo}@${build.branch}:${build.commitSha}:${mode}`;

  if (
    !options?.force &&
    state.cachedCheck &&
    state.cachedCheck.key === cacheKey &&
    state.cachedCheck.expiresAt > Date.now()
  ) {
    return {
      ...state.cachedCheck.value,
      job: { ...state.job, logs: [...state.job.logs] }
    };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const headers = buildGitHubHeaders();

  let latestRelease: RemoteReleaseInfo | null = null;
  let recentCommits: RemoteCommitInfo[] = [];
  let checkError: string | null = null;

  try {
    const [releaseRes, commitsRes] = await Promise.all([
      fetchFn(`https://api.github.com/repos/${build.repo}/releases/latest`, {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        cache: 'no-store'
      }).catch(() => null),
      fetchFn(
        `https://api.github.com/repos/${build.repo}/commits?sha=${encodeURIComponent(build.branch)}&per_page=5`,
        {
          headers,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          cache: 'no-store'
        }
      )
    ]);

    if (releaseRes && releaseRes.ok) {
      const rel = (await releaseRes.json()) as {
        tag_name?: string;
        name?: string;
        body?: string;
        published_at?: string;
        html_url?: string;
      };
      if (rel.tag_name) {
        latestRelease = {
          tagName: rel.tag_name,
          version: rel.tag_name.replace(/^v/i, ''),
          name: rel.name || rel.tag_name,
          body: (rel.body || '').trim().slice(0, 1600),
          publishedAt: rel.published_at ?? null,
          url: rel.html_url || `https://github.com/${build.repo}/releases/tag/${rel.tag_name}`
        };
      }
    }

    if (commitsRes.ok) {
      const rawCommits = (await commitsRes.json()) as Array<{
        sha?: string;
        html_url?: string;
        commit?: {
          message?: string;
          author?: { name?: string; date?: string };
        };
      }>;
      recentCommits = rawCommits
        .filter((c) => typeof c.sha === 'string' && c.sha.length >= 7)
        .map((c) => {
          const sha = c.sha!;
          const rawMsg = c.commit?.message ?? '';
          const subject = rawMsg.split('\n')[0]?.trim() || 'Commit';
          return {
            sha,
            shortSha: sha.slice(0, 7),
            message: subject.slice(0, 160),
            authorName: c.commit?.author?.name || 'Maintainer',
            date: c.commit?.author?.date ?? null,
            url: c.html_url || `https://github.com/${build.repo}/commit/${sha}`
          };
        });
    } else {
      checkError = `GitHub API returned HTTP ${commitsRes.status}.`;
    }
  } catch (err) {
    checkError = err instanceof Error ? err.message : 'Unable to reach GitHub update API.';
  }

  const latestCommit = recentCommits[0] ?? null;
  const newerRelease = latestRelease ? isNewerSemver(latestRelease.version, build.version) : false;
  const newerCommit = Boolean(
    latestCommit &&
      build.commitSha !== 'unknown' &&
      !latestCommit.sha.toLowerCase().startsWith(build.commitSha.toLowerCase()) &&
      !build.commitSha.toLowerCase().startsWith(latestCommit.sha.toLowerCase())
  );

  const updateAvailable = newerRelease || newerCommit;

  const baseResult: Omit<SystemUpdateStatusResponse, 'job'> = {
    checkedAt: new Date().toISOString(),
    mode,
    canTriggerUpdate: mode !== 'manual',
    updateAvailable,
    build,
    latestRelease,
    latestCommit,
    recentCommits,
    checkError,
    manualCommands: {
      dockerCompose: `git pull --ff-only origin ${build.branch} && REEL_BUILD_SHA=$(git rev-parse HEAD) docker compose -f packaging/docker/obsidian/docker-compose.obsidian.yml up -d --build`,
      hostGit: `git fetch origin ${build.branch} && git pull --ff-only origin ${build.branch} && pnpm install --frozen-lockfile && pnpm run build && pnpm run build:worker`
    }
  };

  if (!checkError) {
    state.cachedCheck = {
      key: cacheKey,
      expiresAt: Date.now() + CHECK_CACHE_TTL_MS,
      value: baseResult
    };
  }

  return {
    ...baseResult,
    job: { ...state.job, logs: [...state.job.logs] }
  };
}

export async function triggerSystemUpdate(options?: {
  fetchImpl?: typeof fetch;
  skipProcessExit?: boolean;
}): Promise<UpdateJobSnapshot> {
  const state = getGlobalState();
  const mode = getUpdateMode();

  if (mode === 'manual') {
    throw new UpdaterConfigError(
      'Automatic UI updates are not configured on this instance. Set REEL_UPDATE_WEBHOOK_URL or REEL_ENABLE_SELF_UPDATE=true.'
    );
  }

  if (
    state.job.state === 'triggering' ||
    state.job.state === 'updating' ||
    state.job.state === 'restarting'
  ) {
    throw new UpdaterConflictError('A Reel update is already in progress.');
  }

  const status = await checkForUpdates({ force: true, fetchImpl: options?.fetchImpl });
  const jobId = `upd-${Date.now().toString(36)}`;
  const startedAt = new Date().toISOString();

  state.job = {
    id: jobId,
    state: 'triggering',
    mode,
    startedAt,
    finishedAt: null,
    targetVersion: status.latestRelease?.version ?? status.build.version,
    targetSha: status.latestCommit?.shortSha ?? null,
    message: 'Starting Reel update…',
    error: null,
    logs: []
  };

  if (mode === 'webhook') {
    const webhookUrl = parseWebhookUrl();
    if (!webhookUrl) {
      state.job.state = 'failed';
      state.job.finishedAt = new Date().toISOString();
      state.job.error = 'REEL_UPDATE_WEBHOOK_URL is invalid.';
      return { ...state.job, logs: [...state.job.logs] };
    }

    const method = (process.env.REEL_UPDATE_WEBHOOK_METHOD?.trim() || 'POST').toUpperCase();
    const webhookToken = process.env.REEL_UPDATE_WEBHOOK_TOKEN?.trim();
    const fetchFn = options?.fetchImpl ?? fetch;

    appendJobLog(`Sending ${method} update trigger to ${webhookUrl.origin}${webhookUrl.pathname}`);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Reel-Update': 'true'
      };
      if (webhookToken) {
        headers.Authorization = `Bearer ${webhookToken}`;
      }

      const res = await fetchFn(webhookUrl.toString(), {
        method,
        redirect: 'error',
        headers,
        body:
          method === 'GET' || method === 'HEAD'
            ? undefined
            : JSON.stringify({
                source: 'reel-ui',
                repo: status.build.repo,
                branch: status.build.branch,
                currentVersion: status.build.version,
                currentSha: status.build.commitSha,
                targetSha: status.latestCommit?.sha ?? null
              }),
        signal: AbortSignal.timeout(15_000)
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(
          `Update webhook responded with HTTP ${res.status}${text ? `: ${text.slice(0, 140)}` : ''}`
        );
      }

      appendJobLog(`Webhook accepted (HTTP ${res.status}). Waiting for container rebuild/restart…`);
      state.job.state = 'restarting';
      state.job.message = 'Update triggered via webhook. Reel is rebuilding and restarting…';
      state.cachedCheck = null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to call update webhook.';
      state.job.state = 'failed';
      state.job.finishedAt = new Date().toISOString();
      state.job.error = msg;
      state.job.message = 'Webhook update trigger failed.';
      appendJobLog(`Error: ${msg}`);
    }

    return { ...state.job, logs: [...state.job.logs] };
  }

  // Host self-update mode (`git-local`)
  const workspaceRoot = findWorkspaceRoot();
  if (!workspaceRoot) {
    state.job.state = 'failed';
    state.job.finishedAt = new Date().toISOString();
    state.job.error = 'Git repository root not found for local self-update.';
    return { ...state.job, logs: [...state.job.logs] };
  }

  state.job.state = 'updating';
  state.job.message = `Pulling latest ${status.build.branch} and rebuilding Reel…`;

  const runPipeline = async () => {
    const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
    const steps: Array<{ cmd: string; args: string[]; label: string }> = [
      { cmd: 'git', args: ['fetch', 'origin', status.build.branch], label: 'Fetching origin' },
      {
        cmd: 'git',
        args: ['pull', '--ff-only', 'origin', status.build.branch],
        label: 'Fast-forwarding repository'
      },
      { cmd: pnpmCmd, args: ['install', '--frozen-lockfile'], label: 'Syncing dependencies' },
      { cmd: pnpmCmd, args: ['run', 'build'], label: 'Building Next.js application' },
      { cmd: pnpmCmd, args: ['run', 'build:worker'], label: 'Building ORBIT worker' }
    ];

    try {
      for (const step of steps) {
        state.job.message = `${step.label}…`;
        appendJobLog(step.label);
        await execFileAsync(step.cmd, step.args, {
          cwd: workspaceRoot,
          env: process.env,
          timeout: 10 * 60_000
        });
      }

      state.cachedGitSha = null;
      state.cachedCheck = null;
      state.job.state = 'restarting';
      state.job.finishedAt = new Date().toISOString();
      state.job.message = 'Build complete. Restarting Reel service…';
      appendJobLog('Build succeeded. Exiting process so supervisor restarts into new build.');

      if (!options?.skipProcessExit) {
        setTimeout(() => {
          process.exit(0);
        }, 1_500);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Self-update command failed.';
      state.job.state = 'failed';
      state.job.finishedAt = new Date().toISOString();
      state.job.error = msg.slice(0, 300);
      state.job.message = 'Self-update failed. Check logs and repository state.';
      appendJobLog(`Error: ${msg.slice(0, 240)}`);
    }
  };

  void runPipeline();
  return { ...state.job, logs: [...state.job.logs] };
}

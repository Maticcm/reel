'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GitBranch,
  RefreshCw,
  Terminal
} from 'lucide-react';
import { notify } from '@/components/obsidian/toast-provider';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  DialogFooter,
  DialogHeader
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  fetchSystemUpdateStatus,
  startServerRecoveryPolling,
  systemUpdateQueryKey,
  triggerSystemUpdateRequest
} from '@/lib/system/update-client';
import type { UpdateJobSnapshot } from '@/lib/system/update-types';
import { selectActiveServer, selectActiveSession, selectCanManageUpdates, useAuthStore } from '@/store/auth-store';
import {
  SettingsMetricTile,
  SettingsRow,
  SettingsSection,
  SettingsSkeletonRows,
  SettingsStatusBanner
} from './settings-primitives';

function formatRelativeDate(iso?: string | null): string {
  if (!iso) return 'Unknown date';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  const diffDays = Math.floor((Date.now() - date.getTime()) / (24 * 3600 * 1000));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function formatModeLabel(mode: 'webhook' | 'git-local' | 'manual'): string {
  if (mode === 'webhook') return 'Webhook';
  if (mode === 'git-local') return 'Self-Update';
  return 'Manual';
}

export function SystemUpdateSection() {
  const queryClient = useQueryClient();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const canManageUpdates = useAuthStore(selectCanManageUpdates);

  const [checkingForce, setCheckingForce] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [activeJob, setActiveJob] = useState<UpdateJobSnapshot | null>(null);
  const [recoveryAttempt, setRecoveryAttempt] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'docker' | 'host' | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const queryKey = useMemo(
    () => systemUpdateQueryKey(server?.url, session?.user.Id),
    [server?.url, session?.user.Id]
  );

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const updateQuery = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchSystemUpdateStatus(false, signal),
    enabled: canManageUpdates,
    staleTime: 5 * 60_000,
    retry: 0
  });

  const data = updateQuery.data;
  const effectiveJob = activeJob ?? data?.job;
  const jobRunning =
    effectiveJob?.state === 'triggering' ||
    effectiveJob?.state === 'updating' ||
    effectiveJob?.state === 'restarting';

  // Poll backend progress while an update is executing.
  useEffect(() => {
    if (!canManageUpdates || !jobRunning || effectiveJob?.state === 'restarting') return;

    let disposed = false;
    let inFlight = false;
    const controller = new AbortController();

    const timer = window.setInterval(async () => {
      if (disposed || inFlight) return;
      inFlight = true;
      try {
        const fresh = await fetchSystemUpdateStatus(false, controller.signal);
        if (disposed) return;
        queryClient.setQueryData(queryKey, fresh);
        setActiveJob(fresh.job);
      } catch {
        // Ignore transient network errors or aborted polls cleanly.
      } finally {
        inFlight = false;
      }
    }, 2_000);

    return () => {
      disposed = true;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [canManageUpdates, jobRunning, effectiveJob?.state, queryClient, queryKey]);

  // Switch to lightweight /api/runtime-config recovery polling while restarting.
  useEffect(() => {
    if (!canManageUpdates || effectiveJob?.state !== 'restarting') return;
    const prevSha = data?.build.shortSha ?? 'unknown';

    return startServerRecoveryPolling({
      previousSha: prevSha,
      onStatus: (attempt) => setRecoveryAttempt(attempt),
      onRecovered: () => {
        notify('Reel restarted cleanly with the latest update', { tone: 'success' });
        window.location.reload();
      },
      onTimeout: () => {
        setRecoveryAttempt(null);
        setActionError(
          'Server restart is taking longer than expected. Reload once the container finishes building.'
        );
      }
    });
  }, [canManageUpdates, effectiveJob?.state, data?.build.shortSha]);

  if (!canManageUpdates) return null;

  const handleForceCheck = async () => {
    setCheckingForce(true);
    setActionError(null);
    try {
      const fresh = await fetchSystemUpdateStatus(true);
      queryClient.setQueryData(queryKey, fresh);
      setActiveJob(fresh.job);
      notify(
        fresh.updateAvailable
          ? 'A newer Reel update is available on GitHub'
          : 'Reel is already up to date',
        { tone: fresh.updateAvailable ? 'info' : 'success', persistent: false }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to check for Reel updates.';
      setActionError(msg);
      notify(msg, { tone: 'error' });
    } finally {
      setCheckingForce(false);
    }
  };

  const handleConfirmUpdate = async () => {
    setTriggering(true);
    setActionError(null);
    try {
      const job = await triggerSystemUpdateRequest();
      setActiveJob(job);
      setConfirmOpen(false);
      notify(job.message || 'Reel update started', { tone: 'info' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start update.';
      setActionError(msg);
      notify(msg, { tone: 'error' });
    } finally {
      setTriggering(false);
    }
  };

  const handleCopyCommand = async (key: 'docker' | 'host', cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedKey(key);
      notify('Update command copied to clipboard', { tone: 'success', persistent: false });
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2_000);
    } catch {
      notify('Unable to copy automatically — select the command text directly.', {
        tone: 'warning'
      });
    }
  };

  const statusBadge = (() => {
    if (effectiveJob?.state === 'restarting') {
      return (
        <Badge variant="glass">
          Restarting{recoveryAttempt ? ` (${recoveryAttempt})` : '…'}
        </Badge>
      );
    }
    if (jobRunning) {
      return <Badge variant="glass">Updating…</Badge>;
    }
    if (data?.updateAvailable) {
      return <Badge variant="success">Update available</Badge>;
    }
    if (data?.checkError || updateQuery.isError) {
      return <Badge variant="warning">Check unavailable</Badge>;
    }
    if (data) {
      return <Badge variant="neutral">Up to date</Badge>;
    }
    return null;
  })();

  return (
    <>
      <SettingsSection
        title="Software Updates"
        description="Monitor upstream Reel builds on GitHub and apply 1-click updates when configured."
        action={statusBadge}
      >
        {updateQuery.isPending && !data ? (
          <SettingsSkeletonRows count={2} />
        ) : updateQuery.isError && !data ? (
          <div className="space-y-3 p-4 sm:p-5">
            <SettingsStatusBanner
              tone="warning"
              title="Unable to query system updater endpoint"
              description={
                updateQuery.error instanceof Error
                  ? updateQuery.error.message
                  : 'Ensure this Jellyfin account has Administrator privileges.'
              }
            />
            <Button
              size="sm"
              variant="secondary"
              loading={checkingForce}
              onClick={() => void handleForceCheck()}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Retry update check</span>
            </Button>
          </div>
        ) : data ? (
          <>
            {actionError ? (
              <div className="p-4 sm:p-5 pb-0">
                <SettingsStatusBanner tone="error" title={actionError} />
              </div>
            ) : null}

            {data.checkError ? (
              <div className="p-4 sm:p-5 pb-0">
                <SettingsStatusBanner
                  tone="warning"
                  title="GitHub update check returned a warning"
                  description={data.checkError}
                />
              </div>
            ) : null}

            {jobRunning ? (
              <div className="p-4 sm:p-5 pb-0">
                <SettingsStatusBanner
                  tone="info"
                  title={effectiveJob?.message || 'Updating Reel…'}
                  description={
                    effectiveJob?.state === 'restarting'
                      ? 'Waiting for the updated server to pass /api/runtime-config health checks…'
                      : 'Keep this tab open until Reel transitions into restart recovery.'
                  }
                />
              </div>
            ) : effectiveJob?.state === 'failed' && effectiveJob.error ? (
              <div className="p-4 sm:p-5 pb-0">
                <SettingsStatusBanner
                  tone="error"
                  title="Last update attempt failed"
                  description={effectiveJob.error}
                />
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
              <SettingsMetricTile
                label="Current Build"
                value={`v${data.build.version}`}
                sublabel={
                  data.build.shortSha === 'unknown'
                    ? data.build.branch
                    : `${data.build.branch} · ${data.build.shortSha}`
                }
              />
              <SettingsMetricTile
                label="Latest Remote"
                value={
                  data.latestRelease
                    ? `v${data.latestRelease.version}`
                    : data.latestCommit?.shortSha ?? 'Unknown'
                }
                sublabel={
                  data.latestCommit
                    ? `${data.latestCommit.shortSha} · ${formatRelativeDate(data.latestCommit.date)}`
                    : formatRelativeDate(data.latestRelease?.publishedAt)
                }
              />
              <SettingsMetricTile
                label="Update Mode"
                value={formatModeLabel(data.mode)}
                sublabel={
                  data.canTriggerUpdate ? '1-click UI ready' : 'CLI / setup needed'
                }
              />
              <SettingsMetricTile
                label="Repository"
                value={data.build.repo.split('/')[1] ?? data.build.repo}
                sublabel={data.build.repo}
              />
            </div>

            <SettingsRow
              id="pref-system-update-actions"
              label={
                data.updateAvailable
                  ? 'New update ready to install'
                  : 'Software update actions'
              }
              description={
                data.canTriggerUpdate
                  ? 'Triggers a graceful pull, rebuild, and restart in the background.'
                  : 'Automatic triggers are disabled on this host until REEL_UPDATE_WEBHOOK_URL or REEL_ENABLE_SELF_UPDATE=true is set.'
              }
              control={
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={checkingForce}
                    disabled={jobRunning}
                    onClick={() => void handleForceCheck()}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>Check now</span>
                  </Button>

                  <Button
                    size="sm"
                    disabled={!data.canTriggerUpdate || jobRunning}
                    loading={jobRunning}
                    onClick={() => {
                      setActionError(null);
                      setConfirmOpen(true);
                    }}
                  >
                    <ArrowUpCircle className="size-3.5" aria-hidden="true" />
                    <span>{data.updateAvailable ? 'Update & Restart' : 'Rebuild & Restart'}</span>
                  </Button>
                </div>
              }
            />

            {data.recentCommits.length > 0 ? (
              <div className="space-y-2.5 px-4 py-4 sm:px-5">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
                    <GitBranch className="size-3.5 text-accent" aria-hidden="true" />
                    <span>Recent Upstream Changes</span>
                  </p>
                  <a
                    href={`https://github.com/${data.build.repo}/commits/${data.build.branch}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                </div>

                <ul className="divide-y divide-white/[0.06] rounded-[var(--radius-card)] border border-white/[0.08] bg-elevated/35">
                  {data.recentCommits.slice(0, 4).map((commit) => (
                    <li
                      key={commit.sha}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <code className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-accent">
                          {commit.shortSha}
                        </code>
                        <span className="truncate text-text-primary">{commit.message}</span>
                      </div>
                      <span className="shrink-0 text-[11px] text-text-muted tabular-nums">
                        {formatRelativeDate(commit.date)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {effectiveJob && effectiveJob.logs.length > 0 ? (
              <div className="px-4 py-4 sm:px-5">
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
                  Updater Activity Log
                </p>
                <pre className="max-h-44 overflow-y-auto rounded-[var(--radius-card)] border border-white/[0.08] bg-canvas/85 p-3 font-mono text-[11px] leading-relaxed text-text-secondary">
                  {effectiveJob.logs.join('\n')}
                </pre>
              </div>
            ) : null}

            {data.mode === 'manual' ? (
              <div className="space-y-3 px-4 py-4 sm:px-5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
                  <Terminal className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Manual Update Commands</span>
                </div>

                <div className="space-y-2 rounded-[var(--radius-card)] border border-white/[0.08] bg-elevated/35 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-text-secondary">Docker Compose</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px]"
                      onClick={() =>
                        void handleCopyCommand('docker', data.manualCommands.dockerCompose)
                      }
                    >
                      {copiedKey === 'docker' ? (
                        <Check className="size-3 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="size-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === 'docker' ? 'Copied' : 'Copy'}</span>
                    </Button>
                  </div>
                  <code className="block overflow-x-auto rounded bg-black/40 px-2.5 py-2 font-mono text-[11px] text-text-primary">
                    {data.manualCommands.dockerCompose}
                  </code>

                  <div className="flex items-center justify-between gap-2 pt-1.5">
                    <span className="font-medium text-text-secondary">Host / Bare-Metal</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px]"
                      onClick={() =>
                        void handleCopyCommand('host', data.manualCommands.hostGit)
                      }
                    >
                      {copiedKey === 'host' ? (
                        <Check className="size-3 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="size-3" aria-hidden="true" />
                      )}
                      <span>{copiedKey === 'host' ? 'Copied' : 'Copy'}</span>
                    </Button>
                  </div>
                  <code className="block overflow-x-auto rounded bg-black/40 px-2.5 py-2 font-mono text-[11px] text-text-primary">
                    {data.manualCommands.hostGit}
                  </code>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </SettingsSection>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!triggering) setConfirmOpen(open);
        }}
      >
        <AlertDialogContent>
          <DialogHeader>
            <AlertDialogTitle>Update and restart Reel?</AlertDialogTitle>
            <AlertDialogDescription>
              Reel will pull the latest code from{' '}
              <span className="font-mono text-text-primary">
                {data?.build.repo}@{data?.build.branch}
              </span>
              , rebuild the application bundle, and restart the server. Active playback streams will reconnect automatically once the server comes back online.
            </AlertDialogDescription>
          </DialogHeader>

          <DialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="secondary" disabled={triggering}>
                Cancel
              </Button>
            </AlertDialogCancel>
            <Button loading={triggering} onClick={() => void handleConfirmUpdate()}>
              <CheckCircle2 className="size-4" aria-hidden="true" />
              <span>Start update</span>
            </Button>
          </DialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, DatabaseZap, RefreshCw, Shield } from 'lucide-react';
import { SeerrAdminSettings } from '@/components/orbit/seerr-admin-settings';
import { notify } from '@/components/obsidian/toast-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  fetchOrbitHome,
  fetchOrbitStatus,
  orbitQueryKeys
} from '@/orbit/client/orbit-client';
import type { BaselineComparisonResult } from '@/orbit/core/types';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import {
  SettingsMetricTile,
  SettingsRow,
  SettingsSection,
  SettingsSkeletonRows,
  SettingsStatusBanner
} from './settings-primitives';
import { SystemUpdateSection } from './system-update-section';

export function AdministrationSection() {
  const queryClient = useQueryClient();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const runtimeConfig = useAuthStore((s) => s.runtimeConfig);

  const isAdmin = Boolean(session?.user.Policy?.IsAdministrator);
  const serverUrl = server?.url;
  const userId = session?.user.Id;
  const activeScope = serverUrl && userId ? `${serverUrl}::${userId}` : null;

  const [diagState, setDiagState] = useState<{
    scope: string | null;
    baselines: BaselineComparisonResult[] | null;
    evalRunAt: number | null;
    diagError: string | null;
  }>({
    scope: activeScope,
    baselines: null,
    evalRunAt: null,
    diagError: null
  });
  const [rebuildingState, setRebuildingState] = useState<{ scope: string | null; seq: number } | null>(
    null
  );
  const [evaluatingState, setEvaluatingState] = useState<{ scope: string | null; seq: number } | null>(
    null
  );

  const mountedRef = useRef(true);
  const scopeRef = useRef<string | null>(activeScope);
  const actionSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    scopeRef.current = activeScope;
    actionSeqRef.current += 1;
  }, [activeScope]);

  const rebuildingCache = rebuildingState !== null && rebuildingState.scope === activeScope;
  const evaluating = evaluatingState !== null && evaluatingState.scope === activeScope;
  const baselines = diagState.scope === activeScope ? diagState.baselines : null;
  const evalRunAt = diagState.scope === activeScope ? diagState.evalRunAt : null;
  const diagError = diagState.scope === activeScope ? diagState.diagError : null;

  const statusQuery = useQuery({
    queryKey: orbitQueryKeys.status(serverUrl, userId),
    queryFn: ({ signal }) => fetchOrbitStatus(false, signal),
    enabled: Boolean(isAdmin && serverUrl && session?.accessToken && userId),
    retry: 0
  });

  if (!isAdmin) {
    return null;
  }

  const handleRebuildOrbitCache = async () => {
    const targetScope = activeScope;
    const seq = ++actionSeqRef.current;
    setRebuildingState({ scope: targetScope, seq });
    setDiagState({ scope: targetScope, baselines, evalRunAt, diagError: null });
    try {
      await fetchOrbitHome({ refresh: true });
      if (!mountedRef.current || scopeRef.current !== targetScope || actionSeqRef.current !== seq) {
        return;
      }
      await queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
      if (!mountedRef.current || scopeRef.current !== targetScope || actionSeqRef.current !== seq) {
        return;
      }
      notify('Catalog synced and ORBIT recommendation cache rebuilt', {
        tone: 'success',
        persistent: false
      });
    } catch (err) {
      if (!mountedRef.current || scopeRef.current !== targetScope || actionSeqRef.current !== seq) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to rebuild ORBIT cache.';
      setDiagState({ scope: targetScope, baselines, evalRunAt, diagError: msg });
      notify(msg, { tone: 'error' });
    } finally {
      if (mountedRef.current) {
        setRebuildingState((curr) =>
          curr && curr.scope === targetScope && curr.seq === seq ? null : curr
        );
      }
    }
  };

  const handleRunEvaluation = async () => {
    const targetScope = activeScope;
    const targetServerUrl = serverUrl;
    const targetUserId = userId;
    const seq = ++actionSeqRef.current;
    setEvaluatingState({ scope: targetScope, seq });
    setDiagState({ scope: targetScope, baselines, evalRunAt, diagError: null });
    try {
      const res = (await fetchOrbitStatus(true)) as Awaited<
        ReturnType<typeof fetchOrbitStatus>
      > & { baselines?: BaselineComparisonResult[] };
      if (!mountedRef.current || scopeRef.current !== targetScope || actionSeqRef.current !== seq) {
        return;
      }
      queryClient.setQueryData(orbitQueryKeys.status(targetServerUrl, targetUserId), res);
      setDiagState({
        scope: targetScope,
        baselines: res.baselines ?? [],
        evalRunAt: Date.now(),
        diagError: null
      });
      notify('ORBIT offline benchmark evaluation completed', {
        tone: 'success',
        persistent: false
      });
    } catch (err) {
      if (!mountedRef.current || scopeRef.current !== targetScope || actionSeqRef.current !== seq) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to run offline evaluation.';
      setDiagState({ scope: targetScope, baselines, evalRunAt, diagError: msg });
      notify(msg, { tone: 'error' });
    } finally {
      if (mountedRef.current) {
        setEvaluatingState((curr) =>
          curr && curr.scope === targetScope && curr.seq === seq ? null : curr
        );
      }
    }
  };

  const handleClearClientCache = async () => {
    await queryClient.invalidateQueries();
    notify('Browser query cache invalidated and refreshing', {
      tone: 'success',
      persistent: false
    });
  };

  return (
    <div className="space-y-8">
      <SettingsStatusBanner
        tone="info"
        title="Administrator workspace"
        description="Controls in this section manage Reel system updates, server-wide Seerr credentials, ORBIT cache indexing, and runtime diagnostics. Standard users never see this tab."
      />

      {/* In-UI Software Updates */}
      <SystemUpdateSection />

      {/* Seerr Integration Admin Settings */}
      <SeerrAdminSettings isAdmin serverUrl={serverUrl} userId={userId} />

      {/* ORBIT Cache & System Health Diagnostics */}
      <SettingsSection
        title="ORBIT Cache & Diagnostics"
        description="Server-local SQLite vector index health, latency telemetry, and cache refresh tools."
        action={
          <Badge variant="glass">
            <Shield className="size-3 text-accent" aria-hidden="true" />
            <span>Admin Only</span>
          </Badge>
        }
      >
        {diagError ? (
          <div className="p-4 sm:p-5">
            <SettingsStatusBanner tone="error" title={diagError} />
          </div>
        ) : null}

        {statusQuery.isPending ? (
          <SettingsSkeletonRows count={2} />
        ) : statusQuery.data ? (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <SettingsMetricTile
                label="Model Version"
                value={statusQuery.data.modelVersion}
                sublabel={statusQuery.data.semanticProvider}
              />
              <SettingsMetricTile
                label="Indexed Library"
                value={`${statusQuery.data.indexedItems} items`}
                sublabel={`${statusQuery.data.embeddedItems} embedded`}
              />
              <SettingsMetricTile
                label="ORBIT Latency"
                value={`p50 ${statusQuery.data.latency.p50Ms}ms`}
                sublabel={`p95 ${statusQuery.data.latency.p95Ms}ms (${statusQuery.data.latency.sampleCount} calls)`}
              />
              <SettingsMetricTile
                label="Discovery CTR"
                value={`${Math.round((statusQuery.data.metrics?.clickThroughRate ?? 0) * 100)}%`}
                sublabel={`${Math.round((statusQuery.data.metrics?.catalogCoverage ?? 0) * 100)}% coverage`}
              />
            </div>

            {baselines && baselines.length > 0 ? (
              <div
                data-testid="orbit-eval-result"
                className="overflow-x-auto rounded-[var(--radius-card)] border border-white/[0.08] bg-elevated/35"
              >
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-text-muted">
                      <th className="px-3.5 py-2.5 font-medium">Strategy</th>
                      <th className="px-3.5 py-2.5 font-medium">Recall@10</th>
                      <th className="px-3.5 py-2.5 font-medium">NDCG@10</th>
                      <th className="px-3.5 py-2.5 font-medium">Diversity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {baselines.map((b) => (
                      <tr key={b.name} className="text-text-primary">
                        <td className="px-3.5 py-2 font-mono text-[11px]">{b.name}</td>
                        <td className="px-3.5 py-2">{(b.recallAt10 * 100).toFixed(1)}%</td>
                        <td className="px-3.5 py-2">{b.ndcgAt10.toFixed(3)}</td>
                        <td className="px-3.5 py-2">{(b.intraListDiversity * 100).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : evalRunAt ? (
              <p
                data-testid="orbit-eval-result"
                className="rounded-[var(--radius-card)] border border-white/[0.08] bg-elevated/35 px-3.5 py-2.5 text-xs text-text-secondary"
              >
                Evaluation completed. Interact with more titles to generate offline baseline comparisons.
              </p>
            ) : null}
          </div>
        ) : null}

        <SettingsRow
          label="Refresh catalog & rebuild ORBIT cache"
          description="Forces a fresh Jellyfin catalog sync and recomputes recommendation caches cleanly."
          scopeBadge="Server"
          control={
            <Button
              size="sm"
              variant="secondary"
              loading={rebuildingCache}
              onClick={() => void handleRebuildOrbitCache()}
            >
              <DatabaseZap className="size-3.5" aria-hidden="true" />
              <span>Rebuild cache</span>
            </Button>
          }
        />

        <SettingsRow
          label="Run chronological offline evaluation"
          description="Evaluates ORBIT hybrid ranking against baseline strategies on local interaction data."
          control={
            <Button
              size="sm"
              variant="secondary"
              loading={evaluating}
              onClick={() => void handleRunEvaluation()}
            >
              <Activity className="size-3.5" aria-hidden="true" />
              <span>Run evaluation</span>
            </Button>
          }
        />

        <SettingsRow
          label="Invalidate browser query cache"
          description="Clears TanStack Query cache in this browser tab and fetches fresh server state."
          control={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void handleClearClientCache()}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Clear browser cache</span>
            </Button>
          }
        />
      </SettingsSection>

      <SettingsSection
        title="Runtime & Deployment Policy"
        description="Server environment configuration read from /api/runtime-config and Jellyfin public metadata."
      >
        <SettingsRow
          label="Server selection on login"
          description="Controlled by REEL_ALLOW_SERVER_SELECTION environment configuration."
          control={
            <Badge variant={runtimeConfig.allowServerSelection ? 'success' : 'glass'}>
              {runtimeConfig.allowServerSelection ? 'Custom URLs allowed' : 'Locked to configured server(s)'}
            </Badge>
          }
        />

        <SettingsRow
          label="Configured default servers"
          description="Pre-configured server endpoints exposed to new clients at startup."
          control={
            <span className="text-xs font-medium text-text-primary tabular-nums">
              {runtimeConfig.defaultServerUrls.length} configured
            </span>
          }
        />

        <SettingsRow
          label="Jellyfin server ID"
          description="Unique server instance key used to scope SQLite recommendation tables."
          control={
            <code className="block max-w-56 truncate rounded-md border border-white/10 bg-elevated/60 px-2.5 py-1 font-mono text-[11px] text-text-secondary">
              {server?.id ?? 'Unknown'}
            </code>
          }
        />
      </SettingsSection>
    </div>
  );
}

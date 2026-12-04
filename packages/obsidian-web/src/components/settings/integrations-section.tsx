'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Globe,
  Plug,
  RefreshCw,
  Server,
  ShieldAlert,
  Sparkles
} from 'lucide-react';
import { probeJellyfinServer } from '@/lib/jellyfin/client';
import {
  fetchOrbitStatus,
  fetchSeerrStatus,
  OrbitApiError,
  orbitQueryKeys
} from '@/orbit/client/orbit-client';
import type { SettingsCategoryId } from '@/lib/settings/registry';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import {
  SettingsRow,
  SettingsSection,
  SettingsSkeletonRows,
  SettingsStatusBanner
} from './settings-primitives';

export function IntegrationsSection({
  isAdmin,
  onNavigateSection
}: {
  isAdmin: boolean;
  onNavigateSection: (category: SettingsCategoryId) => void;
}) {
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const switchUser = useAuthStore((s) => s.switchUser);

  const serverUrl = server?.url;
  const userId = session?.user.Id;
  const enabled = Boolean(serverUrl && session?.accessToken && userId);

  const [checkingServerUrl, setCheckingServerUrl] = useState<string | null>(null);
  const [jfProbeResult, setJfProbeResult] = useState<{
    serverUrl: string;
    ok: boolean;
    message: string;
    latencyMs: number;
    version?: string;
  } | null>(null);
  const mountedRef = useRef(true);
  const activeServerUrlRef = useRef<string | undefined>(serverUrl);
  const probeReqIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    activeServerUrlRef.current = serverUrl;
    probeReqIdRef.current += 1;
  }, [serverUrl]);

  const checkingJf = Boolean(serverUrl && checkingServerUrl === serverUrl);
  const activeJfProbeResult =
    jfProbeResult && serverUrl && jfProbeResult.serverUrl === serverUrl ? jfProbeResult : null;

  const seerrStatusQuery = useQuery({
    queryKey: orbitQueryKeys.seerrStatus(serverUrl, userId),
    queryFn: ({ signal }) => fetchSeerrStatus(signal),
    enabled,
    retry: 0
  });

  const orbitStatusQuery = useQuery({
    queryKey: orbitQueryKeys.status(serverUrl, userId),
    queryFn: ({ signal }) => fetchOrbitStatus(false, signal),
    enabled,
    retry: 0
  });

  const handleCheckJellyfin = async () => {
    const targetUrl = serverUrl;
    if (!targetUrl) return;
    const reqId = ++probeReqIdRef.current;
    setCheckingServerUrl(targetUrl);
    const startedAt = performance.now();
    try {
      const entry = await probeJellyfinServer(targetUrl);
      if (!mountedRef.current || probeReqIdRef.current !== reqId || activeServerUrlRef.current !== targetUrl) {
        return;
      }
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      setJfProbeResult({
        serverUrl: targetUrl,
        ok: true,
        latencyMs,
        version: entry.version,
        message: `Reachable · Jellyfin v${entry.version}`
      });
    } catch (err) {
      if (!mountedRef.current || probeReqIdRef.current !== reqId || activeServerUrlRef.current !== targetUrl) {
        return;
      }
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      setJfProbeResult({
        serverUrl: targetUrl,
        ok: false,
        latencyMs,
        message: err instanceof Error ? err.message : 'Unable to reach Jellyfin server.'
      });
    } finally {
      if (mountedRef.current && probeReqIdRef.current === reqId) {
        setCheckingServerUrl((curr) => (curr === targetUrl ? null : curr));
      }
    }
  };

  const seerrUnauthorized =
    seerrStatusQuery.error instanceof OrbitApiError && seerrStatusQuery.error.status === 401;

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Jellyfin Media Server"
        description="Primary library, authentication, and playback streaming backend."
        action={
          activeJfProbeResult ? (
            <Badge variant={activeJfProbeResult.ok ? 'success' : 'error'}>
              {activeJfProbeResult.ok ? (
                <CheckCircle2 className="size-3" aria-hidden="true" />
              ) : (
                <ShieldAlert className="size-3" aria-hidden="true" />
              )}
              <span>
                {activeJfProbeResult.ok
                  ? `Connected · ${activeJfProbeResult.latencyMs}ms`
                  : 'Unreachable'}
              </span>
            </Badge>
          ) : (
            <Badge variant="success">Connected</Badge>
          )
        }
      >
        <SettingsRow
          label="Server endpoint"
          description={server?.url ?? 'Not connected'}
          control={
            <div className="flex items-center gap-2 text-xs text-text-secondary">
              <Server className="size-3.5 text-accent" aria-hidden="true" />
              <span>{server?.name ?? 'Jellyfin'}</span>
            </div>
          }
        />

        <SettingsRow
          label="Server software version"
          description="Reported by Jellyfin public system info."
          control={
            <span className="text-xs font-medium text-text-primary tabular-nums">
              v{activeJfProbeResult?.version ?? server?.version ?? 'Unknown'}
            </span>
          }
        />

        <SettingsRow
          label="Connectivity check"
          description={
            activeJfProbeResult
              ? activeJfProbeResult.message
              : 'Run a live health probe against your Jellyfin server without altering settings.'
          }
          control={
            <Button
              size="sm"
              variant="secondary"
              loading={checkingJf}
              disabled={!serverUrl}
              onClick={() => void handleCheckJellyfin()}
            >
              <Plug className="size-3.5" aria-hidden="true" />
              <span>Check connection</span>
            </Button>
          }
        />
      </SettingsSection>

      <SettingsSection
        title="ORBIT Recommendation Engine"
        description="Local hybrid recommendation pipeline embedded in Reel."
        action={
          orbitStatusQuery.data ? (
            <Badge
              variant={
                orbitStatusQuery.data.preferences.personalizationEnabled ? 'success' : 'neutral'
              }
            >
              {orbitStatusQuery.data.preferences.personalizationEnabled ? 'Active' : 'Paused'}
            </Badge>
          ) : null
        }
      >
        {orbitStatusQuery.isPending ? (
          <SettingsSkeletonRows count={2} />
        ) : orbitStatusQuery.isError ? (
          <div className="p-4 sm:p-5">
            <SettingsStatusBanner
              tone="error"
              title="Unable to query ORBIT engine status"
              description={
                orbitStatusQuery.error instanceof Error
                  ? orbitStatusQuery.error.message
                  : undefined
              }
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void orbitStatusQuery.refetch()}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </Button>
              }
            />
          </div>
        ) : orbitStatusQuery.data ? (
          <>
            <SettingsRow
              label="Indexed personal catalog"
              description={`Semantic provider: ${orbitStatusQuery.data.semanticProvider} · Model ${orbitStatusQuery.data.modelVersion}`}
              control={
                <span className="text-xs font-medium text-text-primary tabular-nums">
                  {orbitStatusQuery.data.accessibleItems} titles
                </span>
              }
            />

            <SettingsRow
              label="Personalization preferences"
              description="Manage tracking, exploration ratio, history retention, and taste seeds."
              control={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onNavigateSection('personalization')}
                >
                  <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Manage personalization</span>
                </Button>
              }
            />
          </>
        ) : null}
      </SettingsSection>

      <SettingsSection
        title="Seerr Media Requests"
        description="Optional integration for discovering and requesting titles outside your Jellyfin library."
        action={
          seerrStatusQuery.data ? (
            <Badge
              variant={
                !seerrStatusQuery.data.enabled
                  ? 'neutral'
                  : seerrStatusQuery.data.healthy
                    ? 'success'
                    : 'warning'
              }
            >
              {!seerrStatusQuery.data.enabled
                ? 'Disabled'
                : seerrStatusQuery.data.healthy
                  ? 'Connected'
                  : 'Needs attention'}
            </Badge>
          ) : null
        }
      >
        {seerrStatusQuery.isPending ? (
          <SettingsSkeletonRows count={2} />
        ) : seerrStatusQuery.isError ? (
          <div className="p-4 sm:p-5">
            <SettingsStatusBanner
              tone="error"
              title={
                seerrUnauthorized
                  ? 'Your Jellyfin session expired'
                  : 'Unable to check Seerr integration status'
              }
              description={
                seerrStatusQuery.error instanceof Error
                  ? seerrStatusQuery.error.message
                  : undefined
              }
              action={
                seerrUnauthorized ? (
                  <Button
                    size="sm"
                    onClick={switchUser}
                  >
                    Sign in again
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void seerrStatusQuery.refetch()}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </Button>
                )
              }
            />
          </div>
        ) : seerrStatusQuery.data ? (
          <>
            <SettingsRow
              label="Integration status"
              description={
                !seerrStatusQuery.data.enabled
                  ? 'Seerr integration is currently turned off by your server administrator.'
                  : seerrStatusQuery.data.healthy
                    ? 'Seerr is enabled and passed its most recent server health check.'
                    : seerrStatusQuery.data.lastError ||
                      'Seerr is enabled, but connection health has not been verified or recently failed.'
              }
              control={
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-primary">
                  <Globe className="size-3.5 text-accent" aria-hidden="true" />
                  <span>{seerrStatusQuery.data.enabled ? 'Enabled' : 'Disabled'}</span>
                </span>
              }
            />

            <SettingsRow
              label="External discovery shelves"
              description='Controls whether "Discover Beyond Your Library" appears on your home feed.'
              control={
                <Badge variant={seerrStatusQuery.data.externalRecsEnabled ? 'success' : 'neutral'}>
                  {seerrStatusQuery.data.externalRecsEnabled ? 'Active' : 'Off'}
                </Badge>
              }
            />

            <SettingsRow
              label="Media request permission"
              description={
                !seerrStatusQuery.data.enabled
                  ? 'Requests are unavailable while Seerr integration is disabled.'
                  : seerrStatusQuery.data.canRequest
                    ? 'Your account can request unavailable movies and episodes via Reel.'
                    : 'Only server administrators can submit Seerr requests.'
              }
              control={
                <Badge variant={seerrStatusQuery.data.canRequest ? 'success' : 'neutral'}>
                  {!seerrStatusQuery.data.enabled
                    ? 'Unavailable'
                    : seerrStatusQuery.data.canRequest
                      ? 'Allowed'
                      : 'Admins only'}
                </Badge>
              }
            />

            <SettingsRow
              label={isAdmin ? 'Administrator configuration' : 'Policy ownership'}
              description={
                isAdmin
                  ? 'Configure Seerr server URL, encrypted API key, request policy, and test connection.'
                  : 'Seerr credentials and request policies are managed strictly by server administrators.'
              }
              control={
                isAdmin ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onNavigateSection('administration')}
                  >
                    Configure Seerr
                  </Button>
                ) : (
                  <Badge variant="neutral">Read-only</Badge>
                )
              }
            />
          </>
        ) : null}
      </SettingsSection>
    </div>
  );
}

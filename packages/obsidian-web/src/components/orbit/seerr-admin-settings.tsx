'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  KeyRound,
  Plug,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import { notify } from '@/components/obsidian/toast-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  SettingsRow,
  SettingsSection,
  SettingsSkeletonRows,
  SettingsStatusBanner
} from '@/components/settings/settings-primitives';
import {
  fetchSeerrAdminConfig,
  OrbitApiError,
  orbitQueryKeys,
  saveSeerrAdminConfig,
  testSeerrConnection
} from '@/orbit/client/orbit-client';
import type { SeerrAdminConfigPublic, SeerrRequestPolicy } from '@/orbit/seerr/types';

function validateHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'URL must start with http:// or https://.';
    }
    return null;
  } catch {
    return 'Enter a valid http:// or https:// URL (for example http://seerr:5055).';
  }
}

function SeerrAdminForm({
  initial,
  onSaved
}: {
  initial: SeerrAdminConfigPublic;
  onSaved: () => void;
}) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [clearStoredApiKey, setClearStoredApiKey] = useState(false);
  const [externalRecsEnabled, setExternalRecsEnabled] = useState(initial.externalRecsEnabled);
  const [mixInExistingShelves, setMixInExistingShelves] = useState(initial.mixInExistingShelves);
  const [externalQuotaRatio, setExternalQuotaRatio] = useState(initial.externalQuotaRatio);
  const [requestPolicy, setRequestPolicy] = useState<SeerrRequestPolicy>(initial.requestPolicy);
  const [allowNonAdminRequests, setAllowNonAdminRequests] = useState(initial.allowNonAdminRequests);
  const [autoRequestEnabled, setAutoRequestEnabled] = useState(initial.autoRequestEnabled);
  const [autoRequestQuotaDaily, setAutoRequestQuotaDaily] = useState(initial.autoRequestQuotaDaily);
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState(initial.syncIntervalMinutes);
  const [cacheTtlMinutes, setCacheTtlMinutes] = useState(initial.cacheTtlMinutes);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(
    initial.lastHealthStatus
      ? {
          ok: initial.lastHealthStatus === 'ok',
          message:
            initial.lastHealthStatus === 'ok'
              ? 'Last Seerr connection check passed'
              : initial.lastError || 'Last Seerr connection check failed'
        }
      : null
  );

  const mountedRef = useRef(true);
  const saveSeqRef = useRef(0);
  const testSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const trimmedUrl = baseUrl.trim();
  const urlFormatError = trimmedUrl ? validateHttpUrl(trimmedUrl) : null;
  const normalizedTrimmedUrl = trimmedUrl.replace(/\/+$/, '');
  const normalizedSavedUrl = initial.baseUrl.trim().replace(/\/+$/, '');
  const urlChangedFromSaved = Boolean(
    normalizedSavedUrl && normalizedTrimmedUrl && normalizedTrimmedUrl !== normalizedSavedUrl
  );
  const effectiveHasApiKey =
    (initial.hasApiKey && !clearStoredApiKey && !urlChangedFromSaved) ||
    apiKeyInput.trim().length > 0;
  const credentialsError =
    enabled && (!trimmedUrl || urlFormatError || !effectiveHasApiKey)
      ? urlFormatError ||
        (urlChangedFromSaved && !apiKeyInput.trim()
          ? 'Changing the Seerr server URL requires entering an API key for the new server.'
          : 'Provide a valid Seerr server URL and API key before enabling integration.')
      : null;

  const isDirty =
    enabled !== initial.enabled ||
    baseUrl !== initial.baseUrl ||
    apiKeyInput.trim().length > 0 ||
    clearStoredApiKey ||
    externalRecsEnabled !== initial.externalRecsEnabled ||
    mixInExistingShelves !== initial.mixInExistingShelves ||
    externalQuotaRatio !== initial.externalQuotaRatio ||
    requestPolicy !== initial.requestPolicy ||
    allowNonAdminRequests !== initial.allowNonAdminRequests ||
    autoRequestEnabled !== initial.autoRequestEnabled ||
    autoRequestQuotaDaily !== initial.autoRequestQuotaDaily ||
    syncIntervalMinutes !== initial.syncIntervalMinutes ||
    cacheTtlMinutes !== initial.cacheTtlMinutes;

  const resetUnsaved = () => {
    saveSeqRef.current += 1;
    testSeqRef.current += 1;
    setEnabled(initial.enabled);
    setBaseUrl(initial.baseUrl);
    setApiKeyInput('');
    setClearStoredApiKey(false);
    setExternalRecsEnabled(initial.externalRecsEnabled);
    setMixInExistingShelves(initial.mixInExistingShelves);
    setExternalQuotaRatio(initial.externalQuotaRatio);
    setRequestPolicy(initial.requestPolicy);
    setAllowNonAdminRequests(initial.allowNonAdminRequests);
    setAutoRequestEnabled(initial.autoRequestEnabled);
    setAutoRequestQuotaDaily(initial.autoRequestQuotaDaily);
    setSyncIntervalMinutes(initial.syncIntervalMinutes);
    setCacheTtlMinutes(initial.cacheTtlMinutes);
    setSaveError(null);
    setTestResult(
      initial.lastHealthStatus
        ? {
            ok: initial.lastHealthStatus === 'ok',
            message:
              initial.lastHealthStatus === 'ok'
                ? 'Last Seerr connection check passed'
                : initial.lastError || 'Last Seerr connection check failed'
          }
        : null
    );
  };

  const handleSave = async () => {
    if (urlFormatError || credentialsError) {
      setSaveError(urlFormatError || credentialsError);
      return;
    }

    const seq = ++saveSeqRef.current;
    setSaving(true);
    setSaveError(null);
    try {
      await saveSeerrAdminConfig({
        enabled,
        baseUrl: trimmedUrl,
        ...(clearStoredApiKey
          ? { clearApiKey: true }
          : apiKeyInput.trim()
            ? { apiKey: apiKeyInput.trim() }
            : {}),
        externalRecsEnabled,
        mixInExistingShelves,
        externalQuotaRatio,
        requestPolicy,
        allowNonAdminRequests,
        autoRequestEnabled,
        autoRequestQuotaDaily,
        syncIntervalMinutes,
        cacheTtlMinutes
      });
      if (!mountedRef.current || saveSeqRef.current !== seq) return;
      setApiKeyInput('');
      setClearStoredApiKey(false);
      onSaved();
      notify('ORBIT × Seerr settings saved', { tone: 'success', persistent: false });
    } catch (err) {
      if (!mountedRef.current || saveSeqRef.current !== seq) return;
      const msg = err instanceof Error ? err.message : 'Unable to save Seerr configuration.';
      setSaveError(msg);
      notify(msg, { tone: 'error' });
    } finally {
      if (mountedRef.current && saveSeqRef.current === seq) {
        setSaving(false);
      }
    }
  };

  const handleTest = async () => {
    if (!trimmedUrl && !initial.baseUrl) {
      setTestResult({ ok: false, message: 'Enter your Seerr server URL first.' });
      return;
    }
    if (urlFormatError) {
      setTestResult({ ok: false, message: urlFormatError });
      return;
    }
    if (urlChangedFromSaved && !apiKeyInput.trim()) {
      setTestResult({
        ok: false,
        message: 'Enter an API key to test a different Seerr server URL.'
      });
      return;
    }

    const seq = ++testSeqRef.current;
    setTesting(true);
    setSaveError(null);
    try {
      const res = await testSeerrConnection({
        baseUrl: trimmedUrl || initial.baseUrl,
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {})
      });
      if (!mountedRef.current || testSeqRef.current !== seq) return;
      setTestResult({ ok: res.ok, message: res.message, latencyMs: res.latencyMs });
      notify(res.message, { tone: res.ok ? 'success' : 'error', persistent: !res.ok });
    } catch (err) {
      if (!mountedRef.current || testSeqRef.current !== seq) return;
      const msg = err instanceof Error ? err.message : 'Connection test failed';
      setTestResult({ ok: false, message: msg });
      notify(msg, { tone: 'error' });
    } finally {
      if (mountedRef.current && testSeqRef.current === seq) {
        setTesting(false);
      }
    }
  };

  const subControlsDisabledHint = !enabled
    ? 'Enable Seerr integration above to activate discovery and request behavior.'
    : undefined;

  return (
    <div className="space-y-5">
      {saveError ? <SettingsStatusBanner tone="error" title={saveError} /> : null}

      {credentialsError && !saveError ? (
        <SettingsStatusBanner tone="warning" title={credentialsError} />
      ) : null}

      {/* Core Connection Group */}
      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/90 divide-y divide-white/[0.07]">
        <SettingsRow
          id="seerr-enable"
          inlineOnMobile
          label="Enable Seerr integration"
          description="Off by default. Connects ORBIT to your Seerr instance for external discovery and requests."
          scopeBadge="Server"
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={enabled}
              onCheckedChange={(checked) => {
                setEnabled(checked);
                setSaveError(null);
              }}
            />
          )}
        />

        <div className="space-y-4 px-4 py-4 sm:px-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="seerr-url"
                className="mb-1.5 block text-xs font-medium text-text-secondary"
              >
                Seerr Server URL
              </label>
              <Input
                id="seerr-url"
                type="url"
                placeholder="http://seerr:5055"
                value={baseUrl}
                aria-invalid={Boolean(urlFormatError)}
                aria-describedby={urlFormatError ? 'seerr-url-error' : undefined}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setTestResult(null);
                  setSaveError(null);
                }}
              />
              {urlFormatError ? (
                <p id="seerr-url-error" className="mt-1.5 text-xs text-error">
                  {urlFormatError}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="seerr-apikey"
                className="mb-1.5 flex items-center justify-between gap-2 text-xs font-medium text-text-secondary"
              >
                <span>Seerr API Key (encrypted server-side)</span>
                {initial.hasApiKey && !clearStoredApiKey ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] text-success">
                      <KeyRound className="size-3" aria-hidden="true" />
                      Saved
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setClearStoredApiKey(true);
                        setApiKeyInput('');
                        setTestResult(null);
                      }}
                      className="text-[11px] font-medium text-text-muted underline hover:text-error cursor-pointer"
                    >
                      Clear key
                    </button>
                  </span>
                ) : clearStoredApiKey ? (
                  <button
                    type="button"
                    onClick={() => {
                      setClearStoredApiKey(false);
                      setTestResult(null);
                    }}
                    className="text-[11px] font-medium text-accent underline cursor-pointer"
                  >
                    Undo clear
                  </button>
                ) : null}
              </label>
              <Input
                id="seerr-apikey"
                type="password"
                autoComplete="off"
                placeholder={
                  clearStoredApiKey
                    ? 'Stored key will be removed on save'
                    : initial.hasApiKey
                      ? '•••••••••••••••• (enter new key to replace)'
                      : 'Paste Seerr API key'
                }
                disabled={clearStoredApiKey}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setTestResult(null);
                  setSaveError(null);
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={testing}
              disabled={
                saving ||
                Boolean(urlFormatError) ||
                (!trimmedUrl && !initial.baseUrl)
              }
              onClick={() => void handleTest()}
            >
              <Plug className="size-3.5" aria-hidden="true" />
              <span>Test Connection</span>
            </Button>

            {testResult ? (
              <Badge data-testid="seerr-test-result" variant={testResult.ok ? 'success' : 'error'}>
                {testResult.ok ? (
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="size-3" aria-hidden="true" />
                )}
                <span>
                  {testResult.message}
                  {typeof testResult.latencyMs === 'number'
                    ? ` · ${testResult.latencyMs}ms`
                    : ''}
                </span>
              </Badge>
            ) : null}
          </div>
        </div>
      </div>

      {/* Discovery & Request Policies */}
      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/90 divide-y divide-white/[0.07]">
        <SettingsRow
          id="seerr-ext-recs"
          inlineOnMobile
          label="Enable external recommendations"
          description='Surfaces "Discover Beyond Your Library" on the homepage using ORBIT taste ranking.'
          disabledReason={subControlsDisabledHint}
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={externalRecsEnabled}
              disabled={!enabled}
              onCheckedChange={setExternalRecsEnabled}
            />
          )}
        />

        <SettingsRow
          id="seerr-non-admin"
          inlineOnMobile
          label="Allow non-admin users to submit requests"
          description="Respects Seerr user permissions and approval workflows when requesting unavailable titles."
          disabledReason={subControlsDisabledHint}
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={allowNonAdminRequests}
              disabled={!enabled}
              onCheckedChange={setAllowNonAdminRequests}
            />
          )}
        />

        <SettingsRow
          id="seerr-policy"
          label="User identity & approval policy"
          description="Controls whether requests require a mapped Jellyfin → Seerr user or can fall back to the admin proxy."
          disabledReason={subControlsDisabledHint}
          control={({ controlId, descriptionId }) => (
            <Select
              value={requestPolicy}
              disabled={!enabled}
              onValueChange={(val) => setRequestPolicy(val as SeerrRequestPolicy)}
            >
              <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mapped_user_only">Require mapped Seerr user (Strict)</SelectItem>
                <SelectItem value="admin_managed_proxy">Admin-managed proxy fallback</SelectItem>
              </SelectContent>
            </Select>
          )}
        />

        <SettingsRow
          id="seerr-quota"
          label="External discovery share"
          description="Target share of external titles alongside your local Jellyfin shelves."
          disabledReason={subControlsDisabledHint}
          control={({ controlId, descriptionId }) => (
            <Select
              value={String(externalQuotaRatio)}
              disabled={!enabled}
              onValueChange={(val) => setExternalQuotaRatio(Number.parseFloat(val))}
            >
              <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0.1">10% external recommendations</SelectItem>
                <SelectItem value="0.2">20% external recommendations</SelectItem>
                <SelectItem value="0.3">30% external recommendations</SelectItem>
              </SelectContent>
            </Select>
          )}
        />

        <SettingsRow
          id="seerr-auto-req"
          inlineOnMobile
          label="Automatic high-confidence movie requests (opt-in)"
          description={`Disabled by default. Never triggers from browsing; guarded by a strict 24h quota (${autoRequestQuotaDaily}/day).`}
          disabledReason={subControlsDisabledHint}
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={autoRequestEnabled}
              disabled={!enabled}
              onCheckedChange={(checked) => {
                setAutoRequestEnabled(checked);
                if (checked && autoRequestQuotaDaily === 0) setAutoRequestQuotaDaily(2);
              }}
            />
          )}
        />

        <SettingsRow
          id="seerr-auto-quota"
          label="Auto-request daily limit"
          description="Maximum automatic requests allowed per user within a 24-hour window."
          disabledReason={
            !enabled
              ? subControlsDisabledHint
              : !autoRequestEnabled
                ? 'Enable automatic movie requests above to adjust the daily quota.'
                : undefined
          }
          control={({ controlId, descriptionId }) => (
            <Select
              value={String(autoRequestQuotaDaily || 2)}
              disabled={!enabled || !autoRequestEnabled}
              onValueChange={(val) => setAutoRequestQuotaDaily(Number.parseInt(val, 10))}
            >
              <SelectTrigger id={controlId} aria-describedby={descriptionId} className="w-full sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1 movie / day</SelectItem>
                <SelectItem value="2">2 movies / day</SelectItem>
                <SelectItem value="3">3 movies / day</SelectItem>
                <SelectItem value="5">5 movies / day</SelectItem>
                <SelectItem value="10">10 movies / day</SelectItem>
              </SelectContent>
            </Select>
          )}
        />

        <SettingsRow
          id="seerr-mix"
          inlineOnMobile
          label="Allow external slots metadata in hybrid ranker"
          description="Keeps external titles cleanly labeled with Request vs Play states."
          disabledReason={subControlsDisabledHint}
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={mixInExistingShelves}
              disabled={!enabled}
              onCheckedChange={setMixInExistingShelves}
            />
          )}
        />

        <SettingsRow
          id="seerr-sync-interval"
          label="Request status sync & cache TTL"
          description="Controls background Seerr request polling cadence and metadata cache lifetime."
          disabledReason={subControlsDisabledHint}
          control={({ controlId, descriptionId }) => (
            <div className="flex flex-wrap gap-2">
              <Select
                value={String(syncIntervalMinutes)}
                disabled={!enabled}
                onValueChange={(val) => setSyncIntervalMinutes(Number.parseInt(val, 10))}
              >
                <SelectTrigger
                  id={controlId}
                  aria-label="Seerr request sync interval"
                  aria-describedby={descriptionId}
                  className="w-36"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">Sync 5m</SelectItem>
                  <SelectItem value="15">Sync 15m</SelectItem>
                  <SelectItem value="30">Sync 30m</SelectItem>
                  <SelectItem value="60">Sync 60m</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={String(cacheTtlMinutes)}
                disabled={!enabled}
                onValueChange={(val) => setCacheTtlMinutes(Number.parseInt(val, 10))}
              >
                <SelectTrigger
                  id="seerr-cache-ttl"
                  aria-label="Seerr metadata cache TTL"
                  className="w-36"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">Cache 15m</SelectItem>
                  <SelectItem value="30">Cache 30m</SelectItem>
                  <SelectItem value="60">Cache 60m</SelectItem>
                  <SelectItem value="120">Cache 120m</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          {isDirty ? (
            <Badge variant="glass">Unsaved changes</Badge>
          ) : (
            <span className="text-xs text-text-muted">All Seerr settings up to date</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isDirty ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={resetUnsaved}
            >
              Discard changes
            </Button>
          ) : null}

          <Button
            type="button"
            loading={saving}
            disabled={testing || Boolean(credentialsError)}
            onClick={() => void handleSave()}
          >
            <span>Save Seerr Settings</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

export function SeerrAdminSettings({
  isAdmin,
  serverUrl,
  userId
}: {
  isAdmin: boolean;
  serverUrl?: string;
  userId?: string;
}) {
  const queryClient = useQueryClient();

  const configQuery = useQuery({
    queryKey: orbitQueryKeys.seerrConfig(serverUrl, userId),
    enabled: Boolean(isAdmin && serverUrl && userId),
    queryFn: ({ signal }) => fetchSeerrAdminConfig(signal),
    retry: 0
  });

  if (!isAdmin) {
    return null;
  }

  const formKey = configQuery.data
    ? `${serverUrl ?? ''}::${userId ?? ''}::${configQuery.data.updatedAt}::${configQuery.data.lastHealthCheckedAt ?? 0}`
    : 'loading';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2.5">
          <Globe className="size-4 text-accent" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-text-primary">
              ORBIT → Seerr Integration
            </h2>
            <p className="text-xs text-text-secondary">
              Administrator-only settings for recommending and requesting unavailable movies and series inside Reel.
            </p>
          </div>
        </div>
        <Badge variant="glass">Admin Only</Badge>
      </div>

      {configQuery.isPending ? (
        <SettingsSkeletonRows count={4} />
      ) : configQuery.isError ? (
        <SettingsSection title="Seerr Integration">
          <div className="p-4 sm:p-5">
            <SettingsStatusBanner
              tone="error"
              title={
                configQuery.error instanceof OrbitApiError && configQuery.error.status === 401
                  ? 'Your Jellyfin session has expired'
                  : 'Unable to load Seerr administrator settings'
              }
              description={
                configQuery.error instanceof Error
                  ? configQuery.error.message
                  : 'Check server connectivity and try again.'
              }
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void configQuery.refetch()}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </Button>
              }
            />
          </div>
        </SettingsSection>
      ) : configQuery.data ? (
        <SeerrAdminForm
          key={formKey}
          initial={configQuery.data}
          onSaved={() => void queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root })}
        />
      ) : (
        <div className="p-4 text-xs text-text-muted flex items-center gap-2">
          <AlertCircle className="size-4" aria-hidden="true" />
          <span>Sign in as an administrator to manage Seerr configuration.</span>
        </div>
      )}
    </div>
  );
}

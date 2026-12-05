'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BaseItemKind, ItemFields, ItemSortBy, SortOrder } from '@jellyfin/sdk/lib/generated-client';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { CheckCircle2, Loader2, RefreshCw, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { OrbitMediaType, OrbitUserPreferences } from '@/orbit/core/types';
import {
  deleteOrbitHistory,
  fetchOrbitStatus,
  OrbitApiError,
  orbitQueryKeys,
  resetOrbitProfile,
  updateOrbitPreferences
} from '@/orbit/client/orbit-client';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import {
  SettingsMetricTile,
  SettingsRow,
  SettingsSection,
  SettingsSkeletonRows,
  SettingsStatusBanner
} from './settings-primitives';

const OrbitOnboardingDialog = dynamic(
  () => import('@/components/orbit/orbit-onboarding-dialog').then((m) => m.OrbitOnboardingDialog),
  { ssr: false }
);

type OrbitStatusPayload = Awaited<ReturnType<typeof fetchOrbitStatus>>;

export function PersonalizationSection() {
  const queryClient = useQueryClient();
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const switchUser = useAuthStore((s) => s.switchUser);

  const serverUrl = server?.url;
  const userId = session?.user.Id;
  const scopeKey = `${serverUrl ?? ''}::${userId ?? ''}`;
  const statusKey = orbitQueryKeys.status(serverUrl, userId);

  const [saveStatus, setSaveStatus] = useState<{
    scope: string;
    state: 'idle' | 'saving' | 'saved' | 'error';
    error: string | null;
  }>({ scope: scopeKey, state: 'idle', error: null });
  const saveState = saveStatus.scope === scopeKey ? saveStatus.state : 'idle';
  const saveError = saveStatus.scope === scopeKey ? saveStatus.error : null;

  const [resetDialog, setResetDialog] = useState<{
    scope: string;
    open: boolean;
    pending: boolean;
    error: string | null;
  }>({ scope: scopeKey, open: false, pending: false, error: null });
  const confirmResetOpen = resetDialog.scope === scopeKey && resetDialog.open;
  const resettingProfile = resetDialog.scope === scopeKey && resetDialog.pending;
  const resetDialogError = resetDialog.scope === scopeKey ? resetDialog.error : null;

  const [deleteDialog, setDeleteDialog] = useState<{
    scope: string;
    open: boolean;
    pending: boolean;
    error: string | null;
  }>({ scope: scopeKey, open: false, pending: false, error: null });
  const confirmDeleteOpen = deleteDialog.scope === scopeKey && deleteDialog.open;
  const deletingHistory = deleteDialog.scope === scopeKey && deleteDialog.pending;
  const deleteDialogError = deleteDialog.scope === scopeKey ? deleteDialog.error : null;

  const [onboardingDialog, setOnboardingDialog] = useState<{ scope: string; open: boolean }>({
    scope: scopeKey,
    open: false
  });
  const onboardingOpen = onboardingDialog.scope === scopeKey && onboardingDialog.open;

  const mountedRef = useRef(true);
  const scopeRef = useRef(scopeKey);
  const queueScopeRef = useRef(scopeKey);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingOpsRef = useRef(0);
  const opCounterRef = useRef(0);
  const fieldRevRef = useRef<Record<string, number>>({});
  const committedPrefsRef = useRef<OrbitUserPreferences | null>(null);
  const resetSeqRef = useRef(0);
  const deleteSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    scopeRef.current = scopeKey;
    if (queueScopeRef.current !== scopeKey) {
      queueScopeRef.current = scopeKey;
      saveChainRef.current = Promise.resolve();
      pendingOpsRef.current = 0;
      fieldRevRef.current = {};
      committedPrefsRef.current = null;
    }
  }, [scopeKey]);

  const orbitStatusQuery = useQuery({
    queryKey: statusKey,
    queryFn: ({ signal }) => fetchOrbitStatus(false, signal),
    enabled: Boolean(serverUrl && session?.accessToken && userId),
    retry: 0
  });

  const onboardingSeedQuery = useQuery({
    queryKey: ['obsidian', 'orbit', 'onboardingSeeds', serverUrl, userId],
    enabled: Boolean(onboardingOpen && api && userId),
    queryFn: async ({ signal }) => {
      const res = await getLibraryApi(api!).getItems(
        {
          userId: userId!,
          recursive: true,
          limit: 18,
          includeItemTypes: [BaseItemKind.Movie, BaseItemKind.Series],
          sortBy: [ItemSortBy.CommunityRating],
          sortOrder: [SortOrder.Descending],
          fields: [ItemFields.Genres]
        },
        { signal }
      );
      return res.data.Items ?? [];
    }
  });

  const queueOrbitPreferencePatch = (patch: Partial<OrbitUserPreferences>) => {
    const currentData = queryClient.getQueryData<OrbitStatusPayload>(statusKey);
    if (!currentData) return;

    const capturedScope = scopeKey;
    const capturedStatusKey = statusKey;
    if (queueScopeRef.current !== capturedScope) {
      queueScopeRef.current = capturedScope;
      saveChainRef.current = Promise.resolve();
      pendingOpsRef.current = 0;
      fieldRevRef.current = {};
      committedPrefsRef.current = null;
    }

    if (pendingOpsRef.current === 0) {
      committedPrefsRef.current = currentData.preferences;
    }

    const opId = ++opCounterRef.current;
    const keys = Object.keys(patch) as Array<keyof OrbitUserPreferences>;
    for (const k of keys) {
      fieldRevRef.current[k] = opId;
    }

    void queryClient.cancelQueries({ queryKey: capturedStatusKey });
    queryClient.setQueryData<OrbitStatusPayload>(capturedStatusKey, (prev) =>
      prev ? { ...prev, preferences: { ...prev.preferences, ...patch } } : prev
    );

    pendingOpsRef.current += 1;
    setSaveStatus({ scope: capturedScope, state: 'saving', error: null });

    saveChainRef.current = saveChainRef.current.then(async () => {
      if (!mountedRef.current || scopeRef.current !== capturedScope) {
        return;
      }
      let failed = false;
      try {
        const res = await updateOrbitPreferences(patch);
        if (!mountedRef.current || scopeRef.current !== capturedScope) {
          return;
        }
        const committedNext: OrbitUserPreferences = {
          ...(committedPrefsRef.current ?? res.preferences),
          ...res.preferences
        };
        committedPrefsRef.current = committedNext;
        queryClient.setQueryData<OrbitStatusPayload>(capturedStatusKey, (curr) => {
          if (!curr) return curr;
          const nextPrefs = { ...curr.preferences };
          for (const k of keys) {
            if ((fieldRevRef.current[k] ?? 0) === opId) {
              Object.assign(nextPrefs, { [k]: res.preferences[k] });
            }
          }
          return { ...curr, preferences: nextPrefs };
        });
      } catch (err) {
        failed = true;
        if (!mountedRef.current || scopeRef.current !== capturedScope) {
          return;
        }
        const rollback = committedPrefsRef.current;
        if (rollback) {
          queryClient.setQueryData<OrbitStatusPayload>(capturedStatusKey, (curr) => {
            if (!curr) return curr;
            const restored = { ...curr.preferences };
            for (const k of keys) {
              if ((fieldRevRef.current[k] ?? 0) === opId) {
                Object.assign(restored, { [k]: rollback[k] });
              }
            }
            return { ...curr, preferences: restored };
          });
        }
        const msg =
          err instanceof OrbitApiError && err.status === 401
            ? 'Your Jellyfin session expired. Sign in again to save ORBIT preferences.'
            : err instanceof Error
              ? err.message
              : 'Unable to save ORBIT preferences. Previous values were restored.';
        setSaveStatus({ scope: capturedScope, state: 'error', error: msg });
        notify(msg, { tone: 'error' });
      } finally {
        if (scopeRef.current === capturedScope) {
          pendingOpsRef.current = Math.max(0, pendingOpsRef.current - 1);
          if (pendingOpsRef.current === 0) {
            if (!failed && mountedRef.current) {
              setSaveStatus({ scope: capturedScope, state: 'saved', error: null });
            }
            if (mountedRef.current) {
              void queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
            }
          }
        }
      }
    });
  };

  const handleConfirmResetProfile = async () => {
    const capturedScope = scopeKey;
    const seq = ++resetSeqRef.current;
    setResetDialog({ scope: capturedScope, open: true, pending: true, error: null });
    try {
      await resetOrbitProfile();
      if (!mountedRef.current || scopeRef.current !== capturedScope || seq !== resetSeqRef.current) {
        return;
      }
      await queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
      if (!mountedRef.current || scopeRef.current !== capturedScope || seq !== resetSeqRef.current) {
        return;
      }
      setResetDialog({ scope: capturedScope, open: false, pending: false, error: null });
      notify('Learned ORBIT preferences reset to cold start', {
        tone: 'success',
        persistent: false
      });
    } catch (err) {
      if (!mountedRef.current || scopeRef.current !== capturedScope || seq !== resetSeqRef.current) {
        return;
      }
      setResetDialog({
        scope: capturedScope,
        open: true,
        pending: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to reset learned preferences right now. Please try again.'
      });
    } finally {
      if (mountedRef.current) {
        if (scopeRef.current !== capturedScope) {
          setResetDialog((prev) =>
            prev.scope === capturedScope
              ? { scope: capturedScope, open: false, pending: false, error: null }
              : prev
          );
        } else if (seq === resetSeqRef.current) {
          setResetDialog((prev) =>
            prev.scope === capturedScope ? { ...prev, pending: false } : prev
          );
        }
      }
    }
  };

  const handleConfirmDeleteHistory = async () => {
    const capturedScope = scopeKey;
    const seq = ++deleteSeqRef.current;
    setDeleteDialog({ scope: capturedScope, open: true, pending: true, error: null });
    try {
      await deleteOrbitHistory();
      if (!mountedRef.current || scopeRef.current !== capturedScope || seq !== deleteSeqRef.current) {
        return;
      }
      await queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
      if (!mountedRef.current || scopeRef.current !== capturedScope || seq !== deleteSeqRef.current) {
        return;
      }
      setDeleteDialog({ scope: capturedScope, open: false, pending: false, error: null });
      notify('Local ORBIT recommendation history deleted', {
        tone: 'success',
        persistent: false
      });
    } catch (err) {
      if (!mountedRef.current || scopeRef.current !== capturedScope || seq !== deleteSeqRef.current) {
        return;
      }
      setDeleteDialog({
        scope: capturedScope,
        open: true,
        pending: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to delete local ORBIT history right now. Please try again.'
      });
    } finally {
      if (mountedRef.current) {
        if (scopeRef.current !== capturedScope) {
          setDeleteDialog((prev) =>
            prev.scope === capturedScope
              ? { scope: capturedScope, open: false, pending: false, error: null }
              : prev
          );
        } else if (seq === deleteSeqRef.current) {
          setDeleteDialog((prev) =>
            prev.scope === capturedScope ? { ...prev, pending: false } : prev
          );
        }
      }
    }
  };

  const isUnauthorized =
    orbitStatusQuery.error instanceof OrbitApiError && orbitStatusQuery.error.status === 401;

  const statusData = orbitStatusQuery.data;
  const prefs = statusData?.preferences;

  const saveIndicator =
    saveState === 'saving' ? (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent/12 px-2.5 py-1 text-xs font-medium text-accent"
      >
        <Loader2 className="size-3 motion-safe:animate-spin" aria-hidden="true" />
        <span>Saving…</span>
      </span>
    ) : saveState === 'saved' ? (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 rounded-full border border-success/35 bg-success/12 px-2.5 py-1 text-xs font-medium text-success"
      >
        <CheckCircle2 className="size-3" aria-hidden="true" />
        <span>Saved</span>
      </span>
    ) : null;

  return (
    <div className="space-y-6">
      {/* Header strip matching test expectations while integrating cleanly */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-text-primary">
            ORBIT Recommendations &amp; Privacy
          </h2>
          <p className="text-xs text-text-secondary text-pretty">
            Self-hosted, per-user local recommendation engine for Reel — never shared across profiles or sent to cloud APIs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {saveIndicator}
          <Button
            size="sm"
            variant="glass"
            disabled={!statusData}
            onClick={() => setOnboardingDialog({ scope: scopeKey, open: true })}
          >
            <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
            <span>Tune taste seeds</span>
          </Button>
        </div>
      </div>

      {saveError ? <SettingsStatusBanner tone="error" title={saveError} /> : null}

      {orbitStatusQuery.isPending ? (
        <SettingsSkeletonRows count={4} />
      ) : orbitStatusQuery.isError ? (
        <SettingsStatusBanner
          tone="error"
          title={
            isUnauthorized
              ? 'Your Jellyfin session has expired'
              : 'Unable to load ORBIT personalization status'
          }
          description={
            orbitStatusQuery.error instanceof Error
              ? orbitStatusQuery.error.message
              : 'Check server connectivity and try again.'
          }
          action={
            isUnauthorized ? (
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
                onClick={() => void orbitStatusQuery.refetch()}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            )
          }
        />
      ) : statusData && prefs ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SettingsMetricTile
              label="Confidence"
              value={(statusData.confidence?.tier ?? 'cold_start')
                .replace('_', ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase())}
              sublabel={`${Math.round((statusData.confidence?.score ?? 0) * 100)}% score`}
            />
            <SettingsMetricTile
              label="Accessible Catalog"
              value={`${statusData.accessibleItems} titles`}
              sublabel={`${statusData.embeddedItems} embedded`}
            />
            <SettingsMetricTile
              label="Local Activity"
              value={`${statusData.eventCount} events`}
              sublabel={`${statusData.feedbackCount} feedback entries`}
            />
            <SettingsMetricTile
              label="Qualified Discovery"
              value={`${Math.round((statusData.metrics?.qualifiedDiscoveryRate ?? 0) * 100)}% QDR`}
              sublabel={`p50 ${statusData.latency.p50Ms}ms`}
            />
          </div>

          {(statusData.profileSummary &&
            (statusData.profileSummary.topGenres.length > 0 ||
              statusData.profileSummary.topThemes.length > 0)) ||
          prefs.favoriteGenres.length > 0 ||
          prefs.seedItemIds.length > 0 ? (
            <SettingsSection
              title="Learned Taste & Seeds"
              description="Signals derived from your watch behavior and manual onboarding selections."
            >
              <div className="space-y-3 p-4 sm:p-5 text-xs">
                {prefs.favoriteGenres.length > 0 || prefs.seedItemIds.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 text-text-secondary">
                    <span className="font-medium text-text-primary">Selected seeds:</span>
                    <span>
                      {prefs.favoriteGenres.length} genre
                      {prefs.favoriteGenres.length === 1 ? '' : 's'}
                      {prefs.seedItemIds.length > 0
                        ? ` · ${prefs.seedItemIds.length} title${prefs.seedItemIds.length === 1 ? '' : 's'}`
                        : ''}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {prefs.favoriteGenres.map((genre) => (
                        <Badge key={genre} variant="glass">
                          {genre}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}

                {statusData.profileSummary &&
                (statusData.profileSummary.topGenres.length > 0 ||
                  statusData.profileSummary.topThemes.length > 0) ? (
                  <div className="space-y-1.5">
                    <p className="font-medium text-text-primary">Top learned affinities</p>
                    <div className="flex flex-wrap gap-1.5">
                      {statusData.profileSummary.topGenres.map((g) => (
                        <span
                          key={g.name}
                          className="rounded-full border border-accent/30 bg-accent/15 px-2.5 py-0.5 text-[11px] font-medium text-text-primary"
                        >
                          {g.name}
                        </span>
                      ))}
                      {statusData.profileSummary.topThemes.map((t) => (
                        <span
                          key={t.name}
                          className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] text-text-secondary"
                        >
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </SettingsSection>
          ) : null}

          <SettingsSection
            title="Recommendation Behavior"
            description="Changes save immediately and take effect on your home shelves."
          >
            <SettingsRow
              id="orbit-enable"
              inlineOnMobile
              label="Personalized recommendations"
              description="Enables ORBIT hybrid discovery shelves and recommendation explanations on the homepage."
              scopeBadge="Synced"
              control={({ controlId, descriptionId }) => (
                <Switch
                  id={controlId}
                  aria-describedby={descriptionId}
                  checked={prefs.personalizationEnabled}
                  onCheckedChange={(checked) =>
                    queueOrbitPreferencePatch({ personalizationEnabled: checked })
                  }
                />
              )}
            />

            <SettingsRow
              id="orbit-tracking"
              inlineOnMobile
              label="Detailed behavioral learning"
              description="Records impressions, clicks, and playback depth locally per user to improve ranking accuracy."
              scopeBadge="Synced"
              control={({ controlId, descriptionId }) => (
                <Switch
                  id={controlId}
                  aria-describedby={descriptionId}
                  checked={prefs.detailedTrackingEnabled}
                  onCheckedChange={(checked) =>
                    queueOrbitPreferencePatch({ detailedTrackingEnabled: checked })
                  }
                />
              )}
            />

            <SettingsRow
              id="orbit-exploration"
              label="Controlled discovery share"
              description="Balances familiar taste matches with surprising genres or directors across shelves."
              scopeBadge="Synced"
              disabledReason={
                !prefs.personalizationEnabled
                  ? 'Enable personalized recommendations above to adjust discovery exploration.'
                  : undefined
              }
              control={({ controlId, descriptionId }) => (
                <Select
                  value={String(prefs.explorationRatio)}
                  disabled={!prefs.personalizationEnabled}
                  onValueChange={(val) =>
                    queueOrbitPreferencePatch({ explorationRatio: Number.parseFloat(val) })
                  }
                >
                  <SelectTrigger
                    id={controlId}
                    aria-describedby={descriptionId}
                    className="w-full sm:w-64"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">0% — Pure taste match</SelectItem>
                    <SelectItem value="0.12">12% — Balanced exploration (Recommended)</SelectItem>
                    <SelectItem value="0.2">20% — Curious discovery</SelectItem>
                    <SelectItem value="0.3">30% — Wide exploration</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />

            <SettingsRow
              id="orbit-retention"
              label="Local history retention"
              description="Prunes older ORBIT interaction events and impressions past the selected age immediately and automatically."
              scopeBadge="Synced"
              control={({ controlId, descriptionId }) => (
                <Select
                  value={String(prefs.retentionDays)}
                  onValueChange={(val) =>
                    queueOrbitPreferencePatch({ retentionDays: Number.parseInt(val, 10) })
                  }
                >
                  <SelectTrigger
                    id={controlId}
                    aria-describedby={descriptionId}
                    className="w-full sm:w-52"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="30">30 days</SelectItem>
                    <SelectItem value="90">90 days</SelectItem>
                    <SelectItem value="180">180 days (Recommended)</SelectItem>
                    <SelectItem value="365">365 days</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </SettingsSection>

          <SettingsSection
            title="Privacy & Data Controls"
            description="Resetting or deleting ORBIT data affects only your profile on this Reel server and never changes your Jellyfin library watch history."
          >
            <SettingsRow
              id="orbit-reset-profile"
              label="Reset learned preferences"
              description="Clears your computed taste profile, manual genre/title seeds, and recommendation feedback back to cold start."
              control={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setResetDialog({ scope: scopeKey, open: true, pending: false, error: null });
                  }}
                >
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  <span>Reset learned preferences</span>
                </Button>
              }
            />

            <SettingsRow
              id="orbit-delete-history"
              label="Delete local ORBIT history"
              description="Permanently deletes locally stored ORBIT interaction events, impressions, feedback, and cached profile data."
              control={
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setDeleteDialog({ scope: scopeKey, open: true, pending: false, error: null });
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>Delete local ORBIT history</span>
                </Button>
              }
            />
          </SettingsSection>
        </>
      ) : null}

      {/* Confirm Reset Learned Profile */}
      <AlertDialog
        open={confirmResetOpen}
        onOpenChange={(open) => {
          if (!resettingProfile) {
            setResetDialog({
              scope: scopeKey,
              open,
              pending: false,
              error: open ? resetDialogError : null
            });
          }
        }}
      >
        <AlertDialogContent>
          <DialogHeader>
            <AlertDialogTitle>Reset learned ORBIT preferences?</AlertDialogTitle>
            <AlertDialogDescription>
              This resets your taste profile, manual genre and title seeds, and thumb feedback for{' '}
              {session?.user.Name ?? 'this profile'} back to cold start. Your Jellyfin watch history is unaffected.
            </AlertDialogDescription>
          </DialogHeader>

          {resetDialogError ? (
            <SettingsStatusBanner tone="error" title={resetDialogError} className="mt-4" />
          ) : null}

          <DialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="secondary" disabled={resettingProfile}>
                Cancel
              </Button>
            </AlertDialogCancel>
            <Button
              variant="destructive"
              loading={resettingProfile}
              onClick={() => void handleConfirmResetProfile()}
            >
              Reset preferences
            </Button>
          </DialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm Delete Local History */}
      <AlertDialog
        open={confirmDeleteOpen}
        onOpenChange={(open) => {
          if (!deletingHistory) {
            setDeleteDialog({
              scope: scopeKey,
              open,
              pending: false,
              error: open ? deleteDialogError : null
            });
          }
        }}
      >
        <AlertDialogContent>
          <DialogHeader>
            <AlertDialogTitle>Delete local ORBIT history?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes your locally stored ORBIT interaction events, impressions, feedback, and cached taste profile for{' '}
              {session?.user.Name ?? 'this profile'}. Your Jellyfin library watch history is not altered.
            </AlertDialogDescription>
          </DialogHeader>

          {deleteDialogError ? (
            <SettingsStatusBanner tone="error" title={deleteDialogError} className="mt-4" />
          ) : null}

          <DialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="secondary" disabled={deletingHistory}>
                Cancel
              </Button>
            </AlertDialogCancel>
            <Button
              variant="destructive"
              loading={deletingHistory}
              onClick={() => void handleConfirmDeleteHistory()}
            >
              Delete history
            </Button>
          </DialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {onboardingOpen ? (
        <OrbitOnboardingDialog
          open={onboardingOpen}
          onOpenChange={(open) => setOnboardingDialog({ scope: scopeKey, open })}
          mode="edit"
          initialPreferences={
            prefs
              ? {
                  favoriteGenres: prefs.favoriteGenres,
                  seedItemIds: prefs.seedItemIds,
                  preferredMediaTypes: prefs.preferredMediaTypes
                }
              : undefined
          }
          loading={onboardingSeedQuery.isPending}
          error={
            onboardingSeedQuery.isError
              ? 'Unable to load catalog titles for seed selection.'
              : null
          }
          onRetry={() => void onboardingSeedQuery.refetch()}
          availableItems={onboardingSeedQuery.data ?? []}
          availableGenres={Array.from(
            new Set((onboardingSeedQuery.data ?? []).flatMap((i) => i.Genres ?? []))
          ).sort()}
          onSave={async (payload: {
            favoriteGenres: string[];
            seedItemIds: string[];
            preferredMediaTypes: OrbitMediaType[];
          }) => {
            const capturedScope = scopeKey;
            await updateOrbitPreferences({
              ...payload,
              onboardingCompleted: true,
              onboardingSkipped: false
            });
            if (!mountedRef.current || scopeRef.current !== capturedScope) {
              return;
            }
            await queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
            if (!mountedRef.current || scopeRef.current !== capturedScope) {
              return;
            }
            notify('ORBIT taste seeds updated', { tone: 'success', persistent: false });
          }}
        />
      ) : null}
    </div>
  );
}

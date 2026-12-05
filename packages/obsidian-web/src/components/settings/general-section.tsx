'use client';

import { useState } from 'react';
import { Keyboard, RotateCcw } from 'lucide-react';
import { SpringTabs } from '@/components/obsidian/motion-primitives';
import { notify } from '@/components/obsidian/toast-provider';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  DialogHeader
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  usePreferencesStore,
  type CardDensity,
  type GlassQuality
} from '@/store/preferences-store';
import {
  SettingsRow,
  SettingsSection,
  SettingsStatusBanner
} from './settings-primitives';

const SHORTCUTS: ReadonlyArray<readonly [string, string]> = [
  ['Ctrl+K or /', 'Open quick search'],
  ['Space or K', 'Play or pause video'],
  ['Left / Right or J / L', 'Seek 10 seconds backward / forward'],
  ['Up / Down', 'Adjust volume'],
  ['M', 'Mute or unmute'],
  ['F', 'Toggle fullscreen'],
  ['C', 'Toggle subtitles'],
  ['S', 'Skip active intro or credits segment']
];

export function GeneralSection() {
  const cardDensity = usePreferencesStore((s) => s.cardDensity);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);
  const showTechBadges = usePreferencesStore((s) => s.showTechBadges);
  const reduceMotionOverride = usePreferencesStore((s) => s.reduceMotionOverride);
  const lastError = usePreferencesStore((s) => s.lastError);
  const loadedFromServer = usePreferencesStore((s) => s.loadedFromServer);
  const updatePreferences = usePreferencesStore((s) => s.updatePreferences);
  const resetPreferences = usePreferencesStore((s) => s.resetPreferences);
  const loadPreferences = usePreferencesStore((s) => s.loadPreferences);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const handleConfirmReset = async () => {
    setResetting(true);
    setResetError(null);
    try {
      const ok = await resetPreferences();
      if (!ok) {
        setResetError('Unable to restore default preferences on the server. Please try again.');
        return;
      }
      setConfirmResetOpen(false);
      notify('Preferences restored to Reel defaults', { tone: 'success', persistent: false });
    } catch {
      setResetError('Unable to restore default preferences. Please try again.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {lastError ? (
        <SettingsStatusBanner
          tone="error"
          title={lastError}
          action={
            <Button size="sm" variant="secondary" onClick={() => void loadPreferences()}>
              Retry sync
            </Button>
          }
        />
      ) : null}

      <SettingsSection
        title="Appearance & Interface"
        description="Customize surface translucency, poster layout density, and reduced-motion behavior."
      >
        <SettingsRow
          id="pref-glass-quality"
          label="Liquid Glass fidelity"
          description="Controls translucent blur and desktop optical refraction across floating surfaces."
          scopeBadge="This device"
          control={({ controlId, descriptionId }) => (
            <div id={controlId} aria-describedby={descriptionId}>
              <SpringTabs
                layoutId="obsidian-glass-quality"
                activeId={glassQuality}
                onChange={(val) => void updatePreferences({ glassQuality: val as GlassQuality })}
                items={[
                  { id: 'high', label: 'High' },
                  { id: 'standard', label: 'Standard' },
                  { id: 'reduced', label: 'Solid dark' }
                ]}
              />
            </div>
          )}
        />

        <SettingsRow
          id="pref-card-density"
          label="Card grid density"
          description="Adjusts poster spacing across shelves and library grids."
          scopeBadge="Synced"
          control={({ controlId, descriptionId }) => (
            <div id={controlId} aria-describedby={descriptionId}>
              <SpringTabs
                layoutId="obsidian-card-density"
                activeId={cardDensity}
                onChange={(val) => void updatePreferences({ cardDensity: val as CardDensity })}
                items={[
                  { id: 'comfortable', label: 'Comfortable' },
                  { id: 'compact', label: 'Compact' }
                ]}
              />
            </div>
          )}
        />

        <SettingsRow
          id="pref-tech-badges"
          inlineOnMobile
          label="Show 4K badges on posters"
          description="Displays clean corner resolution markers when 4K streams are available."
          scopeBadge="Synced"
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={showTechBadges}
              onCheckedChange={(checked) => void updatePreferences({ showTechBadges: checked })}
            />
          )}
        />

        <SettingsRow
          id="pref-reduce-motion"
          inlineOnMobile
          label="Reduce animations"
          description="Replaces spring motion and visual effects with subtle cross-fades across Reel."
          scopeBadge="This device"
          control={({ controlId, descriptionId }) => (
            <Switch
              id={controlId}
              aria-describedby={descriptionId}
              checked={reduceMotionOverride}
              onCheckedChange={(checked) =>
                void updatePreferences({ reduceMotionOverride: checked })
              }
            />
          )}
        />
      </SettingsSection>

      <SettingsSection
        title="Preferences Storage & Reset"
        description="Preferences are scoped to your active profile and synced to Jellyfin DisplayPreferences when supported."
      >
        <SettingsRow
          id="pref-sync-mode"
          label="Synchronization status"
          description={
            loadedFromServer
              ? 'Synced settings follow your Jellyfin account across browsers; device appearance choices stay scoped per device and profile.'
              : 'Your preferences are safely persisted per profile on this browser. Jellyfin DisplayPreferences sync is currently unavailable.'
          }
          control={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={loadedFromServer ? 'success' : 'neutral'}>
                {loadedFromServer ? 'Jellyfin DisplayPreferences' : 'Device-only storage'}
              </Badge>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void loadPreferences()}
              >
                Refresh
              </Button>
            </div>
          }
        />

        <SettingsRow
          id="pref-reset-defaults"
          label="Restore default preferences"
          description="Resets appearance, streaming bitrate, subtitle styling, and language preferences back to Reel defaults."
          control={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setResetError(null);
                setConfirmResetOpen(true);
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Reset defaults</span>
            </Button>
          }
        />
      </SettingsSection>

      <SettingsSection
        title="Keyboard Shortcuts"
        description="Works across Reel browse views and fullscreen video playback."
        action={
          <span className="inline-flex items-center gap-1 text-xs text-text-muted">
            <Keyboard className="size-3.5" aria-hidden="true" />
            <span>Desktop</span>
          </span>
        }
      >
        <div className="grid gap-2 p-4 sm:grid-cols-2 sm:p-5 text-xs">
          {SHORTCUTS.map(([key, action]) => (
            <div
              key={key}
              className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-white/[0.08] bg-elevated/45 px-3.5 py-2.5"
            >
              <span className="text-text-secondary min-w-0 truncate">{action}</span>
              <kbd className="shrink-0 rounded bg-elevated px-2 py-0.5 font-mono text-[11px] font-medium text-text-primary border border-white/10">
                {key}
              </kbd>
            </div>
          ))}
        </div>
      </SettingsSection>

      <AlertDialog
        open={confirmResetOpen}
        onOpenChange={(open) => {
          if (!resetting) {
            setConfirmResetOpen(open);
            if (!open) setResetError(null);
          }
        }}
      >
        <AlertDialogContent
          footer={
            <AlertDialogFooter>
              <AlertDialogCancel asChild>
                <Button variant="secondary" disabled={resetting}>
                  Cancel
                </Button>
              </AlertDialogCancel>
              <Button loading={resetting} onClick={() => void handleConfirmReset()}>
                Restore defaults
              </Button>
            </AlertDialogFooter>
          }
        >
          <DialogHeader className="pr-0">
            <AlertDialogTitle className="leading-tight [@media(max-height:360px)]:text-lg">Restore default Reel preferences?</AlertDialogTitle>
            <AlertDialogDescription>
              This resets your visual layout, streaming quality cap, audio/subtitle defaults, and subtitle styling to factory values. Your ORBIT profile and library data remain untouched.
            </AlertDialogDescription>
          </DialogHeader>

          {resetError ? (
            <SettingsStatusBanner tone="error" title={resetError} className="mt-4" />
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getScopedPrefsKey, sanitizePreferences, usePreferencesStore } from '../preferences-store';
import { useAuthStore } from '../auth-store';
import { useToastStore } from '@/components/obsidian/toast-provider';

const { getPrefs, update } = vi.hoisted(() => ({
  getPrefs: vi.fn(),
  update: vi.fn()
}));

vi.mock('@jellyfin/sdk/lib/utils/api/display-preference-api', () => ({
  getDisplayPreferenceApi: () => ({
    getDisplayPreferences: getPrefs,
    updateDisplayPreferences: update
  })
}));

describe('preference persistence & isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    usePreferencesStore.getState().resetForSessionChange();
    usePreferencesStore.setState({
      loadedFromServer: true,
      autoPlayNext: true,
      showTechBadges: true
    });
    useToastStore.setState({ toasts: [] });
    useAuthStore.setState({
      getApi: () =>
        ({}) as ReturnType<typeof useAuthStore.getState>['getApi'] extends () => infer T
          ? NonNullable<T>
          : never,
      getActiveServer: () => ({
        url: 'https://srv-a.local',
        id: 'srv-a',
        name: 'Server A',
        version: '10.10.0',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      }),
      getActiveSession: () => ({ accessToken: 'test', user: { Id: 'test-user' } })
    });
  });

  it('updates immediately then rolls back failed supported server saves', async () => {
    update.mockRejectedValueOnce(new Error('offline'));
    const pending = usePreferencesStore.getState().updatePreferences({ autoPlayNext: false });
    expect(usePreferencesStore.getState().autoPlayNext).toBe(false);
    const ok = await pending;
    expect(ok).toBe(false);
    expect(usePreferencesStore.getState().autoPlayNext).toBe(true);
    expect(usePreferencesStore.getState().syncStatus).toBe('error');
    expect(useToastStore.getState().toasts.at(-1)?.tone).toBe('error');
  });

  it('serializes rapid saves and preserves unrelated newer changes on failure', async () => {
    update.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    await Promise.all([
      usePreferencesStore.getState().updatePreferences({ autoPlayNext: false }),
      usePreferencesStore.getState().updatePreferences({ showTechBadges: false })
    ]);
    expect(usePreferencesStore.getState().autoPlayNext).toBe(true);
    expect(usePreferencesStore.getState().showTechBadges).toBe(false);
    const saved = JSON.parse(
      update.mock.calls[1]![0].displayPreferencesDto.CustomPrefs['obsidian.preferences']
    );
    expect(saved.autoPlayNext).toBe(true);
    expect(saved.showTechBadges).toBe(false);
  });

  it('restores the saved value when two rapid edits to the same setting both fail', async () => {
    update.mockRejectedValue(new Error('offline'));
    await Promise.all([
      usePreferencesStore.getState().updatePreferences({ autoPlayNext: false }),
      usePreferencesStore.getState().updatePreferences({ autoPlayNext: false })
    ]);
    expect(usePreferencesStore.getState().autoPlayNext).toBe(true);
  });

  it('preserves local preferences when server persistence is unsupported without repeating warnings', async () => {
    usePreferencesStore.setState({ loadedFromServer: false });
    update.mockRejectedValue(new Error('unsupported'));
    const ok1 = await usePreferencesStore.getState().updatePreferences({ autoPlayNext: false });
    expect(ok1).toBe(true);
    expect(usePreferencesStore.getState().autoPlayNext).toBe(false);
    expect(usePreferencesStore.getState().syncStatus).toBe('local_only');
    expect(useToastStore.getState().toasts.at(-1)?.message).toContain('saved on this device');

    // Subsequent edits in the same local-only session do not spam duplicate warning toasts
    const countBefore = useToastStore.getState().toasts.length;
    await usePreferencesStore.getState().updatePreferences({ showTechBadges: false });
    expect(useToastStore.getState().toasts.length).toBe(countBefore);
  });

  it('isolates scoped localStorage preferences cleanly across users on the same browser', async () => {
    update.mockResolvedValue(undefined);
    getPrefs.mockResolvedValue({ data: { CustomPrefs: {} } });

    await usePreferencesStore.getState().loadPreferences();
    await usePreferencesStore.getState().updatePreferences({
      cardDensity: 'compact',
      preferredAudioLang: 'jpn',
      glassQuality: 'reduced'
    });

    const userAKey = getScopedPrefsKey('https://srv-a.local', 'test-user');
    expect(userAKey).toContain('test-user');
    expect(window.localStorage.getItem(userAKey!)).toContain('compact');

    // Switch to User B with empty server DisplayPreferences
    usePreferencesStore.getState().resetForSessionChange();
    useAuthStore.setState({
      getActiveSession: () => ({ accessToken: 'tok-b', user: { Id: 'user-b' } })
    });
    await usePreferencesStore.getState().loadPreferences();

    expect(usePreferencesStore.getState().cardDensity).toBe('comfortable');
    expect(usePreferencesStore.getState().preferredAudioLang).toBe('');
    expect(usePreferencesStore.getState().glassQuality).toBe('high');

    // Switch back to User A -> User A's scoped prefs restore intact
    usePreferencesStore.getState().resetForSessionChange();
    useAuthStore.setState({
      getActiveSession: () => ({ accessToken: 'test', user: { Id: 'test-user' } })
    });
    await usePreferencesStore.getState().loadPreferences();
    expect(usePreferencesStore.getState().cardDensity).toBe('compact');
    expect(usePreferencesStore.getState().preferredAudioLang).toBe('jpn');
  });

  it('cancels stale in-flight writes when resetForSessionChange fires during profile switch', async () => {
    let releaseSave!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    update.mockReturnValueOnce(gate);

    const inFlight = usePreferencesStore.getState().updatePreferences({ autoPlayNext: false });
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    usePreferencesStore.getState().resetForSessionChange();
    useAuthStore.setState({
      getActiveSession: () => ({ accessToken: 'tok-b', user: { Id: 'user-b' } })
    });

    releaseSave();
    const result = await inFlight;
    expect(result).toBe(false);
    expect(usePreferencesStore.getState().autoPlayNext).toBe(true);
    expect(usePreferencesStore.getState().activeScopeKey).toBeNull();
  });

  it('sanitizes out-of-range inputs and blocks resetPreferences confirmation on server failure', async () => {
    const clean = sanitizePreferences({
      subtitleScale: 42,
      maxStreamingBitrate: 500,
      cardDensity: 'invalid' as unknown as 'comfortable'
    });
    expect(clean.subtitleScale).toBe(1.6);
    expect(clean.maxStreamingBitrate).toBe(1_000_000);
    expect(clean.cardDensity).toBe('comfortable');

    update.mockRejectedValueOnce(new Error('500'));
    const failedReset = await usePreferencesStore.getState().resetPreferences();
    expect(failedReset).toBe(false);

    update.mockResolvedValueOnce(undefined);
    const okReset = await usePreferencesStore.getState().resetPreferences();
    expect(okReset).toBe(true);
    expect(usePreferencesStore.getState().syncStatus).toBe('synced');
    expect(usePreferencesStore.getState().lastSavedAt).not.toBeNull();
  });

  it('migrates legacy subtitleBackdrop into Reel Captions presets and persists appearance tuning per user', async () => {
    const migratedOutline = sanitizePreferences({ subtitleBackdrop: 'outline' });
    expect(migratedOutline.subtitlePreset).toBe('classic-cinema');
    expect(migratedOutline.subtitleBackgroundOpacity).toBe(0);

    const migratedMinimal = sanitizePreferences({ subtitleBackdrop: 'none' });
    expect(migratedMinimal.subtitlePreset).toBe('minimal');

    update.mockResolvedValue(undefined);
    await usePreferencesStore.getState().loadPreferences();
    const ok = await usePreferencesStore.getState().updatePreferences({
      subtitlePreset: 'high-contrast',
      subtitleScale: 1.2,
      subtitleTimingOffsetSec: 0.6,
      subtitleSpeakerAccent: false
    });
    expect(ok).toBe(true);
    const savedState = usePreferencesStore.getState();
    expect(savedState.subtitlePreset).toBe('high-contrast');
    expect(savedState.subtitleScale).toBe(1.2);
    expect(savedState.subtitleTimingOffsetSec).toBe(0.6);
    expect(savedState.subtitleSpeakerAccent).toBe(false);
  });

  it('clears pendingCount and ignores stale server load responses on direct account switch (BH-16)', async () => {
    let releaseSaveA!: () => void;
    const pendingSaveA = new Promise<void>((resolve) => {
      releaseSaveA = resolve;
    });
    update.mockReturnValueOnce(pendingSaveA);

    const savePromise = usePreferencesStore.getState().updatePreferences({ cardDensity: 'compact' });
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(usePreferencesStore.getState().pendingCount).toBe(1);

    let resolveLoadA!: (val: { data: { CustomPrefs: Record<string, string> } }) => void;
    const pendingLoadA = new Promise<{ data: { CustomPrefs: Record<string, string> } }>((resolve) => {
      resolveLoadA = resolve;
    });
    getPrefs.mockReturnValueOnce(pendingLoadA);
    const loadA = usePreferencesStore.getState().loadPreferences();

    useAuthStore.setState({
      getActiveSession: () => ({ accessToken: 'tok-b', user: { Id: 'user-b' } })
    });
    getPrefs.mockResolvedValueOnce({
      data: { CustomPrefs: { 'obsidian.preferences': JSON.stringify({ cardDensity: 'comfortable' }) } }
    });
    await usePreferencesStore.getState().loadPreferences();

    expect(usePreferencesStore.getState().pendingCount).toBe(0);
    expect(usePreferencesStore.getState().syncStatus).toBe('synced');
    expect(usePreferencesStore.getState().cardDensity).toBe('comfortable');

    resolveLoadA({
      data: { CustomPrefs: { 'obsidian.preferences': JSON.stringify({ cardDensity: 'compact' }) } }
    });
    releaseSaveA();
    await Promise.all([loadA, savePromise]);

    expect(usePreferencesStore.getState().cardDensity).toBe('comfortable');
    expect(usePreferencesStore.getState().activeScopeKey).toContain('user-b');
  });

  it('BH-83: rolls back when initial loadPreferences finishes before a queued updatePreferences fails', async () => {
    usePreferencesStore.getState().resetForSessionChange();
    let resolveLoad!: (val: { data: { CustomPrefs: Record<string, string> } }) => void;
    getPrefs.mockReturnValueOnce(
      new Promise<{ data: { CustomPrefs: Record<string, string> } }>((resolve) => {
        resolveLoad = resolve;
      })
    );
    update.mockRejectedValueOnce(new Error('save failed'));

    const loading = usePreferencesStore.getState().loadPreferences();
    // User toggles setting before loadPreferences settles (loadedFromServer is initially false).
    const saving = usePreferencesStore.getState().updatePreferences({ autoPlayNext: false });

    resolveLoad({
      data: { CustomPrefs: { 'obsidian.preferences': JSON.stringify({ autoPlayNext: true }) } }
    });
    await loading;
    const saved = await saving;

    expect(saved).toBe(false);
    expect(usePreferencesStore.getState().loadedFromServer).toBe(true);
    expect(usePreferencesStore.getState().autoPlayNext).toBe(true);
    expect(usePreferencesStore.getState().syncStatus).toBe('error');
  });
});

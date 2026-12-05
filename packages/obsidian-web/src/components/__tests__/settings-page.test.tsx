import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SettingsPage from '@/app/settings/page';
import { OrbitOnboardingDialog } from '@/components/orbit/orbit-onboarding-dialog';
import { AdministrationSection } from '@/components/settings/administration-section';
import { AccountSection } from '@/components/settings/account-section';
import { PersonalizationSection } from '@/components/settings/personalization-section';
import { useToastStore } from '@/components/obsidian/toast-provider';
import * as orbitClient from '@/orbit/client/orbit-client';
import { useAuthStore } from '@/store/auth-store';
import { usePreferencesStore } from '@/store/preferences-store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn()
  })
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    return function MockDynamic() {
      return null;
    };
  }
}));

vi.mock('@/components/settings/system-update-section', () => ({
  SystemUpdateSection: () => null
}));

vi.mock('@/components/orbit/seerr-admin-settings', () => ({
  SeerrAdminSettings: () => null
}));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('Settings UI architecture, permissions, and onboarding', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/settings');
    usePreferencesStore.getState().resetForSessionChange();
    useAuthStore.setState({
      initialized: true,
      initializing: false,
      servers: [
        {
          url: 'https://jf.unit.local',
          id: 'srv-unit',
          name: 'Unit JF',
          version: '10.10.0',
          startupWizardCompleted: true,
          quickConnectEnabled: false,
          branding: {},
          publicUsers: []
        }
      ],
      activeServerUrl: 'https://jf.unit.local',
      sessions: {
        'https://jf.unit.local': {
          accessToken: 'tok-user',
          user: {
            Id: 'user-1',
            Name: 'StandardUser',
            Policy: {
              IsAdministrator: false,
              AuthenticationProviderId: 'default',
              PasswordResetProviderId: 'default'
            }
          }
        }
      }
    });
  });

  it('hides Administration from non-admins even when ?section=administration is requested', () => {
    window.history.replaceState(null, '', '/settings?section=administration');
    renderWithQuery(<SettingsPage />);

    expect(screen.getByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Administration/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'General', level: 2 })).toBeInTheDocument();
  });

  it('reveals Administration for administrators and wires accessible switch descriptions', () => {
    useAuthStore.setState({
      sessions: {
        'https://jf.unit.local': {
          accessToken: 'tok-admin',
          user: {
            Id: 'admin-1',
            Name: 'AdminUser',
            Policy: {
              IsAdministrator: true,
              AuthenticationProviderId: 'default',
              PasswordResetProviderId: 'default'
            }
          }
        }
      }
    });

    renderWithQuery(<SettingsPage />);

    const desktopNav = screen.getByRole('navigation', { name: 'Settings categories' });
    expect(desktopNav).toHaveTextContent('Administration');

    const techSwitch = screen.getByRole('switch', { name: /Show 4K badges on posters/i });
    const descId = techSwitch.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId!)).toHaveTextContent('4K streams are available');
  });

  it('keeps restore defaults confirmation open and shows inline error if reset fails', async () => {
    const resetSpy = vi.fn().mockResolvedValue(false);
    usePreferencesStore.setState({ resetPreferences: resetSpy });

    renderWithQuery(<SettingsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Reset defaults/i }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Restore defaults/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to restore default preferences/i);
    });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('pre-populates existing taste seeds and preserves edit-mode Cancel in OrbitOnboardingDialog', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('Network write failed')).mockResolvedValueOnce(undefined);
    const onOpenChange = vi.fn();

    renderWithQuery(
      <OrbitOnboardingDialog
        open
        onOpenChange={onOpenChange}
        mode="edit"
        initialPreferences={{
          favoriteGenres: ['Sci-Fi'],
          seedItemIds: ['m-1'],
          preferredMediaTypes: ['Movie']
        }}
        availableGenres={['Sci-Fi', 'Drama', 'Thriller']}
        availableItems={[
          { Id: 'm-1', Name: 'Solaris Echo', Type: 'Movie' },
          { Id: 'm-2', Name: 'Horizon Nine', Type: 'Movie' }
        ]}
        onSave={onSave}
      />
    );

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip for now' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mostly Movies' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Sci-Fi' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network write failed');
    });
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('BH-83: ignores in-flight AdministrationSection evaluation & rebuild results after account switch', async () => {
    useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
    useAuthStore.setState({
      sessions: {
        'https://jf.unit.local': {
          accessToken: 'tok-admin-a',
          user: {
            Id: 'admin-a',
            Name: 'AdminA',
            Policy: {
              IsAdministrator: true,
              AuthenticationProviderId: 'default',
              PasswordResetProviderId: 'default'
            }
          }
        }
      }
    });

    let resolveEval!: (value: Awaited<ReturnType<typeof orbitClient.fetchOrbitStatus>>) => void;
    const statusSpy = vi.spyOn(orbitClient, 'fetchOrbitStatus').mockImplementation((withBaselines) => {
      if (withBaselines) {
        return new Promise((resolve) => {
          resolveEval = resolve;
        });
      }
      return Promise.resolve({
        modelVersion: 'orbit-v1',
        semanticProvider: 'local',
        indexedItems: 10,
        embeddedItems: 10,
        lastSyncAt: Date.now(),
        lastWorkerRunAt: Date.now(),
        latency: { p50Ms: 12, p95Ms: 24, sampleCount: 1 },
        metrics: { clickThroughRate: 0.5, catalogCoverage: 0.8 },
        baselines: []
      } as unknown as Awaited<ReturnType<typeof orbitClient.fetchOrbitStatus>>);
    });

    try {
      renderWithQuery(<AdministrationSection />);
      const evalBtn = await screen.findByRole('button', { name: /Run evaluation/i });
      fireEvent.click(evalBtn);

      // Switch admin account while offline benchmark evaluation is still running
      act(() => {
        useAuthStore.setState({
          sessions: {
            'https://jf.unit.local': {
              accessToken: 'tok-admin-b',
              user: {
                Id: 'admin-b',
                Name: 'AdminB',
                Policy: {
                  IsAdministrator: true,
                  AuthenticationProviderId: 'default',
                  PasswordResetProviderId: 'default'
                }
              }
            }
          }
        });
      });

      await act(async () => {
        resolveEval({
          modelVersion: 'orbit-v1',
          semanticProvider: 'local',
          indexedItems: 10,
          embeddedItems: 10,
          lastSyncAt: Date.now(),
          lastWorkerRunAt: Date.now(),
          latency: { p50Ms: 12, p95Ms: 24, sampleCount: 1 },
          metrics: { clickThroughRate: 0.5, catalogCoverage: 0.8 },
          baselines: [
            {
              name: 'orbit_hybrid',
              recallAt10: 0.72,
              ndcgAt10: 0.68,
              intraListDiversity: 0.55
            }
          ]
        } as unknown as Awaited<ReturnType<typeof orbitClient.fetchOrbitStatus>>);
        await Promise.resolve();
      });

      expect(screen.queryByTestId('orbit-eval-result')).not.toBeInTheDocument();
      expect(useToastStore.getState().toasts).toHaveLength(0);
    } finally {
      statusSpy.mockRestore();
    }
  });

  it('BH-85: isolates PersonalizationSection queued preference writes and errors across user switch', async () => {
    useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
    const makePrefs = (enabled: boolean) => ({
      personalizationEnabled: enabled,
      detailedTrackingEnabled: true,
      explorationRatio: 0.12,
      retentionDays: 180,
      favoriteGenres: [] as string[],
      seedItemIds: [] as string[],
      preferredMediaTypes: ['Movie', 'Series'] as ('Movie' | 'Series')[],
      onboardingCompleted: true,
      onboardingSkipped: false
    });
    const makeStatus = (enabled: boolean) =>
      ({
        modelVersion: 'orbit-v1',
        semanticProvider: 'local',
        indexedItems: 10,
        embeddedItems: 10,
        accessibleItems: 10,
        eventCount: 5,
        feedbackCount: 1,
        confidence: { tier: 'high', score: 0.9 },
        lastSyncAt: Date.now(),
        lastWorkerRunAt: Date.now(),
        latency: { p50Ms: 10, p95Ms: 20, sampleCount: 1 },
        metrics: { qualifiedDiscoveryRate: 0.6 },
        preferences: makePrefs(enabled)
      }) as unknown as Awaited<ReturnType<typeof orbitClient.fetchOrbitStatus>>;

    useAuthStore.setState({
      sessions: {
        'https://jf.unit.local': {
          accessToken: 'tok-user-a',
          user: {
            Id: 'user-a',
            Name: 'UserA',
            Policy: {
              IsAdministrator: false,
              AuthenticationProviderId: 'default',
              PasswordResetProviderId: 'default'
            }
          }
        }
      }
    });

    let rejectUpdate!: (err: Error) => void;
    const statusSpy = vi.spyOn(orbitClient, 'fetchOrbitStatus').mockImplementation(async () => {
      const uid = useAuthStore.getState().getActiveSession()?.user.Id;
      return makeStatus(uid === 'user-a');
    });
    const updateSpy = vi.spyOn(orbitClient, 'updateOrbitPreferences').mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectUpdate = reject;
        })
    );

    try {
      renderWithQuery(<PersonalizationSection />);
      const toggle = await screen.findByRole('switch', { name: /Personalized recommendations/i });
      expect(toggle).toHaveAttribute('aria-checked', 'true');

      fireEvent.click(toggle);
      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledTimes(1);
      });

      act(() => {
        useAuthStore.setState({
          sessions: {
            'https://jf.unit.local': {
              accessToken: 'tok-user-b',
              user: {
                Id: 'user-b',
                Name: 'UserB',
                Policy: {
                  IsAdministrator: false,
                  AuthenticationProviderId: 'default',
                  PasswordResetProviderId: 'default'
                }
              }
            }
          }
        });
      });

      await waitFor(() => {
        expect(screen.getByRole('switch', { name: /Personalized recommendations/i })).toHaveAttribute(
          'aria-checked',
          'false'
        );
      });

      await act(async () => {
        rejectUpdate(new Error('Stale User A write error'));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(useToastStore.getState().toasts).toHaveLength(0);
      expect(screen.getByRole('switch', { name: /Personalized recommendations/i })).toHaveAttribute(
        'aria-checked',
        'false'
      );
    } finally {
      statusSpy.mockRestore();
      updateSpy.mockRestore();
    }
  });

  it('BH-85: hides Remove on locked servers and scopes AccountSection sign-out errors per user', async () => {
    let rejectLogout!: (err: Error) => void;
    const logoutSpy = vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          rejectLogout = reject;
        })
    );
    useAuthStore.setState({
      runtimeConfig: {
        defaultServerUrls: ['https://jf.unit.local', 'https://second.unit.local'],
        allowServerSelection: false
      },
      servers: [
        {
          url: 'https://jf.unit.local',
          id: 'srv-unit',
          name: 'Unit JF',
          version: '10.10.0',
          startupWizardCompleted: true,
          quickConnectEnabled: false,
          branding: {},
          publicUsers: []
        },
        {
          url: 'https://second.unit.local',
          id: 'srv-second',
          name: 'Second Locked JF',
          version: '10.10.0',
          startupWizardCompleted: true,
          quickConnectEnabled: false,
          branding: {},
          publicUsers: []
        }
      ],
      logout: logoutSpy
    });

    renderWithQuery(<AccountSection />);

    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    expect(screen.getByText('Configured')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toBeInTheDocument();

    const buttons = screen.getAllByRole('button', { name: 'Sign out' });
    fireEvent.click(buttons[buttons.length - 1]!);

    // Switch session while logout() is still pending
    act(() => {
      useAuthStore.setState({
        sessions: {
          'https://jf.unit.local': {
            accessToken: 'tok-user-2',
            user: {
              Id: 'user-2',
              Name: 'SecondUser',
              Policy: {
                IsAdministrator: false,
                AuthenticationProviderId: 'default',
                PasswordResetProviderId: 'default'
              }
            }
          }
        }
      });
    });

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await act(async () => {
      rejectLogout(new Error('Network logout failure'));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/Unable to sign out cleanly/i)).not.toBeInTheDocument();
  });
});

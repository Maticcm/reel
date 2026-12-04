import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SettingsPage from '@/app/settings/page';
import { OrbitOnboardingDialog } from '@/components/orbit/orbit-onboarding-dialog';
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
});

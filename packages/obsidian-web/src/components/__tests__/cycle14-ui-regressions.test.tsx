import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BaseItemKind, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeroBillboard } from '@/components/media/hero-billboard';
import { useAuthStore } from '@/store/auth-store';
import { useWatchlistStore } from '@/store/watchlist-store';

function seedAuth() {
  const serverUrl = 'https://jf-c14.local';
  useAuthStore.setState({
    initialized: true,
    initializing: false,
    servers: [
      {
        id: 'srv-c14',
        name: 'Cycle 14 JF',
        url: serverUrl,
        version: '10.10.1',
        startupWizardCompleted: true,
        quickConnectEnabled: false,
        branding: {},
        publicUsers: []
      }
    ],
    activeServerUrl: serverUrl,
    sessions: {
      [serverUrl]: {
        accessToken: 'tok-c14',
        user: {
          Id: 'user-c14',
          Name: 'C14Tester',
          Policy: {
            IsAdministrator: false,
            AuthenticationProviderId: 'default',
            PasswordResetProviderId: 'default'
          }
        }
      }
    }
  });
}

describe('Cycle 14 UI regressions (BH-54)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    seedAuth();
    useWatchlistStore.setState({ myListIds: [], userDataOverrides: {} });
  });

  it('BH-54: HeroBillboard falls back to visible heading when clear-logo errors, hides duplicate alt text, and encodes href IDs', async () => {
    const items: BaseItemDto[] = [
      {
        Id: 'item 1/cut',
        Name: 'Solaris Director Cut',
        Type: BaseItemKind.Movie,
        ImageTags: {
          Logo: 'logo-tag-1',
          Backdrop: 'backdrop-tag-1'
        }
      },
      {
        Id: 'item-2',
        Name: 'Stalker',
        Type: BaseItemKind.Movie,
        ImageTags: {
          Logo: 'logo-tag-2',
          Backdrop: 'backdrop-tag-2'
        }
      }
    ];

    render(<HeroBillboard items={items} />);

    // Play & More info links properly encode item IDs
    expect(screen.getByRole('link', { name: 'Play' })).toHaveAttribute(
      'href',
      '/watch/item%201%2Fcut'
    );
    expect(screen.getByRole('link', { name: 'More info' })).toHaveAttribute(
      'href',
      '/item/item%201%2Fcut'
    );

    // Initially displays decorative clear-logo (alt="") + sr-only h1 (no duplicate announcement)
    const logoImg = document.querySelector('img[src*="Logo"]') as HTMLImageElement | null;
    expect(logoImg).not.toBeNull();
    expect(logoImg).toHaveAttribute('alt', '');

    const hiddenHeading = screen.getByRole('heading', { level: 1, name: 'Solaris Director Cut' });
    expect(hiddenHeading).toHaveClass('sr-only');

    // Breaking the clear-logo image falls back to a visible obsidian-type-hero h1
    fireEvent.error(logoImg!);
    expect(document.querySelector('img[src*="Logo"]')).toBeNull();
    const visibleHeading = screen.getByRole('heading', { level: 1, name: 'Solaris Director Cut' });
    expect(visibleHeading).not.toHaveClass('sr-only');
    expect(visibleHeading).toHaveClass('obsidian-type-hero');

    // Switching to another slide with its own logo URL restores the logo cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Show Stalker' }));
    await waitFor(() => {
      const nextLogoImg = document.querySelector('img[src*="item-2"][src*="Logo"]');
      expect(nextLogoImg).not.toBeNull();
      expect(nextLogoImg).toHaveAttribute('alt', '');
    });
  });
});

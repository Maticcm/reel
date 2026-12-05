import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeerrAdminSettings } from '@/components/orbit/seerr-admin-settings';
import { useToastStore } from '@/components/obsidian/toast-provider';
import * as orbitClient from '@/orbit/client/orbit-client';
import type { SeerrAdminConfigPublic } from '@/orbit/seerr/types';

function makeConfig(overrides: Partial<SeerrAdminConfigPublic> = {}): SeerrAdminConfigPublic {
  return {
    enabled: true,
    baseUrl: 'http://seerr.local:5055',
    hasApiKey: true,
    externalRecsEnabled: true,
    mixInExistingShelves: false,
    externalQuotaRatio: 0.25,
    requestPolicy: 'mapped_user_only',
    allowNonAdminRequests: true,
    autoRequestEnabled: false,
    autoRequestQuotaDaily: 5,
    syncIntervalMinutes: 15,
    cacheTtlMinutes: 60,
    lastHealthStatus: null,
    lastHealthCheckedAt: null,
    lastError: null,
    updatedAt: 1700000000000,
    ...overrides
  };
}

describe('SeerrAdminSettings session & unmount isolation (BH-85)', () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
    vi.restoreAllMocks();
  });

  it('remounts SeerrAdminForm across admin user switches on the same server and ignores stale test responses', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    const fetchConfigSpy = vi
      .spyOn(orbitClient, 'fetchSeerrAdminConfig')
      .mockResolvedValue(makeConfig());

    let resolveTest!: (res: { ok: boolean; message: string; checkedAt: number; latencyMs?: number }) => void;
    const testSpy = vi.spyOn(orbitClient, 'testSeerrConnection').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveTest = resolve;
        })
    );

    try {
      const { rerender } = render(
        <QueryClientProvider client={client}>
          <SeerrAdminSettings isAdmin serverUrl="https://jf.unit.local" userId="admin-a" />
        </QueryClientProvider>
      );

      const apiKeyInput = await screen.findByPlaceholderText(/enter new key to replace/i);
      fireEvent.change(apiKeyInput, { target: { value: 'admin-a-secret-key' } });
      expect(apiKeyInput).toHaveValue('admin-a-secret-key');

      const testButton = screen.getByRole('button', { name: /Test Connection/i });
      fireEvent.click(testButton);
      expect(testSpy).toHaveBeenCalledTimes(1);

      // Switch to another administrator on the same Jellyfin server while testConnection is still in flight
      rerender(
        <QueryClientProvider client={client}>
          <SeerrAdminSettings isAdmin serverUrl="https://jf.unit.local" userId="admin-b" />
        </QueryClientProvider>
      );

      await waitFor(() => {
        expect(fetchConfigSpy).toHaveBeenCalledTimes(2);
      });

      // Unsaved secret input from Admin A must NOT remain visible to Admin B
      const adminBInput = await screen.findByPlaceholderText(/enter new key to replace/i);
      expect(adminBInput).toHaveValue('');

      // Settle Admin A's stale connection test — Admin B must not receive stale result banner or toast
      await act(async () => {
        resolveTest({ ok: false, message: 'Stale Admin A probe failure', checkedAt: Date.now() });
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.queryByText('Stale Admin A probe failure')).not.toBeInTheDocument();
      expect(useToastStore.getState().toasts).toHaveLength(0);
    } finally {
      fetchConfigSpy.mockRestore();
      testSpy.mockRestore();
    }
  });
});

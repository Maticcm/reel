import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store/auth-store';
import { useToastStore } from '@/components/obsidian/toast-provider';
import { SystemUpdateSection } from '../settings/system-update-section';

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('SystemUpdateSection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    const serverEntry = {
      id: 'srv-1',
      name: 'Home',
      url: 'https://jellyfin.local',
      version: '10.9.11',
      startupWizardCompleted: true,
      quickConnectEnabled: true,
      branding: {},
      publicUsers: []
    };
    const storedSession = {
      accessToken: 'admin-tok',
      user: {
        Id: 'u-admin',
        Name: 'Admin',
        Policy: {
          IsAdministrator: true,
          AuthenticationProviderId: 'default',
          PasswordResetProviderId: 'default'
        }
      }
    };
    useAuthStore.setState({
      initialized: true,
      runtimeConfig: { defaultServerUrls: [serverEntry.url], allowServerSelection: true },
      servers: [serverEntry],
      activeServerUrl: serverEntry.url,
      sessions: { [serverEntry.url]: storedSession }
    });
  });

  it('displays upstream commits, Update & Restart confirmation dialog, and triggers webhook updates', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            checkedAt: '2026-12-04T15:00:00Z',
            mode: 'webhook',
            canTriggerUpdate: true,
            updateAvailable: true,
            build: {
              version: '1.0.0',
              commitSha: '1111111222222',
              shortSha: '1111111',
              buildTime: null,
              repo: 'Maticcm/reel',
              branch: 'main'
            },
            latestRelease: null,
            latestCommit: {
              sha: 'aaaaaaa111111',
              shortSha: 'aaaaaaa',
              message: 'feat: enhance Reel Captions contrast',
              authorName: 'Matic',
              date: '2026-12-04T14:55:00Z',
              url: 'https://github.com/Maticcm/reel/commit/aaaaaaa'
            },
            recentCommits: [
              {
                sha: 'aaaaaaa111111',
                shortSha: 'aaaaaaa',
                message: 'feat: enhance Reel Captions contrast',
                authorName: 'Matic',
                date: '2026-12-04T14:55:00Z',
                url: 'https://github.com/Maticcm/reel/commit/aaaaaaa'
              }
            ],
            checkError: null,
            job: {
              id: null,
              state: 'idle',
              mode: 'webhook',
              startedAt: null,
              finishedAt: null,
              targetVersion: null,
              targetSha: null,
              message: null,
              error: null,
              logs: []
            },
            manualCommands: {
              dockerCompose: 'docker compose up -d --build',
              hostGit: 'git pull && pnpm build'
            }
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            job: {
              id: 'upd-1',
              state: 'updating',
              mode: 'webhook',
              startedAt: '2026-12-04T15:01:00Z',
              finishedAt: null,
              targetVersion: '1.0.0',
              targetSha: 'aaaaaaa',
              message: 'Update triggered via webhook.',
              error: null,
              logs: ['[15:01:00] Sending POST update trigger']
            }
          }),
          { status: 202 }
        )
      );

    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<SystemUpdateSection />);

    await waitFor(() => {
      expect(screen.getByText('Update available')).toBeInTheDocument();
    });
    expect(screen.getByText('feat: enhance Reel Captions contrast')).toBeInTheDocument();

    const updateBtn = screen.getByRole('button', { name: /Update & Restart/i });
    expect(updateBtn).toBeEnabled();
    fireEvent.click(updateBtn);

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Start update/i }));

    await waitFor(() => {
      expect(screen.getByText('Update triggered via webhook.')).toBeInTheDocument();
    });
  });

  it('shows manual CLI update instructions when auto-update mode is manual', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            checkedAt: '2026-12-04T15:00:00Z',
            mode: 'manual',
            canTriggerUpdate: false,
            updateAvailable: false,
            build: {
              version: '1.0.0',
              commitSha: 'c1308e9',
              shortSha: 'c1308e9',
              buildTime: null,
              repo: 'Maticcm/reel',
              branch: 'main'
            },
            latestRelease: null,
            latestCommit: null,
            recentCommits: [],
            checkError: null,
            job: {
              id: null,
              state: 'idle',
              mode: 'manual',
              startedAt: null,
              finishedAt: null,
              targetVersion: null,
              targetSha: null,
              message: null,
              error: null,
              logs: []
            },
            manualCommands: {
              dockerCompose: 'docker compose up -d --build',
              hostGit: 'git pull && pnpm build'
            }
          }),
          { status: 200 }
        )
      )
    );

    renderWithQuery(<SystemUpdateSection />);

    await waitFor(() => {
      expect(screen.getByText('Up to date')).toBeInTheDocument();
    });
    expect(screen.getByText('Manual Update Commands')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rebuild & Restart/i })).toBeDisabled();
  });

  it('aborts in-flight update polls on unmount and avoids overlapping interval requests (BH-34)', async () => {
    vi.useFakeTimers();
    try {
      const pollSignals: AbortSignal[] = [];
      let initialResolved = false;

      vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
        if (!initialResolved) {
          initialResolved = true;
          return Promise.resolve(
            new Response(
              JSON.stringify({
                checkedAt: '2026-12-04T15:00:00Z',
                mode: 'webhook',
                canTriggerUpdate: true,
                updateAvailable: false,
                build: {
                  version: '1.0.0',
                  commitSha: 'c1308e9',
                  shortSha: 'c1308e9',
                  buildTime: null,
                  repo: 'Maticcm/reel',
                  branch: 'main'
                },
                latestRelease: null,
                latestCommit: null,
                recentCommits: [],
                checkError: null,
                job: {
                  id: 'upd-2',
                  state: 'updating',
                  mode: 'webhook',
                  startedAt: '2026-12-04T15:01:00Z',
                  finishedAt: null,
                  targetVersion: '1.0.0',
                  targetSha: 'aaaaaaa',
                  message: 'Building container',
                  error: null,
                  logs: []
                },
                manualCommands: {
                  dockerCompose: 'docker compose up -d --build',
                  hostGit: 'git pull && pnpm build'
                }
              }),
              { status: 200 }
            )
          );
        }
        if (init?.signal) pollSignals.push(init.signal);
        return new Promise(() => {}) as Promise<Response>;
      });

      const { unmount } = renderWithQuery(<SystemUpdateSection />);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Advance 2 intervals while the first poll stays pending -> inFlight guard prevents overlapping poll calls
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4500);
      });
      expect(pollSignals).toHaveLength(1);
      expect(pollSignals[0]?.aborted).toBe(false);

      unmount();
      expect(pollSignals[0]?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('triggers expired-session callback on updater 401 with X-Obsidian-Auth-Expired header (BH-77)', async () => {
    const { setUnauthorizedHandler } = await import('@/lib/jellyfin/client');
    const { fetchSystemUpdateStatus, triggerSystemUpdateRequest } = await import('@/lib/system/update-client');
    const unauthorized = vi.fn();
    setUnauthorizedHandler(unauthorized);

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'Token revoked' }), {
            status: 401,
            headers: { 'X-Obsidian-Auth-Expired': '1' }
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'Plain unauthorized' }), { status: 401 })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'Token revoked' }), {
            status: 401,
            headers: { 'X-Obsidian-Auth-Expired': '1' }
          })
        )
    );

    try {
      await expect(fetchSystemUpdateStatus(true)).rejects.toMatchObject({ status: 401 });
      expect(unauthorized).toHaveBeenCalledTimes(1);
      expect(unauthorized).toHaveBeenCalledWith('https://jellyfin.local', 'admin-tok');

      await expect(fetchSystemUpdateStatus(true)).rejects.toMatchObject({ status: 401 });
      expect(unauthorized).toHaveBeenCalledTimes(1);

      await expect(triggerSystemUpdateRequest()).rejects.toMatchObject({ status: 401 });
      expect(unauthorized).toHaveBeenCalledTimes(2);
    } finally {
      setUnauthorizedHandler(() => {});
    }
  });

  it('BH-84: cancels recovery polling timers/fetches cleanly and isolates in-flight update checks across account switches', async () => {
    const { startServerRecoveryPolling } = await import('@/lib/system/update-client');
    vi.useFakeTimers();

    try {
      const abortedSignals: boolean[] = [];
      let rejectPoll!: (err: Error) => void;
      vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
        const sig = init?.signal;
        if (sig) {
          abortedSignals.push(sig.aborted);
          sig.addEventListener('abort', () => {
            abortedSignals[abortedSignals.length - 1] = true;
          });
        }
        return new Promise((_resolve, reject) => {
          rejectPoll = reject;
        });
      });

      const onRecovered = vi.fn();
      const onTimeout = vi.fn();
      const stopPolling = startServerRecoveryPolling({
        previousSha: 'oldsha1',
        onRecovered,
        onTimeout
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_600);
      });
      expect(abortedSignals).toHaveLength(1);
      expect(abortedSignals[0]).toBe(false);

      stopPolling();
      expect(abortedSignals[0]).toBe(true);
      rejectPoll?.(new DOMException('Aborted', 'AbortError'));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });
      expect(onRecovered).not.toHaveBeenCalled();
      expect(onTimeout).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }

    // Account switch while Check now is in flight ignores stale response & notification
    useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
    const basePayload = {
      checkedAt: '2026-12-04T15:00:00Z',
      mode: 'manual',
      canTriggerUpdate: false,
      updateAvailable: false,
      build: {
        version: '1.0.0',
        commitSha: '1111111',
        shortSha: '1111111',
        buildTime: null,
        repo: 'Maticcm/reel',
        branch: 'main'
      },
      latestRelease: null,
      latestCommit: null,
      recentCommits: [],
      checkError: null,
      job: {
        id: null,
        state: 'idle',
        mode: 'manual',
        startedAt: null,
        finishedAt: null,
        targetVersion: null,
        targetSha: null,
        message: null,
        error: null,
        logs: []
      },
      manualCommands: {
        dockerCompose: 'docker compose up -d --build',
        hostGit: 'git pull && pnpm build'
      }
    };

    let rejectForce!: (err: Error) => void;
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input) => {
        const url = String(input);
        if (url.includes('force=1') && calls === 1) {
          calls += 1;
          return new Promise((_, reject) => {
            rejectForce = reject;
          });
        }
        calls += 1;
        return Promise.resolve(new Response(JSON.stringify(basePayload), { status: 200 }));
      })
    );

    renderWithQuery(<SystemUpdateSection />);
    const checkBtn = await screen.findByRole('button', { name: /Check now/i });
    fireEvent.click(checkBtn);

    act(() => {
      useAuthStore.setState({
        sessions: {
          'https://jellyfin.local': {
            accessToken: 'admin-tok-2',
            user: {
              Id: 'u-admin-2',
              Name: 'Admin2',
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
      rejectForce(new Error('Stale admin 1 check failed'));
      await Promise.resolve();
    });

    expect(screen.queryByText('Stale admin 1 check failed')).not.toBeInTheDocument();
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});

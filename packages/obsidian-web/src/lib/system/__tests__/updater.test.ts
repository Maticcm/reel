import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  UpdaterConfigError,
  UpdaterConflictError,
  checkForUpdates,
  getBuildInfo,
  getUpdateMode,
  isNewerSemver,
  resetUpdaterStateForTests,
  triggerSystemUpdate
} from '../updater';
import { startServerRecoveryPolling } from '../update-client';

describe('Reel system updater', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.REEL_UPDATE_WEBHOOK_URL;
    delete process.env.REEL_UPDATE_WEBHOOK_TOKEN;
    delete process.env.REEL_ENABLE_SELF_UPDATE;
    delete process.env.REEL_BUILD_SHA;
    delete process.env.REEL_UPDATE_REPO;
    delete process.env.REEL_UPDATE_BRANCH;
    resetUpdaterStateForTests();
  });

  it('compares semver strings accurately', () => {
    expect(isNewerSemver('1.1.0', '1.0.0')).toBe(true);
    expect(isNewerSemver('v1.0.1', '1.0.0')).toBe(true);
    expect(isNewerSemver('1.0.0', '1.0.0')).toBe(false);
    expect(isNewerSemver('0.9.9', '1.0.0')).toBe(false);
  });

  it('detects webhook, git-local, and manual update modes safely', () => {
    expect(getUpdateMode()).toBe('manual');

    process.env.REEL_ENABLE_SELF_UPDATE = 'true';
    expect(getUpdateMode()).toBe('git-local');

    process.env.REEL_UPDATE_WEBHOOK_URL = 'https://updater.local:9095/update';
    expect(getUpdateMode()).toBe('webhook');

    process.env.REEL_UPDATE_WEBHOOK_URL = 'ftp://invalid-scheme';
    expect(getUpdateMode()).toBe('git-local');
  });

  it('checks GitHub releases and commits and detects upstream updates', async () => {
    process.env.REEL_BUILD_SHA = '1111111222222333333444444555555666666777';
    process.env.REEL_UPDATE_REPO = 'Maticcm/reel';
    process.env.REEL_UPDATE_BRANCH = 'main';

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/releases/latest')) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(
        JSON.stringify([
          {
            sha: 'aaaaaaa999999988888887777777666666655555',
            html_url: 'https://github.com/Maticcm/reel/commit/aaaaaaa',
            commit: {
              message: 'feat: improve Reel Captions\n\ndetails',
              author: { name: 'Matic', date: '2026-12-04T12:00:00Z' }
            }
          }
        ]),
        { status: 200 }
      );
    });

    const status = await checkForUpdates({ force: true, fetchImpl: fetchMock });
    expect(status.updateAvailable).toBe(true);
    expect(status.build.shortSha).toBe('1111111');
    expect(status.latestCommit?.shortSha).toBe('aaaaaaa');
    expect(status.latestCommit?.message).toBe('feat: improve Reel Captions');
    expect(getBuildInfo().repo).toBe('Maticcm/reel');

    // Second call uses 5-minute TTL cache
    await checkForUpdates({ fetchImpl: fetchMock });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('blocks triggers in manual mode and authenticates webhook triggers without duplicating runs', async () => {
    await expect(triggerSystemUpdate()).rejects.toBeInstanceOf(UpdaterConfigError);

    process.env.REEL_UPDATE_WEBHOOK_URL = 'http://127.0.0.1:9095/update';
    process.env.REEL_UPDATE_WEBHOOK_TOKEN = 'super-secret-token';
    process.env.REEL_BUILD_SHA = '1111111';

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/releases/latest')) {
        return new Response(null, { status: 404 });
      }
      if (url.includes('/commits')) {
        return new Response(
          JSON.stringify([
            {
              sha: 'bbbbbbb111111122222223333333444444455555',
              commit: { message: 'fix: sync', author: { name: 'Matic' } }
            }
          ]),
          { status: 200 }
        );
      }
      expect(init?.redirect).toBe('error');
      expect((init?.headers as Record<string, string>)?.Authorization).toBe(
        'Bearer super-secret-token'
      );
      return new Response(JSON.stringify({ accepted: true }), { status: 202 });
    });

    const job = await triggerSystemUpdate({ fetchImpl: fetchMock });
    expect(job.state).toBe('restarting');
    expect(job.mode).toBe('webhook');
    expect(job.targetSha).toBe('bbbbbbb');

    await expect(triggerSystemUpdate({ fetchImpl: fetchMock })).rejects.toBeInstanceOf(
      UpdaterConflictError
    );
  });

  describe('startServerRecoveryPolling (BH-13)', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('waits until commitSha changes or downtime passes before recovering instead of reloading prematurely', async () => {
      vi.useFakeTimers();

      const onRecovered = vi.fn();
      const onTimeout = vi.fn();
      const onStatus = vi.fn();

      // 15 consecutive healthy checks returning the old SHA should NOT falsely reload
      const fetchMock = vi.fn(async () =>
        new Response(JSON.stringify({ commitSha: '1111111' }), { status: 200 })
      );
      vi.stubGlobal('fetch', fetchMock);

      const stop = startServerRecoveryPolling({
        previousSha: '1111111',
        onStatus,
        onRecovered,
        onTimeout
      });

      await vi.advanceTimersByTimeAsync(32_000);
      expect(onStatus).toHaveBeenCalledTimes(15);
      expect(onRecovered).not.toHaveBeenCalled();

      // Next check observes the new commit SHA -> recovers immediately
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ commitSha: '2222222' }), { status: 200 })
      );
      await vi.advanceTimersByTimeAsync(2_100);
      expect(onRecovered).toHaveBeenCalledWith('2222222');
      stop();
    });
  });
});

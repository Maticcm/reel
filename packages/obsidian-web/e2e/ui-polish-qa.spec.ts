import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const TEST_USER = process.env.OBSIDIAN_TEST_USER ?? 'test';
const TEST_PASS = process.env.OBSIDIAN_TEST_PASS ?? 'test';
const VISUAL_DIR = path.join('test-results', 'visual-polish');

function createSilentWav(durationSec = 4, sampleRate = 8000): Buffer {
  const dataSize = durationSec * sampleRate;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  buf.fill(128, 44);
  return buf;
}

const VALID_WAV = createSilentWav(6);

test.describe('Reel Premium UI/UX Polish QA', () => {
  test.beforeAll(() => {
    fs.mkdirSync(VISUAL_DIR, { recursive: true });
  });

  test('desktop, tablet, mobile, reduced-motion, and slow-network interaction polish across navigation, carousels, search, music, and settings', async ({
    page
  }) => {
    test.skip(!process.env.REEL_LIVE_SERVER_URL, 'Opt in and configure a dedicated Jellyfin test server for the live UI audit.');
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const hydrationWarnings: string[] = [];

    // Supply deterministic valid audio bytes for Audio stream probes so upstream test tracks do not 400/500
    await page.route('**/Audio/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'audio/wav',
        headers: { 'Content-Length': String(VALID_WAV.length), 'Access-Control-Allow-Origin': '*' },
        body: VALID_WAV
      });
    });

    page.on('console', (msg) => {
      const txt = msg.text();
      if (txt.toLowerCase().includes('hydration') || txt.includes('did not match')) {
        hydrationWarnings.push(txt);
      }
      if (msg.type() === 'error') {
        consoleErrors.push(txt);
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Desktop (1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login');
    await page.getByLabel('Username').fill(TEST_USER);
    await page.locator('#obsidian-password').fill(TEST_PASS);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL((u) => u.pathname === '/', { timeout: 25_000 });
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 25_000 });

    const skipBtn = page.getByRole('button', { name: 'Skip' });
    if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await skipBtn.click();
    }

    // Verify 0 horizontal overflow on desktop Home + pin header node identity
    await page.evaluate(() => {
      const w = window as unknown as { __polishHeader?: Element | null };
      w.__polishHeader = document.querySelector('header');
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    ).toBe(false);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-home.png') });

    // Carousel drag suppression check: dragging across first carousel card must not navigate away from /
    const carouselCard = page.locator('section[aria-label] a[href^="/item/"]').first();
    if (await carouselCard.isVisible().catch(() => false)) {
      const box = await carouselCard.boundingBox();
      if (box) {
        const startX = box.x + box.width * 0.8;
        const startY = box.y + box.height * 0.5;
        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(startX - 90, startY, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(150);
        expect(new URL(page.url()).pathname).toBe('/');
      }
    }

    // Command Search modal open + keyboard arrow highlight + Esc close
    await page.getByRole('button', { name: 'Search library' }).click();
    const cmdInput = page.getByRole('dialog').getByRole('combobox', { name: 'Search library' });
    await expect(cmdInput).toBeVisible();
    await cmdInput.fill('Moana');
    await page.waitForTimeout(450);
    await cmdInput.press('ArrowDown');
    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-search-modal.png') });
    await page.keyboard.press('Escape');
    await expect(cmdInput).toBeHidden();

    // Navigate to Settings cleanly with invisible transition check
    await page.getByRole('button', { name: 'Account and settings menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await page.waitForURL((u) => u.pathname === '/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    const firstSwitch = page.getByRole('switch').first();
    if (await firstSwitch.isVisible().catch(() => false)) {
      const beforeChecked = await firstSwitch.getAttribute('aria-checked');
      await firstSwitch.click();
      const afterChecked = await firstSwitch.getAttribute('aria-checked');
      expect(afterChecked).not.toBe(beforeChecked);
      // Restore switch state
      await firstSwitch.click();
    }
    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-settings.png') });

    // Navigate to Music, start playback if tracks/mix available, inspect mini-player & queue & Now Playing
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Music', exact: true })
      .click();
    await page.waitForURL((u) => u.pathname === '/music');
    await expect(page.getByRole('heading', { name: 'Listen Now' })).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-music.png') });

    const playMixBtn = page.getByRole('button', { name: /Play Mix|Play /i }).first();
    if (await playMixBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await playMixBtn.click();
      const miniPlayer = page.getByTestId('music-mini-player');
      await expect(miniPlayer).toBeVisible({ timeout: 10_000 });

      await page.getByRole('button', { name: 'Open music queue' }).click();
      await expect(page.getByRole('heading', { name: 'Play Queue' })).toBeVisible();
      await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-music-queue.png') });
      await page.getByRole('button', { name: 'Close queue' }).click();

      await page.getByRole('button', { name: 'Expand Now Playing' }).click();
      const np = page.getByTestId('now-playing-overlay');
      await expect(np).toBeVisible();
      await page.screenshot({ path: path.join(VISUAL_DIR, 'desktop-now-playing.png') });
      await page.getByRole('button', { name: 'Minimize Now Playing' }).click();
      await expect(np).toBeHidden();
    }

    // Persistent shell & invisible navigation assertion
    const shellCheck = await page.evaluate(() => {
      const w = window as unknown as { __polishHeader?: Element | null };
      const main = document.querySelector('#obsidian-main');
      const mainAnim = main ? getComputedStyle(main).animationName : 'missing';
      return {
        sameHeader: document.querySelector('header') === w.__polishHeader,
        mainAnim
      };
    });
    expect(shellCheck.sameHeader).toBe(true);
    expect(shellCheck.mainAnim).toBe('none');

    // 2. Tablet (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Movies', exact: true })
      .click();
    await page.waitForURL((u) => u.pathname === '/movies');
    await expect(page.getByRole('heading', { name: 'Movies', level: 1 })).toBeVisible({
      timeout: 20_000
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    ).toBe(false);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'tablet-movies.png') });

    // 3. Mobile (390x844) + Mini-player non-overlap check
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('link', { name: 'Music', exact: true })
      .click();
    await page.waitForURL((u) => u.pathname === '/music');
    await page.waitForTimeout(300);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    ).toBe(false);

    const mobileDockAndMini = await page.evaluate(() => {
      const dock = document.querySelector('nav[aria-label="Mobile navigation"]');
      const mini = document.querySelector('[data-testid="music-mini-player"]');
      if (!dock || !mini) return { ok: true };
      const dockRect = dock.getBoundingClientRect();
      const miniRect = mini.getBoundingClientRect();
      return {
        ok: miniRect.bottom <= dockRect.top + 4
      };
    });
    expect(mobileDockAndMini.ok).toBe(true);
    await page.screenshot({ path: path.join(VISUAL_DIR, 'mobile-music.png') });

    // 4. Reduced Motion + Slow Network check
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 250,
      downloadThroughput: (1.5 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8
    });
    await page
      .getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('link', { name: 'Home', exact: true })
      .click();
    await page.waitForURL((u) => u.pathname === '/', { timeout: 15_000 });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1
    });
    await page.screenshot({ path: path.join(VISUAL_DIR, 'mobile-home-reduced.png') });

    expect(pageErrors).toEqual([]);
    expect(hydrationWarnings).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

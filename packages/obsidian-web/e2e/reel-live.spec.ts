import { expect, test } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

// Opt-in: uses only the existing test profile and performs read-only navigation.
test('live Jellyfin test profile: sign in, browse and inspect settings', async ({ page }) => {
  const { REEL_LIVE_SERVER_URL: server, REEL_LIVE_USER: username, REEL_LIVE_PASSWORD: password } = process.env;
  test.skip(!server || !username || !password, 'Set REEL_LIVE_SERVER_URL, REEL_LIVE_USER, and REEL_LIVE_PASSWORD.');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/runtime-config', (route) =>
    route.fulfill({
      json: { defaultServerUrls: [server], allowServerSelection: true }
    })
  );
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled({
    timeout: 20000
  });
  await page.getByLabel('Username', { exact: true }).fill(username!);
  await page.locator('input[name=password]').fill(password!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('/', { timeout: 20000 });
  await page.getByRole('link', { name: 'Movies', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Movies', exact: true, level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Genre', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Search genre' })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.goto('/settings');
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true, level: 1 })
  ).toBeVisible();
  await page.getByRole('navigation', { name: 'Settings categories' })
    .getByRole('button', { name: 'Playback' }).click();
  await page.getByRole('combobox', { name: 'Maximum streaming quality' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

import { expect, test } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test('live test profile: exact, partial, typo, metadata filters and mobile keyboard search', async ({
  page
}) => {
  const { REEL_LIVE_SERVER_URL: server, REEL_LIVE_USER: username, REEL_LIVE_PASSWORD: password } = process.env;
  test.skip(!server || !username || !password, 'Set REEL_LIVE_SERVER_URL, REEL_LIVE_USER, and REEL_LIVE_PASSWORD to run this live check.');
  test.setTimeout(120000);
  page.setDefaultTimeout(12000);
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
  // Exercise Reel's actual client navigation rather than forcibly reloading the
  // document while the just-mounted home page still has requests in flight.
  await page.getByRole('button', { name: 'Search library', exact: true }).click();
  const quickSearch = page.getByRole('dialog').getByRole('combobox', { name: 'Search library' });
  await quickSearch.fill('Moana 2');
  await quickSearch.press('Enter');
  await page.waitForURL('**/search?q=Moana%202');
  const input = page.getByRole('combobox', { name: 'Search library' });
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana 2', { timeout: 20000 });
  await input.fill('Moa');
  await input.press('Escape');
  await expect(page.locator('.reel-search-top strong')).toContainText('Moana', { timeout: 20000 });
  await input.fill('Moanna');
  await input.press('Escape');
  await expect(
    page
      .locator('.reel-search-card strong')
      .filter({ hasText: /^Moana/ })
      .first()
  ).toBeVisible({ timeout: 20000 });
  await input.fill('ted');
  await input.press('Escape');
  await page.getByRole('button', { name: 'Series', exact: true }).click();
  await expect(page.locator('.reel-search-top strong')).toHaveText('ted', { timeout: 20000 });
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await input.fill('Moana');
  await input.press('Escape');
  await page.getByRole('button', { name: 'Movies', exact: true }).click();
  await page.getByRole('combobox', { name: 'Year', exact: true }).click();
  await page.getByRole('option', { name: '2024', exact: true }).click();
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana 2', { timeout: 20000 });
  await page.getByRole('combobox', { name: 'Genre', exact: true }).click();
  const adventure = page.getByRole('option', { name: 'Adventure', exact: true });
  if (await adventure.count()) {
    await adventure.click();
    await expect(page.locator('.reel-search-top strong')).toHaveText('Moana 2', { timeout: 20000 });
  } else await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await input.fill('ted');
  await page.getByRole('button', { name: 'Episodes', exact: true }).click();
  await input.press('Escape');
  await expect(page.locator('.reel-search-status')).not.toHaveText('Searching your library…', {
    timeout: 20000
  });
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  for (const type of ['Artists', 'Albums', 'Tracks', 'Playlists', 'Seasons']) {
    await input.fill('');
    await page.getByRole('button', { name: type, exact: true }).click();
    await expect(page.locator('.reel-search-status')).not.toHaveText('Searching your library…', {
      timeout: 20000
    });
    console.log(`Live ${type}: ${await page.locator('.reel-search-status').textContent()}`);
  }
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await input.fill('Moana');
  await input.press('Escape');
  await expect(page.locator('.reel-search-top strong')).toBeVisible({ timeout: 20000 });
  await input.click();
  await expect(page.getByRole('option').first()).toBeVisible();
  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', /option-0$/);
  await input.press('Escape');
  await page.screenshot({ path: 'test-results/search-live-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await input.fill('Moana 2');
  await input.press('Enter');
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana 2', { timeout: 20000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('.reel-search-status')).not.toHaveText('Searching your library…', {
    timeout: 20000
  });
  await page.screenshot({ path: 'test-results/search-live-mobile.png', fullPage: true });
  expect(errors).toEqual([]);
});

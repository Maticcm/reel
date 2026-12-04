import { expect, test, type Locator } from '@playwright/test';
import { fulfillMedia, installMediaFixture, MEDIA_SERVER } from './fixtures/media-detail';

function overflowInCollectionTabs(tab: Locator) {
  return tab.evaluate((button) => {
    const option = button.getBoundingClientRect();
    const group = button.closest('[role="radiogroup"]')!.getBoundingClientRect();
    return Math.max(group.left - option.left, option.right - group.right);
  });
}

test('keeps keyboard selection visible in narrow collection tabs', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await installMediaFixture(page);
  await page.goto('/my-list');

  const collections = page.getByRole('radiogroup', { name: 'obsidian mylist tabs' });
  const myList = collections.getByRole('radio', { name: 'My List' });
  const continueWatching = collections.getByRole('radio', { name: 'Continue Watching' });
  await expect(myList).toBeChecked();
  await myList.focus();
  const pageScroll = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('ArrowLeft');
  await expect(continueWatching).toBeChecked();
  await expect(continueWatching).toBeFocused();
  await expect.poll(() => overflowInCollectionTabs(continueWatching)).toBeLessThanOrEqual(1);

  await page.keyboard.press('ArrowRight');
  await expect(myList).toBeChecked();
  await expect(myList).toBeFocused();
  await expect.poll(() => overflowInCollectionTabs(myList)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
});

test('keeps empty collection actions within the card at 320 pixels', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installMediaFixture(page);
  await page.goto('/my-list');

  const emptyCard = page.getByText('Your My List is empty', { exact: true }).locator('..');
  await expect(emptyCard).toBeVisible();
  for (const name of ['Browse Movies', 'Browse Series']) {
    const action = emptyCard.getByRole('link', { name, exact: true });
    await expect.poll(async () => {
      const [card, link] = await Promise.all([emptyCard.boundingBox(), action.boundingBox()]);
      return card && link ? Math.max(card.x - link.x, link.x + link.width - card.x - card.width) : Infinity;
    }).toBeLessThanOrEqual(1);
  }
});

test('preserves My List errors and recovery after navigation prefetch', async ({ page }) => {
  const { records } = await installMediaFixture(page);
  let favoritesUnavailable = true;
  await page.route(`${MEDIA_SERVER}/Items?**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('filters') !== 'IsFavorite') {
      await route.fallback();
      return;
    }
    await fulfillMedia(route, favoritesUnavailable
      ? { status: 503, json: {} }
      : { json: { Items: [records.get('film')], TotalRecordCount: 1 } });
  });

  await page.goto('/movies');
  await expect(page.getByRole('heading', { name: 'Movies', exact: true })).toBeVisible();
  const myListLink = page.getByRole('navigation', { name: 'Primary navigation' })
    .getByRole('link', { name: 'My List', exact: true });
  const favoriteRequest = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === MEDIA_SERVER && url.searchParams.get('filters') === 'IsFavorite';
  });
  await myListLink.hover();
  expect((await favoriteRequest).status()).toBe(503);
  await myListLink.click();

  await expect(page.getByText('Your My List is empty')).toBeVisible({ timeout: 4_000 });
  await page.getByRole('radio', { name: 'Favorites' }).click();
  const error = page.getByRole('alert').filter({ hasText: 'Unable to load collections' });
  await expect(error).toBeVisible();

  favoritesUnavailable = false;
  await error.getByRole('button', { name: 'Retry' }).click();
  await expect(error).toBeHidden();
  await expect(page.getByText(records.get('film')!.Name!, { exact: true })).toBeVisible();
});

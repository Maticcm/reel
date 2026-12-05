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

test('empty My List browse links stay reachable with enlarged text', async ({ page, browserName }) => {
  await installMediaFixture(page);
  for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/my-list');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(page.getByText('Your My List is empty')).toBeVisible();

    const movies = page.getByRole('link', { name: 'Browse Movies', exact: true });
    const series = page.getByRole('link', { name: 'Browse Series', exact: true });
    await expect(movies).toHaveAttribute('href', '/movies');
    await expect(series).toHaveAttribute('href', '/series');

    await movies.focus();
    await expect(movies).toBeFocused();
    await expect(movies).toBeInViewport({ ratio: 0.99 });
    // Playwright's WebKit port skips links in its default Tab order.
    if (browserName === 'webkit') await series.focus();
    else await page.keyboard.press('Tab');
    await expect(series).toBeFocused();
    await expect(series).toBeInViewport({ ratio: 0.99 });
  }
});

test('short mobile navigation leaves room for focused content at enlarged text', async ({
  page,
  browserName
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await installMediaFixture(page);
  await page.goto('/my-list');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  const movies = page.getByRole('link', { name: 'Browse Movies', exact: true });
  const series = page.getByRole('link', { name: 'Browse Series', exact: true });
  await movies.focus();
  if (browserName === 'webkit') await series.focus();
  else await page.keyboard.press('Tab');
  await expect(series).toBeFocused();

  const dock = page.getByRole('navigation', { name: 'Mobile navigation', exact: true });
  await expect.poll(async () => {
    const [target, navigation] = await Promise.all([series.boundingBox(), dock.boundingBox()]);
    return target && navigation ? navigation.y - (target.y + target.height) : -Infinity;
  }).toBeGreaterThanOrEqual(0);
  await expect.poll(() => series.evaluate((link) => {
    const box = link.getBoundingClientRect();
    return link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  })).toBe(true);
  const controlHeights = await dock.locator('a, button').evaluateAll((controls) =>
    controls.map((control) => control.getBoundingClientRect().height)
  );
  expect(controlHeights).toHaveLength(5);
  expect(Math.min(...controlHeights)).toBeGreaterThanOrEqual(44);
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

import { expect, test, type Locator } from '@playwright/test';
import { installMediaFixture } from './fixtures/media-detail';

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

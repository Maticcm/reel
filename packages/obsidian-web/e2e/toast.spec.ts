import { expect, test } from '@playwright/test';
import { installMediaFixture } from './fixtures/media-detail';

test('keeps a focused notification open when the pointer leaves it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { records } = await installMediaFixture(page);
  await page.goto('/item/film');

  const heading = page.getByRole('heading', { name: records.get('film')!.Name!, level: 1 });
  await expect(heading).toBeVisible();
  await page.getByRole('button', { name: 'My List', exact: true }).click();

  const dismiss = page.getByRole('button', { name: 'Dismiss notification' });
  await dismiss.focus();
  await expect(dismiss).toBeFocused();
  await dismiss.hover();
  await page.mouse.move(1, 1);
  await expect(page.locator('button[aria-label="Dismiss notification"]:hover')).toHaveCount(0);
  // Wait beyond the 4.5-second auto-dismiss interval while focus stays on the toast.
  await page.waitForTimeout(5_000);
  await expect(dismiss).toBeFocused();

  const saved = page.getByRole('button', { name: 'In My List', exact: true });
  await saved.focus();
  await expect(saved).toBeFocused();
  await expect(dismiss).toBeHidden({ timeout: 6_000 });
});

import { expect, test } from '@playwright/test';
import { fulfillMedia, installMediaFixture, MEDIA_SERVER } from './fixtures/media-detail';

for (const legacy of [false, true]) {
  test(`loads genre options from the ${legacy ? 'legacy' : 'modern'} Jellyfin filter endpoint`, async ({ page }) => {
    await installMediaFixture(page);
    await page.route(`${MEDIA_SERVER}/Items/Filters2?**`, (route) =>
      fulfillMedia(route, legacy
        ? { status: 404, json: {} }
        : { json: { Genres: [{ Name: 'Drama', Id: 'genre-drama' }] } })
    );
    await page.route(`${MEDIA_SERVER}/Items/Filters?**`, (route) =>
      fulfillMedia(route, { json: { Genres: legacy ? ['Drama'] : [] } })
    );

    await page.goto('/movies');
    await page.getByRole('button', { name: 'Genre', exact: true }).click();
    await expect(page.getByRole('option', { name: 'Drama', exact: true })).toBeVisible({ timeout: 3_000 });
    await page.getByRole('option', { name: 'Drama', exact: true }).click();
    await expect(page.getByText('Genre: Drama', { exact: true })).toBeVisible();
  });
}

test('keeps the focused genre search visible while navigating options in landscape', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await installMediaFixture(page);
  const genres = Array.from({ length: 10 }, (_, index) => ({
    Name: 'Genre ' + index,
    Id: 'genre-' + index
  }));
  await page.route(`${MEDIA_SERVER}/Items/Filters2?**`, (route) =>
    fulfillMedia(route, { json: { Genres: genres } })
  );

  await page.goto('/series');
  const trigger = page.getByRole('button', { name: 'Genre', exact: true });
  await trigger.press('Enter');
  const search = page.getByRole('combobox', { name: 'Search genre', exact: true });
  const list = page.getByRole('listbox', { name: 'Genre', exact: true });
  const firstOption = list.getByRole('option', { name: 'All genres', exact: true });
  const lastOption = list.getByRole('option', { name: 'Genre 9', exact: true });
  const popover = page.locator('[data-slot="popover-content"]').filter({ has: search });
  await expect(lastOption).toBeAttached();
  await expect(search).toBeFocused();
  const searchWithinPopover = () => popover.evaluate((panel) => {
    const field = panel.querySelector('input')!.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    return field.top >= Math.max(0, bounds.top) && field.bottom <= Math.min(innerHeight, bounds.bottom);
  });

  await search.press('End');
  await expect(search).toBeFocused();
  await expect(search).toHaveAttribute('aria-activedescendant', (await lastOption.getAttribute('id'))!);
  await expect.poll(searchWithinPopover).toBe(true);
  await expect(lastOption).toBeInViewport({ ratio: 0.97 });

  await search.press('Home');
  await expect(search).toHaveAttribute('aria-activedescendant', (await firstOption.getAttribute('id'))!);
  await expect(firstOption).toBeInViewport({ ratio: 0.97 });
  await search.press('Escape');
  await expect(trigger).toBeFocused();
});

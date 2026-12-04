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

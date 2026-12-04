import { expect, test } from '@playwright/test';
import { fulfillMedia, installMediaFixture, MEDIA_SERVER, movie, show } from './fixtures/media-detail';

const homeRequestPaths = new Set(['/UserViews', '/UserItems/Resume', '/Shows/NextUp', '/Items/Latest']);

for (const failure of ['partial', 'total'] as const) {
  test(`retries a ${failure} Jellyfin Home request failure`, async ({ page }) => {
    await installMediaFixture(page);
    let unavailable = true;
    await page.route((url) => url.origin === MEDIA_SERVER && homeRequestPaths.has(url.pathname), (route) => {
      const url = new URL(route.request().url());
      const latest = url.pathname === '/Items/Latest';
      const movieRequest = latest && url.searchParams.get('includeItemTypes') === 'Movie';
      if (unavailable && (failure === 'total' || movieRequest)) {
        return fulfillMedia(route, { status: 503, json: {} });
      }
      if (latest) return fulfillMedia(route, { json: movieRequest ? [movie] : [show] });
      return route.fallback();
    });

    await page.goto('/');
    const movies = page.getByRole('region', { name: 'Recently Added Movies', exact: true });
    const series = page.getByRole('region', { name: 'Recently Added Series', exact: true });
    const message = page.getByRole('alert').filter({
      hasText: failure === 'partial'
        ? 'Some Jellyfin home shelves could not load'
        : 'Unable to load your Jellyfin home shelves'
    });
    await expect(message).toBeVisible();
    await expect(movies).toBeHidden();
    if (failure === 'partial') await expect(series.locator('article').first()).toBeVisible();

    unavailable = false;
    await message.getByRole('button', { name: 'Retry' }).click();
    await expect(message).toBeHidden();
    await expect(movies.locator('article').first()).toBeVisible();
    await expect(series.locator('article').first()).toBeVisible();
  });
}

import { expect, test } from '@playwright/test';
import { installMediaFixture, fulfillMedia, MEDIA_SERVER, movie } from './fixtures/media-detail';

for (const width of [1440, 390]) {
  test(`keeps the rendered page during cold navigation at ${width}px`, async ({ page }) => {
    const fixture = await installMediaFixture(page);
    fixture.records.set('cold-film', { ...movie, Id: 'cold-film', Name: 'A new destination' });
    let releaseCatalog!: () => void;
    let releaseDetail!: () => void;
    const catalogGate = new Promise<void>((resolve) => { releaseCatalog = resolve; });
    const detailGate = new Promise<void>((resolve) => { releaseDetail = resolve; });
    let catalogRequests = 0;
    await page.route(`${MEDIA_SERVER}/Items?**`, async (route) => {
      catalogRequests++;
      await catalogGate;
      await fulfillMedia(route, { json: { Items: [{ ...movie, Id: 'cold-film', Name: 'A new destination' }], TotalRecordCount: 1 } });
    });
    await page.route(`${MEDIA_SERVER}/Items/cold-film?**`, async (route) => {
      await detailGate;
      await fulfillMedia(route, { json: fixture.records.get('cold-film') });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/item/film');
    await expect(page.getByRole('heading', { name: movie.Name!, level: 1 })).toBeAttached();
    await page.evaluate(() => {
      const state = window as unknown as { navigationDocument: string; blankFrames: number; sampleNavigation: boolean };
      state.navigationDocument = 'preserved';
      state.blankFrames = 0;
      state.sampleNavigation = true;
      const sample = () => {
        if (!state.sampleNavigation) return;
        const main = document.querySelector('main')!;
        if (!(main.textContent ?? '').trim() || main.querySelector('[data-slot="skeleton"], [data-slot="reel-loader"]')) state.blankFrames++;
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    try {
      const navigation = page.getByRole('navigation', { name: width < 768 ? 'Mobile navigation' : 'Primary navigation' });
      await navigation.getByRole('link', { name: 'Movies', exact: true }).click();
      await expect.poll(() => catalogRequests).toBeGreaterThan(0);
      await page.waitForTimeout(250);
      await expect(page.getByRole('heading', { name: movie.Name!, level: 1 })).toBeAttached();
      releaseCatalog();
      await expect(page.getByRole('heading', { name: 'Movies', exact: true, level: 1 })).toBeVisible();
      const card = page.locator('article').getByRole('link', { name: 'A new destination', exact: true }).first();
      await card.click();
      await page.waitForTimeout(250);
      await expect(page.getByRole('heading', { name: 'Movies', exact: true, level: 1 })).toBeVisible();
      releaseDetail();
      await expect(page.getByRole('heading', { name: 'A new destination', level: 1 })).toBeAttached();
      const result = await page.evaluate(() => {
        const state = window as unknown as { navigationDocument: string; blankFrames: number; sampleNavigation: boolean };
        state.sampleNavigation = false;
        return { document: state.navigationDocument, blankFrames: state.blankFrames };
      });
      expect(result).toEqual({ document: 'preserved', blankFrames: 0 });
      expect(catalogRequests).toBe(1);
    } finally {
      releaseCatalog();
      releaseDetail();
    }
  });
}

test('a later click wins over a slow earlier navigation', async ({ page }) => {
  await installMediaFixture(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let pendingMovies = false;
  await page.route(`${MEDIA_SERVER}/Items?**`, async (route) => {
    const types = new URL(route.request().url()).searchParams.get('includeItemTypes');
    if (types === 'Movie') { pendingMovies = true; await gate; }
    await fulfillMedia(route, { json: { Items: [], TotalRecordCount: 0 } });
  });
  await page.goto('/item/film');
  await expect(page.getByRole('heading', { name: movie.Name!, level: 1 })).toBeAttached();
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  try {
    await nav.getByRole('link', { name: 'Movies', exact: true }).click();
    await expect.poll(() => pendingMovies).toBe(true);
    await nav.getByRole('link', { name: 'Series', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Series', level: 1, exact: true })).toBeVisible();
    release();
    await page.waitForTimeout(150);
    await expect(page).toHaveURL(/\/series$/);
    await page.goBack();
    await expect(page.getByRole('heading', { name: movie.Name!, level: 1 })).toBeAttached();
    await page.goForward();
    await expect(page.getByRole('heading', { name: 'Series', level: 1, exact: true })).toBeVisible();
  } finally { release(); }
});

test('failed preparation reaches the destination error without retrying on mount', async ({ page }) => {
  await installMediaFixture(page);
  await page.route(`${MEDIA_SERVER}/Items?**`, (route) => fulfillMedia(route, {
    json: { Items: [{ ...movie, Id: 'missing', Name: 'Missing title' }], TotalRecordCount: 1 }
  }));
  let failures = 0;
  await page.route(`${MEDIA_SERVER}/Items/missing?**`, (route) => {
    failures++;
    return fulfillMedia(route, { status: 404, json: {} });
  });
  await page.goto('/movies');
  await page.locator('article').getByRole('link', { name: 'Missing title' }).first().click();
  await expect(page.getByRole('heading', { name: 'Title unavailable' })).toBeVisible();
  expect(failures).toBe(1);
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
});

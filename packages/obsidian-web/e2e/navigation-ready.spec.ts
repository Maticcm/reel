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

test('keeps the same chrome through the cinema route and restores it on exit', async ({ page }) => {
  await installMediaFixture(page);
  await page.goto('/item/film');
  const chrome = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(chrome).toBeVisible();
  const shell = await chrome.elementHandle();

  await page.getByTestId('media-actions').getByRole('link', { name: 'Resume', exact: true }).click();
  await expect(page).toHaveURL(/\/watch\/film/);
  await expect(chrome).toBeHidden();
  await expect(page.locator('[data-reel-route="/watch/film"]')).toBeAttached();
  await page.goBack();

  await expect(chrome).toBeVisible();
  expect(await shell!.evaluate((element) => element.isConnected && element === document.querySelector('[aria-label="Primary navigation"]'))).toBe(true);
});

test('returns keyboard focus to the detail playback action on player exit', async ({ page }) => {
  await installMediaFixture(page);
  await page.goto('/item/film');
  const resume = page.getByTestId('media-actions').getByRole('link', { name: 'Resume', exact: true });
  await resume.press('Enter');
  await expect(page).toHaveURL(/\/watch\/film/);

  await page.getByRole('button', { name: 'Back to details', exact: true }).press('Enter');
  await expect(page).toHaveURL('/item/film');
  await expect(resume).toBeFocused();
  await expect(resume).toBeInViewport();
});

test('restores scroll after query-only history changes without fading the page', async ({ page }) => {
  await installMediaFixture(page);
  await page.goto('/settings');
  await expect(page.locator('[data-reel-route="/settings"]')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  await page.addStyleTag({ content: 'main { min-height: 2600px !important; }' });
  await page.evaluate(async () => {
    window.scrollTo(0, 420);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    window.history.pushState(null, '', '/settings?section=playback');
  });
  await expect(page).toHaveURL('/settings?section=playback');
  // Wait for the scoped search-params reporter to commit before scrolling the new entry.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await page.evaluate(() => window.scrollTo(0, 80));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(80);
  await page.goBack();

  await expect(page).toHaveURL('/settings');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(420);
  expect(await page.locator('[data-reel-route="/settings"]').evaluate((element) => element.getAnimations().length)).toBe(0);
});

test('keeps the catalog at the same scroll position when a delayed sort moves visible cards', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const fixture = await installMediaFixture(page);
  const items = Array.from({ length: 36 }, (_, index) => {
    const item = { ...movie, Id: `sort-film-${index}`, Name: `Film ${index}` };
    fixture.records.set(item.Id, item);
    return item;
  });
  const sortedItems = [...items.slice(6), ...items.slice(0, 6)];
  const sortRequested = Promise.withResolvers<void>();
  const releaseSort = Promise.withResolvers<void>();
  await page.route(`${MEDIA_SERVER}/Items?**`, async (route) => {
    const isAlphabetical = new URL(route.request().url()).searchParams.get('sortBy')?.startsWith('SortName');
    if (isAlphabetical) {
      sortRequested.resolve();
      await releaseSort.promise;
    }
    await fulfillMedia(route, {
      json: { Items: isAlphabetical ? sortedItems : items, TotalRecordCount: items.length }
    });
  });

  await page.goto('/movies');
  const firstCard = page.locator('article').getByRole('link', { name: /^Film / }).first();
  const scrollY = () => page.evaluate(() => window.scrollY);
  try {
    await expect(firstCard).toHaveAttribute('href', '/item/sort-film-0');
    await page.getByRole('radio', { name: 'A–Z' }).click();
    await sortRequested.promise;
    await page.evaluate(() => window.scrollTo({ top: 620, behavior: 'instant' }));
    await expect.poll(scrollY).toBe(620);
    releaseSort.resolve();

    await expect(firstCard).toHaveAttribute('href', '/item/sort-film-6');
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    expect(await scrollY()).toBe(620);
  } finally {
    releaseSort.resolve();
  }
});

test('restores a distinct scroll position for each visit to the same catalog', async ({ page }) => {
  await installMediaFixture(page);
  await page.goto('/movies');
  await page.addStyleTag({ content: 'main { min-height: 2600px !important; }' });

  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  const movies = page.getByRole('heading', { name: 'Movies', level: 1, exact: true });
  const scrollY = () => page.evaluate(() => window.scrollY);

  await expect(movies).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect.poll(scrollY).toBe(900);

  await nav.getByRole('link', { name: 'Series', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Series', level: 1, exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Movies', exact: true }).click();
  await expect(movies).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 240));
  await expect.poll(scrollY).toBe(240);
  await nav.getByRole('link', { name: 'My List', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My List', level: 1, exact: true })).toBeVisible();

  await page.goBack();
  await expect(movies).toBeVisible();
  await expect.poll(scrollY).toBe(240);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Series', level: 1, exact: true })).toBeVisible();
  await page.goBack();
  await expect(movies).toBeVisible();
  await expect.poll(scrollY).toBe(900);
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Series', level: 1, exact: true })).toBeVisible();
  await page.goForward();
  await expect(movies).toBeVisible();
  await expect.poll(scrollY).toBe(240);
});

test('a direct player link exits to its title within Reel', async ({ page }) => {
  await installMediaFixture(page);
  await page.goto('/series');
  await expect(page.getByRole('heading', { name: 'Series', level: 1, exact: true })).toBeVisible();
  await page.goto('/watch/film');
  await page.getByRole('button', { name: 'Back to details', exact: true }).click();
  await expect(page).toHaveURL('/item/film');
  await expect(page.getByRole('heading', { name: movie.Name!, level: 1 })).toBeVisible();
});

test('reduced motion commits the destination without animating the route surface', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installMediaFixture(page);
  await page.goto('/item/film');
  await expect(page.getByRole('heading', { name: movie.Name!, level: 1 })).toBeVisible();
  await page.evaluate(() => {
    const state = window as Window & { routeAnimations?: string[] };
    state.routeAnimations = [];
    const nativeAnimate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const path = this.getAttribute('data-reel-route');
      if (path) state.routeAnimations?.push(path);
      return nativeAnimate.apply(this, args);
    };
  });
  await page.getByRole('navigation', { name: 'Primary navigation' })
    .getByRole('link', { name: 'Movies', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Movies', level: 1, exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { routeAnimations?: string[] }).routeAnimations)).toEqual([]);
});

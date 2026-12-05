import { expect, test } from '@playwright/test';
import { installMediaFixture, fulfillMedia, MEDIA_SERVER, movie } from './fixtures/media-detail';

test.beforeEach(async ({ page }) => {
  const fixture = await installMediaFixture(page);
  const movies = Array.from({ length: 24 }, (_, index) => ({
    ...movie, Id: `carousel-${index}`, Name: `Carousel movie ${index}`
  }));
  for (const item of movies) fixture.records.set(item.Id, item);
  await page.route(`${MEDIA_SERVER}/Items/Latest?**`, (route) => fulfillMedia(route, { json: movies }));
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/');
});

test('pointer focus keeps a grouped carousel stationary and opens the clicked movie', async ({ page }) => {
  const row = page.getByRole('region', { name: 'Recently Added Movies', exact: true });
  await row.scrollIntoViewIfNeeded();
  const card = row.locator('article').nth(3).getByRole('link').first();
  await card.scrollIntoViewIfNeeded();
  await expect(card).toBeInViewport();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.mouse.down();
  await page.waitForTimeout(250);
  expect(Math.abs((await card.boundingBox())!.x - box.x)).toBeLessThan(2);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/item\/carousel-3$/);
  await expect(page.getByRole('heading', { name: 'Carousel movie 3', level: 1 })).toBeAttached();
});

test('a real drag scrolls the row without opening a movie', async ({ page }) => {
  const row = page.getByRole('region', { name: 'Recently Added Movies', exact: true });
  await row.scrollIntoViewIfNeeded();
  const card = row.locator('article').nth(3).getByRole('link').first();
  await card.scrollIntoViewIfNeeded();
  await expect(card).toBeInViewport();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x - 250, box.y + 40, { steps: 16 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/$/);
  expect((await card.boundingBox())!.x).toBeLessThan(box.x - 100);
});

test('keyboard focus reveals the containing snap group, not the end of the carousel', async ({ page }) => {
  const row = page.getByRole('region', { name: 'Recently Added Movies', exact: true });
  await row.scrollIntoViewIfNeeded();
  const card = row.locator('article').nth(3).getByRole('link').first();
  await card.scrollIntoViewIfNeeded();
  await card.focus();
  await card.press('ArrowRight');
  const focused = page.locator(':focus');
  await expect(focused).toBeVisible();
  const box = (await focused.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1440);
});

test('leaves modified arrow shortcuts available while focus is inside a shelf', async ({ page }) => {
  const row = page.getByRole('region', { name: 'Recently Added Movies', exact: true });
  const first = row.locator('article').first().getByRole('link').first();
  await first.focus();
  await page.keyboard.press('ArrowRight');
  const action = row.locator('article').first().getByRole('button', { name: 'Play Carousel movie 0' });
  await expect(action).toBeFocused();

  const uncanceled = await action.evaluate((element) => {
    const modifiers = [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }];
    return modifiers.every((modifier) =>
      ['ArrowLeft', 'ArrowRight'].every((key) =>
        element.dispatchEvent(new KeyboardEvent('keydown', {
          ...modifier, key, bubbles: true, cancelable: true
        }))
      )
    );
  });
  expect(uncanceled).toBe(true);
  await expect(action).toBeFocused();
});

test('card lift interpolates smoothly and reduced motion keeps the artwork still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const row = page.getByRole('region', { name: 'Recently Added Movies', exact: true });
  await row.scrollIntoViewIfNeeded();
  const card = row.locator('article').nth(2);
  await card.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  const surface = card.locator('.reel-media-surface');
  const initialY = (await surface.boundingBox())!.y;
  await card.hover({ position: { x: 70, y: 40 } });
  const positions = await surface.evaluate(async (element) => {
    const samples: number[] = [];
    for (let frame = 0; frame < 20; frame++) {
      samples.push(element.getBoundingClientRect().y);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    return samples;
  });
  expect(positions.some((y) => y < initialY - 0.05 && y > initialY - 3.95)).toBe(true);
  expect(positions.at(-1)).toBeCloseTo(initialY - 4, 0);
  const actions = card.locator('[data-reel-media-actions]').last();
  await expect(actions).toHaveCSS('opacity', '1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(surface).toHaveCSS('translate', 'none');
  await expect(card.locator('.reel-media-image')).toHaveCSS('scale', '1');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => { document.documentElement.dataset.reelReduceMotion = 'true'; });
  await expect(surface).toHaveCSS('translate', 'none');
  await expect(card.locator('.reel-media-image')).toHaveCSS('scale', '1');
});

test('keeps focus on each shelf arrow when it reaches the boundary', async ({ page }) => {
  const title = 'Recently Added Movies';
  const shelf = page.getByRole('region', { name: title, exact: true });
  const left = shelf.getByRole('button', { name: `Scroll ${title} left` });
  const right = shelf.getByRole('button', { name: `Scroll ${title} right` });

  for (const [arrow, opposite] of [[right, left], [left, right]] as const) {
    await expect(arrow).toBeEnabled();
    await arrow.focus();
    for (let step = 0; step < 24 && await arrow.isEnabled(); step++) {
      await page.keyboard.press('Enter');
    }
    await expect(arrow).toBeDisabled();
    await expect(arrow).toBeFocused();
    await expect(arrow).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect(arrow).toBeDisabled();
    await expect(opposite).toBeEnabled();
  }
});

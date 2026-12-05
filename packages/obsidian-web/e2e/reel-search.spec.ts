import { expect, test, type Page } from '@playwright/test';
import { installMediaFixture, fulfillMedia, MEDIA_SERVER } from './fixtures/media-detail';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { createRequire } from 'node:module';

const catalog: BaseItemDto[] = (
  [
    { Id: 'exact', Name: 'Moana', Type: 'Movie', ProductionYear: 2016, Genres: ['Adventure'] },
    {
      Id: 'prefix',
      Name: 'Moana 2',
      Type: 'Movie',
      ProductionYear: 2024,
      Genres: ['Adventure'],
      UserData: { Key: 'prefix', IsFavorite: true },
      CommunityRating: 10
    },
    ...(
      ['Series', 'Season', 'Episode', 'MusicArtist', 'MusicAlbum', 'Audio', 'Playlist'] as const
    ).map((Type, i) => ({
      Id: `mixed-${i}`,
      Name: `Moana ${Type}`,
      Type,
      ProductionYear: 2024,
      Genres: ['Drama']
    })),
    {
      Id: 'interstellar',
      Name: 'Interstellar',
      Type: 'Movie',
      ProductionYear: 2014,
      Genres: ['Sci-Fi']
    },
    { Id: 'hidden', Name: 'Moana restricted', Type: 'Movie', PlayAccess: 'None' }
  ] satisfies BaseItemDto[]
).map((item) => ({ ...item, ImageTags: { Primary: 'poster' } }));
async function fixture(page: Page) {
  await installMediaFixture(page);
  const calls: URL[] = [];
  let fail = false;
  let slow = false;
  await page.route(`${MEDIA_SERVER}/Items?**`, async (route) => {
    const url = new URL(route.request().url());
    calls.push(url);
    if (fail) return fulfillMedia(route, { status: 503, json: {} });
    if (slow) await new Promise((resolve) => setTimeout(resolve, 700));
    const term = (url.searchParams.get('searchTerm') ?? '').toLowerCase();
    if (term === 'pages') {
      const start = Number(url.searchParams.get('startIndex') ?? 0);
      return fulfillMedia(route, {
        json: {
          Items: Array.from({ length: start === 0 ? 60 : 1 }, (_, i) => ({
            Id: `page-${start + i}`,
            Name: `Pages ${start + i}`,
            Type: 'Movie'
          })),
          TotalRecordCount: 61
        }
      });
    }
    const types = url.searchParams.getAll('includeItemTypes').flatMap((value) => value.split(','));
    const items = catalog.filter(
      (item) =>
        (!term || item.Name!.toLowerCase().includes(term)) &&
        (!types[0] || types.includes(item.Type!)) &&
        (!url.searchParams.get('genres') ||
          item.Genres?.includes(url.searchParams.get('genres')!)) &&
        (!url.searchParams.get('years') ||
          item.ProductionYear === Number(url.searchParams.get('years'))) &&
        (!url.searchParams.get('isFavorite') || item.UserData?.IsFavorite)
    );
    await fulfillMedia(route, { json: { Items: items, TotalRecordCount: items.length } }).catch(
      () => {}
    );
  });
  await page.route(`${MEDIA_SERVER}/Genres?**`, (route) =>
    fulfillMedia(route, {
      json: { Items: ['Adventure', 'Drama', 'Sci-Fi'].map((Name) => ({ Name })) }
    })
  );
  await page.route(`${MEDIA_SERVER}/Years?**`, (route) =>
    fulfillMedia(route, {
      json: { Items: [2014, 2016, 2024].map((year) => ({ Name: String(year) })) }
    })
  );
  await page.route(`${MEDIA_SERVER}/Artists?**`, (route) =>
    fulfillMedia(route, {
      json: {
        Items: catalog.filter(
          (item) =>
            item.Type === 'MusicArtist' &&
            item
              .Name!.toLowerCase()
              .includes(
                (new URL(route.request().url()).searchParams.get('searchTerm') ?? '').toLowerCase()
              )
        ),
        TotalRecordCount: 1
      }
    })
  );
  await page.route('**/api/orbit/seerr/status', (route) =>
    fulfillMedia(route, { json: { enabled: true, canRequest: false } })
  );
  await page.route('**/api/orbit/seerr/search**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await fulfillMedia(route, {
      json: {
        items: [
          { tmdbId: 999, mediaType: 'movie', title: 'Moana Beyond', availability: 'requestable' }
        ]
      }
    });
  });
  return {
    calls,
    setFail: (value: boolean) => {
      fail = value;
    },
    setSlow: (value: boolean) => {
      slow = value;
    }
  };
}
test('keeps media type filters clickable while full-page suggestions are open', async ({ page }) => {
  await fixture(page);
  await page.goto('/search');

  const input = page.getByRole('combobox', { name: 'Search library' });
  await input.fill('Moana');
  await expect(page.getByRole('listbox', { name: 'Search suggestions' })).toBeVisible();

  const episodes = page.getByRole('button', { name: 'Episodes', exact: true });
  await episodes.click({ timeout: 2_500 });
  await expect(episodes).toHaveAttribute('aria-pressed', 'true');
});

test('ranking, unified types, real filters, typo fallback, empty and retry', async ({ page }) => {
  const data = await fixture(page);
  await page.goto('/search?q=Moana');
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana');
  await expect(page.locator('.reel-search-card')).toHaveCount(8);
  await expect(page.getByText('Moana restricted')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tracks', exact: true }).click();
  await expect(page.locator('.reel-search-card, .reel-search-top > a')).toHaveCount(1);
  await expect(page.locator('.reel-search-top > a')).toHaveAttribute(
    'href',
    '/music/search?q=Moana%20Audio'
  );
  await page.getByRole('button', { name: 'Movies', exact: true }).click();
  await page.getByRole('combobox', { name: 'Year', exact: true }).click();
  await page.getByRole('option', { name: '2024', exact: true }).click();
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana 2');
  expect(data.calls.some((url) => url.searchParams.get('years') === '2024')).toBe(true);
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  const input = page.getByRole('combobox', { name: 'Search library' });
  await input.fill('Interstelar');
  await input.press('Escape');
  await expect(
    page.locator('.reel-search-card strong').filter({ hasText: /^Interstellar$/ })
  ).toBeVisible();
  await input.fill('zzzzzz');
  await input.press('Escape');
  await expect(page.getByRole('heading', { name: /No matches/ })).toBeVisible();
  data.setFail(true);
  await input.fill('network');
  await input.press('Escape');
  await expect(page.getByRole('button', { name: 'Retry search', exact: true })).toBeVisible();
  data.setFail(false);
  await page.getByRole('button', { name: 'Retry search', exact: true }).click();
  await expect(page.getByRole('heading', { name: /No matches/ })).toBeVisible();
});
test('debounces, shares quick-search cache, preserves results and cancels obsolete requests', async ({
  page
}) => {
  const data = await fixture(page);
  await page.goto('/search');
  const input = page.getByRole('combobox', { name: 'Search library' });
  await input.pressSequentially('Moana', { delay: 20 });
  await input.press('Escape');
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana');
  expect(data.calls.filter((url) => url.searchParams.get('searchTerm') === 'Moana')).toHaveLength(
    1
  );
  data.setSlow(true);
  await input.fill('interstellar');
  await expect(
    page.getByRole('status').filter({ hasText: 'Searching your library' })
  ).toBeVisible();
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana');
  await input.fill('Moana');
  await input.press('Escape');
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana');
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Search library' }).fill('Moana');
  await expect(dialog.getByRole('option')).toHaveCount(8);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(data.calls.filter((url) => url.searchParams.get('searchTerm') === 'Moana')).toHaveLength(
    1
  );
});
test('pagination, composition input, URL restoration and session expiry', async ({ page }) => {
  const data = await fixture(page);
  await page.goto('/search');
  const input = page.getByRole('combobox', { name: 'Search library' });
  await input.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      element,
      'Moana'
    );
    element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        inputType: 'insertCompositionText',
        data: 'Moana',
        isComposing: true
      })
    );
  });
  await page.waitForTimeout(250);
  expect(data.calls.filter((url) => url.searchParams.has('searchTerm'))).toHaveLength(0);
  await input.evaluate((element) =>
    element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'Moana' }))
  );
  await input.press('Escape');
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana');
  await page.evaluate(() => {
    (window as unknown as { searchDocument: string }).searchDocument = 'persistent';
  });
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Search library' }).fill('pages');
  await dialog.getByRole('button', { name: 'Open full search' }).click();
  await expect(input).toHaveValue('pages');
  await expect(page.locator('.reel-search-card, .reel-search-top > a')).toHaveCount(60);
  await page.getByRole('button', { name: 'Show more results' }).click();
  await expect(page.locator('.reel-search-card, .reel-search-top > a')).toHaveCount(61);
  await expect(page.getByRole('button', { name: 'Show more results' })).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { searchDocument: string }).searchDocument)
  ).toBe('persistent');
  await page.reload();
  await expect(input).toHaveValue('pages');
  await page.route(`${MEDIA_SERVER}/Items?**`, (route) =>
    fulfillMedia(route, { status: 401, json: {} })
  );
  await input.fill('expired session');
  await input.press('Escape');
  await page.waitForURL('**/login', { timeout: 15000 });
});
test('keeps focus in recent searches as items are removed or cleared', async ({ page }) => {
  await fixture(page);
  await page.goto('/search');
  const input = page.getByRole('combobox', { name: 'Search library' });
  const heading = page.getByRole('heading', { name: 'Recent searches', exact: true });
  const remove = (term: string) =>
    page.getByRole('button', { name: `Remove ${term} from recent searches`, exact: true });
  const remember = async (...terms: string[]) => {
    for (const term of terms) {
      await input.fill(term);
      await input.press('Enter');
    }
    await input.fill('');
    await input.press('Escape');
    await expect(heading).toBeVisible();
  };

  await remember('Moana', 'Interstellar', 'Pages');
  await remove('Interstellar').press('Enter');
  await expect(remove('Interstellar')).toBeHidden();
  await expect(remove('Moana')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(remove('Pages')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading).toBeHidden();
  await expect(input).toBeFocused();

  await remember('Moana', 'Pages');
  await page.getByRole('button', { name: 'Clear history', exact: true }).press('Enter');
  await expect(heading).toBeHidden();
  await expect(input).toBeFocused();
  await page.reload();
  await expect(heading).toBeHidden();
});

test('Back restores focus to a keyboard-activated search result without changing scroll', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto('/search?q=pages');

  const results = page.locator('.reel-search-card');
  const result = results.nth(15);
  await result.focus();
  const href = (await result.getAttribute('href'))!;
  const id = href.split('/').at(-1)!;
  await page.route(`${MEDIA_SERVER}/Items/${id}?**`, (route) =>
    fulfillMedia(route, { json: { Id: id, Name: 'Result detail', Type: 'Movie' } })
  );
  const savedScroll = await page.evaluate(() => window.scrollY);
  expect(savedScroll).toBeGreaterThan(300);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Result detail', level: 1 })).toBeVisible();

  await page.goBack();
  await expect(result).toHaveAttribute('href', href);
  await expect(result).toBeFocused();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - savedScroll)).toBeLessThan(1);
  // The installed WebKit runner skips links in its default Tab order.
  if (browserName !== 'webkit') {
    await page.keyboard.press('Tab');
    await expect(results.nth(16)).toBeFocused();
  }
});

test('retries only the failed search page and preserves the results already loaded', async ({ page }) => {
  const { calls } = await fixture(page);
  let pageUnavailable = true;
  const artistOffsets: number[] = [];
  await page.route(`${MEDIA_SERVER}/Artists?**`, (route) => {
    const start = Number(new URL(route.request().url()).searchParams.get('startIndex') ?? 0);
    artistOffsets.push(start);
    return fulfillMedia(route, {
      json: {
        Items: Array.from({ length: 60 }, (_, index) => ({
          Id: `artist-page-${start + index}`, Name: `Pages artist ${start + index}`, Type: 'MusicArtist'
        })),
        TotalRecordCount: 180
      }
    });
  });
  await page.route(`${MEDIA_SERVER}/Items?**`, (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (pageUnavailable && params.get('searchTerm') === 'pages' && params.get('startIndex') === '60') {
      return fulfillMedia(route, { status: 503, json: {} });
    }
    return route.fallback();
  });

  await page.goto('/search?q=pages');
  const results = page.locator('.reel-search-card, .reel-search-top > a');
  await expect(results).toHaveCount(120);
  await page.getByRole('button', { name: 'Show more results' }).click();
  const retry = page.getByRole('button', { name: 'Retry loading more results' });
  await expect(retry).toBeVisible();
  await expect(results).toHaveCount(180);
  await expect(page.getByText('Library search is unavailable.', { exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Retry search', exact: true })).toBeHidden();

  pageUnavailable = false;
  await retry.click();
  await expect(results).toHaveCount(181);
  const libraryOffsets = calls.filter((url) => url.searchParams.get('searchTerm') === 'pages')
    .map((url) => Number(url.searchParams.get('startIndex') ?? 0));
  expect(libraryOffsets).toEqual([0, 60]);
  expect(artistOffsets).toEqual([0, 60]);
});

test('keyboard suggestions, committed history, external independence and accessible mobile layouts', async ({
  page
}, testInfo) => {
  await fixture(page);
  await page.goto('/search');
  const input = page.getByRole('combobox', { name: 'Search library' });
  await input.fill('Moana');
  await expect(page.getByRole('option')).toHaveCount(5);
  await input.press('ArrowDown');
  const optionId = await input.getAttribute('aria-activedescendant');
  expect(optionId).toBeTruthy();
  await expect(page.locator(`[id="${optionId}"]`)).toHaveAttribute('aria-selected', 'true');
  await input.press('Escape');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Include external results' }).click();
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana');
  await expect(page.getByText('External · View details')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search query' }).click();
  await input.press('Escape');
  await expect(page.getByRole('heading', { name: 'Recent searches' })).toBeVisible();
  await input.fill('Moana');
  await input.press('Escape');
  await expect(page.locator('.reel-search-top strong')).toHaveText('Moana');
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe: { run: (node: Element) => Promise<{ violations: Array<{ id: string }> }> };
      }
    ).axe;
    return (await axe.run(document.querySelector('main')!)).violations.map((v) => v.id);
  });
  expect(violations).toEqual([]);
  for (const [width, height] of [
    [1440, 960],
    [390, 844],
    [844, 390],
    [320, 700]
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    if (testInfo.project.name === 'chromium')
      await page.screenshot({
        path: `test-results/search-${width}.png`,
        fullPage: true,
        animations: 'disabled'
      });
  }
});

test('returns keyboard focus to the launcher when quick search closes', async ({ page }) => {
  await fixture(page);
  await page.goto('/search');

  for (const viewport of [{ width: 568, height: 320 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    const navigation = viewport.width < 768
      ? page.getByRole('navigation', { name: 'Mobile navigation', exact: true })
      : page.getByRole('banner');
    const launcher = navigation.getByRole('button', { name: 'Search library', exact: true });
    await launcher.press('Enter');

    const dialog = page.getByRole('dialog', { name: 'Search your library' });
    await expect(dialog.getByRole('combobox', { name: 'Search library' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();
  }
});

test('quick search remains above a tablet keyboard that shrinks the visual viewport', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await fixture(page);
  await page.goto('/search');
  await page.keyboard.press('Control+k');

  const dialog = page.getByRole('dialog', { name: 'Search your library' });
  const input = dialog.getByRole('combobox', { name: 'Search library' });
  await input.fill('Moana');
  await expect(dialog.getByRole('option')).toHaveCount(8);

  const visibleHeight = 420;
  const visibleTop = 24;
  await page.evaluate(({ visibleHeight, visibleTop }) => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, {
      height: { configurable: true, value: visibleHeight },
      offsetTop: { configurable: true, value: visibleTop }
    });
    viewport.dispatchEvent(new Event('resize'));
  }, { visibleHeight, visibleTop });

  await expect.poll(async () => {
    const bounds = await dialog.boundingBox();
    return bounds !== null && bounds.y >= visibleTop && bounds.y + bounds.height <= visibleTop + visibleHeight;
  }).toBe(true);
});

test('search controls stay aligned across devices and quick search fits a short keyboard viewport', async ({ page }) => {
  await fixture(page);
  await page.goto('/search');
  const input = page.getByRole('combobox', { name: 'Search library' });
  for (const width of [320, 390, 600, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await input.fill('Moana');
    await expect(page.getByRole('option')).toHaveCount(5);
    const filters = page.getByRole('group', { name: 'Search filters' });
    const expandedY = (await filters.boundingBox())!.y;
    await input.press('Escape');
    expect(Math.abs((await filters.boundingBox())!.y - expandedY)).toBeLessThan(2);
    const genre = (await page.getByRole('combobox', { name: 'Genre', exact: true }).boundingBox())!;
    const year = (await page.getByRole('combobox', { name: 'Year', exact: true }).boundingBox())!;
    expect(genre.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(genre.y - year.y)).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Submit search', exact: true }).click();
    await expect(input).not.toBeFocused();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect.poll(async () => {
    const box = (await dialog.boundingBox())!;
    return Math.abs(box.x + box.width / 2 - 720);
  }).toBeLessThan(12); // Allow the stable scrollbar gutter's half-width.
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByRole('combobox', { name: 'Search library' }).fill('Moana');
  await expect(dialog.getByRole('option')).toHaveCount(8);
  await page.setViewportSize({ width: 390, height: 360 });
  await expect.poll(async () => (await dialog.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y + box.height).toBeLessThanOrEqual(360);
  await expect(dialog.getByRole('combobox', { name: 'Search library' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

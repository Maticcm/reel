import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { installMediaFixture, fulfillMedia, MEDIA_SERVER, TICKS } from './fixtures/media-detail';
const require = createRequire(import.meta.url);
const errors = new WeakMap<Page, string[]>();
// A forced document replacement aborts speculative RSC requests. WebKit reports
// those browser cancellations as access-control exceptions even for same-origin
// requests. Finish them before testing direct access/refresh; normal client
// navigation remains exercised separately against the live library.
async function visitDetail(page: Page, url: string) {
  if (test.info().project.name === 'webkit' && page.url() !== 'about:blank')
    await page.waitForLoadState('networkidle');
  await page.goto(url);
}
async function refreshDetail(page: Page) {
  if (test.info().project.name === 'webkit') await page.waitForLoadState('networkidle');
  await page.reload();
}

test.beforeEach(async ({ page }) => {
  const entries: string[] = [];
  errors.set(page, entries);
  page.on('pageerror', (error) => entries.push(error.message));
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      /hydration|hydrate|react state|uncaught/i.test(message.text())
    )
      entries.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page) ?? []).toEqual([]);
});

test('recovers detail artwork when an alternate image size fails', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await installMediaFixture(page);
  let alternateFailed = false;
  let baseAvailable = true;
  await page.route(`${MEDIA_SERVER}/Items/film/Images/Backdrop?**`, async (route) => {
    const url = new URL(route.request().url());
    const baseRequest = url.searchParams.get('maxWidth') === '3840';
    if (baseRequest && baseAvailable) {
      await route.fallback();
      return;
    }
    if (!baseRequest) alternateFailed = true;
    await fulfillMedia(route, { status: 503, body: '' });
  });

  await visitDetail(page, '/item/film');
  await expect.poll(() => alternateFailed).toBe(true);
  const image = page.getByTestId('media-hero').locator('.reel-detail-art img');
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth || 0))
    .toBeGreaterThan(0);
  await expect(image).not.toHaveAttribute('srcset');

  baseAvailable = false;
  await refreshDetail(page);
  await expect(page.getByTestId('media-hero').locator('.reel-detail-art [data-slot="reel-poster-fallback"]'))
    .toBeVisible();
});

test('recovers cached movie details from a temporary refresh error and respects denied access', async ({ page }) => {
  await installMediaFixture(page);
  let status = 200;
  await page.route(`${MEDIA_SERVER}/Items/film?**`, (route) =>
    status === 200 ? route.fallback() : fulfillMedia(route, { status, json: {} })
  );
  await visitDetail(page, '/item/film');
  const title = page.getByRole('heading', { name: 'Night Crossing', exact: true, level: 1 });
  const movies = page.getByRole('navigation', { name: 'Primary navigation' })
    .getByRole('link', { name: 'Movies', exact: true });
  const returnToStaleDetail = async (failure: number) => {
    await movies.click();
    await expect(page.getByRole('heading', { name: 'Movies', level: 1 })).toBeVisible();
    await page.clock.setSystemTime(await page.evaluate(() => Date.now() + 70_000));
    status = failure;
    await page.goBack();
  };

  await expect(title).toBeVisible();
  await returnToStaleDetail(503);
  const alert = page.getByRole('alert').filter({ hasText: 'Couldn’t refresh these details' });
  await expect(alert).toBeVisible();
  await expect(title).toBeVisible();
  const retry = alert.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeEnabled();
  status = 200;
  await retry.click();
  await expect(alert).toBeHidden();
  await expect(title).toBeVisible();

  await returnToStaleDetail(403);
  await expect(page.getByRole('heading', { name: 'Title unavailable', exact: true })).toBeVisible();
  await expect(title).toBeHidden();
  await expect(alert).toBeHidden();
});

for (const [description, items] of [
  ['a missing item list', null],
  ['unusable entries', [null, { item: {} }]]
] as const) {
  test(`uses Jellyfin recommendations when ORBIT returns ${description}`, async ({ page }) => {
    const { records } = await installMediaFixture(page);
    const recommended = records.get('completed')!;
    await page.route('**/api/recommendations/similar/film?**', (route) =>
      fulfillMedia(route, { json: { items } })
    );
    await page.route(`${MEDIA_SERVER}/Items/film/Similar?**`, (route) =>
      fulfillMedia(route, { json: { Items: [recommended] } })
    );

    await visitDetail(page, '/item/film');
    const detail = page.getByTestId('media-detail-page');
    await expect(detail.getByRole('heading', { name: 'Night Crossing', exact: true })).toBeVisible();
    const shelf = detail.getByRole('region', { name: 'More Like This', exact: true });
    await expect(shelf.getByRole('link', { name: recommended.Name!, exact: true }).first()).toBeVisible();
    await expect(detail.getByTestId('media-actions').getByRole('button', { name: 'More actions' })).toBeVisible();
  });
}

test('keeps the focused cast link and its outline inside the strip', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await installMediaFixture(page);
  const film = fixture.records.get('film')!;
  fixture.records.set('film', {
    ...film,
    People: Array.from({ length: 10 }, (_, index) => ({
      Id: `cast-${index}`,
      Name: `Cast member ${index + 1}`,
      Type: 'Actor',
      Role: 'Ensemble'
    }))
  });
  await visitDetail(page, '/item/film');

  const links = page.getByRole('region', { name: 'Cast and crew' }).getByRole('link');
  await expect(links).toHaveCount(10);
  const outlineClipped = (index: number) => links.nth(index).evaluate((link) => {
    const strip = link.closest('.reel-cast-strip')!.getBoundingClientRect();
    const card = link.getBoundingClientRect();
    const style = getComputedStyle(link);
    const outline = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    return card.left - outline < strip.left - 1 || card.right + outline > strip.right + 1;
  });

  // Playwright's WebKit port skips links in its default Tab order.
  for (let index = 0; index < 10; index++) {
    const link = links.nth(index);
    if (index === 0 || browserName === 'webkit') await link.focus();
    else await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    await expect.poll(() => outlineClipped(index)).toBe(false);
  }
  if (browserName === 'webkit') await links.nth(8).focus();
  else await page.keyboard.press('Shift+Tab');
  await expect(links.nth(8)).toBeFocused();
  await expect.poll(() => outlineClipped(8)).toBe(false);
});

test('keyboard focus keeps chapter cards and their outlines visible', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const fixture = await installMediaFixture(page);
  const film = fixture.records.get('film')!;
  fixture.records.set('film', {
    ...film,
    Chapters: Array.from({ length: 10 }, (_, index) => ({
      Name: `Chapter ${index + 1}`,
      StartPositionTicks: index * 60 * TICKS
    }))
  });
  await visitDetail(page, '/item/film');

  const links = page.getByRole('region', { name: 'Chapters' }).getByRole('link');
  await expect(links).toHaveCount(10);
  const expectVisibleFocus = async (index: number) => {
    const link = links.nth(index);
    await expect(link).toBeFocused();
    await expect.poll(() => link.evaluate((card) => {
      const rail = card.parentElement!.getBoundingClientRect();
      const bounds = card.getBoundingClientRect();
      const style = getComputedStyle(card);
      const outline = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      const tolerance = 1;
      return card.matches(':focus-visible') && outline > 0 &&
        bounds.left - outline >= rail.left - tolerance &&
        bounds.right + outline <= rail.right + tolerance &&
        bounds.top - outline >= rail.top - tolerance &&
        bounds.bottom + outline <= rail.bottom + tolerance;
    })).toBe(true);
  };

  await page.keyboard.press('Shift');
  await links.first().focus();
  await expectVisibleFocus(0);
  for (let index = 1; index < 10; index++) {
    // Playwright's WebKit port skips links in its default Tab order.
    if (browserName === 'webkit') await links.nth(index).focus();
    else await page.keyboard.press('Tab');
    await expectVisibleFocus(index);
  }
  if (browserName === 'webkit') await links.nth(8).focus();
  else await page.keyboard.press('Shift+Tab');
  await expectVisibleFocus(8);
});

test('chapter artwork fallback leaves one visible title and keeps the chapter link', async ({ page }) => {
  const fixture = await installMediaFixture(page);
  const film = fixture.records.get('film')!;
  fixture.records.set('film', {
    ...film,
    Chapters: [{ Name: 'A message ashore', StartPositionTicks: 1200 * TICKS }]
  });
  await visitDetail(page, '/item/film');

  const chapter = page.getByRole('region', { name: 'Chapters' }).getByRole('link', {
    name: 'A message ashore 20:00',
    exact: true
  });
  await expect(chapter.locator('[data-slot="reel-poster-fallback"]')).toBeVisible();
  await expect(chapter.getByText('A message ashore', { exact: true })).toHaveCount(1);
  await expect(chapter.getByText('A message ashore', { exact: true })).toBeVisible();
  await expect(chapter).toHaveAttribute('href', `/watch/film?t=${1200 * TICKS}&source=theatrical`);
});

test('movie action menu fits narrow viewports with enlarged text', async ({ page }) => {
  await installMediaFixture(page);
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
    { width: 422, height: 195 }
  ]) {
    await page.setViewportSize(viewport);
    await visitDetail(page, '/item/film');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const trigger = page.getByTestId('media-actions').getByRole('button', { name: 'More actions' });
    await trigger.press('Enter');
    const menu = page.getByRole('menu');
    const items = menu.getByRole('menuitem');
    await expect(items.first()).toBeFocused();
    await expect(menu).toBeInViewport({ ratio: 0.99 });

    await page.keyboard.press('End');
    await expect(items.last()).toBeFocused();
    await expect.poll(() => items.last().evaluate((item) => {
      const menu = item.closest('[role="menu"]')!;
      const menuBounds = menu.getBoundingClientRect();
      const label = document.createRange();
      label.selectNodeContents(item);
      return [...label.getClientRects()].every((rect) =>
        rect.left >= menuBounds.left && rect.right <= menuBounds.right
      );
    })).toBe(true);
    await expect(items.last()).toBeInViewport({ ratio: 0.97 });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test('an open movie action menu keeps its focused item visible when the viewport gets shorter', async ({
  page
}) => {
  await page.setViewportSize({ width: 422, height: 450 });
  await installMediaFixture(page);
  await visitDetail(page, '/item/film');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  const trigger = page.getByTestId('media-actions').getByRole('button', { name: 'More actions' });
  await trigger.press('Enter');
  const menu = page.getByRole('menu');
  const last = menu.getByRole('menuitem').last();
  await page.keyboard.press('End');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.97 });

  await page.setViewportSize({ width: 422, height: 195 });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.97 });
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('technical specifications wrap container values and full track names with enlarged text', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const fixture = await installMediaFixture(page);
  const film = fixture.records.get('film')!;
  const audio = 'English Dolby Digital Plus commentary with descriptive audio';
  const subtitle = 'English SDH and forced subtitles with descriptive captions';
  fixture.records.set('film', {
    ...film,
    MediaStreams: [
      { Type: 'Audio', Index: 1, Codec: 'eac3', ChannelLayout: '5.1 surround', DisplayTitle: audio },
      { Type: 'Subtitle', Index: 2, Codec: 'subrip', DisplayTitle: subtitle }
    ]
  });
  await visitDetail(page, '/item/film');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  const trigger = page.getByTestId('media-actions').getByRole('button', { name: 'More actions' });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.press('Enter');
  await page.getByRole('menuitem', { name: 'Technical file specifications' }).press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Night Crossing' });
  await expect(sheet.getByRole('button', { name: 'Close panel' })).toBeFocused();
  await expect.poll(() => sheet.evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
  for (const name of [audio, subtitle]) {
    const label = sheet.getByText(name, { exact: true });
    await label.scrollIntoViewIfNeeded();
    await expect(label).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => label.evaluate((text) => text.scrollWidth - text.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('movie resume, progress, version persistence, and player source handoff', async ({ page }) => {
  const fixture = await installMediaFixture(page);
  await visitDetail(page, '/item/film');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Night Crossing', exact: true })
  ).toBeVisible();
  await expect(
    page.getByTestId('media-actions').getByRole('link', { name: 'Resume', exact: true })
  ).toHaveAttribute('href', `/watch/film?t=${600 * TICKS}&source=theatrical`);
  await expect(
    page.getByTestId('media-hero').getByRole('progressbar', { name: 'Watched progress' })
  ).toHaveAttribute('aria-valuenow', '11');
  await page.getByRole('combobox', { name: 'Version', exact: true }).click();
  await page.getByRole('option', { name: "Director's cut", exact: true }).click();
  await expect(page).toHaveURL(/version=directors-cut/);
  await expect(
    page.getByTestId('media-actions').getByRole('link', { name: 'Resume', exact: true })
  ).toHaveAttribute('href', /source=directors-cut/);
  await refreshDetail(page);
  await expect(page.getByRole('combobox', { name: 'Version', exact: true })).toHaveText(
    "Director's cut",
    { timeout: 20000 }
  );
  await page
    .getByTestId('media-actions')
    .getByRole('link', { name: 'Resume', exact: true })
    .click();
  await expect
    .poll(() => fixture.writes.find((entry) => entry.path.includes('/PlaybackInfo')))
    .toBeTruthy();
  const request = fixture.writes.find((entry) => entry.path.includes('/PlaybackInfo'))!.body as {
    MediaSourceId: string;
    StartTimeTicks: number;
  };
  expect(request.MediaSourceId).toBe('directors-cut');
  expect(request.StartTimeTicks).toBe(600 * TICKS);
});

test('completed movie restarts at zero and unavailable files have no play action', async ({
  page
}) => {
  await installMediaFixture(page);
  await visitDetail(page, '/item/completed');
  await expect(
    page.getByTestId('media-actions').getByRole('link', { name: 'Watch Again' })
  ).toHaveAttribute('href', /[?]t=0&/);
  await visitDetail(page, '/item/sparse');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Uncatalogued film', exact: true })
  ).toBeVisible();
  await expect(
    page.getByTestId('media-actions').getByRole('button', { name: 'Unavailable', exact: true })
  ).toBeDisabled();
  await expect(
    page.getByTestId('media-actions').getByRole('link', { name: /Play|Resume/ })
  ).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Cast and crew' })).toHaveCount(0);
  await expect(page.getByText('NaN')).toHaveCount(0);
});

test('series resume precedes Next Up and seasons survive refresh and history', async ({ page }) => {
  const fixture = await installMediaFixture(page);
  await visitDetail(page, '/item/show');
  const action = page
    .getByTestId('media-actions')
    .getByRole('link', { name: 'Resume', exact: true });
  await expect(action).toHaveAttribute('href', `/watch/episode-two?t=${420 * TICKS}`);
  await expect(page.getByRole('combobox', { name: 'Season', exact: true })).toHaveText('Season 1');
  await expect(page.getByTestId('episode-episode-one')).toBeVisible();
  const selector = page.getByRole('combobox', { name: 'Season', exact: true });
  await selector.click();
  await page.getByRole('option', { name: 'Season 2', exact: true }).click();
  await expect(page).toHaveURL(/season=season-two/);
  await expect(page.getByTestId('episode-episode-three')).toBeVisible();
  await expect(
    page.getByTestId('episode-missing-episode').getByText('Unavailable', { exact: true })
  ).toBeVisible();
  await expect(
    page.getByTestId('episode-missing-episode').getByRole('link', { name: /Play|Resume/ })
  ).toHaveCount(0);
  await page.goBack();
  await expect(selector).toHaveText('Season 1');
  await page.goForward();
  await expect(selector).toHaveText('Season 2');
  expect(fixture.counts.get('/Shows/show/Episodes')).toBe(2);
  await refreshDetail(page);
  await expect(selector).toHaveText('Season 2');
  await selector.click();
  await page.getByRole('option', { name: 'Specials', exact: true }).click();
  await expect(page.getByTestId('episode-special')).toBeVisible();
  await selector.click();
  await page.getByRole('option', { name: 'Season 3', exact: true }).click();
  await expect(
    page.getByText('No episodes are available to your profile in this season.')
  ).toBeVisible();
});

test('series uses Next Up then the first regular episode when history is sparse', async ({
  page
}) => {
  await installMediaFixture(page, { noResume: true });
  await visitDetail(page, '/item/show');
  await expect(
    page.getByTestId('media-actions').getByRole('link', { name: 'Play next', exact: true })
  ).toHaveAttribute('href', '/watch/episode-three');
  await page.route('**/Shows/NextUp**', (route) => fulfillMedia(route, { json: { Items: [] } }));
  await refreshDetail(page);
  await expect(
    page.getByTestId('media-actions').getByRole('link', { name: 'Play next', exact: true })
  ).toHaveAttribute('href', '/watch/episode-one');
});

test('Back restores the exact episode link and selected season', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMediaFixture(page);
  await visitDetail(page, '/item/show');

  const season = page.getByRole('combobox', { name: 'Season', exact: true });
  await season.click();
  await page.getByRole('option', { name: 'Season 2', exact: true }).click();
  await expect(page).toHaveURL(/season=season-two/);

  const row = page.getByRole('region', { name: 'Episodes', exact: true }).getByTestId('episode-episode-three');
  const artwork = row.getByRole('link', { name: /^Details for / });
  const title = row.getByRole('heading', { level: 3 }).getByRole('link');
  await expect(artwork).toHaveAttribute('href', '/item/episode-three');
  await expect(title).toHaveAttribute('href', '/item/episode-three');

  for (const link of [title, artwork]) {
    await link.focus();
    await expect(link).toBeFocused();
    const before = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/item\/episode-three$/);
    await expect(page.getByRole('navigation', { name: 'Episode navigation' })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/season=season-two/);
    await expect(season).toHaveText('Season 2');
    await expect(link).toBeFocused();
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(1);
  }
});

test('direct season and episode URLs resolve context and actual accessible order', async ({
  page
}) => {
  await installMediaFixture(page);
  await visitDetail(page, '/item/season-one');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Season 1', exact: true })
  ).toBeVisible();
  await expect(page.getByText('1 of 2 watched (50%)')).toBeVisible();
  await expect(
    page
      .getByRole('navigation', { name: 'Media context' })
      .getByRole('link', { name: 'The Quiet Coast' })
  ).toHaveAttribute('href', '/item/show');
  await refreshDetail(page);
  await expect(page.getByTestId('episode-episode-two')).toBeVisible();
  await visitDetail(page, '/item/episode-two');
  await expect(
    page.getByRole('heading', { name: 'Homecoming', level: 1, exact: true })
  ).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Episode navigation' });
  await expect(navigation.getByRole('link', { name: /Previous episode/ })).toHaveAttribute(
    'href',
    '/item/episode-one'
  );
  await expect(navigation.getByRole('link', { name: /Next episode/ })).toHaveAttribute(
    'href',
    '/item/episode-three'
  );
  await expect(
    page
      .getByRole('navigation', { name: 'Media context' })
      .getByRole('link', { name: 'Season 1', exact: true })
  ).toHaveAttribute('href', '/item/season-one');
});

test('loads every episode when Jellyfin caps the response below the requested page size', async ({ page }) => {
  const { records } = await installMediaFixture(page);
  const episodes = [records.get('episode-one')!, records.get('episode-two')!];
  const requestedOffsets: number[] = [];
  await page.route(`${MEDIA_SERVER}/Shows/show/Episodes?**`, async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== 'GET' || url.searchParams.get('seasonId') !== 'season-one') {
      await route.fallback();
      return;
    }
    const offset = Number(url.searchParams.get('startIndex') ?? 0);
    requestedOffsets.push(offset);
    await fulfillMedia(route, {
      json: { Items: episodes.slice(offset, offset + 1), TotalRecordCount: episodes.length }
    });
  });

  await visitDetail(page, '/item/season-one');
  const list = page.getByRole('list', { name: 'Episode list' });
  await expect(list.getByTestId('episode-episode-one')).toBeVisible();
  await expect(list.getByTestId('episode-episode-two')).toBeVisible({ timeout: 2_000 });
  expect(requestedOffsets).toEqual([0, 1]);
});

for (const missingSeriesId of [false, true]) {
  test(`recovers season context for an episode whose parent is the series ${missingSeriesId ? 'without' : 'with'} SeriesId`, async ({ page }) => {
    const { records } = await installMediaFixture(page);
    const episode = records.get('episode-two')!;
    episode.SeasonId = undefined;
    episode.ParentId = 'show';
    if (missingSeriesId) episode.SeriesId = undefined;
    await page.route(`${MEDIA_SERVER}/Shows/show/Episodes?**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('seasonId') === 'show') {
        await fulfillMedia(route, { json: { Items: [], TotalRecordCount: 0 } });
      } else {
        await route.fallback();
      }
    });

    await visitDetail(page, '/item/episode-two');
    const context = page.getByRole('navigation', { name: 'Media context' });
    await expect(context.getByRole('link', { name: 'The Quiet Coast' })).toHaveAttribute('href', '/item/show');
    const season = context.getByRole('link', { name: 'Season 1', exact: true });
    await expect(season).toHaveAttribute('href', '/item/season-one');
    const list = page.getByRole('list', { name: 'Episode list' });
    await expect(list.getByTestId('episode-episode-two')).toHaveAttribute('aria-current', 'true');
    await expect(list.getByTestId('episode-episode-three')).toHaveCount(0);
    await season.click();
    await expect(page.getByRole('heading', { name: 'Season 1', exact: true, level: 1 })).toBeVisible();
  });
}

test('missing metadata and optional service failures do not block a title; retries recover', async ({
  page
}) => {
  const options = { failSeasons: true, failEpisodes: true };
  await installMediaFixture(page, options);
  await visitDetail(page, '/item/show');
  await expect(
    page.getByRole('heading', { name: 'The Quiet Coast', level: 1, exact: true })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry episodes' })).toBeVisible();
  options.failEpisodes = false;
  await page.getByRole('button', { name: 'Retry episodes' }).click();
  await expect(page.getByTestId('episode-episode-one')).toBeVisible();
  await visitDetail(page, '/item/no-access');
  await expect(page.getByRole('heading', { name: 'Title unavailable' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
});

test('optional recommendations load independently, exclude duplicates and denied items', async ({
  page
}) => {
  await installMediaFixture(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/recommendations/similar/**', async (route) => {
    await gate;
    await route.fallback();
  });
  await visitDetail(page, '/item/film');
  await expect(
    page.getByRole('heading', { name: 'Night Crossing', level: 1, exact: true })
  ).toBeVisible();
  await expect(
    page.getByTestId('media-actions').getByRole('link', { name: 'Resume', exact: true })
  ).toBeVisible();
  release();
  await expect(page.getByRole('heading', { name: 'More Like This', exact: true })).toBeVisible();
  const region = page.getByRole('region', { name: 'More Like This' });
  await expect(region.locator('article')).toHaveCount(1);
  await expect(region.getByText('Restricted', { exact: true })).toHaveCount(0);
});

test('favorite persistence and failure rollback use the existing user-data binding', async ({
  page
}) => {
  const options = { failFavorite: false };
  const fixture = await installMediaFixture(page, options);
  await visitDetail(page, '/item/film');
  const favorite = page.getByRole('button', { name: 'Save to Favorites', exact: true });
  await favorite.click();
  await expect(page.getByRole('button', { name: 'Remove from Favorites' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect
    .poll(() => fixture.writes.some((entry) => entry.path.includes('/UserFavoriteItems/film')))
    .toBe(true);
  options.failFavorite = true;
  await page.getByRole('button', { name: 'Remove from Favorites' }).click();
  await expect(page.getByRole('button', { name: 'Remove from Favorites' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(
    page.getByRole('alert').filter({ hasText: 'Unable to update Favorites' })
  ).toHaveText(/Unable to update Favorites/);
});

test('orphaned containers, mismatched responses, and collections resolve without infinite loading', async ({
  page
}) => {
  await installMediaFixture(page);
  await page.route('**/Items/orphan?**', (route) =>
    fulfillMedia(route, { json: { Id: 'orphan', Name: 'Orphaned season', Type: 'Season' } })
  );
  await visitDetail(page, '/item/orphan');
  await expect(page.getByRole('heading', { name: 'Orphaned season', level: 1 })).toBeVisible();
  await expect(
    page.getByTestId('media-actions').getByRole('button', { name: 'No playable episodes' })
  ).toBeDisabled();
  await expect(page.getByText('Finding episode', { exact: true })).toHaveCount(0);
  await page.route('**/Items/wrong?**', (route) =>
    fulfillMedia(route, { json: { Id: 'other', Name: 'Wrong response', Type: 'Movie' } })
  );
  await visitDetail(page, '/item/wrong');
  await expect(page.getByRole('heading', { name: 'Title unavailable' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Wrong response' })).toHaveCount(0);
  await page.route('**/Items/collection?**', (route) =>
    fulfillMedia(route, {
      json: { Id: 'collection', Name: 'Crossing Collection', Type: 'BoxSet', IsFolder: true }
    })
  );
  await page.route('**/Items?**', (route) =>
    fulfillMedia(route, {
      json: { Items: [{ Id: 'film', Type: 'Movie', Name: 'Night Crossing' }], TotalRecordCount: 1 }
    })
  );
  await visitDetail(page, '/item/collection');
  await expect(
    page
      .getByRole('region', { name: 'Collection contents' })
      .getByRole('link', { name: 'Night Crossing', exact: true })
      .first()
  ).toHaveAttribute('href', '/item/film');
  await expect(
    page.getByTestId('media-actions').getByRole('link', { name: 'Play', exact: true })
  ).toHaveCount(0);
});

test('automated accessibility covers film, series, season and episode pages', async ({ page }) => {
  await installMediaFixture(page);
  for (const id of ['film', 'show', 'season-one', 'episode-two']) {
    await visitDetail(page, `/item/${id}`);
    await expect(page.getByTestId('media-detail-page')).toBeVisible();
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const violations = await page.evaluate(async () => {
      const axe = (
        window as unknown as {
          axe: {
            run: (
              context: string,
              options: unknown
            ) => Promise<{ violations: Array<{ id: string; nodes: unknown[] }> }>;
          };
        }
      ).axe;
      return (
        await axe.run('main', {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }
        })
      ).violations;
    });
    expect(violations).toEqual([]);
  }
});

for (const [name, width, height] of [
  ['desktop', 1440, 960],
  ['portrait', 390, 844],
  ['landscape', 844, 390]
] as const) {
  for (const [id, label] of [
    ['film', 'film'],
    ['show', 'series']
  ] as const) {
    test(`${label} ${name} visual, overflow and primary-action placement`, async ({ page }) => {
      await installMediaFixture(page);
      await page.setViewportSize({ width, height });
      await visitDetail(page, `/item/${id}`);
      await expect(page.getByTestId('media-detail-page')).toBeVisible();
      if (id === 'show') await expect(page.getByTestId('episode-episode-two')).toBeVisible();
      await page.addStyleTag({ content: 'nextjs-portal { visibility: hidden !important; }' });
      await page.locator('.reel-detail-art img').evaluateAll(async (images) => {
        await Promise.all(
          images.map((image) => (image as HTMLImageElement).decode().catch(() => {}))
        );
      });
      await expect(page.getByTestId('media-hero')).toHaveScreenshot(`${label}-${name}.png`, {
        animations: 'disabled',
        maxDiffPixelRatio: 0.005
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
      const action = await page.getByTestId('media-actions').boundingBox();
      expect(action!.width).toBeLessThanOrEqual(width);
      if (name === 'portrait') expect(action!.y + action!.height).toBeLessThan(760);
    });
  }
}

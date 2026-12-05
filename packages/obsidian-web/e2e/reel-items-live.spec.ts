import { expect, test } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test('real accessible detail routes, metadata, seasons and episodes', async ({ page, context }) => {
  const { REEL_LIVE_SERVER_URL: server, REEL_LIVE_USER: username, REEL_LIVE_PASSWORD: password } = process.env;
  test.skip(!server || !username || !password, 'Set REEL_LIVE_SERVER_URL, REEL_LIVE_USER, and REEL_LIVE_PASSWORD to run this live check.');
  test.setTimeout(180000);
  if (test.info().project.name !== 'chromium')
    test
      .info()
      .annotations.push({
        type: 'playback scope',
        description:
          'Real decoding is verified in Chromium. The bundled Windows Firefox decoder reports RemoteMediaManager unavailable; Windows WebKit is not Safari. These engines still verify all real detail routes, metadata, history and mobile layouts.'
      });
  await page.route('**/api/runtime-config', (route) =>
    route.fulfill({
      json: { defaultServerUrls: [server], allowServerSelection: true }
    })
  );
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled({
    timeout: 20000
  });
  await page.getByLabel('Username', { exact: true }).fill(username!);
  await page.locator('input[name=password]').fill(password!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('/', { timeout: 20000 });
  await page.getByRole('button', { name: 'Search library', exact: true }).click();
  const quick = page.getByRole('dialog').getByRole('combobox', { name: 'Search library' });
  await quick.fill('Moana');
  await quick.press('Enter');
  await page.waitForURL('**/search?q=Moana');
  const discovered = await page.evaluate(async () => {
    const auth = JSON.parse(localStorage.getItem('obsidian.auth.v1')!);
    const server = auth.activeServerUrl;
    const session = auth.sessions[server];
    const get = async (path: string) => {
      const response = await fetch(`${server}${path}`, {
        headers: {
          Authorization: `MediaBrowser Client="Reel", Device="Reel Web", DeviceId="reel-item-qa", Version="1.0.0", Token="${session.accessToken}"`
        }
      });
      return { status: response.status, data: await response.json().catch(() => ({})) };
    };
    const list = await get(
      `/Items?userId=${session.user.Id}&recursive=true&includeItemTypes=Movie,Series&limit=20`
    );
    const movie = list.data.Items.find((item: { Type: string }) => item.Type === 'Movie');
    let series = list.data.Items.find((item: { Type: string }) => item.Type === 'Series');
    if (!series)
      series = (
        await get(`/Items?userId=${session.user.Id}&recursive=true&includeItemTypes=Series&limit=2`)
      ).data.Items[0];
    const results = [];
    for (const item of [movie, series].filter(Boolean)) {
      const full = await get(`/Items/${item.Id}?userId=${session.user.Id}`);
      const legacy = await get(`/Users/${session.user.Id}/Items/${item.Id}`);
      results.push({
        id: item.Id,
        name: item.Name,
        type: item.Type,
        status: full.status,
        full: full.data,
        legacyStatus: legacy.status,
        legacyName: legacy.data.Name
      });
    }
    const seasons = series
      ? await get(`/Shows/${series.Id}/Seasons?userId=${session.user.Id}`)
      : null;
    const episodes = series
      ? await get(`/Shows/${series.Id}/Episodes?userId=${session.user.Id}&limit=2`)
      : null;
    const album = (
      await get(
        `/Items?userId=${session.user.Id}&recursive=true&includeItemTypes=MusicAlbum&limit=1`
      )
    ).data.Items?.[0];
    const artist = (await get(`/Artists?userId=${session.user.Id}&limit=1`)).data.Items?.[0];
    const audio = (
      await get(`/Items?userId=${session.user.Id}&recursive=true&includeItemTypes=Audio&limit=1`)
    ).data.Items?.[0];
    return {
      results,
      season: seasons?.data.Items?.[0],
      episode: episodes?.data.Items?.[0],
      nextEpisode: episodes?.data.Items?.[1],
      extras: [album, artist, audio].filter(Boolean)
    };
  });
  console.log(
    'Live item lookup:',
    discovered.results.map((item) => ({
      id: item.id,
      name: item.name,
      type: item.type,
      status: item.status,
      actualType: item.full.Type,
      legacyStatus: item.legacyStatus,
      legacyName: item.legacyName
    }))
  );
  const items: BaseItemDto[] = [
    ...discovered.results.map((item) => ({ Id: item.id, Name: item.name, Type: item.type })),
    discovered.season,
    discovered.episode
  ].filter(Boolean);
  expect(items).toHaveLength(4);
  for (const item of items) {
    const detail = await context.newPage();
    await detail.goto(`/item/${item.Id}`);
    await expect(
      detail.getByRole('heading', { level: 1, name: item.Name!, exact: true })
    ).toBeAttached({ timeout: 20000 });
    await expect(detail.getByTestId('media-hero')).toBeVisible();
    await detail.reload();
    await expect(
      detail.getByRole('heading', { level: 1, name: item.Name!, exact: true })
    ).toBeAttached({ timeout: 20000 });
    if (item.Type === 'Series' || item.Type === 'Season' || item.Type === 'Episode') {
      await expect(detail.getByRole('list', { name: 'Episode list' })).toBeVisible({
        timeout: 20000
      });
      if (item.Type === 'Series') {
        const selector = detail.getByRole('combobox', { name: 'Season', exact: true });
        const original = await selector.textContent();
        await selector.click();
        const other = detail.getByRole('option').filter({ hasNotText: original! }).first();
        if (await other.count()) {
          const selected = await other.textContent();
          await other.click();
          await expect(selector).toHaveText(selected!);
          await detail.goBack();
          await expect(selector).toHaveText(original!);
          await detail.goForward();
          await expect(selector).toHaveText(selected!);
          await detail.reload();
          await expect(selector).toHaveText(selected!);
        } else await detail.keyboard.press('Escape');
      }
      const row = detail.getByRole('list', { name: 'Episode list' }).locator('li').first();
      const titleLink = row.locator('h3 a');
      const name = await titleLink.textContent();
      const href = await titleLink.getAttribute('href');
      await titleLink.click();
      await detail.waitForURL(`**${href}`);
      await expect(
        detail.getByRole('heading', { level: 1, name: name!, exact: true })
      ).toBeAttached({ timeout: 20000 });
      await expect(detail.getByRole('navigation', { name: 'Media context' })).toBeVisible();
      if (item.Type !== 'Episode') {
        await detail.goBack();
        await expect(
          detail.getByRole('heading', { level: 1, name: item.Name!, exact: true })
        ).toBeAttached();
      }
    }
    await detail.setViewportSize({ width: 1440, height: 960 });
    await detail.screenshot({
      path: `test-results/item-live-${item.Type}-desktop.png`,
      fullPage: true
    });
    await detail.setViewportSize({ width: 390, height: 844 });
    expect(await detail.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    await detail.screenshot({
      path: `test-results/item-live-${item.Type}-mobile.png`,
      fullPage: true
    });
    if (
      (item.Type === 'Movie' || item.Type === 'Episode') &&
      test.info().project.name === 'chromium'
    ) {
      const play = detail
        .getByTestId('media-actions')
        .getByRole('link', { name: /^(Play|Resume|Watch Again)$/ })
        .first();
      const target = await play.getAttribute('href');
      expect(target).toMatch(/^\/watch\//);
      const resumeSeconds =
        Number(new URL(target!, 'http://test').searchParams.get('t') ?? 0) / 10_000_000;
      await play.click();
      await detail.waitForURL(`**${target}`);
      await expect
        .poll(
          () =>
            detail.locator('video').evaluate((video) => (video as HTMLVideoElement).currentTime),
          {
            timeout: 45000,
            message: `Real ${item.Type} playback must advance`
          }
        )
        .toBeGreaterThan(resumeSeconds + 1)
        .catch(async (error) => {
          console.log(
            'Live player diagnostics',
            await detail.locator('video').evaluate((node) => {
              const video = node as HTMLVideoElement;
              return {
                error: video.error?.message,
                errorCode: video.error?.code,
                ready: video.readyState,
                network: video.networkState,
                paused: video.paused,
                source: video.currentSrc ? new URL(video.currentSrc).pathname : null
              };
            })
          );
          console.log(
            'Live player message',
            (await detail.locator('body').innerText()).slice(-700)
          );
          await detail.screenshot({
            path: `test-results/item-live-${test.info().project.name}-player-error.png`
          });
          throw error;
        });
      console.log('Live playback advanced', item.Type, item.Id);
      if (item.Type === 'Episode' && discovered.nextEpisode?.Id) {
        await detail.keyboard.press('Shift+n');
        await detail.waitForURL(`**/watch/${discovered.nextEpisode.Id}?t=0`);
        await expect
          .poll(
            () =>
              detail.locator('video').evaluate((video) => (video as HTMLVideoElement).currentTime),
            { timeout: 45000 }
          )
          .toBeGreaterThan(1);
        console.log('Live next episode advanced', discovered.nextEpisode.Id);
      }
      await detail.keyboard.press('Escape');
      await detail.waitForURL('**/item/**', { timeout: 20000 });
    }
    console.log('Loaded live detail', item.Type, item.Id, item.Name);
    await detail.close();
  }
  for (const item of discovered.extras) {
    const detail = await context.newPage();
    await detail.goto(`/item/${item.Id}`);
    if (item.Type === 'MusicAlbum' || item.Type === 'MusicArtist') {
      await detail.waitForURL(
        `**/music/${item.Type === 'MusicAlbum' ? 'album' : 'artist'}/${item.Id}`
      );
      await expect(
        detail.getByRole('heading', { level: 1, name: item.Name, exact: true })
      ).toBeAttached({ timeout: 20000 });
    } else
      await expect(
        detail.getByTestId('media-actions').getByRole('button', { name: 'Play track', exact: true })
      ).toBeEnabled({ timeout: 20000 });
    console.log('Loaded live music item', item.Type, item.Id);
    await detail.close();
  }
});

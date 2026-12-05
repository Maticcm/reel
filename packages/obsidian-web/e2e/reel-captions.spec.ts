import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { MediaSourceInfo } from '@jellyfin/sdk/lib/generated-client';
import { fulfillMedia, installMediaFixture, MEDIA_SERVER } from './fixtures/media-detail';

const video = readFileSync(new URL('./fixtures/player-preview.mp4', import.meta.url));
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results', 'reel-captions');

async function openCaptionPlayer(
  page: Page,
  options: {
    codec?: 'vtt' | 'srt';
    payload: string;
    extraStreams?: MediaSourceInfo['MediaStreams'];
  }
) {
  test.skip(
    page.context().browser()?.browserType().name() === 'webkit' && process.platform === 'win32',
    'Bundled Windows WebKit cannot decode the H.264/AAC playback fixture.'
  );
  const fixture = await installMediaFixture(page);
  const item = fixture.records.get('film')!;
  const codec = options.codec ?? 'vtt';

  const streams: NonNullable<MediaSourceInfo['MediaStreams']> = [
    { Type: 'Video', Index: 0, Codec: 'h264', Width: 1920, Height: 1080 },
    { Type: 'Audio', Index: 1, Codec: 'aac', Channels: 2, SampleRate: 48000, IsDefault: true },
    {
      Type: 'Subtitle',
      Index: 2,
      Codec: codec === 'srt' ? 'srt' : 'webvtt',
      Language: 'eng',
      DisplayTitle: codec === 'srt' ? 'English (SRT)' : 'English (Reel)',
      IsDefault: true,
      DeliveryMethod: 'External',
      DeliveryUrl: `/subtitles/primary.${codec}`
    },
    ...(options.extraStreams ?? [])
  ];

  const source: MediaSourceInfo = {
    ...item.MediaSources![0]!,
    Container: 'mp4',
    DefaultSubtitleStreamIndex: 2,
    MediaStreams: streams
  };

  await page.route(`${MEDIA_SERVER}/subtitles/primary.${codec}`, (route) =>
    fulfillMedia(route, {
      contentType: codec === 'srt' ? 'text/plain; charset=utf-8' : 'text/vtt; charset=utf-8',
      body: options.payload
    })
  );

  item.MediaSources = [source];
  await page.route(`${MEDIA_SERVER}/Items/film/PlaybackInfo**`, (route) =>
    fulfillMedia(route, { json: { PlaySessionId: 'caption-test', MediaSources: [source] } })
  );
  await page.route(`${MEDIA_SERVER}/Videos/**`, (route) =>
    fulfillMedia(route, { contentType: 'video/mp4', body: video })
  );

  await page.goto('/watch/film?t=0');
  await expect(page.locator('video')).toBeVisible();
}

test('renders Reel Signature captions across dark, bright, and complex backdrops without native double painting', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await openCaptionPlayer(page, {
    payload: `WEBVTT

00:00:00.000 --> 00:00:19.900
<v Maya Lin>Čas je že — hold the orbital gate until dawn clears the ridge.</v>

00:00:00.000 --> 00:00:19.900
<v Maya Lin>Čas je že — hold the orbital gate until dawn clears the ridge.</v>`
  });

  const stage = page.getByTestId('reel-caption-stage');
  await expect(stage).toBeVisible();

  // Identical duplicated cues in the VTT file must collapse to exactly 1 caption plate.
  const plates = stage.locator('[data-slot="reel-caption-plate"]');
  await expect(plates).toHaveCount(1);
  await expect(plates.first()).toContainText('Čas je že');
  await expect(plates.first()).toContainText('Maya Lin');
  await expect(plates.first().locator('[data-reel-speaker-bar="true"]')).toBeVisible();

  // Verify no native TextTrack is ever left in 'showing' mode while custom Reel Captions are active.
  const modes = await page.locator('video').evaluate((v: HTMLVideoElement) => {
    return Array.from(v.textTracks).map((t) => t.mode);
  });
  expect(modes).toContain('hidden');
  expect(modes).not.toContain('showing');

  // Inject an unexpected embedded/in-band text track (simulating MKV/HLS browser auto-activation)
  // and verify syncTracks suppresses it back to disabled immediately.
  await page.locator('video').evaluate((v: HTMLVideoElement) => {
    const extra = v.addTextTrack('subtitles', 'Embedded Auto', 'en');
    extra.addCue(new VTTCue(0, 20, 'DUPLICATE EMBEDDED'));
    extra.mode = 'showing';
  });
  await expect
    .poll(() =>
      page.locator('video').evaluate((v: HTMLVideoElement) =>
        Array.from(v.textTracks).every((t) => t.mode !== 'showing')
      )
    )
    .toBe(true);
  await expect(stage).not.toContainText('DUPLICATE EMBEDDED');

  // Capture screenshot over bright daylight scene backdrop, complex gradient, and pure dark frame
  const assertAboveBottomDock = async () => {
    const plateBox = await plates.first().boundingBox();
    const dockBox = await page.locator('[data-slot="player-bottom-dock"]').boundingBox();
    expect(plateBox).not.toBeNull();
    expect(dockBox).not.toBeNull();
    expect(plateBox!.y + plateBox!.height).toBeLessThanOrEqual(dockBox!.y - 8);
  };

  await assertAboveBottomDock();

  await page.locator('video').evaluate((v) => {
    const stage = v.parentElement as HTMLElement | null;
    if (stage) {
      stage.style.background =
        'linear-gradient(170deg, #E8EEF5 0%, #F4F7FA 55%, #DCE5EE 100%)';
    }
    v.style.opacity = '0.04';
  });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-1440-bright-signature.png') });

  await page.locator('video').evaluate((v) => {
    const stage = v.parentElement as HTMLElement | null;
    if (stage) {
      stage.style.background =
        'linear-gradient(125deg, #0A0C10 0%, #FFFFFF 45%, #162230 70%, #EAECEF 100%)';
    }
  });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-1440-complex-signature.png') });

  await page.locator('video').evaluate((v) => {
    const stage = v.parentElement as HTMLElement | null;
    if (stage) {
      stage.style.background = '#000000';
    }
    v.style.opacity = '1';
  });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-1440-dark-signature.png') });

  // Switch preset inside Player Appearance tab -> Classic Cinema and verify live update & button state
  await page.getByRole('button', { name: 'Audio and subtitle tracks' }).click();
  await page.getByRole('tab', { name: 'Reel Captions' }).click();
  const classicBtn = page.getByRole('button', { name: /Classic Cinema/i });
  await classicBtn.click();
  await expect(classicBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(plates.first()).toHaveAttribute('data-caption-preset', 'classic-cinema');
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-1440-classic-cinema-menu.png') });

  await page.keyboard.press('Escape');
});

test('keeps bottom-dock menus below the player header in short landscape', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await openCaptionPlayer(page, { payload: 'WEBVTT\n\n00:00:00.000 --> 00:00:19.900\nSample caption' });

  const back = page.getByRole('button', { name: 'Back to details', exact: true });
  const dock = page.locator('[data-slot="player-bottom-dock"]');
  for (const name of ['Audio and subtitle tracks', 'Playback speed and stream quality']) {
    const trigger = page.getByRole('button', { name, exact: true });
    await trigger.press('Enter');
    const menu = page.locator('[data-slot="popover-content"]');
    await expect(menu).toBeVisible();
    await expect.poll(async () => {
      const [headerControl, panel] = await Promise.all([back.boundingBox(), menu.boundingBox()]);
      return headerControl && panel ? panel.y - (headerControl.y + headerControl.height) : -Infinity;
    }).toBeGreaterThanOrEqual(8);
    await expect.poll(async () => {
      const [bottomDock, panel] = await Promise.all([dock.boundingBox(), menu.boundingBox()]);
      return bottomDock && panel ? bottomDock.y - (panel.y + panel.height) : -Infinity;
    }).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});


test('supports SRT captions, long sentences, and adapts cleanly across TV and mobile viewports', async ({
  page
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openCaptionPlayer(page, {
    codec: 'srt',
    payload: `1
00:00:00,000 --> 00:00:19,500
Before the orbital mirror tilts out of eclipse, tell every outpost along the corridor to hold radio silence.`
  });

  const stage = page.getByTestId('reel-caption-stage');
  const plate = stage.locator('[data-slot="reel-caption-plate"]');
  await expect(plate).toContainText('orbital mirror tilts out of eclipse');

  // Assert caption stays comfortably inside 1920x1080 frame and clears bottom dock
  const dock = page.locator('[data-slot="player-bottom-dock"]');
  const tvBox = await plate.boundingBox();
  const tvDockBox = await dock.boundingBox();
  expect(tvBox).not.toBeNull();
  expect(tvDockBox).not.toBeNull();
  expect(tvBox!.x).toBeGreaterThanOrEqual(16);
  expect(tvBox!.x + tvBox!.width).toBeLessThanOrEqual(1904);
  expect(tvBox!.y + tvBox!.height).toBeLessThanOrEqual(tvDockBox!.y - 8);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'tv-1920x1080-srt.png') });

  // Mobile landscape 844x390
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(200);
  const landBox = await plate.boundingBox();
  const landDockBox = await dock.boundingBox();
  expect(landBox).not.toBeNull();
  expect(landDockBox).not.toBeNull();
  expect(landBox!.x).toBeGreaterThanOrEqual(8);
  expect(landBox!.x + landBox!.width).toBeLessThanOrEqual(836);
  expect(landBox!.y + landBox!.height).toBeLessThanOrEqual(landDockBox!.y - 8);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-landscape-844x390.png') });

  // Mobile portrait 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  const portBox = await plate.boundingBox();
  const portDockBox = await dock.boundingBox();
  expect(portBox).not.toBeNull();
  expect(portDockBox).not.toBeNull();
  expect(portBox!.x).toBeGreaterThanOrEqual(8);
  expect(portBox!.x + portBox!.width).toBeLessThanOrEqual(382);
  expect(portBox!.y + portBox!.height).toBeLessThanOrEqual(portDockBox!.y - 8);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-portrait-390x844.png') });
});

test('captures Settings Playback live preview screenshot across lighting scenes', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await installMediaFixture(page);

  await page.goto('/settings?section=playback');
  const preview = page.getByTestId('subtitle-style-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('100% scale');

  await preview.getByRole('button', { name: 'Bright', exact: true }).click();
  await preview.getByRole('button', { name: 'Slovenian', exact: true }).click();
  await preview.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'settings-preview-bright-slovenian.png') });
});

test('selects and persists caption presets with the keyboard', async ({ page }) => {
  await installMediaFixture(page);
  await page.goto('/settings?section=playback');

  const presets = page.getByRole('radiogroup', { name: 'Reel Captions preset' });
  const signature = presets.getByRole('radio', { name: /Reel Signature/ });
  const cinema = presets.getByRole('radio', { name: /Classic Cinema/ });
  const minimal = presets.getByRole('radio', { name: /Minimal/ });
  const preview = page.getByTestId('subtitle-style-preview');

  await expect(signature).toBeChecked();
  await signature.focus();
  await page.keyboard.press('ArrowDown');
  await expect(cinema).toBeFocused({ timeout: 1_500 });
  await expect(cinema).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(minimal).toBeFocused();
  await expect(minimal).toBeChecked();
  await expect(preview).toContainText('95% scale');

  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', { name: 'Subtitle text size' })).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: /^Synced ·/ }).first()).toBeVisible();
  await page.reload();
  await expect(minimal).toBeChecked();
  await expect(preview).toContainText('95% scale');
});

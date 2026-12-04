import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { MediaSourceInfo } from '@jellyfin/sdk/lib/generated-client';
import { installMediaFixture, fulfillMedia, MEDIA_SERVER } from './fixtures/media-detail';

// 20 seconds of black H.264 video and silent AAC audio; no external media dependency.
const video = readFileSync(new URL('./fixtures/player-preview.mp4', import.meta.url));

test('buffering clears when playback advances without another playing event', async ({ page }) => {
  await openPlayer(page);
  const media = page.locator('video');
  await expect.poll(() => media.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0 && v.readyState >= 3)).toBe(true);
  // Reproduce a browser reporting `waiting`, then advancing without `playing`.
  // The decoded stream keeps running; freeze only the DOM observations briefly.
  const frozenTime = await media.evaluate((v: HTMLVideoElement) => {
    const time = v.currentTime;
    v.dataset.playingEvents = '0';
    v.addEventListener('playing', () => { v.dataset.playingEvents = String(Number(v.dataset.playingEvents) + 1); });
    Object.defineProperty(v, 'currentTime', { configurable: true, get: () => time });
    Object.defineProperty(v, 'readyState', { configurable: true, get: () => 2 });
    v.dispatchEvent(new Event('timeupdate'));
    v.dispatchEvent(new Event('waiting'));
    return time;
  });
  const indicator = page.getByTestId('video-buffering-indicator');
  await expect(indicator).toBeVisible();
  await media.evaluate((v) => { Reflect.deleteProperty(v, 'currentTime'); Reflect.deleteProperty(v, 'readyState'); });
  await expect(indicator).toHaveCount(0);
  expect(await media.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(frozenTime);
  await expect(media).toHaveAttribute('data-playing-events', '0');
  await media.evaluate((v) => v.dispatchEvent(new Event('waiting')));
  await page.waitForTimeout(450);
  await expect(indicator).toHaveCount(0);
});

test.beforeEach(({ browserName }) => {
  test.skip(browserName === 'webkit' && process.platform === 'win32', 'Bundled Windows WebKit cannot decode the H.264/AAC playback fixture.');
});

async function openPlayer(page: Page, subtitles: false | 'vtt' | 'ass' = false) {
  const fixture = await installMediaFixture(page);
  const item = fixture.records.get('film')!;
  const source: MediaSourceInfo = {
    ...item.MediaSources![0]!, Container: 'mp4',
    MediaStreams: [
      { Type: 'Video' as const, Index: 0, Codec: 'h264', Width: 32, Height: 32 },
      { Type: 'Audio' as const, Index: 1, Codec: 'aac', Channels: 1, SampleRate: 8000, IsDefault: true }
    ]
  };
  if (subtitles) {
    source.DefaultSubtitleStreamIndex = 2;
    source.MediaStreams!.push({ Type: 'Subtitle', Index: 2, Codec: subtitles === 'ass' ? 'ass' : 'webvtt', Language: 'eng', IsDefault: true, DeliveryMethod: 'External', DeliveryUrl: `/subtitles/persistent.${subtitles}` });
    await page.route(`${MEDIA_SERVER}/subtitles/persistent.${subtitles}`, (route) => fulfillMedia(route, {
      contentType: subtitles === 'ass' ? 'text/plain' : 'text/vtt', body: subtitles === 'ass'
        ? '[Script Info]\nScriptType: v4.00+\nPlayResX: 1280\nPlayResY: 720\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,36,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,20,20,30,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:00.00,0:00:19.90,Default,,0,0,0,,Subtitles remain visible.\n'
        : 'WEBVTT\n\n00:00.000 --> 00:19.900\nSubtitles remain visible.\n'
    }));
  }
  item.MediaSources = [source];
  await page.route(`${MEDIA_SERVER}/Items/film/PlaybackInfo**`, (route) => fulfillMedia(route, {
    json: { PlaySessionId: 'preview-play', MediaSources: [source] }
  }));
  await page.route(`${MEDIA_SERVER}/Videos/**`, (route) => fulfillMedia(route, { contentType: 'video/mp4', body: video }));
  await page.goto('/watch/film?t=0');
}

test('selected subtitles survive hiding and revealing the controls without double painting', async ({ page }) => {
  await openPlayer(page, 'vtt');
  const media = page.locator('video');
  const captionStage = page.getByTestId('reel-caption-stage');
  await expect(captionStage).toContainText('Subtitles remain visible.');
  // Browser native track must stay 'hidden' so native ::cue never double-paints beneath Reel Captions.
  await expect
    .poll(() =>
      media.evaluate((v: HTMLVideoElement) =>
        Array.from(v.textTracks).some((t) => t.mode === 'hidden')
      )
    )
    .toBe(true);
  await expect
    .poll(() =>
      media.evaluate((v: HTMLVideoElement) =>
        Array.from(v.textTracks).every((t) => t.mode !== 'showing')
      )
    )
    .toBe(true);

  const hud = (await page.locator('[data-slot="player-hud"]').elementHandle())!;
  await page.mouse.move(700, 200);
  await page.screenshot({ path: 'test-results/subtitles-controls-visible.png', scale: 'css' });
  await expect(page.locator('[data-slot="obsidian-player-root"]')).toHaveClass(/cursor-none/, { timeout: 6000 });
  await expect(page.locator('[data-slot="player-hud"]')).toHaveCSS('opacity', '0');
  expect(await hud.evaluate((element) => element.isConnected)).toBe(true);
  await page.screenshot({ path: 'test-results/subtitles-controls-hidden.png', scale: 'css' });
  await expect(captionStage).toContainText('Subtitles remain visible.');

  // Browser/stream attachment resetting a selected track gets corrected back to 'hidden'.
  await media.evaluate((v) => { v.querySelector('track')!.track.mode = 'disabled'; });
  await expect.poll(() => media.evaluate((v) => v.querySelector('track')!.track.mode)).toBe('hidden');
  await page.mouse.move(710, 210);
  await expect(page.getByRole('slider', { name: 'Seek timeline' })).toBeVisible();
  await expect(captionStage).toContainText('Subtitles remain visible.');

  await page.keyboard.press('c');
  await expect.poll(() => media.evaluate((v) => v.querySelector('track')!.track.mode)).toBe('disabled');
  await expect(captionStage).toBeHidden();
  await page.keyboard.press('c');
  await expect.poll(() => media.evaluate((v) => v.querySelector('track')!.track.mode)).toBe('hidden');
  await expect(captionStage).toContainText('Subtitles remain visible.');
});

test('ASS subtitles survive hiding and revealing the controls', async ({ page }) => {
  await openPlayer(page, 'ass');
  const caption = page.locator('.ASS-dialogue');
  await expect(caption).toContainText('Subtitles remain visible.');
  await expect(caption).toBeVisible();
  await page.mouse.move(700, 200);
  await expect(page.locator('[data-slot="obsidian-player-root"]')).toHaveClass(/cursor-none/, { timeout: 6000 });
  await expect(caption).toBeVisible();
  await page.mouse.move(710, 210);
  await expect(page.getByRole('slider', { name: 'Seek timeline' })).toBeVisible();
  await expect(caption).toBeVisible();
});

test('timeline preview escapes the glass dock and stays within player edges', async ({ page }) => {
  await openPlayer(page);
  const root = page.locator('[data-slot="obsidian-player-root"]');
  const rail = page.getByRole('slider', { name: 'Seek timeline' });
  await expect(rail).toBeVisible();
  await page.locator('video').evaluate((video: HTMLVideoElement) => video.pause());
  for (const [width, height] of [[1440, 900], [768, 1024], [390, 844], [844, 390], [568, 320], [320, 700]] as const) {
    await page.setViewportSize({ width, height });
    await expect(root).toHaveCSS('width', `${width}px`);
    for (const fraction of [0.001, 0.5, 0.999]) {
      const bounds = (await rail.boundingBox())!;
      await rail.hover({ position: { x: bounds.width * fraction, y: bounds.height / 2 } });
      const preview = root.locator(':scope > [data-slot="timeline-preview"]');
      await expect(preview).toBeVisible();
      await expect.poll(async () => {
        const box = (await preview.boundingBox())!;
        return [Math.min(0, box.x), Math.min(0, box.y), Math.max(0, box.x + box.width - width), Math.max(0, box.y + box.height - height)].map((n) => Math.round(n * 100) / 100);
      }, `Preview bounds at ${width}x${height}, position ${fraction}`).toEqual([0, 0, 0, 0]);
      // The preview must be above the dock, not clipped inside it.
      expect((await preview.boundingBox())!.y + (await preview.boundingBox())!.height).toBeLessThanOrEqual(bounds.y);
      await expect(preview.locator('p').first()).toHaveText(/\d+:\d{2}/);
    }
  }
  await page.mouse.move(0, 0);
  await expect(root.locator('[data-slot="timeline-preview"]')).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  const bounds = (await rail.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width - 1, bounds.y + bounds.height / 2);
  const fullscreenPreview = root.locator(':scope > [data-slot="timeline-preview"]');
  await expect(fullscreenPreview).toBeVisible();
  await expect(fullscreenPreview).toHaveCSS('opacity', '1');
  await page.screenshot({ path: 'test-results/player-preview-fullscreen.png', scale: 'css' });
  await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).click();
});

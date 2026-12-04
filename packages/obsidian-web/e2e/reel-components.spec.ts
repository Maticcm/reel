import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
const require = createRequire(import.meta.url);

const browserErrors = new WeakMap<Page, string[]>();

// Uses the development server; the route intentionally returns 404 in production.
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dev/components');
  await expect(page.getByRole('heading', { name: 'Reel controls' })).toBeVisible();
  await expect(page.locator('#showcase-quality')).toContainText('Original / Direct Play');
});

test.afterEach(async ({ page }) => {
  expect(browserErrors.get(page) ?? []).toEqual([]);
});

test('selection, disabled states, radio keys, and loading geometry', async ({ page }) => {
  const checkbox = page.getByRole('checkbox', { name: 'Include watched titles' });
  await checkbox.focus();
  await page.keyboard.press('Space');
  await expect(checkbox).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Some seasons selected' })).toHaveAttribute(
    'aria-checked',
    'mixed'
  );
  await expect(page.getByRole('checkbox', { name: 'Unavailable selection' })).toBeDisabled();
  const toggle = page.getByRole('switch', { name: 'Auto-play next episode' });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.getByRole('radio', { name: 'auto', exact: true }).focus();
  await page.keyboard.down('ArrowRight');
  await expect(page.getByRole('radio', { name: 'direct', exact: true })).toBeChecked();
  await page.keyboard.up('ArrowRight');
  await page.getByRole('radio', { name: 'Movies', exact: true }).focus();
  await page.keyboard.down('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Series', exact: true })).toBeChecked();
  await page.keyboard.up('ArrowRight');
  const save = page.getByRole('button', { name: 'Save preferences', exact: true });
  const before = await save.boundingBox();
  await save.click();
  await expect(save).toBeDisabled();
  const during = await save.boundingBox();
  expect(during?.width).toBe(before?.width);
  expect(during?.height).toBe(before?.height);
  await expect(save).toBeEnabled();
});

test('searchable language picker supports typing, arrows, enter and restoration', async ({
  page
}) => {
  const trigger = page.getByRole('button', { name: 'Audio language', exact: true });
  await trigger.click();
  const search = page.getByRole('combobox', { name: 'Search audio language' });
  await expect(search).toBeFocused();
  await search.fill('Slov');
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveText('Slovenian');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await search.fill('no matching language');
  await expect(page.getByText('No matching options')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('select in a dialog stays in bounds, supports typeahead and restores focus', async ({
  page
}) => {
  const trigger = page.getByRole('button', { name: 'Open dialog', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Playback preferences' });
  const quality = dialog.getByRole('combobox', { name: 'Streaming quality' });
  await quality.click();
  const list = page.getByRole('listbox');
  await expect(list).toBeVisible();
  await expect(list).toBeInViewport({ ratio: 1 });
  const box = await list.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
  await page.keyboard.press('Home');
  await page.keyboard.press('4');
  await expect(page.getByRole('option', { name: '4K High (40 Mbps)', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(quality).toHaveText('4K High (40 Mbps)');
  await expect(quality).toBeFocused();
  await dialog.getByRole('button', { name: 'Nested dialog' }).click();
  await expect(page.getByRole('dialog', { name: 'Nested preferences' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('button', { name: 'Nested dialog' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  for (let i = 0; i < 3; i++) {
    await trigger.click();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
});

test('slider pointer, keyboard, range thumbs and timeline values', async ({ page }) => {
  const volume = page.getByRole('slider', { name: 'Volume', exact: true });
  await volume.focus();
  await page.keyboard.press('End');
  await expect(volume).toHaveAttribute('aria-valuenow', '100');
  await page.keyboard.press('Home');
  await expect(volume).toHaveAttribute('aria-valuenow', '0');
  const rail = page.locator('[data-slot=slider]').filter({ has: volume });
  const box = (await rail.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(Number(await volume.getAttribute('aria-valuenow'))).toBeGreaterThan(40);
  await expect(page.getByRole('slider', { name: 'Unavailable volume' })).toHaveAttribute(
    'data-disabled',
    ''
  );
  await expect(page.getByRole('slider', { name: /Preferred range/ })).toHaveCount(2);
  const timeline = page.getByRole('slider', { name: 'Seek timeline' });
  await timeline.focus();
  await page.keyboard.press('ArrowRight');
  await expect(timeline).toHaveAttribute('aria-valuenow', '130');
  await page.keyboard.press('End');
  await expect(timeline).toHaveAttribute('aria-valuenow', '600');
});

test('menus, sheets, toasts, dismissal, and real tab panels', async ({ page }) => {
  await page.getByRole('button', { name: 'Library menu', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add to My List' }).click();
  await expect(page.locator('p').filter({ hasText: /^Added to your list$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Open bottom sheet' }).click();
  await expect(page.getByRole('dialog', { name: 'Queue preferences' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open bottom sheet' })).toBeFocused();
  await page.getByRole('tab', { name: 'Audio', exact: true }).click();
  await expect(page.getByRole('tabpanel')).toHaveText('Audio information panel');
  await page.getByRole('button', { name: 'Error toast', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Unable to save preferences' })
  ).toContainText('Unable to save preferences');
});

test('WCAG A/AA automated checks and console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe: {
          run: (
            context: string,
            options: unknown
          ) => Promise<{
            violations: Array<{ id: string; impact: string; nodes: Array<{ html: string }> }>;
          }>;
        };
      }
    ).axe;
    return (
      await axe.run('#component-showcase-a11y', {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }
      })
    ).violations;
  });
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});

for (const [name, width, height] of [
  ['desktop', 1440, 1000],
  ['portrait', 390, 844],
  ['landscape', 844, 390]
] as const) {
  test(`${name} responsive visual and overlay bounds`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addStyleTag({ content: 'nextjs-portal { visibility: hidden !important; }' });
    await expect(page.getByTestId('component-showcase')).toHaveScreenshot(`controls-${name}.png`, {
      animations: 'disabled',
      maxDiffPixelRatio: 0.01
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    await page.getByRole('button', { name: 'Open dialog', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Playback preferences' });
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await dialog.getByRole('combobox', { name: 'Streaming quality' }).click();
    const list = (await page.getByRole('listbox').boundingBox())!;
    expect(list.x).toBeGreaterThanOrEqual(0);
    expect(list.x + list.width).toBeLessThanOrEqual(width + 1);
  });
}

test('touch input drags sliders, toggles selection, and dismisses sheets', async ({
  browser,
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'CDP touch injection requires Chromium.');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true
  });
  const page = await context.newPage();
  try {
    await page.goto('/dev/components');
    const checkbox = page.getByRole('checkbox', { name: 'Include watched titles' });
    await checkbox.tap();
    await expect(checkbox).toBeChecked();
    const volume = page.getByRole('slider', { name: 'Volume', exact: true });
    const rail = page.locator('[data-slot=slider]').filter({ has: volume });
    await rail.scrollIntoViewIfNeeded();
    const box = (await rail.boundingBox())!;
    const session = await context.newCDPSession(page);
    const y = box.y + box.height / 2;
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width * 0.1, y }]
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: box.x + box.width * 0.85, y }]
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(Number(await volume.getAttribute('aria-valuenow'))).toBeGreaterThan(75);
    await page.getByRole('button', { name: 'Open bottom sheet' }).tap();
    await expect(page.getByRole('dialog', { name: 'Queue preferences' })).toBeVisible();
    await page.getByRole('button', { name: 'Close panel', exact: true }).tap();
    await expect(page.getByRole('dialog', { name: 'Queue preferences' })).toHaveCount(0);
    await page.setViewportSize({ width: 844, height: 390 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  } finally {
    await context.close();
  }
});

test('confirmation focuses cancel, traps focus and prevents outside dismissal', async ({
  page
}) => {
  const trigger = page.getByRole('button', { name: 'Open confirmation' });
  await trigger.click();
  const dialog = page.getByRole('alertdialog', { name: 'Clear the demonstration queue?' });
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Clear queue', exact: true })).toBeFocused();
  await page.mouse.click(2, 2);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(trigger).toBeFocused();
});

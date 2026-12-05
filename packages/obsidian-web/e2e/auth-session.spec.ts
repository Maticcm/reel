import { expect, test } from '@playwright/test';
import { fulfillMedia, installMediaFixture, MEDIA_SERVER } from './fixtures/media-detail';

test('signing out clears an open sibling tab even during delayed session validation', async ({ context, page }) => {
  await installMediaFixture(page);
  let logouts = 0;
  await page.route(`${MEDIA_SERVER}/Sessions/Logout`, (route) => {
    if (route.request().method() === 'OPTIONS') return fulfillMedia(route, { status: 204 });
    logouts++;
    return fulfillMedia(route, { status: 204 });
  });
  await page.goto('/settings');
  await page.getByRole('navigation', { name: 'Settings categories' }).getByRole('button', { name: 'Account' }).click();

  const sibling = await context.newPage();
  await installMediaFixture(sibling);
  let validationStarted = false;
  let finishValidation!: () => void;
  const validationGate = new Promise<void>((resolve) => { finishValidation = resolve; });
  await sibling.route(`${MEDIA_SERVER}/Users/Me`, async (route) => {
    if (route.request().method() === 'OPTIONS') return fulfillMedia(route, { status: 204 });
    validationStarted = true;
    await validationGate;
    return fulfillMedia(route, { json: { Id: 'fixture-user', Name: 'Test' } });
  });

  try {
    await sibling.goto('/movies');
    await expect(sibling.getByRole('heading', { name: 'Movies', exact: true })).toBeVisible();
    await expect.poll(() => validationStarted).toBe(true);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await expect(sibling).toHaveURL(/\/login(?:\?|$)/);
    await expect.poll(() => logouts).toBe(1);

    const finished = sibling.waitForResponse((response) =>
      new URL(response.url()).pathname === '/Users/Me' && response.request().method() === 'GET'
    );
    finishValidation();
    expect((await finished).ok()).toBe(true);
    await sibling.evaluate(() => new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    ));
    const sessionRetained = await sibling.evaluate(() => {
      const auth = JSON.parse(localStorage.getItem('obsidian.auth.v1')!);
      return Boolean(auth.sessions[auth.activeServerUrl]?.accessToken);
    });
    expect(sessionRetained).toBe(false);
  } finally {
    finishValidation();
  }
});

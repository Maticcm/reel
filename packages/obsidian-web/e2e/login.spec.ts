import { expect, test, type Page } from '@playwright/test';

const server = 'https://login-fixture.example.test';
const serverName = 'The Screening Room';

async function installLoginFixture(page: Page, configured: boolean, start = '/login', discovery?: Promise<void>) {
  await page.route('**/api/runtime-config', (route) => route.fulfill({
    json: { defaultServerUrls: configured ? [server] : [], allowServerSelection: true }
  }));
  const fixtures = {
    '/System/Info/Public': { Id: 'screening-room', ServerName: serverName, StartupWizardCompleted: true },
    '/Users/Public': [{ Id: 'viewer', Name: 'Alex' }],
    '/Users/AuthenticateByName': { User: { Id: 'viewer', Name: 'Alex' }, AccessToken: 'login-fixture-token' },
    '/QuickConnect/Enabled': true,
    '/QuickConnect/Initiate': { Code: '576182', Secret: 'fixture-secret' },
    '/QuickConnect/Connect': { Authenticated: false }
  };
  await page.route(`${server}/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/System/Info/Public') await discovery;
    return route.fulfill({ json: fixtures[pathname as keyof typeof fixtures] ?? {} });
  });
  await page.routeWebSocket('wss://login-fixture.example.test/**', () => {});
  await page.goto(start);
}

test('resumes a protected deep link with its query after signing in', async ({ page }) => {
  await installLoginFixture(page, true, '/search?q=The%20Screening%20Room');
  await expect(page).toHaveURL('/login');
  await page.getByLabel('Username').fill('Alex');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/search' && url.searchParams.get('q') === 'The Screening Room');
  await expect(page.getByRole('heading', { name: 'Search', level: 1 })).toBeVisible();
});

test('switches sign-in methods and ignores a superseded Quick Connect reply', async ({ page }) => {
  await installLoginFixture(page, true);
  const quickOption = page.getByRole('radio', { name: 'Quick Connect' });
  const passwordOption = page.getByRole('radio', { name: 'Password' });

  let releaseRequest!: () => void;
  const held = new Promise<void>((resolve) => { releaseRequest = resolve; });
  await page.route(`${server}/QuickConnect/Initiate`, async (route) => {
    await held;
    await route.fulfill({ status: 401, json: {} });
  }, { times: 1 });

  try {
    const initialRequest = page.waitForRequest((request) => request.url() === `${server}/QuickConnect/Initiate`);
    await quickOption.click();
    await initialRequest;
    await expect(quickOption).toBeChecked();
    await page.keyboard.press('ArrowLeft');
    await expect(passwordOption).toBeChecked();
  } finally {
    releaseRequest();
  }

  await quickOption.click();
  await expect(page.getByText('576182', { exact: true })).toBeVisible();
  await expect(page.locator('#login-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Alex' }).click();
  await expect(page.getByRole('textbox', { name: 'Username' })).toHaveValue('Alex');
  await expect(page.locator('input[name=password]')).toBeFocused();
});

test('pauses cinematic artwork and decodes the next backdrop before displaying it', async ({ page }) => {
  await page.clock.install();
  await installLoginFixture(page, true);
  const firstFrame = page.locator('img[src="/reel-login-coast.webp"]');
  const nextFrame = page.locator('img[src="/reel-login-city.webp"]');
  await expect(firstFrame).toBeVisible();
  await page.getByRole('button', { name: 'Pause cinematic backdrops' }).click();
  await page.clock.fastForward(12_000);
  await expect(nextFrame).toHaveCount(0);

  await page.getByRole('button', { name: 'Play cinematic backdrops' }).click();
  await page.clock.fastForward(11_100);
  await expect(nextFrame).toBeAttached();
  expect(await nextFrame.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});

test.describe('mobile sign-in', () => {
  test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });

  test('connects a server and restores keyboard focus when leaving server management', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (error) => pageErrors.push(error));
    await installLoginFixture(page, false);
    await expect(page.getByRole('heading', { name: 'Connect to Jellyfin' })).toBeVisible();
    const address = page.getByLabel('Jellyfin server URL');
    const connect = page.getByRole('button', { name: 'Connect', exact: true });

    await connect.click();
    await expect(page.locator('#login-error')).toHaveText('Enter your Jellyfin server address.');
    await expect(address).toBeFocused();
    await address.fill(server);
    await connect.click();

    await expect(page.getByRole('heading', { name: serverName })).toBeVisible();
    const servers = page.getByRole('button', { name: 'Servers', exact: true });
    await servers.click();
    await expect(address).toBeFocused();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(servers).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const panel = await page.getByRole('region', { name: 'Sign in to Reel' }).boundingBox();
    expect(panel?.x).toBeGreaterThanOrEqual(0);
    expect((panel?.x ?? 0) + (panel?.width ?? 0)).toBeLessThanOrEqual(320);
    await expect(page.getByRole('button', { name: 'Pause cinematic backdrops' })).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });
});

test('scrolls the focused server address into view in short landscape', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await installLoginFixture(page, true);

  const servers = page.getByRole('button', { name: 'Servers', exact: true });
  await servers.press('Enter');
  const address = page.getByRole('textbox', { name: 'Jellyfin server URL' });
  await expect(address).toBeFocused();
  await expect(address).toBeInViewport({ ratio: 1 });

  await page.getByRole('button', { name: 'Back', exact: true }).press('Enter');
  await expect(servers).toBeFocused();
  await expect(servers).toBeInViewport({ ratio: 1 });
});

for (const method of ['Password', 'Quick Connect']) {
  test(`scrolls the focused password into view after selecting a profile from ${method}`, async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    await installLoginFixture(page, true);

    await page.getByRole('radio', { name: method, exact: true }).click();
    await page.getByRole('button', { name: 'Alex' }).click();

    await expect(page.getByRole('textbox', { name: 'Username' })).toHaveValue('Alex');
    const password = page.locator('input[name="password"]');
    await expect(password).toBeFocused();
    await expect(password).toBeInViewport({ ratio: 1 });
  });
}

test('clears the Quick Connect code before the password form fades in', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installLoginFixture(page, true);
  await page.getByRole('radio', { name: 'Quick Connect' }).click();
  await expect(page.getByText('576182', { exact: true })).toBeVisible();

  const overlap = page.evaluate(() => new Promise<boolean>((resolve) => {
    let framesWithPassword = 0;
    function sampleFrame() {
      const password = document.querySelector('input[name="password"]');
      const incoming = password?.closest('form')?.parentElement;
      const outgoing = document.querySelector('#reel-login-panel [inert]');
      if (incoming) {
        framesWithPassword++;
        if (outgoing?.textContent?.includes('576182')
          && Number(getComputedStyle(outgoing).opacity) > 0.1
          && Number(getComputedStyle(incoming).opacity) > 0.1) {
          resolve(true);
          return;
        }
      }
      if (framesWithPassword < 20) requestAnimationFrame(sampleFrame);
      else resolve(false);
    }
    requestAnimationFrame(sampleFrame);
  }));
  await page.getByRole('button', { name: 'Alex' }).click();
  expect(await overlap).toBe(false);
});

test('keeps the glass and form aligned during mobile server discovery', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  let releaseDiscovery!: () => void;
  const discovery = new Promise<void>((resolve) => { releaseDiscovery = resolve; });
  await installLoginFixture(page, true, '/login', discovery);

  const frames = page.evaluate(() => new Promise<{ overlap: number; overflow: number }[]>((resolve) => {
    const samples: { overlap: number; overflow: number }[] = [];
    function sampleFrame() {
      const region = document.querySelector('[aria-labelledby="login-heading"]');
      const serverRow = region?.querySelector('[aria-controls="reel-login-panel"]')?.parentElement;
      const methods = region?.querySelector('[aria-label="Sign-in method"]');
      const glass = region?.querySelector('[class*="panelSurface"]');
      const password = region?.querySelector('input[name="password"]');
      if (serverRow && methods && glass && password) {
        samples.push({
          overlap: serverRow.getBoundingClientRect().bottom - methods.getBoundingClientRect().top,
          overflow: password.getBoundingClientRect().bottom - glass.getBoundingClientRect().bottom
        });
      }
      if (samples.length < 20) requestAnimationFrame(sampleFrame);
      else resolve(samples);
    }
    requestAnimationFrame(sampleFrame);
  }));
  releaseDiscovery();

  const samples = await frames;
  expect(Math.max(...samples.map(({ overlap }) => overlap))).toBeLessThanOrEqual(1);
  expect(Math.max(...samples.map(({ overflow }) => overflow))).toBeLessThanOrEqual(1);
});

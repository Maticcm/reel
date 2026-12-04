import { defineConfig } from '@playwright/test';
import base from './playwright.media.config';
export default defineConfig({
  ...base,
  use: { ...base.use, serviceWorkers: 'block' },
  testMatch: /reel-(?:media-pages|items-live)\.spec\.ts/,
  outputDir: '.reel-item-results',
  reporter: [['list'], ['html', { outputFolder: 'reel-items-report', open: 'never' }]]
});

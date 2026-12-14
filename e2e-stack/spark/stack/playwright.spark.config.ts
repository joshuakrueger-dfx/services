import { defineConfig, devices } from '@playwright/test';

/**
 * Full-Stack test for Lightning (reduced stack, see fs/README.md): the app's build on http://localhost:3001, the API
 * address on http://localhost:3000, wallet-api, its sync service and the local Spark stack already running.
 */
export default defineConfig({
  testDir: './specs',
  testMatch: /passkey-wallet-spark.*\.spec\.ts/,
  outputDir: '/root/fs/run/test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3001',
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'off',
    ...devices['Desktop Chrome'],
    // The Chromium the work VM ships (the download of the version this Playwright pins did not finish there).
    launchOptions: { executablePath: process.env.CHROMIUM ?? '/opt/playwright-browsers/chromium-1255/chrome-linux-arm64/chrome' },
  },
});

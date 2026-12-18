import { defineConfig } from '@playwright/test';
import { APP_URL, IS_CLUSTER } from './tests/env';

// Q09: the chaos suite. Not part of the normal suite (playwright.config.ts ignores tests/chaos). It breaks things in the
// local-vm cluster (a service down, a slow database, a stopped worker) and puts them back; use `pnpm chaos:test`
// (scripts/run-chaos.mjs), which also restores everything when the run is cut short.
export default defineConfig({
  testDir: './tests/chaos',
  globalSetup: './global-setup.ts',
  workers: 1,
  retries: 0,
  fullyParallel: false,
  timeout: 600_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['json', { outputFile: 'chaos-results/report.json' }]],
  outputDir: 'test-results/chaos-pw',
  use: {
    baseURL: APP_URL,
    locale: 'bg-BG',
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: IS_CLUSTER,
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
  },
  projects: [{ name: 'chaos' }],
});

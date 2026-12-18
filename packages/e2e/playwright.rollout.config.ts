import { defineConfig } from '@playwright/test';
import { APP_URL, IS_CLUSTER } from './tests/env';

// Y15: the zero-downtime test. Not part of the normal suite (playwright.config.ts ignores tests/rollout).
//   E2E_TARGET=cluster E2E_ROLLOUT_URL=https://taxfiller.localhost pnpm --filter @taxfiller/e2e test:rollout
// or, with the restarts driven for you, `pnpm rollout:test` (scripts/run-rollout.mjs).
export default defineConfig({
  testDir: './tests/rollout',
  globalSetup: './global-setup.ts',
  workers: 1,
  retries: 0,
  // the test itself decides how long it runs (E2E_ROLLOUT_MINUTES, or until E2E_ROLLOUT_STOP_FILE exists)
  timeout: 0,
  reporter: [['list']],
  outputDir: 'test-results/rollout-pw',
  use: {
    baseURL: APP_URL,
    locale: 'bg-BG',
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: IS_CLUSTER,
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
  },
  projects: [{ name: 'rollout' }],
});

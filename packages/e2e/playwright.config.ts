import { defineConfig } from '@playwright/test';
import { APP_URL, IS_CLUSTER } from './tests/env';

// Q05: the visual baselines (tag @visual) are platform-specific and run on their own (`pnpm visual`, E2E_VISUAL=1);
// the default run leaves them out.
const VISUAL = process.env.E2E_VISUAL === '1';

export default defineConfig({
  testDir: './tests',
  // the zero-downtime test (Y15) has its own config and runs for minutes against a rolling cluster
  testIgnore: ['**/rollout/**', '**/chaos/**'],
  globalSetup: './global-setup.ts',
  fullyParallel: !IS_CLUSTER,
  // The cluster rate limits /login to 5 per minute per IP (deploy/k8s kong.yml), so a single
  // worker signs in at a controlled pace; the sign-in fixture waits when the budget is used up.
  workers: IS_CLUSTER ? 1 : 2,
  ...(VISUAL ? { grep: /@visual/ } : { grepInvert: /@visual/ }),
  retries: 0,
  timeout: IS_CLUSTER ? 240_000 : 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: APP_URL,
    trace: 'on-first-retry',
    locale: 'bg-BG',
    // Chromium ignores NODE_EXTRA_CA_CERTS, so it cannot be told to trust the cluster's local CA
    // (deploy/k8s/local-ca.crt). The certificate is only ever that local development CA, so the
    // browser skips verification in cluster mode and tests/tls.spec.ts proves the chain really
    // verifies against that CA. Local mode is plain http and never ignores anything.
    ignoreHTTPSErrors: IS_CLUSTER,
  },
  projects: [
    {
      name: 'mobile',
      use: { viewport: { width: 375, height: 812 } },
      // Z06: the admin panel is a desktop tool; its journeys (tag @admin, tests/admin) run in the desktop project only
      // a project's own testIgnore and grepInvert replace the top-level ones, so the shared exclusions are repeated here
      testIgnore: ['**/rollout/**', '**/chaos/**', '**/admin/**'],
      grepInvert: VISUAL ? /@admin/ : /@admin|@visual/,
    },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
});

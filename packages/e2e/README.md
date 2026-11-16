# e2e

Playwright journeys (sign-up and sign-in, employee, freelancer, back-and-change, validation, TLS) in a
real Chromium, with a mobile and a desktop project. Each test registers a fresh user.

## Run

The full local stack must already be running (web :8082, BFF :8080, identity :8081, tax-engine, filing,
Mailpit :8025).

```bash
pnpm --filter @taxfiller/e2e exec playwright install chromium   # once
pnpm e2e                                                        # = pnpm --filter @taxfiller/e2e test
pnpm --filter @taxfiller/e2e test:cluster                       # against https://taxfiller.localhost
pnpm --filter @taxfiller/e2e typecheck
```

## Configuration

`E2E_TARGET=local` (default) or `cluster` derives every URL, the session cookie name and Mailpit
(`tests/env.ts`). Cluster mode starts a `kubectl port-forward` to Mailpit in `global-setup.ts` and runs
with one worker because Kong limits `/login`. Details and caveats: [repository README](../../README.md),
section End-to-end tests. The HTML report goes to `playwright-report/` (git-ignored).

import type { Page } from '@playwright/test';

import { devAdmin, signInAdmin, api } from './firm/identity';
import { BFF, expect } from './fixtures';

/**
 * What the paid-plan specs share (tests/paid-plans.spec.ts, tests/plan-checkout-sandbox.spec.ts): billing-service's one
 * fictional test plan of `dev-stack --e2e` (key `testplan`, 1.23 EUR, 30 days, terms 2026-12), the BFF's side of the
 * flag `billing.withdrawal` (read from admin-service's snapshot, turned on through the admin API with the dev admin of
 * `dev-admins.env`) and the rows of "Paid plans". Synthetic data only.
 */
export const PLAN = 'testplan';
/** The made-up name given in the withdrawal statement. */
export const STATEMENT_NAME = 'Проба Примерна';
export const LOADED = { timeout: 30_000 };
export const SLOW = 300_000;
const SNAPSHOT = { timeout: 120_000, intervals: [3_000] };
const ADMIN_SERVICE = process.env['E2E_ADMIN_URL'] ?? 'http://localhost:8087';
const ENVIRONMENT = process.env['E2E_FLAGS_ENVIRONMENT'] ?? 'dev';

export const text = (bg: string, en: string) => new RegExp(`${bg}|${en}`);

/** Switches the BFF's `billing.withdrawal` on for everyone in the run's environment (call from `test.beforeAll`). */
export async function plansFlagOn(): Promise<void> {
  const admin = await signInAdmin(devAdmin());
  const rule = { everyone: true, percentage: null, allowList: [], roles: [], variant: null };
  const set = await api(
    ADMIN_SERVICE,
    admin.accessToken,
    'PUT',
    `/v1/admin/flags/billing.withdrawal?environment=${ENVIRONMENT}`,
    rule,
  );
  expect(
    set.status,
    `flag billing.withdrawal: ${JSON.stringify(set.body).slice(0, 160)}`,
  ).toBeLessThan(300);
}

/** Waits until the BFF lists the test plan (its flag snapshot refreshes every 30 s) for this signed-in person. */
export async function waitForPlans(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      const res = await page.request.get(`${BFF}/api/v1/plans`);
      if (res.status() !== 200) return `status ${String(res.status())}`;
      const body = (await res.json()) as { items?: { key: string }[] };
      return (body.items ?? []).map((p) => p.key).join(',');
    }, SNAPSHOT)
    .toContain(PLAN);
}

/** The row of the one purchase in "Paid plans". */
export const purchaseRow = (page: Page) =>
  page.getByTestId('plans-section').getByRole('group', { name: new RegExp(PLAN) });

/** The withdraw button of the row (the id is the purchase's; the confirmation's own buttons are `plan-withdrawal-*`). */
export const withdrawButton = (page: Page) => page.getByTestId(/^plan-withdraw-[0-9a-f-]+$/);

/** The "Pay" button of the row (V31). */
export const payButton = (page: Page) => page.getByTestId(/^plan-pay-[0-9a-f-]+$/);

import type { Page } from '@playwright/test';

import { expectAccessible } from './a11y';
import { devAdmin, signInAdmin, api } from './firm/identity';
import { BFF, PINNED_FLAGS, expect, test } from './fixtures';

/**
 * V36: the checkout screen (`/account/plans`, V31) and the "Paid plans" section of the account page (V14) in a real
 * browser, with billing-service's one fictional test plan (`dev-stack --e2e`: key `testplan`, price 1.23 EUR, 30 days,
 * terms version 2026-12) and its flag `billing.withdrawal` on.
 *
 *  1. an order with both early-start boxes: choose the plan, see price and term, tick both boxes, confirm; the screen says
 *     the order is recorded and nothing was charged; the account page lists the plan with the early start, the last day
 *     to withdraw and the withdraw button; withdrawing asks first (statement, pro rata line), then the withdrawal is
 *     received, the row says "Withdrawn", the refund and where it stands ("owed": the manual refund provider);
 *  2. the negative paths: one box alone is refused (the message, the disabled button); an order without any box carries no
 *     early start; "Keep the contract" in the confirmation sends nothing.
 *
 * No payment exists in the app yet (the checkout says so), so the sandbox payment provider has no part here: its success
 * and decline paths are billing-service's own tests (OP14). The flag has two sides, both set here: billing-service's own
 * (`BILLING_FLAGS_ENABLED=billing.withdrawal`, which `dev-stack --e2e` sets) and the BFF's, which reads it from
 * admin-service's snapshot: the spec turns it on through the admin API (the dev admin of `dev-admins.env`, as
 * `isolation/world.ts` does for `accountant.workspace_clients`) and waits until `GET /api/v1/plans` answers. The client
 * flag is pinned in the browser. Synthetic data only.
 */
const PLAN = 'testplan';
const LOADED = { timeout: 30_000 };
const SNAPSHOT = { timeout: 120_000, intervals: [3_000] };
const SLOW = 300_000;
const ADMIN_SERVICE = process.env['E2E_ADMIN_URL'] ?? 'http://localhost:8087';
const ENVIRONMENT = process.env['E2E_FLAGS_ENVIRONMENT'] ?? 'dev';

test.use({ flags: { ...PINNED_FLAGS, 'billing.withdrawal': true } });

const text = (bg: string, en: string) => new RegExp(`${bg}|${en}`);
const T = {
  price: /1[.,]23/,
  term: text('30 дни', '30 days'),
  lastDay: text('Последен ден за отказ', 'Last day to withdraw'),
  earlyStart: text('по твое изрично искане', 'at your express request'),
  withdrawn: text('Отказан', 'Withdrawn'),
  refundOwed: text('Сумата още не е върната', 'The refund has not been paid yet'),
  mixed: text('Отбележи и двете полета', 'Tick both boxes'),
};

/** The BFF's flag comes from admin-service: switch `billing.withdrawal` on for everyone in the run's environment. */
test.beforeAll(async () => {
  test.setTimeout(SLOW);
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
});

/** Waits until the BFF lists the test plan (its flag snapshot refreshes every 30 s) for this signed-in person. */
async function waitForPlans(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      const res = await page.request.get(`${BFF}/api/v1/plans`);
      if (res.status() !== 200) return `status ${String(res.status())}`;
      const body = (await res.json()) as { items?: { key: string }[]; plans?: { key: string }[] };
      return (body.items ?? body.plans ?? []).map((p) => p.key).join(',');
    }, SNAPSHOT)
    .toContain(PLAN);
}

/** The checkout with its one plan on screen: price and term, the two unticked boxes, the button. */
async function openCheckout(page: Page): Promise<void> {
  await waitForPlans(page);
  await page.goto('/account/plans');
  await expect(page.getByTestId('plan-checkout-title')).toBeVisible(LOADED);
  const offer = page.getByTestId(`plan-offer-${PLAN}`);
  await expect(offer).toBeVisible(LOADED);
  await expect(offer).toContainText(T.price);
  await expect(offer).toContainText(T.term);
  await offer.click();
  await expect(offer).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('plan-checkout-right')).toBeVisible();
  await expect(page.getByTestId('plan-checkout-terms')).toBeVisible();
  await expect(page.getByTestId('plan-checkout-no-payment')).toBeVisible();
  await expect(page.getByTestId('consent-request')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('consent-acknowledgement')).toHaveAttribute(
    'aria-checked',
    'false',
  );
}

/** Confirms the order and goes back to the account page, where the plan is the only row of "Paid plans". */
async function buyAndReturn(page: Page): Promise<void> {
  await page.getByTestId('plan-checkout-buy').click();
  const done = page.getByTestId('plan-checkout-done');
  await expect(done).toBeVisible(LOADED);
  await expect(done).toContainText(PLAN);
  await page.getByTestId('plan-checkout-done-back').click();
  await expect(page).toHaveURL(/\/account(\?|$)/);
  await expect(page.getByTestId('plans-section')).toBeVisible(LOADED);
}

/** The row of the one purchase in "Paid plans". */
const purchaseRow = (page: Page) =>
  page.getByTestId('plans-section').getByRole('group', { name: new RegExp(PLAN) });

/** The withdraw button of the row (the id is the purchase's; the confirmation's own buttons are `plan-withdrawal-*`). */
const withdrawButton = (page: Page) => page.getByTestId(/^plan-withdraw-[0-9a-f-]+$/);

test.describe('paid plans', () => {
  test('an order with the early start, the Paid plans section, and a withdrawal with its refund', async ({
    page,
  }) => {
    test.setTimeout(SLOW);
    await openCheckout(page);
    await expectAccessible(page, 'plan checkout');

    await page.getByTestId('consent-request').click();
    await page.getByTestId('consent-acknowledgement').click();
    await expect(page.getByTestId('consent-mixed')).toBeHidden();
    await expect(page.getByTestId('plan-checkout-buy')).toBeEnabled();
    await buyAndReturn(page);

    const row = purchaseRow(page);
    await expect(row).toBeVisible(LOADED);
    await expect(row.getByTestId('plan-concluded')).toBeVisible();
    await expect(row.getByTestId('plan-last-day')).toContainText(T.lastDay);
    await expect(row).toContainText(T.earlyStart);
    await expectAccessible(page, 'account, paid plans');

    // withdrawing asks first, with the statement and, after an early start, what is owed for the part performed
    await withdrawButton(page).click();
    await expect(page.getByTestId('plan-withdrawal-confirm')).toBeVisible();
    await expect(page.getByTestId('plan-withdrawal-statement')).toContainText(PLAN);
    await expect(page.getByTestId('plan-withdrawal-prorata')).toBeVisible();
    await expectAccessible(page, 'withdrawal confirmation');

    await page.getByTestId('plan-withdrawal-yes').click();
    await expect(page.getByTestId('plan-received')).toBeVisible(LOADED);
    await expect(row.getByTestId('plan-status')).toContainText(T.withdrawn);
    await expect(row.getByTestId('plan-withdrawn-on')).toBeVisible();
    await expect(row.getByTestId('plan-refund')).toContainText(/1[.,]2\d/);
    await expect(row.getByTestId('plan-refund-status')).toContainText(T.refundOwed);
    await expect(withdrawButton(page)).toHaveCount(0);
  });

  test('refused or declined: one box alone, no early start without them, "Keep the contract"', async ({
    page,
  }) => {
    test.setTimeout(SLOW);
    await openCheckout(page);

    // one box alone is refused where it stands: the message and a button that cannot be pressed
    await page.getByTestId('consent-request').click();
    await expect(page.getByTestId('consent-mixed')).toContainText(T.mixed);
    await expect(page.getByTestId('plan-checkout-buy')).toBeDisabled();
    await page.getByTestId('consent-request').click();
    await expect(page.getByTestId('consent-mixed')).toBeHidden();
    await expect(page.getByTestId('plan-checkout-buy')).toBeEnabled();

    // neither box: the order is recorded and the service does not start early
    await buyAndReturn(page);
    const row = purchaseRow(page);
    await expect(row).toBeVisible(LOADED);
    await expect(row).not.toContainText(T.earlyStart);
    await expect(row.getByTestId('plan-last-day')).toContainText(T.lastDay);

    // "Keep the contract" sends nothing: the confirmation closes and the purchase stays active
    await withdrawButton(page).click();
    await expect(page.getByTestId('plan-withdrawal-confirm')).toBeVisible();
    await expect(page.getByTestId('plan-withdrawal-prorata')).toHaveCount(0);
    await page.getByTestId('plan-withdrawal-no').click();
    await expect(page.getByTestId('plan-withdrawal-confirm')).toBeHidden();
    await expect(row.getByTestId('plan-status')).not.toContainText(T.withdrawn);
    await expect(withdrawButton(page)).toBeVisible();
    await expect(page.getByTestId('plan-received')).toHaveCount(0);
  });
});

import type { Page } from '@playwright/test';

import { expectAccessible } from './a11y';
import { PINNED_FLAGS, expect, test } from './fixtures';
import {
  LOADED,
  PLAN,
  SLOW,
  STATEMENT_NAME,
  plansFlagOn,
  purchaseRow,
  text,
  waitForPlans,
  withdrawButton,
} from './plans';

/**
 * V36: the checkout screen (`/account/plans`, V31) and the "Paid plans" section of the account page (V14) in a real
 * browser, with billing-service's one fictional test plan (`dev-stack --e2e`: key `testplan`, price 1.23 EUR, 30 days,
 * terms version 2026-12) and its flag `billing.withdrawal` on.
 *
 *  1. an order with both early-start boxes: choose the plan, see price and term, tick both boxes, confirm; the screen says
 *     the order is recorded and that the price is paid next on the provider's page (left unpaid here); the account page
 *     lists the plan with the early start, the last day to withdraw and the withdraw button; withdrawing asks first
 *     (the person's name, the statement, pro rata line), then the withdrawal is received, the row says "Withdrawn" and the refund is 0.00
 *     (nothing was paid, V31);
 *  2. the negative paths: one box alone is refused (the message, the disabled button); an order without any box carries no
 *     early start; "Keep the contract" in the confirmation sends nothing.
 *
 * Paying on the sandbox provider's page and the refund paid back are tests/plan-checkout-sandbox.spec.ts (V31); its
 * decline paths are billing-service's own tests (OP14). The flag has two sides, both set here: billing-service's own
 * (`BILLING_FLAGS_ENABLED=billing.withdrawal`, which `dev-stack --e2e` sets) and the BFF's, which reads it from
 * admin-service's snapshot: the spec turns it on through the admin API (the dev admin of `dev-admins.env`, as
 * `isolation/world.ts` does for `accountant.workspace_clients`) and waits until `GET /api/v1/plans` answers. The client
 * flag is pinned in the browser. Synthetic data only.
 */
test.use({ flags: { ...PINNED_FLAGS, 'billing.withdrawal': true } });

const T = {
  order: text('Поръчка със задължение за плащане', 'Order with obligation to pay'),
  price: /1[.,]23/,
  term: text('30 дни', '30 days'),
  lastDay: text('Последен ден за отказ', 'Last day to withdraw'),
  earlyStart: text('по твое изрично искане', 'at your express request'),
  withdrawn: text('Отказан', 'Withdrawn'),
  mixed: text('Отбележи и двете полета', 'Tick both boxes'),
  name: text('Измислен план testplan', 'Fictional plan testplan'),
  includes: text('Измислена услуга за тестове', 'A fictional service for tests'),
  vat: text('с включени ДДС', 'including VAT'),
  ends: text('не се подновява автоматично', 'does not renew automatically'),
  terms: text('Измислени условия за тестове', 'Fictional terms for tests'),
  ended: text('Прекратен', 'Ended'),
};

/** The BFF's flag comes from admin-service: switch `billing.withdrawal` on for everyone in the run's environment. */
test.beforeAll(async () => {
  test.setTimeout(SLOW);
  await plansFlagOn();
});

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
  // V31: with `dev-stack --e2e` plan purchases are paid through the sandbox provider; paying is
  // tests/plan-checkout-sandbox.spec.ts, here the order stays unpaid
  await expect(page.getByTestId('plan-checkout-pay-next')).toBeVisible();
  await expect(page.getByTestId('consent-request')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('consent-acknowledgement')).toHaveAttribute(
    'aria-checked',
    'false',
  );
  // V42: directly above the order button: what is ordered, the final price, when it ends and who sells it
  const summary = page.getByTestId('plan-checkout-summary');
  for (const said of [T.name, T.includes, T.price, T.vat, T.ends]) {
    await expect(summary).toContainText(said);
  }
  await expect(summary).toContainText('Example Trader Ltd');
  await expect(page.locator('[data-testid="plan-checkout-summary"] + *')).toHaveAttribute(
    'data-testid',
    'plan-checkout-buy',
  );
  // the plan's own terms, at the version sold, read in place
  await page.getByTestId('plan-checkout-terms').click();
  await expect(page.getByTestId('plan-terms-text')).toContainText(T.terms, LOADED);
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
    await expect(page.getByTestId('plan-checkout-buy')).toHaveText(T.order);
    await buyAndReturn(page);

    const row = purchaseRow(page);
    await expect(row).toBeVisible(LOADED);
    await expect(row.getByTestId('plan-concluded')).toBeVisible();
    await expect(row.getByTestId('plan-last-day')).toContainText(T.lastDay);
    await expect(row).toContainText(T.earlyStart);
    await expectAccessible(page, 'account, paid plans');

    // V42: the stored confirmation opens from the row, and from the address the e-mail links to
    await row.getByTestId(/^plan-confirmation-[0-9a-f-]+$/).click();
    const confirmation = page.getByTestId('plan-confirmation-text');
    await expect(confirmation).toContainText('Example Trader Ltd', LOADED);
    const purchaseId = (await row.getAttribute('data-testid'))?.replace('plan-', '') ?? '';
    await page.goto(`/account?confirmation=${purchaseId}`);
    await expect(confirmation.first()).toContainText('Example Trader Ltd', LOADED);
    await page.getByTestId('plan-confirmation-close').click();
    await expect(confirmation).toBeHidden();

    // withdrawing asks first, with the statement and, after an early start, what is owed for the part performed
    await withdrawButton(page).click();
    await expect(page.getByTestId('plan-withdrawal-confirm')).toBeVisible();
    await page.getByTestId('plan-withdrawal-name').fill(STATEMENT_NAME);
    await expect(page.getByTestId('plan-withdrawal-statement')).toContainText(PLAN);
    await expect(page.getByTestId('plan-withdrawal-statement')).toContainText(STATEMENT_NAME);
    await expect(page.getByTestId('plan-withdrawal-statement')).toContainText('@');
    await expect(page.getByTestId('plan-withdrawal-prorata')).toBeVisible();
    await expectAccessible(page, 'withdrawal confirmation');

    await page.getByTestId('plan-withdrawal-yes').click();
    await expect(page.getByTestId('plan-received')).toBeVisible(LOADED);
    await expect(row.getByTestId('plan-status')).toContainText(T.withdrawn);
    await expect(row.getByTestId('plan-withdrawn-on')).toBeVisible();
    // nothing was paid yet (V31), so nothing comes back: the refund is 0.00 and has no status to show
    await expect(row.getByTestId('plan-refund')).toContainText(/0[.,]00/);
    await expect(row.getByTestId('plan-refund-status')).toHaveCount(0);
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

  test('ending the contract: the refund, one confirmation, then the result', async ({ page }) => {
    test.setTimeout(SLOW);
    await openCheckout(page);
    await buyAndReturn(page);
    const row = purchaseRow(page);
    await row.getByTestId(/^plan-end-[0-9a-f-]+$/).click(LOADED);
    // nothing was paid yet, so nothing comes back
    await expect(page.getByTestId('plan-end-refund')).toContainText(/0[.,]00/, LOADED);
    await expectAccessible(page, 'ending a plan');
    await page.getByTestId('plan-end-yes').click();
    await expect(page.getByTestId('plan-ended')).toBeVisible(LOADED);
    await expect(row.getByTestId('plan-status')).toContainText(T.ended);
    await expect(row.getByTestId('plan-ended-on')).toBeVisible();
    await expect(row.getByTestId(/^plan-end-[0-9a-f-]+$/)).toHaveCount(0);
  });
});

import type { Page } from '@playwright/test';

import { expectAccessible } from './a11y';
import { PINNED_FLAGS, expect, test } from './fixtures';
import {
  LOADED,
  PLAN,
  SLOW,
  payButton,
  plansFlagOn,
  purchaseRow,
  text,
  waitForPlans,
  STATEMENT_NAME,
  withdrawButton,
} from './plans';

/**
 * V31: paying for a paid plan end to end against the sandbox payment provider, at phone size (project `mobile`, 375x812)
 * and desktop size (project `desktop`, 1280x800). `dev-stack --e2e` gives billing-service the fictional test plan
 * (`testplan`, 1.23 EUR), plan payments through the in-process `sandbox` provider and its test checkout page on :8096
 * (`BILLING_SANDBOX_PAGES`), which sends the person back to `/account?payment=…`. No card is asked for anywhere and no
 * money moves; the sandbox delivers its signed `payment.succeeded` notice to billing's webhook before it sends the person
 * back, so the purchase is paid by the time the account page reads it.
 *
 *  1. buy without an early start, "Pay" on the checkout's done screen, the sandbox page (test mode, the price), pay, back
 *     on the account page: "payment received", the row says paid on a date and has no "Pay"; withdraw within the period:
 *     the whole price comes back, paid back through the provider at once ("The refund was paid on …");
 *  2. leave the sandbox page with "Cancel": back on the account page the payment is still due; "Pay" on the row opens the
 *     page again and paying there settles it.
 *
 * Written for the local stack (`pnpm e2e` with `dev-stack --e2e`); the BFF's side of `billing.withdrawal` is switched on
 * through the admin API as in tests/paid-plans.spec.ts. Synthetic data only.
 */
const SANDBOX = /\/v1\/sandbox\/checkout\/[0-9a-f-]{36}$/;
const T = {
  price: /1[.,]23/,
  due: text('Плащане: предстои', 'Payment: due'),
  paidOn: text('Платено на', 'Paid on'),
  returnPaid: text('Плащането е прието', 'Payment received'),
  returnCancelled: text('Плащането не е завършено', 'The payment was not completed'),
  withdrawn: text('Отказан', 'Withdrawn'),
  refundPaid: text('Сумата е върната на', 'The refund was paid on'),
};

test.use({ flags: { ...PINNED_FLAGS, 'billing.withdrawal': true } });

test.beforeAll(async () => {
  test.setTimeout(SLOW);
  await plansFlagOn();
});

/** Buys the test plan without an early start; the checkout's done screen offers "Pay". */
async function buy(page: Page): Promise<void> {
  await waitForPlans(page);
  await page.goto('/account/plans');
  const offer = page.getByTestId(`plan-offer-${PLAN}`);
  await expect(offer).toBeVisible(LOADED);
  await offer.click();
  await expect(page.getByTestId('plan-checkout-pay-next')).toBeVisible();
  await expect(page.getByTestId('plan-checkout-no-payment')).toHaveCount(0);
  await page.getByTestId('plan-checkout-buy').click();
  await expect(page.getByTestId('plan-checkout-done')).toBeVisible(LOADED);
  await expect(page.getByTestId('plan-checkout-pay')).toBeVisible();
}

/** The sandbox's test page for the purchase: test mode, the price, the two buttons. Card fields there are none. */
async function onSandboxPage(page: Page): Promise<void> {
  await expect(page).toHaveURL(SANDBOX, LOADED);
  await expect(page.getByTestId('sandbox-test-mode')).toBeVisible();
  await expect(page.getByTestId('sandbox-amount')).toContainText(T.price);
  await expect(page.getByTestId('sandbox-amount')).toContainText('EUR');
  await expect(page.locator('input')).toHaveCount(0);
}

/** Back on the account page from the provider, with the notice of how it went and the query cleared. */
async function backOnAccount(page: Page, notice: RegExp): Promise<void> {
  await expect(page).toHaveURL(/\/account/, LOADED);
  await expect(page.getByTestId('plans-section')).toBeVisible(LOADED);
  await expect(page.getByTestId('plan-payment-return')).toContainText(notice);
  await expect(page).not.toHaveURL(/payment=/);
}

test.describe('paid plans: paying on the sandbox provider page', () => {
  test('buy, pay on the sandbox page, see it paid, withdraw and get the price back', async ({
    page,
  }) => {
    test.setTimeout(SLOW);
    await buy(page);
    await expectAccessible(page, 'plan checkout, pay');

    await page.getByTestId('plan-checkout-pay').click();
    await onSandboxPage(page);
    await page.getByTestId('sandbox-pay').click();
    await backOnAccount(page, T.returnPaid);

    const row = purchaseRow(page);
    await expect(row.getByTestId('plan-payment-status')).toContainText(T.paidOn, LOADED);
    await expect(payButton(page)).toHaveCount(0);
    await expectAccessible(page, 'account, plan paid');

    // within the period and without an early start the whole price comes back, through the provider at once
    await withdrawButton(page).click();
    await expect(page.getByTestId('plan-withdrawal-confirm')).toBeVisible();
    await page.getByTestId('plan-withdrawal-name').fill(STATEMENT_NAME);
    await page.getByTestId('plan-withdrawal-yes').click();
    await expect(page.getByTestId('plan-received')).toBeVisible(LOADED);
    await expect(row.getByTestId('plan-status')).toContainText(T.withdrawn);
    await expect(row.getByTestId('plan-refund')).toContainText(T.price);
    await expect(row.getByTestId('plan-refund-status')).toContainText(T.refundPaid);
  });

  test('leave the sandbox page unpaid, then pay from the Paid plans row', async ({ page }) => {
    test.setTimeout(SLOW);
    await buy(page);
    await page.getByTestId('plan-checkout-pay').click();
    await onSandboxPage(page);
    await page.getByTestId('sandbox-cancel').click();
    await backOnAccount(page, T.returnCancelled);

    const row = purchaseRow(page);
    await expect(row.getByTestId('plan-payment-status')).toContainText(T.due, LOADED);
    await expect(payButton(page)).toBeVisible();

    await payButton(page).click();
    await onSandboxPage(page);
    await page.getByTestId('sandbox-pay').click();
    await backOnAccount(page, T.returnPaid);
    await expect(row.getByTestId('plan-payment-status')).toContainText(T.paidOn, LOADED);
    await expect(payButton(page)).toHaveCount(0);
  });
});

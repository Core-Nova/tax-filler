import type { Page } from '@playwright/test';
import { expectAccessible } from './a11y';
import { expectNoSideScroll } from './desktop';
import { BFF, PINNED_FLAGS, expect, test } from './fixtures';
import { findProblems, format, visibleTexts } from './i18n';

/**
 * TX23: the quarterly advance tax of a person, on the phone and on the desktop. The person is made up: 3000,00 of rent from a
 * private person in the second quarter of 2026 and 100,00 of own contributions, so 3000 less 10 percent less 100 is 2600 and the
 * tax is 260,00. tax-engine must have `portal.advance_tax` on (the local dev stack turns it on); without it the form is 404 and
 * the spec skips itself. "My obligations" is off here, so Home offers the calculator to everyone.
 */
test.use({
  flags: { ...PINNED_FLAGS, 'portal.advance_tax': true, 'portal.obligations': false },
  permissions: ['clipboard-read', 'clipboard-write'],
});

/** The day the page takes for today: the date of the second quarter comes next. */
const TODAY = new Date('2026-07-10T09:00:00Z');

test.beforeEach(async ({ page }) => {
  const res = await page.request.get(`${BFF}/api/v1/jurisdictions/BG/2026/advance-tax/layout`);
  test.skip(res.status() === 404, 'portal.advance_tax is off in tax-engine');
  expect(res.status()).toBe(200);
  await page.clock.setFixedTime(TODAY);
});

async function openFromHome(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('open-advance-tax').click();
  await expect(page).toHaveURL(/\/advance-tax$/);
  await expect(page.getByTestId('advance-tax-quarter-2')).toHaveAttribute('aria-pressed', 'true');
}

/** Rent from a private person, found by a plain word. */
async function addRent(page: Page, amount: string): Promise<void> {
  await page.getByTestId('advance-tax-add-income').click();
  await page.getByTestId('income-search').fill('апартамент');
  await expect(page.getByTestId('kind-306')).toBeHidden();
  await expectAccessible(page, 'advance tax, income');
  await page.getByTestId('kind-401').click();
  await page.getByTestId('income-amount').fill(amount);
  await page.getByTestId('income-withheld-no').click();
  await page.getByTestId('income-save').click();
  await expect(page.getByTestId('income-q2-1')).toBeVisible();
}

async function expectNoProblems(page: Page, name: string): Promise<void> {
  await expectAccessible(page, name);
  await expectNoSideScroll(page, name);
  const problems = findProblems(name, 'bg', await visibleTexts(page));
  expect(problems, format(problems)).toEqual([]);
}

test('a landlord sees what is owed, by when and why, and copies the amount for the form', async ({
  page,
}) => {
  await openFromHome(page);
  await expect(page.getByTestId('advance-tax-due')).toContainText('31.07.2026');
  await addRent(page, '3000');
  await page.getByTestId('contributions-2').fill('100');
  await page.getByTestId('earlier-none-1').click();
  await expectNoProblems(page, 'advance tax, form');

  await page.getByTestId('advance-tax-compute').click();
  await expect(page.getByTestId('advance-tax-to-pay')).toContainText('260,00');
  await expect(page.getByTestId('advance-tax-result-due')).toContainText('31.07.2026');
  await expect(page.getByTestId('step-line-q2-1')).toContainText('чл. 31');
  await expect(page.getByTestId('step-tax-rent')).toContainText('260,00');
  await expect(page.getByTestId('year-tax')).toContainText('260,00');
  await expect(page.getByTestId('advance-tax-no-file')).toBeVisible();
  await expect(page.getByTestId('advance-tax-findings')).toBeHidden();
  await expectNoProblems(page, 'advance tax, result');

  await page.getByTestId('copy-tax_art_44').click();
  await expect(page.getByTestId('copy-tax_art_44')).toHaveText('Копирано');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('260.00');
});

test('the fourth quarter has no advance tax and asks for nothing', async ({ page }) => {
  await openFromHome(page);
  await page.getByTestId('advance-tax-quarter-4').click();
  await expect(page.getByTestId('advance-tax-none-due')).toBeVisible();
  await expect(page.getByTestId('advance-tax-compute')).toBeHidden();
});

test('the amounts are kept while the app is open and gone after a reload', async ({ page }) => {
  await openFromHome(page);
  await addRent(page, '7654,32');
  const stored = await page.evaluate(() =>
    JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]),
  );
  expect(stored).not.toContain('7654');
  await page.reload();
  await expect(page.getByTestId('advance-tax-no-income')).toBeVisible();
});

import { expect, test } from './fixtures';
import { startInterview } from './helpers';
import {
  answerCivilFreelancer,
  caseOfYear,
  fillDetails,
  household,
  lineValue,
  reviewOf,
} from './journey';

// Smoke (Q03): the review in one fast test. A civil-contract freelancer needs no document, so from a signed-in account
// (made through the API, no sign-up screens) it is questions, details and the review: to pay 1083.00 EUR. The same
// arithmetic, from sign-up to the PDF, is in journey-freelancer.spec.ts.
test(
  'review: a freelancer on civil contracts sees the amount to pay',
  { tag: '@smoke' },
  async ({ page }) => {
    test.setTimeout(120_000);
    await startInterview(page);
    await answerCivilFreelancer(page, '20000');
    const { id } = await caseOfYear(page, 2026);
    await fillDetails(page, household(21), 'reload', false);

    await page.goto('/review');
    await expect(page.getByTestId('review-title')).toBeVisible();
    await expect(page.getByTestId('review-result')).toBeVisible();
    const review = await reviewOf(page, id);
    expect(review.canPrepare).toBe(true);
    expect(review.result).toMatchObject({ kind: 'pay', amount: '1083.00' });
    expect(lineValue(review, 'tax.due')).toBe('1083.00');
  },
);

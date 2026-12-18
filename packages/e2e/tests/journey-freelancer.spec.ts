import { expect, test } from '@playwright/test';
import { heading, startInterview } from './helpers';
import {
  answerCivilFreelancer,
  caseOfYear,
  expectOnlyCurrency,
  fillDetails,
  flat,
  household,
  lineValue,
  preparedPdfText,
  printed,
  reviewAmountsText,
  reviewAndPrepare,
  reviewOf,
  signUpAndSignIn,
} from './journey';

// M15, journey 2: a freelancer on civil contracts who insures themselves, tax year 2026 (euro), from sign-up to the
// prepared return. Both projects (phone and desktop).
//
// Expected amounts (rulepacks/BG/2026/parameters.yaml; Equalisation2026):
//   income typed (F5)              20000.00   code 307 (civil contract): statutory expenses 25% = 5000.00
//   activity income                15000.00   within the minimum (7 x 550.66 + 5 x 620.20 = 6955.62) and the maximum
//                                             (7 x 2111.64 + 5 x 2300.00 = 26281.48): insurable income 15000.00
//   contributions due              4170.00    pension 19.8% = 2970.00 + health 8% = 1200.00
//   paid in advance (F6 1000, F7 12)  3336.00 on 12000.00: 2376.00 + 960.00; balance 834.00
//   annual tax base                10830.00   15000.00 - 4170.00 (no reliefs)
//   tax 10%                        1083.00    nothing withheld, no advance tax, no cashless credit: to pay 1083.00 EUR
const INCOME = '20000';

test(
  'freelancer on civil contracts, self-insured: sign-up to the prepared return in euro',
  { tag: '@pr' },
  async ({ page }) => {
    test.setTimeout(240_000);
    const h = household(2);

    await signUpAndSignIn(page);
    await startInterview(page);
    await expect(heading(page)).toContainText('2026');
    await answerCivilFreelancer(page, INCOME);

    const { id, currency } = await caseOfYear(page, 2026);
    expect(currency).toBe('EUR');

    // no document is needed for income from private people; the details are
    await fillDetails(page, h, 'reload', false);

    await page.goto('/review');
    await expect(page.getByTestId('review-title')).toBeVisible();
    const review = await reviewOf(page, id);
    expect(review.canPrepare).toBe(true);
    expect(review.case.currency).toBe('EUR');
    expect(review.result).toMatchObject({ kind: 'pay', amount: '1083.00' });
    expect(lineValue(review, 'selfinsured.insurable')).toBe('15000.00');
    expect(lineValue(review, 'selfinsured.due')).toBe('4170.00');
    expect(lineValue(review, 'selfinsured.balance')).toBe('834.00');
    expect(lineValue(review, 'base.taxable')).toBe('10830.00');
    expect(lineValue(review, 'tax.due')).toBe('1083.00');

    const amount = page.getByTestId('review-result-amount');
    await expect(amount).toBeVisible();
    expect(flat(await amount.innerText())).toBe(flat(printed('1083.00', 'EUR')));
    expectOnlyCurrency(await reviewAmountsText(page), 'EUR', 'the review screen');

    await reviewAndPrepare(page, 'reload');
    const text = flat((await preparedPdfText(page)).join(' '));
    for (const value of ['10830.00', '1083.00']) {
      expect(text, `the PDF prints ${printed(value, 'EUR')}`).toContain(
        flat(printed(value, 'EUR')),
      );
    }
    expect((await reviewOf(page, id)).preparation).not.toBeNull();
  },
);

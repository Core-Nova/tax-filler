import { expect, test } from '@playwright/test';
import { heading, startInterview } from './helpers';
import {
  EMPLOYEE_INCOME,
  answerEmployeeWithChildren,
  caseOfYear,
  checkEmployeeReviewScreen,
  expectEmployeePdf,
  fillDetails,
  household,
  preparedPdfText,
  reviewAndPrepare,
  reviewOf,
  signUpAndSignIn,
  typeEmployerCertificate,
} from './journey';

// M15, journey 1: an employee with two children, tax year 2026 (euro), from sign-up to the prepared return.
// Expected amounts and their arithmetic: journey.ts (EMPLOYEE_RESULT). Both projects (phone and desktop).

test(
  'employee with two children: sign-up, questionnaire, details, review and the prepared return in euro',
  { tag: '@pr' },
  async ({ page }) => {
    test.setTimeout(240_000); // sign-up with the mail hop, ~25 questions, a typed document, details, review and PDF
    const h = household(1);

    // sign up, verify the address from the mail Mailpit caught, sign in
    await signUpAndSignIn(page);

    // the 2026 return (the default one) and its questionnaire
    await startInterview(page);
    await expect(heading(page)).toContainText('2026');
    await answerEmployeeWithChildren(page);

    const { id, currency } = await caseOfYear(page, 2026);
    expect(currency).toBe('EUR');

    // the employer certificate and "Your details" with both children (synthetic numbers)
    await typeEmployerCertificate(page, h, { year: 2026, ...EMPLOYEE_INCOME }, 'reload');
    await fillDetails(page, h, 'reload', true);

    // review: amounts in euro, from the BFF and on the screen
    await checkEmployeeReviewScreen(page, id, 'EUR', 'reload');

    // prepare, then the PDF carries the key rows in euro
    await reviewAndPrepare(page, 'reload');
    expectEmployeePdf(await preparedPdfText(page), 'EUR');
    expect((await reviewOf(page, id)).preparation).not.toBeNull();
  },
);

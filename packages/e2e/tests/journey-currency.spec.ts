import { expect, test } from '@playwright/test';
import { heading, startInterview } from './helpers';
import {
  EMPLOYEE_INCOME,
  EMPLOYEE_RESULT,
  answerEmployeeWithChildren,
  caseOfYear,
  checkEmployeeReviewScreen,
  expectEmployeePdf,
  expectOnlyCurrency,
  fillDetails,
  flat,
  household,
  openReturn,
  preparedPdfText,
  printed,
  reviewAndPrepare,
  signUpAndSignIn,
  typeEmployerCertificate,
  watchCaseCurrencies,
} from './journey';

// M15, journey 3: the same person has a 2026 return (euro) and a 2025 return (leva). Every amount of the 2025 return
// on the review screen, in the prepared PDF and in the BFF answers is in leva, every amount of the 2026 return in euro,
// and no amount of one year shows up in the other. Amounts: journey.ts (EMPLOYEE_RESULT, same income both years).
// Both projects (phone and desktop). Needs the pack registry to list 2025 as open for new returns (the dev default,
// ENGINE_SEED_STATUS=open). Once a return is picked on Home every screen is reached inside the app ('app'), because a
// full page load goes back to the default (newest open year) return.

test('2025 in leva and 2026 in euro never mix', async ({ page }) => {
  test.setTimeout(420_000); // two complete journeys on one account
  const h = household(3);
  const watch = watchCaseCurrencies(page);

  await signUpAndSignIn(page);

  // ---- 2026: the default return, euro
  await startInterview(page);
  await expect(heading(page)).toContainText('2026');
  await answerEmployeeWithChildren(page);
  const y2026 = await caseOfYear(page, 2026);
  expect(y2026.currency).toBe('EUR');

  await openReturn(page, 2026);
  await typeEmployerCertificate(page, h, { year: 2026, ...EMPLOYEE_INCOME }, 'app');
  await fillDetails(page, h, 'app', true);
  await checkEmployeeReviewScreen(page, y2026.id, 'EUR', 'app');
  await reviewAndPrepare(page, 'app');
  const pdf2026 = await preparedPdfText(page);
  expectEmployeePdf(pdf2026, 'EUR');
  expectOnlyCurrency(pdf2026.join(' '), 'EUR', 'the 2026 PDF');

  // ---- 2025: the same person, a second return started from Home, leva
  await openReturn(page, 2025);
  await expect(heading(page)).toContainText('2025');
  await answerEmployeeWithChildren(page);
  const y2025 = await caseOfYear(page, 2025);
  expect(y2025.id).not.toBe(y2026.id);
  expect(y2025.currency).toBe('BGN');

  await typeEmployerCertificate(page, h, { year: 2025, ...EMPLOYEE_INCOME }, 'app');
  await fillDetails(page, h, 'app', true);
  await checkEmployeeReviewScreen(page, y2025.id, 'BGN', 'app');
  await reviewAndPrepare(page, 'app');
  const pdf2025 = await preparedPdfText(page);
  expectEmployeePdf(pdf2025, 'BGN');
  expectOnlyCurrency(pdf2025.join(' '), 'BGN', 'the 2025 PDF');
  expect(flat(pdf2025.join(' ')), 'no 2026 amount in the 2025 PDF').not.toContain(
    flat(printed(EMPLOYEE_RESULT.EUR.relief, 'EUR')),
  );
  expect(flat(pdf2026.join(' ')), 'no 2025 amount in the 2026 PDF').not.toContain(
    flat(printed(EMPLOYEE_RESULT.BGN.relief, 'BGN')),
  );

  // ---- the 2026 return again: still euro after the 2025 one existed
  await openReturn(page, 2026);
  await checkEmployeeReviewScreen(page, y2026.id, 'EUR', 'app');

  // ---- the BFF answers: every answer about a case carries that case's currency only
  expect([...(watch.seen.get(y2025.id) ?? [])], 'currencies in BFF answers about 2025').toEqual([
    'BGN',
  ]);
  expect([...(watch.seen.get(y2026.id) ?? [])], 'currencies in BFF answers about 2026').toEqual([
    'EUR',
  ]);
});

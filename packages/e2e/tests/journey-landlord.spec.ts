import { BFF, expect, test } from './fixtures';
import { answerNothingAbroad, pick, proceed, startInterview, tick, typeAnswer } from './helpers';
import { caseOfYear, fillDetails, household, lineValue, reviewOf } from './journey';

// Journey 4 (testing skill): a landlord whose tenant is a private person. Manual entry only, no document is needed, the
// statutory 10% expenses apply (rulepacks/BG/2026/parameters.yaml). Rent 6000.00 a year: base 6000.00 - 600.00 = 5400.00,
// tax 10% = 540.00, nothing paid in advance, to pay 540.00 EUR.
test('landlord with a private tenant: answers only, no document, 10% expenses, tax due', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await startInterview(page);
  await tick(page, 'Давах имот под наем');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // R1 one rented property
  await pick(page, 'Частно лице'); // R2 the tenant
  await typeAnswer(page, '6000'); // R3 rent for the year
  await pick(page, 'Не'); // R4
  await pick(page, 'Не'); // R5
  for (let i = 0; i < 30; i += 1) {
    if (await page.getByRole('heading', { name: 'Готово с този раздел' }).isVisible()) break;
    await pick(page, 'Не');
  }
  await expect(page.getByRole('heading', { name: 'Готово с този раздел' })).toBeVisible();

  // no document is asked for: the documents screen lists nothing as needed
  const { id } = await caseOfYear(page, 2026);
  const missing = await page.evaluate(
    async ({ base, id }) =>
      await (await fetch(`${base}/api/v1/cases/${id}/missing`, { credentials: 'include' })).json(),
    { base: BFF, id },
  );
  expect(JSON.stringify(missing)).not.toMatch(/"kind":"DOCUMENT"/);

  await fillDetails(page, household(4), 'reload', false);
  await page.goto('/review');
  await expect(page.getByTestId('review-title')).toBeVisible();
  const review = await reviewOf(page, id);
  expect(review.canPrepare).toBe(true);
  expect(review.result).toMatchObject({ kind: 'pay', amount: '540.00' });
  // the 10% statutory expenses are inside the income line: 6000.00 less 600.00
  expect(lineValue(review, 'income.inc-1')).toBe('5400.00');
  expect(lineValue(review, 'base.taxable')).toBe('5400.00');
  expect(lineValue(review, 'tax.due')).toBe('540.00');
});

import { expect, test } from '@playwright/test';
import { BFF } from './fixtures';

// Journey 1 (testing skill): the anonymous estimate needs no account, and the sign-up that follows asks for no
// identifier. The 429 limit of the estimate is in limits.spec.ts. Two requests only: the limit is per address.
test('estimate without an account, then a sign-up form that asks for an e-mail and a password only', async ({
  request,
  browser,
}) => {
  const res = await request.post(`${BFF}/api/v1/estimate`, {
    data: {
      taxYear: 2026,
      employmentTaxable: '24000.00',
      employmentTaxWithheld: '2000.00',
      children: 2,
    },
  });
  expect(res.status(), 'the estimate answers without a session or a CSRF token').toBe(200);
  expect(res.headers()['set-cookie'], 'no cookie is set for an anonymous estimate').toBeUndefined();
  const body = (await res.json()) as {
    currency: string;
    result: string;
    low: string;
    high: string;
    verify: string[];
  };
  expect(body.currency).toBe('EUR');
  expect(Number(body.low)).toBeLessThanOrEqual(Number(body.result));
  expect(Number(body.result)).toBeLessThanOrEqual(Number(body.high));
  expect(body.verify.length, 'the estimate says what to verify').toBeGreaterThan(0);

  // an identifier is not accepted at all (unknown fields are refused)
  const withId = await request.post(`${BFF}/api/v1/estimate`, {
    data: { taxYear: 2026, egn: '0000000000' },
  });
  expect(withId.status()).toBe(400);

  // the sign-up asks for an e-mail and a password, no personal identifier
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('link', { name: 'Създай профил' }).click();
    await expect(page.getByRole('textbox', { name: 'Имейл' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Парола' })).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(2);
    await expect(page.getByLabel(/ЕГН|ЛНЧ|IBAN|ИБАН|телефон/i)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Journey 6 (testing skill): a field the scanner is unsure of is shown empty with its region highlighted on the page, and
// the person cannot go on until it is filled. The proposal is served to the real check screen by a route (one made-up
// field with confidence 0.2 and no value, one sure field), so the journey does not depend on the scan worker; the real
// proposals of a scanned sample are checked in documents-desktop.spec.ts.
test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'desktop',
    'the page image sits beside the values on wide screens',
  );
});

const DOCUMENT_ID = '00000000-0000-4000-8000-000000000006';
// a 1x1 transparent PNG
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const PROPOSAL = {
  docType: 'sb_45_1',
  fields: [
    {
      key: 'employer_name',
      type: 'text',
      value: 'Test Employer',
      confidence: 0.99,
      page: 0,
      bbox: [0.1, 0.1, 0.5, 0.15],
    },
    {
      key: 'taxable_income',
      type: 'money',
      value: null,
      confidence: 0.2,
      page: 0,
      bbox: [0.1, 0.3, 0.5, 0.35],
    },
  ],
  warnings: [],
};

async function serveProposal(page: Page): Promise<{ confirmed: unknown[] }> {
  const seen: { confirmed: unknown[] } = { confirmed: [] };
  await page.route(/\/proposals\/[0-9a-f-]+\/confirm$/, async (route) => {
    seen.confirmed.push(route.request().postDataJSON());
    await route.fulfill({ json: {} });
  });
  await page.route(/\/proposals\/[0-9a-f-]+$/, (route) => route.fulfill({ json: PROPOSAL }));
  await page.route(/\/pages\//, (route) =>
    route.fulfill({ body: PIXEL, contentType: 'image/png' }),
  );
  return seen;
}

test('a low-confidence field is empty and highlighted, and confirming waits for the typed value', async ({
  page,
}) => {
  const seen = await serveProposal(page);
  await page.goto('/documents');
  await expect(page.getByTestId('documents-title')).toBeVisible();
  await page.goto(`/documents/${DOCUMENT_ID}/check`);

  // the sure value is filled, the unsure one is empty and cannot be confirmed as it is
  await expect(page.getByTestId('value-employer_name')).toHaveValue('Test Employer');
  const unsure = page.getByTestId('value-taxable_income');
  await expect(unsure).toHaveValue('');
  await expect(page.getByTestId('confirm')).toBeDisabled();

  // its region on the page is highlighted when the field has focus
  await unsure.focus();
  await expect(page.getByTestId('bbox')).toHaveCount(1);

  // typing the value is what lets the person go on; the typed value is what is sent
  await unsure.fill('24000');
  await expect(page.getByTestId('confirm')).toBeEnabled();
  await page.getByTestId('confirm').click();
  await expect(page.getByTestId('documents-title')).toBeVisible();
  expect(seen.confirmed).toHaveLength(1);
  expect(JSON.stringify(seen.confirmed[0])).toContain('24000');
});

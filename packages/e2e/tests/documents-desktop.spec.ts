import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expectAccessible } from './a11y';
import { answerAsEmployee, expectNoSideScroll } from './desktop';
import { expect, test } from './fixtures';

/**
 * Z03: documents on a desktop. A synthetic sample of the repository (document-service golden set,
 * made-up names and numbers) is uploaded through the file chooser; its values are then checked
 * beside the page image, the highlight following the field in focus.
 *
 * Drag and drop is not tested: the taxpayer's documents screen has no drop target (only the firm's
 * pipeline board has drag and drop), so there is nothing to drop on. See packages/e2e/README.md.
 */
test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'side by side is for wide screens');
});

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.resolve(
  here,
  '../../../services/document-service/tests/fixtures/sb_45_1.label_value.00',
);
const expected = JSON.parse(readFileSync(`${SAMPLE}.json`, 'utf8')) as {
  fields: Record<string, string>;
};

const digits = (s: string) => s.replace(/\D/g, '');

/** Uploads the sample into the employer certificate tile and opens its check screen. */
async function uploadAndOpenCheck(page: Page): Promise<void> {
  await page.goto('/documents');
  await page.getByTestId('tile-sb_45_1:0').click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('capture-choose').click(),
  ]);
  await chooser.setFiles(`${SAMPLE}.pdf`);
  await expect(page.getByTestId('tile-sb_45_1:0-state')).toHaveText('провери стойностите', {
    timeout: 60_000,
  });
  await page.getByTestId('tile-sb_45_1:0').click();
  await expect(page.getByTestId('page-image')).toBeVisible({ timeout: 30_000 });
}

/** Focuses a value field and returns where the highlight sits on the page. */
async function highlightOf(page: Page, fieldId: string) {
  await page.getByTestId(fieldId).focus();
  await expect(page.getByTestId('bbox')).toHaveCount(1);
  return (await page.getByTestId('bbox').boundingBox())!;
}

test('an uploaded sample: values beside the page, the highlight follows the field in focus', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await answerAsEmployee(page);
  await uploadAndOpenCheck(page);

  // side by side: the page on the left, the values on the right, in the same band of the window
  const image = (await page.getByTestId('page-image').boundingBox())!;
  const name = page.getByTestId('value-employer_name');
  const nameBox = (await name.boundingBox())!;
  expect(image.x + image.width).toBeLessThanOrEqual(nameBox.x);
  expect(nameBox.y).toBeGreaterThanOrEqual(image.y);
  expect(nameBox.y).toBeLessThan(image.y + image.height);
  await expectNoSideScroll(page, 'check screen');

  // the proposed values are the ones the sample holds
  await expect(name).toHaveValue(expected.fields.employer_name!);
  await expect(page.getByTestId('value-employer_eik')).toHaveValue(expected.fields.employer_eik!);
  const income = await page.getByTestId('value-taxable_income').inputValue();
  expect(digits(income)).toBe(digits(expected.fields.taxable_income!));

  // the highlight sits on the page and moves to the field that has focus
  const first = await highlightOf(page, 'value-employer_name');
  const second = await highlightOf(page, 'value-taxable_income');
  for (const box of [first, second]) {
    expect(box.x).toBeGreaterThanOrEqual(image.x);
    expect(box.x + box.width).toBeLessThanOrEqual(image.x + image.width);
    expect(box.y).toBeGreaterThanOrEqual(image.y);
    expect(box.y + box.height).toBeLessThanOrEqual(image.y + image.height);
  }
  expect(second.y).toBeGreaterThan(first.y);

  await expectAccessible(page, 'document check (desktop)');
});

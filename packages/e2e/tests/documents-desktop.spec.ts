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
 * L06: the drop area takes several files at once, shown per file; a file dropped elsewhere on the page is not
 * opened by the browser.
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

test(
  'an uploaded sample: values beside the page, the highlight follows the field in focus',
  { tag: '@smoke' },
  async ({ page }) => {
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
  },
);

interface DropFile {
  name: string;
  type: string;
  base64: string;
}

/** Dispatches a drop event carrying a DataTransfer with these files on the element (or the body). */
async function dropOn(page: Page, selector: string, files: DropFile[]): Promise<boolean> {
  return page.evaluate(
    ({ selector, files }) => {
      const transfer = new DataTransfer();
      for (const f of files) {
        const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
        transfer.items.add(new File([bytes], f.name, { type: f.type }));
      }
      const target = document.querySelector(selector)!;
      const event = new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { selector, files },
  );
}

test('drop area: several files at once, each with its own result; a drop elsewhere is refused', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/documents');
  const area = page.getByTestId('drop-area');
  await expect(area).toBeVisible();
  await expect(page.getByTestId('drop-choose')).toBeVisible();
  await expectNoSideScroll(page, 'documents with the drop area');
  await expectAccessible(page, 'documents with the drop area');

  // a file dropped outside the area must not be opened by the browser
  const sample = readFileSync(`${SAMPLE}.pdf`).toString('base64');
  expect(
    await dropOn(page, 'body', [{ name: 'x.pdf', type: 'application/pdf', base64: sample }]),
  ).toBe(true);
  await expect(page.getByTestId('drop-results')).toHaveCount(0);

  const dropped = await dropOn(page, '[data-testid="drop-area"]', [
    { name: 'sample.pdf', type: 'application/pdf', base64: sample },
    { name: 'notes.gif', type: 'image/gif', base64: 'R0lGODlhAQABAAAAACw=' },
    { name: 'empty.pdf', type: 'application/pdf', base64: '' },
  ]);
  expect(dropped).toBe(true);
  const rows = page.getByTestId(/^drop-row-/);
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Качи PDF, JPG или PNG.');
  await expect(rows.nth(2)).toContainText('не е качен');
  await expect(rows.nth(0)).toContainText('качен, четем го', { timeout: 60_000 });
  await expect(page.getByTestId('drop-summary')).toContainText('Качени: 1 от 3. Неуспешни: 2.');
  await expectAccessible(page, 'drop area with results');

  // the uploaded sample is now on the page, read by the service
  await expect(page.getByTestId('documents-title')).toBeVisible();
  await page.getByTestId('drop-clear').click();
  await expect(page.getByTestId('drop-results')).toHaveCount(0);
});

test('drop area: the "choose from your computer" button takes several files and checks them the same way', async ({
  page,
}) => {
  await page.goto('/documents');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('drop-choose').click(),
  ]);
  expect(chooser.isMultiple()).toBe(true);
  await chooser.setFiles([{ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
  await expect(page.getByTestId(/^drop-row-/)).toContainText('Качи PDF, JPG или PNG.');
});

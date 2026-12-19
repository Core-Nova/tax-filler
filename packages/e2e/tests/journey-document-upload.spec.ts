import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import type { Page } from '@playwright/test';
import { answerAsEmployee } from './desktop';
import { BFF, expect, test } from './fixtures';
import { caseOfYear, EMPLOYEE_INCOME, household, typeEmployerCertificate } from './journey';

// L14: the scanned employer certificate, end to end through the real scan worker.
//  1. a synthetic certificate (document-service's golden set: made-up names and numbers) is uploaded into the tile,
//     the proposed values are confirmed on the check screen and the document is then confirmed in the case;
//  2. a page of noise cannot be read: the tile says so, and the person types the values by hand and goes on.
// Both need the scan worker. Without it the document stays "reading" and the test skips with that reason (as journey 5).
test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'desktop',
    'the check screen is side by side on wide screens',
  );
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

const TILE = 'tile-sb_45_1:0';
const STATE_CHECK = 'провери стойностите';
const STATE_FAILED = 'не успяхме да го прочетем';
const STATE_DONE = 'готово';
const STATE_MANUAL = 'въведено ръчно';

/** One PNG chunk: length, type, data, CRC. */
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

/** A grey PNG of seeded noise, no text and no lines: nothing for the scanner to find. */
function noisePng(width: number, height: number): Buffer {
  let seed = 12345;
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      raw[y * (width + 1) + 1 + x] = (seed >>> 16) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grey
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Uploads into the employer certificate tile and waits for the scanner's verdict; skips when the worker is silent. */
async function uploadIntoTile(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
): Promise<string> {
  await page.goto('/documents');
  await page.getByTestId(TILE).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('capture-choose').click(),
  ]);
  await chooser.setFiles(file);
  const state = page.getByTestId(`${TILE}-state`);
  const verdict = /^(провери стойностите|не успяхме да го прочетем)$/;
  const answered = await expect(state)
    .toHaveText(verdict, { timeout: 120_000 })
    .then(() => true)
    .catch(() => false);
  const text = (await state.textContent()) ?? 'none';
  test.skip(!answered, `the scan worker did not answer (the tile says "${text}")`);
  return text;
}

interface Listed {
  documents: { documentId: string; status: string; confirmed?: boolean; typed?: boolean }[];
}

async function documentsOf(page: Page, caseId: string): Promise<Listed> {
  return page.evaluate(
    async ({ base, id }) =>
      (await (
        await fetch(`${base}/api/v1/cases/${id}/documents`, { credentials: 'include' })
      ).json()) as Listed,
    { base: BFF, id: caseId },
  );
}

test('an uploaded employer certificate: values confirmed, then in the case', async ({ page }) => {
  test.setTimeout(240_000);
  await answerAsEmployee(page);
  const { id } = await caseOfYear(page, 2026);

  const verdict = await uploadIntoTile(page, `${SAMPLE}.pdf`);
  expect(verdict, 'the synthetic certificate is read, not refused').toBe(STATE_CHECK);

  await page.getByTestId(TILE).click();
  await expect(page.getByTestId('page-image')).toBeVisible({ timeout: 30_000 });

  // the confirm-values screen holds what the sample holds
  await expect(page.getByTestId('value-employer_name')).toHaveValue(expected.fields.employer_name!);
  await expect(page.getByTestId('value-employer_eik')).toHaveValue(expected.fields.employer_eik!);
  expect(digits(await page.getByTestId('value-taxable_income').inputValue())).toBe(
    digits(expected.fields.taxable_income!),
  );

  // the sample is of another tax year than the return: the screen warns and asks to use it anyway
  const useAnyway = page.getByTestId('use-anyway');
  if (await useAnyway.isVisible()) await useAnyway.click();

  await expect(page.getByTestId('confirm')).toBeEnabled();
  const sent = page.waitForRequest(
    (r) => r.method() === 'POST' && /\/proposals\/[0-9a-f-]+\/confirm$/.test(r.url()),
  );
  await page.getByTestId('confirm').click();
  expect(digits(JSON.stringify((await sent).postDataJSON()))).toContain(
    digits(expected.fields.taxable_income!),
  );

  // back on the documents screen the tile is done, and the case holds the document as confirmed, scanned (not typed)
  // the check screen was pushed over the documents screen, which stays mounted but hidden: look at the visible one
  await expect(page.locator('[data-testid="documents-title"]:visible')).toBeVisible();
  await expect(page.locator(`[data-testid="${TILE}-state"]:visible`)).toHaveText(STATE_DONE);
  const listed = await documentsOf(page, id);
  expect(listed.documents).toHaveLength(1);
  expect(listed.documents[0]).toMatchObject({ confirmed: true });
  expect(listed.documents[0]?.typed).toBeFalsy();
  await expect(page.locator('[data-testid="documents-continue"]:visible')).toBeEnabled();
});

test('an unreadable page: the tile says so, the values are typed by hand, the flow continues', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await answerAsEmployee(page);
  const { id } = await caseOfYear(page, 2026);

  const verdict = await uploadIntoTile(page, {
    name: 'noise.png',
    mimeType: 'image/png',
    buffer: noisePng(640, 800),
  });
  expect(verdict, 'a page of noise is not read').toBe(STATE_FAILED);
  // by design Continue stays enabled; the finish screen lists what is still missing
  await expect(page.getByTestId('documents-continue')).toBeEnabled();
  await page.getByTestId('documents-continue').click();
  await expect(page).toHaveURL(/\/finish/);
  await expect(
    page.getByTestId('finish-list').locator('[data-testid^="fixit-"]').first(),
  ).toBeVisible();
  await page.goBack();

  // the way out: the tile offers to add the file again (capture sheet) and "I don't have it" to type the values
  await page.getByTestId(TILE).click();
  await expect(page.getByTestId('capture-choose')).toBeVisible();
  await expect(page.getByTestId('capture-none')).toBeVisible();
  await page.getByTestId('capture-close').click();

  await typeEmployerCertificate(page, household(7), { year: 2026, ...EMPLOYEE_INCOME }, 'reload');
  await expect(page.getByTestId(`${TILE}-state`)).toHaveText(STATE_MANUAL);
  const listed = await documentsOf(page, id);
  expect(listed.documents.some((d) => d.typed === true)).toBe(true);
  await expect(page.getByTestId('documents-continue')).toBeEnabled();
});

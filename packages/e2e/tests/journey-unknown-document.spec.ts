import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerAsEmployee } from './desktop';
import { BFF, expect, test } from './fixtures';
import { EMPLOYEE_INCOME, caseOfYear, household, typeEmployerCertificate } from './journey';

// Journey 5 (testing skill): a document the scanner cannot identify. It is stored as `unknown`, the tile says it could not
// be read, the person types the values of the required document by hand and the flow continues. The sample is the made-up
// prose page of document-service's golden set. Needs the scan worker; without it the document stays in "reading" and the
// test skips with that reason.
test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the drop area is for wide screens');
});

const here = path.dirname(fileURLToPath(import.meta.url));
const UNKNOWN = path.resolve(
  here,
  '../../../services/document-service/tests/fixtures/unknown.prose.00.pdf',
);

interface Listed {
  documents: { documentId: string; status: string }[];
}

test('an unidentified document is stored as unknown, the values are typed, the flow continues', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await answerAsEmployee(page);
  const { id } = await caseOfYear(page, 2026);

  await page.goto('/documents');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('drop-choose').click(),
  ]);
  await chooser.setFiles(UNKNOWN);

  // the scanner's verdict, read from the BFF the screen reads from
  let status = 'queued';
  await expect
    .poll(
      async () => {
        const listed = await page.evaluate(
          async ({ base, id }) =>
            (await (
              await fetch(`${base}/api/v1/cases/${id}/documents`, { credentials: 'include' })
            ).json()) as Listed,
          { base: BFF, id },
        );
        status = listed.documents[0]?.status ?? 'none';
        return ['unknown', 'failed', 'rejected', 'done', 'needs_review'].includes(status);
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(true)
    .catch(() => undefined);
  test.skip(
    ['none', 'uploaded', 'queued', 'reading'].includes(status),
    `the scan worker did not answer (status ${status})`,
  );
  expect(status, 'a prose page is not identified').toBe('unknown');

  // the tile says it could not be read; it is listed with the documents added by the person
  await page.goto('/documents');
  await expect(page.getByTestId('group-extra')).toContainText('не успяхме да го прочетем');

  // the person types the values of the required document instead
  await typeEmployerCertificate(page, household(5), { year: 2026, ...EMPLOYEE_INCOME }, 'reload');
  await expect(page.getByTestId('tile-sb_45_1:0-state')).toHaveText('въведено ръчно');

  // and goes on
  await expect(page.getByTestId('documents-continue')).toBeEnabled();
});

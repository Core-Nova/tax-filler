import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures';
import { bff, interview } from './helpers';
import { answerAsEmployeeWithDonations } from './journey';

/**
 * K27: a photo of a document the scanner has no form for. Its text is still read: the person opens the tile, taps the
 * values found on the photo into the boxes, and they are saved in the return. The photo is a made-up donation receipt,
 * drawn with document-service's sample tools and photographed at an angle. Needs the scan worker.
 */
test.use({
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  hasTouch: true,
  isMobile: true,
  flags: { 'consent.health_data': false, 'documents.recognized_text': true },
});

test.beforeEach(({ browserName: _browser }, info) => {
  test.skip(info.project.name !== 'mobile', 'the camera app exists on phones only');
});

const PHOTO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'assets/donation-receipt.photo.jpg',
);
const TILE = 'tile-donation:0';

interface Stored {
  documents: { documentId: string; docType: string; typed?: boolean }[];
}

test('values found on a photo of an unknown document are tapped into the return', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await answerAsEmployeeWithDonations(page);
  await page.goto('/documents');
  await page.getByTestId(TILE).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('capture-photo').click(),
  ]);
  await chooser.setFiles(PHOTO);

  // the scan ends without a known form, on the tile the photo was taken for
  await expect(page.getByTestId(`${TILE}-state`)).toHaveText('не успяхме да го прочетем', {
    timeout: 120_000,
  });
  await page.getByTestId(TILE).click();
  await page.getByTestId('capture-use-text').click();

  const found = page.getByTestId('found-text');
  await expect(found).toContainText('Получена сума');
  await found.getByRole('button', { name: /Получена сума/ }).click();
  await expect(page.getByTestId('found-status')).toContainText('Сума на дарението');
  await page.getByTestId('found-lines').click();
  await found.getByRole('button', { name: 'Тестова фондация Пример' }).click();
  await page.getByRole('button', { name: /до 5%/ }).click();
  await page.getByTestId('manual-save').click();
  await expect(page.getByTestId(`${TILE}-state`)).toHaveText('въведено ръчно');

  const { id } = (await interview(page)).case;
  const stored = await bff<Stored>(page, `/api/v1/cases/${id}/documents`);
  const donation = stored.documents.find((d) => d.typed && d.docType === 'donation');
  expect(donation, 'the photo became the donation').toBeDefined();
  const { values } = await bff<{ values: Record<string, unknown> }>(
    page,
    `/api/v1/cases/${id}/documents/${donation?.documentId ?? ''}/values`,
  );
  expect(values).toMatchObject({ recipient_name: 'Тестова фондация Пример' });
  expect(Number(values.amount)).toBeCloseTo(1250.4, 2);
});

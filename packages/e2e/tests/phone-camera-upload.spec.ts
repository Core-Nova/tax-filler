import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures';
import { startInterview } from './helpers';
import { answerEmployeeWithChildren } from './journey';

/**
 * Q07 (mobile web): the taxpayer on a phone browser takes a picture of a document with the phone's
 * camera app. A phone's browser opens the camera app for a file input with `capture`; Playwright
 * cannot open a camera, so the spec checks that the input asks for the rear camera and pictures
 * only, then hands it a photo as the camera app would and watches the upload finish. The photo is
 * a synthetic certificate from document-service's golden set (made-up names and numbers).
 */
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

// the health-data consent step is its own spec (health-consent.spec.ts); off here so the interview runs straight through
test.use({
  userAgent: ANDROID_CHROME,
  hasTouch: true,
  isMobile: true,
  flags: { 'consent.health_data': false },
});

test.beforeEach(({ browserName: _browser }, info) => {
  test.skip(info.project.name !== 'mobile', 'the camera app exists on phones only');
});

const here = path.dirname(fileURLToPath(import.meta.url));
const PHOTO = path.resolve(
  here,
  '../../../services/document-service/tests/fixtures/sb_45_1.label_value.00.perspective.jpg',
);
const TILE = 'tile-sb_45_1:0';

test('a phone browser takes a photo with the camera app and uploads it into the tile', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await startInterview(page);
  await answerEmployeeWithChildren(page);

  await page.goto('/documents');
  await page.getByTestId(TILE).click();
  await expect(page.getByTestId('capture-choose')).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('capture-photo').click(),
  ]);
  const input = chooser.element();
  expect(await input.getAttribute('capture')).toBe('environment');
  expect(await input.getAttribute('accept')).toBe('image/jpeg,image/png');
  expect(chooser.isMultiple()).toBe(false);

  const created = page.waitForRequest(
    (r) => r.method() === 'POST' && /\/api\/v1\/cases\/[^/]+\/documents$/.test(r.url()),
  );
  const completed = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      /\/api\/v1\/cases\/[^/]+\/documents\/[^/]+\/complete$/.test(r.url()),
    { timeout: 60_000 },
  );
  await chooser.setFiles(PHOTO);
  const body = (await created).postDataJSON() as { contentType: string; docTypeHint?: string };
  expect(body.contentType).toBe('image/jpeg');
  expect(body.docTypeHint).toBe('sb_45_1');
  expect((await completed).ok()).toBe(true);
  await expect(page.getByTestId(`${TILE}-state`)).toHaveText(/./);
});

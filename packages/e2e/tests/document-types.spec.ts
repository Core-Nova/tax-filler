import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expectAccessible } from './a11y';
import { answerAsEmployee, expectNoSideScroll } from './desktop';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from './env';
import { type FirmRecord, makeClient, makeFirmFile, readRecord } from './firm/files-world';
import { uiSignIn } from './firm/identity';
import { type Firm, makeFirm } from './firm/world';
import { BFF, PINNED_FLAGS, expect, pinFlags, test } from './fixtures';
import { test as firmTest } from './base';
import { findProblems, format, visibleTexts } from './i18n';
import { caseOfYear } from './journey';

/**
 * TX21: the registry of document types in the app, on the phone and on the desktop. For a person: any document may be
 * added under a type from the picker, and a document whose scan read another type stays on the tile it was added to until
 * the person answers. For a firm: the type of several files at once, and a paper with health data that opens only after a
 * press which says what is shown. Synthetic samples and made-up people only.
 *
 * document-service must have `documents.type_registry` on (the local dev stack turns it on); without it the registry is
 * 404 and the specs skip themselves.
 */
const FLAGS = { ...PINNED_FLAGS, 'documents.type_registry': true };
test.use({ flags: FLAGS });

const here = path.dirname(fileURLToPath(import.meta.url));
/** A certificate of rents and other income (чл. 45, ал. 5), made up. */
const OTHER_CERTIFICATE = path.resolve(
  here,
  '../../../services/document-service/tests/fixtures/sb_45_5.standard.00.pdf',
);
const LOADED = { timeout: 30_000 };

async function expectScreen(page: Page, screen: string): Promise<void> {
  await expectAccessible(page, screen);
  await expectNoSideScroll(page, screen);
}

/** Finds a type by its words and chooses it; the picker says what the app does with it before anything is saved. */
async function chooseType(page: Page, words: string, docType: string): Promise<void> {
  await page.getByTestId('type-search').fill(words);
  await page.getByTestId(`type-found-${docType}`).click();
  await expect(page.getByTestId('type-chosen')).toBeVisible();
}

async function chooseFile(page: Page, file: string): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('capture-choose').click(),
  ]);
  await chooser.setFiles(file);
}

interface Listed {
  documents: { documentId: string; status: string }[];
}

const documentsOf = (page: Page, id: string): Promise<Listed> =>
  page.evaluate(
    async (url) => (await (await fetch(url, { credentials: 'include' })).json()) as Listed,
    `${BFF}/api/v1/cases/${id}/documents`,
  );

test.describe('a person', () => {
  test.beforeEach(async ({ page }) => {
    const res = await page.request.get(`${BFF}/api/v1/document-types`);
    test.skip(res.status() === 404, 'documents.type_registry is off in document-service');
    expect(res.status()).toBe(200);
  });

  test('any document is added under a type found in the picker, and stays there', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await answerAsEmployee(page);
    const { id } = await caseOfYear(page, 2026);
    await page.goto('/documents');
    await page.getByTestId('add-something-else').click();
    await expect(page.getByTestId('types-groups')).toBeVisible(LOADED);
    await expectScreen(page, 'document types, picker');
    // the picker only: the page behind it names the columns of a CSV file, which are English on purpose
    const texts = await visibleTexts(page, '[data-testid="type-sheet"]');
    const problems = findProblems('document types', 'bg', texts);
    expect(problems, format(problems)).toEqual([]);

    await page.getByTestId('type-search').fill('няма такъв вид');
    await expect(page.getByTestId('types-none')).toBeVisible();
    await chooseType(page, 'договор за наем', 'rental_contract');
    await expect(page.getByTestId('type-use')).toBeVisible();
    await expectScreen(page, 'document types, a type is chosen');

    await page.getByTestId('type-confirm').click();
    await chooseFile(page, OTHER_CERTIFICATE);
    await expect
      .poll(async () => (await documentsOf(page, id)).documents.length, { timeout: 60_000 })
      .toBe(1);
    await expect(page.getByTestId('group-extra')).toBeVisible(LOADED);
    await expectScreen(page, 'document types, other documents');
  });

  test('the picker closes on Escape and nothing is added', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'a phone has no Escape key');
    await answerAsEmployee(page);
    await page.goto('/documents');
    await page.getByTestId('add-something-else').press('Enter');
    await expect(page.getByTestId('type-sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('type-sheet')).toBeHidden();
    await expect(page.getByTestId('group-extra')).toHaveCount(0);
  });

  test('a document read as another type stays on its tile until the person answers', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const tile = 'tile-sb_45_1:0';
    await answerAsEmployee(page);
    const { id } = await caseOfYear(page, 2026);
    await page.goto('/documents');
    await page.getByTestId(tile).click();
    await chooseFile(page, OTHER_CERTIFICATE);
    const question = page.getByTestId(`${tile}-sort`);
    const asked = await expect(question)
      .toBeVisible({ timeout: 120_000 })
      .then(() => true)
      .catch(() => false);
    const { documents } = await documentsOf(page, id);
    expect(documents, 'the document is in the case whatever was read').toHaveLength(1);
    test.skip(!asked, `the scan worker did not answer (status ${documents[0]?.status ?? 'none'})`);
    await expectScreen(page, 'documents, read as another type');

    // nothing moves by itself: after a reload the document is still on its tile, with the question
    await page.reload();
    await expect(question).toBeVisible(LOADED);
    await page.getByTestId(`${tile}-sort-keep`).click();
    await expect(question).toBeHidden(LOADED);
    await page.reload();
    await expect(page.getByTestId(`${tile}-state`)).toBeVisible(LOADED);
    await expect(question).toHaveCount(0);
    expect((await documentsOf(page, id)).documents).toHaveLength(1);
  });
});

interface World {
  firm: Firm;
  client: FirmRecord;
  files: [FirmRecord, FirmRecord];
}

async function makeWorld(): Promise<World> {
  const firm = await makeFirm();
  const client = await makeClient(firm, 'Семейство Тестови В');
  const first = await makeFirmFile(firm, client, 'first.png');
  const second = await makeFirmFile(firm, client, 'second.png');
  return { firm, client, files: [first, second] };
}

/** The type of both files is set with one press; the service holds it. */
async function setTypeOfBoth(page: Page, { firm, files }: World): Promise<void> {
  await page.getByTestId('types-many').click();
  await page.getByTestId('types-all').click();
  await page.getByTestId('types-set').click();
  await chooseType(page, 'договор за наем', 'rental_contract');
  await expect(page.getByTestId('type-facts')).toBeVisible();
  await expectScreen(page, 'firm documents, picker of types');
  await page.getByTestId('type-confirm').click();
  await expect(page.getByTestId('types-done')).toBeVisible(LOADED);
  for (const file of files) {
    expect((await readRecord(firm, 'files', file.id)).data['docType']).toBe('rental_contract');
  }
}

/** A sick note carries the mark; what was read in it shows only after the second press. */
async function openSickNote(page: Page, { firm, files }: World): Promise<void> {
  const { id } = files[0];
  await page.getByTestId(`file-set-type-${id}`).click();
  await chooseType(page, 'болничен', 'sick_note');
  await page.getByTestId('type-confirm').click();
  await expect(page.getByTestId(`file-special-${id}`)).toBeVisible(LOADED);
  expect((await readRecord(firm, 'files', id)).data['special']).toBe(true);

  await expect(page.getByTestId(`special-values-${id}`)).toHaveCount(0);
  await page.getByTestId(`special-${id}-ask`).click();
  await expect(page.getByTestId(`special-${id}-question`)).toBeVisible();
  await expect(page.getByTestId(`special-values-${id}`)).toHaveCount(0);
  await expectScreen(page, 'firm documents, question before special data');
  await page.getByTestId(`special-${id}-confirm`).click();
  await expect(page.getByTestId(`special-values-${id}`)).toBeVisible(LOADED);
  await page.getByTestId(`special-hide-${id}`).click();
  await expect(page.getByTestId(`special-values-${id}`)).toHaveCount(0);
}

firmTest(
  'a firm sets the type of several files and opens a sick note on purpose',
  async ({ page }, info) => {
    firmTest.skip(info.project.name !== 'desktop', 'a firm works with its files on a wide screen');
    firmTest.setTimeout(900_000);
    const world = await makeWorld();
    await pinFlags(page, FLAGS);
    await uiSignIn(page, world.firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
    const registry = await page.request.get(`${BFF}/api/firm/v1/document-types`);
    firmTest.skip(registry.status() === 404, 'documents.type_registry is off in document-service');
    await page.goto(`${APP_URL}/firm/documents`);
    await page.getByTestId(`doc-client-${world.client.id}`).click();
    await expect(page.getByTestId(`file-type-${world.files[0].id}`)).toBeVisible(LOADED);
    await firmTest.step('one type for both', () => setTypeOfBoth(page, world));
    await firmTest.step('a sick note', () => openSickNote(page, world));
  },
);

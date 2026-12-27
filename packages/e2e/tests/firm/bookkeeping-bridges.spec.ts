import type { Page } from '@playwright/test';
import { expect, test } from '../base';

import { checkA11y } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { pinFlags } from '../fixtures';
import { flagOff } from '../individual/flags';
import { type FirmRecord, makeClient, readRecord } from './files-world';
import { api, uiSignIn } from './identity';
import { Caller, type Env, type Firm, SVC, makeFirm, must } from './world';

/**
 * AF41 (bookkeeping bridges of a client file) in a real browser, at desktop and phone size. A firm member
 *
 *  1. sets the size class of a company and the balance-sheet date it was determined for on the company's record, and the
 *     bridges card of the client file then names the stored class and starts the SAF-T readiness check from it;
 *  2. runs that check (document-service, flag `firm.bookkeeping_bridges`) and sees it start from the stored class;
 *  3. reads a journal in our own CSV layout `taxfiller.journal.v1` (document-service, flag `firm.journal_import`): a
 *     refused file lists its issues, an account mapping is saved, the preview of a file is discarded, a second
 *     preview is confirmed after a question, and a confirmed import cannot be changed or imported again.
 *
 * The service is read after the important steps, so the screen is not the only witness. The firm, the client group and
 * the company are made through the services' APIs; the CSV is made here from invented figures. Synthetic data only.
 * A part whose server flag is off in the stack skips itself and names the flag (document-service answers 404).
 */
const SLOW = 900_000;
const LOADED = { timeout: 30_000 };
const BFF = '/api/firm/v1';
const CLIENT_FLAGS = { 'firm.bookkeeping_bridges': true, 'firm.journal_import': true };

const SIZE = { sizeClass: 'small', asOf: '2025-12-31' };
const MAPPING: Array<[string, string]> = [
  ['411', '4010'],
  ['501', '5010'],
];
/** The date as the screen words it ("31 декември 2025 г.", "December 31, 2025") or as it is stored. */
const DATE_SHOWN = /31.{0,12}2025|2025.{0,3}31|2025-12-31/;
const LATE_MAPPING: [string, string] = ['602', '6010'];

interface World {
  firm: Firm;
  client: FirmRecord;
  company: FirmRecord;
}

const worlds = new Map<string, Promise<World>>();

/** The firm, one client group and one company (an invented register number), made once per project. */
function worldOf(project: string): Promise<World> {
  let made = worlds.get(project);
  if (!made) {
    made = makeWorld();
    worlds.set(project, made);
  }
  return made;
}

async function makeWorld(): Promise<World> {
  const firm = await makeFirm();
  const client = await makeClient(firm, 'Семейство Тестови Книги');
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const company = must(
    await partner.create('/v1/entities', {
      clientId: client.id,
      name: 'Тест Книги ООД',
      entityKind: 'company',
      registerId: '100000041',
      yearEnd: '12-31',
    }),
    'company',
  ).body as FirmRecord;
  return { firm, client, company };
}

const tokenOf = (w: World): string => w.firm.members.partner.tokens.accessToken;
const documentsUrl = (w: World): string =>
  `${APP_URL}/firm/clients/${w.client.id}/documents?company=${w.company.id}`;
const scope = (w: World): string => `client=${w.client.id}&entity=${w.company.id}`;

async function signIn(page: Page, w: World): Promise<void> {
  await pinFlags(page, CLIENT_FLAGS);
  await uiSignIn(page, w.firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
}

/** True when the chip or button is switched on (a toggle button says aria-pressed). */
const pressed = (page: Page, id: string) => page.getByTestId(id).getAttribute('aria-pressed');

// ---- 1. size class ------------------------------------------------------------------------------------------------

/** The size class and its date are two fields of the company's record: edit, check the change, save. */
async function setSizeClassOnTheRecord(page: Page, w: World): Promise<void> {
  await page.goto(`${APP_URL}/firm/record/entities/${w.company.id}`);
  await page.getByTestId('record-edit-button').click();
  await page.getByTestId(`edit-sizeClass-${SIZE.sizeClass}`).click();
  await page.getByTestId('edit-sizeClassAsOf').fill(SIZE.asOf);
  await page.getByTestId('edit-review').click();
  await expect(page.getByTestId('change-sizeClass')).toBeVisible();
  await expect(page.getByTestId('change-sizeClassAsOf')).toContainText(DATE_SHOWN);
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('record-done')).toBeVisible(LOADED);
  const saved = (await readRecord(w.firm, 'entities', w.company.id)).data;
  expect(saved.sizeClass).toBe(SIZE.sizeClass);
  expect(saved.sizeClassAsOf).toBe(SIZE.asOf);
}

/** The bridges card names the stored class with its date and has the check's form start from it. */
async function cardStartsFromTheStoredClass(page: Page, w: World): Promise<void> {
  await page.goto(documentsUrl(w));
  await expect(page.getByTestId('client-bridges')).toBeVisible(LOADED);
  await expect(page.getByTestId('saft-stored')).toContainText(DATE_SHOWN, LOADED);
  expect(await pressed(page, `saft-size-${SIZE.sizeClass}`)).toBe('true');
  expect(await pressed(page, 'saft-size-micro')).toBe('false');
  expect(await pressed(page, 'saft-size-large')).toBe('false');
  await checkA11y(page, 'firm client documents: bookkeeping bridges card');
}

// ---- 2. SAF-T readiness -------------------------------------------------------------------------------------------

function readinessBody(w: World): Record<string, unknown> {
  return { clientId: w.client.id, entityId: w.company.id, sizeClass: SIZE.sizeClass };
}

/** What the service itself answers to the same question (404 while `firm.bookkeeping_bridges` is off for the firm). */
const askReadiness = (w: World): Promise<Env> =>
  api(SVC.bff, tokenOf(w), 'POST', `${BFF}/bookkeeping/saft-readiness`, readinessBody(w));

/** Run the check from the stored class: the request carries that class, the answer is shown and is the service's. */
async function checkStartsFromTheStoredClass(page: Page, w: World): Promise<void> {
  await page.goto(documentsUrl(w));
  await expect(page.getByTestId('saft-stored')).toBeVisible(LOADED);
  const asked = page.waitForRequest(
    (r) => r.url().includes('/bookkeeping/saft-readiness') && r.method() === 'POST',
  );
  await page.getByTestId('saft-check').click();
  const sent = (await asked).postDataJSON() as Record<string, unknown>;
  expect(sent['sizeClass']).toBe(SIZE.sizeClass);
  expect(sent['entityId']).toBe(w.company.id);
  await expect(page.getByTestId('saft-status')).toBeVisible(LOADED);
  await expect(page.getByTestId('saft-notice')).toHaveCount(0);
  const answer = must(await askReadiness(w), 'saft readiness').body as { status: string };
  expect(answer.status).toBeTruthy();
  await checkA11y(page, 'firm client documents: SAF-T readiness answer');
}

// ---- 3. journal import --------------------------------------------------------------------------------------------

const HEADER =
  'entry_date;document_number;debit_account;credit_account;amount;currency;description';

/** Three journal lines (one currency, invented figures) in our own layout; semicolon as the delimiter. */
const GOOD_CSV = [
  HEADER,
  '2026-01-05;TEST-001;411;501;100.00;BGN;Test sale',
  '2026-01-20;TEST-002;602;411;200.50;BGN;Test service',
  '2026-01-31;TEST-003;501;602;300.25;BGN;Test payment',
].join('\n');

/** Two lines the service refuses: an impossible date, and a line with the same account on both sides. */
const BAD_CSV = [
  HEADER,
  '2026-13-40;TEST-010;411;501;10.00;BGN;Bad date',
  '2026-01-05;TEST-011;411;411;10.00;BGN;Same account',
].join('\n');

/** Presses "Choose a CSV file" and hands the browser's file chooser the text as a file. */
async function pickCsv(page: Page, csv: string): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('journal-pick').click(),
  ]);
  await chooser.setFiles({ name: 'journal.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
}

interface ImportRow {
  id: string;
  status: string;
}

const importsOf = async (w: World): Promise<ImportRow[]> => {
  const list = must(
    await api(SVC.bff, tokenOf(w), 'GET', `${BFF}/bookkeeping/journal-imports?${scope(w)}`),
    'journal imports',
  );
  const page = list.body as { items?: ImportRow[]; data?: ImportRow[] };
  return page.items ?? page.data ?? [];
};

/** A file the service refuses lists the row, the column and what is wrong, and stores nothing. */
async function refusedFileListsItsIssues(page: Page, w: World): Promise<void> {
  await page.goto(documentsUrl(w));
  await expect(page.getByTestId('journal-mapping')).toBeVisible(LOADED);
  await pickCsv(page, BAD_CSV);
  await expect(page.getByTestId('journal-issue-1')).toBeVisible(LOADED);
  const lines = await page.locator('[data-testid^="journal-issue-"]').allTextContents();
  expect(lines.join(' ')).toContain('entry_date');
  expect(lines.join(' ')).toContain('дебитът и кредитът са една и съща сметка');
  await expect(page.getByTestId('journal-preview')).toHaveCount(0);
  expect(await importsOf(w)).toHaveLength(0);
  await checkA11y(page, 'firm client documents: journal import, refused file');
}

/** The account mapping is a table: two rows typed, saved, and the service holds them. */
async function savesTheAccountMapping(page: Page, w: World): Promise<void> {
  await expect(page.getByTestId('journal-map-empty')).toBeVisible(LOADED);
  for (const [index, [source, target]] of MAPPING.entries()) {
    await page.getByTestId('journal-add-row').click();
    await page.getByTestId(`journal-source-${String(index)}`).fill(source);
    await page.getByTestId(`journal-target-${String(index)}`).fill(target);
  }
  await page.getByTestId('journal-save').click();
  await expect(page.getByTestId('journal-map-saved')).toBeVisible(LOADED);
  const held = must(
    await api(SVC.bff, tokenOf(w), 'GET', `${BFF}/bookkeeping/account-mapping?${scope(w)}`),
    'account mapping',
  ).body as { rows: Array<{ sourceAccount: string; targetAccount: string }> };
  expect(held.rows.map((r) => [r.sourceAccount, r.targetAccount])).toEqual(MAPPING);
}

/** The preview counts the lines and totals the amounts; Confirm stays off while an account has no mapping. */
async function previewNamesTheUnmappedAccount(page: Page, w: World): Promise<void> {
  await pickCsv(page, GOOD_CSV);
  await expect(page.getByTestId('journal-preview')).toBeVisible(LOADED);
  await expect(page.getByTestId('journal-counts')).toContainText('3');
  await expect(page.getByTestId('journal-totals')).toContainText('600.75');
  await expect(page.getByTestId('journal-unmapped')).toContainText('602');
  await expect(page.getByTestId('journal-confirm')).toHaveAttribute('aria-disabled', 'true');
  const [preview] = await importsOf(w);
  expect(preview?.status).toBe('preview');
  await checkA11y(page, 'firm client documents: journal import, preview');
}

/** The unmapped account is added to the table, given a target and saved; the old preview is discarded after a question. */
async function completesTheMappingAndDiscardsThePreview(page: Page, w: World): Promise<void> {
  await page.getByTestId('journal-add-unmapped').click();
  await expect(page.getByTestId('journal-added')).toBeVisible();
  const row = MAPPING.length;
  await expect(page.getByTestId(`journal-source-${String(row)}`)).toHaveValue(LATE_MAPPING[0]);
  await page.getByTestId(`journal-target-${String(row)}`).fill(LATE_MAPPING[1]);
  await page.getByTestId('journal-save').click();
  await expect(page.getByTestId('journal-map-saved')).toBeVisible(LOADED);

  await page.getByTestId('journal-discard').click();
  await page.getByTestId('confirm-journal-discard-yes').click();
  await expect(page.getByTestId('journal-preview')).toHaveCount(0, LOADED);
  expect(await importsOf(w)).toHaveLength(0);
}

/** A new preview with every account mapped is confirmed after a question; nothing was booked before. */
async function confirmsAfterAQuestion(page: Page, w: World): Promise<string> {
  await pickCsv(page, GOOD_CSV);
  await expect(page.getByTestId('journal-all-mapped')).toBeVisible(LOADED);
  expect((await importsOf(w)).map((i) => i.status)).toEqual(['preview']);
  await page.getByTestId('journal-confirm').click();
  await expect(page.getByTestId('confirm-journal-confirm')).toBeVisible();
  await page.getByTestId('confirm-journal-confirm-yes').click();
  // The lines are already on screen during the preview; only a confirmed import loses its Confirm button.
  await expect(page.getByTestId('journal-confirm')).toHaveCount(0, LOADED);
  await expect(page.getByTestId('journal-preview')).toBeVisible();
  await expect(page.getByTestId('journal-lines')).toBeVisible(LOADED);
  const [booked] = await importsOf(w);
  expect(booked?.status).toBe('confirmed');
  return booked?.id ?? '';
}

/** On the screen a confirmed import has no Confirm and no Discard; the service refuses to delete or confirm it again. */
async function confirmedImportCannotBeChanged(page: Page, w: World, id: string): Promise<void> {
  await expect(page.getByTestId('journal-preview')).toBeVisible();
  await expect(page.getByTestId('journal-confirm')).toHaveCount(0);
  await expect(page.getByTestId('journal-discard')).toHaveCount(0);
  await expect(page.getByTestId('journal-line-1')).toBeVisible();
  await checkA11y(page, 'firm client documents: journal import, confirmed');

  const base = `${BFF}/bookkeeping/journal-imports/${id}`;
  const removed = await api(SVC.bff, tokenOf(w), 'DELETE', base);
  expect(removed.status).toBe(409);
  expect(JSON.stringify(removed.body)).toContain('import_confirmed');
  const again = await api(SVC.bff, tokenOf(w), 'POST', `${base}/confirm`);
  expect(again.status).toBe(409);
  expect(JSON.stringify(again.body)).toContain('already_confirmed');

  await page.getByTestId('journal-close').click();
  await pickCsv(page, GOOD_CSV);
  await expect(page.getByTestId('journal-notice')).toBeVisible(LOADED);
  await expect(page.getByTestId('journal-preview')).toHaveCount(0);
  expect((await importsOf(w)).map((i) => i.status)).toEqual(['confirmed']);
}

// ---- the specs ----------------------------------------------------------------------------------------------------

test.describe.configure({ mode: 'serial' });

test('size class: set on the company record, named and used by the bridges card', async ({
  page,
}, info) => {
  test.setTimeout(SLOW);
  const w = await worldOf(info.project.name);
  await signIn(page, w);
  await test.step('set the size class and its date on the record', () =>
    setSizeClassOnTheRecord(page, w));
  await test.step('the bridges card names the stored class and starts from it', () =>
    cardStartsFromTheStoredClass(page, w));
});

test('SAF-T readiness starts from the stored size class', async ({ page }, info) => {
  test.setTimeout(SLOW);
  const w = await worldOf(info.project.name);
  const probe = await askReadiness(w);
  test.skip(probe.status === 404, flagOff('firm.bookkeeping_bridges (document-service)'));
  await signIn(page, w);
  await test.step('check and read the answer', () => checkStartsFromTheStoredClass(page, w));
});

test('journal import: issues, mapping, preview, confirmation, no change afterwards', async ({
  page,
}, info) => {
  test.setTimeout(SLOW);
  const w = await worldOf(info.project.name);
  const probe = await api(
    SVC.bff,
    tokenOf(w),
    'GET',
    `${BFF}/bookkeeping/account-mapping?${scope(w)}`,
  );
  test.skip(probe.status === 404, flagOff('firm.journal_import (document-service)'));
  await signIn(page, w);
  await test.step('a refused file lists its issues', () => refusedFileListsItsIssues(page, w));
  await test.step('save the account mapping', () => savesTheAccountMapping(page, w));
  await test.step('the preview names the unmapped account', () =>
    previewNamesTheUnmappedAccount(page, w));
  await test.step('complete the mapping and discard the preview', () =>
    completesTheMappingAndDiscardsThePreview(page, w));
  const id = await test.step('confirm a new preview', () => confirmsAfterAQuestion(page, w));
  await test.step('a confirmed import cannot be changed', () =>
    confirmedImportCannotBeChanged(page, w, id));
});

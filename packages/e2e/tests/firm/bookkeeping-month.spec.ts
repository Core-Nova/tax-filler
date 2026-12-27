import type { Page } from '@playwright/test';
import { expect, test } from '../base';

import { checkA11y } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { pinFlags } from '../fixtures';
import { flagOff } from '../individual/flags';
import { type FirmRecord, makeClient } from './files-world';
import { api, uiSignIn } from './identity';
import { Caller, type Env, type Firm, SVC, makeFirm, must } from './world';

/**
 * TX29 (the books of a client company) in a real browser, at desktop and phone size. The partner of a firm
 *
 *  1. opens the books from the client's Accounting tab and creates the chart of accounts;
 *  2. types an entry (in the table on a wide screen, on cards on a phone), sees what is missing, posts it, and takes it back;
 *  3. reads the trial balance, then opens the month, sends it to review and closes it;
 *  4. exports the client's data (AF28, through the API): the archive holds the books next to the other records.
 *
 * The second person's approval is off for this firm (a setting, switched through the API), so one member can go the whole
 * way; the approval by another person is covered by accounting-service's own tests. The service is read after each step, so
 * the screen is not the only witness. Invented names and numbers only. Skips itself when accounting-service answers 404.
 */
const SLOW = 900_000;
const LOADED = { timeout: 30_000 };
const BFF = '/api/firm/v1';
const MONTH = '2026-11';
/** An invented register number, the one the other accounting specs use as well. */
const REGISTER = '100000041';
/** Two accounts of the starting chart: the bank and the customers. */
const BANK = '503';
const CUSTOMERS = '411';

interface World {
  firm: Firm;
  client: FirmRecord;
  company: FirmRecord;
}

interface Entry {
  id: string;
  status: { key: string };
  data: { total: string; reversedBy: string | null; reversalOf: string | null };
}

const tokenOf = (w: World): string => w.firm.members.partner.tokens.accessToken;
const ask = (w: World, path: string): Promise<Env> =>
  api(SVC.bff, tokenOf(w), 'GET', `${BFF}${path}`);

async function makeWorld(): Promise<World> {
  const firm = await makeFirm();
  const client = await makeClient(firm, 'Семейство Тестово Книги');
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const made = await partner.create('/v1/entities', {
    clientId: client.id,
    name: 'Тест Книги ООД',
    entityKind: 'company',
    registerId: REGISTER,
    yearEnd: '12-31',
  });
  return { firm, client, company: must(made, 'company').body as FirmRecord };
}

/** The books hang on the company's accounting profile; the profile form has its own spec (vat-month). */
async function prepare(w: World): Promise<void> {
  const bff = new Caller(SVC.bff, tokenOf(w));
  must(await bff.create(`${BFF}/accounting-profiles`, { entityId: w.company.id }), 'profile');
  const settings = must(await ask(w, '/accounting-settings'), 'settings').body as {
    version: number;
  };
  const body = { version: settings.version, requireApproval: false };
  must(await api(SVC.bff, tokenOf(w), 'PUT', `${BFF}/accounting-settings`, body), 'approval off');
}

async function entriesOf(w: World): Promise<Entry[]> {
  const list = must(await ask(w, `/books/entries?entity=${w.company.id}`), 'entries');
  return (list.body as { items: Entry[] }).items;
}

async function monthState(w: World): Promise<string> {
  const desk = must(await ask(w, `/books/companies/${w.company.id}/months/${MONTH}`), 'month');
  const { month } = desk.body as { month: { status: { key: string } } | null };
  return month?.status.key ?? 'none';
}

async function startTheBooks(page: Page, w: World): Promise<void> {
  await page.goto(`${APP_URL}/firm/clients/${w.client.id}/accounting?company=${w.company.id}`);
  await page.getByTestId('client-books-open').click(LOADED);
  await expect(page.getByTestId('books-start-unconfirmed')).toBeVisible(LOADED);
  await checkA11y(page, 'firm books: start');
  await page.getByTestId('books-start-go').click();
  await expect(page.getByTestId('books-month-shown')).toBeVisible(LOADED);
  await page.goto(`${APP_URL}/firm/books/${w.company.id}?section=accounts&month=${MONTH}`);
  await page.getByTestId('books-accounts-search').fill(CUSTOMERS);
  await expect(page.getByTestId(`books-account-row-${CUSTOMERS}`)).toBeVisible(LOADED);
  await checkA11y(page, 'firm books: accounts');
}

async function postAnEntry(page: Page, w: World): Promise<void> {
  await page.getByTestId('sheet-tab-journal').click();
  await page.getByTestId('books-entry-add').click(LOADED);
  await page.getByTestId('books-entry-date').fill('5.11.2026');
  await page.getByTestId('books-entry-description').fill('Тестово плащане');
  await page.getByTestId('books-line-account-0').fill(BANK);
  await page.getByTestId('books-line-debit-0').fill('120');
  await page.getByTestId('books-line-account-1').fill(CUSTOMERS);
  await expect(page.getByTestId('books-difference')).toContainText('120');
  await expect(page.getByTestId('books-entry-post')).toBeDisabled();
  await page.getByTestId('books-line-fill-1').click();
  await checkA11y(page, 'firm books: entry form');
  await page.getByTestId('books-entry-post').click();
  await expect.poll(async () => (await entriesOf(w))[0]?.status.key, LOADED).toBe('posted');
  expect((await entriesOf(w))[0]?.data.total).toBe('120.00');
}

async function takeItBack(page: Page, w: World): Promise<void> {
  const [posted] = await entriesOf(w);
  if (!posted) throw new Error('no entry was posted');
  await page.getByTestId(`books-journal-row-${posted.id}`).click(LOADED);
  await expect(page.getByTestId('books-entry-final')).toBeVisible(LOADED);
  await expect(page.getByTestId('books-entry-change')).toHaveCount(0);
  await checkA11y(page, 'firm books: posted entry');
  await page.getByTestId('books-entry-reverse').click();
  await page.getByTestId('confirm-books-entry-reverse-reason').fill('Тестова причина');
  await page.getByTestId('confirm-books-entry-reverse-yes').click();
  await expect
    .poll(async () => (await entriesOf(w)).some((e) => e.data.reversalOf === posted.id), LOADED)
    .toBe(true);
}

async function readTheBalance(page: Page, w: World): Promise<void> {
  await page.goto(`${APP_URL}/firm/books/${w.company.id}?section=reports&month=${MONTH}`);
  await expect(page.getByTestId('books-trial')).toBeVisible(LOADED);
  await expect(page.getByTestId(`books-trial-rows-${BANK}`)).toContainText('120');
  await expect(page.getByTestId('books-trial-uneven')).toHaveCount(0);
  await checkA11y(page, 'firm books: trial balance');
}

async function closeTheMonth(page: Page, w: World): Promise<void> {
  await page.getByTestId('sheet-tab-month').click();
  await page.getByTestId('books-open-month-go').click(LOADED);
  await expect.poll(() => monthState(w), LOADED).toBe('open');
  await expect(page.getByTestId('books-point-accounts_unconfirmed')).toBeVisible(LOADED);
  await checkA11y(page, 'firm books: month');
  await page.getByTestId('books-move-check').click();
  await expect.poll(() => monthState(w), LOADED).toBe('checked');
  await page.getByTestId('books-move-close').click(LOADED);
  await expect.poll(() => monthState(w), LOADED).toBe('closed');
}

/** What a client takes along when they leave: the names inside a zip are plain text, so nothing has to be unpacked. */
async function exportTheClient(w: World): Promise<void> {
  const bff = new Caller(SVC.bff, tokenOf(w));
  const started = await bff.post(`${BFF}/clients/${w.client.id}/exports`, { purpose: 'handover' });
  const { id } = must(started, 'client export', [202]).body as { id: string };
  const linkPath = `${BFF}/client-exports/${id}/link`;
  await expect.poll(async () => (await bff.post(linkPath)).status, { timeout: 120_000 }).toBe(200);
  const { url } = must(await bff.post(linkPath), 'export link').body as { url: string };
  const archive = Buffer.from(await (await fetch(url)).arrayBuffer());
  for (const name of ['books/entries', 'books/accounts', 'books/months', 'practice/entities']) {
    expect(archive.includes(`records/${name}.csv`), name).toBe(true);
  }
}

test('the books of a company from the chart to the closed month', async ({ page }) => {
  test.setTimeout(SLOW);
  const w = await makeWorld();
  const probe = await ask(w, `/books/chart?entity=${w.company.id}`);
  test.skip(probe.status === 404, flagOff('firm.bookkeeping (accounting-service)'));
  await prepare(w);
  await pinFlags(page, { 'firm.accounting': true, 'firm.bookkeeping': true });
  await uiSignIn(page, w.firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await test.step('open the books and create the chart', () => startTheBooks(page, w));
  await test.step('type an entry and post it', () => postAnEntry(page, w));
  await test.step('take it back with a reason', () => takeItBack(page, w));
  await test.step('read the trial balance', () => readTheBalance(page, w));
  await test.step('open, check and close the month', () => closeTheMonth(page, w));
  await test.step('the firm list shows the month as closed', async () => {
    await page.goto(`${APP_URL}/firm/books?month=${MONTH}`);
    await page.getByTestId('books-firm-step-closed').click(LOADED);
    await expect(page.getByTestId(`books-firm-row-${w.company.id}`)).toBeVisible();
    await checkA11y(page, 'firm books: month of all clients');
  });
  await test.step('the export of the client holds the books', () => exportTheClient(w));
});

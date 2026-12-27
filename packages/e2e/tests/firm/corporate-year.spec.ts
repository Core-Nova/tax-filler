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
 * TX13 and TX19 (company tax) in a real browser, at desktop and phone size. The partner of a firm
 *
 *  1. opens the tax year 2026 of a company on the client's Accounting tab;
 *  2. takes the income and expenses over from the company's books (types them when `firm.bookkeeping` is off), picks an adjustment with its article, computes the tax, reads the working paper;
 *  3. sends the year to review, closes it and finds the paper of the close in the history;
 *  4. checks the withholding tax on a dividend, which nobody stores.
 *
 * The firm has the second person's approval off (a setting of the firm, switched through the API), so one member can go
 * the whole way. The service is read after each step, so the screen is not the only witness. Invented names and numbers
 * only. Skips itself when accounting-service answers 404 (a flag is off).
 */
const SLOW = 900_000;
const LOADED = { timeout: 30_000 };
const BFF = '/api/firm/v1';
const TAX_YEAR = 2026;
/** An invented register number, the one the VAT spec uses as well. */
const REGISTER = '100000041';

interface World {
  firm: Firm;
  client: FirmRecord;
  company: FirmRecord;
}

interface YearView {
  year: { id: string; status: { key: string }; data: { adjustments: { code: string }[] } };
  result: { result: { summary: { taxProfit: string; annualTax: string } } } | null;
}

const tokenOf = (w: World): string => w.firm.members.partner.tokens.accessToken;
const ask = (w: World, path: string): Promise<Env> =>
  api(SVC.bff, tokenOf(w), 'GET', `${BFF}${path}`);

async function makeWorld(): Promise<World> {
  const firm = await makeFirm();
  const client = await makeClient(firm, 'Семейство Тестово Данък');
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const made = await partner.create('/v1/entities', {
    clientId: client.id,
    name: 'Тест Данък ООД',
    entityKind: 'company',
    registerId: REGISTER,
    yearEnd: '12-31',
  });
  return { firm, client, company: must(made, 'company').body as FirmRecord };
}

/** The profile is TX17's screen, covered by its own spec; here it only has to exist. */
async function prepare(w: World): Promise<void> {
  const settings = must(await ask(w, '/accounting-settings'), 'settings').body as {
    version: number;
  };
  const off = { version: settings.version, requireApproval: false };
  must(await api(SVC.bff, tokenOf(w), 'PUT', `${BFF}/accounting-settings`, off), 'approval off');
  const accounting = new Caller(SVC.bff, tokenOf(w));
  must(
    await accounting.create(`${BFF}/accounting-profiles`, { entityId: w.company.id }),
    'accounting profile',
  );
}

/** Income 5,000 and expenses 3,900, of which 20 a fine and 100 the company tax itself. */
const POSTED = [
  [
    ['411', 'debit', '5000.00'],
    ['702', 'credit', '5000.00'],
  ],
  [
    ['602', 'debit', '3780.00'],
    ['608', 'debit', '20.00'],
    ['651', 'debit', '100.00'],
    ['401', 'credit', '3900.00'],
  ],
] as const;

/** Posts the year in the books of the company; false when the books are off. The screens of the books have their own spec. */
async function keepTheBooks(w: World): Promise<boolean> {
  const bff = new Caller(SVC.bff, tokenOf(w));
  const started = await bff.create(`${BFF}/books/accounts/start`, { entityId: w.company.id });
  if (started.status === 404) return false;
  must(started, 'chart of accounts');
  const chart = must(await ask(w, `/books/chart?entity=${w.company.id}`), 'chart').body as {
    items: { id: string; data: { code: string } }[];
  };
  const idOf = new Map(chart.items.map((a) => [a.data.code, a.id]));
  for (const entryLines of POSTED) {
    const made = await bff.create(`${BFF}/books/entries`, {
      entityId: w.company.id,
      entryDate: `${String(TAX_YEAR)}-11-05`,
      description: 'Тестов запис',
      lines: entryLines.map(([code, side, amount]) => ({
        accountId: idOf.get(code),
        [side]: amount,
      })),
    });
    const entry = must(made, 'entry').body as { id: string; version: number };
    const at = `${BFF}/books/entries/${entry.id}/transitions`;
    must(await bff.post(at, { to: 'posted' }, `"${String(entry.version)}"`), 'posted entry');
  }
  return true;
}

async function readYear(w: World): Promise<YearView> {
  const list = must(await ask(w, `/corporate/years?entity=${w.company.id}`), 'years');
  const [year] = (list.body as { items: { id: string }[] }).items;
  if (!year) throw new Error('no tax year was opened');
  return must(await ask(w, `/corporate/years/${year.id}/view`), 'year').body as YearView;
}

const stateOf = async (w: World): Promise<string> => (await readYear(w)).year.status.key;

async function openTheYear(page: Page, w: World): Promise<void> {
  await page.goto(`${APP_URL}/firm/clients/${w.client.id}/accounting?company=${w.company.id}`);
  await expect(page.getByTestId('corp-years-empty')).toBeVisible(LOADED);
  await checkA11y(page, 'firm client accounting: company tax years');
  await page.getByTestId('corp-open-year-field').fill(String(TAX_YEAR));
  await page.getByTestId('corp-open-year-go').click();
  await expect(page.getByTestId('corp-month-head')).toBeVisible(LOADED);
  await expect(page.getByTestId('corp-missing-statements')).toBeVisible();
  await checkA11y(page, 'firm company tax: overview without figures');
}

async function enterTheFigures(page: Page, w: World, books: boolean): Promise<void> {
  await page.getByTestId('corp-to-figures').click();
  if (books) {
    await expect(page.getByTestId('corp-books-fine')).toBeVisible(LOADED);
    await page.getByTestId('corp-books-fill').click();
    await expect(page.getByTestId('corp-figures-statements-expenses')).toHaveValue(/^3800[.,]00$/);
  } else {
    await page.getByTestId('corp-figures-statements-income').fill('5000');
    await page.getByTestId('corp-figures-statements-expenses').fill('3800');
  }
  await checkA11y(page, 'firm company tax: figures');
  await page.getByTestId('corp-figures-submit').click();
  await expect(page.getByTestId('corp-figures-unsaved')).toHaveCount(0, LOADED);
  await page.getByTestId('sheet-tab-adjustments').click();
  await page
    .getByTestId(/^corp-add-.*-INCREASE$/)
    .first()
    .click(LOADED);
  await page.getByTestId('corp-adjustments-adjustments-0-amount').fill('100');
  await checkA11y(page, 'firm company tax: adjustments');
  await page.getByTestId('corp-adjustments-submit').click();
  await expect.poll(async () => (await readYear(w)).year.data.adjustments.length, LOADED).toBe(1);
}

async function computeAndRead(page: Page, w: World): Promise<void> {
  await page.getByTestId('sheet-tab-overview').click();
  await page.getByTestId('corp-compute').click(LOADED);
  await expect(page.getByTestId('corp-total')).toBeVisible(LOADED);
  await expect(page.getByTestId('corp-file-note')).toBeVisible();
  expect((await readYear(w)).result?.result.summary.taxProfit).toBe('1300.00');
  await checkA11y(page, 'firm company tax: overview');
  await page.getByTestId('corp-to-paper').click();
  await expect(page.getByTestId('corp-paper-heading')).toContainText(String(TAX_YEAR), LOADED);
  await expect(page.getByTestId(/^corp-line-INCREASES-/).first()).toBeVisible();
  await checkA11y(page, 'firm company tax: working paper');
}

async function closeTheYear(page: Page, w: World): Promise<void> {
  await page.getByTestId('sheet-tab-overview').click();
  await page.getByTestId('corp-move-check').click(LOADED);
  await expect.poll(() => stateOf(w), LOADED).toBe('checked');
  await page.getByTestId('corp-move-close').click(LOADED);
  await expect.poll(() => stateOf(w), LOADED).toBe('closed');
  await page.getByTestId('sheet-tab-history').click();
  await page.getByTestId('corp-close-open-1').click(LOADED);
  await expect(page.getByTestId('corp-paper')).toBeVisible(LOADED);
  await page.getByTestId('corp-close-back').click();
  await checkA11y(page, 'firm company tax: history');
}

async function checkADividend(page: Page): Promise<void> {
  await page.getByTestId('sheet-tab-dividends').click();
  await page.getByTestId('corp-dividends-payments-add').click(LOADED);
  await page.getByTestId('corp-dividends-payments-0-kind-dividend_individual').click();
  await page.getByTestId('corp-dividends-payments-0-date').fill('30.6.2026');
  await page.getByTestId('corp-dividends-payments-0-amount').fill('1000');
  await page.getByTestId('corp-dividends-submit').click();
  await expect(page.getByTestId('corp-withholding-table')).toBeVisible(LOADED);
  await checkA11y(page, 'firm company tax: withholding tax');
}

test('a company tax year from the figures to the close', async ({ page }) => {
  test.setTimeout(SLOW);
  const w = await makeWorld();
  const probe = await ask(w, `/corporate/years?entity=${w.company.id}`);
  test.skip(probe.status === 404, flagOff('firm.corporate_tax (accounting-service)'));
  await prepare(w);
  const books = await keepTheBooks(w);
  const flags = { 'firm.accounting': true, 'firm.corporate_tax': true };
  await pinFlags(page, { ...flags, 'firm.bookkeeping': books });
  await uiSignIn(page, w.firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await test.step('open the tax year', () => openTheYear(page, w));
  await test.step('enter the figures and an adjustment', () => enterTheFigures(page, w, books));
  await test.step('compute and read the working paper', () => computeAndRead(page, w));
  await test.step('send to review and close', () => closeTheYear(page, w));
  await test.step('check the tax on a dividend', () => checkADividend(page));
});

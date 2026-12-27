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
 * TX17 (the VAT workspace) in a real browser, at desktop and phone size. The partner of a firm
 *
 *  1. fills in the accounting profile of a company on the client's Accounting tab and opens a month;
 *  2. adds a sale (typed in the table on a wide screen, in the form on a phone), marks it ready, reads the return and
 *     the explanation of a cell, sends the month to review, closes it and downloads a file.
 *
 * The firm has the second person's approval off for this month (a setting of the firm, switched through the API), so one
 * member can go the whole way; the approval by another person is covered by accounting-service's own tests. The service
 * is read after each step, so the screen is not the only witness. Invented names and numbers only. Skips itself when
 * accounting-service answers 404 (its flag is off).
 */
const SLOW = 900_000;
const LOADED = { timeout: 30_000 };
const BFF = '/api/firm/v1';
const MONTH = '2026-11';
/** An invented register number, the one the bookkeeping spec uses as well. */
const REGISTER = '100000041';

interface World {
  firm: Firm;
  client: FirmRecord;
  company: FirmRecord;
}

interface Period {
  id: string;
  status: { key: string };
}

interface MonthView {
  period: Period;
  sales: { counts: Record<string, number>; totals: Record<string, string> };
}

const tokenOf = (w: World): string => w.firm.members.partner.tokens.accessToken;
const ask = (w: World, path: string): Promise<Env> =>
  api(SVC.bff, tokenOf(w), 'GET', `${BFF}${path}`);

async function makeWorld(): Promise<World> {
  const firm = await makeFirm();
  const client = await makeClient(firm, 'Семейство Тестово ДДС');
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const made = await partner.create('/v1/entities', {
    clientId: client.id,
    name: 'Тест ДДС ООД',
    entityKind: 'company',
    registerId: REGISTER,
    yearEnd: '12-31',
  });
  return { firm, client, company: must(made, 'company').body as FirmRecord };
}

async function approvalOff(w: World): Promise<void> {
  const settings = must(await ask(w, '/accounting-settings'), 'settings').body as {
    version: number;
  };
  const body = { version: settings.version, requireApproval: false };
  must(await api(SVC.bff, tokenOf(w), 'PUT', `${BFF}/accounting-settings`, body), 'approval off');
}

async function readMonth(w: World): Promise<MonthView> {
  const list = must(await ask(w, `/vat/periods?entity=${w.company.id}`), 'months');
  const [month] = (list.body as { items: Period[] }).items;
  if (!month) throw new Error('no month was opened');
  return must(await ask(w, `/vat/periods/${month.id}/view`), 'month').body as MonthView;
}

const stateOf = async (w: World): Promise<string> => (await readMonth(w)).period.status.key;

async function fillInTheProfile(page: Page, w: World): Promise<void> {
  await page.goto(`${APP_URL}/firm/clients/${w.client.id}/accounting?company=${w.company.id}`);
  await page.getByTestId('vat-profile-edit').click(LOADED);
  await page.getByTestId('vat-profile-vatNumber').fill(`BG${REGISTER}`);
  await page
    .getByTestId(/^vat-profile-ground-/)
    .first()
    .click();
  await page.getByTestId('vat-profile-from').fill('1.11.2026');
  await page.getByTestId('vat-profile-representative').fill('Тестово Лице');
  await checkA11y(page, 'firm client accounting: profile form');
  await page.getByTestId('vat-profile-save').click();
  await expect(page.getByTestId('vat-profile-facts')).toContainText(`BG${REGISTER}`, LOADED);
}

async function openTheMonth(page: Page, w: World): Promise<void> {
  await page.getByTestId('vat-open-month-field').fill('11.2026');
  await page.getByTestId('vat-open-month-go').click();
  await expect(page.getByTestId('vat-month-head')).toBeVisible(LOADED);
  expect(await stateOf(w)).toBe('open');
}

/** The total columns are left alone: the screen fills them in from their parts. */
async function typeASale(page: Page, desktop: boolean): Promise<void> {
  await page.getByTestId('sheet-tab-sales').click();
  if (!desktop) await page.getByTestId('vat-new').click(LOADED);
  const id = desktop ? 'vat-new' : 'vat-edit';
  await page.getByTestId(`${id}-documentType`).fill('01');
  await page.getByTestId(`${id}-documentNumber`).fill('0000000001');
  await page.getByTestId(`${id}-documentDate`).fill('5.11.2026');
  await page.getByTestId(`${id}-partnerId`).fill(REGISTER);
  await page.getByTestId(`${id}-partnerName`).fill('Тест Купувач ООД');
  await page.getByTestId(`${id}-amount-11`).fill('100');
  await page.getByTestId(`${id}-amount-12`).fill('20');
  if (desktop) await page.getByTestId('vat-new-amount-12').press('Enter');
  else await page.getByTestId('vat-entry-save').click();
}

async function addAReadySale(page: Page, w: World, desktop: boolean): Promise<void> {
  await typeASale(page, desktop);
  // the client's page stays mounted behind the month, with its box `vat-open-month`
  const row = page.getByTestId(/^vat-open-(?!month)/).first();
  await expect(row).toBeVisible(LOADED);
  await checkA11y(page, 'firm VAT month: sales ledger');
  if ((await readMonth(w)).sales.counts.ready !== 1) {
    await row.click();
    await page.getByTestId('vat-entry-mark_ready').click();
  }
  await expect.poll(async () => (await readMonth(w)).sales.counts.ready, LOADED).toBe(1);
  expect((await readMonth(w)).sales.totals['9']).toBe('100.00');
}

async function readTheReturn(page: Page): Promise<void> {
  await page.getByTestId('sheet-tab-return').click();
  await expect(page.getByTestId('vat-outcome')).toContainText('20', LOADED);
  const cell = page.getByTestId('vat-cell-21');
  await cell.click();
  await expect(cell).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('vat-cell-why-21')).toBeVisible();
  await checkA11y(page, 'firm VAT month: return');
}

async function closeTheMonth(page: Page, w: World): Promise<void> {
  await page.getByTestId('sheet-tab-overview').click();
  await expect(page.getByTestId('vat-not-submitted')).toBeVisible();
  await page.getByTestId('vat-move-check').click();
  await expect.poll(() => stateOf(w), LOADED).toBe('checked');
  await page.getByTestId('vat-move-close').click(LOADED);
  await page.getByTestId('vat-move-yes-close').click();
  await expect.poll(() => stateOf(w), LOADED).toBe('closed');
}

async function saveAFile(page: Page): Promise<void> {
  await page.getByTestId('sheet-tab-files').click();
  await expect(page.getByTestId('vat-files-submit')).toBeVisible();
  const saved = page.waitForEvent('download');
  await page
    .getByTestId(/^vat-file-1-/)
    .first()
    .click(LOADED);
  expect((await saved).suggestedFilename()).toMatch(/\.TXT$/i);
}

test('a VAT month from the profile to the files', async ({ page }, info) => {
  test.setTimeout(SLOW);
  const desktop = info.project.name === 'desktop';
  const w = await makeWorld();
  const probe = await ask(w, `/accounting-profiles?entity=${w.company.id}`);
  test.skip(probe.status === 404, flagOff('firm.accounting (accounting-service)'));
  await approvalOff(w);
  await pinFlags(page, { 'firm.accounting': true });
  await uiSignIn(page, w.firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await test.step('fill in the accounting profile', () => fillInTheProfile(page, w));
  await test.step('open the month', () => openTheMonth(page, w));
  await test.step('add a sale and mark it ready', () => addAReadySale(page, w, desktop));
  await test.step('read the return and an explanation', () => readTheReturn(page));
  await test.step('send to review and close', () => closeTheMonth(page, w));
  await test.step('download a file of the close', () => saveAFile(page));
  await test.step('the firm list shows the month as ready to file', async () => {
    await page.goto(`${APP_URL}/firm/vat?month=${MONTH}`);
    await expect(page.getByTestId(`vat-firm-row-${w.company.id}`)).toBeVisible(LOADED);
    await checkA11y(page, 'firm VAT month of all clients');
  });
});

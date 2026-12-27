import { randomInt } from 'node:crypto';
import type { Page } from '@playwright/test';
import { Synthetic } from '../../../test-data/src/index';
import { checkA11y } from '../a11y';
import { expect, test } from '../base';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { pinFlags } from '../fixtures';
import { flagOff } from '../individual/flags';
import { type FirmRecord, makeClient } from './files-world';
import { api, uiSignIn } from './identity';
import { Caller, type Env, type Firm, SVC, makeFirm, must } from './world';

/**
 * TX18 (the payroll workspace) in a real browser, at desktop and phone size. The partner of a firm
 *
 *  1. says on the client's Accounting tab that a company is an employer, adds a person with a contract in steps and opens
 *     a month;
 *  2. enters a bonus (in the table on a wide screen, in the form on a phone), computes the month, reads a payslip with its
 *     explanations and the declarations as data, gives the month for review and closes it.
 *
 * The firm has the second person's approval off for this month (a setting of the firm, switched through the API), so one
 * member can go the whole way; the approval by another person is covered by accounting-service's own tests. The service
 * is read after each step, so the screen is not the only witness. Invented names and numbers only. Skips itself when
 * accounting-service answers 404 (its flags are off).
 */
const SLOW = 900_000;
const LOADED = { timeout: 30_000 };
const COMPUTED = { timeout: 60_000 };
const BFF = '/api/firm/v1';
const MONTH = '2026-11';
/** An invented register number with a valid check digit: declaration 1 (field 4) is refused without one. */
const REGISTER = '123456786';
const synthetic = new Synthetic(randomInt(1_000_000_007));

interface World {
  firm: Firm;
  client: FirmRecord;
  company: FirmRecord;
}

interface Run {
  id: string;
  status: { key: string };
  data: { computed: { blocked: boolean; totals: { people: number; gross: string } } | null };
}

const tokenOf = (w: World): string => w.firm.members.partner.tokens.accessToken;
const ask = (w: World, path: string): Promise<Env> =>
  api(SVC.bff, tokenOf(w), 'GET', `${BFF}${path}`);

async function makeWorld(): Promise<World> {
  const firm = await makeFirm();
  const client = await makeClient(firm, 'Семейство Тестово Заплати');
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const made = await partner.create('/v1/entities', {
    clientId: client.id,
    name: 'Тест Заплати ООД',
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

async function readRun(w: World): Promise<Run> {
  const list = must(await ask(w, `/payroll/months?entity=${w.company.id}`), 'payroll months');
  const [month] = (list.body as { items: { id: string }[] }).items;
  if (!month) throw new Error('no payroll month was opened');
  const view = must(await ask(w, `/payroll/runs/${month.id}/view`), 'payroll month');
  return (view.body as { run: Run }).run;
}

/** The codes of what stops the month: a failure names them. */
async function blockersOf(w: World): Promise<string[]> {
  const { id } = await readRun(w);
  const answer = must(await ask(w, `/payroll/runs/${id}/view`), 'payroll month');
  const view = answer.body as {
    missing: { code: string; blocking: boolean }[];
    findings: { code: string; severity: string; field?: string | null }[];
  };
  return [
    ...view.missing.filter((m) => m.blocking).map((m) => m.code),
    ...view.findings
      .filter((f) => f.severity === 'blocks_filing')
      .map((f) => `${f.code} ${f.field ?? ''}`.trim()),
  ];
}

const stateOf = async (w: World): Promise<string> => (await readRun(w)).status.key;
const grossOf = async (w: World): Promise<string | undefined> =>
  (await readRun(w)).data.computed?.totals.gross;

async function makeAnEmployer(page: Page, w: World): Promise<void> {
  await page.goto(`${APP_URL}/firm/clients/${w.client.id}/accounting?company=${w.company.id}`);
  await page.getByTestId('payroll-employer-edit').click(LOADED);
  await page.getByTestId('payroll-employer-has-yes').click();
  await page.getByTestId('payroll-employer-activity').fill('62');
  await page.getByTestId('payroll-employer-from').fill('1.1.2026');
  await page.getByTestId('payroll-employer-save').click();
  await expect(page.getByTestId('payroll-employer-facts')).toBeVisible(LOADED);
}

async function addAPerson(page: Page): Promise<void> {
  const number = synthetic.egn(new Date(Date.UTC(1990, 4, 9)), false);
  await page.getByTestId('payroll-person-add').click(LOADED);
  await page.getByTestId('payroll-person-firstName').fill('Тестова');
  await page.getByTestId('payroll-person-lastName').fill('Личност');
  await page.getByTestId('payroll-person-identifier').fill(number);
  await page.getByTestId('payroll-person-birthGroup-AFTER_1959').click();
  await checkA11y(page, 'firm payroll: person form');
  await page.getByTestId('payroll-person-save').click();
  await expect(page.getByTestId('payroll-contract-form')).toBeVisible(LOADED);
  expect(await page.content()).not.toContain(number);
}

/** The codes are of the 2026 rule pack: an employee in software (row 58 of the minimum income table, group 2). */
async function addTheContract(page: Page): Promise<void> {
  await page.getByTestId('payroll-contract-number').fill('1');
  await page.getByTestId('payroll-contract-startedOn').fill('1.1.2026');
  await page.getByTestId('payroll-contract-registerStartedOn').fill('1.1.2026');
  await page.getByTestId('payroll-contract-next').click();
  await page.getByTestId('payroll-contract-insuredKind').fill('01');
  await page.getByTestId('payroll-contract-floorRow').fill('58');
  await page.getByTestId('payroll-contract-professionGroup').fill('2');
  await page.getByTestId('payroll-contract-personActivity').fill('6201');
  await checkA11y(page, 'firm payroll: contract form');
  await page.getByTestId('payroll-contract-next').click();
  await page.getByTestId('payroll-contract-basicPay').fill('2000');
  await page.getByTestId('payroll-contract-next').click();
  await expect(page.getByTestId('payroll-person-masked')).toBeVisible(LOADED);
  await expect(page.getByTestId(/^payroll-contract-amend-/)).toBeVisible(LOADED);
}

async function openTheMonth(page: Page, w: World): Promise<void> {
  await page.getByTestId('payroll-open-month-field').fill('11.2026');
  await page.getByTestId('payroll-open-month-go').click();
  await expect(page.getByTestId('payroll-month-head')).toBeVisible(LOADED);
  expect(await stateOf(w)).toBe('open');
}

/** A wide screen adds a column and saves with Enter; a phone opens the form of the person. */
async function enterABonus(page: Page, w: World, desktop: boolean): Promise<void> {
  await page.getByTestId('sheet-tab-inputs').click();
  if (desktop) {
    await page.getByTestId('payroll-column-add').click(LOADED);
    await page.getByTestId('payroll-column-BONUS').click();
    const cell = page.getByTestId(/^payroll-input-item:BONUS-/);
    await cell.fill('100');
    await cell.press('Enter');
  } else {
    await page
      .getByTestId(/^payroll-input-open-/)
      .first()
      .click(LOADED);
    await page.getByTestId('payroll-form-add-item-BONUS').click();
    await page.getByTestId('payroll-form-item-BONUS').fill('100');
    await page.getByTestId('payroll-input-save').click();
  }
  const { id } = await readRun(w);
  await expect
    .poll(async () => JSON.stringify((await ask(w, `/payroll/runs/${id}/inputs`)).body), LOADED)
    .toContain('100.00');
  await checkA11y(page, 'firm payroll month: numbers');
}

async function compute(page: Page, w: World): Promise<void> {
  await page.getByTestId('sheet-tab-overview').click();
  await page.getByTestId('payroll-compute').click(LOADED);
  await expect(page.getByTestId('payroll-totals')).toBeVisible(COMPUTED);
  await expect.poll(() => grossOf(w), LOADED).toBe('2100.00');
  expect(await blockersOf(w)).toEqual([]);
  expect((await readRun(w)).data.computed?.blocked).toBe(false);
  await expect(page.getByTestId('payroll-no-blockers')).toBeVisible();
  await expect(page.getByTestId('payroll-not-submitted')).toBeVisible();
  await checkA11y(page, 'firm payroll month: overview');
}

async function readAPayslip(page: Page, desktop: boolean): Promise<void> {
  await page.getByTestId('sheet-tab-payslips').click();
  await expect(page.getByTestId(desktop ? 'payroll-sheet' : 'payroll-sheet-cards')).toBeVisible();
  await page
    .getByTestId(/^payroll-sheet-[0-9a-f]{8}-/)
    .first()
    .click();
  await expect(page.getByTestId('payroll-line-BONUS')).toContainText('100', LOADED);
  await expect(page.getByTestId('payroll-insurable-why')).toBeVisible();
  await expect(page.getByTestId('payroll-tax-line')).toBeVisible();
  await expect(page.getByTestId('payroll-slip-print')).toBeVisible();
  await checkA11y(page, 'firm payroll month: payslip');
}

async function readTheDeclarations(page: Page): Promise<void> {
  await page.getByTestId('sheet-tab-declarations').click();
  await expect(page.getByTestId('payroll-no-file')).toBeVisible(LOADED);
  const row = page.getByTestId(/^payroll-d1-[0-9a-f]{8}-/).first();
  await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await checkA11y(page, 'firm payroll month: declarations');
  await page.getByTestId('sheet-tab-payments').click();
  await expect(page.getByTestId('payroll-payment-social')).toBeVisible();
}

async function closeTheMonth(page: Page, w: World): Promise<void> {
  await page.getByTestId('sheet-tab-overview').click();
  await page.getByTestId('payroll-move-check').click();
  await expect.poll(() => stateOf(w), COMPUTED).toBe('checked');
  await page.getByTestId('payroll-move-close').click(LOADED);
  await expect.poll(() => stateOf(w), COMPUTED).toBe('closed');
  await page.getByTestId('sheet-tab-history').click();
  await expect(page.getByTestId('payroll-close-1')).toBeVisible(LOADED);
}

/** The page itself never scrolls sideways; a wide table scrolls in its own frame. */
async function noSideScroll(page: Page): Promise<void> {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
}

test('a payroll month from the employer to the close', async ({ page }, info) => {
  test.setTimeout(SLOW);
  const desktop = info.project.name === 'desktop';
  const w = await makeWorld();
  const probe = await ask(w, `/payroll/months?entity=${w.company.id}`);
  test.skip(probe.status === 404, flagOff('firm.payroll (accounting-service)'));
  await approvalOff(w);
  await pinFlags(page, { 'firm.accounting': true, 'firm.payroll': true });
  await uiSignIn(page, w.firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await test.step('say that the company is an employer', () => makeAnEmployer(page, w));
  await test.step('add a person', () => addAPerson(page));
  await test.step('add the contract in steps', () => addTheContract(page));
  await test.step('open the month', () => openTheMonth(page, w));
  await test.step('enter a bonus', () => enterABonus(page, w, desktop));
  await test.step('compute the month', () => compute(page, w));
  await test.step('read a payslip', () => readAPayslip(page, desktop));
  await test.step('read the declarations and payments', () => readTheDeclarations(page));
  await noSideScroll(page);
  await test.step('give for review and close', () => closeTheMonth(page, w));
  await test.step('the firm list shows the month as ready to file', async () => {
    await page.goto(`${APP_URL}/firm/payroll?month=${MONTH}`);
    await expect(page.getByTestId(`payroll-firm-row-${w.company.id}`)).toBeVisible(LOADED);
    await checkA11y(page, 'firm payroll month of all clients');
  });
});

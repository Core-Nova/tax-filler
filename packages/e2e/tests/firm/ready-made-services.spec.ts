import type { Page } from '@playwright/test';
import { expect, test } from '../base';

import { checkA11y } from '../a11y';
import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { pinFlags } from '../fixtures';
import { flagOff } from '../individual/flags';
import { type Finding, audit, reportFindings } from '../mobile-audit';
import { type FirmRecord, makeClient, readRecord } from './files-world';
import { api, uiSignIn } from './identity';
import { Caller, type Firm, SVC, makeFirm, must } from './world';

/**
 * TX16 and TX19 in a real browser, at desktop and phone size. A partner
 *
 *  1. looks at one ready-made service, adds it, and sees it marked as theirs;
 *  2. starts that one-off work for a company without writing to the client, then sends the job's document list once;
 *  3. makes the deadlines of the year and adds one that depends on a condition;
 *  4. takes a registration from the documents to the entry and creates a job that follows.
 *
 * Each test makes what it needs through the services' APIs, so they run in any order; the service is read after the
 * important steps. Synthetic data only. A part whose server flag is off in the stack skips itself and names the flag.
 */
const SLOW = 600_000;
const LOADED = { timeout: 30_000 };
const BFF = '/api/firm/v1';
const SERVICE = 'vat_registration';
/** The compliance calendar the test asks for; its rule pack is released, whatever the real year is. */
const YEAR = 2026;
const CLIENT_FLAGS = {
  'firm.workspace_frame': true,
  'firm.service_catalogue': true,
  'firm.registrations': true,
  'firm.deadline_generation': true,
};

interface World {
  firm: Firm;
  client: FirmRecord;
  company: FirmRecord;
}

const worlds = new Map<string, Promise<World>>();

async function makeWorld(): Promise<World> {
  const firm = await makeFirm();
  const client = await makeClient(firm, 'Семейство Тестови Услуги');
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const company = must(
    await partner.create('/v1/entities', {
      clientId: client.id,
      name: 'Тест Услуги ООД',
      entityKind: 'company',
      registerId: '100000058',
      yearEnd: '12-31',
    }),
    'company',
  ).body as FirmRecord;
  return { firm, client, company };
}

/** The firm, one client group and one company (an invented register number), made once per project and worker. */
function worldOf(project: string): Promise<World> {
  let made = worlds.get(project);
  if (!made) {
    made = makeWorld();
    worlds.set(project, made);
  }
  return made;
}

const tokenOf = (w: World): string => w.firm.members.partner.tokens.accessToken;

/** Whether the stack answers this address; 404 means that the flag of the feature is off. */
async function isOn(w: World, path: string): Promise<boolean> {
  return (await api(SVC.bff, tokenOf(w), 'GET', `${BFF}${path}`)).status !== 404;
}

async function open(page: Page, w: World, path: string): Promise<void> {
  await pinFlags(page, CLIENT_FLAGS);
  await uiSignIn(page, w.firm.members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  await page.goto(`${APP_URL}${path}`);
}

/** Axe on every size, and on the phone also sideways scroll, cut-off text and small tap targets. */
async function check(page: Page, screen: string): Promise<void> {
  await checkA11y(page, screen);
  if ((page.viewportSize()?.width ?? 0) >= 768) return;
  const findings: Finding[] = [await audit(page, screen)];
  reportFindings(findings, screen);
}

test('a ready-made service is looked at, added once and then marked as the firm’s', async ({
  page,
}, testInfo) => {
  test.setTimeout(SLOW);
  const w = await worldOf(testInfo.project.name);
  test.skip(!(await isOn(w, '/service-catalogue')), flagOff('firm.service_catalogue'));
  await open(page, w, '/firm/engagements?tab=services');
  await page.getByTestId('services-ready-made').click(LOADED);

  await page.getByTestId('cat-search').fill('ЗДДС');
  await page.getByTestId(`cat-open-${SERVICE}`).click(LOADED);
  await expect(page.getByTestId(`cat-preview-${SERVICE}`)).toContainText('1. ', LOADED);
  await check(page, 'firm-service-catalogue');

  // another test of this worker may have added it through the API already
  if ((await page.getByTestId(`cat-owned-${SERVICE}`).count()) === 0) {
    await page.getByTestId(`cat-choose-${SERVICE}`).click();
    await page.getByTestId('cat-add').click();
    await expect(page.getByTestId('cat-result')).toBeVisible(LOADED);
  }
  await expect(page.getByTestId(`cat-owned-${SERVICE}`)).toBeVisible(LOADED);
  await expect(page.getByTestId(`cat-choose-${SERVICE}`)).toHaveCount(0);
  const services = must(await api(SVC.bff, tokenOf(w), 'GET', `${BFF}/services`), 'services');
  const keys = (services.body as { items: FirmRecord[] }).items.map((s) => s.data['key']);
  expect(keys.filter((key) => key === SERVICE)).toHaveLength(1);
});

test('one-off work starts without a word to the client, and its document list goes out once', async ({
  page,
}, testInfo) => {
  test.setTimeout(SLOW);
  const w = await worldOf(testInfo.project.name);
  test.skip(!(await isOn(w, '/service-catalogue')), flagOff('firm.service_catalogue'));
  must(
    await api(SVC.bff, tokenOf(w), 'POST', `${BFF}/service-catalogue/add`, {
      keys: [SERVICE],
      language: 'bg',
    }),
    'add the service',
  );
  const target = `client=${w.client.id}&entity=${w.company.id}&service=${SERVICE}`;
  await open(page, w, `/firm/start-work?${target}`);
  await expect(page.getByTestId('start-documents')).toBeVisible(LOADED);
  await expect(page.getByTestId('start-send-warning')).toHaveCount(0);
  await page.getByTestId('start-send-now').click();
  await expect(page.getByTestId('start-send-warning')).toBeVisible();
  await page.getByTestId('start-send-later').click();
  await check(page, 'firm-start-work');
  await page.getByTestId('start-submit').click();
  await page.getByTestId('start-open-job').click(LOADED);

  await expect(page.getByTestId('doclist-warning')).toBeVisible(LOADED);
  await page.getByTestId('doclist-send').click();
  await expect(page.getByTestId('doclist-sent')).toBeVisible(LOADED);
  await expect(page.getByTestId('doclist-send')).toBeDisabled();
  await check(page, 'firm-job-document-list');
  const sent = must(
    await api(SVC.bff, tokenOf(w), 'GET', `${BFF}/requests?client=${w.client.id}`),
    'requests',
  );
  expect((sent.body as { items: FirmRecord[] }).items).toHaveLength(1);
});

test('a deadline that depends on a condition is explained and added by the person', async ({
  page,
}, testInfo) => {
  test.setTimeout(SLOW);
  const w = await worldOf(testInfo.project.name);
  const work = new Caller(SVC.work, tokenOf(w));
  must(
    await work.create('/v1/jobs', {
      title: 'Месечно ДДС',
      clientId: w.client.id,
      entityId: w.company.id,
      serviceKey: 'vat_monthly',
      period: `${String(YEAR)}-01`,
    }),
    'job',
  );
  const probe = await api(
    SVC.bff,
    tokenOf(w),
    'POST',
    `${BFF}/deadlines/generate?year=${String(YEAR)}`,
  );
  test.skip(probe.status === 404, flagOff('firm.deadline_generation'));
  must(probe, 'generate');

  await open(page, w, '/firm/penalties');
  await page.getByTestId(`pen-year-${String(YEAR)}`).click(LOADED);
  await page.getByTestId('cond-run').click();
  await expect(page.getByTestId('cond-result')).toBeVisible(LOADED);
  const id = `${w.company.id}|cash_declaration_quarterly`;
  const entry = page.getByTestId(`cond-${id}`);
  await expect(entry).toContainText('Тест Услуги ООД', LOADED);
  await expect(entry).not.toContainText('cash_');
  await check(page, 'firm-conditional-deadlines');
  // "does not apply" is kept: the next run lists it apart, and it can be taken back (TX31)
  await page.getByTestId(`cond-hide-${id}`).click();
  await expect(entry).toHaveCount(0, LOADED);
  await page.getByTestId('cond-run').click();
  await page.getByTestId('cond-show-hidden').click(LOADED);
  await expect(entry).toHaveCount(0);
  await check(page, 'firm-deadlines-not-applicable');
  await page.getByTestId(`cond-back-${id}`).click();
  await expect(entry).toBeVisible(LOADED);
  await expect(page.getByTestId(`cond-add-${id}`)).toBeDisabled();
  await page.locator(`[data-testid^="cond-period-${id}-"]`).first().click();
  await page.getByTestId(`cond-add-${id}`).click();
  await expect(page.getByTestId('cond-added')).toBeVisible(LOADED);
  const deadlines = must(
    await api(SVC.bff, tokenOf(w), 'GET', `${BFF}/deadlines?client=${w.client.id}&limit=100`),
    'deadlines',
  );
  const made = (deadlines.body as { items: FirmRecord[] }).items.filter(
    (d) => d.data['ruleKey'] === 'cash_declaration_quarterly',
  );
  expect(made).toHaveLength(1);
});

test('a registration goes from the documents to the entry and the work after it', async ({
  page,
}, testInfo) => {
  test.setTimeout(SLOW);
  const w = await worldOf(testInfo.project.name);
  test.skip(!(await isOn(w, '/registration-types')), flagOff('firm.registrations'));
  await open(page, w, `/firm/clients/${w.client.id}/work`);
  await page.getByTestId('regs-new').click(LOADED);
  await page.getByTestId('regs-new-kind-manager_change').click();
  await expect(page.getByTestId('regs-kind-fee-verify')).toBeVisible();
  await page.getByTestId(`regs-new-entity-${w.company.id}`).click(LOADED);
  await check(page, 'firm-registration-form');
  await page.getByTestId('regs-create').click();
  const openRow = page.locator('[data-testid^="registrations-open-"]').first();
  const rowId = await openRow.getAttribute('data-testid', LOADED);
  const caseId = (rowId ?? '').replace('registrations-open-', '');
  await openRow.click();

  await page.getByTestId('regs-doc-toggle-0').click(LOADED);
  await expect(page.getByTestId('regs-documents')).toContainText('1 от', LOADED);
  await check(page, 'firm-registration');
  await page.getByTestId('regs-move-sign').click();
  await page.getByTestId('regs-move-confirm').click();
  await page.getByTestId('regs-move-file').click(LOADED);
  await page.getByTestId('regs-move-confirm').click();
  await expect(page.getByTestId('regs-move-form-file')).toContainText('Попълни това поле');
  await page.getByTestId('regs-input-incomingNumber').fill('ТЕСТ-0001');
  await page.getByTestId('regs-move-confirm').click();
  await page.getByTestId('regs-move-enter').click(LOADED);
  await page.getByTestId('regs-move-confirm').click();
  await page.locator('[data-testid^="regs-follow-pick-"]').first().click(LOADED);
  await page.getByTestId('regs-follow-make').click();
  await expect(page.locator('[data-testid^="regs-follow-open-"]')).toHaveCount(1, LOADED);

  const stored = await readRecord(w.firm, 'registrations', caseId);
  expect(stored.data['incomingNumber']).toBe('ТЕСТ-0001');
  expect(stored.data['followUps']).toHaveLength(1);
});

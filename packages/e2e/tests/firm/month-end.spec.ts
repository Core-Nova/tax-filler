/* eslint-disable @typescript-eslint/no-explicit-any -- the services' JSON bodies are read field by field in the journey */
import { type BrowserContext, type Page, expect, test } from '@playwright/test';

import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { type Account, IDENTITY, api, uiSignIn } from './identity';
import {
  COMPANIES,
  type Firm,
  type Practice,
  SECRETS,
  SVC,
  Caller,
  documentRequest,
  fileJob,
  inboundMail,
  invoiceAndPay,
  itemsOf,
  makeAbsence,
  makeFirm,
  makePractice,
  must,
  receiveItem,
  sendToReview,
  signProposal,
  timesheet,
  paymentNotice,
} from './world';

/**
 * AF30, the firm check: a firm with four members (one away, with cover) and a client group with a person and five
 * companies, taken through a month. Synthetic data only. The data is made through the services' own APIs with the
 * members' tokens; the screens are then read in a real browser at phone and desktop size.
 */
interface World {
  firm: Firm;
  practice?: Practice;
  jobs: any[];
  filed?: any;
  review?: any;
  request?: any;
  triage?: any;
  invoice?: any;
  unpaid?: any;
}

const worlds = new Map<string, World>();
const SLOW = 600_000;

/** What a partner sees on the More tab; each opens `/firm/<key>`. */
const MORE_SCREENS = [
  'pipelines',
  'reports',
  'team',
  'engagements',
  'registers',
  'documents',
  'aml',
  'intake',
  'billing',
  'time',
  'nra',
  'templates',
  'penalties',
  'notifications',
  'access-log',
];

const signInMember = (page: Page, account: Account) =>
  uiSignIn(page, account, LOGIN_START_URL, APP_ORIGIN_RE);

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(1);
}

test.describe.configure({ mode: 'serial' });

// eslint-disable-next-line max-lines-per-function -- one describe holds the steps of the month in order
test.describe('firm month end to end', () => {
  let w: World;
  test.beforeEach(({ browserName: _browser }, info) => {
    w = worlds.get(info.project.name) ?? ({ jobs: [] } as unknown as World);
    worlds.set(info.project.name, w);
  });

  test('1 the firm, four members, one away with cover', async () => {
    test.setTimeout(SLOW);
    w.firm = await makeFirm();
    const absence = await makeAbsence(w.firm);
    const partner = new Caller(IDENTITY, w.firm.members.partner.tokens.accessToken);
    const members = must(await partner.get('/v1/members'), 'members').body;
    expect(itemsOf(members)).toHaveLength(4);
    const roles = itemsOf(members).map((m) => m.data.roles.join());
    expect(roles.sort()).toEqual(['accountant', 'accountant', 'assistant', 'partner']);
    expect(absence.data.coverMembershipId).toBe(w.firm.members.accountantA.membershipId);
  });

  test('2 client group with a person and five companies; engagements and jobs from a signed proposal', async () => {
    test.setTimeout(SLOW);
    w.practice = await makePractice(w.firm);
    expect(w.practice.companies).toHaveLength(5);
    expect(w.practice.person.data.entityKind).toBe('person');
    w.jobs = await signProposal(w.firm, w.practice);
    expect(w.jobs).toHaveLength(5);
    const names = new Set(w.jobs.map((j) => j.data.entityId));
    expect(names.size).toBe(5);
    expect(w.jobs.every((j) => j.status.key === 'waiting')).toBe(true);
    expect(COMPANIES).toHaveLength(5);
  });

  test('3 document request: the firm records what arrived', async () => {
    test.setTimeout(SLOW);
    const created = await documentRequest(w.firm, w.practice!, w.jobs[1]);
    const done = await receiveItem(w.firm, created);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const items = done.body.data.items as { received?: boolean }[];
    expect(items.filter((i) => i.received)).toHaveLength(1);
    w.request = done.body;
  });

  test.fixme('3b document request answered through the portal by a contact', () => {
    // identity-service issues no token with `ws` and `ws_roles: [contact]` for a portal contact (the account of a
    // joined portal access), so the BFF portal gate answers 404 and the contact cannot upload (BFF SKILL, "Gate").
  });

  test('4 inbound e-mail through the signed webhook is triaged and filed', async () => {
    test.setTimeout(SLOW);
    const { item } = await inboundMail(w.firm, w.practice!);
    expect(item.status.key).toBe('assigned');
    expect(item.data.clientId).toBe(w.practice!.client.id);
    expect(item.data.assigneeId).toBe(w.firm.members.accountantA.userId);
    w.triage = item;
  });

  test('5 a job through review (reviewer is not the preparer) to filing with an NRA number', async () => {
    test.setTimeout(SLOW);
    w.filed = await fileJob(w.firm, w.jobs[0], 'NRA-2026-000123');
    expect(w.filed.status.key).toBe('filed');
    expect(w.filed.data.nraNumber).toBe('NRA-2026-000123');
    w.review = await sendToReview(w.firm, w.jobs[2]);
    expect(w.review.status.key).toBe('review');
  });

  test('6 timesheet submitted and approved by someone else', async () => {
    test.setTimeout(SLOW);
    const { sheet } = await timesheet(w.firm, w.jobs[0]);
    expect(sheet.status.key).toBe('approved');
    expect(sheet.data.totalMinutes).toBe(135);
  });

  test('7 invoice issued and paid (recorded by the firm)', async () => {
    test.setTimeout(SLOW);
    const paid = await invoiceAndPay(
      w.firm,
      w.practice!,
      [w.jobs[0].data.engagementId],
      w.jobs[0].id,
    );
    expect(paid.invoice.status.key).toBe('paid');
    expect(paid.issued.data.number).toMatch(/^[0-9]{10}$/);
    w.invoice = paid.invoice;
  });

  test.fixme('7b invoice paid by the contact through the fake provider (checkout, signed notice)', () => {
    // Needs the contact's portal token (same gap as 3b): billing's portal checkout answers 404 for a token without
    // `ws`. The signed notice itself is built by `paymentNotice` in world.ts and is ready for when it can run.
    void paymentNotice;
    void SECRETS;
  });

  test('8 Today and reports show the expected counts', async ({ browser, page }) => {
    test.setTimeout(SLOW);
    const { accountantA, partner } = w.firm.members;
    await signInMember(page, accountantA.account);
    await page.goto(`${APP_URL}/firm`);
    await expect(page.getByTestId('today-list')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('count-my-work-triage')).toHaveText('1', { timeout: 30_000 });
    await expect(page.getByTestId('today-time')).toContainText('2.25');

    const ctx: BrowserContext = await browser.newContext({
      viewport: page.viewportSize(),
      locale: 'bg-BG',
    });
    const boss = await ctx.newPage();
    await signInMember(boss, partner.account);
    await boss.goto(`${APP_URL}/firm`);
    await expect(boss.getByTestId('count-waiting-for-review-jobs')).toHaveText('1', {
      timeout: 30_000,
    });
    await expect(boss.getByTestId('count-invoices-unpaid')).toHaveText('0');
    // the revenue report (its screen is checked in 8b): one invoice issued and paid
    const rep = await api(
      SVC.bff,
      partner.tokens.accessToken,
      'GET',
      '/api/firm/v1/reports/revenue',
    );
    expect(rep.status).toBe(200);
    const row = rep.body.sections.find((x: { key: string }) => x.key === 'rows').items[0];
    expect([row.invoicesIssued, row.invoicesPaid, row.paid.amount]).toEqual([1, 1, '72.00']);
    const wip = await api(SVC.bff, partner.tokens.accessToken, 'GET', '/api/firm/v1/reports/wip');
    expect(wip.body.sections.find((x: { key: string }) => x.key === 'rows').items[0].openJobs).toBe(
      4,
    );
    await ctx.close();
  });

  test('8b the Reports screen shows the revenue report', async ({ page }) => {
    test.setTimeout(SLOW);
    // routes hidden from the tab bar must open by address, after a reload, and stay on the address
    await signInMember(page, w.firm.members.partner.account);
    await page.goto(`${APP_URL}/firm/reports`);
    await expect(page.getByTestId('report-controls')).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/firm\/reports$/);
    await expect(page.getByTestId('report-forbidden')).toHaveCount(0);
    await page.getByTestId('report-pick-revenue').click();
    await expect(page.getByTestId('report-row-0')).toContainText('72', { timeout: 30_000 });
    await page.reload();
    await expect(page.getByTestId('report-controls')).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/firm\/reports$/);
  });

  test('8c every screen of the More tab opens from its button and stays open', async ({ page }) => {
    test.setTimeout(SLOW);
    await signInMember(page, w.firm.members.partner.account);
    await page.goto(`${APP_URL}/firm/more`);
    for (const key of MORE_SCREENS) {
      await test.step(key, async () => {
        await page.getByTestId(`more-${key}`).click();
        await expect(page).toHaveURL(new RegExp(`/firm/${key}$`), { timeout: 30_000 });
        await page.waitForTimeout(1_000); // a bounce happens on focus; the event stream keeps the network busy
        await expect(page).toHaveURL(new RegExp(`/firm/${key}$`));
        await noSideScroll(page);
        await page.goto(`${APP_URL}/firm/more`);
      });
    }
  });

  test('9 phone size: Today and Inbox fit the screen', async ({ page }) => {
    test.setTimeout(SLOW);
    await signInMember(page, w.firm.members.accountantA.account);
    await page.goto(`${APP_URL}/firm`);
    await expect(page.getByTestId('today-list')).toBeVisible({ timeout: 30_000 });
    await noSideScroll(page);
    await page.goto(`${APP_URL}/firm/inbox`);
    await expect(page.getByTestId('inbox-items')).toBeVisible({ timeout: 30_000 });
    await noSideScroll(page);
  });

  test.fixme('9b phone size: the portal', () => {
    // Same gap as 3b: no portal contact can sign in with a firm token, so /portal cannot be opened for a check.
  });

  test('10 nothing sent to the bff without the member (api sanity)', async () => {
    const res = await api(SVC.bff, 'x', 'GET', '/api/firm/v1/today');
    expect(res.status).toBe(401);
  });
});

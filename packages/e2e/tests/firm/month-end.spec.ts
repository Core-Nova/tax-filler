import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '../base';

import { APP_ORIGIN_RE, APP_URL, LOGIN_START_URL } from '../env';
import { type Account, IDENTITY, api, uiSignIn } from './identity';
import {
  COMPANIES,
  RECIPIENT,
  type Firm,
  type Practice,
  SVC,
  Caller,
  answerThroughPortal,
  documentRequest,
  fileJob,
  inboundMail,
  inviteOwnerToPortal,
  invoiceAndPartPay,
  itemsOf,
  makeAbsence,
  makeFirm,
  makePractice,
  must,
  payOnline,
  receiveItem,
  sendToReview,
  signProposal,
  timesheet,
} from './world';

/**
 * AF30, the firm check: a firm with four members (one away, with cover) and a client group with a person and five
 * companies, taken through a month. Synthetic data only. The data is made through the services' own APIs with the
 * members' tokens; the screens are then read in a real browser at phone and desktop size.
 */
interface Doc {
  id: string;
  status: { key: string };
  data: Record<string, unknown>;
}

interface ReportRow {
  invoicesIssued: number;
  invoicesPaid: number;
  openJobs: number;
  paid: { amount: string };
}

interface Report {
  sections: { key: string; items: ReportRow[] }[];
}

interface World {
  firm: Firm;
  practice?: Practice;
  jobs: Doc[];
  filed?: Doc;
  review?: Doc;
  request?: Doc;
  triage?: Doc;
  invoice?: Doc;
}

/** The services answer with JSON bodies the helpers type loosely: the steps below name the shape they read. */
const reportRows = (body: unknown): ReportRow[] =>
  (body as Report | undefined)?.sections.find((x) => x.key === 'rows')?.items ?? [];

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

/** Waits until the revenue report holds the paid invoice (facts arrive by events, amounts from billing). */
async function expectRevenueReady(token: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const rep = await api(SVC.bff, token, 'GET', '/api/firm/v1/reports/revenue');
        const row = reportRows(rep.body)[0];
        return row ? [row.invoicesIssued, row.invoicesPaid, row.paid.amount] : null;
      },
      { timeout: 60_000, intervals: [500, 1_000, 2_000] },
    )
    .toEqual([1, 1, '72.00']);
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
    const roles = itemsOf(members).map((m) => (m.data.roles as string[]).join());
    expect(roles.sort()).toEqual(['accountant', 'accountant', 'assistant', 'partner']);
    expect(absence.data.coverMembershipId).toBe(w.firm.members.accountantA.membershipId);
  });

  test('2 client group with a person and five companies; engagements and jobs from a signed proposal', async () => {
    test.setTimeout(SLOW);
    w.practice = await makePractice(w.firm);
    expect(w.practice.companies).toHaveLength(5);
    expect(w.practice.person.data.entityKind).toBe('person');
    w.jobs = (await signProposal(w.firm, w.practice)) as Doc[];
    expect(w.jobs).toHaveLength(5);
    const names = new Set(w.jobs.map((j) => j.data.entityId));
    expect(names.size).toBe(5);
    expect(w.jobs.every((j) => j.status.key === 'waiting')).toBe(true);
    expect(COMPANIES).toHaveLength(5);
  });

  test('3 document request: the firm records what arrived', async () => {
    test.setTimeout(SLOW);
    const created = (await documentRequest(w.firm, w.practice!, w.jobs[1])) as Doc;
    const done = await receiveItem(w.firm, created);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const body = done.body as Doc;
    const items = body.data.items as { received?: boolean }[];
    expect(items.filter((i) => i.received)).toHaveLength(1);
    w.request = body;
  });

  test('3b document request answered through the portal by a contact', async () => {
    test.setTimeout(SLOW);
    const answered = await answerThroughPortal(w.firm, w.practice!, w.request);
    expect(answered.file.data.source).toBe('portal');
    expect(answered.request.status.key).toBe('complete');
  });

  test('3c the token of a portal contact opens the portal and nothing of the firm', async () => {
    const { accessToken } = w.practice!.contact.tokens;
    expect((await api(SVC.bff, accessToken, 'GET', '/api/portal/v1/home')).status).toBe(200);
    for (const [base, url] of [
      [SVC.bff, '/api/firm/v1/today'],
      [IDENTITY, '/v1/members'],
      [SVC.practice, '/v1/clients'],
      [SVC.work, '/v1/requests'],
      [SVC.billing, '/v1/invoices'],
    ] as const) {
      const res = await api(base, accessToken, 'GET', url);
      expect(res.status, `${base}${url}`).toBe(404);
    }
  });

  test('3d the mailed link joins the portal in the browser, and the switcher goes back and forth', async ({
    page,
  }) => {
    test.setTimeout(SLOW);
    const { account, ownFirmId, code } = await inviteOwnerToPortal(w.firm, w.practice!);
    await signInMember(page, account);
    await page.goto(`${APP_URL}/portal/invitations/accept?code=${code}`);
    await expect(page).toHaveURL(/\/join-portal/, { timeout: 30_000 });
    await page.getByTestId('join-portal-submit').click();
    // their own firm is the active one, so the page offers to switch
    await page.getByTestId('join-portal-switch').click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/portal$/, { timeout: 30_000 });
    await expect(page.getByTestId('home-list')).toBeVisible({ timeout: 30_000 });

    await page.goto(`${APP_URL}/portal/account`);
    await page.getByTestId(`workspace-open-${ownFirmId}`).click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/firm$/, { timeout: 30_000 });
    await expect(page.getByTestId('today-list')).toBeVisible({ timeout: 30_000 });

    await page.goto(`${APP_URL}/firm/more`);
    await page.getByTestId(`workspace-open-${w.firm.firmId}`).click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/portal$/, { timeout: 30_000 });
  });

  test('4 inbound e-mail through the signed webhook is triaged and filed', async () => {
    test.setTimeout(SLOW);
    const { item } = (await inboundMail(w.firm, w.practice!)) as { item: Doc };
    expect(item.status.key).toBe('assigned');
    expect(item.data.clientId).toBe(w.practice!.client.id);
    expect(item.data.assigneeId).toBe(w.firm.members.accountantA.userId);
    w.triage = item;
  });

  test('5 a job through review (reviewer is not the preparer) to filing with an NRA number', async () => {
    test.setTimeout(SLOW);
    const filed = (await fileJob(w.firm, w.jobs[0], 'NRA-2026-000123')) as Doc;
    expect(filed.status.key).toBe('filed');
    expect(filed.data.nraNumber).toBe('NRA-2026-000123');
    const review = (await sendToReview(w.firm, w.jobs[2])) as Doc;
    expect(review.status.key).toBe('review');
    w.filed = filed;
    w.review = review;
  });

  test('6 timesheet submitted and approved by someone else', async () => {
    test.setTimeout(SLOW);
    const { sheet } = (await timesheet(w.firm, w.jobs[0])) as { sheet: Doc };
    expect(sheet.status.key).toBe('approved');
    expect(sheet.data.totalMinutes).toBe(135);
  });

  test('7 invoice issued, a first part paid by bank transfer (recorded by the firm)', async () => {
    test.setTimeout(SLOW);
    const job = w.jobs[0] as Doc;
    const paid = (await invoiceAndPartPay(
      w.firm,
      w.practice!,
      [job.data.engagementId as string],
      job.id,
    )) as {
      invoice: Doc;
      issued: Doc;
    };
    expect(paid.invoice.status.key).toBe('partial');
    expect(paid.issued.data.number).toMatch(/^[0-9]{10}$/);
    w.invoice = paid.invoice;
  });

  test('7b the rest paid by the contact through the fake provider (checkout, signed notice)', async () => {
    test.setTimeout(SLOW);
    const paid = (await payOnline(w.practice!, (w.invoice as Doc).id)) as Doc;
    expect(paid.status.key).toBe('paid');
    w.invoice = paid;
  });

  test('8 Today and reports show the expected counts', async ({ browser, page }) => {
    test.setTimeout(SLOW);
    const { accountantA, partner } = w.firm.members;
    await signInMember(page, accountantA.account);
    await page.goto(`${APP_URL}/firm`);
    await expect(page.getByTestId('today-list')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('count-my-work-triage')).toHaveText('1', { timeout: 30_000 });
    // the hours reach the read models by events a moment after the timesheet (step 6) and the page does not
    // refetch by itself: reload until they are in
    await expect(async () => {
      await page.reload();
      await expect(page.getByTestId('today-time')).toContainText('2.25', { timeout: 5_000 });
    }).toPass({ timeout: 60_000 });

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
    await expectRevenueReady(partner.tokens.accessToken);
    const wip = await api(SVC.bff, partner.tokens.accessToken, 'GET', '/api/firm/v1/reports/wip');
    expect(reportRows(wip.body)[0]?.openJobs).toBe(4);
    await ctx.close();
  });

  test('8b the Reports screen shows the revenue report', async ({ page }, testInfo) => {
    test.setTimeout(SLOW);
    // routes hidden from the tab bar must open by address, after a reload, and stay on the address
    // the report reads invoice facts projected from events and totals from billing: wait until the API has them,
    // else the screen may be read first and show no row
    await expectRevenueReady(w.firm.members.partner.tokens.accessToken);
    await signInMember(page, w.firm.members.partner.account);
    await page.goto(`${APP_URL}/firm/reports`);
    if (testInfo.project.name !== 'desktop') {
      // a phone: reports is a web screen (ADR 0001), so the address shows the "open on a computer" note and no
      // controls; the revenue figures are checked on the desktop project and through the API in step 8
      await expect(page.getByTestId('web-only-note')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('report-controls')).toHaveCount(0);
      await expect(page).toHaveURL(/\/firm\/reports$/);
      await page.reload();
      await expect(page.getByTestId('web-only-note')).toBeVisible({ timeout: 30_000 });
      await expect(page).toHaveURL(/\/firm\/reports$/);
      return;
    }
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
        await expect(page).toHaveURL(new RegExp(`/firm/${key}(/[a-z-]+)?$`), { timeout: 30_000 });
        // test-quality: allow-sleep a bounce on focus would show late; the absence of a redirect needs a real-time pause
        await page.waitForTimeout(1_000); // a bounce happens on focus; the event stream keeps the network busy
        await expect(page).toHaveURL(new RegExp(`/firm/${key}(/[a-z-]+)?$`));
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

  test('9b phone size: the portal', async ({ page }) => {
    test.setTimeout(SLOW);
    await signInMember(page, w.practice!.contact.account);
    await page.goto(APP_URL);
    await expect(page).toHaveURL(/\/portal$/, { timeout: 30_000 });
    for (const [path, list] of [
      ['', 'home-list'],
      ['/invoices', 'invoices-list'],
      ['/messages', 'messages-list'],
      ['/documents', 'documents-list'],
    ] as const) {
      await page.goto(`${APP_URL}/portal${path}`);
      await expect(page.getByTestId(list)).toBeVisible({ timeout: 30_000 });
      await noSideScroll(page);
    }
  });

  test('9c an invoice issued on screen and credited in part', async ({ page }) => {
    test.setTimeout(SLOW);
    const { partner } = w.firm.members;
    const boss = new Caller(SVC.billing, partner.tokens.accessToken);
    const practice = w.practice as Practice;
    const created = await boss.create('/v1/invoices', {
      clientId: (practice.client as Doc).id,
      period: '2026-11',
      lines: [{ description: 'Консултация', quantity: '1', unitPrice: '100.00', vatRate: '20' }],
    });
    expect(created.status).toBe(201);
    const draft = created.body as Doc;
    await signInMember(page, partner.account);
    await page.goto(`${APP_URL}/firm/billing/invoices`);
    const loaded = { timeout: 30_000 };
    await page.getByTestId(`issue-toggle-${draft.id}`).click(loaded);
    for (const [field, value] of Object.entries(RECIPIENT)) {
      await page.getByTestId(`issue-${draft.id}-${field}`).fill(value);
    }
    await page.getByTestId(`issue-date-${draft.id}`).fill('2026-11-30');
    await page.getByTestId(`issue-save-${draft.id}`).click();
    await page.getByTestId(`credit-toggle-${draft.id}`).click(loaded);
    await expect(page.getByTestId(`creditable-${draft.id}`)).toContainText('120.00');
    await page.getByTestId(`credit-mode-${draft.id}-amount`).click();
    await page.getByTestId(`credit-amount-${draft.id}`).fill('30');
    await page.getByTestId(`credit-reason-${draft.id}`).fill('Отстъпка');
    await noSideScroll(page);
    await page.getByTestId(`credit-save-${draft.id}`).click();
    await page.getByTestId(`credit-confirm-${draft.id}`).click();
    await expect(page.getByTestId(`invoices-${draft.id}`)).toContainText('90.00', loaded);
    const after = (await boss.get(`/v1/invoices/${draft.id}`)).body as Doc;
    expect(after.data.creditNoteIds).toHaveLength(1);
  });

  test('10 nothing sent to the bff without the member (api sanity)', async () => {
    const res = await api(SVC.bff, 'x', 'GET', '/api/firm/v1/today');
    expect(res.status).toBe(401);
  });
});

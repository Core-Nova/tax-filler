import type { Browser, BrowserContext, Page } from '@playwright/test';

import { bffCall } from '../bffcall';
import { APP_URL, IS_CLUSTER } from '../env';
import { BFF, expect, registerUser, signIn, test } from '../fixtures';
import { languageSwitch } from '../i18n';
import {
  currentHelpRule,
  switchHelp,
  unpublish,
  unpublishSlug,
  waitForHelp,
  writeAndPublish,
  writeHelpRule,
} from './help-support';
import { callAdmin, openSection, staffSession } from './staff';

/**
 * OP08: help articles and the support inbox behind the flag `support.help_center`. Desktop project only (`@admin`, see
 * playwright.config.ts). Needs the dev stack with admin-service, the BFF and the admin app on :8088, and the dev staff
 * accounts (README, "Admin panel journeys"). Each test makes its own taxpayer; staff sign in with a second factor
 * (`staffSession`). The `page` of each test is a signed-in taxpayer (fixtures.ts). The flag is global, so the tests run one
 * after the other, and its rule is written back afterwards (afterAll, through the admin API, also after a timeout).
 * Texts are synthetic and carry a per-run number so a rerun finds only its own rows.
 */
const run = Math.random().toString(36).slice(2, 10);
const SLUG = `e2e-help-${run}`;
const TITLE_BG = `Примерна статия ${run}`;
const TITLE_EN = `Sample article ${run}`;
const FIRST_PARAGRAPH = `Първи абзац ${run}`;
const SECOND_PARAGRAPH = `Втори абзац ${run}`;
const REQUEST_TEXT = `Synthetic request ${run}: the upload button does nothing`;
const REPLY_TEXT = `Synthetic answer ${run}: try another browser tab`;

type Session = { context: BrowserContext; page: Page };
type Staff = { admin: Page; support: Page };
type Api = Parameters<typeof registerUser>[0];

test.describe('help center', { tag: '@admin' }, () => {
  // 'default' keeps the tests in one worker, in order (the flag is global, also against fullyParallel), but unlike
  // 'serial' a failed or timed-out test does not skip the next ones: each sets the flag itself and has its own taxpayer
  test.describe.configure({ mode: 'default' });

  let admin: Session | undefined;
  let support: Session | undefined;
  let original: Awaited<ReturnType<typeof currentHelpRule>> | undefined;

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    test.setTimeout(240_000); // each second factor may wait for the next 30-second step
    admin = await staffSession(browser, 'ADMIN');
    support = await staffSession(browser, 'SUPPORT');
    original = await currentHelpRule(admin.page);
  });

  test.afterAll(async () => {
    try {
      if (admin) await unpublishSlug(admin.page, SLUG);
    } finally {
      try {
        if (admin && original) await writeHelpRule(admin.page, original);
      } finally {
        await support?.context.close();
        await admin?.context.close();
      }
    }
  });

  test('an admin publishes an article and the taxpayer reads it in their language', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await publishAndRead(admin!.page, page);
  });

  test('a taxpayer asks, support answers and closes, the taxpayer reads the answer, another taxpayer sees nothing', async ({
    page,
    request,
    browser,
  }) => {
    test.setTimeout(300_000);
    const requestId = await askAndAnswer({ admin: admin!.page, support: support!.page }, page);
    await expectNothingOfOthers(browser, request, requestId);
  });

  test('with the flag off the Help entry is gone and the routes answer 404', async ({ page }) => {
    test.setTimeout(300_000);
    await helpOff({ admin: admin!.page, support: support!.page }, page);
  });
});

/** Admin: switch on, write and publish a Bulgarian and an English article. Taxpayer: finds and opens the one in their language. */
async function publishAndRead(adminPage: Page, taxpayer: Page): Promise<void> {
  await switchHelp(adminPage, true);
  await waitForHelp(taxpayer, true);
  try {
    await writeAndPublish(adminPage, {
      slug: SLUG,
      language: 'Bulgarian',
      title: TITLE_BG,
      body: `${FIRST_PARAGRAPH}\n\n${SECOND_PARAGRAPH}`,
    });
    await writeAndPublish(adminPage, {
      slug: SLUG,
      language: 'English',
      title: TITLE_EN,
      body: `English paragraph ${run}`,
    });
    await readInBulgarian(taxpayer);
    await readInEnglish(taxpayer);
  } finally {
    await unpublish(adminPage, TITLE_BG);
    await unpublish(adminPage, TITLE_EN);
  }
}

/** Bulgarian is the app's language on a fresh start: the Bulgarian article only, and its paragraphs. */
async function readInBulgarian(taxpayer: Page): Promise<void> {
  await taxpayer.goto('/');
  await taxpayer.getByTestId('open-account').click();
  await taxpayer.getByTestId('open-help').click();
  await expect(taxpayer.getByTestId('help-title')).toBeVisible();
  await expect(taxpayer.getByTestId(`help-article-${SLUG}`)).toContainText(TITLE_BG);
  await expect(taxpayer.getByText(TITLE_EN)).toHaveCount(0);
  await taxpayer.getByTestId(`help-article-${SLUG}`).click();
  await expect(taxpayer.getByTestId('article-title')).toHaveText(TITLE_BG);
  await expect(taxpayer.getByTestId('article-paragraph')).toHaveText([
    FIRST_PARAGRAPH,
    SECOND_PARAGRAPH,
  ]);
}

/** The screens of the earlier steps stay mounted but hidden under the visible one, with the same test ids. */
function shown(page: Page, id: string) {
  return page.locator(`[data-testid="${id}"]:visible`);
}

/** The language is kept in memory only: switch it on the start screen, then go in again by the links. */
async function readInEnglish(taxpayer: Page): Promise<void> {
  await shown(taxpayer, 'article-back').click();
  await shown(taxpayer, 'help-back').click();
  await shown(taxpayer, 'account-home').click();
  await languageSwitch(taxpayer).click();
  await shown(taxpayer, 'open-account').click();
  await shown(taxpayer, 'open-help').click();
  await expect(shown(taxpayer, `help-article-${SLUG}`)).toContainText(TITLE_EN);
  await expect(taxpayer.getByText(TITLE_BG)).toHaveCount(0);
}

/** The taxpayer sends a request, support answers and closes it, the taxpayer reads the answer. Returns the request id. */
async function askAndAnswer(staff: Staff, taxpayer: Page): Promise<string> {
  await switchHelp(staff.admin, true);
  await waitForHelp(taxpayer, true);
  await taxpayer.goto('/support');
  await taxpayer.getByTestId('support-category-documents').click();
  await taxpayer.getByTestId('support-message').fill(REQUEST_TEXT);
  await taxpayer.getByTestId('support-send').click();
  await expect(taxpayer.getByTestId('support-sent')).toBeVisible();
  const card = taxpayer.locator('[data-testid^="support-request-"]').filter({
    hasText: REQUEST_TEXT,
  });
  await expect(card).toHaveCount(1);
  const requestId = (await card.getAttribute('data-testid'))!.replace('support-request-', '');

  await answerAndClose(staff.support, requestId);

  // Bulgarian screen: the closed status word is "Затворено"
  await taxpayer.goto('/support');
  const answered = taxpayer.getByTestId(`support-request-${requestId}`);
  await expect(answered).toContainText(REPLY_TEXT);
  await expect(answered).toContainText('Затворено');
  return requestId;
}

/** Support: finds the request in the open inbox (rows show the account, not the text), answers it and closes it. */
async function answerAndClose(supportPage: Page, requestId: string): Promise<void> {
  const inbox = await callAdmin(supportPage, 'GET', '/api/admin/support/requests');
  expect(inbox.status).toBe(200);
  const mine = (inbox.body as { requests: { id: string; userId: string }[] }).requests.find(
    (r) => r.id === requestId,
  );
  expect(mine, 'the request is in the open inbox').toBeDefined();
  await openSection(supportPage, 'Support inbox');
  await supportPage
    .getByTestId('inbox-row')
    .filter({ hasText: mine!.userId })
    .getByRole('button', { name: 'Open', exact: true })
    .click();
  await expect(supportPage.getByTestId('request-message')).toContainText(REQUEST_TEXT);
  await supportPage.getByLabel('Your answer').fill(REPLY_TEXT);
  await supportPage.getByRole('button', { name: 'Send answer' }).click();
  await expect(supportPage.getByTestId('request-reply')).toContainText(REPLY_TEXT);
  await supportPage.getByRole('button', { name: 'Close request', exact: true }).click();
  await supportPage
    .getByRole('dialog')
    .getByRole('button', { name: 'Close request', exact: true })
    .click();
  // the status filter also has an option called Closed (never visible): look for the visible word
  await expect(
    supportPage.getByText('Closed', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
}

/** Flag off: no Help entry, the typed addresses go back to the start, and the BFF and panel routes answer 404. */
async function helpOff(staff: Staff, taxpayer: Page): Promise<void> {
  await switchHelp(staff.admin, false);
  await waitForHelp(taxpayer, false);

  await taxpayer.goto('/');
  await taxpayer.getByTestId('open-account').click();
  await expect(taxpayer.getByTestId('account-title')).toBeVisible();
  await expect(taxpayer.getByTestId('help-section')).toHaveCount(0);
  await expect(taxpayer.getByTestId('open-help')).toHaveCount(0);
  await expect(taxpayer.getByTestId('open-support')).toHaveCount(0);

  await taxpayer.goto('/help');
  await expect(taxpayer.getByTestId('help-title')).toHaveCount(0);
  await expect(taxpayer).not.toHaveURL(/\/help/);
  await taxpayer.goto('/support');
  await expect(taxpayer.getByTestId('support-title')).toHaveCount(0);

  expect((await bffCall(taxpayer, 'GET', '/api/v1/help/articles')).status).toBe(404);
  expect((await bffCall(taxpayer, 'GET', '/api/v1/support/requests')).status).toBe(404);
  const sent = await bffCall(taxpayer, 'POST', '/api/v1/support/requests', {
    data: { category: 'other', message: `Synthetic request ${run} while off` },
  });
  expect(sent.status).toBe(404);
  expect((await callAdmin(staff.admin, 'GET', '/api/admin/help/articles')).status).toBe(404);
  expect((await callAdmin(staff.support, 'GET', '/api/admin/support/requests')).status).toBe(404);
}

/** A second taxpayer, made through the API, lists no request and cannot open the first one's by its id. */
async function expectNothingOfOthers(
  browser: Browser,
  request: Api,
  requestId: string,
): Promise<void> {
  const other = await registerUser(request);
  const context = await browser.newContext({
    baseURL: APP_URL,
    locale: 'bg-BG',
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: IS_CLUSTER,
  });
  try {
    const page = await context.newPage();
    await signIn(page, other.email);
    await page.goto('/support');
    await expect(page.getByTestId('support-none')).toBeVisible();
    await expect(page.locator('[data-testid^="support-request-"]')).toHaveCount(0);
    const list = await bffCall(page, 'GET', '/api/v1/support/requests');
    expect(list.status).toBe(200);
    expect(list.body.requests).toEqual([]);
    const foreign = await bffCall(page, 'GET', `/api/v1/support/requests/${requestId}`);
    expect(foreign.status).toBe(404);
    expect(BFF).toBeTruthy();
  } finally {
    await context.close();
  }
}

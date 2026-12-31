/* eslint-disable @typescript-eslint/no-explicit-any -- the BFF's JSON bodies are read field by field in the journey */
import type { APIRequestContext, Browser, BrowserContext, Page } from '@playwright/test';

import { Synthetic } from '../../test-data/src/index';
import { type Account, approveAccountant, devAdmin } from './firm/identity';
import {
  BFF,
  PINNED_FLAGS,
  expect,
  linkTokenFromMail,
  mailSubjects,
  pinFlags,
  registerUser,
  signIn,
  test,
} from './fixtures';
import {
  answerEmployerQuestions,
  answerNothingAbroad,
  heading,
  interview,
  pick,
  proceed,
  startInterview,
  tick,
} from './helpers';

/**
 * N14, and the cross-service check of N06: two browsers (the taxpayer and the accountant) take one return through the
 * accountant network. The taxpayer invites; the accountant, not verified yet, is refused; staff verify; the accountant
 * accepts, enters the client and, acting, asks for a document (filing-service), types the employer certificate in
 * (document-service), fills in the client's details and prepares the return (submission-service) and sends it to the
 * client. The client approves in person. The same acting session is refused outside its grant: another person's case,
 * starting a case, and the client's own approval. Last, the taxpayer takes the access back in the middle of the
 * accountant's session and the accountant's next request is refused.
 * Synthetic data only. Needs the dev stack, the dev admin of `dev-admins.env` and the client flag `accountant.network`
 * (the spec turns it on in both browsers).
 */

const NETWORK: Record<string, boolean> = { ...PINNED_FLAGS, 'accountant.network': true };
const EIK = '123456786'; // synthetic company number with a valid check digit
const synthetic = new Synthetic(14);
const PERSON = synthetic.person();

test.use({ flags: NETWORK, actionTimeout: 20_000 });

interface Reply {
  status: number;
  body: any;
}

/** A call to the BFF with the page's own session cookie and its CSRF token, like the app makes it. */
async function bffCall(
  page: Page,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  options: { data?: unknown; ifMatch?: string } = {},
): Promise<Reply> {
  const headers: Record<string, string> = {};
  if (method !== 'GET') {
    const me = await page.request.get(`${BFF}/api/v1/me`);
    headers['x-csrf-token'] = ((await me.json()) as { csrfToken: string }).csrfToken;
  }
  if (options.ifMatch) headers['if-match'] = options.ifMatch;
  const res = await page.request.fetch(`${BFF}${path}`, {
    method,
    headers,
    ...(options.data === undefined ? {} : { data: options.data }),
  });
  const text = await res.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON: keep the text */
  }
  return { status: res.status(), body };
}

/** A second browser with its own cookies, the accountant network on and a person signed in. */
async function signedInContext(
  browser: Browser,
  email: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await pinFlags(page, NETWORK);
  await signIn(page, email);
  return { context, page };
}

/** An employee without children: every question of the reliefs block is "No", up to the done screen. */
async function answerAsEmployeeWithoutChildren(page: Page): Promise<void> {
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);
  await pick(page, 'Да'); // S2
  await answerNothingAbroad(page); // S7
  await pick(page, '1'); // E1
  await answerEmployerQuestions(page); // E4 yes, E5 no
  await pick(page, 'Не'); // S4
  await pick(page, 'Не'); // S3 (children)
  for (let i = 0; i < 30; i += 1) {
    if ((await heading(page).innerText()) === 'Готово с този раздел') return;
    await pick(page, 'Не');
  }
  throw new Error('the questionnaire did not end');
}

/** Types the employer certificate by hand on the documents screen (the tile's "I don't have it"). */
async function typeEmployerCertificate(page: Page): Promise<void> {
  await page.goto('/documents');
  await page
    .getByRole('button', { name: /^Служебна бележка от работодател/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Нямам го' }).click();
  const values: Record<string, string> = {
    'Работодател (наименование/име)': 'Test Employer',
    'ЕИК/Служебен № от регистъра на НАП на работодателя': EIK,
    'ЕГН/ЛН/ЛНЧ': PERSON.egn,
    Година: '2026',
    'Облагаем доход (колона 5)': '24000',
    'Общ размер на удържания данък за доходите от трудови правоотношения (ред 20)': '2000',
  };
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Запази' }).click();
  await expect(page.getByRole('button', { name: 'Запази' })).toBeHidden();
}

/** "Your details" of the account holder, with tax residence in Bulgaria. */
async function fillDetails(page: Page): Promise<void> {
  await page.goto('/details');
  await expect(page.getByTestId('details-title')).toBeVisible();
  await page.getByTestId('details-firstName').fill('Тест');
  await page.getByTestId('details-lastName').fill('Тестов');
  await page.getByTestId('details-egn').fill(PERSON.egn);
  await page.getByTestId('details-address').fill('гр. София, ул. Тест 1');
  await page.getByTestId('details-iban').fill(PERSON.iban);
  await page.getByTestId('details-residence-BG').click();
  await page.getByTestId('details-save').click();
  await expect(page).toHaveURL(/\/(finish|review)/);
}

/** Reviews and prepares the return on the review screen. */
async function prepareOnScreen(page: Page): Promise<void> {
  await page.goto('/review');
  await expect(page.getByTestId('review-title')).toBeVisible();
  const acks = page.getByTestId(/^ack-/);
  for (let i = 0, n = await acks.count(); i < n; i += 1) await acks.nth(i).click();
  await page.getByTestId('review-prepare').click();
  await expect(page).toHaveURL(/\/prepared\?/);
}

/** Not the accountant's: refused (403 or 404) whatever the route. */
function expectRefused(reply: Reply, what: string): void {
  const shown = `${what}: ${reply.status} ${JSON.stringify(reply.body).slice(0, 120)}`;
  expect([403, 404], shown).toContain(reply.status);
}

interface People {
  caseId: string;
  accountantUser: Awaited<ReturnType<typeof registerUser>>;
  accountant: { context: BrowserContext; page: Page };
  strangerCaseId: string;
}

/** the people: the taxpayer answers the interview, the accountant and a stranger sign up. */
async function people(
  taxpayer: Page,
  browser: Browser,
  request: APIRequestContext,
  opened: BrowserContext[],
): Promise<People> {
  await answerAsEmployeeWithoutChildren(taxpayer);
  const caseId = (await interview(taxpayer)).case.id;

  const accountantUser = await registerUser(request);
  const accountant = await signedInContext(browser, accountantUser.email);
  opened.push(accountant.context);
  const stranger = await registerUser(request);
  const other = await signedInContext(browser, stranger.email);
  opened.push(other.context);
  const strangerCase = await bffCall(other.page, 'POST', '/api/v1/cases', { data: {} });
  expect(strangerCase.status).toBe(200);

  // the accountant asks to be verified on the "Become an accountant" screen; staff have not answered yet
  // (reached from the account screen: a deep link to /account/accountant is sent back before the flags arrive)
  await accountant.page.goto('/account');
  await accountant.page.getByTestId('open-accountant-profile').click();
  await accountant.page.getByTestId('accountant-name').fill('E2E Test Accountant');
  // V46: the accountant terms, unticked until the person accepts them
  await accountant.page.getByTestId('terms-accept-accountant-terms').click();
  await accountant.page.getByTestId('accountant-send').click();
  await expect(accountant.page.getByTestId('accountant-status')).toContainText(
    'Заявката ти чака проверка',
  );
  return { caseId, accountantUser, accountant, strangerCaseId: strangerCase.body.id as string };
}

/** invite: the taxpayer gives every right, preparing included; an unverified accountant is refused; then grant: staff verify the profile; the same invitation now works. */
async function inviteAndGrant(
  taxpayer: Page,
  { accountant, accountantUser }: People,
): Promise<void> {
  await taxpayer.goto('/delegations');
  await taxpayer.getByTestId('invite-open').click();
  await taxpayer.getByTestId('invite-email').fill(accountantUser.email);
  for (const scope of ['case:write', 'documents:write', 'filing:prepare']) {
    await taxpayer.getByTestId(`invite-scope-${scope}`).click();
  }
  await taxpayer.getByTestId('invite-send').click();
  await expect(taxpayer.getByTestId('delegations-notice')).toBeVisible();
  await expect(taxpayer.getByTestId(/^invitation-[0-9a-f-]{36}$/)).toHaveCount(1);
  const code = await linkTokenFromMail(
    accountantUser.email,
    '/accountant/invitations/accept',
    'code',
  );

  const accept = `/accountant/invitations/accept?code=${code}`;
  await accountant.page.goto(accept);
  await accountant.page.getByTestId('accept-submit').click();
  await expect(accountant.page.getByTestId('accept-error')).toContainText(
    'Първо трябва да станеш проверен счетоводител',
  );

  await approveAccountant(devAdmin(), accountantUser as Account);
  await accountant.page.goto(accept);
  await accountant.page.getByTestId('accept-submit').click();
  await expect(accountant.page.getByTestId('accept-done')).toBeVisible();
  await accountant.page.getByTestId('accept-to-clients').click();
  await expect(accountant.page).toHaveURL(/\/accountant\/clients/);
  await expect(accountant.page.getByTestId(/^client-[0-9a-f-]{36}$/)).toHaveCount(1);
  await expect(accountant.page.getByText('Може да подготвя')).toBeVisible();
}

/** acting: the accountant opens the client's return, prepares and sends the return to the client; returns the grant. */
async function actAndPrepare({ accountant, caseId }: People): Promise<string> {
  const clients = await bffCall(accountant.page, 'GET', '/api/v1/clients');
  const grantId: string = clients.body.clients[0].grantId;
  await accountant.page.getByTestId(`client-open-${grantId}`).click();
  await expect(accountant.page.getByTestId('acting-banner')).toBeVisible();
  const me = await bffCall(accountant.page, 'GET', '/api/v1/me');
  expect(me.body.acting?.grantId).toBe(grantId);
  const accountantId: string = me.body.id;

  // filing-service: the case calls reach the client's return and nothing of the accountant's own
  const cases = await bffCall(accountant.page, 'GET', '/api/v1/cases');
  expect(cases.status).toBe(200);
  expect((cases.body as { id: string }[]).map((c) => c.id)).toEqual([caseId]);

  // filing-service: the accountant asks the client for a document
  await accountant.page.goto('/documents');
  await expect(accountant.page.getByTestId('acting-banner')).toBeVisible();
  await accountant.page.getByTestId('requests-ask-open').click();
  // "another document": the typed certificate below is not the thing asked for, so the request stays open
  await accountant.page.getByTestId('requests-kind-other').click();
  await accountant.page.getByTestId('requests-note').fill('Test request');
  await accountant.page.getByTestId('requests-ask-submit').click();
  await expect(accountant.page.getByTestId('requests-sent-done')).toBeVisible();
  await expect(accountant.page.getByTestId('requests-sent')).toBeVisible();

  // document-service: the accountant types the employer certificate in and lists the documents of the case
  await typeEmployerCertificate(accountant.page);
  const docs = await bffCall(accountant.page, 'GET', `/api/v1/cases/${caseId}/documents`);
  expect(docs.status).toBe(200);
  await expect
    .poll(async () =>
      JSON.stringify(
        (await bffCall(accountant.page, 'GET', `/api/v1/cases/${caseId}/documents`)).body,
      ),
    )
    .toContain('Test Employer');

  // submission-service: details, review, prepare; then filing-service: send to the client
  await fillDetails(accountant.page);
  await prepareOnScreen(accountant.page);
  const prepared = await bffCall(accountant.page, 'GET', `/api/v1/cases/${caseId}`);
  expect(prepared.body.status).toBe('prepared');
  const sent = await bffCall(accountant.page, 'POST', `/api/v1/cases/${caseId}/send-to-client`, {
    ifMatch: `"${prepared.body.version}"`,
  });
  expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  const waiting = await bffCall(accountant.page, 'GET', `/api/v1/cases/${caseId}`);
  expect(waiting.body.status).toBe('awaiting_client_approval');
  // who prepared it: the accountant's own id (the token's `act`), not the client's
  expect(waiting.body.preparedBy).toBe(accountantId);
  expect(waiting.body.preparedAt).toBeTruthy();

  // approving is the client's, in person: the acting accountant is refused
  const own = await bffCall(accountant.page, 'POST', `/api/v1/cases/${caseId}/approve`, {
    ifMatch: `"${waiting.body.version}"`,
  });
  expect(own.status).toBe(403);
  expect(JSON.stringify(own.body)).toContain('owner_in_person_required');
  return grantId;
}

/** the client: sees the request and the preparation, and approves. */
async function clientApproves(taxpayer: Page, caseId: string): Promise<void> {
  await taxpayer.goto('/documents');
  await expect(taxpayer.getByTestId('requests-client')).toBeVisible();
  await expect(taxpayer.getByText('Поискани от твоя счетоводител')).toBeVisible();
  await taxpayer.goto('/approval');
  await expect(taxpayer.getByTestId('approval-title')).toBeVisible();
  await expect(taxpayer.getByTestId('approval-prepared')).toContainText(
    'Подготвена от твоя счетоводител на',
  );
  await taxpayer.getByTestId('approval-approve').click();
  await expect(taxpayer.getByTestId('approval-done')).toBeVisible();
  const approved = await bffCall(taxpayer, 'GET', `/api/v1/cases/${caseId}`);
  expect(approved.body.status).toBe('approved');
  expect(approved.body.approvedAt).toBeTruthy();
}

/** URL tampering: still acting, the accountant asks for what is not theirs. */
async function tamperingRefused(
  taxpayer: Page,
  { accountant, strangerCaseId }: People,
): Promise<void> {
  const theirs = strangerCaseId;
  for (const path of [
    `/api/v1/cases/${theirs}`,
    `/api/v1/cases/${theirs}/documents`,
    `/api/v1/cases/${theirs}/missing`,
    `/api/v1/cases/${theirs}/document-requests`,
  ]) {
    expectRefused(await bffCall(accountant.page, 'GET', path), `GET ${path}`);
  }
  expectRefused(
    await bffCall(accountant.page, 'POST', `/api/v1/cases/${theirs}/send-to-client`, {
      ifMatch: '"1"',
    }),
    'send another person’s case to its client',
  );
  expectRefused(
    await bffCall(accountant.page, 'POST', `/api/v1/cases/${theirs}/document-requests`, {
      data: { items: [{ docType: 'employer_certificate' }] },
    }),
    'ask another person’s client for documents',
  );
  // starting a case is the owner's (case.manage, in person), and nothing is added to the client's cases
  expectRefused(
    await bffCall(accountant.page, 'POST', '/api/v1/cases', { data: { taxYear: 2025 } }),
    'start a case for another year',
  );
  const after = await bffCall(taxpayer, 'GET', '/api/v1/cases');
  expect(after.body).toHaveLength(1);
}

/** revoke in the middle of the accountant's session. */
async function revokeMidSession(
  taxpayer: Page,
  { accountant, caseId }: People,
  grantId: string,
): Promise<void> {
  await taxpayer.goto('/delegations');
  await taxpayer.getByTestId(`grant-revoke-${grantId}`).click();
  await taxpayer.getByTestId(`grant-revoke-yes-${grantId}`).click();
  await expect(taxpayer.getByTestId('delegations-notice')).toBeVisible();
  await expect(taxpayer.getByTestId('grants-empty')).toBeVisible();
  // still inside the client, the accountant's next request is refused: each service follows the revoked grants
  // and does not wait for the acting token to run out
  await expect
    .poll(async () => (await bffCall(accountant.page, 'GET', `/api/v1/cases/${caseId}`)).status, {
      timeout: 30_000,
    })
    .not.toBe(200);
  // the accountant's list no longer holds the client and opening the client again is refused: the exchange at
  // identity-service is where a withdrawn grant is stopped (a token already handed out lives out its five minutes)
  await accountant.page.goto('/accountant/clients');
  await expect(accountant.page.getByTestId('clients-empty')).toBeVisible();
  const listed = await bffCall(accountant.page, 'GET', '/api/v1/clients');
  expect(listed.body.clients).toEqual([]);
  const reopened = await bffCall(accountant.page, 'POST', `/api/v1/clients/${grantId}/session`);
  expectRefused(reopened, 'open the client after the revoke');
  expect(JSON.stringify(reopened.body)).toMatch(/grant_not_found|grant_expired/);

  // leaving the client (the banner's button) ends acting; the case routes then use the accountant's own token and
  // the client's return is out of reach
  await accountant.page.getByTestId('acting-leave').click();
  await expect(accountant.page.getByTestId('acting-banner')).toBeHidden();
  const meAfter = await bffCall(accountant.page, 'GET', '/api/v1/me');
  expect(meAfter.body.acting ?? null).toBeNull();
  expectRefused(
    await bffCall(accountant.page, 'GET', `/api/v1/cases/${caseId}`),
    'read the client’s case after leaving',
  );
  expect(
    (await bffCall(accountant.page, 'GET', `/api/v1/cases/${caseId}/documents`)).status,
  ).not.toBe(200);
}

test.describe('the accountant network', () => {
  test.beforeEach(({ browserName: _browser }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'two browsers side by side');
  });

  test(
    'invite, grant, prepare, approve; refused outside the grant; revoked mid-session',
    { tag: '@pr' },
    async ({ page: taxpayer, user, browser, request }) => {
      test.setTimeout(420_000); // the questionnaire, a typed document, the preparation and three sign-ins take minutes
      const opened: BrowserContext[] = [];
      try {
        const who = await people(taxpayer, browser, request, opened);
        await inviteAndGrant(taxpayer, who);
        const grantId = await actAndPrepare(who);
        // notification-service mails the client for the request and for the return awaiting approval
        // (flag email.accountant_network on in the dev stack); no names or amounts in the subject
        await expect
          .poll(() => mailSubjects(user.email), { timeout: 30_000 })
          .toEqual(
            expect.arrayContaining([
              'Счетоводителят ти поиска документи',
              'Декларацията ти чака одобрение',
            ]),
          );
        await clientApproves(taxpayer, who.caseId);
        await tamperingRefused(taxpayer, who);
        await revokeMidSession(taxpayer, who, grantId);
      } finally {
        await Promise.all(opened.map((c) => c.close()));
      }
    },
  );
});

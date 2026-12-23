import type { BrowserContext, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { APP_ORIGIN_RE, APP_URL, API_URL, LOGIN_START_URL } from './env';
import { PINNED_FLAGS, expect, pinFlags, test } from './fixtures';
import { IDENTITY, uiSignIn } from './firm/identity';
import { makeFirm } from './firm/world';
import { heading, startInterview } from './helpers';
import {
  cookieProblems,
  essentialCookieNames,
  failureMessage,
  hostOf,
  offendingRequests,
  parseCookieRegistry,
  unexpectedKeys,
} from './privacy-checks';

/**
 * V10: with the consent switch (flag `cookies.consent_banner`) at its default, off, no page of the web app shows the
 * consent banner, makes a request to a third party, or leaves a cookie or browser storage entry that is not on the list.
 *
 * NOT RUN YET: written in a session that could not start the stack. It type-checks and lints; the first run on the
 * local stack (`pnpm --filter @taxfiller/e2e exec playwright test tests/privacy-no-tracking.spec.ts`) may need its page
 * lists or waits adjusted. It runs in the default `pnpm e2e` (both projects), like the other journeys.
 *
 * Definitions, none of them hard-coded here:
 * - First party = the app origin (APP_URL), the API/gateway origin (API_URL) and the identity origin (IDENTITY), all from
 *   env.ts and firm/identity.ts, so the cluster target works too. data:, blob: and about: addresses are allowed.
 * - Essential cookie = an entry of docs/legal/cookies.yaml with `category: essential` (read at run time, with or without
 *   the `__Host-` prefix). Any other cookie, or a cookie for another host, fails.
 * - Allowed browser storage = STORAGE_ALLOWED below. The cookie notice's "other browser storage" part is still a draft
 *   ([verify]) and lists none of these keys; see the follow-ups in README.md.
 *
 * The flag is pinned to false through the flags snapshot (as the other journeys pin theirs), so a stack that has the
 * switch on does not make this spec fail for the wrong reason. The axe watch of base.ts is off: it is not what is tested.
 */
test.use({ flags: { ...PINNED_FLAGS, 'cookies.consent_banner': false }, a11yAuto: false });

const COOKIES_YAML = fileURLToPath(new URL('../../../docs/legal/cookies.yaml', import.meta.url));
const FIRST_PARTY = [APP_URL, API_URL, IDENTITY];
const FIRST_PARTY_HOSTS = FIRST_PARTY.map((o) => hostOf(o)).filter((h): h is string => h !== null);
const CONSENT_KEY = 'tf_cookie_consent';

/**
 * Keys the web app really writes (searched for localStorage in apps/client/src): the chosen theme
 * (theme/themeMode.ts) and the entities a person picked in the portal (portal/model/entities.ts), neither personal data.
 * The consent record (CONSENT_KEY) is deliberately not here: with the flag off nothing may store it. Session storage: none.
 */
const STORAGE_ALLOWED = { local: ['tf.theme.mode', 'tf.portal.entity'], session: [] as string[] };

/** Public pages, signed out. The identity sign-in page is added from LOGIN_START_URL. */
const PUBLIC_PAGES = ['/', '/sign-up', '/forgot-password', '/reset-password', '/verify-email'];
const NOT_FOUND_PAGE = '/no-such-page-v10';

/**
 * Signed-in taxpayer pages reached by navigation. Not covered, each needs a state this walk does not build:
 * /documents/[id] and /documents/camera (an upload, a device camera), /finish and /prepared (an approved return),
 * /approval, /approve/*, /claim, /join-firm, /join-portal, /calendar/respond, /email/unsubscribe (links from a mail),
 * /account-deleted (after deleting an account), /update-app and /updated-terms (forced states), /auth/* (callbacks),
 * /accountant/* (the accountant's own mode).
 */
const TAXPAYER_PAGES = [
  '/',
  '/documents',
  '/review',
  '/details',
  '/history',
  '/account',
  '/account/notifications',
  '/account/security',
  '/account/accountant',
  '/data-access',
  '/delegations',
];

/** Firm screens a partner reaches from the sidebar (same list as firm/accessibility-baseline.spec.ts). */
const FIRM_PAGES = [
  '/firm',
  '/firm/inbox',
  '/firm/clients',
  '/firm/calendar',
  '/firm/more',
  '/firm/pipelines',
  '/firm/documents',
  '/firm/billing',
  '/firm/time',
  '/firm/reports',
  '/firm/team',
];

/** Every request address the page makes, in order; `log.length = 0` starts a new page. */
function recordRequests(page: Page): string[] {
  const log: string[] = [];
  page.on('request', (request) => void log.push(request.url()));
  return log;
}

/** Waits until the page and its requests are quiet, which is when a late third-party request would have been made. */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

/** The page as it is now: no banner, and every request of it first-party. Soft, so the rest of the walk still runs. */
async function checkPage(page: Page, log: string[], label: string): Promise<void> {
  await settle(page);
  await expect
    .soft(page.getByTestId('cookie-consent'), `consent banner on ${label}`)
    .toHaveCount(0);
  const offending = offendingRequests(log, FIRST_PARTY);
  expect.soft(offending, failureMessage('requests to a third party', label, offending)).toEqual([]);
}

/** Opens an address and checks it. The label is the path, never the query string. */
async function visit(page: Page, log: string[], address: string): Promise<void> {
  log.length = 0;
  await page.goto(address);
  await checkPage(page, log, new URL(address, APP_URL).pathname);
}

/** Cookies of the context and the browser storage of the app origin, against the lists. Call on an app-origin page. */
async function checkStateAtEnd(page: Page, context: BrowserContext, walk: string): Promise<void> {
  const registry = parseCookieRegistry(readFileSync(COOKIES_YAML, 'utf8'));
  const essential = essentialCookieNames(registry);
  expect(essential.length, 'docs/legal/cookies.yaml lists essential cookies').toBeGreaterThan(0);
  const cookies = await context.cookies();
  const problems = cookieProblems(cookies, essential, FIRST_PARTY_HOSTS);
  expect.soft(problems, failureMessage('cookies', walk, problems)).toEqual([]);

  const stored = await page.evaluate(() => ({
    local: Object.keys(window.localStorage),
    session: Object.keys(window.sessionStorage),
  }));
  const extraLocal = unexpectedKeys(stored.local, STORAGE_ALLOWED.local);
  const extraSession = unexpectedKeys(stored.session, STORAGE_ALLOWED.session);
  expect.soft(extraLocal, failureMessage('localStorage keys', walk, extraLocal)).toEqual([]);
  expect.soft(extraSession, failureMessage('sessionStorage keys', walk, extraSession)).toEqual([]);
  expect(stored.local, `${CONSENT_KEY} is not stored with the switch off`).not.toContain(
    CONSENT_KEY,
  );
}

test('signed out: every public page and the identity sign-in page', async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    viewport: testInfo.project.use.viewport ?? null,
    locale: 'bg-BG',
  });
  const page = await context.newPage();
  await pinFlags(page, { 'cookies.consent_banner': false });
  const log = recordRequests(page);

  for (const path of [...PUBLIC_PAGES, NOT_FOUND_PAGE]) await visit(page, log, path);
  await visit(page, log, LOGIN_START_URL);

  await page.goto('/');
  await settle(page);
  await checkStateAtEnd(page, context, 'the public pages');
  await context.close();
});

test('signed in as a taxpayer: home, the questionnaire, documents, review, account and the rest', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const log = recordRequests(page);

  await visit(page, log, TAXPAYER_PAGES[0]!);

  log.length = 0;
  await startInterview(page);
  await expect(heading(page)).toBeVisible();
  await checkPage(page, log, 'the first question');

  for (const path of TAXPAYER_PAGES.slice(1)) await visit(page, log, path);

  await page.goto('/');
  await settle(page);
  await checkStateAtEnd(page, page.context(), 'the taxpayer pages');
});

test('signed in as a firm partner: the firm screens', async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const { members } = await makeFirm();
  const context = await browser.newContext({
    viewport: testInfo.project.use.viewport ?? null,
    locale: 'bg-BG',
  });
  const page = await context.newPage();
  await pinFlags(page, { 'cookies.consent_banner': false });
  await uiSignIn(page, members.partner.account, LOGIN_START_URL, APP_ORIGIN_RE);
  const log = recordRequests(page);

  for (const path of FIRM_PAGES) await visit(page, log, `${APP_URL}${path}`);
  await checkStateAtEnd(page, context, 'the firm screens');
  await context.close();
});

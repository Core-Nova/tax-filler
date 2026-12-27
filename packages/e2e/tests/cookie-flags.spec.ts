import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Page, Response } from '@playwright/test';

import { expect, test } from './base';
import {
  allCookieProblems,
  describeCookies,
  fromBrowserCookie,
  parseSetCookie,
  plainFormsOfHostCookies,
} from './cookie-flags';
import type { CookieObservation, CookieRules } from './cookie-flags';
import { ADMIN_URL, API_URL, APP_URL, IS_CLUSTER, LOGIN_START_URL, SESSION_COOKIE } from './env';
import { languageSwitch } from './i18n';
import { signUpAndSignIn } from './journey';
import { parseCookieRegistry } from './privacy-checks';
import { devStaff, signInStaff } from './admin/staff';

/**
 * V11: every cookie of the platform has the flags it must have, seen two ways on the way through the flows that set
 * cookies: each cookie the browser context holds (what the browser kept) and each Set-Cookie header of every response
 * (what the servers sent, including a cookie they delete again, which a context never shows). The rules and their tests
 * are in cookie-flags.ts and cookie-flags.test.ts; the list of declared cookies is docs/legal/cookies.yaml, the same one
 * the cookie notice and privacy-no-tracking.spec.ts use. A cookie that is not in it fails the run.
 *
 * Staging (and the cluster): `E2E_TARGET=cluster E2E_ROLLOUT_URL=https://<staging host>` makes the base address https;
 * then Secure and the `__Host-` rules (Secure, Path=/, no Domain, and the prefixed name instead of the plain one) are
 * checked as well. On the plain http local stack those cannot hold, so they are NOT exercised there and each test says so
 * in its annotations. See packages/e2e/README.md, "Cookie flags (V11)".
 *
 * Not walked: the one-time approval link cookie `tf_apl` (needs a mailed link and a code; its flags are set by the same
 * `cookieOptions` helper as the others, and the declared-name rule would catch a rename).
 */
const COOKIES_YAML = fileURLToPath(new URL('../../../docs/legal/cookies.yaml', import.meta.url));
const registry = parseCookieRegistry(readFileSync(COOKIES_YAML, 'utf8'));
const DECLARED = registry.flatMap((e) => e.names);

const isHttps = (url: string): boolean => new URL(url).protocol === 'https:';
const rulesFor = (url: string): CookieRules => ({
  declared: DECLARED,
  plainForms: plainFormsOfHostCookies(registry),
  httpsRulesApply: isHttps(url),
});

/** The path of an address, never the query string (a query can hold a one-time code). */
const pathOf = (url: string): string => `${new URL(url).host}${new URL(url).pathname}`;

interface Watch {
  headers: CookieObservation[];
  httpsHeaders: CookieObservation[];
  pending: Promise<void>[];
}

/** Adds the Set-Cookie lines of one response to the watch; an https response is judged by the https rules. */
async function readSetCookie(watch: Watch, response: Response): Promise<void> {
  const lines = (await response.headersArray()).filter(
    (h) => h.name.toLowerCase() === 'set-cookie',
  );
  for (const line of lines) {
    const seen = parseSetCookie(line.value, `Set-Cookie of ${pathOf(response.url())}`);
    if (!seen) continue;
    (isHttps(response.url()) ? watch.httpsHeaders : watch.headers).push(seen);
  }
}

/** Records every Set-Cookie line of every response of the context. */
function watchSetCookie(context: BrowserContext): Watch {
  const watch: Watch = { headers: [], httpsHeaders: [], pending: [] };
  context.on('response', (response) => watch.pending.push(readSetCookie(watch, response)));
  return watch;
}

/** Judges what was seen so far: the context's cookies by the rules of `baseUrl`, the headers by their own address. */
async function checkSoFar(
  context: BrowserContext,
  watch: Watch,
  baseUrl: string,
  testInfo: { annotations: { type: string; description?: string }[] },
): Promise<CookieObservation[]> {
  await Promise.all(watch.pending);
  const inContext = (await context.cookies()).map(fromBrowserCookie);
  const problems = [
    ...allCookieProblems(inContext, rulesFor(baseUrl)),
    ...allCookieProblems(watch.headers, rulesFor('http://x.test')),
    ...allCookieProblems(watch.httpsHeaders, rulesFor('https://x.test')),
  ];
  expect(problems, `cookie rules broken:\n  ${problems.join('\n  ')}`).toEqual([]);
  const all = [...inContext, ...watch.headers, ...watch.httpsHeaders];
  testInfo.annotations.push({ type: 'cookies', description: describeCookies(all) });
  return all;
}

function annotateNotExercised(
  testInfo: { annotations: { type: string; description?: string }[] },
  baseUrl: string,
): void {
  if (isHttps(baseUrl)) return;
  testInfo.annotations.push({
    type: 'not-exercised',
    description: `${baseUrl} is http: the Secure and __Host- rules were NOT checked; run against https (staging) for the full check`,
  });
}

async function switchLanguageTwice(page: Page): Promise<void> {
  const switcher = languageSwitch(page);
  await switcher.click();
  await expect(switcher).toHaveText('Български');
  await switcher.click();
  await expect(switcher).toHaveText('English');
}

test('cookie flags on the web app: landing, sign-up, sign-in, language switch, sign-out (Secure and __Host- only on https)', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(IS_CLUSTER ? 240_000 : 90_000);
  annotateNotExercised(testInfo, APP_URL);
  const watch = watchSetCookie(context);

  await page.goto('/');
  await switchLanguageTwice(page); // the landing page's switch, signed out
  await page.goto(LOGIN_START_URL); // the identity sign-in page: tf_login and the identity session
  await checkSoFar(context, watch, APP_URL, testInfo);

  await signUpAndSignIn(page);
  await expect(page.getByTestId('role-TAX_USER')).toBeVisible();
  const signedIn = await checkSoFar(context, watch, APP_URL, testInfo);
  expect(
    signedIn.some((c) => c.name === SESSION_COOKIE && c.fromBrowser),
    `the session cookie ${SESSION_COOKIE} is set after sign-in`,
  ).toBe(true);

  await switchLanguageTwice(page);
  await checkSoFar(context, watch, APP_URL, testInfo);

  await page.getByRole('link', { name: 'Изход' }).click();
  await page.getByTestId(/^(taxpayer-)?sign-out-confirm$/).click();
  await expect(page.getByRole('button', { name: 'Вход' })).toBeVisible();
  const after = await checkSoFar(context, watch, APP_URL, testInfo);
  expect(after.some((c) => c.name === SESSION_COOKIE && c.fromBrowser)).toBe(false);
});

async function adminAnswers(): Promise<boolean> {
  try {
    return (await fetch(ADMIN_URL, { signal: AbortSignal.timeout(3_000) })).ok;
  } catch {
    return false;
  }
}

test('cookie flags on the admin host: the BFF admin sign-in start and, when the panel answers, a staff sign-in', async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the admin panel is a desktop tool');
  test.setTimeout(IS_CLUSTER ? 240_000 : 90_000);
  annotateNotExercised(testInfo, ADMIN_URL);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'en-GB',
    ignoreHTTPSErrors: IS_CLUSTER,
  });
  const watch = watchSetCookie(context);
  const page = await context.newPage();

  await page.goto(`${API_URL}/api/admin/auth/login`); // tf_admin_login and the identity session
  await checkSoFar(context, watch, ADMIN_URL, testInfo);

  if (await adminAnswers()) {
    await signInStaff(page, devStaff('ADMIN'));
    await checkSoFar(context, watch, ADMIN_URL, testInfo);
  } else {
    testInfo.annotations.push({
      type: 'not-exercised',
      description: `the admin panel at ${ADMIN_URL} did not answer: the staff session cookie was not walked`,
    });
  }
  await context.close();
});

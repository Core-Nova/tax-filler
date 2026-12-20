import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Cookie } from '@playwright/test';
import { expect, test } from './base';
import { API_URL, APP_URL, IS_CLUSTER, SESSION_COOKIE } from './env';
import { BFF } from './fixtures';
import { signUpAndSignIn } from './journey';
import { essentialCookieNames, isListedCookie, parseCookieRegistry } from './privacy-checks';

// G16 (milestone 1 check), the part a browser can prove: a fresh person signs up and signs in on the web app, then
//  1. every cookie the browser context holds is on the cookie registry (docs/legal/cookies.yaml), is HttpOnly (unless it
//     is on NOT_HTTP_ONLY below), SameSite Lax or Strict, and cannot be read from `document.cookie`;
//  2. the flags follow the target: on http://localhost no cookie is Secure and the session cookie is `tf_session`; on
//     https (E2E_TARGET=cluster, the same file serves V11) every cookie is Secure and the session cookie is
//     `__Host-tf_session`, host-only with path `/` (what the browser demands of a `__Host-` cookie);
//  3. the roles: `GET /api/v1/me` names exactly TAX_USER for the fresh account (tier personal, via cookie) and the home
//     screen shows that one role and no staff or accountant role.
// The Expo app on a phone cannot be driven here (no Android SDK, no iOS on Windows): its sign-in is covered by the unit
// tests of apps/client; this spec runs in the mobile and desktop browser projects.

/**
 * Cookies that may be readable from script. Empty on purpose: the web app writes no cookie of its own (consent and language
 * live in browser storage, see privacy-no-tracking.spec.ts); the BFF and identity-service set theirs HttpOnly. An entry
 * here needs a comment saying what it is.
 */
const NOT_HTTP_ONLY: string[] = [];

const COOKIES_YAML = fileURLToPath(new URL('../../../docs/legal/cookies.yaml', import.meta.url));
const APP_HOST = new URL(APP_URL).hostname;
const API_HOST = new URL(API_URL).hostname;

interface MeAnswer {
  id: string;
  roles: string[];
  tier: string;
  via: string;
}

/** One line per rule a cookie breaks; names and flags only, never a value. */
function cookieProblems(cookie: Cookie, essential: readonly string[]): string[] {
  const problems: string[] = [];
  const name = cookie.name;
  if (!isListedCookie(name, essential))
    problems.push(`${name}: not an essential cookie of the registry`);
  // eslint-disable-next-line sonarjs/no-empty-collection -- the allow list is empty on purpose, see above
  if (!cookie.httpOnly && !NOT_HTTP_ONLY.includes(name)) problems.push(`${name}: not HttpOnly`);
  if (cookie.sameSite !== 'Lax' && cookie.sameSite !== 'Strict') {
    problems.push(`${name}: SameSite is ${cookie.sameSite}`);
  }
  if (cookie.secure !== IS_CLUSTER) {
    problems.push(
      `${name}: Secure is ${String(cookie.secure)}, the target ${IS_CLUSTER ? 'is' : 'is not'} https`,
    );
  }
  if (![APP_HOST, API_HOST].includes(cookie.domain.replace(/^\./, ''))) {
    problems.push(`${name}: set for another host`);
  }
  if (name.startsWith('__Host-') && (cookie.path !== '/' || cookie.domain.startsWith('.'))) {
    problems.push(`${name}: a __Host- cookie must be host-only with path /`);
  }
  return problems;
}

test('after sign-in every cookie is essential, HttpOnly, SameSite and, on https, Secure; the session cookie is hidden from script', async ({
  page,
  context,
}, testInfo) => {
  await signUpAndSignIn(page);
  await expect(page.getByTestId('role-TAX_USER')).toBeVisible();

  const cookies = await context.cookies();
  const registry = parseCookieRegistry(readFileSync(COOKIES_YAML, 'utf8'));
  const essential = essentialCookieNames(registry);
  expect(essential.length, 'docs/legal/cookies.yaml lists essential cookies').toBeGreaterThan(0);

  // names and flags only: this list goes to the report, never a value
  testInfo.annotations.push({
    type: 'cookies',
    description: cookies
      .map(
        (c) =>
          `${c.name}[httpOnly=${String(c.httpOnly)},secure=${String(c.secure)},sameSite=${c.sameSite},path=${c.path}]`,
      )
      .join(' '),
  });

  const session = cookies.find((c) => c.name === SESSION_COOKIE);
  expect(session, `the session cookie ${SESSION_COOKIE} is set after sign-in`).toBeDefined();
  expect(session?.name.startsWith('__Host-')).toBe(IS_CLUSTER);

  const problems = cookies.flatMap((c) => cookieProblems(c, essential));
  expect(problems, `cookie rules broken:\n  ${problems.join('\n  ')}`).toEqual([]);

  // HttpOnly means script cannot see them: neither the name nor the value shows in document.cookie
  const visible = await page.evaluate(() => document.cookie);
  for (const c of cookies.filter((x) => x.httpOnly)) {
    expect(visible.includes(`${c.name}=`), `${c.name} is readable from document.cookie`).toBe(
      false,
    );
    expect(visible.includes(c.value), `the value of ${c.name} is readable from script`).toBe(false);
  }
});

test('the fresh account holds exactly the taxpayer role, in the BFF answer and on the home screen', async ({
  page,
}) => {
  await signUpAndSignIn(page);
  await expect(page.getByTestId('role-TAX_USER')).toBeVisible();

  const res = await page.request.get(`${BFF}/api/v1/me`);
  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control'] ?? '').toContain('no-store');
  const me = (await res.json()) as MeAnswer;
  expect(me.roles).toEqual(['TAX_USER']);
  expect(me.tier).toBe('personal');
  expect(me.via).toBe('cookie');

  // on screen: one role line, the taxpayer one, and none of the staff or accountant roles
  await expect(page.locator('[data-testid^="role-"]')).toHaveCount(1);
  await expect(page.getByTestId('role-TAX_USER')).toHaveText('Данъчно задължено лице');
  for (const staff of ['ACCOUNTANT', 'ADMIN', 'SUPPORT']) {
    await expect(page.getByTestId(`role-${staff}`)).toHaveCount(0);
  }
});

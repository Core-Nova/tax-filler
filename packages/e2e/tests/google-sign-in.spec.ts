import { expect as baseExpect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { APIRequestContext, BrowserContext, Page } from '@playwright/test';
import { expectAccessible } from './a11y';
import { APP_ORIGIN_RE, IS_CLUSTER, LOGIN_START_URL, SESSION_COOKIE } from './env';
import { BFF, PASSWORD, pinFlags, PINNED_FLAGS, signIn, test, tokenFromMail } from './fixtures';

/**
 * GS13 (browser part) and GS08 (accessibility): Sign in with Google through identity-service, against the
 * mock OpenID provider of the dev stack (container `mock-oidc`, infra/mock-oidc/config.json, issuer
 * http://localhost:8189/google; the stack runs with `identity.google_sign_in` on). The mock shows a login form
 * where any username becomes the subject and `<subject>@example.test` the address, so every case uses fresh random
 * subjects and addresses and no personal data. Desktop project only; skipped when the mock does not answer
 * (CI without the container).
 */
const MOCK = 'http://localhost:8189/google';
const GOOGLE_BUTTON = /Вход с Google|Sign in with Google/;

let mockUp = false;

test.beforeAll(async () => {
  try {
    const res = await fetch(`${MOCK}/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(3000),
    });
    mockUp = res.ok;
  } catch {
    mockUp = false;
  }
});

test.beforeEach(() => {
  test.skip(
    test.info().project.name !== 'desktop',
    'the Google pages are checked in the desktop project',
  );
  test.skip(IS_CLUSTER, 'the mock OpenID provider belongs to the local dev stack');
  test.skip(
    !mockUp,
    `the mock OpenID provider does not answer at ${MOCK}/.well-known/openid-configuration (container mock-oidc)`,
  );
});

function randomSubject(): string {
  return `g${randomUUID().replaceAll('-', '')}`;
}

const addressOf = (subject: string) => `${subject}@example.test`;

/** A browser context with a page whose flags are pinned like in the other journeys. */
async function freshPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await pinFlags(page, PINNED_FLAGS);
  return page;
}

/** Registers and verifies a password account through the BFF, like the `user` fixture does. */
async function registerPasswordAccount(request: APIRequestContext, email: string): Promise<void> {
  const reg = await request.post(`${BFF}/api/v1/auth/register`, {
    data: { email, password: PASSWORD },
  });
  baseExpect(reg.status()).toBe(202);
  const token = await tokenFromMail(email);
  const ver = await request.post(`${BFF}/api/v1/auth/verify-email`, { data: { token } });
  baseExpect(ver.status()).toBe(204);
}

/** The app's own "Sign in" button hands over to identity-service's page; there "Sign in with Google". */
async function startGoogleFromApp(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('sign-in').click();
  await page.getByRole('link', { name: GOOGLE_BUTTON }).click();
}

/** The mock's login form: any username is the subject; optional claims JSON on top of the configured ones. */
async function mockLogin(
  page: Page,
  subject: string,
  claims?: Record<string, unknown>,
): Promise<void> {
  await page.waitForURL(/localhost:8189\/google\/authorize/);
  await page.locator('input[name="username"]').fill(subject);
  if (claims) await page.locator('textarea[name="claims"]').fill(JSON.stringify(claims));
  await page.locator('input[type="submit"]').click();
}

async function expectSignedInApp(page: Page): Promise<void> {
  await page.waitForURL(APP_ORIGIN_RE);
  await baseExpect(page.getByTestId('home-title')).toBeVisible();
}

/** Not signed in: still on identity's page, no app session cookie. */
async function expectNotSignedIn(page: Page, context: BrowserContext): Promise<void> {
  baseExpect(page.url()).not.toMatch(APP_ORIGIN_RE);
  const cookies = await context.cookies();
  baseExpect(cookies.find((c) => c.name === SESSION_COOKIE)).toBeUndefined();
}

/** "Sign out" without the account screen: drops every cookie of the browser (app session and identity session). */
async function forgetBrowser(context: BrowserContext): Promise<void> {
  await context.clearCookies();
}

/** New person: Google, terms, accept, in the app. */
async function googleSignUp(page: Page, subject: string): Promise<void> {
  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await page.waitForURL(/\/login\/google\/terms/);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Създай акаунт' }).click();
  await expectSignedInApp(page);
}

async function expectGoogleLinkPending(page: Page, email: string): Promise<void> {
  await page.waitForURL(/\/login\?.*google=link/);
  await baseExpect(page.getByRole('status')).toContainText('Вече има акаунт с имейла от Google');
  await baseExpect(page.locator('input[name="password"]')).toBeVisible();
  // the address of the account being linked comes from identity's session (never the query), editable, focus on the password
  await baseExpect(page.locator('input[name="username"]')).toHaveValue(email);
  await baseExpect(page.locator('input[name="username"]')).toBeEditable();
  await baseExpect(page.locator('input[name="password"]')).toBeFocused();
  // the address alone never merges: no Google button while the password proof is pending
  await baseExpect(page.getByRole('link', { name: GOOGLE_BUTTON })).toHaveCount(0);
}

/**
 * The confirmation page of a link started from the account screen, reached on the live identity session (single sign-on):
 * no sign-in form on the way and none on the page.
 */
async function expectLinkConfirmationWithoutPassword(page: Page): Promise<void> {
  await page.waitForURL(/\/login\/google\/link/);
  await baseExpect(page.getByRole('button', { name: 'Продължи към Google' })).toBeVisible();
  await baseExpect(page.locator('input[name="password"]')).toHaveCount(0);
}

async function submitPasswordProof(
  page: Page,
  email: string | undefined,
  password: string = PASSWORD,
): Promise<void> {
  // undefined: keep the address the page was filled with
  if (email !== undefined) await page.locator('input[name="username"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"], form input[type="submit"]').first().click();
}

async function openAccount(page: Page): Promise<void> {
  await page.goto('/account');
  await baseExpect(page.getByRole('heading', { name: 'Профил и поверителност' })).toBeVisible();
  await baseExpect(page.getByRole('heading', { name: 'Как влизаш' })).toBeVisible();
}

test('1. a new person signs up with Google: identity page, mock login, terms, signed in', async ({
  context,
}) => {
  const page = await freshPage(context);
  await googleSignUp(page, randomSubject());
});

test('2. a returning person signs in with Google straight to the app, no terms', async ({
  context,
}) => {
  const page = await freshPage(context);
  const subject = randomSubject();
  await googleSignUp(page, subject);
  await forgetBrowser(context);

  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await expectSignedInApp(page);
  baseExpect(page.url()).not.toContain('/terms');
});

test('3. a matching address is not merged: the password proves the account once, then Google alone works', async ({
  context,
  request,
}) => {
  const page = await freshPage(context);
  const subject = randomSubject();
  await registerPasswordAccount(request, addressOf(subject));

  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await expectGoogleLinkPending(page, addressOf(subject));
  await expectNotSignedIn(page, context);

  // a wrong password links nothing (the address is the one the page was filled with)
  await submitPasswordProof(page, undefined, 'not the password');
  await baseExpect(page.getByRole('alert')).toBeVisible();
  await expectNotSignedIn(page, context);

  await submitPasswordProof(page, addressOf(subject));
  await expectSignedInApp(page);

  await forgetBrowser(context);
  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await expectSignedInApp(page);
});

test('4. an address Google has not verified is refused with a readable message', async ({
  context,
}) => {
  const page = await freshPage(context);
  // The mock's configured claims win over the claims typed on its login form (mock-oauth2-server README, claim
  // precedence), so infra/mock-oidc/config.json maps subjects that start with "unverified-" to
  // `email_verified: false`. Landing on the terms page instead is a failure: either the product accepted an
  // unverified address or the running mock lacks that mapping (restart mock-oidc).
  const subject = `unverified-${randomSubject()}`;
  await startGoogleFromApp(page);
  await mockLogin(page, subject, { email_verified: false });
  await page.waitForURL(/\/login\/google\/terms|\/login\?.*error=google_unverified/);
  baseExpect(page.url(), 'an unverified Google address must not reach the terms page').toMatch(
    /error=google_unverified/,
  );
  await baseExpect(page.getByRole('alert')).toContainText('Google не потвърди имейла');
  await expectNotSignedIn(page, context);
});

test('5. cancelling the terms makes no account: the next Google sign-in shows the terms again', async ({
  context,
}) => {
  const page = await freshPage(context);
  const subject = randomSubject();
  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await page.waitForURL(/\/login\/google\/terms/);
  await page.getByRole('button', { name: 'Откажи' }).click();
  await page.waitForURL(/\/login\?.*error=google_cancelled/);
  await baseExpect(page.getByRole('alert')).toContainText('Входът с Google беше прекъснат');
  await expectNotSignedIn(page, context);

  await forgetBrowser(context);
  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await page.waitForURL(/\/login\/google\/terms/);
  await baseExpect(page.getByRole('button', { name: 'Създай акаунт' })).toBeVisible();
});

test('6a. account screen: Google is linked, and unlinking is refused while it is the only way in', async ({
  context,
}) => {
  const page = await freshPage(context);
  await googleSignUp(page, randomSubject());
  await openAccount(page);

  await baseExpect(page.getByTestId('signin-google')).toContainText('Свързан от');
  await baseExpect(page.getByTestId('signin-password')).toContainText('Нямаш парола');

  await page.getByTestId('signin-unlink').click();
  await page.getByTestId('signin-unlink-yes').click();
  await baseExpect(page.getByTestId('signin-last-method')).toContainText(
    'Google е единственият ти начин за вход',
  );
  // still linked
  await baseExpect(page.getByTestId('signin-google')).toContainText('Свързан от');
});

test('6b. unlink works for an account with a password, and Google then goes to the password proof again', async ({
  context,
  request,
}) => {
  const page = await freshPage(context);
  const subject = randomSubject();
  await registerPasswordAccount(request, addressOf(subject));
  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await expectGoogleLinkPending(page, addressOf(subject));
  await submitPasswordProof(page, addressOf(subject));
  await expectSignedInApp(page);

  await openAccount(page);
  await baseExpect(page.getByTestId('signin-google')).toContainText('Свързан от');
  await baseExpect(page.getByTestId('signin-password')).toContainText('Зададена');
  await page.getByTestId('signin-unlink').click();
  // the confirm step first; nothing changes before it is answered
  await baseExpect(page.getByTestId('signin-unlink-confirm')).toBeVisible();
  await page.getByTestId('signin-unlink-no').click();
  await baseExpect(page.getByTestId('signin-google')).toContainText('Свързан от');
  await page.getByTestId('signin-unlink').click();
  await page.getByTestId('signin-unlink-yes').click();
  await baseExpect(page.getByTestId('signin-google')).toContainText('Не е свързан');

  await forgetBrowser(context);
  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await expectGoogleLinkPending(page, addressOf(subject));
  await expectNotSignedIn(page, context);
});

test('7. a password account links Google from the account screen and returns with the notice', async ({
  context,
  user,
}) => {
  const page = await freshPage(context);
  await signIn(page, user.email);
  await openAccount(page);
  await baseExpect(page.getByTestId('signin-google')).toContainText('Не е свързан');

  await page.getByTestId('signin-link').click();
  // single sign-on: identity's session of this sign-in is still live, so the link page opens without a password
  await expectLinkConfirmationWithoutPassword(page);
  await page.getByRole('button', { name: 'Продължи към Google' }).click();
  await mockLogin(page, randomSubject());

  await page.waitForURL(APP_ORIGIN_RE);
  await baseExpect(page.getByTestId('google-notice-text')).toContainText(
    'Google е свързан с профила ти',
  );
  await baseExpect(page.getByTestId('signin-google')).toContainText('Свързан от');
});

test('7b. an account made with Google deletes itself after signing in at Google again', async ({
  context,
}) => {
  const page = await freshPage(context);
  const subject = randomSubject();
  await googleSignUp(page, subject);
  await openAccount(page);
  await page.getByTestId('delete-start').click();
  // no password to type: the proof is a fresh Google sign-in
  await baseExpect(page.getByTestId('delete-password')).toHaveCount(0);
  await page.getByTestId('delete-google').click();
  await page.waitForURL(/\/login\/google\/confirm/);
  await expectAccessible(page, 'Google confirmation page before deletion');
  await page.getByRole('button', { name: 'Продължи към Google' }).click();

  // another Google account proves nothing
  await mockLogin(page, randomSubject());
  await page.waitForURL(APP_ORIGIN_RE);
  await baseExpect(page.getByTestId('delete-google-notice')).toContainText('Нищо не е изтрито');

  await page.getByTestId('delete-google').click();
  await page.getByRole('button', { name: 'Продължи към Google' }).click();
  await mockLogin(page, subject);
  await page.waitForURL(APP_ORIGIN_RE);
  await baseExpect(page.getByTestId('delete-google-confirmed')).toBeVisible();
  await page.getByTestId('delete-confirm').click();
  await page.waitForURL(/\/account-deleted/);

  // the Google account no longer signs in to the deleted account: it would make a new one
  await forgetBrowser(context);
  await startGoogleFromApp(page);
  await mockLogin(page, subject);
  await page.waitForURL(/\/login\/google\/terms/);
});

test.describe('8. accessibility and keyboard', () => {
  test('axe on the sign-in page with the Google button, the terms page and the link states', async ({
    context,
    user,
    request,
  }) => {
    test.setTimeout(120_000);
    const page = await freshPage(context);

    await page.goto(LOGIN_START_URL);
    await baseExpect(page.getByRole('link', { name: GOOGLE_BUTTON })).toBeVisible();
    await expectAccessible(page, 'identity sign-in page with the Google button');

    // terms page
    await page.getByRole('link', { name: GOOGLE_BUTTON }).click();
    await mockLogin(page, randomSubject());
    await page.waitForURL(/\/login\/google\/terms/);
    await expectAccessible(page, 'Google terms page');
    // terms page after posting without the box (error state)
    await page.getByRole('checkbox').evaluate((el) => el.removeAttribute('required'));
    await page.getByRole('button', { name: 'Създай акаунт' }).click();
    await baseExpect(page.getByRole('alert')).toContainText('Нужно е да приемеш условията');
    await expectAccessible(page, 'Google terms page, box missing');

    // link-confirm state 1: matching address, password proof pending
    const subject = randomSubject();
    await registerPasswordAccount(request, addressOf(subject));
    await forgetBrowser(context);
    await startGoogleFromApp(page);
    await mockLogin(page, subject);
    await expectGoogleLinkPending(page, addressOf(subject));
    await expectAccessible(page, 'sign-in page, Google link waits for the password');

    // link-confirm state 2: the confirmation page of a link started from the account screen
    await forgetBrowser(context);
    await signIn(page, user.email);
    await openAccount(page);
    await page.getByTestId('signin-link').click();
    await expectLinkConfirmationWithoutPassword(page);
    await expectAccessible(page, 'Google link confirmation page');
  });

  test('the Google button is reachable by Tab and starts the flow with Enter', async ({
    context,
  }) => {
    const page = await freshPage(context);
    await page.goto(LOGIN_START_URL);
    const button = page.getByRole('link', { name: GOOGLE_BUTTON });
    await baseExpect(button).toBeVisible();
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      if (await button.evaluate((el) => el === document.activeElement)) break;
    }
    await baseExpect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await page.waitForURL(/localhost:8189\/google\/authorize/);
  });
});

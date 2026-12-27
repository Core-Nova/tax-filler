import { expect, test } from './base';
import { APP_ORIGIN_RE, IS_CLUSTER, SESSION_COOKIE } from './env';
import { PASSWORD, randomEmail, signIn, tokenFromMail } from './fixtures';

test(
  'sign up, confirm by mail, sign in, sign out, and the next sign in asks for the password',
  { tag: '@smoke' },
  async ({ page, context }) => {
    const email = randomEmail();

    await page.goto('/');
    await page.getByRole('link', { name: 'Създай профил' }).click();
    await page.getByRole('textbox', { name: 'Имейл' }).fill(email);
    await page.getByRole('textbox', { name: 'Парола' }).fill(PASSWORD);
    // D15: the terms are accepted with the account; the button stays disabled until the box is ticked
    await page.getByRole('checkbox', { name: /^Приемам общите условия/ }).click();
    await page.getByRole('button', { name: 'Създай профил' }).click();
    await expect(page.getByRole('heading', { name: 'Провери имейла си' })).toBeVisible();

    const token = await tokenFromMail(email);
    await page.goto(`/verify-email?token=${token}`);
    await expect(page.getByRole('heading', { name: 'Имейлът е потвърден' })).toBeVisible();

    // the app's sign-in button hands over to the identity form; signIn drives the same path
    await signIn(page, email);

    await expect(page.getByText('Данъчно задължено лице')).toBeVisible();

    const cookies = await context.cookies();
    const session = cookies.find((c) => c.name === SESSION_COOKIE);
    expect(session).toBeDefined();
    expect(session!.httpOnly).toBe(true);
    expect(session!.secure).toBe(IS_CLUSTER);
    const visible = await page.evaluate(() => document.cookie);
    expect(visible).not.toContain(session!.value);
    expect(visible).not.toContain('tf_session');

    // sign out asks first (DM07): the link opens the dialog, its confirm signs out
    await page.getByRole('link', { name: 'Изход' }).click();
    await page.getByTestId(/^(taxpayer-)?sign-out-confirm$/).click();
    await expect(page.getByRole('button', { name: 'Вход' })).toBeVisible();

    // identity keeps single sign-on, but "Sign out" ended identity's session of this sign-in too: the next "Sign in" on
    // this browser stops at identity's form and asks for the password instead of passing silently back into the app
    await page.getByRole('button', { name: 'Вход' }).click();
    await page.waitForURL((url) => !APP_ORIGIN_RE.test(url.href) && url.pathname === '/login');
    await expect(page.locator('input[name="password"]')).toBeVisible();
    expect(page.url()).not.toMatch(APP_ORIGIN_RE);
  },
);

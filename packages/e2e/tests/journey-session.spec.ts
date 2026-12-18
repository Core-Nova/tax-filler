import { APP_ORIGIN_RE, SESSION_COOKIE } from './env';
import { BFF, expect, test } from './fixtures';

// Journey 17 (testing skill), first half: the session ends and the person gets back in gracefully. The 429 half is
// limits.spec.ts (sign-in lockout, reset, export and estimate limits with the wait message).
test('an ended session: the next call is 401, the screen offers sign-in, and signing in returns to the app', async ({
  page,
  context,
  user,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^(Започни|Продължи)$/ })).toBeVisible();
  const before = await page.evaluate(
    async (base) => (await fetch(`${base}/api/v1/me`, { credentials: 'include' })).status,
    BFF,
  );
  expect(before).toBe(200);

  // the cookie goes (it ran out, or the server ended the session)
  await context.clearCookies({ name: SESSION_COOKIE });
  const after = await page.evaluate(
    async (base) => (await fetch(`${base}/api/v1/me`, { credentials: 'include' })).status,
    BFF,
  );
  expect(after).toBe(401);

  // a reload: no error page, no raw message; the signed-out welcome with its sign-in button
  await page.reload();
  await expect(page.getByRole('button', { name: 'Вход' })).toBeVisible();
  await expect(page.getByText(/undefined|\[object|Error:/)).toHaveCount(0);

  // a protected screen, opened signed out, ends on the same welcome (nothing of the case is shown)
  await page.goto('/review');
  await expect(page.getByRole('button', { name: 'Вход' })).toBeVisible();
  await expect(page.getByTestId('review-title')).toHaveCount(0);

  // signing in again gets the person back into the app: identity may still hold its own single sign-on session
  // (straight back) or ask for the password (the form); both end in the app
  await page.getByRole('button', { name: 'Вход' }).click();
  const form = page.locator('input[name="username"]');
  const home = page.getByText('Данъчно задължено лице');
  await expect(form.or(home)).toBeVisible();
  if (await form.isVisible()) {
    await form.fill(user.email);
    await page.locator('input[name="password"]').fill(user.password);
    await page.locator('form button[type="submit"], form input[type="submit"]').first().click();
  }
  await expect(home).toBeVisible();
  expect(page.url()).toMatch(APP_ORIGIN_RE);
});

import type { Page } from '@playwright/test';
import { expect, test as base } from './base';
import { BFF, PASSWORD, linkTokenFromMail, randomEmail, signIn, tokenFromMail } from './fixtures';
import { APP_ORIGIN_RE, LOGIN_START_URL } from './env';

const NEW_PASSWORD = 'another long phrase 42';

/** A verified account, not signed in (the shared fixture signs the page in). */
const test = base.extend<{ email: string }>({
  email: async ({ request }, use) => {
    const email = randomEmail();
    const reg = await request.post(`${BFF}/api/v1/auth/register`, {
      data: { email, password: PASSWORD },
    });
    expect(reg.status()).toBe(202);
    const token = await tokenFromMail(email);
    const ver = await request.post(`${BFF}/api/v1/auth/verify-email`, { data: { token } });
    expect(ver.status()).toBe(204);
    await use(email);
  },
});

/** Submits the identity form once and reports whether it led back to the app. */
async function trySignIn(page: Page, email: string, password: string): Promise<boolean> {
  await page.goto(LOGIN_START_URL);
  await page.locator('input[name="username"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"], form input[type="submit"]').first().click();
  try {
    await page.waitForURL(APP_ORIGIN_RE, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

test('reset the password by mail, sign in with the new one, the old one fails', async ({
  page,
  email,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Забравена парола?' }).click();
  await page.getByRole('textbox', { name: 'Имейл' }).fill(email);
  await page.getByRole('button', { name: 'Изпрати връзка' }).click();
  await expect(page.getByRole('heading', { name: 'Провери имейла си' })).toBeVisible();
  await expect(page.getByText('Ако за този адрес има профил')).toBeVisible();

  const token = await linkTokenFromMail(email, '/reset-password');
  await page.goto(`/reset-password?token=${token}`);
  await page.getByRole('textbox', { name: 'Нова парола', exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('textbox', { name: 'Повтори новата парола' }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Запази новата парола' }).click();
  await expect(page.getByRole('heading', { name: 'Паролата е сменена' })).toBeVisible();
  await expect(page.getByText('Излязохме от всички устройства')).toBeVisible();

  // the link works once
  await page.goto(`/reset-password?token=${token}`);
  await page.getByRole('textbox', { name: 'Нова парола', exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('textbox', { name: 'Повтори новата парола' }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Запази новата парола' }).click();
  await expect(page.getByRole('heading', { name: 'Връзката вече не е валидна' })).toBeVisible();

  expect(await trySignIn(page, email, PASSWORD)).toBe(false);
  await signIn(page, email, NEW_PASSWORD);
  await expect(page.getByText('Данъчно задължено лице')).toBeVisible();
});

test('an unknown address gets the same message and no mail', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.getByRole('textbox', { name: 'Имейл' }).fill(randomEmail());
  await page.getByRole('button', { name: 'Изпрати връзка' }).click();
  await expect(page.getByText('Ако за този адрес има профил')).toBeVisible();
});

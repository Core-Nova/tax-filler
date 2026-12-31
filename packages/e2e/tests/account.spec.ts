import { readFile } from 'node:fs/promises';
import { APP_ORIGIN_RE, LOGIN_START_URL } from './env';
import { BFF, expect, test } from './fixtures';
import { proceed, startInterview, tick } from './helpers';

/**
 * M13 and M14 end to end: a new account answers one question, downloads its data (the file holds that
 * answer, the account and no secret), deletes the account with its password, and cannot sign in again.
 * Needs identity, filing, document, submission, notification and admin services and the BFF on the code of
 * this change (the export endpoints), so restart them before running.
 */
test('answer a question, download my data, delete my account, sign-in fails', async ({
  page,
  user,
  browser,
}) => {
  // one answer: employed
  await startInterview(page);
  await tick(page, 'На трудов договор');
  await proceed(page);

  // the account screen: this device is listed and marked
  await page.goto('/');
  await page.getByRole('link', { name: 'Профил и поверителност' }).first().click();
  await expect(page.getByRole('heading', { name: 'Профил и поверителност' })).toBeVisible();
  await expect(page.getByText('✓ Това устройство', { exact: true })).toBeVisible();

  // "Download my data": a JSON attachment named by date, with the answer, the account and no secret
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Свали моите данни' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^taxfiller-export-\d{4}-\d{2}-\d{2}\.json$/);
  const text = await readFile((await download.path())!, 'utf-8');
  const file = JSON.parse(text) as {
    exportVersion: number;
    userId: string;
    identity: { account: { email: string }; mfa: { enrolled: boolean } };
    filing: { cases: { answers: Record<string, unknown> }[] };
    documents: { documents: unknown[] };
    submission: { preparations: unknown[] };
    notifications: { messages: { template: string }[] };
    support: { requests: unknown[] };
  };
  expect(file.exportVersion).toBe(1);
  expect(file.identity.account.email).toBe(user.email);
  expect(file.identity.mfa.enrolled).toBe(false);
  expect(file.filing.cases).toHaveLength(1);
  expect(file.filing.cases[0]!.answers.S1).toEqual(['employed']);
  expect(file.documents.documents).toEqual([]);
  expect(file.submission.preparations).toEqual([]);
  expect(file.support.requests).toEqual([]);
  expect(file.notifications.messages.map((m) => m.template)).toContain('verify_email');
  for (const secret of ['password', 'secret', 'hash', 'recovery']) {
    expect(text.toLowerCase()).not.toContain(secret);
  }
  await expect(page.getByText(/^Свалихме файла/)).toBeVisible();

  // "Delete my account": the explanation first, then the password, then the farewell
  await expect(page.getByText(/не може да се върне/)).toBeVisible();
  await page.getByRole('button', { name: 'Изтрий профила ми' }).click();
  await page.getByRole('textbox', { name: 'Паролата ти' }).fill('not the password');
  await page.getByRole('button', { name: 'Да, изтрий завинаги' }).click();
  await expect(page.getByText('Паролата не е вярна.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Паролата ти' }).fill(user.password);
  await page.getByRole('button', { name: 'Да, изтрий завинаги' }).click();
  await expect(page.getByRole('heading', { name: 'Профилът е изтрит' })).toBeVisible();

  // the session is gone with the account
  const me = await page.evaluate(
    async (base) => (await fetch(`${base}/api/v1/me`, { credentials: 'include' })).status,
    BFF,
  );
  expect(me).toBe(401);

  // signing in with the same address and password no longer works
  const fresh = await browser.newContext();
  try {
    const other = await fresh.newPage();
    await other.goto(LOGIN_START_URL);
    await other.locator('input[name="username"]').fill(user.email);
    await other.locator('input[name="password"]').fill(user.password);
    await Promise.all([
      other.waitForResponse((r) => r.request().method() === 'POST' && /\/login/.test(r.url())),
      other.locator('form button[type="submit"], form input[type="submit"]').first().click(),
    ]);
    await other.waitForLoadState('load');
    expect(other.url()).not.toMatch(APP_ORIGIN_RE);
    await expect(other.locator('input[name="password"]')).toBeVisible();
  } finally {
    await fresh.close();
  }
});

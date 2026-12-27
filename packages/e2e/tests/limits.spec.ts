import { test as base } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { APP_ORIGIN_RE, IS_CLUSTER, LOGIN_START_URL } from './env';
import {
  BFF,
  PASSWORD,
  expect,
  linkTokenFromMail,
  mailSubjects,
  randomEmail,
  registerUser,
  signIn,
  test,
} from './fixtures';

/**
 * P05: rate limits and lockouts against the running stack. Where each limit lives (checked in the code):
 *  - identity-service: five wrong passwords lock an account for 15 minutes (hard-coded `LoginAttemptListener`),
 *    the same for wrong passwords on account deletion (`AccountDeletionService`), a password reset clears the lock;
 *    password-reset requests 3 per address and 10 per client address an hour (silent: same 202, no mail);
 *  - BFF (apps/bff/src/rateLimit.ts, fixed window): data export 3 per user and hour, anonymous estimate 10 per
 *    client address and minute; both answer 429 with `Retry-After`. Register, verify-email and password-reset
 *    requests have no BFF limit of their own;
 *  - Kong's 5 per minute on /login exists in the cluster only (`E2E_TARGET=cluster`), the local stack has no gateway.
 * Every test uses its own synthetic accounts, so nothing here blocks another spec. Lockouts are keyed by account;
 * the estimate limit is keyed by client address and the test waits out its window before it ends.
 */
test.use({ locale: 'bg-BG' });

// one sentence for a wrong password, an unknown address and a locked account (no answer confirms an account)
const CREDENTIALS_ERROR =
  'Имейлът или паролата не са верни, или акаунтът е заключен за малко след много опити. Опитай пак след 15 минути или смени паролата.';
const LOCKED_ERROR = 'или акаунтът е заключен за малко след много опити';
const MAX_FAILURES = 5;

// the page-level `user` fixture signs in; these tests drive the sign-in form themselves
const plain = base.extend<{ account: { email: string; password: string } }>({
  account: async ({ request }, use) => use(await registerUser(request)),
});

/** Submits the identity form once with the given pair and returns the URL and the alert text, or null on success. */
async function submitLogin(page: Page, email: string, password: string): Promise<string | null> {
  await page.goto(LOGIN_START_URL);
  await page.locator('input[name="username"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"], form input[type="submit"]').first().click();
  const alert = page.getByRole('alert');
  await expect
    .poll(async () => APP_ORIGIN_RE.test(page.url()) || (await alert.count()) > 0)
    .toBe(true);
  if (APP_ORIGIN_RE.test(page.url())) return null;
  // the alert starts with a hidden "Грешка." label for screen readers
  return (await alert.innerText()).replace(/^Грешка\.\s*/, '').trim();
}

plain.describe('sign-in lockout', () => {
  plain.skip(
    IS_CLUSTER,
    'the cluster login limit (5 a minute per address) would cut the wrong-password series short',
  );

  plain(
    'five wrong passwords lock the account, even the right one is refused, a reset unlocks',
    async ({ page, account, request }) => {
      plain.setTimeout(120_000);
      // wrong passwords one to four: the credentials message, the account is not locked yet
      for (let i = 1; i < MAX_FAILURES; i += 1) {
        expect(await submitLogin(page, account.email, `wrong password ${i}`)).toBe(
          CREDENTIALS_ERROR,
        );
      }
      // the fifth wrong one is answered like the others (it sets the lock after the check)
      expect(await submitLogin(page, account.email, 'wrong password 5')).toBe(CREDENTIALS_ERROR);

      // now locked: the right password is refused with the same sentence, which names the lock
      const locked = await submitLogin(page, account.email, account.password);
      expect(locked).toContain(LOCKED_ERROR);
      expect(locked).toContain('15 минути');
      expect(page.url()).not.toMatch(APP_ORIGIN_RE);
      // and no session came out of it
      const me = await page.request.get(`${BFF}/api/v1/me`);
      expect(me.status()).toBe(401);

      // the product's way out before the 15 minutes are over: a password reset (the lock period is not configurable)
      const reset = await request.post(`${BFF}/api/v1/auth/password-reset/requests`, {
        data: { email: account.email },
      });
      expect(reset.status()).toBe(202);
      const token = await linkTokenFromMail(account.email, '/reset-password');
      await page.goto(`/reset-password?token=${token}`);
      const fresh = 'a brand new long phrase 77';
      await page.getByRole('textbox', { name: 'Нова парола', exact: true }).fill(fresh);
      await page.getByRole('textbox', { name: 'Повтори новата парола' }).fill(fresh);
      await page.getByRole('button', { name: 'Запази новата парола' }).click();
      await expect(page.getByRole('heading', { name: 'Паролата е сменена' })).toBeVisible();

      await signIn(page, account.email, fresh);
      expect((await page.request.get(`${BFF}/api/v1/me`)).status()).toBe(200);
    },
  );

  plain(
    'a locked account and an unknown address are answered with the same message',
    async ({ page, account }) => {
      plain.setTimeout(120_000);
      // five wrong passwords must not tell a stranger that an address has an account (identity-service/SKILL.md)
      for (let i = 0; i < MAX_FAILURES; i += 1) {
        await submitLogin(page, account.email, `wrong password ${i}`);
      }
      const locked = await submitLogin(page, account.email, account.password);
      const unknown = await submitLogin(page, randomEmail(), PASSWORD);
      expect(locked).toBe(unknown);
    },
  );

  plain(
    'a locked account is refused with wording that still opens with the credentials sentence',
    async ({ page, account }) => {
      plain.setTimeout(120_000);
      for (let i = 0; i < MAX_FAILURES; i += 1) {
        await submitLogin(page, account.email, `wrong password ${i}`);
      }
      expect(await submitLogin(page, account.email, account.password)).toMatch(
        /^Имейлът или паролата не са верни, или/,
      );
    },
  );

  plain(
    'the same wrong-password series on an unknown address never locks and never differs',
    async ({ page }) => {
      plain.setTimeout(120_000);
      const ghost = randomEmail();
      const seen = new Set<string | null>();
      for (let i = 0; i < MAX_FAILURES + 2; i += 1) {
        seen.add(await submitLogin(page, ghost, `wrong password ${i}`));
      }
      expect([...seen]).toEqual([CREDENTIALS_ERROR]);
    },
  );
});

/** Password-reset requests: the answer is the same for every address and every outcome, the mail is not. */
async function requestReset(request: APIRequestContext, email: string) {
  const res = await request.post(`${BFF}/api/v1/auth/password-reset/requests`, { data: { email } });
  return { status: res.status(), body: await res.json() };
}

/** How many mails for this address are password-reset mails (not the verification one). */
async function resetMails(email: string): Promise<number> {
  return (await mailSubjects(email)).filter((s) => !/ве?рифи|потвърд|verif|confirm/i.test(s))
    .length;
}

test.describe('password-reset limits', () => {
  test('over three requests an hour for one address nothing more is sent and nothing shows', async ({
    request,
  }) => {
    test.setTimeout(150_000);
    const { email } = await registerUser(request);
    const answers = [];
    for (let i = 0; i < 4; i += 1) answers.push(await requestReset(request, email));
    const unknown = await requestReset(request, randomEmail());
    // every answer, over the limit or for an unknown address, is the same 202
    for (const a of [...answers, unknown])
      expect(a).toEqual({ status: 202, body: { status: 'reset_requested' } });

    await expect.poll(() => resetMails(email), { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
    // give a fourth mail time to show up if the limit were not there
    // test-quality: allow-sleep proves that no fourth mail arrives: absence can only be shown by waiting
    await new Promise((r) => setTimeout(r, 5000));
    expect(await resetMails(email)).toBe(3);
  });

  test('the forgot-password screen shows the same neutral message for a known, a repeated and an unknown address', async ({
    page,
    request,
  }) => {
    test.setTimeout(150_000);
    const { email } = await registerUser(request);
    for (const address of [email, email, email, email, randomEmail()]) {
      await page.goto('/forgot-password');
      await page.getByRole('textbox', { name: 'Имейл' }).fill(address);
      await page.getByRole('button', { name: 'Изпрати връзка' }).click();
      await expect(page.getByRole('heading', { name: 'Провери имейла си' })).toBeVisible();
      await expect(page.getByText('Ако за този адрес има профил')).toBeVisible();
    }
  });
});

test.describe('BFF rate limits', () => {
  test('data export: the fourth download in an hour is 429 with Retry-After and the screen says so', async ({
    page,
    user,
  }) => {
    test.setTimeout(150_000);
    void user;
    for (let i = 0; i < 3; i += 1) {
      const res = await page.request.get(`${BFF}/api/v1/account/export`);
      expect(res.status(), `export ${i + 1}`).toBe(200);
    }
    const over = await page.request.get(`${BFF}/api/v1/account/export`);
    expect(over.status()).toBe(429);
    const wait = Number(over.headers()['retry-after']);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(3600);
    expect(((await over.json()) as { code: string }).code).toBe('export_rate_limited');

    // the account screen shows the documented sentence and keeps working (the client does not retry an hour-long wait)
    await page.goto('/');
    await page.getByRole('link', { name: 'Профил и поверителност' }).first().click();
    await page.getByRole('button', { name: 'Свали моите данни' }).click();
    await expect(page.getByTestId('export-error')).toContainText(
      'Данните могат да се свалят до 3 пъти на час.',
    );
  });

  plain('another account is not held by that limit', async ({ page, account }) => {
    plain.setTimeout(150_000);
    await signIn(page, account.email);
    expect((await page.request.get(`${BFF}/api/v1/account/export`)).status()).toBe(200);
  });

  test('anonymous estimate: over ten a minute from one address is 429 with Retry-After, then it recovers', async ({
    request,
  }) => {
    test.setTimeout(150_000);
    const body = { taxYear: 2025, employmentTaxable: '1000.00' };
    let blocked: Awaited<ReturnType<typeof request.post>> | undefined;
    let ok = 0;
    // a fixed window can roll over inside the series, so go on until the limit answers (at most two windows)
    for (let i = 0; i < 25 && !blocked; i += 1) {
      const res = await request.post(`${BFF}/api/v1/estimate`, { data: body });
      if (res.status() === 429) blocked = res;
      else {
        expect([200, 404, 502, 503]).toContain(res.status());
        ok += 1;
      }
    }
    expect(blocked, 'the estimate limit never answered 429').toBeDefined();
    expect(ok).toBeLessThanOrEqual(20);
    const wait = Number(blocked!.headers()['retry-after']);
    expect(wait).toBeGreaterThanOrEqual(1);
    expect(wait).toBeLessThanOrEqual(60);
    expect(((await blocked!.json()) as { code: string }).code).toBe('rate_limited');

    // leave nothing behind for the next spec: wait the window out and see the endpoint answer again
    // test-quality: allow-sleep waits out the real rate-limit window named by Retry-After so the next spec starts clean
    await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
    const again = await request.post(`${BFF}/api/v1/estimate`, { data: body });
    expect(again.status()).not.toBe(429);
  });
});

test.describe('account deletion re-authentication', () => {
  test('five wrong passwords lock the confirmation (and the account), the screen says too many tries', async ({
    page,
    user,
    browser,
  }) => {
    test.setTimeout(150_000);
    // regression: the BFF's bearer-token calls used to clear the count (`LoginAttemptListener.onSuccess`), so the sixth,
    // correct password deleted the account; only a password sign-in clears it now
    await page.goto('/');
    await page.getByRole('link', { name: 'Профил и поверителност' }).first().click();
    await page.getByRole('button', { name: 'Изтрий профила ми' }).click();
    const field = page.getByRole('textbox', { name: 'Паролата ти' });
    for (let i = 0; i < MAX_FAILURES; i += 1) {
      await field.fill(`not the password ${i}`);
      await page.getByRole('button', { name: 'Да, изтрий завинаги' }).click();
      await expect(page.getByText('Паролата не е вярна.')).toBeVisible();
    }
    // locked: even the right password is refused now, with the "too many tries" sentence
    await field.fill(user.password);
    await page.getByRole('button', { name: 'Да, изтрий завинаги' }).click();
    await expect(page.getByText('Твърде много опити. Опитай по-късно.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Профилът е изтрит' })).toHaveCount(0);

    // the lock is on the account: a new sign-in is refused with the lock wording too
    const ctx = await browser.newContext({ locale: 'bg-BG' });
    try {
      const other = await ctx.newPage();
      expect(await submitLogin(other, user.email, user.password)).toContain(LOCKED_ERROR);
    } finally {
      await ctx.close();
    }
  });
});

test.describe('gateway', () => {
  test('Kong limits /login to 5 a minute per address (cluster only)', async ({ request }) => {
    test.skip(
      !IS_CLUSTER,
      'the local dev stack has no Kong; the cluster run (E2E_TARGET=cluster) covers it',
    );
    test.setTimeout(180_000);
    const statuses: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      statuses.push((await request.get(LOGIN_START_URL, { maxRedirects: 0 })).status());
    }
    expect(statuses).toContain(429);
  });
});

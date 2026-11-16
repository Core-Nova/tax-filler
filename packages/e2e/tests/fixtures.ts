import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';

export const BFF = 'http://localhost:8080';
const MAILPIT = 'http://localhost:8025';
export const PASSWORD = 'correct horse battery';

export function randomEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

/** Reads the verification token out of the mail Mailpit caught for this address. */
export async function tokenFromMail(email: string): Promise<string> {
  for (let i = 0; i < 40; i += 1) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const list = (await res.json()) as { messages?: { ID: string }[] };
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = (await fetch(`${MAILPIT}/api/v1/message/${id}`).then((r) => r.json())) as {
        Text?: string;
      };
      const token = /verify-email\?token=([A-Za-z0-9_-]+)/.exec(msg.Text ?? '')?.[1];
      if (token) return token;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no verification mail for ${email}`);
}

/** Signs in through the real identity form so the browser context holds the session cookie. */
export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto(`${BFF}/api/v1/auth/login`);
  await page.locator('input[name="username"]').fill(email);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"], form input[type="submit"]').first().click();
  await page.waitForURL(/localhost:8082/);
}

export const test = base.extend<{ user: { email: string; password: string } }>({
  user: async ({ request }, use) => {
    const email = randomEmail();
    const reg = await request.post(`${BFF}/api/v1/auth/register`, {
      data: { email, password: PASSWORD },
    });
    expect(reg.status()).toBe(202);
    const token = await tokenFromMail(email);
    const ver = await request.post(`${BFF}/api/v1/auth/verify-email`, { data: { token } });
    expect(ver.status()).toBe(204);
    await use({ email, password: PASSWORD });
  },
  page: async ({ page, user }, use) => {
    await signIn(page, user.email);
    await use(page);
  },
});

export { expect };

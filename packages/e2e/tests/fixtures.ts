import { expect, test as base } from './base';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import {
  API_URL as BFF,
  APP_ORIGIN_RE,
  IS_CLUSTER,
  LOGIN_START_URL,
  MAILPIT_URL as MAILPIT,
} from './env';

export { BFF };
export const PASSWORD = 'correct horse battery';

export function randomEmail(): string {
  return `e2e-${randomUUID()}@example.test`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Reads the token out of the newest mail Mailpit caught for this address whose text holds the
 * link `<path>?token=...` (the address can have several mails: verification, then reset).
 */
export async function linkTokenFromMail(
  email: string,
  path: string,
  param = 'token',
): Promise<string> {
  const pattern = new RegExp(`${escapeRegExp(path)}\\?${param}=([A-Za-z0-9_-]+)`);
  // Up to 30 s: under parallel runs on a freshly started stack the outbox and the mail hop can take over 10 s.
  for (let i = 0; i < 120; i += 1) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const list = (await res.json()) as { messages?: { ID: string }[] };
    for (const { ID } of list.messages ?? []) {
      const msg = (await fetch(`${MAILPIT}/api/v1/message/${ID}`).then((r) => r.json())) as {
        Text?: string;
      };
      const token = pattern.exec(msg.Text ?? '')?.[1];
      if (token) return token;
    }
    // test-quality: allow-sleep polls Mailpit for the mail until it arrives
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no mail with ${path} for ${email}`);
}

/** The subjects of every mail Mailpit caught for this address, newest first. */
export async function mailSubjects(email: string): Promise<string[]> {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
  const list = (await res.json()) as { messages?: { Subject?: string }[] };
  return (list.messages ?? []).map((m) => m.Subject ?? '');
}

/** Reads the verification token out of the mail Mailpit caught for this address. */
export function tokenFromMail(email: string): Promise<string> {
  return linkTokenFromMail(email, 'verify-email');
}

const LOGIN_BUDGET = 5; // Kong: 5 requests per minute per IP on /login (form GET + POST each count)
const WINDOW_MS = 61_000;
const loginHits: number[] = [];
// test-quality: allow-sleep rate-limit pacing helper: Kong counts requests per real minute
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Cluster only: waits until two more /login requests fit in the rate-limit budget. */
async function waitForLoginBudget(): Promise<void> {
  if (!IS_CLUSTER) return;
  for (;;) {
    // test-quality: allow-clock tracks the real login rate-limit window of the gateway
    const now = Date.now();
    while (loginHits.length > 0 && now - loginHits[0]! > WINDOW_MS) loginHits.shift();
    if (loginHits.length + 2 <= LOGIN_BUDGET) return;
    // test-quality: allow-sleep waits for the real login rate-limit window of the gateway to free up
    await sleep(loginHits[0]! + WINDOW_MS - now + 50);
  }
}

/**
 * Signs in through the real identity form so the browser context holds the session cookie.
 * In the cluster it paces itself under the login rate limit and retries on 429.
 */
export async function signIn(
  page: Page,
  email: string,
  password: string = PASSWORD,
): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await waitForLoginBudget();
    // test-quality: allow-clock tracks the real login rate-limit window of the gateway
    loginHits.push(Date.now());
    const form = await page.goto(LOGIN_START_URL);
    if (form?.status() === 429) {
      // test-quality: allow-sleep waits the Retry-After the rate limiter names, on the real clock
      await sleep(Number(form.headers()['retry-after'] ?? 60) * 1000);
      continue;
    }
    await page.locator('input[name="username"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    // test-quality: allow-clock tracks the real login rate-limit window of the gateway
    loginHits.push(Date.now());
    const [submit] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          /\/login(\?|$)/.test(new URL(r.url()).pathname + new URL(r.url()).search),
      ),
      page.locator('form button[type="submit"], form input[type="submit"]').first().click(),
    ]);
    if (submit.status() === 429) {
      // test-quality: allow-sleep waits the Retry-After the rate limiter names, on the real clock
      await sleep(Number(submit.headers()['retry-after'] ?? 60) * 1000);
      continue;
    }
    await page.waitForURL(APP_ORIGIN_RE);
    return;
  }
  throw new Error('sign-in kept hitting the login rate limit');
}

/**
 * Client flags the journeys pin, whatever the server says. The journeys walk one question per
 * screen, so the desktop block page (QX05) is off here; block-page.spec.ts turns it on. The health-data consent (V13)
 * puts a screen without a question before the disability question, so it is off too; health-consent.spec.ts and the
 * disabled child of children.spec.ts turn it on.
 */
export const PINNED_FLAGS: Record<string, boolean> = {
  'questionnaire.desktop_block_page': false,
  'consent.health_data': false,
};

/**
 * Rewrites the flags the app receives with the given values on top: the flags snapshot (`GET /api/v1/flags`) and the
 * flags part of the bootstrap answer (`GET /api/v1/bootstrap`, GQ06), which is what the app loads at entry.
 */
export async function pinFlags(page: Page, pinned: Record<string, boolean>): Promise<void> {
  await page.route(/\/api\/v1\/flags(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { flags: Record<string, unknown>; revision: number };
    await route.fulfill({ response: res, json: { ...body, flags: { ...body.flags, ...pinned } } });
  });
  await page.route(/\/api\/v1\/bootstrap(\?|$)/, async (route) => {
    const res = await route.fetch();
    if (res.status() !== 200) return route.fulfill({ response: res });
    const body = (await res.json()) as {
      flags?: { status: string; value?: { flags: Record<string, unknown> } };
    };
    const part = body.flags;
    if (part?.status === 'ok' && part.value) {
      part.value = { ...part.value, flags: { ...part.value.flags, ...pinned } };
    }
    return route.fulfill({ response: res, json: body });
  });
}

/** Registers a new account through the BFF and verifies its address from the mail Mailpit caught. */
export async function registerUser(
  request: APIRequestContext,
): Promise<{ email: string; password: string }> {
  const email = randomEmail();
  const reg = await request.post(`${BFF}/api/v1/auth/register`, {
    data: { email, password: PASSWORD },
  });
  expect(reg.status()).toBe(202);
  const token = await tokenFromMail(email);
  const ver = await request.post(`${BFF}/api/v1/auth/verify-email`, { data: { token } });
  expect(ver.status()).toBe(204);
  return { email, password: PASSWORD };
}

export const test = base.extend<{
  user: { email: string; password: string };
  flags: Record<string, boolean>;
}>({
  flags: [PINNED_FLAGS, { option: true }],
  user: async ({ request }, use) => {
    await use(await registerUser(request));
  },
  page: async ({ page, user, flags }, use) => {
    await pinFlags(page, flags);
    await signIn(page, user.email);
    await use(page);
  },
});

export { expect };

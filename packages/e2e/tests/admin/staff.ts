import type { Browser, Locator, Page } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ADMIN_URL, IS_CLUSTER } from '../env';
import { freshCode, type Account } from '../firm/identity';

/**
 * Staff accounts of the admin panel (X20). identity-service's dev profile seeds admin@, support@ and analyst@example.test
 * with random passwords into the git-ignored `dev-admins.env` at the repository root (`DevSeedRunner`); nothing is made
 * here. Staff must use a second factor: the first browser sign-in of an account enrols it, and the secret is kept in the
 * temp folder (outside the repository) for the next run. `E2E_<ROLE>_TOTP_SECRET` overrides it.
 */
export type StaffRole = 'ADMIN' | 'SUPPORT' | 'ANALYST';

export interface StaffAccount extends Omit<Account, 'totpSecret'> {
  role: StaffRole;
  /** Where the enrolled secret is kept between runs. */
  keep: string;
  totpSecret?: string | undefined;
}

// test-quality: allow-sleep a one-time code is valid once per 30 s step; the real identity service keeps time
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function envValue(text: string, key: string): string {
  return new RegExp(`^${key}=(.*)$`, 'm').exec(text)?.[1]?.trim() ?? '';
}

export function devStaff(role: StaffRole): StaffAccount {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const text = readFileSync(path.resolve(here, '../../../../dev-admins.env'), 'utf8');
  // the ADMIN file name is the one tests/firm/identity.ts already uses, so both share one enrolment
  const keep = path.join(
    os.tmpdir(),
    role === 'ADMIN'
      ? 'taxfiller-e2e-admin-totp.txt'
      : `taxfiller-e2e-${role.toLowerCase()}-totp.txt`,
  );
  const totpSecret =
    process.env[`E2E_${role}_TOTP_SECRET`] ??
    (existsSync(keep) ? readFileSync(keep, 'utf8').trim() : undefined);
  return {
    role,
    keep,
    email: envValue(text, `DEV_${role}_EMAIL`),
    password: envValue(text, `DEV_${role}_PASSWORD`),
    totpSecret,
  };
}

const onAdminOrigin = (url: URL) => url.origin === new URL(ADMIN_URL).origin;

async function submit(page: Page): Promise<void> {
  await page.locator('form button[type="submit"], form input[type="submit"]').first().click();
}

/** First sign-in of the account: read the secret from the enrolment page, confirm with a code, pass the recovery codes. */
async function enrol(page: Page, account: StaffAccount): Promise<void> {
  const secret = (await page.locator('#secret').innerText()).trim();
  account.totpSecret = secret;
  writeFileSync(account.keep, secret);
  await page.locator('input[name="code"]').fill(await freshCode(secret));
  await submit(page);
  // the page with the recovery codes: continue without keeping them (synthetic staff account)
  await page.waitForURL((url) => url.pathname.startsWith('/login/otp') || onAdminOrigin(url));
  if (!onAdminOrigin(new URL(page.url()))) await submit(page);
}

async function enterCode(page: Page, account: StaffAccount): Promise<void> {
  if (!account.totpSecret) {
    throw new Error(
      `${account.role} has a second factor but its secret is not known: set E2E_${account.role}_TOTP_SECRET, or reset the account by deleting dev-admins.env and the dev database`,
    );
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.locator('input[name="code"]').fill(await freshCode(account.totpSecret));
    await submit(page);
    try {
      await page.waitForURL(onAdminOrigin, { timeout: 8000 });
      return;
    } catch {
      // test-quality: allow-sleep that time step was used by an earlier process: wait for the next one
      await sleep(31_000);
    }
  }
  throw new Error(`the second factor of ${account.role} was refused`);
}

/** Opens the admin origin (it redirects to identity), signs in with password and second factor, and waits for the panel. */
export async function signInStaff(page: Page, account: StaffAccount): Promise<void> {
  await page.goto(ADMIN_URL);
  await page.locator('input[name="username"]').fill(account.email);
  await page.locator('input[name="password"]').fill(account.password);
  await submit(page);
  await page.waitForURL((url) => url.pathname.startsWith('/login/otp') || onAdminOrigin(url));
  const here = new URL(page.url());
  if (here.pathname === '/login/otp/enrol') await enrol(page, account);
  else if (here.pathname.startsWith('/login/otp')) await enterCode(page, account);
  await page.waitForURL(onAdminOrigin);
  await page.getByRole('navigation', { name: 'Sections' }).waitFor();
}

/** A fresh desktop-sized browser context on the admin origin, signed in as the role. The caller closes it. */
export async function staffSession(browser: Browser, role: StaffRole) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'en-GB',
    ignoreHTTPSErrors: IS_CLUSTER,
  });
  const page = await context.newPage();
  await signInStaff(page, devStaff(role));
  return { context, page };
}

export const sectionsNav = (page: Page): Locator =>
  page.getByRole('navigation', { name: 'Sections' });

export interface AdminAnswer {
  status: number;
  body: unknown;
}

/**
 * One call to the panel's own API from inside the page (same origin, session cookie, the `x-csrf-token` of
 * `/api/admin/me` on changes), like the app does it.
 */
export async function callAdmin(
  page: Page,
  method: 'GET' | 'PUT' | 'POST',
  apiPath: string,
  body?: unknown,
): Promise<AdminAnswer> {
  return page.evaluate(
    async (call) => {
      const headers: Record<string, string> = { accept: 'application/json' };
      if (call.method !== 'GET') {
        const me = await fetch('/api/admin/me', { credentials: 'same-origin' });
        headers['x-csrf-token'] = ((await me.json()) as { csrfToken: string }).csrfToken;
        headers['content-type'] = 'application/json';
      }
      const init: RequestInit = { method: call.method, headers, credentials: 'same-origin' };
      if (call.body !== undefined) init.body = JSON.stringify(call.body);
      const res = await fetch(call.path, init);
      const text = await res.text();
      let parsed: unknown = text;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        // not JSON: keep the text
      }
      return { status: res.status, body: parsed };
    },
    { method, path: apiPath, body },
  );
}

/** Opens a section by its navigation link (client-side, like a person), not by address. */
export async function openSection(page: Page, label: string): Promise<void> {
  await sectionsNav(page).getByRole('link', { name: label, exact: true }).click();
  await page.getByRole('heading', { level: 1 }).first().waitFor();
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the services' JSON bodies are read field by field in the journey */
import type { Page } from '@playwright/test';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MAILPIT_URL } from '../env';
import { PASSWORD, linkTokenFromMail } from '../fixtures';

/**
 * Sign-in and account set-up for the firm journey, straight against identity-service (no browser):
 * the authorization-code flow with the public mobile client (PKCE) or the admin client, the second factor
 * (TOTP, RFC 6238) and the accounts the firm is made of. Synthetic data only.
 */
export const IDENTITY = process.env.E2E_IDENTITY_URL ?? 'http://localhost:8081';

const MOBILE = { id: 'taxfiller-mobile', redirect: 'http://localhost:8082/auth/callback' };
const ADMIN = {
  id: 'taxfiller-admin',
  secret: process.env.ADMIN_CLIENT_SECRET ?? 'dev-admin-client-secret',
  redirect: process.env.ADMIN_REDIRECT_URI ?? 'http://localhost:8080/api/admin/auth/callback',
};

// test-quality: allow-sleep polling helper: one-time codes tick on the real 30 s clock of the identity service
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- TOTP ------------------------------------------------------------------------------------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of text.toUpperCase().replace(/[= ]/g, '')) {
    value = (value << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(bin % 1_000_000).padStart(6, '0');
}

const lastStep = new Map<string, number>();

/** A code the server has not seen yet: a time step is usable once, so this waits for the next one when needed. */
export async function freshCode(secret: string): Promise<string> {
  for (;;) {
    // test-quality: allow-clock the one-time-code step is the real time divided by 30 s, as the server computes it
    const step = Math.floor(Date.now() / 30_000);
    if (step > (lastStep.get(secret) ?? 0)) {
      lastStep.set(secret, step);
      return totpAt(secret, step);
    }
    // test-quality: allow-sleep waits for the next 30 s one-time-code step on the real clock
    await sleep(1000);
  }
}

// --- the authorization-code flow ----------------------------------------------------------
export interface Tokens {
  accessToken: string;
  refreshToken?: string | undefined;
}

export interface Account {
  email: string;
  password: string;
  userId?: string;
  totpSecret?: string;
}

class Jar {
  private readonly cookies = new Map<string, string>();
  async fetch(target: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers ?? {});
    if (this.cookies.size)
      headers.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    const res = await fetch(target, { ...init, headers, redirect: 'manual' });
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(';');
      const i = pair!.indexOf('=');
      this.cookies.set(pair!.slice(0, i).trim(), pair!.slice(i + 1).trim());
    }
    return res;
  }
}

const csrfOf = (html: string) => /name="_csrf"[^>]*value="([^"]+)"/.exec(html)?.[1] ?? '';
const form = (fields: Record<string, string>) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html' },
  body: new URLSearchParams(fields).toString(),
});

interface FlowClient {
  id: string;
  secret?: string;
  redirect: string;
}

async function signInWith(client: FlowClient, account: Account, scope = 'openid'): Promise<Tokens> {
  const jar = new Jar();
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const authorize = new URL(`${IDENTITY}/oauth2/authorize`);
  Object.entries({
    response_type: 'code',
    client_id: client.id,
    redirect_uri: client.redirect,
    scope,
    state: 'e2e',
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).forEach(([k, v]) => authorize.searchParams.set(k, v));

  let next: string = authorize.toString();
  let method: 'GET' | 'POST' = 'GET';
  for (let hop = 0; hop < 25; hop += 1) {
    if (next.startsWith(client.redirect)) break;
    const res = await jar.fetch(next, { headers: { accept: 'text/html' } });
    if (res.status >= 300 && res.status < 400) {
      next = new URL(res.headers.get('location')!, next).toString();
      continue;
    }
    const html = await res.text();
    const here = new URL(next);
    const csrf = csrfOf(html);
    let post: Response;
    if (here.pathname === '/login') {
      post = await jar.fetch(
        next,
        form({ username: account.email, password: account.password, _csrf: csrf }),
      );
    } else if (here.pathname === '/login/otp') {
      if (!account.totpSecret) throw new Error(`${account.email} needs a code but has no secret`);
      post = await jar.fetch(
        `${IDENTITY}/login/otp`,
        form({ code: await freshCode(account.totpSecret), _csrf: csrf }),
      );
    } else if (here.pathname === '/login/otp/enrol') {
      const secret = /id="secret">([A-Z2-7]+)</.exec(html)?.[1];
      if (!secret) throw new Error('enrolment page without a secret');
      account.totpSecret = secret;
      post = await jar.fetch(
        `${IDENTITY}/login/otp/enrol`,
        form({ code: await freshCode(secret), _csrf: csrf }),
      );
      const recovery = await post.text();
      if (post.status === 200) {
        post = await jar.fetch(`${IDENTITY}/login/otp/done`, form({ _csrf: csrfOf(recovery) }));
      }
    } else {
      throw new Error(
        `unexpected page ${here.pathname} (${res.status}) while signing in ${account.email}`,
      );
    }
    if (here.pathname === '/login/otp' && post.status === 401 && hop < 20) {
      // test-quality: allow-sleep a one-time code step is used once: the next 30 s step must start on the real clock
      await sleep(31_000); // that time step was used by an earlier process: wait for the next one
      continue;
    }
    if (post.status < 300 || post.status >= 400)
      throw new Error(`${here.pathname} answered ${post.status}`);
    next = new URL(post.headers.get('location')!, next).toString();
    method = 'GET';
  }
  void method;
  const code = new URL(next).searchParams.get('code');
  if (!code) throw new Error(`no authorization code for ${account.email}: ${next}`);
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded' };
  const body: Record<string, string> = {
    grant_type: 'authorization_code',
    code,
    redirect_uri: client.redirect,
    code_verifier: verifier,
  };
  if (client.secret)
    headers.authorization = `Basic ${Buffer.from(`${client.id}:${client.secret}`).toString('base64')}`;
  else body.client_id = client.id;
  const res = await fetch(`${IDENTITY}/oauth2/token`, {
    method: 'POST',
    headers,
    body: new URLSearchParams(body).toString(),
  });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string };
  if (!json.access_token)
    throw new Error(`token request answered ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  return { accessToken: json.access_token, refreshToken: json.refresh_token };
}

/** A member's or taxpayer's token (public mobile client, PKCE). */
export const signInMobile = (account: Account) => signInWith(MOBILE, account);

/** An admin token (the admin client; the account must be staff and will enrol its second factor on first use). */
export const signInAdmin = (account: Account) => signInWith(ADMIN, account);

// --- the accounts ----------------------------------------------------------------------------
function envValue(text: string, key: string): string {
  return new RegExp(`^${key}=(.*)$`, 'm').exec(text)?.[1]?.trim() ?? '';
}

export function devAdmin(): Account {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = path.resolve(here, '../../../../dev-admins.env');
  const text = readFileSync(file, 'utf8');
  // the admin enrols its second factor once, on first sign-in; the secret is kept here (outside the repository)
  const keep = path.join(os.tmpdir(), 'taxfiller-e2e-admin-totp.txt');
  const totpSecret =
    process.env.E2E_ADMIN_TOTP_SECRET ??
    (existsSync(keep) ? readFileSync(keep, 'utf8').trim() : undefined);
  return {
    email: envValue(text, 'DEV_ADMIN_EMAIL'),
    password: envValue(text, 'DEV_ADMIN_PASSWORD'),
    totpSecret,
    keep,
  } as Account;
}

// eslint-disable-next-line max-params -- a thin fetch wrapper: service, token, verb, path, body, headers
export async function api(
  base: string,
  token: string,
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: any; etag: string | null }> {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined
        ? {}
        : { 'content-type': headers['content-type'] ?? 'application/json' }),
      ...headers,
    },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, body: json, etag: res.headers.get('etag') };
}

/** A verified account with a made-up address and the second factor switched on (self-service API). */
export async function newAccount(label: string, withMfa = true): Promise<Account> {
  const email = `e2e-firm-${label}-${randomUUID()}@example.test`;
  const account: Account = { email, password: PASSWORD };
  const reg = await fetch(`${IDENTITY}/v1/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (reg.status !== 202) throw new Error(`register ${label}: ${reg.status}`);
  const token = await linkTokenFromMail(email, 'verify-email');
  const verify = await fetch(`${IDENTITY}/v1/users/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (verify.status !== 204) throw new Error(`verify ${label}: ${verify.status}`);
  const tokens = await signInMobile(account);
  const me = await api(IDENTITY, tokens.accessToken, 'GET', '/v1/users/me');
  account.userId = me.body?.id;
  if (!withMfa) return account;
  const enrol = await api(IDENTITY, tokens.accessToken, 'POST', '/v1/users/me/mfa/enrol');
  if (enrol.status !== 200)
    throw new Error(`mfa enrol ${label}: ${enrol.status} ${JSON.stringify(enrol.body)}`);
  account.totpSecret = enrol.body.secret;
  const activate = await api(IDENTITY, tokens.accessToken, 'POST', '/v1/users/me/mfa/activate', {
    code: await freshCode(account.totpSecret!),
  });
  if (activate.status !== 200) throw new Error(`mfa activate ${label}: ${activate.status}`);
  return account;
}

/** V46: each accountant document at the version the service serves now, as a person who read it would send it. */
export async function acceptancesOf(
  ...documents: ('accountant-terms' | 'data-processing-addendum')[]
): Promise<{ document: string; version: string }[]> {
  return Promise.all(
    documents.map(async (document) => {
      const res = await fetch(`${IDENTITY}/v1/legal/${document}`);
      const version = res.headers.get('legal-version');
      if (!res.ok || !version) throw new Error(`legal ${document}: ${String(res.status)}`);
      return { document, version };
    }),
  );
}

/** The accountant profile of the account, asked for through identity (owner in person), waiting for staff. */
export async function submitAccountantProfile(target: Account, displayName: string): Promise<void> {
  const tokens = await signInMobile(target);
  const res = await api(IDENTITY, tokens.accessToken, 'POST', '/v1/users/me/accountant-profile', {
    displayName,
    registrationNumber: null,
    acceptances: await acceptancesOf('accountant-terms'),
  });
  if (res.status >= 300 && res.body?.code !== 'accountant_profile_locked')
    throw new Error(`accountant profile: ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
}

/** An admin token (its second factor is kept for the next run) and the id of the account with this address. */
async function adminSessionFor(admin: Account, email: string) {
  const tokens = await signInAdmin(admin);
  const keep = (admin as Account & { keep?: string }).keep;
  if (keep && admin.totpSecret) writeFileSync(keep, admin.totpSecret);
  const found = await api(
    IDENTITY,
    tokens.accessToken,
    'GET',
    `/v1/admin/users?email=${encodeURIComponent(email)}`,
  );
  const id = found.body?.users?.[0]?.id;
  if (!id)
    throw new Error(
      `admin lookup of ${email}: ${found.status} ${JSON.stringify(found.body).slice(0, 200)}`,
    );
  return { token: tokens.accessToken, id: id as string };
}

/** Staff verify the accountant profile the account asked for; that also gives the ACCOUNTANT role (N01). */
export async function approveAccountant(admin: Account, target: Account): Promise<void> {
  const { token, id } = await adminSessionFor(admin, target.email);
  const res = await api(IDENTITY, token, 'POST', `/v1/admin/accountants/${id}/approve`);
  // approving a profile that is already verified is a no-op for this helper's callers
  if (res.status >= 300 && res.body?.code !== 'transition_not_allowed')
    throw new Error(`approve accountant: ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
}

/**
 * Makes the account an accountant: it submits the profile (identity refuses the ACCOUNTANT role without a verified
 * one) and an admin token with its second factor approves it.
 */
export async function grantAccountant(admin: Account, target: Account): Promise<void> {
  await submitAccountantProfile(target, 'E2E Test Accountant');
  await approveAccountant(admin, target);
}

export { MAILPIT_URL };

/**
 * Signs a firm member in through the browser: password, then the second-factor page (a code the server has not seen
 * yet; if it still refuses, the step was used by an earlier process, so wait for the next one). An account without a
 * second factor (a portal contact) is in after the password.
 */
export async function uiSignIn(page: Page, account: Account, startUrl: string, appOrigin: RegExp) {
  await page.goto(startUrl);
  await page.locator('input[name="username"]').fill(account.email);
  await page.locator('input[name="password"]').fill(account.password);
  await page.locator('form button[type="submit"], form input[type="submit"]').first().click();
  if (!account.totpSecret) {
    await page.waitForURL(appOrigin, { timeout: 15_000 });
    return;
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (appOrigin.test(page.url())) return; // already in the app: a retry would type a code into the wrong page
    await page.locator('input[name="code"]').fill(await freshCode(account.totpSecret!));
    await page.locator('form button[type="submit"]').first().click();
    try {
      await page.waitForURL(appOrigin, { timeout: 8000 });
      return;
    } catch {
      if (appOrigin.test(page.url())) return; // reached the app just after the wait gave up
      // test-quality: allow-sleep a one-time code step is used once: the next 30 s step must start on the real clock
      await sleep(31_000);
    }
  }
  throw new Error(`the second factor of ${account.email} was refused`);
}

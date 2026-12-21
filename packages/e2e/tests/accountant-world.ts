import type { APIRequestContext, Browser, BrowserContext, Page } from '@playwright/test';

import { devAdmin, grantAccountant } from './firm/identity';
import {
  BFF,
  PINNED_FLAGS,
  expect,
  linkTokenFromMail,
  pinFlags,
  registerUser,
  signIn,
} from './fixtures';

/**
 * What the accountant-network specs share besides accountant-network.spec.ts itself (health-consent.spec.ts,
 * accountant-mobile-walkthrough.spec.ts): the client flags of the network, a call to the BFF with the page's own session,
 * a verified accountant made through identity's APIs (the dev admin of `dev-admins.env` approves the profile), a second
 * browser, and the invitation from the taxpayer's page to the accountant's accepted grant. Synthetic data only.
 */
export const NETWORK: Record<string, boolean> = {
  ...PINNED_FLAGS,
  'accountant.network': true,
  'accountant.workspace_clients': true,
};

export interface Reply {
  status: number;
  body: unknown;
}

/** A call to the BFF with the page's own session cookie and its CSRF token, like the app makes it. */
export async function bffCall(
  page: Page,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
): Promise<Reply> {
  const headers: Record<string, string> = {};
  if (method !== 'GET') {
    const me = await page.request.get(`${BFF}/api/v1/me`);
    headers['x-csrf-token'] = ((await me.json()) as { csrfToken: string }).csrfToken;
  }
  const res = await page.request.fetch(`${BFF}${path}`, { method, headers });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON: keep the text */
  }
  return { status: res.status(), body };
}

/** A second browser with its own cookies, the given client flags and a person signed in. */
export async function signedInContext(
  browser: Browser,
  email: string,
  flags: Record<string, boolean> = NETWORK,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await pinFlags(page, flags);
  await signIn(page, email);
  return { context, page };
}

/** An account whose accountant profile staff (the dev admin) have verified; sign it in afterwards, so its token has the tier. */
export async function verifiedAccountant(
  request: APIRequestContext,
): Promise<{ email: string; password: string }> {
  const user = await registerUser(request);
  await grantAccountant(devAdmin(), user);
  return user;
}

/** The taxpayer invites the accountant on the delegations screen; returns the code of the mailed link. */
export async function inviteAccountant(taxpayer: Page, accountantEmail: string): Promise<string> {
  await taxpayer.goto('/delegations');
  await taxpayer.getByTestId('invite-open').click();
  await taxpayer.getByTestId('invite-email').fill(accountantEmail);
  for (const scope of ['case:write', 'documents:write', 'filing:prepare']) {
    await taxpayer.getByTestId(`invite-scope-${scope}`).click();
  }
  await taxpayer.getByTestId('invite-send').click();
  await expect(taxpayer.getByTestId('delegations-notice')).toBeVisible();
  await expect(taxpayer.getByTestId(/^invitation-[0-9a-f-]{36}$/)).toHaveCount(1);
  return linkTokenFromMail(accountantEmail, '/accountant/invitations/accept', 'code');
}

/** The accountant opens the mailed link and accepts; the screen then says it is done. */
export async function acceptInvitation(accountant: Page, code: string): Promise<void> {
  await accountant.goto(`/accountant/invitations/accept?code=${code}`);
  await accountant.getByTestId('accept-submit').click();
  await expect(accountant.getByTestId('accept-done')).toBeVisible();
}

/** The grant of the accountant's only client (from the BFF) and the click that opens that client's return. */
export async function openOnlyClient(accountant: Page): Promise<string> {
  await accountant.goto('/accountant/clients');
  const clients = await bffCall(accountant, 'GET', '/api/v1/clients');
  const { clients: held } = clients.body as { clients: { grantId: string }[] };
  const grantId = held[0]?.grantId ?? '';
  await accountant.getByTestId(`client-open-${grantId}`).click();
  await expect(accountant.getByTestId('acting-banner')).toBeVisible();
  return grantId;
}

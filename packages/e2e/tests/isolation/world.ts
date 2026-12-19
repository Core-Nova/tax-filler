/* eslint-disable @typescript-eslint/no-explicit-any -- the BFF's JSON bodies are read field by field */
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { Synthetic } from '../../../test-data/src/index';
import { APP_ORIGIN_RE, LOGIN_START_URL } from '../env';
import { BFF, expect, linkTokenFromMail, registerUser, signIn } from '../fixtures';
import {
  type Account,
  api,
  devAdmin,
  grantAccountant,
  newAccount,
  signInAdmin,
  uiSignIn,
} from '../firm/identity';
import { SVC } from '../firm/world';

/**
 * The world of AC12: one accountant (own solo workspace, accountant tier) and, around them, a managed client
 * (made by the workspace, no account), a personal client who gave the accountant a grant (PV10), and a third person
 * who has nothing to do with either. Every person has one case with one typed document carrying a marker that no
 * other person's data holds, so a leak shows up as a marker in a body. Synthetic data only.
 */
export const YEAR = 2025;
const EIK = '123456786'; // synthetic company number with a valid check digit

export interface Reply {
  status: number;
  body: any;
}

/** A call to the BFF with the page's own session cookie and its CSRF token, like the app makes it. */
export async function bff(
  page: Page,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  options: { data?: unknown; ifMatch?: string } = {},
): Promise<Reply> {
  const headers: Record<string, string> = {};
  if (method !== 'GET') {
    const me = await page.request.get(`${BFF}/api/v1/me`);
    headers['x-csrf-token'] = ((await me.json()) as { csrfToken: string }).csrfToken;
  }
  if (options.ifMatch) headers['if-match'] = options.ifMatch;
  const res = await page.request.fetch(`${BFF}${path}`, {
    method,
    headers,
    ...(options.data === undefined ? {} : { data: options.data }),
  });
  const text = await res.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON: keep the text */
  }
  return { status: res.status(), body };
}

export interface Person {
  label: string;
  email: string;
  id: string;
  context: BrowserContext;
  page: Page;
}

export interface Client {
  /** the person's id (the taxpayer id; the managed client's taxpayer id) */
  taxpayerId: string;
  caseId: string;
  documentId: string;
  /** appears in the typed document only */
  marker: string;
}

export interface World {
  accountant: Person & { account: Account };
  workspaceId: string;
  managed: Client;
  personal: Client & { person: Person; grantId: string };
  stranger: Client & { person: Person };
  /** every marker and id of the three clients, to look for in bodies that must not hold them */
  all: Record<'managed' | 'personal' | 'stranger', string[]>;
}

const synthetic = new Synthetic(12);

export const markerFor = (label: string) =>
  `Isolation-${label}-${Math.random().toString(36).slice(2, 8)}`;

/** The marker, the case, the document and the taxpayer ids of one client: what must not show in another's reply. */
export function secretsOf(c: Client): string[] {
  return [c.marker, c.caseId, c.documentId, c.taxpayerId];
}

/** Not the caller's: refused (403 or 404), and the body names nothing of the other person. */
export function expectRefused(
  reply: Reply,
  what: string,
  secrets: string[] = [],
  also: number[] = [],
): void {
  const shown = `${what}: ${reply.status} ${JSON.stringify(reply.body).slice(0, 160)}`;
  expect([403, 404, ...also], shown).toContain(reply.status);
  expectNoSecrets(reply, what, secrets);
}

/** A body that holds none of the strings (a marker, a case id, a document id). */
export function expectNoSecrets(reply: Reply, what: string, secrets: string[]): void {
  const text = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? '');
  for (const secret of secrets) {
    expect(text.includes(secret), `${what} leaks ${secret.slice(0, 8)}...`).toBe(false);
  }
}

/** Waits until the call stops answering 200 (a revoked grant, a withdrawn custody); returns the seconds it took. */
export async function secondsUntilRefused(
  page: Page,
  path: string,
  limitSeconds: number,
): Promise<number> {
  // test-quality: allow-clock measures the real seconds a revocation takes to reach the live services
  const started = Date.now();
  for (;;) {
    const reply = await bff(page, 'GET', path);
    if (reply.status !== 200) {
      expect([403, 404], `${path}: ${reply.status}`).toContain(reply.status);
      // test-quality: allow-clock measures the real seconds a revocation takes to reach the live services
      return Math.round((Date.now() - started) / 1000);
    }
    // test-quality: allow-clock measures the real seconds a revocation takes to reach the live services
    const waited = (Date.now() - started) / 1000;
    expect(waited, `${path} still answers 200 after ${Math.round(waited)} s`).toBeLessThan(
      limitSeconds,
    );
    // test-quality: allow-sleep poll interval while a revocation propagates through the live services
    await new Promise((r) => setTimeout(r, 3000));
  }
}

async function userId(page: Page): Promise<string> {
  const me = await bff(page, 'GET', '/api/v1/me');
  expect(me.status).toBe(200);
  return me.body.id as string;
}

/** A person who signed up through the BFF and is signed in in a browser of their own. */
export async function makePerson(browser: Browser, label: string): Promise<Person> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const user = await registerUser(context.request);
  await signIn(page, user.email);
  return { label, email: user.email, id: await userId(page), context, page };
}

/** The accountant: a verified profile (staff approve), the accountant tier and the own workspace, then signed in. */
async function makeAccountant(browser: Browser): Promise<World['accountant']> {
  const account = await newAccount('iso-accountant');
  await grantAccountant(devAdmin(), account);
  const context = await browser.newContext();
  const page = await context.newPage();
  await uiSignIn(page, account, LOGIN_START_URL, APP_ORIGIN_RE);
  return {
    label: 'accountant',
    email: account.email,
    id: await userId(page),
    context,
    page,
    account,
  };
}

/** The accountant's own (solo) workspace, as the BFF lists it. */
async function ownWorkspaceId(page: Page): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const list = await bff(page, 'GET', '/api/v1/workspaces');
        id = (list.body?.items ?? []).find((w: any) => w.kind === 'solo')?.id;
        return id;
      },
      { timeout: 20_000 },
    )
    .toBeTruthy();
  return id!;
}

/** Staff set the clients the workspace may work on in the season (billing-service, flag `accountant.slots`). */
async function giveSlots(workspaceId: string, season: number, count: number): Promise<void> {
  const admin = await signInAdmin(devAdmin());
  const set = await api(
    SVC.billing,
    admin.accessToken,
    'PUT',
    `/v1/workspaces/${workspaceId}/slots/${season}`,
    { count },
  );
  expect(
    set.status,
    `slots of the workspace: ${JSON.stringify(set.body).slice(0, 160)}`,
  ).toBeLessThan(300);
}

async function openCase(page: Page): Promise<string> {
  const made = await bff(page, 'POST', '/api/v1/cases', { data: { taxYear: YEAR } });
  expect([200, 201], JSON.stringify(made.body).slice(0, 200)).toContain(made.status);
  return made.body.id as string;
}

/** Types the employer certificate in by hand, as the documents screen does (a new document id of the client's own). */
async function typeDocument(page: Page, caseId: string, marker: string): Promise<string> {
  const documentId = randomUUID();
  const typed = await bff(page, 'POST', `/api/v1/cases/${caseId}/documents/${documentId}/manual`, {
    data: {
      docType: 'sb_45_1',
      fields: {
        employer_name: marker,
        employer_eik: EIK,
        employee_egn: synthetic.person().egn,
        tax_year: YEAR,
        taxable_income: '24000',
        tax_total: '2000',
      },
    },
  });
  expect(typed.status, `typed document: ${JSON.stringify(typed.body).slice(0, 200)}`).toBeLessThan(
    300,
  );
  return documentId;
}

/** A client of a signed-in person: a case and a typed document with a marker. */
async function seedOwn(person: Person): Promise<Client> {
  const marker = markerFor(person.label);
  const caseId = await openCase(person.page);
  const documentId = await typeDocument(person.page, caseId, marker);
  return { taxpayerId: person.id, caseId, documentId, marker };
}

/** The accountant acts for the managed client (the custodian switch) while `work` runs, then switches back. */
export async function actingForManaged<T>(
  accountant: Person,
  workspaceId: string,
  taxpayerId: string,
  work: () => Promise<T>,
): Promise<T> {
  const path = `/api/v1/workspaces/${workspaceId}/clients/${taxpayerId}/switch`;
  const switched = await bff(accountant.page, 'POST', path);
  expect(switched.status, `switch: ${JSON.stringify(switched.body).slice(0, 200)}`).toBeLessThan(
    300,
  );
  try {
    return await work();
  } finally {
    await bff(accountant.page, 'POST', '/api/v1/workspaces/switch-back');
  }
}

/** The accountant acts under a grant (PV10) while `work` runs, then leaves the client. */
export async function actingUnderGrant<T>(
  accountant: Person,
  grantId: string,
  work: () => Promise<T>,
): Promise<T> {
  const opened = await bff(accountant.page, 'POST', `/api/v1/clients/${grantId}/session`);
  expect(opened.status, `open client: ${JSON.stringify(opened.body).slice(0, 200)}`).toBeLessThan(
    300,
  );
  try {
    return await work();
  } finally {
    await bff(accountant.page, 'DELETE', `/api/v1/clients/${grantId}/session`);
  }
}

/** A managed client of the workspace with a case and a typed document made while acting for them. */
export async function makeManaged(accountant: Person, workspaceId: string): Promise<Client> {
  const marker = markerFor('managed');
  const made = await bff(accountant.page, 'POST', `/api/v1/workspaces/${workspaceId}/clients`, {
    data: { displayName: `Isolation ${marker}` },
  });
  expect(made.status, `create client: ${JSON.stringify(made.body).slice(0, 200)}`).toBeLessThan(
    300,
  );
  const taxpayerId = made.body.taxpayerId as string;
  return actingForManaged(accountant, workspaceId, taxpayerId, async () => {
    const caseId = await openCase(accountant.page);
    const documentId = await typeDocument(accountant.page, caseId, marker);
    return { taxpayerId, caseId, documentId, marker };
  });
}

/** The personal client invites the accountant (case, documents, preparing) and the accountant accepts. */
async function grantAccess(client: Person, accountant: Person): Promise<string> {
  // test-quality: allow-clock an access end date 30 days from the real today
  const lastDay = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const invited = await bff(client.page, 'POST', '/api/v1/delegations/invitations', {
    data: {
      email: accountant.email,
      scopes: ['case:read', 'case:write', 'documents:read', 'documents:write', 'filing:prepare'],
      taxYears: [YEAR],
      countries: ['BG'],
      lastDay,
    },
  });
  expect(invited.status, JSON.stringify(invited.body).slice(0, 200)).toBeLessThan(300);
  const code = await linkTokenFromMail(accountant.email, '/accountant/invitations/accept', 'code');
  const accepted = await bff(accountant.page, 'POST', '/api/v1/delegations/invitations/accept', {
    data: { code },
  });
  expect(accepted.status, JSON.stringify(accepted.body).slice(0, 200)).toBeLessThan(300);
  const clients = await bff(accountant.page, 'GET', '/api/v1/clients');
  const entry = (clients.body?.clients ?? []).find((c: any) => c.clientUserId === client.id);
  expect(entry, 'the grant is listed').toBeTruthy();
  return entry.grantId as string;
}

/** Builds the whole world; the caller closes the contexts with `closeWorld`. */
/** admin-service, where the BFF's client flags live (snapshot refreshed every 30 s by default). */
const ADMIN_SERVICE = process.env.E2E_ADMIN_URL ?? 'http://localhost:8087';
const FLAG_REFRESH_MS = 35_000;

/** Turns `accountant.workspace_clients` on for everyone in the run's environment, then waits for the BFF snapshot. */
async function enableWorkspaceClients(): Promise<void> {
  const admin = await signInAdmin(devAdmin());
  const rule = { everyone: true, percentage: null, allowList: [], roles: [], variant: null };
  const environment = process.env.E2E_FLAGS_ENVIRONMENT ?? 'dev';
  const set = await api(
    ADMIN_SERVICE,
    admin.accessToken,
    'PUT',
    `/v1/admin/flags/accountant.workspace_clients?environment=${environment}`,
    rule,
  );
  expect(
    set.status,
    `flag accountant.workspace_clients: ${JSON.stringify(set.body).slice(0, 160)}`,
  ).toBeLessThan(300);
  // test-quality: allow-sleep waits for the live flag service to refresh its cache
  await new Promise((done) => setTimeout(done, FLAG_REFRESH_MS));
}

export async function makeWorld(browser: Browser): Promise<World> {
  await enableWorkspaceClients();
  const accountant = await makeAccountant(browser);
  const workspaceId = await ownWorkspaceId(accountant.page);
  await giveSlots(workspaceId, YEAR, 10);
  const managed = await makeManaged(accountant, workspaceId);

  const personPerson = await makePerson(browser, 'personal');
  const personal = await seedOwn(personPerson);
  const grantId = await grantAccess(personPerson, accountant);

  const strangerPerson = await makePerson(browser, 'stranger');
  const stranger = await seedOwn(strangerPerson);
  return {
    accountant,
    workspaceId,
    managed,
    personal: { ...personal, person: personPerson, grantId },
    stranger: { ...stranger, person: strangerPerson },
    all: {
      managed: secretsOf(managed),
      personal: secretsOf(personal),
      stranger: secretsOf(stranger),
    },
  };
}

export async function closeWorld(world: World | undefined): Promise<void> {
  if (!world) return;
  await Promise.all(
    [world.accountant, world.personal.person, world.stranger.person].map((p) => p.context.close()),
  );
}

/** The typed values of the client's document (the route that holds them; the list holds document states only). */
export async function expectOwnValues(page: Page, client: Client): Promise<void> {
  const values = await bff(
    page,
    'GET',
    `/api/v1/cases/${client.caseId}/documents/${client.documentId}/values`,
  );
  expect(values.status, JSON.stringify(values.body).slice(0, 200)).toBe(200);
  expect(JSON.stringify(values.body)).toContain(client.marker);
}

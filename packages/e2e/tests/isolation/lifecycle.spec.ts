/* eslint-disable @typescript-eslint/no-explicit-any -- the BFF's JSON bodies are read field by field */
import { randomUUID } from 'node:crypto';
import type { Browser } from '@playwright/test';

import { BFF, PASSWORD, expect, linkTokenFromMail, signIn, test } from '../fixtures';
import { caseIds, probeCase } from './probes';
import {
  type Client,
  type Person,
  type World,
  actingForManaged,
  actingUnderGrant,
  bff,
  closeWorld,
  expectNoSecrets,
  expectOwnValues,
  expectRefused,
  makeManaged,
  makeWorld,
  secondsUntilRefused,
} from './world';

/**
 * AC12, endings: access stops when it is withdrawn, and a claimed client sees only their own data.
 *  1. The personal client takes the grant back: the accountant's next request is refused within the five minutes a token
 *     lives (the services follow revoked grants, so in practice within seconds); the client's own data is untouched.
 *  2. The managed client is archived (custody ends): the custodian token already handed out lives five minutes at most
 *     (`CustodianTokenService`: no refresh token, nothing stored) and the exchange refuses at once.
 *  3. A managed client claims their data with an account (AC06): they see their own case and document and nobody
 *     else's, the workspace's custody is over (the exchange is refused) and the accountant reaches the data only through
 *     the grant the claim gave the workspace owner; every read the accountant made is in the client's "who saw my data".
 * Synthetic data only. Needs the flags of the e2e README ("Isolation specs").
 */
test.use({ actionTimeout: 20_000 });
test.describe.configure({ mode: 'serial' });

/** The documented lifetime of an exchanged token (identity SKILL, "Custodian token exchange"), plus a margin. */
const TOKEN_LIFETIME_S = 300;
const MARGIN_S = 40;

let world: World;

test.beforeAll(async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one browser set per run is enough');
  test.setTimeout(420_000);
  world = await makeWorld(browser);
});

test.afterAll(async () => {
  await closeWorld(world);
});

test("the grant taken back ends the accountant's access to the personal client", async () => {
  const testInfo = test.info();
  test.setTimeout(480_000);
  const { accountant, personal, managed } = world;
  await actingUnderGrant(accountant, personal.grantId, async () => {
    const before = await bff(accountant.page, 'GET', `/api/v1/cases/${personal.caseId}`);
    expect(before.status, JSON.stringify(before.body).slice(0, 300)).toBe(200);

    const revoked = await bff(
      personal.person.page,
      'DELETE',
      `/api/v1/delegations/${personal.grantId}`,
    );
    expect(revoked.status, JSON.stringify(revoked.body).slice(0, 200)).toBeLessThan(300);

    // services follow revoked grants without waiting for the token; the hard bound is the token's life
    const seconds = await secondsUntilRefused(
      accountant.page,
      `/api/v1/cases/${personal.caseId}`,
      TOKEN_LIFETIME_S + MARGIN_S,
    );
    testInfo.annotations.push({ type: 'revocation', description: `refused after ${seconds} s` });
    expect(seconds).toBeLessThanOrEqual(TOKEN_LIFETIME_S);
    const docs = await bff(accountant.page, 'GET', `/api/v1/cases/${personal.caseId}/documents`);
    expectRefused(docs, 'documents after the revoke', world.all.personal);
  });

  // opening the client again is refused, and the client is gone from the accountant's list
  const reopened = await bff(
    accountant.page,
    'POST',
    `/api/v1/clients/${personal.grantId}/session`,
  );
  expectRefused(reopened, 'open the client after the revoke', world.all.personal);
  const listed = await bff(accountant.page, 'GET', '/api/v1/clients');
  expect(listed.body.clients.map((c: any) => c.clientUserId)).not.toContain(personal.person.id);
  expectRefused(
    await bff(accountant.page, 'GET', `/api/v1/cases/${personal.caseId}`),
    "the case with the accountant's own token",
    world.all.personal,
  );

  // the client's own data is untouched, and the managed client is still the workspace's
  const own = await bff(personal.person.page, 'GET', `/api/v1/cases/${personal.caseId}/documents`);
  expect(own.status).toBe(200);
  await expectOwnValues(personal.person.page, personal);
  await actingForManaged(accountant, world.workspaceId, managed.taxpayerId, async () => {
    expect(caseIds(await bff(accountant.page, 'GET', '/api/v1/cases'))).toEqual([managed.caseId]);
  });
});

test('the client archived ends custody: no new token, the one handed out ends within its five minutes', async () => {
  const testInfo = test.info();
  test.setTimeout(480_000);
  const { accountant, workspaceId, managed, personal } = world;
  const switched = await bff(
    accountant.page,
    'POST',
    `/api/v1/workspaces/${workspaceId}/clients/${managed.taxpayerId}/switch`,
  );
  expect(switched.status).toBeLessThan(300);
  expect((await bff(accountant.page, 'GET', `/api/v1/cases/${managed.caseId}`)).status).toBe(200);

  // archiving is the workspace's own call (the accountant's own token), made while the session still acts
  const archived = await bff(
    accountant.page,
    'POST',
    `/api/v1/workspaces/${workspaceId}/clients/${managed.taxpayerId}/archive`,
  );
  expect(archived.status, JSON.stringify(archived.body).slice(0, 200)).toBeLessThan(300);

  const seconds = await secondsUntilRefused(
    accountant.page,
    `/api/v1/cases/${managed.caseId}`,
    TOKEN_LIFETIME_S + MARGIN_S,
  );
  testInfo.annotations.push({ type: 'custody-ended', description: `refused after ${seconds} s` });
  expect(seconds).toBeLessThanOrEqual(TOKEN_LIFETIME_S);

  // a new token is refused by the exchange at once
  const again = await bff(
    accountant.page,
    'POST',
    `/api/v1/workspaces/${workspaceId}/clients/${managed.taxpayerId}/switch`,
  );
  expectRefused(again, 'act for the archived client', world.all.managed);
  await bff(accountant.page, 'POST', '/api/v1/workspaces/switch-back');
  expectRefused(
    await bff(accountant.page, 'GET', `/api/v1/cases/${managed.caseId}/documents`),
    'documents of the archived client with the own token',
    world.all.managed,
  );
  // nothing of the others came along
  expectNoSecrets(again, 'switch answer', world.all.personal);
  expect(personal.caseId).toBeTruthy();
});

/** The managed client's claim: the mailed code, the same address, a password and the terms. */
async function claim(
  browser: Browser,
  person: Client,
  email: string,
  workspaceId: string,
  accountant: Person,
): Promise<Person> {
  const invited = await bff(
    accountant.page,
    'POST',
    `/api/v1/workspaces/${workspaceId}/clients/${person.taxpayerId}/invite`,
    { data: { email } },
  );
  expect(invited.status, JSON.stringify(invited.body).slice(0, 200)).toBeLessThan(300);
  const code = await linkTokenFromMail(email, '/claim', 'code');
  const context = await browser.newContext();
  const accepted = await context.request.post(`${BFF}/api/v1/auth/client-claims/accept`, {
    data: { code, email, password: PASSWORD, acceptTerms: true },
  });
  expect(accepted.status(), await accepted.text()).toBe(201);
  const page = await context.newPage();
  await signIn(page, email);
  const me = await bff(page, 'GET', '/api/v1/me');
  expect(me.body.id, "the new account has the managed taxpayer's id").toBe(person.taxpayerId);
  return { label: 'claimed', email, id: me.body.id, context, page };
}

test('a claimed client sees only their own data; the accountant works under the grant the claim gave', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const { accountant, workspaceId, personal, stranger } = world;
  const made = await makeManaged(accountant, workspaceId);
  const email = `iso-claim-${randomUUID()}@example.test`;
  const claimed = await claim(browser, made, email, workspaceId, accountant);
  try {
    // the claimed client: their case and document, nobody else's
    expect(caseIds(await bff(claimed.page, 'GET', '/api/v1/cases'))).toEqual([made.caseId]);
    const docs = await bff(claimed.page, 'GET', `/api/v1/cases/${made.caseId}/documents`);
    expect(docs.status).toBe(200);
    await expectOwnValues(claimed.page, made);
    expectNoSecrets(docs, 'claimed client documents', [
      ...world.all.personal,
      ...world.all.stranger,
    ]);
    await probeCase(claimed, personal, 'claimed client, personal client', world.all.personal);
    await probeCase(claimed, stranger, 'claimed client, stranger', world.all.stranger);
    const clients = await bff(claimed.page, 'GET', `/api/v1/workspaces/${workspaceId}/clients`);
    expectRefused(clients, "claimed client, the workspace's client list", [
      ...world.all.personal,
      ...world.all.stranger,
    ]);

    // the workspace: the client is "claimed", custody is over, the contact address is gone
    const list = await bff(accountant.page, 'GET', `/api/v1/workspaces/${workspaceId}/clients`);
    const entry = list.body.items.find((c: any) => c.taxpayerId === made.taxpayerId);
    expect(entry?.status).toBe('claimed');
    expect(JSON.stringify(list.body)).not.toContain(email);
    const switched = await bff(
      accountant.page,
      'POST',
      `/api/v1/workspaces/${workspaceId}/clients/${made.taxpayerId}/switch`,
    );
    expectRefused(switched, 'custody of a claimed client', [made.marker]);

    // the accountant now reaches the data through the client's grant (PV10), and only the client's own
    const grants = await bff(accountant.page, 'GET', '/api/v1/clients');
    const grant = grants.body.clients.find((c: any) => c.clientUserId === made.taxpayerId);
    expect(grant, 'the claim gave the workspace owner a grant').toBeTruthy();
    const mine = await bff(claimed.page, 'GET', '/api/v1/delegations');
    expect(JSON.stringify(mine.body)).toContain(accountant.id);
    await actingUnderGrant(accountant, grant.grantId, async () => {
      expect(caseIds(await bff(accountant.page, 'GET', '/api/v1/cases'))).toEqual([made.caseId]);
      await probeCase(
        accountant,
        stranger,
        'grant of the claimed client, stranger',
        world.all.stranger,
      );
    });

    // who read the data: the claimed client's "who saw my data" lists the accountant (the custodian reads before the
    // claim and the grant reads after it), and nobody unrelated
    await expect
      .poll(
        async () => {
          const seen = await bff(claimed.page, 'GET', '/api/v1/account/data-access?limit=100');
          expect(seen.status).toBe(200);
          return JSON.stringify(seen.body).includes(accountant.id);
        },
        { timeout: 60_000, message: 'the claimed client sees the accountant in the access list' },
      )
      .toBe(true);
    const seen = await bff(claimed.page, 'GET', '/api/v1/account/data-access?limit=100');
    expectNoSecrets(seen, 'access list of the claimed client', [
      stranger.person.id,
      personal.person.id,
      ...world.all.stranger,
    ]);
    // the stranger and the personal client cannot read the claimed client's case
    for (const other of [stranger.person, personal.person]) {
      expectRefused(
        await bff(other.page, 'GET', `/api/v1/cases/${made.caseId}`),
        `${other.label}: the claimed client's case`,
        [made.marker],
      );
    }
  } finally {
    await claimed.context.close();
  }
});

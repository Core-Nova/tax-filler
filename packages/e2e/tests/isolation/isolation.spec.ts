/* eslint-disable @typescript-eslint/no-explicit-any -- the BFF's JSON bodies are read field by field */
import { expect, test } from '../fixtures';
import {
  type World,
  actingForManaged,
  actingUnderGrant,
  bff,
  closeWorld,
  expectNoSecrets,
  expectOwnValues,
  expectRefused,
  makeWorld,
} from './world';
import { caseIds, probeCase, probeGuessedIds, secrets } from './probes';

/**
 * AC12, isolation: one accountant (own workspace, accountant tier), two clients (a managed one made by the workspace and
 * a personal one who gave a grant) and a third person. No list, document, case, export, search or audit entry of one
 * shows to another: the accountant acting for one is refused on the other's ids (known and guessed), the unrelated
 * person is refused on all of them, and a person's own list holds only their own. Every client has a case and a typed
 * document with a marker nobody else's data holds, so a leak is a marker in a body. Read-only checks; the grant
 * revoked, the client archived and the claim are in `lifecycle.spec.ts`. Synthetic data only.
 *
 * Needs: the dev stack with the flags listed in the e2e README ("Isolation specs"), the dev admin of `dev-admins.env`.
 */
test.use({ actionTimeout: 20_000 });
test.describe.configure({ mode: 'serial' });

let world: World;

test.beforeAll(async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one browser set per run is enough');
  test.setTimeout(420_000); // an accountant with a second factor, three sign-ups, slots, two cases made while acting
  world = await makeWorld(browser);
});

test.afterAll(async () => {
  await closeWorld(world);
});

test("the accountant lists hold the accountant's own clients only", async () => {
  const { accountant, workspaceId, managed, personal, stranger } = world;
  // the accountant's own token: no case of their own, so no case list entry of any client
  const own = await bff(accountant.page, 'GET', '/api/v1/cases');
  expect(caseIds(own)).toEqual([]);

  // grants: exactly the one client who gave access, never the managed client or the stranger
  const grants = await bff(accountant.page, 'GET', '/api/v1/clients');
  expect(grants.status).toBe(200);
  expect(grants.body.clients.map((c: any) => c.clientUserId)).toEqual([personal.person.id]);
  expectNoSecrets(grants, 'grant list', [...world.all.stranger, managed.caseId, managed.marker]);

  // the workspace: the managed client only (nobody with a grant, nobody unrelated)
  const clients = await bff(accountant.page, 'GET', `/api/v1/workspaces/${workspaceId}/clients`);
  expect(clients.status).toBe(200);
  expect(clients.body.items.map((c: any) => c.taxpayerId)).toEqual([managed.taxpayerId]);
  expectNoSecrets(clients, 'workspace client list', [
    ...world.all.stranger,
    personal.person.id,
    personal.caseId,
    personal.marker,
  ]);
  expect(JSON.stringify(clients.body)).not.toContain('@'); // never a contact address

  // the own token reaches no client's case, document or case routes
  await probeCase(accountant, managed, 'accountant in person, managed client', world.all.managed);
  await probeCase(
    accountant,
    personal,
    'accountant in person, personal client',
    world.all.personal,
  );
  await probeCase(accountant, stranger, 'accountant in person, stranger', world.all.stranger);
});

test('acting for the managed client shows nothing of the personal client or the stranger', async () => {
  const { accountant, workspaceId, managed, personal, stranger } = world;
  await actingForManaged(accountant, workspaceId, managed.taxpayerId, async () => {
    const me = await bff(accountant.page, 'GET', '/api/v1/me');
    expect(me.body.acting?.kind).toBe('custody');

    const list = await bff(accountant.page, 'GET', '/api/v1/cases');
    expect(caseIds(list)).toEqual([managed.caseId]);
    const docs = await bff(accountant.page, 'GET', `/api/v1/cases/${managed.caseId}/documents`);
    expect(docs.status).toBe(200);
    await expectOwnValues(accountant.page, managed);
    expectNoSecrets(docs, 'managed documents', [...world.all.personal, ...world.all.stranger]);

    await probeCase(
      accountant,
      personal,
      'custodian of the managed client, personal client',
      world.all.personal,
    );
    await probeCase(
      accountant,
      stranger,
      'custodian of the managed client, stranger',
      world.all.stranger,
    );
    await probeGuessedIds(accountant, managed, personal, 'custodian of the managed client');
    await probeGuessedIds(accountant, managed, stranger, 'custodian of the managed client');

    // the account routes use the accountant's own token (only the case routes swap it): the export is the
    // accountant's own and holds nothing of any client
    const exported = await bff(accountant.page, 'GET', '/api/v1/account/export');
    expect(exported.status).toBeLessThan(500);
    expectNoSecrets(exported, 'account export while acting', [
      ...world.all.managed,
      ...world.all.personal,
      ...world.all.stranger,
    ]);
  });
});

test("acting under the personal client's grant shows nothing of the managed client or the stranger", async () => {
  const { accountant, managed, personal, stranger } = world;
  await actingUnderGrant(accountant, personal.grantId, async () => {
    const me = await bff(accountant.page, 'GET', '/api/v1/me');
    expect(me.body.acting?.grantId).toBe(personal.grantId);

    expect(caseIds(await bff(accountant.page, 'GET', '/api/v1/cases'))).toEqual([personal.caseId]);
    const docs = await bff(accountant.page, 'GET', `/api/v1/cases/${personal.caseId}/documents`);
    expect(docs.status).toBe(200);
    await expectOwnValues(accountant.page, personal);
    expectNoSecrets(docs, 'personal documents', [...world.all.managed, ...world.all.stranger]);

    await probeCase(
      accountant,
      managed,
      'grant of the personal client, managed client',
      world.all.managed,
    );
    await probeCase(
      accountant,
      stranger,
      'grant of the personal client, stranger',
      world.all.stranger,
    );
    await probeGuessedIds(accountant, personal, managed, 'grant of the personal client');
    await probeGuessedIds(accountant, personal, stranger, 'grant of the personal client');

    const exported = await bff(accountant.page, 'GET', '/api/v1/account/export');
    expect(exported.status).toBeLessThan(500);
    expectNoSecrets(exported, 'account export under a grant', [
      ...world.all.managed,
      ...world.all.personal,
      ...world.all.stranger,
    ]);
  });
});

test("the export and the search of one client never carry another's data", async () => {
  const { accountant, workspaceId, managed, personal, stranger } = world;
  // the managed client's export from the workspace (501 until built; whatever it answers, nothing of the others)
  const exported = await bff(
    accountant.page,
    'GET',
    `/api/v1/workspaces/${workspaceId}/clients/${managed.taxpayerId}/export`,
  );
  expect(exported.status).toBeLessThan(600);
  expectNoSecrets(exported, 'managed client export', [
    ...world.all.personal,
    ...world.all.stranger,
  ]);
  // the export of a client that is not the workspace's: refused, never another person's file
  for (const other of [personal, stranger]) {
    const refused = await bff(
      accountant.page,
      'GET',
      `/api/v1/workspaces/${workspaceId}/clients/${other.taxpayerId}/export`,
    );
    expectRefused(
      refused,
      `export of ${other.taxpayerId.slice(0, 8)} from the workspace`,
      secrets(other),
      [501], // the export is not built yet: the stub answers before any check
    );
  }
  // the firm search (the firm routes, whatever a solo workspace answers): no marker of a person outside the work
  await actingForManaged(accountant, workspaceId, managed.taxpayerId, async () => {
    for (const marker of [personal.marker, stranger.marker]) {
      const found = await bff(
        accountant.page,
        'GET',
        `/api/firm/v1/search?q=${encodeURIComponent(marker)}`,
      );
      expect(found.status, 'search answers or refuses, never fails').toBeLessThan(500);
      expectNoSecrets(found, 'search while acting for the managed client', [
        ...world.all.personal,
        ...world.all.stranger,
      ]);
    }
  });
  const own = await bff(
    accountant.page,
    'GET',
    `/api/firm/v1/search?q=${encodeURIComponent(stranger.marker)}`,
  );
  expect(own.status).toBeLessThan(500);
  expectNoSecrets(own, 'search by the accountant in person', world.all.stranger);
});

test("the unrelated person sees nothing of the accountant's clients or workspace", async () => {
  const { workspaceId, managed, personal, stranger } = world;
  const who = stranger.person;
  expect(caseIds(await bff(who.page, 'GET', '/api/v1/cases'))).toEqual([stranger.caseId]);
  await probeCase(who, managed, 'stranger, managed client', world.all.managed);
  await probeCase(who, personal, 'stranger, personal client', world.all.personal);
  await probeGuessedIds(who, stranger, managed, 'stranger');
  await probeGuessedIds(who, stranger, personal, 'stranger');

  // the workspace and its clients: not theirs (personal tier, not a member)
  for (const path of [
    `/api/v1/workspaces/${workspaceId}`,
    `/api/v1/workspaces/${workspaceId}/clients`,
    `/api/v1/workspaces/${workspaceId}/slots?season=2025`,
    `/api/v1/workspaces/${workspaceId}/clients/${managed.taxpayerId}/export`,
  ]) {
    expectRefused(
      await bff(who.page, 'GET', path),
      `stranger: GET ${path}`,
      [...world.all.managed, personal.person.id],
      [501], // the workspace export is not built yet
    );
  }
  const switched = await bff(
    who.page,
    'POST',
    `/api/v1/workspaces/${workspaceId}/clients/${managed.taxpayerId}/switch`,
  );
  expectRefused(switched, 'stranger: act for the managed client', world.all.managed);
  const session = await bff(who.page, 'POST', `/api/v1/clients/${personal.grantId}/session`);
  expectRefused(
    session,
    "stranger: open the personal client with the accountant's grant",
    world.all.personal,
  );
  const me = await bff(who.page, 'GET', '/api/v1/me');
  expect(me.body.acting ?? null, 'the stranger acts for nobody').toBeNull();

  // the personal client sees their own case only, and not the managed client's
  const theirs = personal.person;
  expect(caseIds(await bff(theirs.page, 'GET', '/api/v1/cases'))).toEqual([personal.caseId]);
  await probeCase(theirs, managed, 'personal client, managed client', world.all.managed);
  await probeCase(theirs, stranger, 'personal client, stranger', world.all.stranger);
});

test('who read the data is recorded for the owner and for nobody else', async () => {
  const { accountant, personal, stranger } = world;
  // the earlier tests made the accountant read the personal client's case under the grant (audit.decision events)
  await expect
    .poll(
      async () => {
        const mine = await bff(
          personal.person.page,
          'GET',
          '/api/v1/account/data-access?limit=100',
        );
        expect(mine.status).toBe(200);
        return JSON.stringify(mine.body).includes(accountant.id);
      },
      { timeout: 60_000, message: 'the client\'s "who saw my data" lists the accountant' },
    )
    .toBe(true);
  const theirs = await bff(personal.person.page, 'GET', '/api/v1/account/data-access?limit=100');
  expectNoSecrets(theirs, 'data access of the personal client', world.all.stranger);

  // the stranger's list names no client of the accountant; the accountant appears only through the refused attempts
  // made on the stranger's case above (refusals are recorded), never as an allowed read
  const others = await bff(stranger.person.page, 'GET', '/api/v1/account/data-access?limit=100');
  expect(others.status).toBe(200);
  expectNoSecrets(others, 'data access of the stranger', [
    personal.person.id,
    world.managed.taxpayerId,
  ]);
  const items: any[] = others.body?.items ?? [];
  for (const item of items.filter((i) => JSON.stringify(i).includes(accountant.id))) {
    expect(
      item.result,
      `an allowed read by the accountant: ${JSON.stringify(item).slice(0, 200)}`,
    ).not.toMatch(/^allow/i);
  }
});

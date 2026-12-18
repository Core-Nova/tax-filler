import { afterEach, describe, expect, it } from 'vitest';
import { joinEntities } from '../src/services/entityRetention.js';
import {
  CLIENT,
  CSRF,
  JOB,
  cookie,
  firmApp,
  memberToken,
  page,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const ENTITY = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const GONE = '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e';
const write = { cookie, 'x-csrf-token': CSRF };
const base = `/api/firm/v1/clients/${CLIENT}/entities/${ENTITY}`;
const erasures = `document POST /v1/entity-retention/${ENTITY}/erasures`;
const setting = (entityId: string) => ({
  entityId,
  clientId: CLIENT,
  keepYears: 5,
  legalHold: false,
});
const plan = { clientId: CLIENT, entityId: ENTITY, blockers: [], due: { files: 2 }, items: [] };
const job = (status: string) => ({
  id: JOB,
  status: { key: status },
  data: { title: 'Annual accounts' },
});

const run = (dryRun?: boolean) =>
  ctx.app.inject({
    method: 'POST',
    url: `${base}/erasures`,
    headers: write,
    payload: dryRun === undefined ? {} : { dryRun },
  });

describe('retention per entity (AF28)', () => {
  it('joins the entities with their settings and keeps a setting of an entity practice no longer lists', () => {
    const entities = page([
      { id: ENTITY, status: { key: 'closed' }, data: { name: 'Example Ltd' } },
    ]);
    const joined = joinEntities(CLIENT, entities, { items: [setting(ENTITY), setting(GONE)] });
    expect(joined.entities).toEqual([
      { entityId: ENTITY, name: 'Example Ltd', status: 'closed', setting: setting(ENTITY) },
      { entityId: GONE, name: null, status: null, setting: setting(GONE) },
    ]);
  });

  it('lists the client entities after document-service decided, and passes its refusal on', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document GET /v1/entity-retention'] = {
      status: 200,
      body: { items: [setting(ENTITY)] },
    };
    ctx.upstream.answers['practice GET /v1/entities'] = {
      status: 200,
      body: page([{ id: ENTITY, status: { key: 'closed' }, data: { name: 'Example Ltd' } }]),
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/clients/${CLIENT}/retention`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().entities[0].setting).toEqual(setting(ENTITY));
    expect(res.json().partial).toEqual([]);
    expect(ctx.upstream.pathOf('practice', '/v1/entities')).toBe(
      `/v1/entities?client=${CLIENT}&limit=100`,
    );
    expect(ctx.upstream.seen.every((s) => s.token === memberToken)).toBe(true);
    ctx.upstream.answers['document GET /v1/entity-retention'] = {
      status: 403,
      body: { code: 'partner_only' },
    };
    const refused = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/clients/${CLIENT}/retention`,
      headers: { cookie },
    });
    expect(refused.statusCode).toBe(403);
  });

  it('sets a setting with the client id and If-Match, and refuses a bad body', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document PUT /v1/entity-retention/${ENTITY}`] = {
      status: 200,
      body: { ...setting(ENTITY), version: 2 },
    };
    const res = await ctx.app.inject({
      method: 'PUT',
      url: `${base}/retention`,
      headers: { ...write, 'if-match': '"1"' },
      payload: { closedOn: '2025-06-30', keepYears: 5 },
    });
    expect(res.statusCode).toBe(200);
    const call = ctx.upstream.seen[0]?.call;
    expect(call?.body).toEqual({
      clientId: CLIENT,
      closedOn: '2025-06-30',
      keepYears: 5,
      legalHold: false,
    });
    expect(call?.headers).toEqual({ 'if-match': '"1"' });
    const bad = await ctx.app.inject({
      method: 'PUT',
      url: `${base}/retention`,
      headers: write,
      payload: { keepYears: 101 },
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('deletion run per entity (AF28)', () => {
  it('adds the entity open work to the dry run and never deletes in it', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[erasures] = { status: 200, body: plan };
    ctx.upstream.answers['work GET /v1/jobs'] = { status: 200, body: page([job('in_progress')]) };
    ctx.upstream.answers['work GET /v1/tasks'] = { status: 200, body: page([]) };
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(res.json().blockers).toEqual(['open_work']);
    expect(res.json().openWork).toEqual([
      { id: JOB, type: 'jobs', status: 'in_progress', title: 'Annual accounts' },
    ]);
    const posts = ctx.upstream.seen.filter((s) => s.call.method === 'POST');
    expect(posts.map((s) => s.call.body)).toEqual([{ clientId: CLIENT, dryRun: true }]);
    expect(ctx.upstream.pathOf('work', '/v1/jobs')).toBe(
      `/v1/jobs?client=${CLIENT}&entity=${ENTITY}&limit=100`,
    );
  });

  it('refuses the run while work is open or does not answer, and runs when nothing is open', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[erasures] = { status: 200, body: plan };
    ctx.upstream.answers['work GET /v1/jobs'] = { status: 200, body: page([job('in_progress')]) };
    ctx.upstream.answers['work GET /v1/tasks'] = { status: 200, body: page([]) };
    const open = await run(false);
    expect(open.statusCode).toBe(409);
    expect(open.json().code).toBe('open_work');
    ctx.upstream.answers['work GET /v1/jobs'] = 'throw';
    const unknown = await run(false);
    expect(unknown.statusCode).toBe(503);
    expect(unknown.json().code).toBe('work_unavailable');
    expect(
      ctx.upstream.seen.filter((s) => (s.call.body as { dryRun?: boolean })?.dryRun === false),
    ).toEqual([]);
    ctx.upstream.answers['work GET /v1/jobs'] = { status: 200, body: page([job('filed')]) };
    const done = await run(false);
    expect(done.statusCode).toBe(200); // the fake answers every POST with the plan's 200
    const last = ctx.upstream.seen.at(-1)?.call;
    expect(last?.body).toEqual({ clientId: CLIENT, dryRun: false });
  });

  it('passes document-service refusal on before reading work', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[erasures] = { status: 404, body: { code: 'not_found' } };
    const res = await run(false);
    expect(res.statusCode).toBe(404);
    expect(ctx.upstream.seen.some((s) => s.service === 'work')).toBe(false);
  });
});

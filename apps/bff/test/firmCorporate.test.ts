// TX13, TX19: the company tax years passed to accounting-service and the stateless checks of tax-engine.
import { afterEach, describe, expect, it } from 'vitest';
import { OpenApiContract } from './contract/openapi.js';
import {
  YEAR_ID,
  checks,
  corporateLayout,
  corporateView,
  corporateYear,
  snapshot,
} from './corporateFixtures.js';
import { CSRF, KEY, cookie, firmApp, memberToken, page, type FirmApp } from './firmHarness.js';
import { ENTITY } from './vatFixtures.js';

const contract = new OpenApiContract('bff-firm.yaml');
const YEARS = '/v1/corporate/years';
const ONE = `${YEARS}/${YEAR_ID}`;
const VERSION = { 'if-match': '"3"' };

let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const get = (path: string, language = 'bg') =>
  ctx.app.inject({
    method: 'GET',
    url: `/api/firm${path}`,
    headers: { cookie, 'accept-language': language },
  });
const send = (
  method: 'POST' | 'PATCH' | 'DELETE',
  path: string,
  payload?: object,
  headers: Record<string, string> = {},
) =>
  ctx.app.inject({
    method,
    url: `/api/firm${path}`,
    headers: { cookie, 'x-csrf-token': CSRF, ...headers },
    ...(payload ? { payload } : {}),
  });

describe('company tax years (TX13, flag firm.corporate_tax)', () => {
  it('lists the years of a company with the member token and labels', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting GET ${YEARS}`] = {
      status: 200,
      body: page([corporateYear()], { open: 1 }),
    };
    const res = await get(`${YEARS}?entity=${ENTITY}&other=1`);
    expect(res.statusCode).toBe(200);
    contract.check('get', '/api/firm/v1/corporate/years', res);
    const [item] = res.json<{ items: { status: object; actions: object[] }[] }>().items;
    expect(item?.status).toMatchObject({ key: 'open', label: 'В работа' });
    expect(item?.actions[0]).toMatchObject({ key: 'check', label: 'Изпрати за преглед' });
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'accounting',
      token: memberToken,
      call: { method: 'GET', path: `${YEARS}?entity=${ENTITY}` },
    });
    expect((await get(`${YEARS}?status=unknown`)).statusCode).toBe(400);
  });

  it('opens a year with the idempotency key, edits it on the version read and deletes it', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting POST ${YEARS}`] = { status: 201, body: corporateYear() };
    ctx.upstream.answers[`accounting PATCH ${ONE}`] = { status: 200, body: corporateYear() };
    ctx.upstream.answers[`accounting DELETE ${ONE}`] = { status: 204, body: undefined };
    const body = { entityId: ENTITY, taxYear: 2026 };
    expect((await send('POST', YEARS, body)).statusCode).toBe(400);
    const created = await send('POST', YEARS, body, { 'idempotency-key': KEY });
    contract.check('post', '/api/firm/v1/corporate/years', created);
    const patch = { otherDepreciation: '12.00' };
    const edited = await send('PATCH', ONE, patch, VERSION);
    contract.check('patch', '/api/firm/v1/corporate/years/{id}', edited);
    expect((await send('DELETE', ONE, undefined, VERSION)).statusCode).toBe(204);
    expect(ctx.upstream.seen.map((s) => s.call.method)).toEqual(['POST', 'PATCH', 'DELETE']);
    expect(ctx.upstream.seen[1]?.call).toMatchObject({
      body: patch,
      headers: { ...VERSION, 'content-type': 'application/merge-patch+json' },
    });
  });

  it('labels the year inside its view and passes the rest unchanged', async () => {
    ctx = await firmApp();
    const view = corporateView();
    ctx.upstream.answers[`accounting GET ${ONE}/view`] = { status: 200, body: view };
    const res = await get(`${ONE}/view`, 'en');
    contract.check('get', '/api/firm/v1/corporate/years/{id}/view', res);
    expect(res.json<{ year: { status: object } }>().year.status).toMatchObject({
      label: 'In progress',
    });
    expect(res.json()).toMatchObject({ missing: view.missing, result: null });
  });

  it.each(['compute', 'carry'])('gives %s the time tax-engine needs', async (command) => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting POST ${ONE}/${command}`] = {
      status: 200,
      body: corporateYear(),
    };
    const res = await send('POST', `${ONE}/${command}`, undefined, VERSION);
    expect(res.statusCode).toBe(200);
    contract.check('post', `/api/firm/v1/corporate/years/{id}/${command}`, res);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({ headers: VERSION, timeoutMs: 30_000 });
    expect(
      (await send('POST', `${ONE}/${command}`, undefined, { 'if-match': 'x' })).statusCode,
    ).toBe(400);
    expect((await send('POST', `${YEARS}/nope/${command}`, undefined, VERSION)).statusCode).toBe(
      404,
    );
  });

  it('moves a year, and passes the refusal to take registers of an open year', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting POST ${ONE}/transitions`] = {
      status: 200,
      body: corporateYear({ status: { key: 'checked', tone: 'warning' } }),
    };
    ctx.upstream.answers[`accounting POST ${ONE}/carry`] = {
      status: 409,
      body: { type: 'x', title: 'Conflict', status: 409, code: 'previous_year_open' },
    };
    const moved = await send('POST', `${ONE}/transitions`, { to: 'checked' }, VERSION);
    expect(moved.json<{ status: object }>().status).toMatchObject({ label: 'За преглед' });
    const refused = await send('POST', `${ONE}/carry`, undefined, VERSION);
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'previous_year_open' });
  });

  it('reads the closes of a year', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting GET ${ONE}/snapshots`] = {
      status: 200,
      body: { items: [snapshot] },
    };
    const res = await get(`${ONE}/snapshots`);
    contract.check('get', '/api/firm/v1/corporate/years/{id}/snapshots', res);
    await get(`${ONE}/snapshots/1`);
    expect(ctx.upstream.seen[1]?.call.path).toBe(`${ONE}/snapshots/1`);
    expect((await get(`${ONE}/snapshots/0`)).statusCode).toBe(404);
  });

  it('answers 404 as the service does while the flag is off', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting GET ${ONE}/view`] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    expect((await get(`${ONE}/view`)).statusCode).toBe(404);
  });
});

describe('company tax rules (TX13)', () => {
  it('reads the lists of a year', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['taxengine GET /v1/BG/2026/corporate/layout'] = {
      status: 200,
      body: corporateLayout,
    };
    const res = await get('/v1/corporate/layout?year=2026');
    contract.check('get', '/api/firm/v1/corporate/layout', res);
    expect((await get('/v1/corporate/layout')).statusCode).toBe(400);
  });

  it.each(checks)('asks tax-engine for %s and stores nothing', async (check, answer) => {
    ctx = await firmApp();
    const path = `/v1/BG/2026/corporate/${check}/compute`;
    ctx.upstream.answers[`taxengine POST ${path}`] = { status: 200, body: answer };
    const body = { entityKind: 'company' };
    const res = await send('POST', `/v1/corporate/${check}?year=2026`, body);
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen).toHaveLength(1);
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'taxengine', call: { path, body } });
    contract.check('post', `/api/firm/v1/corporate/${check}`, res);
    expect((await send('POST', `/v1/corporate/${check}`, body)).statusCode).toBe(400);
  });
});

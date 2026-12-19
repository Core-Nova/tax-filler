import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, CLIENT, JOB, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const OTHER = '33333333-3333-4333-8333-333333333333';
const base = '/api/firm/v1';

const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const send = (method: 'POST' | 'PUT', url: string, payload?: object, headers = write) =>
  ctx.app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
const refusal = (status: number, code: string) => ({
  status,
  body: { type: 'x', title: 'x', status, code },
});

describe('statement matching settings (AF41d)', () => {
  it('passes the read and the change with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['billing GET /v1/statement-matching/settings'] = {
      status: 200,
      body: { ownClientId: CLIENT },
    };
    const read = await get(`${base}/statement-matching/settings`);
    expect(read.json()).toEqual({ ownClientId: CLIENT });
    const put = await send('PUT', `${base}/statement-matching/settings`, { ownClientId: null });
    expect(put.statusCode).toBe(200);
    expect(ctx.upstream.seen[1]).toMatchObject({
      service: 'billing',
      token: memberToken,
      call: { method: 'PUT', path: '/v1/statement-matching/settings', body: { ownClientId: null } },
    });
  });

  it('refuses a body that is not a uuid or null, and a change without the CSRF token', async () => {
    ctx = await firmApp();
    expect(
      (await send('PUT', `${base}/statement-matching/settings`, { ownClientId: 'x' })).statusCode,
    ).toBe(400);
    expect((await send('PUT', `${base}/statement-matching/settings`, { a: 1 })).statusCode).toBe(
      400,
    );
    const noCsrf = await send('PUT', `${base}/statement-matching/settings`, { ownClientId: null }, {
      cookie,
    } as never);
    expect(noCsrf.statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('relays the 404 of a flag that is off and the 403 of a member who may not manage', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['billing GET /v1/statement-matching/settings'] = refusal(404, 'not_found');
    ctx.upstream.answers['billing PUT /v1/statement-matching/settings'] = refusal(
      403,
      'permission_missing',
    );
    expect((await get(`${base}/statement-matching/settings`)).statusCode).toBe(404);
    const res = await send('PUT', `${base}/statement-matching/settings`, { ownClientId: CLIENT });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('permission_missing');
  });
});

describe('statement imports and proposals (AF41d)', () => {
  it('lists the imports with a checked status filter', async () => {
    ctx = await firmApp();
    await get(`${base}/statement-imports?status=pending`);
    expect(ctx.upstream.seen[0]?.call.path).toBe('/v1/statement-imports?status=pending');
    expect((await get(`${base}/statement-imports?status=nope`)).statusCode).toBe(400);
  });

  it('asks for proposals of one statement and relays document_unavailable', async () => {
    ctx = await firmApp();
    const res = await send('POST', `${base}/statement-imports/${JOB}/proposals`);
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'billing',
      token: memberToken,
      call: { method: 'POST', path: `/v1/statement-imports/${JOB}/proposals` },
    });
    ctx.upstream.answers[`billing POST /v1/statement-imports/${JOB}/proposals`] = refusal(
      503,
      'document_unavailable',
    );
    const down = await send('POST', `${base}/statement-imports/${JOB}/proposals`);
    expect(down.statusCode).toBe(503);
    expect(down.json().code).toBe('document_unavailable');
    expect((await send('POST', `${base}/statement-imports/nope/proposals`)).statusCode).toBe(404);
  });
});

describe('statement matches (AF41d)', () => {
  it('lists the matches of a statement; the document is required and checked', async () => {
    ctx = await firmApp();
    const res = await get(`${base}/statement-matches?document=${JOB}&status=ambiguous`);
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.path).toBe(
      `/v1/statement-matches?document=${JOB}&status=ambiguous`,
    );
    expect((await get(`${base}/statement-matches`)).statusCode).toBe(400);
    expect((await get(`${base}/statement-matches?document=x`)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(1);
  });

  it('confirms with the chosen candidate, and with no body for a proposed one', async () => {
    ctx = await firmApp();
    await send('POST', `${base}/statement-matches/${JOB}/confirm`, { invoiceId: OTHER });
    await send('POST', `${base}/statement-matches/${JOB}/confirm`);
    expect(ctx.upstream.seen.map((s) => s.call.body)).toEqual([{ invoiceId: OTHER }, {}]);
    expect(ctx.upstream.seen[0]?.call.path).toBe(`/v1/statement-matches/${JOB}/confirm`);
    expect(
      (await send('POST', `${base}/statement-matches/${JOB}/confirm`, { invoiceId: 'x' }))
        .statusCode,
    ).toBe(400);
    expect((await send('POST', `${base}/statement-matches/nope/confirm`)).statusCode).toBe(404);
  });

  it('relays not_candidate, the conflict and the overpayment unchanged', async () => {
    ctx = await firmApp();
    const path = `billing POST /v1/statement-matches/${JOB}/confirm`;
    for (const [status, code] of [
      [400, 'validation_failed'],
      [409, 'transition_not_allowed'],
      [422, 'overpayment'],
    ] as const) {
      ctx.upstream.answers[path] = refusal(status, code);
      const res = await send('POST', `${base}/statement-matches/${JOB}/confirm`, {
        invoiceId: OTHER,
      });
      expect(res.statusCode).toBe(status);
      expect(res.json().code).toBe(code);
    }
  });

  it('rejects a match, needs the CSRF token and relays the conflict of a confirmed one', async () => {
    ctx = await firmApp();
    const url = `${base}/statement-matches/${JOB}/reject`;
    expect((await send('POST', url, undefined, { cookie } as never)).statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);
    expect((await send('POST', url)).statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      method: 'POST',
      path: `/v1/statement-matches/${JOB}/reject`,
    });
    ctx.upstream.answers[`billing POST /v1/statement-matches/${JOB}/reject`] = refusal(
      409,
      'transition_not_allowed',
    );
    expect((await send('POST', url)).statusCode).toBe(409);
  });
});

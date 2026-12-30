import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, JOB, cookie, firmApp, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => {
  await ctx.app.close();
});

const inject = (
  method: 'GET' | 'PUT' | 'DELETE',
  url: string,
  headers: Record<string, string> = {},
  payload?: object,
) =>
  ctx.app.inject({
    method,
    url,
    headers: { cookie, ...(method === 'GET' ? {} : { 'x-csrf-token': CSRF }), ...headers },
    ...(payload ? { payload } : {}),
  });

describe('how long an AML file is kept', () => {
  const base = `/api/firm/v1/aml-files/${JOB}`;
  const match = { 'if-match': '"2"' };

  it('passes a later date on, refuses unknown reasons, free text and a missing If-Match', async () => {
    ctx = await firmApp();
    const longer = { reason: 'longer_term', keepUntil: '2033-06-30' };
    const year = { reason: 'calendar_year', countFrom: '2027-01-01' };
    const url = `${base}/retention`;
    expect((await inject('PUT', url, {}, longer)).statusCode).toBe(400);
    expect((await inject('PUT', url, match, { ...longer, reason: 'x' })).statusCode).toBe(400);
    expect((await inject('PUT', url, match, { ...longer, note: 'why' })).statusCode).toBe(400);
    for (const body of [longer, year]) {
      expect((await inject('PUT', url, match, body)).statusCode).toBe(200);
      expect(ctx.upstream.seen.at(-1)).toMatchObject({
        service: 'compliance',
        call: { method: 'PUT', path: `/v1/aml-files/${JOB}/retention`, body, headers: match },
      });
    }
  });

  it('places and lifts a hold, and relays a refusal as it is', async () => {
    ctx = await firmApp();
    const url = `${base}/hold`;
    const body = { reason: 'firm_decision' };
    expect((await inject('PUT', url, match, { reason: 'other' })).statusCode).toBe(400);
    expect((await inject('PUT', url, {}, body)).statusCode).toBe(400);
    expect((await inject('PUT', url, match, body)).statusCode).toBe(200);
    expect((await inject('DELETE', url, {})).statusCode).toBe(400);
    expect((await inject('DELETE', url, match)).statusCode).toBe(200);
    expect(ctx.upstream.seen.slice(-2).map((s) => [s.call.method, s.call.path])).toEqual([
      ['PUT', `/v1/aml-files/${JOB}/hold`],
      ['DELETE', `/v1/aml-files/${JOB}/hold`],
    ]);
    ctx.upstream.answers[`compliance PUT /v1/aml-files/${JOB}/hold`] = {
      status: 403,
      body: { type: 'x', title: 'Forbidden', status: 403, code: 'partner_only' },
    };
    const refused = await inject('PUT', url, match, body);
    expect(refused.statusCode).toBe(403);
    expect(refused.json<{ code: string }>().code).toBe('partner_only');
  });

  it('reads the earlier review rounds; an id that is not one is 404', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`compliance GET /v1/aml-files/${JOB}/rounds`] = {
      status: 200,
      body: { items: [] },
    };
    const read = await inject('GET', `${base}/rounds`, {});
    expect([read.statusCode, read.json<unknown>()]).toEqual([200, { items: [] }]);
    for (const [method, part] of [
      ['GET', 'rounds'],
      ['PUT', 'retention'],
      ['PUT', 'hold'],
      ['DELETE', 'hold'],
    ] as const) {
      const answer = await inject(method, `/api/firm/v1/aml-files/nope/${part}`, match);
      expect(answer.statusCode).toBe(404);
    }
  });
});

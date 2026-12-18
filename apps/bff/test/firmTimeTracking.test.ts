import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, MEMBER, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const send = (
  method: 'POST' | 'PUT' | 'DELETE',
  url: string,
  payload?: object,
  headers: Record<string, string> = write,
) => ctx.app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) });
const JOB = '6f1d6b0e-6b0a-4a52-9a16-3b2a1f3a7c11';

describe('timer (AF24)', () => {
  it('reads, starts, pauses, resumes, stops and discards the member timer through work-service with the member token', async () => {
    ctx = await firmApp();
    const state = { timer: null, serverTime: '2026-12-18T08:00:00Z' };
    ctx.upstream.answers['work GET /v1/timer'] = { status: 200, body: state };
    const read = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/timer',
      headers: { cookie },
    });
    expect(read.json()).toEqual(state);
    expect(ctx.upstream.seen.at(-1)?.token).toBe(memberToken);

    ctx.upstream.answers['work POST /v1/timer/start'] = { status: 200, body: state };
    const start = await send('POST', '/api/firm/v1/timer/start', { jobId: JOB, billable: false });
    expect(start.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      body: { jobId: JOB, billable: false },
    });

    for (const action of ['pause', 'resume']) {
      ctx.upstream.answers[`work POST /v1/timer/${action}`] = { status: 200, body: state };
      expect((await send('POST', `/api/firm/v1/timer/${action}`, {})).statusCode).toBe(200);
    }

    const stopped = { entry: null, minutes: 0 };
    ctx.upstream.answers['work POST /v1/timer/stop'] = { status: 200, body: stopped };
    const stop = await send('POST', '/api/firm/v1/timer/stop', { note: 'Example call' });
    expect(stop.json()).toEqual(stopped);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({ body: { note: 'Example call' } });

    ctx.upstream.answers['work DELETE /v1/timer'] = { status: 204, body: undefined };
    expect((await send('DELETE', '/api/firm/v1/timer')).statusCode).toBe(204);
  });

  it('refuses a malformed start or stop, a write without the CSRF token, and gives the service’s 404 while the flag is off', async () => {
    ctx = await firmApp();
    expect((await send('POST', '/api/firm/v1/timer/start', { jobId: 'nope' })).statusCode).toBe(
      400,
    );
    expect(
      (await send('POST', '/api/firm/v1/timer/start', { jobId: JOB, extra: 1 })).statusCode,
    ).toBe(400);
    expect(
      (await send('POST', '/api/firm/v1/timer/stop', { note: 'x'.repeat(201) })).statusCode,
    ).toBe(400);
    expect((await send('POST', '/api/firm/v1/timer/start', {}, { cookie })).statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);

    ctx.upstream.answers['work GET /v1/timer'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const off = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/timer',
      headers: { cookie },
    });
    expect(off.statusCode).toBe(404);
    ctx.upstream.answers['work POST /v1/timer/pause'] = {
      status: 400,
      body: { type: 'x', title: 'Invalid', status: 400, code: 'validation_failed' },
    };
    expect((await send('POST', '/api/firm/v1/timer/pause', {})).statusCode).toBe(400);
  });
});

describe('time settings (AF24)', () => {
  it('reads the settings as the service sends them and sets rounding and rates with the member token', async () => {
    ctx = await firmApp();
    const settings = {
      roundingMinutes: 15,
      roundingMode: 'up',
      currency: 'EUR',
      canManage: false,
      members: [{ memberId: MEMBER, billableRate: '80.00' }],
      services: [],
    };
    ctx.upstream.answers['work GET /v1/time-settings'] = { status: 200, body: settings };
    const read = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/time-settings',
      headers: { cookie },
    });
    expect(read.json()).toEqual(settings);

    ctx.upstream.answers['work PUT /v1/time-settings/rounding'] = { status: 204, body: undefined };
    expect(
      (await send('PUT', '/api/firm/v1/time-settings/rounding', { minutes: 15, mode: 'nearest' }))
        .statusCode,
    ).toBe(204);

    ctx.upstream.answers[`work PUT /v1/time-settings/members/${MEMBER}`] = {
      status: 204,
      body: undefined,
    };
    const member = await send('PUT', `/api/firm/v1/time-settings/members/${MEMBER}`, {
      billableRate: 80,
      costRate: 30.5,
    });
    expect(member.statusCode).toBe(204);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      body: { billableRate: 80, costRate: 30.5 },
    });

    ctx.upstream.answers['work PUT /v1/time-settings/services/vat'] = {
      status: 204,
      body: undefined,
    };
    const service = await send('PUT', '/api/firm/v1/time-settings/services/vat', {
      billableRate: null,
      billable: false,
    });
    expect(service.statusCode).toBe(204);
  });

  it('refuses a bad mode, rate, member id or service key, and a manager-only write the service refuses stays 403', async () => {
    ctx = await firmApp();
    expect(
      (await send('PUT', '/api/firm/v1/time-settings/rounding', { minutes: 15, mode: 'down' }))
        .statusCode,
    ).toBe(400);
    expect(
      (await send('PUT', '/api/firm/v1/time-settings/members/nope', { billableRate: 5 }))
        .statusCode,
    ).toBe(404);
    expect(
      (await send('PUT', `/api/firm/v1/time-settings/members/${MEMBER}`, { billableRate: -1 }))
        .statusCode,
    ).toBe(400);
    expect(
      (await send('PUT', `/api/firm/v1/time-settings/members/${MEMBER}`, { costRate: 20000 }))
        .statusCode,
    ).toBe(400);
    expect(
      (await send('PUT', '/api/firm/v1/time-settings/services/Bad_Key', { billableRate: 5 }))
        .statusCode,
    ).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);

    ctx.upstream.answers[`work PUT /v1/time-settings/members/${MEMBER}`] = {
      status: 403,
      body: { type: 'x', title: 'Forbidden', status: 403, code: 'permission_missing' },
    };
    const denied = await send('PUT', `/api/firm/v1/time-settings/members/${MEMBER}`, {
      costRate: 30,
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe('permission_missing');
  });
});

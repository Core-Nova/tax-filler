import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, MEMBER, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };

const put = (url: string, payload: object, headers: Record<string, string> = write) =>
  ctx.app.inject({ method: 'PUT', url, headers, payload });
const BOM = '﻿';

describe('report CSV export (AF36)', () => {
  it('passes the file on as the service sent it, byte order mark included, and never lets it be cached', async () => {
    ctx = await firmApp();
    const bytes = Buffer.from(BOM + 'clientId;billableHours\r\nc1;1,50\r\n', 'utf8');
    ctx.upstream.answers['insights GET /v1/reports/profitability/export'] = {
      status: 200,
      body: undefined,
      file: {
        contentType: 'text/csv;charset=UTF-8',
        disposition: 'attachment; filename="report-profitability-2026-12-01_2026-12-31.csv"',
        bytes,
      },
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/reports/profitability/export?from=2026-12-01&to=2026-12-31&delimiter=semicolon&decimal=comma&x=1',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.rawPayload.equals(bytes)).toBe(true);
    expect(res.rawPayload.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const seen = ctx.upstream.seen.at(-1);
    expect(seen?.token).toBe(memberToken);
    expect(seen?.call.path).toBe(
      '/v1/reports/profitability/export?from=2026-12-01&to=2026-12-31&delimiter=semicolon&decimal=comma',
    );
    expect(seen?.call.headers).toMatchObject({ accept: 'text/csv' });
  });

  it('rejects an unknown delimiter, and a refusal or a flag that is off comes back as the service said', async () => {
    ctx = await firmApp();
    const bad = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/reports/wip/export?delimiter=tab',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
    const denied = { type: 'x', title: 'Forbidden', status: 403, code: 'permission_missing' };
    ctx.upstream.answers['insights GET /v1/reports/revenue/export'] = { status: 403, body: denied };
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/reports/revenue/export',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('permission_missing');
    ctx.upstream.answers['insights GET /v1/reports/wip/export'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const off = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/reports/wip/export',
      headers: { cookie },
    });
    expect(off.statusCode).toBe(404);
  });
});

describe('capacity settings (AF36)', () => {
  it('reads and sets the firm default and a member’s hours through work-service with the member token', async () => {
    ctx = await firmApp();
    const settings = { defaultWeeklyHours: '40.00', firmDefaultSet: false, members: [] };
    ctx.upstream.answers['work GET /v1/capacity/settings'] = { status: 200, body: settings };
    const read = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/capacity/settings',
      headers: { cookie },
    });
    expect(read.json()).toEqual(settings);
    ctx.upstream.answers['work PUT /v1/capacity/settings/default'] = {
      status: 204,
      body: undefined,
    };
    const def = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/capacity/settings/default',
      headers: write,
      payload: { weeklyHours: 36.5 },
    });
    expect(def.statusCode).toBe(204);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      body: { weeklyHours: 36.5 },
    });
    ctx.upstream.answers[`work PUT /v1/capacity/settings/members/${MEMBER}`] = {
      status: 204,
      body: undefined,
    };
    const own = await ctx.app.inject({
      method: 'PUT',
      url: `/api/firm/v1/capacity/settings/members/${MEMBER}`,
      headers: write,
      payload: { weeklyHours: null },
    });
    expect(own.statusCode).toBe(204);
  });

  it('refuses hours out of range, a null firm default, a bad member id, and a write without the CSRF token', async () => {
    ctx = await firmApp();
    expect(
      (await put('/api/firm/v1/capacity/settings/default', { weeklyHours: 81 })).statusCode,
    ).toBe(400);
    expect(
      (await put('/api/firm/v1/capacity/settings/default', { weeklyHours: null })).statusCode,
    ).toBe(400);
    expect(
      (await put('/api/firm/v1/capacity/settings/default', { weeklyHours: 30, extra: 1 }))
        .statusCode,
    ).toBe(400);
    expect(
      (await put('/api/firm/v1/capacity/settings/members/nope', { weeklyHours: 30 })).statusCode,
    ).toBe(404);
    const noCsrf = await put(
      '/api/firm/v1/capacity/settings/default',
      { weeklyHours: 30 },
      { cookie },
    );
    expect(noCsrf.statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

const JOB = '6f9619ff-8b86-4d11-b42d-00c04fc964ff';
const post = (payload: object, headers: Record<string, string> = write) =>
  ctx.app.inject({ method: 'POST', url: '/api/firm/v1/planner/moves', headers, payload });

describe('planner week and moves (AF36)', () => {
  it('passes the week on with the member token and returns what work-service answers', async () => {
    ctx = await firmApp();
    const week = { week: '2026-W51', members: [], unassigned: [] };
    ctx.upstream.answers['work GET /v1/planner/week'] = { status: 200, body: week };
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/planner/week?week=2026-W51',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(week);
    expect(ctx.upstream.seen.at(-1)?.token).toBe(memberToken);
  });

  it('refuses a missing or malformed week without calling the service, and passes a flag that is off through', async () => {
    ctx = await firmApp();
    for (const url of ['/api/firm/v1/planner/week', '/api/firm/v1/planner/week?week=next']) {
      expect((await ctx.app.inject({ method: 'GET', url, headers: { cookie } })).statusCode).toBe(
        400,
      );
    }
    expect(ctx.upstream.seen).toHaveLength(0);
    ctx.upstream.answers['work GET /v1/planner/week'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const off = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/planner/week?week=2026-W51',
      headers: { cookie },
    });
    expect(off.statusCode).toBe(404);
  });

  it('moves work with the member token, and refuses a bad body or a write without the CSRF token', async () => {
    ctx = await firmApp();
    const result = { kind: 'job', id: JOB, memberId: MEMBER, version: 2 };
    ctx.upstream.answers['work POST /v1/planner/moves'] = { status: 200, body: result };
    const ok = await post({ kind: 'job', id: JOB, memberId: MEMBER });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual(result);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      token: memberToken,
      call: { method: 'POST', body: { kind: 'job', id: JOB, memberId: MEMBER } },
    });
    const seen = ctx.upstream.seen.length;
    expect((await post({ kind: 'other', id: JOB, memberId: MEMBER })).statusCode).toBe(400);
    expect((await post({ kind: 'job', id: 'x', memberId: MEMBER })).statusCode).toBe(400);
    expect((await post({ kind: 'job', id: JOB, memberId: MEMBER, extra: 1 })).statusCode).toBe(400);
    expect((await post({ kind: 'job', id: JOB, memberId: MEMBER }, { cookie })).statusCode).toBe(
      403,
    );
    expect(ctx.upstream.seen).toHaveLength(seen);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, JOB, CLIENT, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const files = `/api/firm/v1/files/${JOB}`;

const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const post = (url: string, payload: object) =>
  ctx.app.inject({ method: 'POST', url, headers: write, payload });

function answerCsv(path: string) {
  ctx.upstream.answers[`document GET ${path}`] = {
    status: 200,
    body: undefined,
    file: {
      contentType: 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="statement.csv"',
      bytes: Buffer.from('rowType,statement\r\nopening,1\r\n'),
    },
  };
}

describe('bank statement view (AF41)', () => {
  it('passes the statement read with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document GET /v1/files/${JOB}/statement`] = {
      status: 200,
      body: { fileId: JOB, statements: [] },
    };
    const res = await get(`${files}/statement`);
    expect(res.statusCode).toBe(200);
    expect(res.json().fileId).toBe(JOB);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'document',
      token: memberToken,
      call: { method: 'GET', path: `/v1/files/${JOB}/statement` },
    });
  });

  it('relays the 404 of a flag that is off or a file without a statement', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document GET /v1/files/${JOB}/statement`] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    expect((await get(`${files}/statement`)).statusCode).toBe(404);
    expect((await get('/api/firm/v1/files/nope/statement')).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(1);
  });
});

describe('CSV exports (AF41)', () => {
  it('streams the statement CSV as an attachment, never cached, with the delimiter', async () => {
    ctx = await firmApp();
    answerCsv(`/v1/files/${JOB}/statement/export`);
    const res = await get(`${files}/statement/export?delimiter=semicolon&other=1`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.rawPayload.toString()).toContain('opening,1');
    expect(ctx.upstream.seen[0]?.call.path).toBe(
      `/v1/files/${JOB}/statement/export?delimiter=semicolon`,
    );
    expect(ctx.upstream.seen[0]?.token).toBe(memberToken);
  });

  it('refuses a delimiter the service does not know before any call', async () => {
    ctx = await firmApp();
    expect((await get(`${files}/statement/export?delimiter=tab`)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('passes the files index of a client with its narrowing', async () => {
    ctx = await firmApp();
    answerCsv('/v1/bookkeeping/files-index');
    const res = await get(`/api/firm/v1/bookkeeping/files-index?client=${CLIENT}&year=2026`);
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.path).toBe(
      `/v1/bookkeeping/files-index?client=${CLIENT}&year=2026`,
    );
  });

  it('needs a client id and a sensible year, and relays a refusal', async () => {
    ctx = await firmApp();
    expect((await get('/api/firm/v1/bookkeeping/files-index')).statusCode).toBe(400);
    expect(
      (await get(`/api/firm/v1/bookkeeping/files-index?client=${CLIENT}&year=1900`)).statusCode,
    ).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
    ctx.upstream.answers['document GET /v1/bookkeeping/files-index'] = {
      status: 422,
      body: { type: 'x', title: 'Too large', status: 422, code: 'index_too_large' },
    };
    const res = await get(`/api/firm/v1/bookkeeping/files-index?client=${CLIENT}`);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('index_too_large');
  });
});

describe('SAF-T readiness (AF41)', () => {
  const url = '/api/firm/v1/bookkeeping/saft-readiness';

  it('passes the facts and the answer', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document POST /v1/bookkeeping/saft-readiness'] = {
      status: 200,
      body: { status: 'phase_found', verify: false },
    };
    const body = { clientId: CLIENT, sizeClass: 'large', vatRegistered: true };
    const res = await post(url, body);
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('phase_found');
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'document',
      token: memberToken,
      call: { method: 'POST', path: '/v1/bookkeeping/saft-readiness', body },
    });
  });

  it('refuses a body with an unknown size class, a bad amount or another property', async () => {
    ctx = await firmApp();
    for (const bad of [
      { clientId: CLIENT, sizeClass: 'huge' },
      { clientId: CLIENT, sizeClass: 'small', netSalesRevenue: '1e9' },
      { clientId: CLIENT, sizeClass: 'small', extra: 1 },
      { sizeClass: 'small' },
    ]) {
      expect((await post(url, bad)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('needs the CSRF token', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({
      method: 'POST',
      url,
      headers: { cookie },
      payload: { clientId: CLIENT, sizeClass: 'small' },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

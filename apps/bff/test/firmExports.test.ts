import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => {
  await ctx.app.close();
});

const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const post = (url: string) =>
  ctx.app.inject({ method: 'POST', url, headers: { cookie, 'x-csrf-token': CSRF } });

const codeOf = (res: { json: () => unknown }) => (res.json() as { code: string }).code;

const EXPORT = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const BASE = '/api/firm/v1/firm-exports';
const exportBody = (status: string, extra: object = {}) => ({
  id: EXPORT,
  status,
  requestedBy: 'member',
  createdAt: '2026-12-09T10:00:00.000Z',
  updatedAt: '2026-12-09T10:00:00.000Z',
  clientsTotal: 12,
  clientsDone: 0,
  clientsLeftOut: 2,
  ...extra,
});
const problemBody = (status: number, code: string, extra: object = {}) => ({
  type: `https://taxfiller.example/problems/${code}`,
  title: 'Problem',
  status,
  code,
  ...extra,
});

describe('firm export (AF27)', () => {
  it('starts an export with the member token and relays the 202', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document POST /v1/firm-exports'] = {
      status: 202,
      body: exportBody('queued'),
    };
    const res = await post(BASE);
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual(exportBody('queued'));
    expect(ctx.upstream.seen).toHaveLength(1);
    expect(ctx.upstream.seen[0]?.token).toBe(memberToken);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({ method: 'POST', path: '/v1/firm-exports' });
    expect(ctx.upstream.seen[0]?.call.body).toBeUndefined();
  });

  it('lists the exports and reads one with its progress', async () => {
    ctx = await firmApp();
    const running = exportBody('running', { clientsDone: 5 });
    ctx.upstream.answers['document GET /v1/firm-exports'] = {
      status: 200,
      body: { items: [running] },
    };
    ctx.upstream.answers[`document GET /v1/firm-exports/${EXPORT}`] = {
      status: 200,
      body: running,
    };
    expect((await get(BASE)).json()).toEqual({ items: [running] });
    expect((await get(`${BASE}/${EXPORT}`)).json()).toEqual(running);
    expect(ctx.upstream.seen.map((s) => s.call.path)).toEqual([
      '/v1/firm-exports',
      `/v1/firm-exports/${EXPORT}`,
    ]);
    expect(ctx.upstream.seen.every((s) => s.token === memberToken)).toBe(true);
  });

  it('relays a download link', async () => {
    ctx = await firmApp();
    const link = {
      url: 'https://s3.example/archive',
      expiresInSeconds: 900,
      expiresAt: '2026-12-09T10:15:00.000Z',
    };
    ctx.upstream.answers[`document POST /v1/firm-exports/${EXPORT}/link`] = {
      status: 200,
      body: link,
    };
    const res = await post(`${BASE}/${EXPORT}/link`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(link);
  });

  it('relays 403 (not a partner) and 404 (flag off) unchanged', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document POST /v1/firm-exports'] = {
      status: 403,
      body: problemBody(403, 'partner_only'),
    };
    ctx.upstream.answers['document GET /v1/firm-exports'] = {
      status: 404,
      body: problemBody(404, 'not_found'),
    };
    const refused = await post(BASE);
    expect(refused.statusCode).toBe(403);
    expect(codeOf(refused)).toBe('partner_only');
    const off = await get(BASE);
    expect(off.statusCode).toBe(404);
    expect(codeOf(off)).toBe('not_found');
  });

  it('relays 409 export_running with the running export id, and a link that is not ready', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document POST /v1/firm-exports'] = {
      status: 409,
      body: problemBody(409, 'export_running', { exportId: EXPORT }),
    };
    ctx.upstream.answers[`document POST /v1/firm-exports/${EXPORT}/link`] = {
      status: 409,
      body: problemBody(409, 'export_running'),
    };
    const running = await post(BASE);
    expect(running.statusCode).toBe(409);
    expect(running.json()).toMatchObject({ code: 'export_running', exportId: EXPORT });
    const early = await post(`${BASE}/${EXPORT}/link`);
    expect(early.statusCode).toBe(409);
    expect(codeOf(early)).toBe('export_running');
  });

  it('answers 502 upstream_unavailable when document-service does not answer', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document POST /v1/firm-exports'] = 'throw';
    ctx.upstream.answers['document GET /v1/firm-exports'] = 'throw';
    const res = await post(BASE);
    expect(res.statusCode).toBe(502);
    expect(codeOf(res)).toBe('upstream_unavailable');
    expect((await get(BASE)).statusCode).toBe(502);
  });

  it('refuses an id that is not a UUID without calling document-service', async () => {
    ctx = await firmApp();
    expect((await get(`${BASE}/not-a-uuid`)).statusCode).toBe(404);
    expect((await post(`${BASE}/not-a-uuid/link`)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

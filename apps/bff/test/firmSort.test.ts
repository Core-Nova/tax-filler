import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, JOB, KEY, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };

const inject = (
  method: 'GET' | 'POST',
  url: string,
  headers: Record<string, string> = {},
  payload?: object,
) =>
  ctx.app.inject({
    method,
    url,
    headers: method === 'GET' ? { cookie, ...headers } : { ...write, ...headers },
    ...(payload ? { payload } : {}),
  });

describe('the sort queue (AF12)', () => {
  it('reads the queue from document-service with the member token and drops other parameters', async () => {
    ctx = await firmApp();
    const res = await inject(
      'GET',
      `/api/firm/v1/files/sort-queue?client=${KEY}&year=2026&limit=20&evil=1`,
    );
    expect(res.statusCode).toBe(200);
    const seen = ctx.upstream.seen[0];
    expect(seen).toMatchObject({ service: 'document', token: memberToken });
    const url = new URL(`http://x${seen?.call.path}`);
    expect(url.pathname).toBe('/v1/files/sort-queue');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client: KEY,
      year: '2026',
      limit: '20',
    });
  });

  it('refuses a malformed client or limit', async () => {
    ctx = await firmApp();
    expect((await inject('GET', '/api/firm/v1/files/sort-queue?client=nope')).statusCode).toBe(400);
    expect((await inject('GET', '/api/firm/v1/files/sort-queue?limit=1000')).statusCode).toBe(400);
  });

  it('relays the 404 of a firm that has the sorting off', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document GET /v1/files/sort-queue'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    expect((await inject('GET', '/api/firm/v1/files/sort-queue')).statusCode).toBe(404);
  });
});

describe('a person sorts a file (AF12)', () => {
  const url = `/api/firm/v1/files/${JOB}/sort`;

  it('passes the kind, the keyword to learn and If-Match', async () => {
    ctx = await firmApp();
    const body = { kind: 'other', learn: { text: 'Заповед за командировка' } };
    const res = await inject('POST', url, { 'if-match': '"2"' }, body);
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'document',
      call: { method: 'POST', path: `/v1/files/${JOB}/sort`, body, headers: { 'if-match': '"2"' } },
    });
  });

  it('passes what the document is with its kind (TX21)', async () => {
    ctx = await firmApp();
    const body = { kind: 'purchase_invoices', docType: 'credit_note' };
    await inject('POST', url, { 'if-match': '"2"' }, body);
    expect(ctx.upstream.seen[0]?.call.body).toEqual(body);
    const bad = await inject('POST', url, { 'if-match': '"2"' }, { ...body, docType: 'No key' });
    expect(bad.statusCode).toBe(400);
  });

  it('needs If-Match, a known kind and no other property', async () => {
    ctx = await firmApp();
    expect((await inject('POST', url, {}, { kind: 'other' })).statusCode).toBe(400);
    const headers = { 'if-match': '"2"' };
    expect((await inject('POST', url, headers, { kind: 'poems' })).statusCode).toBe(400);
    expect((await inject('POST', url, headers, { kind: 'other', x: 1 })).statusCode).toBe(400);
    expect(
      (await inject('POST', url, headers, { kind: 'other', learn: { text: 'ab' } })).statusCode,
    ).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('a malformed id is 404 and the answer of the service comes back unchanged', async () => {
    ctx = await firmApp();
    expect(
      (await inject('POST', '/api/firm/v1/files/nope/sort', {}, { kind: 'other' })).statusCode,
    ).toBe(404);
    ctx.upstream.answers[`document POST /v1/files/${JOB}/sort`] = {
      status: 409,
      body: { type: 'x', title: 'Conflict', status: 409, code: 'transition_not_allowed' },
    };
    const res = await inject('POST', url, { 'if-match': '"2"' }, { kind: 'other' });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('transition_not_allowed');
  });
});

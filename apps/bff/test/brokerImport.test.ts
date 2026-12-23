import { beforeEach, describe, expect, it } from 'vitest';
import type { BrokerImportClient } from '../src/clients/brokerImport.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CASE, DOC, DocsHarness, base, headers } from './documentsHarness.js';

const CSV =
  'trade_date,instrument,asset_kind,currency,proceeds,cost\r\n2026-03-04,Example Fund A,shares,EUR,10,5\r\n';

class FakeBroker implements BrokerImportClient {
  calls: { op: string; args: unknown[] }[] = [];
  answer: UpstreamResponse = { status: 201, body: { count: 1, created: 1, documents: [] } };
  importCsv(token: string, caseId: string, taxYear: number, csv: Buffer) {
    this.calls.push({ op: 'importCsv', args: [token, caseId, taxYear, csv.toString('utf8')] });
    return Promise.resolve(this.answer);
  }
  template() {
    this.calls.push({ op: 'template', args: [] });
    return Promise.resolve(this.answer);
  }
  confirmMany(token: string, caseId: string, ids: string[], ifMatch: string | undefined) {
    this.calls.push({ op: 'confirmMany', args: [token, caseId, ids, ifMatch] });
    return Promise.resolve(this.answer);
  }
}

const h = new DocsHarness();
let broker: FakeBroker;

beforeEach(async () => {
  broker = new FakeBroker();
  await h.setup(undefined, broker);
  h.filing.by.getCase = { status: 200, body: { taxYear: 2026 } };
});

const post = (url: string, payload: string | object, type = 'text/csv', extra = {}) =>
  h.app.inject({
    method: 'POST',
    url,
    headers: { ...headers, 'content-type': type, ...extra },
    payload,
  });

describe('broker CSV import (K19)', () => {
  it('sends the bytes as they came with the case tax year and the session token', async () => {
    const res = await post(`${base}/documents/broker-csv`, CSV);
    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(broker.calls[0]).toEqual({
      op: 'importCsv',
      args: ['access-session', CASE, 2026, CSV],
    });
  });

  it('refuses another type with 415 and a larger body with 413, before any call', async () => {
    expect((await post(`${base}/documents/broker-csv`, '{}', 'application/json')).statusCode).toBe(
      415,
    );
    const big = 'x'.repeat(2 * 1024 * 1024 + 1);
    const res = await post(`${base}/documents/broker-csv`, big);
    expect(res.statusCode).toBe(413);
    expect(res.json<{ code: string }>().code).toBe('file_too_large');
    expect(broker.calls).toHaveLength(0);
  });

  it('keeps the issues of a refused file, only row, column and code', async () => {
    broker.answer = {
      status: 422,
      body: {
        code: 'broker_csv_invalid',
        issues: [
          { row: 2, column: 'proceeds', code: 'invalid_amount', cell: '1 200' },
          { row: 'x', column: 'cost', code: 'invalid_amount' },
        ],
      },
    };
    const res = await post(`${base}/documents/broker-csv`, CSV);
    expect(res.statusCode).toBe(422);
    expect(res.json<{ issues: unknown }>().issues).toEqual([
      { row: 2, column: 'proceeds', code: 'invalid_amount' },
    ]);
    expect(res.body).not.toContain('1 200');
  });

  it('passes a 404 of the flag being off', async () => {
    broker.answer = { status: 404, body: { code: 'not_found' } };
    const res = await post(`${base}/documents/broker-csv`, CSV);
    expect(res.statusCode).toBe(404);
  });

  it('needs a session and the CSRF token', async () => {
    const anonymous = await h.app.inject({
      method: 'POST',
      url: `${base}/documents/broker-csv`,
      headers: { 'content-type': 'text/csv' },
      payload: CSV,
    });
    expect(anonymous.statusCode).toBe(401);
    const noCsrf = await h.app.inject({
      method: 'POST',
      url: `${base}/documents/broker-csv`,
      headers: { cookie: headers.cookie ?? '', 'content-type': 'text/csv' },
      payload: CSV,
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(broker.calls).toHaveLength(0);
  });

  it('serves the template without a session', async () => {
    broker.answer = {
      status: 200,
      body: undefined,
      file: {
        contentType: 'text/csv; charset=utf-8',
        disposition: 'attachment; filename="taxfiller-trades-template.csv"',
        bytes: Buffer.from('trade_date,instrument\r\n'),
      },
    };
    const res = await h.app.inject({ method: 'GET', url: '/api/v1/documents/broker-csv/template' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body).toBe('trade_date,instrument\r\n');
  });

  it('confirms many with the If-Match and checks the list', async () => {
    broker.answer = { status: 200, body: { confirmed: [DOC] } };
    const ok = await post(
      `${base}/proposals/confirm-many`,
      { documentIds: [DOC] },
      'application/json',
      { 'if-match': '"4"' },
    );
    expect(ok.statusCode).toBe(200);
    expect(broker.calls[0]).toEqual({
      op: 'confirmMany',
      args: ['access-session', CASE, [DOC], '"4"'],
    });
    const empty = await post(
      `${base}/proposals/confirm-many`,
      { documentIds: [] },
      'application/json',
    );
    expect(empty.statusCode).toBe(400);
    const notIds = await post(
      `${base}/proposals/confirm-many`,
      { documentIds: ['x'] },
      'application/json',
    );
    expect(notIds.statusCode).toBe(400);
  });
});

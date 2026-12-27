import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DocumentTypesClient } from '../src/clients/documentTypes.js';
import { DocumentTypesService } from '../src/services/documentTypes.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { OpenApiContract } from './contract/openapi.js';
import { FIRM, OTHER_FIRM, firmApp, jwt, memberToken } from './firmHarness.js';

const text = (bg: string, en: string) => ({ bg, en });

const page = (version = 1) => ({
  country: 'BG',
  version,
  groups: [{ key: 'purchases_sales', title: text('Покупки и продажби', 'Purchases and sales') }],
  items: [
    {
      docType: 'credit_note',
      title: text('Кредитно известие', 'Credit note'),
      help: text('Намалява фактура.', 'Reduces an invoice.'),
      group: 'purchases_sales',
      use: 'data',
      sensitivity: 'business',
      retention: { years: 11, verify: true, basis: ['ZSCH-12'] },
      kinds: ['sales_invoices', 'purchase_invoices'],
      feeds: { services: ['vat_monthly'], forms: [] },
      state: 'scanned',
      verify: false,
      aliases: [],
    },
  ],
});

class FakeRegistry implements DocumentTypesClient {
  tokens: string[] = [];
  reply: UpstreamResponse | 'throw' = { status: 200, body: page() };

  registry(token: string): Promise<UpstreamResponse> {
    this.tokens.push(token);
    if (this.reply === 'throw') return Promise.reject(new Error('connect ECONNREFUSED'));
    return Promise.resolve(this.reply);
  }
}

const OFF: UpstreamResponse = {
  status: 404,
  body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
};
const TTL = 30_000;
const personToken = jwt({});
const PERSON = '/api/v1/document-types';
const FIRM_URL = '/api/firm/v1/document-types';

let clock: number;
let upstream: FakeRegistry;
let app: FastifyInstance;

beforeEach(async () => {
  clock = 1_800_000_000_000;
  upstream = new FakeRegistry();
  const built = await firmApp(memberToken, 2000, undefined, () => ({
    documentTypes: new DocumentTypesService(upstream, TTL, () => clock),
  }));
  app = built.app;
});

afterEach(async () => {
  await app.close();
});

const get = (url: string, token?: string, headers: Record<string, string> = {}) =>
  app.inject({
    method: 'GET',
    url,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
  });
const codeOf = (res: LightMyRequestResponse) => res.json<{ code: string }>().code;

describe('the registry of document types (TX21)', () => {
  it('answers a person and a firm member the same, with the tag of its version', async () => {
    const person = await get(PERSON, personToken);
    const member = await get(FIRM_URL, memberToken);
    for (const res of [person, member]) {
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual(page());
      expect(res.headers['etag']).toBe('"BG-1"');
      expect(res.headers['cache-control']).toBe('private, no-cache');
    }
    new OpenApiContract('bff.yaml').check('get', PERSON, person);
    new OpenApiContract('bff-firm.yaml').check('get', FIRM_URL, member);
    expect(upstream.tokens).toEqual([personToken, memberToken]);
  });

  it('is 304 for the version the browser has, 200 for another', async () => {
    const same = await get(PERSON, personToken, { 'if-none-match': 'W/"BG-1"' });
    expect([same.statusCode, same.body]).toEqual([304, '']);
    expect((await get(PERSON, personToken, { 'if-none-match': '"BG-0"' })).statusCode).toBe(200);
  });

  it('asks once per caller while it is fresh, and again after', async () => {
    await get(PERSON, personToken);
    await get(PERSON, personToken);
    expect(upstream.tokens).toHaveLength(1);
    await get(FIRM_URL, memberToken); // another caller: the flag may differ
    await get(FIRM_URL, jwt({ ws: OTHER_FIRM, ws_roles: ['partner'] }));
    expect(upstream.tokens).toHaveLength(3);
    clock += TTL;
    upstream.reply = { status: 200, body: page(2) };
    expect((await get(PERSON, personToken)).headers['etag']).toBe('"BG-2"');
    expect(upstream.tokens).toHaveLength(4);
  });

  it('a colleague of the same firm shares the firm answer', async () => {
    await get(FIRM_URL, memberToken);
    await get(FIRM_URL, jwt({ sub: 'colleague', ws: FIRM, ws_roles: ['partner'] }));
    expect(upstream.tokens).toHaveLength(1);
  });

  it('is 404 while the flag is off, and never remembers it', async () => {
    upstream.reply = OFF;
    const off = await get(PERSON, personToken);
    expect([off.statusCode, codeOf(off)]).toEqual([404, 'not_found']);
    upstream.reply = { status: 200, body: page() };
    expect((await get(PERSON, personToken)).statusCode).toBe(200);
  });

  it('is a clean 502 when document-service fails or answers something else', async () => {
    for (const reply of ['throw', { status: 200, body: { items: [] } }] as const) {
      upstream.reply = reply;
      const res = await get(PERSON, personToken);
      expect([res.statusCode, codeOf(res)]).toEqual([502, 'upstream_error']);
    }
  });

  it('needs a session, and a firm for the firm address', async () => {
    expect((await get(PERSON)).statusCode).toBe(401);
    expect((await get(FIRM_URL)).statusCode).toBe(401);
    expect((await get(FIRM_URL, personToken)).statusCode).toBe(404);
    expect(upstream.tokens).toEqual([]);
  });
});

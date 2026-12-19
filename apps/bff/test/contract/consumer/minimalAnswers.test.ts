// The fields the BFF really reads (Q02): every answer of filing-service and submission-service is replaced by the
// smallest one its contract allows (only the required properties) and by the fullest one, and the taxpayer routes that
// read them must still answer something their own contract (bff.yaml) lists. A route that dies on a property the
// service contract marks optional shows up here as a 500 or as an answer outside bff.yaml.
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { base, computation, makeHarness, type Harness } from '../../finishHarness.js';
import { OpenApiContract } from '../openapi.js';
import { answerFor, type ClientCase } from './support.js';
import type { Shape } from './example.js';

const bff = new OpenApiContract('bff.yaml');

/** The fake's operation names and the contract operation each one stands for. */
const FILING_OPS: Record<string, string> = {
  listCases: 'GET /v1/cases',
  interview: 'GET /v1/cases/{id}/interview',
  getCase: 'GET /v1/cases/{id}',
  details: 'GET /v1/cases/{id}/details',
  putDetails: 'PUT /v1/cases/{id}/details',
  computation: 'GET /v1/cases/{id}/computation',
  missing: 'GET /v1/cases/{id}/missing',
  caseDocuments: 'GET /v1/cases/{id}/documents',
  transition: 'POST /v1/cases/{id}/transitions',
};
const SUBMISSION_OPS: Record<string, string> = {
  list: 'GET /v1/preparations',
  create: 'POST /v1/preparations',
  getPreparation: 'GET /v1/preparations/{id}',
};

const caseOf = (hits: string): ClientCase<never> => ({
  method: 'x',
  hits,
  call: () => Promise.resolve(),
});

/** The BFF reads currency `BGN`/`EUR` only (finish.ts CURRENCIES) where filing.yaml allows any ISO code: see fieldReads. */
function narrowed(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value).replace(/"currency":"AAA"/g, '"currency":"EUR"'));
}

function feed(h: Harness, shape: Shape): void {
  for (const [op, hits] of Object.entries(FILING_OPS)) {
    const { status, body } = answerFor(caseOf(hits), 'filing.yaml', shape);
    h.filing.by[op] = { status, body: narrowed(body) };
  }
  // filing.yaml types `computation` as an open object (tax-engine's, unchanged), so no example can fill it in
  const computed = h.filing.by.computation as { status: number; body: Record<string, unknown> };
  computed.body = { ...computed.body, computation: computation() };
  for (const [op, hits] of Object.entries(SUBMISSION_OPS)) {
    const { status, body } = answerFor(caseOf(hits), 'submission.yaml', shape);
    h.submission.by[op] = { status, body };
  }
}

interface Route {
  /** What the BFF answers when every upstream answer is contract-valid; absent: anything its contract lists but a 500. */
  expect?: number;
  method: 'GET' | 'POST' | 'PUT';
  template: string;
  url: string;
  payload?: object;
  headers?: Record<string, string>;
}

const ROUTES: Route[] = [
  { expect: 200, method: 'GET', template: '/api/v1/home', url: '/api/v1/home' },
  { expect: 200, method: 'GET', template: '/api/v1/cases/{id}/missing', url: `${base}/missing` },
  { expect: 200, method: 'GET', template: '/api/v1/cases/{id}/review', url: `${base}/review` },
  { expect: 200, method: 'GET', template: '/api/v1/cases/{id}/details', url: `${base}/details` },
  { method: 'POST', template: '/api/v1/cases/{id}/prepare', url: `${base}/prepare`, payload: {} },
  {
    method: 'POST',
    template: '/api/v1/cases/{id}/approve',
    url: `${base}/approve`,
    headers: { 'if-match': '"7"' },
  },
  {
    method: 'POST',
    template: '/api/v1/cases/{id}/send-to-client',
    url: `${base}/send-to-client`,
    headers: { 'if-match': '"7"' },
  },
];

let h: Harness;
let app: FastifyInstance;
beforeEach(async () => {
  h = await makeHarness();
  app = h.app;
});
afterEach(async () => {
  await app.close();
});

describe.each(['minimal', 'full'] as const)('contract-valid %s upstream answers', (shape) => {
  it.each(ROUTES.map((r) => [`${r.method} ${r.template}`, r] as const))(
    '%s',
    async (_name, route) => {
      feed(h, shape);
      const res = await app.inject({
        method: route.method,
        url: route.url,
        headers: { ...h.headers, ...route.headers },
        ...(route.payload ? { payload: route.payload } : {}),
      });
      expect(res.statusCode, res.body).not.toBe(500);
      if (route.expect) expect(res.statusCode, res.body).toBe(route.expect);
      bff.check(route.method, route.template, res);
    },
  );
});

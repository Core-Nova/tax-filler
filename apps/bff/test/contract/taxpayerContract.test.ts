// Real answers of the built taxpayer API (`/api/v1`, fake services) against contracts/openapi/bff.yaml (TP04d).
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { base, caseBody, makeHarness, type Harness } from '../finishHarness.js';
import { OpenApiContract } from './openapi.js';

const USER = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4e';
const contract = new OpenApiContract('bff.yaml');
let h: Harness;
let app: FastifyInstance;

beforeEach(async () => {
  h = await makeHarness(USER);
  app = h.app;
});
afterEach(async () => {
  await app.close();
});

const get = (url: string, headers: Record<string, string> = h.headers) =>
  app.inject({ method: 'GET', url, headers });
const post = (url: string, headers: Record<string, string>, payload: object = {}) =>
  app.inject({ method: 'POST', url, headers, payload });
const fits = (method: string, path: string, res: LightMyRequestResponse) =>
  contract.check(method, path, res);

describe('taxpayer API answers fit bff.yaml: successes', () => {
  it('health and the signed-in person', async () => {
    fits('get', '/api/v1/health', await get('/api/v1/health', {}));
    fits('get', '/api/v1/me', await get('/api/v1/me'));
  });

  it('the home view, with and without a return', async () => {
    h.filing.by.listCases = { status: 200, body: [] };
    fits('get', '/api/v1/home', await get('/api/v1/home'));
    h.filing.by.listCases = { status: 200, body: [caseBody()] };
    h.filing.by.interview = {
      status: 200,
      body: { case: caseBody(), step: { done: false, progress: { answered: 3, total: 17 } } },
    };
    h.filing.by.missing = { status: 200, body: { case: caseBody(), currency: 'EUR', missing: [] } };
    h.filing.by.caseDocuments = { status: 200, body: { documents: [] } };
    fits('get', '/api/v1/home', await get('/api/v1/home'));
  });

  it('what is missing, and the review with its result and cards', async () => {
    h.filing.by.missing = { status: 200, body: { case: caseBody(), currency: 'EUR', missing: [] } };
    h.filing.by.caseDocuments = { status: 200, body: { documents: [] } };
    h.submission.by.list = { status: 200, body: { preparations: [] } };
    fits('get', '/api/v1/cases/{id}/missing', await get(`${base}/missing`));
    const review = await get(`${base}/review`);
    expect(review.statusCode).toBe(200);
    fits('get', '/api/v1/cases/{id}/review', review);
  });
});

describe('the contract check itself', () => {
  it('refuses a body that does not fit and a status the contract does not list', async () => {
    const res = await get('/api/v1/health', {});
    const answer = { ...res, body: '{"status":"DOWN"}', headers: res.headers };
    expect(() => contract.check('get', '/api/v1/health', answer)).toThrow(/status/);
    expect(() => contract.check('get', '/api/v1/health', { ...res, statusCode: 418 })).toThrow(
      /418/,
    );
  });
});

describe('taxpayer API answers fit bff.yaml: problem details', () => {
  it('401 without a session', async () => {
    for (const [path, url] of [
      ['/api/v1/home', '/api/v1/home'],
      ['/api/v1/me', '/api/v1/me'],
      ['/api/v1/cases/{id}/missing', `${base}/missing`],
    ] as const) {
      const res = await get(url, {});
      fits('get', path, res);
    }
  });

  it('403 csrf_token_invalid on a changing request without the token', async () => {
    const res = await post(`${base}/prepare`, { cookie: h.cookie });
    fits('post', '/api/v1/cases/{id}/prepare', res);
  });

  it('a 4xx of filing-service keeps its status and code', async () => {
    h.filing.by.missing = { status: 404, body: { code: 'case_not_found' } };
    fits('get', '/api/v1/cases/{id}/missing', await get(`${base}/missing`));
  });

  it('a 5xx or a failed call is 502 upstream_error', async () => {
    h.filing.by.missing = { status: 500, body: { detail: 'stack trace' } };
    fits('get', '/api/v1/cases/{id}/missing', await get(`${base}/missing`));
    h.filing.by.missing = 'throw';
    fits('get', '/api/v1/cases/{id}/missing', await get(`${base}/missing`));
  });

  it('a bad body is 400 validation_failed', async () => {
    const res = await post('/api/v1/auth/register', {}, { email: 'not-an-address' });
    fits('post', '/api/v1/auth/register', res);
  });
});

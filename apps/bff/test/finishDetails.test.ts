import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { Synthetic } from '@taxfiller/test-data';
import {
  type Call,
  type FakeFiling,
  CASE,
  PREP,
  base,
  caseBody,
  label,
  makeHarness,
} from './finishHarness.js';

let app: FastifyInstance;
let filing: FakeFiling;
let log: Call[];
let headers: Record<string, string>;
let cookie: string;

beforeEach(async () => {
  ({ app, filing, log, headers, cookie } = await makeHarness());
});

describe('access', () => {
  it('needs a session on every route and calls nothing upstream', async () => {
    for (const [method, url] of [
      ['GET', `${base}/details`],
      ['PUT', `${base}/details`],
      ['GET', `${base}/missing`],
      ['GET', `${base}/review`],
      ['POST', `${base}/prepare`],
      ['GET', `${base}/preparations/${PREP}/form.pdf`],
    ] as const) {
      const res = await app.inject({ method, url, ...(method === 'GET' ? {} : { payload: {} }) });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
    expect(log).toHaveLength(0);
  });

  it('changing routes need the CSRF token with a cookie, reads do not', async () => {
    for (const [method, url, payload] of [
      ['PUT', `${base}/details`, {}],
      ['POST', `${base}/prepare`, { acknowledged: [] }],
    ] as const) {
      const res = await app.inject({ method, url, payload, headers: { cookie } });
      expect(res.statusCode, `${method} ${url}`).toBe(403);
    }
    const read = await app.inject({ method: 'GET', url: `${base}/missing`, headers: { cookie } });
    expect(read.statusCode).toBe(200);
  });

  it('answers a case id that is not a uuid with 404 case_not_found', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/cases/nope/review', headers });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('case_not_found');
  });
});

describe('details', () => {
  const person = new Synthetic(7).person();

  it('relays the details unchanged, no-store, and passes reveal only for egn', async () => {
    const body = {
      case: caseBody(),
      stored: { egn: '******1234', details: {} },
      suggested: null,
    };
    filing.by.details = { status: 200, body };
    const res = await app.inject({ method: 'GET', url: `${base}/details?reveal=egn`, headers });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(body);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(filing.callOf('details')?.args).toEqual([CASE, true]);

    await app.inject({ method: 'GET', url: `${base}/details?reveal=iban`, headers });
    expect(log.filter((c) => c.op === 'details').map((c) => c.args[1])).toEqual([true, false]);
  });

  it('relays owner_in_person_required as 403 with its code', async () => {
    filing.by.details = { status: 403, body: { code: 'owner_in_person_required' } };
    const res = await app.inject({ method: 'GET', url: `${base}/details?reveal=egn`, headers });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('owner_in_person_required');
  });

  it('saves with If-Match, sends the body on, and relays the new case version', async () => {
    const saved = { case: caseBody({ version: 8 }), stored: { egn: '******1234', details: {} } };
    filing.by.putDetails = { status: 200, body: saved };
    const payload = {
      firstName: person.firstName,
      lastName: person.familyName,
      egn: person.egn,
      iban: person.iban,
      details: { 'children.count': '2' },
    };
    const res = await app.inject({
      method: 'PUT',
      url: `${base}/details`,
      payload,
      headers: { ...headers, 'if-match': '"7"' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(saved);
    expect(filing.callOf('putDetails')?.args).toEqual([CASE, payload, '"7"']);
  });

  it('relays validation errors with field and code only, never a value', async () => {
    filing.by.putDetails = {
      status: 400,
      body: {
        code: 'validation_failed',
        errors: [
          { field: 'egn', code: 'invalid_egn', value: person.egn },
          { field: 'iban', code: 'iban_not_bulgarian' },
        ],
      },
    };
    const res = await app.inject({
      method: 'PUT',
      url: `${base}/details`,
      payload: { egn: person.egn },
      headers,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('validation_failed');
    expect(res.json().errors).toEqual([
      { field: 'egn', code: 'invalid_egn' },
      { field: 'iban', code: 'iban_not_bulgarian' },
    ]);
    expect(res.body).not.toContain(person.egn);
  });

  it('V13: a disabled child without the health_data consent is 403 with its code', async () => {
    filing.by.putDetails = { status: 403, body: { code: 'health_consent_required' } };
    const res = await app.inject({ method: 'PUT', url: `${base}/details`, payload: {}, headers });
    expect(res.statusCode).toBe(403);
    expect(res.json<{ code: string }>().code).toBe('health_consent_required');
  });

  it('relays a stale version as 409 case_changed', async () => {
    filing.by.putDetails = { status: 409, body: { code: 'case_changed' } };
    const res = await app.inject({ method: 'PUT', url: `${base}/details`, payload: {}, headers });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('case_changed');
  });

  it('refuses an unknown field without calling filing, and maps outages to 502', async () => {
    const bad = await app.inject({
      method: 'PUT',
      url: `${base}/details`,
      payload: { nickname: 'x' },
      headers,
    });
    expect(bad.statusCode).toBe(400);
    expect(log).toHaveLength(0);

    filing.by.details = 'throw';
    const down = await app.inject({ method: 'GET', url: `${base}/details`, headers });
    expect(down.statusCode).toBe(502);
    expect(down.json().code).toBe('upstream_error');
  });
});

describe('details: children of forms 2005 and 2006', () => {
  const person = new Synthetic(8).person();

  it('passes the tax residence and the children of forms 2005 and 2006 on, and refuses an unknown child field', async () => {
    filing.by.putDetails = {
      status: 200,
      body: { case: caseBody({ version: 9 }), stored: { details: {} } },
    };
    const child = {
      firstName: 'Дете',
      lastName: person.familyName,
      personalId: '******1234',
      birthDate: '2019-04-01',
      residence: 'BG',
      role: 'parent',
      notInStateCare: true,
      disabled: true,
      disabilityDecision: { number: '0001', date: '2024-01-10', validUntil: null },
      otherParent: { firstName: 'Друг', lastName: 'Родител', personalId: null },
    };
    const payload = { taxResidence: 'BG', children: [child], details: {} };
    const res = await app.inject({ method: 'PUT', url: `${base}/details`, payload, headers });
    expect(res.statusCode).toBe(200);
    expect(filing.callOf('putDetails')?.args).toEqual([CASE, payload, undefined]);

    const bad = await app.inject({
      method: 'PUT',
      url: `${base}/details`,
      payload: { children: [{ ...child, nickname: 'x' }] },
      headers,
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('details: spouse and repaired home of Appendix 10 (DX12b)', () => {
  const person = new Synthetic(9).person();

  it('passes the spouse and the repaired home on, and refuses an unknown field in either', async () => {
    filing.by.putDetails = {
      status: 200,
      body: { case: caseBody({ version: 10 }), stored: { details: {} } },
    };
    const spouse = {
      firstName: 'Съпруг',
      middleName: null,
      lastName: person.familyName,
      personalId: '******1234',
      loanSignedBy: 'both',
    };
    const repairedHome = {
      region: 'Примерна',
      municipality: 'Примерна',
      settlement: 'гр. Примерград',
      postcode: '1000',
      street: 'ул. Тестова 1',
    };
    const payload = { spouse, repairedHome, details: {} };
    const res = await app.inject({ method: 'PUT', url: `${base}/details`, payload, headers });
    expect(res.statusCode).toBe(200);
    expect(filing.callOf('putDetails')?.args).toEqual([CASE, payload, undefined]);

    for (const wrong of [
      { spouse: { ...spouse, claims: true } },
      { repairedHome: { ...repairedHome, country: 'BG' } },
    ]) {
      const bad = await app.inject({
        method: 'PUT',
        url: `${base}/details`,
        payload: wrong,
        headers,
      });
      expect(bad.statusCode).toBe(400);
    }
  });
});

describe('missing', () => {
  it('adds the place to open to each entry, in the order filing gave', async () => {
    filing.by.missing = {
      status: 200,
      body: {
        case: caseBody(),
        currency: 'EUR',
        missing: [
          { kind: 'QUESTION', key: 'R3', reason: label('а', 'a'), refs: ['answer:R3'] },
          { kind: 'DOCUMENT', key: 'sb_45_1', reason: label('б', 'b'), refs: [] },
          { kind: 'DETAIL', key: 'iban', reason: label('в', 'c'), refs: [] },
        ],
      },
    };
    const res = await app.inject({ method: 'GET', url: `${base}/missing`, headers });
    expect(res.statusCode).toBe(200);
    const { missing } = res.json();
    expect(missing.map((m: { target: unknown }) => m.target)).toEqual([
      { screen: 'interview', key: 'R3' },
      { screen: 'documents', key: 'sb_45_1' },
      { screen: 'details', key: 'iban' },
    ]);
    expect(missing[0]).not.toHaveProperty('refs');
    expect(missing[0].reason).toEqual(label('а', 'a'));
  });

  it('keeps engine_unavailable as 503 and hides other upstream failures', async () => {
    filing.by.missing = { status: 503, body: { code: 'engine_unavailable' } };
    const res = await app.inject({ method: 'GET', url: `${base}/missing`, headers });
    expect(res.statusCode).toBe(503);
    expect(res.json().code).toBe('engine_unavailable');

    filing.by.missing = { status: 500, body: { code: 'internal_error', detail: 'stack trace' } };
    const other = await app.inject({ method: 'GET', url: `${base}/missing`, headers });
    expect(other.statusCode).toBe(502);
    expect(other.body).not.toContain('stack trace');
  });
});

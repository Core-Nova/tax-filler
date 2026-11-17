import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { Synthetic } from '@taxfiller/test-data';
import {
  type Call,
  type FakeFiling,
  type FakeSubmission,
  CASE,
  OTHER_CASE,
  PREP,
  base,
  caseBody,
  computation,
  error,
  makeHarness,
  warn,
} from './finishHarness.js';

let app: FastifyInstance;
let filing: FakeFiling;
let submission: FakeSubmission;
let log: Call[];
let lines: string[];
let headers: Record<string, string>;
let cookie: string;

beforeEach(async () => {
  ({ app, filing, submission, log, lines, headers, cookie } = await makeHarness());
});

const prepared = {
  id: PREP,
  caseId: CASE,
  caseVersion: 7,
  createdAt: '2026-11-17T10:00:00Z',
  taxYear: 2026,
  createdBy: 'user-1',
};

function post(ifMatch: string | undefined, acknowledged: string[] = []) {
  return app.inject({
    method: 'POST',
    url: `${base}/prepare`,
    payload: { acknowledged },
    headers: { ...headers, ...(ifMatch ? { 'if-match': ifMatch } : {}) },
  });
}

function transitions() {
  return log.filter((c) => c.op === 'transition').map((c) => [c.args[1], c.args[2]]);
}

describe('prepare steps', () => {
  beforeEach(() => {
    submission.by.create = { status: 201, body: prepared };
  });

  it('runs the steps in order and keeps the reviewed version', async () => {
    const res = await post('"7"');
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.preparation).toEqual({
      id: PREP,
      caseId: CASE,
      caseVersion: 7,
      createdAt: '2026-11-17T10:00:00Z',
    });
    expect(body.case.id).toBe(CASE);
    expect(log.map((c) => c.op).filter((o) => o !== 'getCase' && o !== 'computation')).toEqual([
      'transition',
      'create',
      'transition',
    ]);
    expect(transitions()).toEqual([
      ['ready_for_review', '"7"'],
      ['prepared', '"7"'],
    ]);
    expect(submission.callOf('create')?.args).toEqual([
      { caseId: CASE, caseVersion: 7 },
      `prepare-${CASE}-7`,
    ]);
  });

  it('skips the transitions the case already went through', async () => {
    filing.by.getCase = { status: 200, body: caseBody({ status: 'ready_for_review' }) };
    expect((await post('"7"')).statusCode).toBe(201);
    expect(transitions()).toEqual([['prepared', '"7"']]);

    log.length = 0;
    filing.by.getCase = { status: 200, body: caseBody({ status: 'prepared' }) };
    submission.by.create = { status: 200, body: prepared };
    const again = await post('"7"');
    expect(again.statusCode).toBe(200);
    expect(again.json().case.status).toBe('prepared');
    expect(transitions()).toEqual([]);
    // the same key as the first call: a repeat gives the same preparation
    expect(submission.callOf('create')?.args[1]).toBe(`prepare-${CASE}-7`);
  });

  it('uses the case that the last transition returned', async () => {
    filing.by.transition = { status: 200, body: { case: caseBody({ status: 'prepared' }) } };
    const res = await post('"7"');
    expect(res.json().case.status).toBe('prepared');
  });

  it('is 409 case_changed when If-Match is not the current version', async () => {
    const res = await post('"6"');
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('case_changed');
    expect(log.some((c) => c.op === 'create' || c.op === 'transition')).toBe(false);
  });

  it('needs an If-Match it can read', async () => {
    for (const value of [undefined, 'abc']) {
      const res = await post(value);
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('validation_failed');
    }
    expect(log).toHaveLength(0);
  });
});

describe('prepare blockers', () => {
  beforeEach(() => {
    submission.by.create = { status: 201, body: prepared };
  });

  it('asks for every warning code to be acknowledged, and says which are missing', async () => {
    filing.by.computation = {
      status: 200,
      body: {
        caseVersion: 7,
        computation: computation({ issues: [warn('w_one'), warn('w_two'), warn('w_one')] }),
      },
    };
    const none = await post('"7"', []);
    expect(none.statusCode).toBe(409);
    expect(none.json().code).toBe('warnings_not_acknowledged');
    expect(none.json().codes).toEqual(['w_one', 'w_two']);
    const part = await post('"7"', ['w_one']);
    expect(part.json().codes).toEqual(['w_two']);
    expect(log.some((c) => c.op === 'create' || c.op === 'transition')).toBe(false);

    const all = await post('"7"', ['w_two', 'w_one', 'unrelated']);
    expect(all.statusCode).toBe(201);
  });

  it('refuses a computation with errors, with 422 and the codes', async () => {
    filing.by.computation = {
      status: 200,
      body: {
        caseVersion: 7,
        computation: computation({ issues: [error('abroad_needs_accountant')] }),
      },
    };
    const res = await post('"7"', []);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('computation_has_errors');
    expect(res.json().errors).toEqual([{ field: 'computation', code: 'abroad_needs_accountant' }]);
    expect(log.some((c) => c.op === 'create' || c.op === 'transition')).toBe(false);
  });

  it('stops at case_not_complete from filing and never reaches submission', async () => {
    filing.by.transition = { status: 409, body: { code: 'case_not_complete' } };
    const res = await post('"7"');
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('case_not_complete');
    expect(log.some((c) => c.op === 'create')).toBe(false);
  });

  it('relays a submission failure and leaves the case ready_for_review', async () => {
    submission.by.create = {
      status: 422,
      body: { code: 'computation_has_errors', errors: [{ field: 'f', code: 'c' }] },
    };
    const res = await post('"7"');
    expect(res.statusCode).toBe(422);
    expect(res.json().errors).toEqual([{ field: 'f', code: 'c' }]);
    expect(transitions()).toEqual([['ready_for_review', '"7"']]);

    log.length = 0;
    submission.by.create = { status: 409, body: { code: 'case_changed' } };
    expect((await post('"7"')).json().code).toBe('case_changed');

    submission.by.create = 'throw';
    const down = await post('"7"');
    expect(down.statusCode).toBe(502);
    expect(transitions().filter((t) => t[0] === 'prepared')).toEqual([]);
  });

  it('does not accept a body without the acknowledged list', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${base}/prepare`,
      payload: {},
      headers: { ...headers, 'if-match': '"7"' },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('prepared PDF', () => {
  const url = `${base}/preparations/${PREP}/form.pdf`;
  beforeEach(() => {
    submission.by.getPreparation = {
      status: 200,
      body: { id: PREP, caseId: CASE, taxYear: 2026, caseVersion: 7 },
    };
  });

  it('streams the bytes as an attachment that is never cached', async () => {
    const res = await app.inject({ method: 'GET', url, headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['content-disposition']).toBe('attachment; filename="form-2001-2026.pdf"');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body).toBe('%PDF-1.7 synthetic');
  });

  it('is inline with ?inline=1', async () => {
    const res = await app.inject({ method: 'GET', url: `${url}?inline=1`, headers: { cookie } });
    expect(res.headers['content-disposition']).toBe('inline; filename="form-2001-2026.pdf"');
  });

  it('is 404 for a preparation of another case, without fetching the PDF', async () => {
    submission.by.getPreparation = {
      status: 200,
      body: { id: PREP, caseId: OTHER_CASE, taxYear: 2026 },
    };
    const res = await app.inject({ method: 'GET', url, headers: { cookie } });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('preparation_not_found');
    expect(log.some((c) => c.op === 'pdf')).toBe(false);
  });

  it('relays 404 and render_failed, and maps outages to 502', async () => {
    submission.by.getPreparation = { status: 404, body: { code: 'preparation_not_found' } };
    expect((await app.inject({ method: 'GET', url, headers: { cookie } })).statusCode).toBe(404);

    submission.by.getPreparation = {
      status: 200,
      body: { id: PREP, caseId: CASE, taxYear: 2026 },
    };
    submission.pdfAnswer = { status: 409, body: { code: 'render_failed' } };
    const failed = await app.inject({ method: 'GET', url, headers: { cookie } });
    expect(failed.statusCode).toBe(409);
    expect(failed.json().code).toBe('render_failed');

    submission.by.getPreparation = 'throw';
    expect((await app.inject({ method: 'GET', url, headers: { cookie } })).statusCode).toBe(502);
  });

  it('answers 404 for a preparation id that is not a uuid', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `${base}/preparations/not-a-uuid/form.pdf`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('logging', () => {
  it('never writes a request or response body, nor the PDF, to the log', async () => {
    const person = new Synthetic(11).person();
    filing.by.putDetails = {
      status: 400,
      body: { code: 'validation_failed', errors: [{ field: 'egn', code: 'invalid_egn' }] },
    };
    filing.by.details = {
      status: 200,
      body: { stored: { egn: person.egn, address: 'Sentinel Street 1' } },
    };
    submission.by.getPreparation = {
      status: 200,
      body: { id: PREP, caseId: CASE, taxYear: 2026 },
    };
    submission.by.create = 'throw';
    filing.by.computation = 'throw';

    await app.inject({
      method: 'PUT',
      url: `${base}/details`,
      payload: { egn: person.egn, iban: person.iban, address: 'Sentinel Street 1' },
      headers,
    });
    await app.inject({ method: 'GET', url: `${base}/details`, headers });
    await app.inject({ method: 'GET', url: `${base}/review`, headers });
    await app.inject({
      method: 'POST',
      url: `${base}/prepare`,
      payload: { acknowledged: ['x'] },
      headers: { ...headers, 'if-match': '"7"' },
    });
    await app.inject({
      method: 'GET',
      url: `${base}/preparations/${PREP}/form.pdf`,
      headers: { cookie },
    });

    const written = lines.join('');
    expect(written.length).toBeGreaterThan(0);
    for (const secret of [
      person.egn,
      person.iban,
      'Sentinel Street',
      '%PDF',
      'connection refused',
    ]) {
      expect(written).not.toContain(secret);
    }
  });
});

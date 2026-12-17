import type { FastifyInstance, InjectOptions } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  type Call,
  type FakeFiling,
  type FakeSubmission,
  CASE,
  base,
  caseBody,
  computation,
  makeHarness,
} from './finishHarness.js';

let app: FastifyInstance;
let filing: FakeFiling;
let submission: FakeSubmission;
let log: Call[];
let lines: string[];
let headers: Record<string, string>;

beforeEach(async () => {
  ({ app, filing, submission, log, lines, headers } = await makeHarness());
});

function post(path: string, ifMatch: string | undefined, payload?: object) {
  const options: InjectOptions = {
    method: 'POST',
    url: `${base}/${path}`,
    headers: { ...headers, ...(ifMatch ? { 'if-match': ifMatch } : {}) },
  };
  if (payload !== undefined) options.payload = payload;
  return app.inject(options);
}

const transitions = () => log.filter((c) => c.op === 'transition').map((c) => c.args);

describe('client approval (PV11)', () => {
  it('sends the return to the client at the reviewed version', async () => {
    filing.by.transition = {
      status: 200,
      body: caseBody({ status: 'awaiting_client_approval' }),
    };
    const res = await post('send-to-client', '"7"');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      id: CASE,
      taxYear: 2026,
      currency: 'EUR',
      status: 'awaiting_client_approval',
      version: 7,
    });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(transitions()).toEqual([[CASE, 'awaiting_client_approval', '"7"']]);
  });

  it('passes who prepared it and when it was sent and approved (N07)', async () => {
    const marks = {
      preparedBy: '0f8fad5b-d9cb-469f-a165-70867728950e',
      preparedAt: '2026-12-01T10:00:00Z',
      approvedAt: '2026-12-02T09:00:00Z',
    };
    filing.by.transition = { status: 200, body: caseBody({ status: 'approved', ...marks }) };
    expect((await post('approve', '"7"')).json()).toMatchObject({ status: 'approved', ...marks });
  });

  it('approves, and relays the refusal filing-service gives an accountant', async () => {
    filing.by.transition = { status: 200, body: caseBody({ status: 'approved' }) };
    expect((await post('approve', '7')).json().status).toBe('approved');
    expect(transitions()).toEqual([[CASE, 'approved', '"7"']]);

    filing.by.transition = {
      status: 403,
      body: { code: 'owner_in_person_required', title: 'Forbidden' },
    };
    const refused = await post('approve', '"7"');
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('owner_in_person_required');
  });

  it('marks the return filed in person and passes the filed mark (PV20)', async () => {
    filing.by.transition = {
      status: 200,
      body: caseBody({ status: 'filed', filedAt: '2026-12-03T08:00:00Z' }),
    };
    const res = await post('mark-filed', '"7"');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'filed', filedAt: '2026-12-03T08:00:00Z' });
    expect(transitions()).toEqual([[CASE, 'filed', '"7"']]);

    filing.by.transition = { status: 409, body: { code: 'computation_missing' } };
    expect((await post('mark-filed', '"7"')).json().code).toBe('computation_missing');
    expect((await post('mark-filed', undefined)).statusCode).toBe(400);
  });

  it('sends back with the note, and the note comes back on the case', async () => {
    filing.by.transition = {
      status: 200,
      body: caseBody({ status: 'in_progress', statusNote: 'Second employer missing' }),
    };
    const res = await post('send-back', '"7"', { note: 'Second employer missing' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: 'in_progress',
      statusNote: 'Second employer missing',
    });
    expect(transitions()).toEqual([[CASE, 'in_progress', '"7"', 'Second employer missing']]);
    // the note is never logged
    expect(lines.join('')).not.toContain('Second employer');
    const plain = await post('send-back', '"7"');
    expect(plain.statusCode).toBe(200);
    expect(transitions()[1]).toEqual([CASE, 'in_progress', '"7"']);
  });

  it('needs the version and a valid note; nothing reaches filing-service otherwise', async () => {
    expect((await post('approve', undefined)).json().code).toBe('validation_failed');
    expect((await post('send-to-client', '"x"')).statusCode).toBe(400);
    expect((await post('send-back', '"7"', { note: 'x'.repeat(501) })).statusCode).toBe(400);
    expect((await post('send-back', '"7"', { note: 'ok', extra: 1 })).statusCode).toBe(400);
    expect(transitions()).toEqual([]);
  });

  it('relays a stale version and refuses a malformed case id or a missing session', async () => {
    filing.by.transition = { status: 409, body: { code: 'case_changed' } };
    const stale = await post('approve', '"6"');
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe('case_changed');
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/cases/not-a-uuid/approve',
      headers: { ...headers, 'if-match': '"7"' },
    });
    expect(bad.statusCode).toBe(404);
    const anonymous = await app.inject({ method: 'POST', url: `${base}/approve` });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('prepare after approval', () => {
  it('keeps a case awaiting approval or approved in its status', async () => {
    for (const status of ['awaiting_client_approval', 'approved']) {
      log.length = 0;
      filing.by.getCase = { status: 200, body: caseBody({ status }) };
      filing.by.computation = { status: 200, body: { caseVersion: 7, computation: computation() } };
      submission.by.create = {
        status: 201,
        body: {
          id: '8b1d2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d',
          caseId: CASE,
          caseVersion: 7,
          createdAt: '2026-11-17T10:00:00Z',
        },
      };
      const res = await app.inject({
        method: 'POST',
        url: `${base}/prepare`,
        payload: { acknowledged: [] },
        headers: { ...headers, 'if-match': '"7"' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().case.status).toBe(status);
      expect(transitions()).toEqual([]);
    }
  });
});

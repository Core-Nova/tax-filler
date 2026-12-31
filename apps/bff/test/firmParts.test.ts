import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, JOB, KEY, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const WEEK = '2026-W49';

const inject = (
  method: 'GET' | 'POST' | 'PUT',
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

describe('list filters of files, time and invoices (AF11, AF23, AF24)', () => {
  it('passes year, kind, deleted, week, member and period and drops the rest', async () => {
    ctx = await firmApp();
    const query = `year=2026&kind=bank_statements&deleted=true&week=${WEEK}&member=${KEY}&period=2026-11&evil=1`;
    const res = await inject('GET', `/api/firm/v1/files?${query}`);
    expect(res.statusCode).toBe(200);
    const seen = ctx.upstream.seen[0];
    expect(seen?.service).toBe('document');
    const params = new URL(`http://x${seen?.call.path}`).searchParams;
    expect(Object.fromEntries(params)).toEqual({
      member: KEY,
      year: '2026',
      kind: 'bank_statements',
      deleted: 'true',
      week: WEEK,
      period: '2026-11',
    });
  });

  it('refuses a malformed year or week', async () => {
    ctx = await firmApp();
    expect((await inject('GET', '/api/firm/v1/files?year=abc')).statusCode).toBe(400);
    expect((await inject('GET', '/api/firm/v1/time-entries?week=2026-49')).statusCode).toBe(400);
  });

  it('serves intake forms from practice-service', async () => {
    ctx = await firmApp();
    const res = await inject('GET', '/api/firm/v1/intake-forms');
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'practice',
      call: { path: '/v1/intake-forms' },
    });
  });
});

describe('file completion (AF11)', () => {
  it('completes an uploaded file with the member token', async () => {
    ctx = await firmApp();
    const res = await inject('POST', `/api/firm/v1/files/${JOB}/complete`);
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'document',
      token: memberToken,
      call: { method: 'POST', path: `/v1/files/${JOB}/complete` },
    });
  });

  it('relays the rejection reason of the service unchanged', async () => {
    ctx = await firmApp();
    const problem = { type: 'x', title: 'Unreadable', status: 422, code: 'unreadable_file' };
    ctx.upstream.answers[`document POST /v1/files/${JOB}/complete`] = {
      status: 422,
      body: problem,
    };
    const res = await inject('POST', `/api/firm/v1/files/${JOB}/complete`);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('unreadable_file');
  });

  it('a malformed id is 404 and a cookie session needs the CSRF token', async () => {
    ctx = await firmApp();
    expect((await inject('POST', '/api/firm/v1/files/nope/complete')).statusCode).toBe(404);
    const noCsrf = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/files/${JOB}/complete`,
      headers: { cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
  });
});

const url = (a: string) => `/api/firm/v1/timesheets/${KEY}/${WEEK}/${a}`;

describe('timesheets (AF24)', () => {
  it('reads one week from work-service', async () => {
    ctx = await firmApp();
    const res = await inject('GET', `/api/firm/v1/timesheets/${KEY}/${WEEK}`);
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      method: 'GET',
      path: `/v1/timesheets/${KEY}/${WEEK}`,
    });
  });

  it('submits, approves and sends back with If-Match; a missing If-Match is 400', async () => {
    ctx = await firmApp();
    expect((await inject('POST', url('submit'))).statusCode).toBe(400);
    for (const action of ['submit', 'approve', 'sendback']) {
      const res = await inject('POST', url(action), { 'if-match': '"3"' });
      expect(res.statusCode).toBe(200);
      expect(ctx.upstream.seen.at(-1)).toMatchObject({
        service: 'work',
        call: {
          method: 'POST',
          path: `/v1/timesheets/${KEY}/${WEEK}/${action}`,
          headers: { 'if-match': '"3"' },
        },
      });
    }
  });

  it('refuses an unknown action and a bad week; relays a wrong-status 409', async () => {
    ctx = await firmApp();
    const headers = { 'if-match': '"3"' };
    expect(
      (await inject('POST', `/api/firm/v1/timesheets/${KEY}/${WEEK}/delete`, headers)).statusCode,
    ).toBe(404);
    expect((await inject('GET', `/api/firm/v1/timesheets/${KEY}/2026-49`)).statusCode).toBe(404);
    const conflict = { type: 'x', title: 'No', status: 409, code: 'transition_not_allowed' };
    ctx.upstream.answers[`work POST /v1/timesheets/${KEY}/${WEEK}/approve`] = {
      status: 409,
      body: conflict,
    };
    const res = await inject('POST', `/api/firm/v1/timesheets/${KEY}/${WEEK}/approve`, headers);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('transition_not_allowed');
  });
});

describe('AML file parts (AF31)', () => {
  const answers = { country: 'BG', cash: 'no', pep: 'no', owners: 'simple' };

  it('sets the answers with If-Match and drops unknown fields by refusing them', async () => {
    ctx = await firmApp();
    const url = `/api/firm/v1/aml-files/${JOB}/answers`;
    expect((await inject('PUT', url, {}, answers)).statusCode).toBe(400);
    expect(
      (await inject('PUT', url, { 'if-match': '"2"' }, { ...answers, extra: 1 })).statusCode,
    ).toBe(400);
    const ok = await inject('PUT', url, { 'if-match': '"2"' }, answers);
    expect(ok.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'compliance',
      call: {
        method: 'PUT',
        path: `/v1/aml-files/${JOB}/answers`,
        body: answers,
        headers: { 'if-match': '"2"' },
      },
    });
  });

  it('records a check; the partner check cannot be set from here', async () => {
    ctx = await firmApp();
    const body = { done: true, evidenceDate: '2026-11-20' };
    const ok = await inject(
      'PUT',
      `/api/firm/v1/aml-files/${JOB}/checks/reg`,
      { 'if-match': '"2"' },
      body,
    );
    expect(ok.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      path: `/v1/aml-files/${JOB}/checks/reg`,
      body,
    });
    const partner = await inject(
      'PUT',
      `/api/firm/v1/aml-files/${JOB}/checks/partner`,
      { 'if-match': '"2"' },
      { done: true },
    );
    expect(partner.statusCode).toBe(404);
  });

  it('adds an owner with an idempotency key and relays a locked file', async () => {
    ctx = await firmApp();
    const url = `/api/firm/v1/aml-files/${JOB}/owners`;
    const owner = { name: 'Тест Тестов', sharePercent: '51.00', control: 'shares' };
    const ok = await inject('POST', url, { 'if-match': '"2"', 'idempotency-key': KEY }, owner);
    expect(ok.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call.headers).toEqual({
      'idempotency-key': KEY,
      'if-match': '"2"',
    });
    expect(
      (await inject('POST', url, { 'if-match': '"2"', 'idempotency-key': 'x' }, owner)).statusCode,
    ).toBe(400);
    expect(
      (await inject('POST', url, { 'if-match': '"2"' }, { name: 'A', sharePercent: '120.555' }))
        .statusCode,
    ).toBe(400);
    const locked = { type: 'x', title: 'Locked', status: 409, code: 'record_locked' };
    ctx.upstream.answers[`compliance POST /v1/aml-files/${JOB}/owners`] = {
      status: 409,
      body: locked,
    };
    expect((await inject('POST', url, { 'if-match': '"2"' }, owner)).json().code).toBe(
      'record_locked',
    );
  });
});

describe('invoice payments and reminders (AF23)', () => {
  const payment = {
    amount: '120.00',
    paidOn: '2026-12-01',
    method: 'bank_transfer',
    reference: 'INV 1',
  };

  it('records a payment with If-Match and relays an overpayment', async () => {
    ctx = await firmApp();
    const url = `/api/firm/v1/invoices/${JOB}/payments`;
    expect((await inject('POST', url, {}, payment)).statusCode).toBe(400);
    expect(
      (await inject('POST', url, { 'if-match': '"4"' }, { ...payment, amount: 'a lot' }))
        .statusCode,
    ).toBe(400);
    expect(
      (await inject('POST', url, { 'if-match': '"4"' }, { ...payment, method: 'crypto' }))
        .statusCode,
    ).toBe(400);
    const ok = await inject('POST', url, { 'if-match': '"4"' }, payment);
    expect(ok.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'billing',
      call: { method: 'POST', path: `/v1/invoices/${JOB}/payments`, body: payment },
    });
    const over = { type: 'x', title: 'Too much', status: 422, code: 'overpayment' };
    ctx.upstream.answers[`billing POST /v1/invoices/${JOB}/payments`] = { status: 422, body: over };
    expect((await inject('POST', url, { 'if-match': '"4"' }, payment)).json().code).toBe(
      'overpayment',
    );
  });

  it('asks for a payment reminder; 202 comes back as it is', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`billing POST /v1/invoices/${JOB}/remind`] = {
      status: 202,
      body: undefined,
    };
    const res = await inject('POST', `/api/firm/v1/invoices/${JOB}/remind`);
    expect(res.statusCode).toBe(202);
    expect(ctx.upstream.seen[0]?.service).toBe('billing');
  });

  it('nudges the client of a document request now (AF09); 202 and a closed request pass through', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`work POST /v1/requests/${JOB}/remind`] = { status: 202, body: undefined };
    const res = await inject('POST', `/api/firm/v1/requests/${JOB}/remind`);
    expect(res.statusCode).toBe(202);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'work',
      call: { method: 'POST', path: `/v1/requests/${JOB}/remind` },
    });
    ctx.upstream.answers[`work POST /v1/requests/${JOB}/remind`] = {
      status: 409,
      body: { type: 'x', title: 'Not allowed', status: 409, code: 'transition_not_allowed' },
    };
    expect((await inject('POST', `/api/firm/v1/requests/${JOB}/remind`)).json().code).toBe(
      'transition_not_allowed',
    );
    expect((await inject('POST', '/api/firm/v1/requests/not-an-id/remind')).statusCode).toBe(404);
  });
});

const refusal = (reason: string) => ({
  type: 'https://taxfiller.example/problems/reminder_rate_limited',
  title: 'Too many reminders',
  status: 429,
  code: 'reminder_rate_limited',
  nextAllowedAt: '2026-12-22T09:30:00Z',
  retryAfterSeconds: 3600,
  reason,
});

describe('a refused invoice reminder (rate limit)', () => {
  it.each(['interval', 'cap'])(
    'relays 429 reminder_rate_limited with its three fields intact (%s)',
    async (reason) => {
      ctx = await firmApp();
      ctx.upstream.answers[`billing POST /v1/invoices/${JOB}/remind`] = {
        status: 429,
        body: refusal(reason),
      };
      const res = await inject('POST', `/api/firm/v1/invoices/${JOB}/remind`);
      expect(res.statusCode).toBe(429);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json()).toMatchObject({
        code: 'reminder_rate_limited',
        nextAllowedAt: '2026-12-22T09:30:00Z',
        retryAfterSeconds: 3600,
        reason,
      });
    },
  );
});

describe('credit and debit notes and the firm details (V50)', () => {
  const version = { 'if-match': '"4"', 'idempotency-key': KEY };
  const credit = { reason: 'Discount', amount: { amount: '60.00', currency: 'EUR' } };
  const debit = {
    reason: 'Extra hours',
    lines: [{ description: 'Advice', quantity: '1', unitPrice: '10.00', vatRate: '20' }],
  };

  it.each([
    ['credit-notes', credit],
    ['debit-notes', debit],
  ])('passes %s to billing with the version, the key and the member token', async (notes, body) => {
    ctx = await firmApp();
    const res = await inject('POST', `/api/firm/v1/invoices/${JOB}/${notes}`, version, body);
    expect(res.statusCode).toBeLessThan(300);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'billing',
      token: memberToken,
      call: {
        method: 'POST',
        path: `/v1/invoices/${JOB}/${notes}`,
        body,
        headers: version,
      },
    });
  });

  it('refuses a note without a version, a key or a known body, calling nothing', async () => {
    ctx = await firmApp();
    const url = `/api/firm/v1/invoices/${JOB}/credit-notes`;
    expect((await inject('POST', url, { 'if-match': '"4"' }, credit)).statusCode).toBe(400);
    expect((await inject('POST', url, { 'idempotency-key': KEY }, credit)).statusCode).toBe(400);
    expect((await inject('POST', url, version, { ...credit, extra: 1 })).statusCode).toBe(400);
    const debits = `/api/firm/v1/invoices/${JOB}/debit-notes`;
    expect((await inject('POST', debits, version, { reason: 'x', lines: [] })).statusCode).toBe(
      400,
    );
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('relays why a note was refused, with what can still be credited', async () => {
    ctx = await firmApp();
    const problem = {
      type: 'about:blank',
      title: 'More than is left',
      status: 422,
      code: 'credit_too_high',
      creditable: '30.00',
    };
    ctx.upstream.answers[`billing POST /v1/invoices/${JOB}/credit-notes`] = {
      status: 422,
      body: problem,
    };
    const res = await inject('POST', `/api/firm/v1/invoices/${JOB}/credit-notes`, version, credit);
    expect(res.statusCode).toBe(422);
    expect(res.json()).toEqual(problem);
  });

  it('takes the firm details of the billing settings, and nothing unknown in them', async () => {
    ctx = await firmApp();
    const settings = {
      issuer: {
        name: 'Example Firm Ltd',
        address: '1 Example Street',
        identificationNumber: '000000000',
        vatNumber: 'BG000000000',
      },
      vatRegistered: true,
      noVatReason: '',
    };
    const url = '/api/firm/v1/billing-settings';
    expect((await inject('PUT', url, {}, settings)).statusCode).toBeLessThan(300);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({ path: '/v1/settings', body: settings });
    const unknown = await inject('PUT', url, {}, { issuer: { iban: 'x' } });
    expect(unknown.statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(1);
  });
});

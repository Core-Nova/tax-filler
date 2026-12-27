// TX18: the payroll routes of the firm API: records passed to accounting-service, and the composed reads of the screens.
import { afterEach, describe, expect, it } from 'vitest';
import type { PayrollComparison, PayrollFirmMonth } from '../src/services/payrollMonths.js';
import { OpenApiContract } from './contract/openapi.js';
import { CSRF, KEY, cookie, firmApp, memberToken, page, type FirmApp } from './firmHarness.js';
import {
  CONTRACT,
  CONTRACT_2,
  PERSON,
  RUN,
  RUN_BEFORE,
  contract as employment,
  line,
  payrollDeadlines,
  person,
  run,
  runView,
  sheet,
} from './payrollFixtures.js';
import { ENTITY, ENTITY_2, profile } from './vatFixtures.js';

const contract = new OpenApiContract('bff-firm.yaml');
const base = '/api/firm/v1/payroll';
const DEADLINES = 'taxengine GET /v1/BG/2026/deadlines';
const NOT_COMPUTED = { type: 'x', title: 't', status: 409, code: 'payroll_not_computed' };

let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const get = (url: string) =>
  ctx.app.inject({ method: 'GET', url: `${base}${url}`, headers: { cookie } });
const send = (
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
  headers: Record<string, string> = {},
) =>
  ctx.app.inject({
    method,
    url: `${base}${url}`,
    headers: { cookie, 'x-csrf-token': CSRF, ...headers },
    ...(payload ? { payload } : {}),
  });
const answer = (key: string, body: unknown, status = 200) => {
  ctx.upstream.answers[key] = { status, body };
};
const paths = () => ctx.upstream.seen.map((s) => `${s.call.method} ${s.call.path}`);

describe('payroll records passed on (flag firm.payroll)', () => {
  it('lists people of an employer with the member token, labelled, and drops other parameters', async () => {
    ctx = await firmApp();
    const { identifierKind, identifierMasked, reducedCapacity, pensioner, ...rest } = person().data;
    const { pensionByChoice, notes, ...listed } = rest;
    expect([identifierKind, identifierMasked, reducedCapacity, pensioner]).toHaveLength(4);
    expect([pensionByChoice, notes]).toHaveLength(2);
    answer('accounting GET /v1/payroll/people', page([{ ...person(), data: listed }]));
    const res = await get(`/people?entity=${ENTITY}&status=active&q=name`);
    contract.check('get', '/api/firm/v1/payroll/people', res);
    expect(res.json<{ items: { status: object }[] }>().items[0]?.status).toMatchObject({
      label: 'Работи',
    });
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'accounting', token: memberToken });
    expect(paths()).toEqual([`GET /v1/payroll/people?entity=${ENTITY}&status=active`]);
  });

  it('creates with the key, edits and deletes with the version read', async () => {
    ctx = await firmApp();
    answer('accounting POST /v1/payroll/people', person(), 201);
    answer(`accounting PATCH /v1/payroll/people/${PERSON}`, person());
    ctx.upstream.answers[`accounting DELETE /v1/payroll/people/${PERSON}`] = {
      status: 204,
      body: undefined,
    };
    const body = {
      entityId: ENTITY,
      firstName: 'Sample',
      lastName: 'Worker',
      birthGroup: 'AFTER_1959',
    };
    expect((await send('POST', '/people', body)).statusCode).toBe(400);
    expect((await send('POST', '/people', body, { 'idempotency-key': KEY })).statusCode).toBe(201);
    const version = { 'if-match': '"3"' };
    await send('PATCH', `/people/${PERSON}`, { notes: null }, version);
    expect(ctx.upstream.seen[1]?.call).toMatchObject({
      headers: { 'if-match': '"3"', 'content-type': 'application/merge-patch+json' },
    });
    expect((await send('DELETE', `/people/${PERSON}`, undefined, version)).statusCode).toBe(204);
  });

  it('amends a contract from a day on; contracts, absences and payments have no moves', async () => {
    ctx = await firmApp();
    answer(`accounting POST /v1/payroll/contracts/${CONTRACT}/amendments`, employment());
    const body = { from: '2026-12-01', changes: { basicPay: '1600.00' } };
    const res = await send('POST', `/contracts/${CONTRACT}/amendments`, body, {
      'if-match': '"3"',
    });
    contract.check('post', '/api/firm/v1/payroll/contracts/{id}/amendments', res);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({ body, headers: { 'if-match': '"3"' } });
    for (const list of ['contracts', 'absences', 'civil-payments']) {
      const move = await send('POST', `/${list}/${CONTRACT}/transitions`, { to: 'x' });
      expect(move.statusCode).toBe(404);
    }
    expect(ctx.upstream.seen).toHaveLength(1);
  });

  it('filters contracts and absences by person, contract and month, and refuses a wrong month', async () => {
    ctx = await firmApp();
    await get(`/contracts?person=${PERSON}&month=2026-11`);
    await get(`/absences?contract=${CONTRACT}&month=2026-11`);
    expect(paths()).toEqual([
      `GET /v1/payroll/contracts?person=${PERSON}&month=2026-11`,
      `GET /v1/payroll/absences?month=2026-11&contract=${CONTRACT}`,
    ]);
    expect((await get('/civil-payments?month=2026-13')).statusCode).toBe(400);
  });
});

describe('a payroll month passed on', () => {
  it('computes and moves with the time tax-engine needs and passes refusals unchanged', async () => {
    ctx = await firmApp();
    answer(
      `accounting POST /v1/payroll/runs/${RUN}/compute`,
      {
        type: 'x',
        title: 't',
        status: 422,
        code: 'period_incomplete',
        missing: ['employer_identifier'],
      },
      422,
    );
    const res = await send('POST', `/runs/${RUN}/compute`, undefined, { 'if-match': '"3"' });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({
      code: 'period_incomplete',
      missing: ['employer_identifier'],
    });
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      headers: { 'if-match': '"3"' },
      timeoutMs: 30_000,
    });
    answer(
      `accounting POST /v1/payroll/runs/${RUN}/transitions`,
      run('2026-11', { status: { key: 'filed', tone: 'success' } }),
    );
    const input = { incomingNumber: 'IN-1', filedOn: '2026-12-20' };
    const move = await send(
      'POST',
      `/runs/${RUN}/transitions`,
      { to: 'filed', input },
      {
        'if-match': '"3"',
      },
    );
    expect(ctx.upstream.seen[1]?.call.timeoutMs).toBe(30_000);
    expect(move.json<{ status: { label: string } }>().status.label).toBe('Отбелязан като подаден');
  });

  it('puts the numbers of one contract with the version of the month', async () => {
    ctx = await firmApp();
    answer(`accounting PUT /v1/payroll/runs/${RUN}/inputs/${CONTRACT}`, run());
    const body = { items: [{ kind: 'BONUS', amount: '100.00' }], unpaidDaysBefore: 2 };
    const res = await send('PUT', `/runs/${RUN}/inputs/${CONTRACT}`, body, { 'if-match': '"3"' });
    contract.check('put', '/api/firm/v1/payroll/runs/{id}/inputs/{contractId}', res);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({ body, headers: { 'if-match': '"3"' } });
  });

  it('labels the month of a view, and reads the close that is asked for', async () => {
    ctx = await firmApp();
    answer(`accounting GET /v1/payroll/runs/${RUN}/view`, runView());
    const res = await get(`/runs/${RUN}/view`);
    contract.check('get', '/api/firm/v1/payroll/runs/{id}/view', res);
    expect(res.json<{ run: { status: object } }>().run.status).toMatchObject({ label: 'В работа' });
    await get(`/runs/${RUN}/payslips/${CONTRACT}?revision=2`);
    await get(`/runs/${RUN}/declarations`);
    expect(paths().slice(1)).toEqual([
      `GET /v1/payroll/runs/${RUN}/payslips/${CONTRACT}?revision=2`,
      `GET /v1/payroll/runs/${RUN}/declarations`,
    ]);
    expect((await get(`/runs/${RUN}/payslips?revision=0`)).statusCode).toBe(400);
  });

  it('never lets pay be kept by a cache', async () => {
    ctx = await firmApp();
    answer(`accounting GET /v1/payroll/runs/${RUN}/payslips`, sheet([line()]));
    for (const url of [
      `/runs/${RUN}/payslips`,
      `/runs/${RUN}/payslips/${CONTRACT}`,
      `/runs/${RUN}/declarations`,
    ]) {
      expect((await get(url)).headers['cache-control']).toContain('no-store');
    }
  });
});

describe('the months of one employer', () => {
  it('says totals, the first last day and, for a month in work, what blocks it', async () => {
    ctx = await firmApp();
    const done = run('2026-10', { id: RUN_BEFORE, status: { key: 'closed', tone: 'success' } });
    answer('accounting GET /v1/payroll/runs', page([run(), done]));
    answer(`accounting GET /v1/payroll/runs/${RUN}/view`, runView());
    answer(DEADLINES, payrollDeadlines);
    const res = await get(`/months?entity=${ENTITY}`);
    contract.check('get', '/api/firm/v1/payroll/months', res);
    expect(res.json()).toMatchObject({
      items: [
        {
          id: RUN,
          due: { rule: 'declaration_6_monthly', date: '2026-12-25', verify: true },
          totals: { net: '1233.81' },
          state: { blockingFindings: 1, warnings: 1, stale: true },
        },
        { id: RUN_BEFORE, due: null, state: null },
      ],
    });
    expect(paths().filter((path) => path.endsWith('/view'))).toHaveLength(1);
  });

  it('keeps the list when a month or the rules do not answer', async () => {
    ctx = await firmApp();
    answer('accounting GET /v1/payroll/runs', page([run()]));
    ctx.upstream.answers[`accounting GET /v1/payroll/runs/${RUN}/view`] = 'throw';
    ctx.upstream.answers[DEADLINES] = 'throw';
    const res = await get(`/months?entity=${ENTITY}`);
    expect(res.json()).toMatchObject({ items: [{ due: null, state: null }] });
  });
});

describe('one payroll month across the firm', () => {
  it('lists opened months and employers nobody has opened, with the days and no amounts', async () => {
    ctx = await firmApp();
    const facts = { hasEmployees: true, from: '2026-01-01', to: null };
    const employer = profile(ENTITY_2);
    const none = profile('8c9d0e1f-0000-4c4d-8e5f-6a7b8c9d0e1f');
    answer('accounting GET /v1/payroll/runs', page([run('2026-12'), run(), run('2026-10')]));
    answer(
      'accounting GET /v1/accounting-profiles',
      page([profile(), { ...employer, data: { ...employer.data, payroll: [facts] } }, none]),
    );
    ctx.upstream.answers['practice GET /v1/entities'] = 'throw';
    answer(DEADLINES, payrollDeadlines);
    const res = await get('/months/2026-11');
    contract.check('get', '/api/firm/v1/payroll/months/{period}', res);
    const month = res.json<PayrollFirmMonth>();
    expect(month.due.map((due) => due.date)).toEqual(['2026-12-25', '2026-12-28']);
    expect(month.items).toMatchObject([
      { entityId: ENTITY, runId: RUN, computed: true, blocked: false },
      { entityId: ENTITY_2, runId: null, status: null, computed: false },
    ]);
    expect(res.body).not.toContain('1233.81');
  });

  it('answers the last days alone, empty when the rules do not answer', async () => {
    ctx = await firmApp();
    answer(DEADLINES, payrollDeadlines);
    const res = await get('/due/2026-11');
    contract.check('get', '/api/firm/v1/payroll/due/{period}', res);
    expect(res.json<{ items: object[] }>().items).toHaveLength(2);
    ctx.upstream.answers[DEADLINES] = 'throw';
    expect((await get('/due/2026-11')).json()).toEqual({ period: '2026-11', items: [] });
    expect((await get('/due/2026-1')).statusCode).toBe(404);
  });

  it('reads the names of a year from the rule pack', async () => {
    ctx = await firmApp();
    answer(
      'taxengine GET /v1/BG/2030/payroll/layout',
      { type: 'x', title: 't', status: 404, code: 'tax_year_not_supported' },
      404,
    );
    expect((await get('/layout?year=2030')).json()).toMatchObject({
      code: 'tax_year_not_supported',
    });
    expect((await get('/layout')).statusCode).toBe(400);
  });
});

function twoMonths() {
  answer(`accounting GET /v1/payroll/runs/${RUN}`, run());
  answer(
    'accounting GET /v1/payroll/runs',
    page([run(), run('2026-10', { id: RUN_BEFORE }), run('2026-09')]),
  );
}

describe('a month beside the month before', () => {
  it('matches contracts and shows who came and who left; civil payments stay out', async () => {
    ctx = await firmApp();
    twoMonths();
    const civil = line(PERSON, { kind: 'civil', contractNumber: null });
    answer(`accounting GET /v1/payroll/runs/${RUN}/payslips`, sheet([line(), civil]));
    answer(
      `accounting GET /v1/payroll/runs/${RUN_BEFORE}/payslips`,
      sheet([line(CONTRACT, { gross: '1000.00' }), line(CONTRACT_2)], 2),
    );
    const res = await get(`/runs/${RUN}/comparison`);
    contract.check('get', '/api/firm/v1/payroll/runs/{id}/comparison', res);
    const body = res.json<PayrollComparison>();
    expect(body.before).toMatchObject({ runId: RUN_BEFORE, period: '2026-10', revision: 2 });
    expect(body.rows).toMatchObject([
      { ref: CONTRACT, before: { gross: '1000.00' }, now: { gross: '1590.00' } },
      { ref: CONTRACT_2, now: null },
    ]);
  });

  it('has nothing to compare with when the month before was not computed', async () => {
    ctx = await firmApp();
    twoMonths();
    answer(`accounting GET /v1/payroll/runs/${RUN}/payslips`, sheet([line()]));
    answer(`accounting GET /v1/payroll/runs/${RUN_BEFORE}/payslips`, NOT_COMPUTED, 409);
    const body = (await get(`/runs/${RUN}/comparison`)).json<PayrollComparison>();
    expect(body.before).toBeNull();
    expect(body.rows[0]?.before).toBeNull();
  });

  it('passes on why the month itself has no result', async () => {
    ctx = await firmApp();
    twoMonths();
    answer(`accounting GET /v1/payroll/runs/${RUN}/payslips`, NOT_COMPUTED, 409);
    const res = await get(`/runs/${RUN}/comparison`);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'payroll_not_computed' });
  });
});

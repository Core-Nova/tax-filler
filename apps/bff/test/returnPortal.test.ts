// AF58, AF60: her return's documents (list, her moves on a line, "Ask about this"), the firm's check of a line, the
// return (summary, job, payment or refund), her approval, a question and her "paid" note, the journey's documents,
// return and payment steps, the `document_later` to-do and the live update mappings. Fake services checked against their
// contracts (hops); answers against bff-firm.yaml. Every value is made up.
import { Writable } from 'node:stream';
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { firmEventsOf, portalEventsOf } from '../src/models/firmEvents.js';
import type { JourneyView } from '../src/models/journey.js';
import type { PortalAccessChanged, PortalTodo } from '../src/models/portal.js';
import type { QuestionnaireProgress } from '../src/models/questionnaire.js';
import { JourneyService } from '../src/services/journey.js';
import type { PortalOutcome } from '../src/services/portal.js';
import { PortalNoticeService } from '../src/services/portalNotices.js';
import { ReturnPortalService, type PortalReturnView } from '../src/services/returnPortal.js';
import { OpenApiContract } from './contract/openapi.js';
import { contractFile } from './contract/serviceContract.js';
import { example } from './contract/consumer/example.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  KEY,
  OTHER_FIRM,
  cookie,
  firmApp,
  jwt,
  memberToken,
  type FirmApp,
} from './firmHarness.js';

const HER = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e';
const CASE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const REQUEST = '8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f1a';
const LINE = '9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b';
const LATER_LINE = '0e1f2a3b-4c5d-4e6f-9a7b-8c9d0e1f2a3b';
const JOB = '1f2a3b4c-5d6e-4f7a-8b9c-0d1e2f3a4b5c';
const APPROVAL = '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d';
const ACCESS = '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f';
const CONTACT = '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a';
/** A made-up message: it must never reach a log line. */
const SECRET_TEXT = 'Synthetic question text 4711';

const herToken = jwt({ sub: HER, ws: FIRM, ws_roles: ['contact'] });
const write = { cookie, 'x-csrf-token': CSRF };
const bffFirm = new OpenApiContract('bff-firm.yaml');

const exampleOf = (file: string, schema: string) =>
  example(contractFile(file), { $ref: `#/components/schemas/${schema}` }, 'minimal') as Record<
    string,
    unknown
  >;

const access = (): PortalAccessChanged => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: ACCESS,
  clientId: CLIENT,
  contactId: CONTACT,
  accountId: HER,
  active: true,
  rights: ['upload', 'approve'],
  entityIds: [],
});

const line = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: 'Income certificate',
  required: true,
  received: false,
  state: 'needed',
  docType: 'income_certificate',
  source: 'rules',
  why: { bg: 'Нужно е', en: 'It is needed' },
  where: { en: 'From your employer' },
  ...over,
});

const returnRequest = (lines: unknown[], over: Record<string, unknown> = {}) => ({
  id: REQUEST,
  clientId: CLIENT,
  title: 'Documents for your 2026 return',
  status: 'sent',
  due: '2027-03-31',
  progress: { received: 0, required: lines.length },
  lines,
  version: 4,
  kind: 'return',
  caseId: CASE,
  ...over,
});

const herCase = (over: Record<string, unknown> = {}) => ({
  id: CASE,
  taxYear: 2026,
  country: 'BG',
  currency: 'EUR',
  status: 'awaiting_client_approval',
  version: 5,
  firmId: FIRM,
  firmClientId: CLIENT,
  ...over,
});

const job = (over: Record<string, unknown> = {}) => ({
  jobId: JOB,
  caseId: CASE,
  year: 2026,
  status: 'awaiting_approval',
  due: '2027-04-30',
  approvalId: APPROVAL,
  holds: [],
  ...over,
});

const summary = (result: { kind: string; amount: string }, over: Record<string, unknown> = {}) => ({
  caseId: CASE,
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.0.24',
  computedAt: '2027-02-10T09:00:00Z',
  caseVersion: 5,
  current: true,
  incomes: [{ kind: 'employment', label: { bg: 'Заплата', en: 'Salary' }, amount: '1000.00' }],
  withheld: '100.00',
  reliefs: [],
  result,
  verify: [],
  ...over,
});

const PAYMENT = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.0.24',
  annualReturn: {
    payee: { bg: 'Получател', en: 'Payee' },
    iban: 'BG00TEST00000000000000',
    paymentCode: '000000',
    due: '2027-04-30',
    discount: null,
    refundText: { en: 'The refund comes to your account.' },
    verify: true,
  },
};

const problemOf = (status: number, code: string) => ({
  status,
  body: { type: `https://example.test/${code}`, title: 'Refused', status, code },
});
const codeOf = (res: LightMyRequestResponse) => res.json<{ code?: string }>().code;

let ctx: FirmApp;
const enabled = (flag: string) => Promise.resolve(flags.has(flag));
let lines: string[];
let flags: Set<string>;
let progress: PortalOutcome<QuestionnaireProgress>;
afterEach(async () => {
  await ctx.app.close();
});

const ALL_FLAGS = [
  'portal.return_documents',
  'portal.return_summary',
  'portal.journey',
  'portal.questionnaire',
];

async function build(token = herToken, on: string[] = ALL_FLAGS) {
  flags = new Set(on);
  progress = { ok: false, response: { status: 404, body: { code: 'questionnaire_not_started' } } };
  lines = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  ctx = await firmApp(token, 2000, undefined, (upstream) => {
    const returns = new ReturnPortalService(upstream, { timeoutMs: 2000, newKey: () => KEY });
    return {
      config: loadConfig({ LOG_LEVEL: 'info' }),
      logStream,
      returns: { returns, enabled },
      journey: {
        journey: new JourneyService(
          upstream,
          { progress: () => Promise.resolve(progress) },
          { timeoutMs: 2000, enabled },
          returns,
        ),
        notices: new PortalNoticeService(upstream, { timeoutMs: 2000 }),
      },
    };
  });
  await ctx.portalAccess.apply(access());
}

const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const post = (url: string, payload?: object, headers: Record<string, string> = write) =>
  ctx.app.inject({ method: 'POST', url, headers, ...(payload ? { payload } : {}) });
const lineUrl = (move: string, item = LINE) =>
  `/api/portal/v1/requests/${REQUEST}/items/${item}/${move}`;

const firmLineUrl = (move: string) => `/api/firm/v1/requests/${REQUEST}/items/${LINE}/${move}`;

function requestsAre(items: unknown[]) {
  ctx.upstream.answers['work GET /v1/portal/requests'] = { status: 200, body: { items } };
}

function returnWorld(jobOver: Record<string, unknown> = {}) {
  ctx.upstream.answers['filing GET /v1/cases'] = { status: 200, body: [herCase()] };
  ctx.upstream.answers['work GET /v1/portal/returns'] = {
    status: 200,
    body: { items: [job(jobOver)] },
  };
}

describe('return documents and return: flags (AF58, AF60)', () => {
  it('flags off: every route is 404 and nothing is asked', async () => {
    await build(herToken, []);
    for (const url of ['/api/portal/v1/return/documents', '/api/portal/v1/return']) {
      expect((await get(url)).statusCode).toBe(404);
    }
    expect((await post(lineUrl('dont-have'), {})).statusCode).toBe(404);
    expect((await post(lineUrl('ask'), { body: SECRET_TEXT })).statusCode).toBe(404);
    expect((await post('/api/portal/v1/return/approve')).statusCode).toBe(404);
    expect((await post('/api/portal/v1/return/paid', { paidOn: '2027-04-01' })).statusCode).toBe(
      404,
    );
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('a portal contact of another firm never gets in; every write needs the CSRF token', async () => {
    await build(jwt({ sub: HER, ws: OTHER_FIRM, ws_roles: ['contact'] }));
    expect((await get('/api/portal/v1/return')).statusCode).toBe(404);
    await ctx.app.close();
    await build();
    expect((await post(lineUrl('later'), { until: '2027-02-01' }, { cookie })).statusCode).toBe(
      403,
    );
    expect(
      (await post('/api/portal/v1/return/question', { body: 'x' }, { cookie })).statusCode,
    ).toBe(403);
    expect(ctx.upstream.seen).toEqual([]);
  });
});

describe('the return documents (AF58)', () => {
  it('lists the return requests of her client group with each line as work-service gives it', async () => {
    await build();
    requestsAre([
      returnRequest([line(LINE)]),
      returnRequest([], { id: KEY, kind: 'general' }),
      returnRequest([], { id: JOB, clientId: OTHER_FIRM }),
    ]);
    const res = await get('/api/portal/v1/return/documents');
    expect(res.statusCode).toBe(200);
    bffFirm.check('get', '/api/portal/v1/return/documents', res);
    const body = res.json<{ items: { id: string }[] }>();
    expect(body.items.map((r) => r.id)).toEqual([REQUEST]);
    expect(ctx.upstream.seen.every((s) => s.token === herToken)).toBe(true);
  });

  it('her moves go to work-service with If-Match; a conflict passes on; a bad day is 400 before any call', async () => {
    await build();
    const after = { status: 200, body: returnRequest([line(LINE, { state: 'dont_have' })]) };
    ctx.upstream.answers[`work POST /v1/portal/requests/${REQUEST}/items/${LINE}/dont-have`] =
      after;
    const res = await post(
      lineUrl('dont-have'),
      { note: 'Lost it' },
      { ...write, 'if-match': '"4"' },
    );
    expect(res.statusCode).toBe(200);
    bffFirm.check('post', '/api/portal/v1/requests/{id}/items/{itemId}/dont-have', res);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      headers: { 'if-match': '"4"' },
      body: { note: 'Lost it' },
    });
    ctx.upstream.answers[`work POST /v1/portal/requests/${REQUEST}/items/${LINE}/reopen`] =
      problemOf(409, 'transition_not_allowed');
    const reopen = await post(lineUrl('reopen'), undefined, { ...write, 'if-match': '"4"' });
    expect([reopen.statusCode, codeOf(reopen)]).toEqual([409, 'transition_not_allowed']);
    const calls = ctx.upstream.seen.length;
    expect((await post(lineUrl('later'), { until: 'soon' })).statusCode).toBe(400);
    expect(
      (await post(lineUrl('later'), { until: '2027-02-01' }, { ...write, 'if-match': 'x' }))
        .statusCode,
    ).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(calls);
  });

  it('"Ask about this" writes a chat message about the line; a line not in her requests is 404; the text is not logged', async () => {
    await build();
    requestsAre([returnRequest([line(LINE)])]);
    ctx.upstream.answers['conversation POST /v1/messages'] = {
      status: 201,
      body: exampleOf('conversation.yaml', 'Message'),
    };
    const res = await post(lineUrl('ask'), { body: SECRET_TEXT });
    expect(res.statusCode).toBe(201);
    bffFirm.check('post', '/api/portal/v1/requests/{id}/items/{itemId}/ask', res);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({
      clientId: CLIENT,
      body: SECRET_TEXT,
      about: `work:request_item:${LINE}`,
    });
    const other = await post(lineUrl('ask', KEY), { body: SECRET_TEXT });
    expect(other.statusCode).toBe(404);
    expect(lines.join('')).not.toContain(SECRET_TEXT);
  });

  it('the home shows a line that comes later as `document_later` on its day, and skips lines she answered', async () => {
    await build();
    requestsAre([
      returnRequest([
        line(LINE, { state: 'rejected', rejectReason: { code: 'unreadable' } }),
        line(LATER_LINE, { state: 'not_available_yet', availableFrom: '2027-02-15' }),
        line(KEY, { state: 'dont_have', stateNote: 'none' }),
        line(JOB, { state: 'sent', received: true }),
      ]),
    ]);
    const res = await get('/api/portal/v1/home');
    expect(res.statusCode).toBe(200);
    bffFirm.check('get', '/api/portal/v1/home', res);
    const todos = res.json<{ todos: PortalTodo[] }>().todos;
    expect(todos.map((t) => [t.kind, t.itemId, t.due])).toEqual([
      ['request_item', LINE, '2027-03-31'],
      ['document_later', LATER_LINE, '2027-02-15'],
    ]);
  });
});

describe('the firm checks a line (AF58)', () => {
  it('accepts, rejects with a reason and reopens with the member token and If-Match', async () => {
    await build(memberToken);
    const request = exampleOf('work.yaml', 'Request');
    for (const move of ['accept', 'reject', 'reopen']) {
      ctx.upstream.answers[`work POST /v1/requests/${REQUEST}/items/${LINE}/${move}`] = {
        status: 200,
        body: request,
      };
    }
    const headers = { ...write, 'if-match': '"4"' };
    const rejected = await post(
      firmLineUrl('reject'),
      { code: 'wrong_year', note: 'Last year' },
      headers,
    );
    expect(rejected.statusCode).toBe(200);
    bffFirm.check('post', '/api/firm/v1/requests/{id}/items/{itemId}/reject', rejected);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      headers: { 'if-match': '"4"' },
      body: { code: 'wrong_year', note: 'Last year' },
    });
    expect((await post(firmLineUrl('accept'), undefined, headers)).statusCode).toBe(200);
    expect((await post(firmLineUrl('reopen'), undefined, headers)).statusCode).toBe(200);
    expect(ctx.upstream.seen.every((s) => s.token === memberToken)).toBe(true);
    const calls = ctx.upstream.seen.length;
    expect((await post(firmLineUrl('reject'), { code: 'blurry' }, headers)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(calls);
  });
});

describe('the return (AF60)', () => {
  it('waiting for her approval: the summary and the job, no payment details yet', async () => {
    await build();
    returnWorld();
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/summary`] = {
      status: 200,
      body: summary({ kind: 'to_pay', amount: '120.50' }),
    };
    const res = await get('/api/portal/v1/return');
    expect(res.statusCode).toBe(200);
    bffFirm.check('get', '/api/portal/v1/return', res);
    const view = res.json<PortalReturnView>();
    expect(view).toMatchObject({ caseId: CASE, version: 5, pay: null, refund: null, paidOn: null });
    expect(view.job).toMatchObject({ status: 'awaiting_approval', approvalId: APPROVAL });
    expect(ctx.upstream.seen.some((s) => s.service === 'taxengine')).toBe(false);
  });

  it('after filing: the NRA number and what to pay by when, with the payment details of the year', async () => {
    await build();
    returnWorld({
      status: 'filed',
      nraNumber: '0000000000',
      filedAt: '2027-03-01T09:00:00Z',
      approvalId: undefined,
    });
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/summary`] = {
      status: 200,
      body: summary({ kind: 'to_pay', amount: '120.50' }),
    };
    ctx.upstream.answers['taxengine GET /v1/BG/2026/payment'] = { status: 200, body: PAYMENT };
    const res = await get('/api/portal/v1/return');
    bffFirm.check('get', '/api/portal/v1/return', res);
    const view = res.json<PortalReturnView>();
    expect(view.job?.nraNumber).toBe('0000000000');
    expect(view.pay).toMatchObject({
      amount: '120.50',
      currency: 'EUR',
      due: '2027-04-30',
      iban: 'BG00TEST00000000000000',
      verify: true,
    });
    expect(view.refund).toBeNull();
  });

  it('a refund after filing; no computation yet is a null summary; the payment details down is partial', async () => {
    await build();
    returnWorld({ status: 'filed', approvalId: undefined });
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/summary`] = {
      status: 200,
      body: summary({ kind: 'refund', amount: '30.00' }),
    };
    ctx.upstream.answers['taxengine GET /v1/BG/2026/payment'] = 'throw';
    const refund = (await get('/api/portal/v1/return')).json<PortalReturnView>();
    expect(refund.refund).toMatchObject({ amount: '30.00', text: null });
    expect(refund.partial).toEqual(['payment']);
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/summary`] = problemOf(
      404,
      'computation_not_found',
    );
    const none = await get('/api/portal/v1/return');
    expect(none.json<PortalReturnView>().summary).toBeNull();
    bffFirm.check('get', '/api/portal/v1/return', none);
    ctx.upstream.answers['filing GET /v1/cases'] = { status: 200, body: [] };
    const missing = await get('/api/portal/v1/return');
    expect([missing.statusCode, codeOf(missing)]).toEqual([404, 'return_not_found']);
  });
});

describe('the return: her approval, a question and her note (AF60)', () => {
  it('she approves in person with If-Match; the refusal of a delegate passes on', async () => {
    await build();
    returnWorld();
    ctx.upstream.answers[`filing POST /v1/cases/${CASE}/transitions`] = {
      status: 200,
      body: { ...exampleOf('filing.yaml', 'Case'), ...herCase({ status: 'approved' }) },
    };
    const res = await post('/api/portal/v1/return/approve', undefined, {
      ...write,
      'if-match': '"5"',
    });
    expect(res.statusCode).toBe(200);
    bffFirm.check('post', '/api/portal/v1/return/approve', res);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      body: { to: 'approved' },
      headers: { 'if-match': '"5"' },
    });
    ctx.upstream.answers[`filing POST /v1/cases/${CASE}/transitions`] = problemOf(
      403,
      'owner_in_person_required',
    );
    const refused = await post('/api/portal/v1/return/approve');
    expect([refused.statusCode, codeOf(refused)]).toEqual([403, 'owner_in_person_required']);
  });

  it('a question answers the waiting approval and continues the chat; without an approval only the chat', async () => {
    await build();
    returnWorld();
    ctx.upstream.answers[`work POST /v1/approvals/${APPROVAL}/answer`] = {
      status: 200,
      body: exampleOf('work.yaml', 'Approval'),
    };
    ctx.upstream.answers['conversation POST /v1/messages'] = {
      status: 201,
      body: exampleOf('conversation.yaml', 'Message'),
    };
    const res = await post('/api/portal/v1/return/question', { body: SECRET_TEXT });
    expect(res.statusCode).toBe(201);
    bffFirm.check('post', '/api/portal/v1/return/question', res);
    const paths = ctx.upstream.seen.map((s) => `${s.service} ${s.call.path}`);
    expect(paths).toContain(`work /v1/approvals/${APPROVAL}/answer`);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({ clientId: CLIENT, body: SECRET_TEXT });
    returnWorld({ status: 'preparing', approvalId: undefined });
    const calls = ctx.upstream.seen.length;
    await post('/api/portal/v1/return/question', { body: SECRET_TEXT });
    const after = ctx.upstream.seen.slice(calls).map((s) => s.call.path);
    expect(after.some((path) => path.includes('/answer'))).toBe(false);
    expect(after.at(-1)).toBe('/v1/messages');
    expect(lines.join('')).not.toContain(SECRET_TEXT);
  });

  it('her "paid" note is passed on as hers; a day that is not a date is 400', async () => {
    await build();
    returnWorld({ status: 'filed' });
    ctx.upstream.answers[`filing POST /v1/cases/${CASE}/paid-note`] = {
      status: 204,
      body: undefined,
    };
    const res = await post('/api/portal/v1/return/paid', { paidOn: '2027-04-01' });
    expect(res.statusCode).toBe(204);
    bffFirm.check('post', '/api/portal/v1/return/paid', res);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({ paidOn: '2027-04-01' });
    expect((await post('/api/portal/v1/return/paid', { paidOn: 'today' })).statusCode).toBe(400);
  });
});

const progressOf = (
  over: Partial<QuestionnaireProgress> = {},
): PortalOutcome<QuestionnaireProgress> => ({
  ok: true,
  value: {
    caseId: CASE,
    taxYear: 2026,
    status: 'awaiting_client_approval',
    version: 5,
    blocks: [],
    answered: 5,
    total: 5,
    complete: true,
    submittedAt: '2027-01-10T09:00:00Z',
    locked: true,
    lockReason: 'sent_for_approval',
    ...over,
  },
});

describe('the journey with the return (AF58, AF59, AF60)', () => {
  it('documents to send, the return waiting for her approval: approve comes first', async () => {
    await build();
    progress = progressOf();
    requestsAre([
      returnRequest([
        line(LINE),
        line(LATER_LINE, { state: 'not_available_yet', availableFrom: '2027-02-15' }),
      ]),
    ]);
    returnWorld();
    ctx.upstream.answers[`practice GET /v1/portal/clients/${CLIENT}/proposals`] = {
      status: 200,
      body: { items: [] },
    };
    ctx.upstream.answers['practice GET /v1/portal/poas'] = { status: 200, body: { items: [] } };
    const res = await get('/api/portal/v1/journey');
    bffFirm.check('get', '/api/portal/v1/journey', res);
    const view = res.json<JourneyView>();
    expect(view.steps.map((s) => [s.key, s.state])).toEqual([
      ['questionnaire', 'done'],
      ['documents', 'current'],
      ['signatures', 'waiting'],
      ['return', 'current'],
      ['payment', 'todo'],
    ]);
    expect(view.first).toMatchObject({ kind: 'approve', id: CASE });
    expect(view.waiting.map((t) => t.kind)).toEqual(['request_item', 'document_later']);
  });

  it('filed with tax to pay and no paid note: the payment step is current; with the flags off they are unavailable', async () => {
    await build();
    progress = progressOf({ lockReason: 'filed' });
    requestsAre([returnRequest([line(LINE, { state: 'accepted', received: true })])]);
    returnWorld({ status: 'filed', approvalId: undefined });
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/summary`] = {
      status: 200,
      body: summary({ kind: 'to_pay', amount: '10.00' }),
    };
    const view = (await get('/api/portal/v1/journey')).json<JourneyView>();
    expect(view.steps.slice(1).map((s) => s.state)).toEqual(['done', 'waiting', 'done', 'current']);
    flags = new Set(['portal.journey']);
    const off = (await get('/api/portal/v1/journey')).json<JourneyView>();
    expect(off.steps.map((s) => s.state)).toEqual([
      'unavailable',
      'unavailable',
      'waiting',
      'unavailable',
      'unavailable',
    ]);
  });
});

describe('live updates (AF56, AF57, AF58)', () => {
  const at = 1_800_000_000_000;

  it('maps the new events to stream types with the record id only', () => {
    const item = {
      eventId: KEY,
      occurredAt: '2026-12-09T09:00:00Z',
      firmId: FIRM,
      requestId: REQUEST,
      clientId: CLIENT,
      itemId: LINE,
      to: 'sent',
      reason: 'upload',
    };
    expect(firmEventsOf('work.request.item_changed.v1', item, at)).toMatchObject([
      { type: 'request.changed', id: REQUEST, clientId: CLIENT, firmId: FIRM },
    ]);
    expect(
      firmEventsOf(
        'practice.client.self_signed_up.v1',
        { firmId: FIRM, clientId: CLIENT, leadId: JOB },
        at,
      ),
    ).toMatchObject([{ type: 'lead.changed', id: JOB, clientId: CLIENT }]);
    expect(
      firmEventsOf('case.answers_changed', { firmId: FIRM, caseId: CASE, taxYear: 2026 }, at),
    ).toMatchObject([{ type: 'questionnaire.changed', id: CASE }]);
    const named = { firmId: FIRM, caseId: CASE, taxYear: 2026, firmClientId: CLIENT };
    expect(firmEventsOf('case.answers_changed', named, at)).toMatchObject([
      { type: 'client.changed', id: CLIENT, clientId: CLIENT, firmId: FIRM },
    ]);
    expect(portalEventsOf('work.request.item_changed.v1', item, at)).toMatchObject([
      { type: 'request.changed', id: REQUEST, clientId: CLIENT },
    ]);
    expect(
      portalEventsOf('work.request.item_changed.v1', { ...item, clientId: undefined }, at),
    ).toEqual([]);
    expect(portalEventsOf('case.answers_changed', { firmId: FIRM, caseId: CASE }, at)).toEqual([]);
  });
});

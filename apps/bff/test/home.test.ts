import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { type FakeFiling, CASE, caseBody, makeHarness } from './finishHarness.js';

let app: FastifyInstance;
let filing: FakeFiling;
let headers: Record<string, string>;

beforeEach(async () => {
  ({ app, filing, headers } = await makeHarness());
});

const step = (done: boolean, answered: number, total = 17) => ({
  status: 200,
  body: { case: caseBody(), step: { done, progress: { answered, total } } },
});
const entry = (kind: string, key: string) => ({
  kind,
  key,
  reason: { bg: 'Липсва', en: 'Missing' },
});
const missing = (...entries: unknown[]) => ({
  status: 200,
  body: { case: caseBody(), currency: 'EUR', missing: entries },
});
const get = () => app.inject({ method: 'GET', url: '/api/v1/home', headers });
const home = async () => (await get()).json();
const states = (h: { stages: { id: string; state: string }[] }) =>
  Object.fromEntries(h.stages.map((s) => [s.id, s.state]));

function setup(over: { cases?: unknown; step?: unknown; missing?: unknown; docs?: unknown }) {
  filing.by.listCases = { status: 200, body: over.cases ?? [caseBody()] };
  filing.by.interview = (over.step ?? step(false, 0)) as never;
  filing.by.missing = (over.missing ?? missing()) as never;
  filing.by.caseDocuments = (over.docs ?? { status: 200, body: { documents: [] } }) as never;
}

describe('GET /api/v1/home', () => {
  it('needs a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/home' });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('unauthenticated');
  });

  it('without a case: nothing started, continue opens the interview, nothing else is read', async () => {
    filing.by.listCases = { status: 200, body: [] };
    const h = await home();
    expect(h.case).toBeNull();
    expect(h.stages.map((s: { state: string }) => s.state)).toEqual(Array(5).fill('not_started'));
    expect(h.next).toEqual({ screen: 'interview' });
    expect(h.progress).toBeNull();
    expect(filing.ops()).toEqual(['listCases']);
  });

  it('lists five stages in order', async () => {
    setup({});
    expect((await home()).stages.map((s: { id: string }) => s.id)).toEqual([
      'questions',
      'documents',
      'details',
      'review',
      'prepared',
    ]);
  });

  it('a case with no answers yet: not started, continue opens the interview', async () => {
    setup({});
    const h = await home();
    expect(states(h).questions).toBe('not_started');
    expect(h.next).toEqual({ screen: 'interview' });
    expect(h.case.id).toBe(CASE);
  });

  it('half-way through the questions: questions in progress, the rest not started', async () => {
    setup({ step: step(false, 6) });
    const h = await home();
    expect(states(h)).toEqual({
      questions: 'in_progress',
      documents: 'not_started',
      details: 'not_started',
      review: 'not_started',
      prepared: 'not_started',
    });
    expect(h.progress).toEqual({ answered: 6, total: 17 });
  });

  it('questions done, a document and a detail missing: continue goes to the first missing thing', async () => {
    setup({
      step: step(true, 17),
      missing: missing(entry('DOCUMENT', 'sb_45_1'), entry('DETAIL', 'egn')),
    });
    const h = await home();
    expect(states(h)).toMatchObject({
      questions: 'done',
      documents: 'in_progress',
      details: 'in_progress',
      review: 'not_started',
    });
    expect(h.next).toEqual({ screen: 'documents', key: 'sb_45_1' });
    expect(h.missingCount).toBe(2);
  });

  it('documents added: the documents stage is in progress even before the answers are done', async () => {
    setup({ docs: { status: 200, body: { documents: [{ documentId: 'd1' }] } } });
    expect(states(await home()).documents).toBe('in_progress');
  });

  it('nothing missing: review is the next place', async () => {
    setup({ step: step(true, 17) });
    const h = await home();
    expect(states(h)).toEqual({
      questions: 'done',
      documents: 'done',
      details: 'done',
      review: 'in_progress',
      prepared: 'not_started',
    });
    expect(h.next).toEqual({ screen: 'review' });
  });

  it('prepared: review and prepared are done and continue opens the prepared screen', async () => {
    setup({ cases: [caseBody({ status: 'prepared' })], step: step(true, 17) });
    const h = await home();
    expect(states(h).review).toBe('done');
    expect(states(h).prepared).toBe('done');
    expect(h.next).toEqual({ screen: 'prepared' });
  });

  it('uses the return of the latest tax year', async () => {
    const older = caseBody({ id: '11111111-2222-4333-8444-555555555555', taxYear: 2025 });
    setup({ cases: [older, caseBody()] });
    expect((await home()).case.taxYear).toBe(2026);
    expect(filing.callOf('interview')?.args).toEqual([CASE]);
  });

  it('still answers when the documents list is down', async () => {
    setup({ docs: 'throw' });
    expect((await get()).statusCode).toBe(200);
  });

  it('relays a refusal from filing-service and answers 502 when it is down', async () => {
    filing.by.listCases = { status: 500, body: undefined };
    expect((await get()).statusCode).toBe(502);
    setup({});
    filing.by.interview = { status: 404, body: { code: 'case_not_found' } };
    const res = await get();
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('case_not_found');
  });

  it('carries no amount and no personal data', async () => {
    setup({ step: step(true, 17) });
    expect(JSON.stringify(await home())).not.toMatch(/amount|egn|iban/i);
  });
});

const reasonOf = async (over: Record<string, unknown>, opts: Parameters<typeof setup>[0] = {}) => {
  setup({ cases: [caseBody(over)], ...opts });
  return (await home()).returns[0];
};

describe('GET /api/v1/home returns (G16)', () => {
  const OTHER = '11111111-2222-4333-8444-555555555555';

  it('open questions', async () => {
    expect(await reasonOf({})).toEqual({
      caseId: CASE,
      status: 'in_progress',
      reason: { code: 'questions_open' },
    });
  });

  it('missing documents carry their count, then missing details', async () => {
    const m = missing(entry('DOCUMENT', 'a'), entry('DOCUMENT', 'b'), entry('DETAIL', 'x'));
    expect((await reasonOf({}, { step: step(true, 17), missing: m })).reason).toEqual({
      code: 'documents_missing',
      count: 2,
    });
    const d = missing(entry('DETAIL', 'x'));
    expect((await reasonOf({}, { step: step(true, 17), missing: d })).reason).toEqual({
      code: 'details_missing',
      count: 1,
    });
  });

  it('nothing left open: ready to review', async () => {
    expect((await reasonOf({}, { step: step(true, 17) })).reason).toEqual({
      code: 'ready_to_review',
    });
  });

  it('a return sent back says so', async () => {
    expect((await reasonOf({ statusNote: 'Please check the salary' })).reason).toEqual({
      code: 'sent_back',
    });
  });

  it.each([
    ['ready_for_review', 'review_pending'],
    ['prepared', 'prepared_waiting'],
    ['awaiting_client_approval', 'awaiting_approval'],
    ['approved', 'approved_to_file'],
    ['filed', 'filed'],
    ['abandoned', 'abandoned'],
  ])('status %s gives reason %s', async (status, code) => {
    const r = await reasonOf({ status });
    expect(r).toEqual({ caseId: CASE, status, reason: { code } });
  });

  it('lists every own return, not the corrections, and an older open one by status alone', async () => {
    const older = caseBody({ id: OTHER, taxYear: 2025 });
    const fix = caseBody({
      id: '99999999-2222-4333-8444-555555555555',
      kind: 'corrective',
      status: 'filed',
    });
    setup({ cases: [caseBody(), older, fix] });
    const h = await home();
    expect(h.returns).toEqual([
      { caseId: CASE, status: 'in_progress', reason: { code: 'questions_open' } },
      { caseId: OTHER, status: 'in_progress', reason: { code: 'in_progress' } },
    ]);
  });

  it('is an empty list without a case, and holds codes only', async () => {
    filing.by.listCases = { status: 200, body: [] };
    expect((await home()).returns).toEqual([]);
    setup({ step: step(true, 17), missing: missing(entry('DOCUMENT', 'a')) });
    const text = JSON.stringify((await home()).returns);
    expect(text).not.toMatch(/Липсва|Missing|amount/);
  });
});

import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  type Call,
  type FakeFiling,
  type FakeSubmission,
  CASE,
  PREP,
  base,
  caseBody,
  computation,
  error,
  label,
  makeHarness,
  warn,
} from './finishHarness.js';

let app: FastifyInstance;
let filing: FakeFiling;
let submission: FakeSubmission;
let log: Call[];
let headers: Record<string, string>;

beforeEach(async () => {
  ({ app, filing, submission, log, headers } = await makeHarness());
});

async function review() {
  return (await app.inject({ method: 'GET', url: `${base}/review`, headers })).json();
}

function prep(id: string, caseVersion: number) {
  return {
    id,
    caseId: CASE,
    caseVersion,
    createdAt: '2026-11-17T10:00:00Z',
    taxYear: 2026,
    createdBy: 'user-1',
  };
}

describe('review result and cards', () => {
  it('groups the engine output into result, cards, warnings and flags', async () => {
    filing.by.caseDocuments = {
      status: 200,
      body: {
        documents: [
          { documentId: 'doc-1', docType: 'sb_45_1', source: 'SCANNED', status: 'confirmed' },
        ],
      },
    };
    const r = await review();
    expect(r.result).toEqual({
      kind: 'refund',
      amount: '412.50',
      discount: { eligible: false, amount: '0.00' },
    });
    expect(r.cards.map((c: { id: string }) => c.id)).toEqual([
      'income.EMPLOYMENT',
      'income.RENT',
      'reliefs',
      'tax',
    ]);
    const [employment, rent, reliefs, tax] = r.cards;
    expect(employment.lines.map((l: { value: string }) => l.value)).toEqual([
      '18000.00',
      '6000.00',
    ]);
    // doc-1 is known as a sb_45_1 tile; doc-2 is unknown, so its id stays the key
    expect(employment.lines[0].edit).toEqual({ screen: 'documents', key: 'sb_45_1' });
    expect(employment.lines[1].edit).toEqual({ screen: 'documents', key: 'doc-2' });
    expect(rent.lines[0].edit).toEqual({ screen: 'interview', key: 'R3' });
    expect(reliefs.lines[0].edit).toEqual({ screen: 'interview', key: 'S3' });
    // computed totals have nothing to edit; the cashless credit has its question
    expect(tax.lines.map((l: { code: string }) => l.code)).toEqual([
      'base.total',
      'tax.due',
      'credit.cashless',
      'tax.result',
    ]);
    expect(tax.lines.map((l: { edit: unknown }) => l.edit)).toEqual([
      null,
      null,
      { screen: 'interview', key: 'L8' },
      null,
    ]);
    expect(r.missingCount).toBe(0);
    expect(r.canPrepare).toBe(true);
    expect(r.preparation).toBeNull();
    expect(r.case.version).toBe(7);
  });

  it('passes every amount through as the engine wrote it, with no arithmetic', async () => {
    const r = await review();
    const text = JSON.stringify(r.cards);
    for (const v of ['18000.00', '6000.00', '1234.50', '25234.50', '2423.45', '-412.50']) {
      expect(text).toContain(`"${v}"`);
    }
    // the BFF never produced a sum of its own
    expect(text).not.toContain('24000.00');
    expect(text).not.toContain('2.4');
  });

  it('reads pay and zero from the sign of the text', async () => {
    for (const [raw, kind, amount] of [
      ['83.10', 'pay', '83.10'],
      ['0.00', 'zero', '0.00'],
      ['-0.00', 'zero', '0.00'],
    ] as const) {
      filing.by.computation = {
        status: 200,
        body: {
          caseVersion: 7,
          computation: computation({
            tax: { result: raw, discount: { eligible: true, amount: '4.15' } },
          }),
        },
      };
      const r = await review();
      expect(r.result.kind).toBe(kind);
      expect(r.result.amount).toBe(amount);
      expect(r.result.discount).toEqual({ eligible: true, amount: '4.15' });
    }
  });
});

describe('review income categories', () => {
  it('titles a sales card and gives an unknown category a generic card, without a crash', async () => {
    const base0 = computation();
    filing.by.computation = {
      status: 200,
      body: {
        caseVersion: 7,
        computation: {
          ...base0,
          incomes: [
            { id: 'inc-t', category: 'TRANSFER', refs: ['item:d-1'] },
            { id: 'inc-x', category: 'FUTURE_KIND', refs: [] },
            { id: 'inc-y', category: 'NO_STEP', refs: [] },
          ],
          steps: [
            {
              id: 'income.inc-t',
              label: label('Доход от продажба', 'Sale'),
              value: '500.00',
              refs: ['item:d-1'],
            },
            { id: 'income.inc-x', label: { bg: '', en: '' }, value: '10.00', refs: [] },
          ],
          transfers: [{ id: 'inc-t' }],
          equalisation: null,
        },
      },
    };
    const r = await review();
    const sales = r.cards.find((c: { id: string }) => c.id === 'income.TRANSFER');
    expect(sales.title).toEqual({ bg: 'Продажби', en: 'Sales' });
    expect(sales.lines[0].edit).toEqual({ screen: 'documents', key: 'd-1' });
    const future = r.cards.find((c: { id: string }) => c.id === 'income.FUTURE_KIND');
    expect(future.lines[0].value).toBe('10.00');
    expect(r.cards.some((c: { id: string }) => c.id === 'income.NO_STEP')).toBe(false);
  });
});

describe('review warnings and readiness', () => {
  it('turns issues into warnings to acknowledge and errors that block', async () => {
    filing.by.computation = {
      status: 200,
      body: {
        caseVersion: 7,
        computation: computation({
          issues: [
            warn('relief_answer_unsure', ['answer:L8']),
            error('abroad_needs_accountant', ['income:inc-3']),
          ],
          verify: ['rate.final.interest'],
        }),
      },
    };
    const r = await review();
    expect(r.warnings).toEqual([
      {
        code: 'relief_answer_unsure',
        severity: 'WARNING',
        text: label('Внимание relief_answer_unsure', 'Warning relief_answer_unsure'),
        ackRequired: true,
        blocking: false,
        edit: { screen: 'interview', key: 'L8' },
      },
      {
        code: 'abroad_needs_accountant',
        severity: 'ERROR',
        text: label('Грешка abroad_needs_accountant', 'Error abroad_needs_accountant'),
        ackRequired: false,
        blocking: true,
        edit: { screen: 'interview', key: 'R3' },
      },
    ]);
    expect(r.verify).toEqual(['rate.final.interest']);
    expect(r.canPrepare).toBe(false);
  });

  it('cannot be prepared while anything is missing or the case is abandoned', async () => {
    filing.by.missing = {
      status: 200,
      body: {
        case: caseBody(),
        currency: 'EUR',
        missing: [{ kind: 'DETAIL', key: 'iban', reason: label('в', 'c'), refs: [] }],
      },
    };
    const missing = await review();
    expect(missing.missingCount).toBe(1);
    expect(missing.canPrepare).toBe(false);

    filing.by.missing = {
      status: 200,
      body: { case: caseBody({ status: 'abandoned' }), missing: [] },
    };
    filing.by.getCase = { status: 200, body: caseBody({ status: 'abandoned' }) };
    expect((await review()).canPrepare).toBe(false);
  });
});

describe('review versions and failures', () => {
  it('shows the preparation of this version, and older ones only as previous', async () => {
    submission.by.list = {
      status: 200,
      body: { preparations: [prep(PREP, 7), prep('p-old', 5)] },
    };
    const r = await review();
    expect(r.preparation).toEqual({
      id: PREP,
      caseId: CASE,
      caseVersion: 7,
      createdAt: '2026-11-17T10:00:00Z',
    });
    expect(r.previousPreparations.map((p: { id: string }) => p.id)).toEqual(['p-old']);

    submission.by.list = { status: 200, body: { preparations: [prep('p-old', 5)] } };
    const older = await review();
    expect(older.preparation).toBeNull();
    expect(older.previousPreparations).toHaveLength(1);
  });

  it('opens even when submission-service is down', async () => {
    submission.by.list = 'throw';
    const res = await app.inject({ method: 'GET', url: `${base}/review`, headers });
    expect(res.statusCode).toBe(200);
    expect(res.json().preparation).toBeNull();
  });

  it('is 409 case_changed when the reads describe different versions', async () => {
    filing.by.computation = { status: 200, body: { caseVersion: 6, computation: computation() } };
    const res = await app.inject({ method: 'GET', url: `${base}/review`, headers });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('case_changed');
  });

  it('relays 404 and engine_unavailable, and a broken service is 502', async () => {
    filing.by.getCase = { status: 404, body: { code: 'case_not_found' } };
    expect((await app.inject({ method: 'GET', url: `${base}/review`, headers })).statusCode).toBe(
      404,
    );
    filing.by.getCase = { status: 200, body: caseBody() };
    filing.by.computation = { status: 503, body: { code: 'engine_unavailable' } };
    const engine = await app.inject({ method: 'GET', url: `${base}/review`, headers });
    expect(engine.statusCode).toBe(503);
    expect(engine.json().code).toBe('engine_unavailable');
    filing.by.computation = 'throw';
    expect((await app.inject({ method: 'GET', url: `${base}/review`, headers })).statusCode).toBe(
      502,
    );
  });

  it('does not change the case status', async () => {
    await review();
    expect(log.some((c) => c.op === 'transition')).toBe(false);
  });
});

const saved = (reason: string) => ({
  key: 'abroad_pension',
  reason,
  questionKey: 'S6',
  packVersion: '2026.0.6',
});

describe('review: what a handoff left out', () => {
  it('lists a saved handoff as not included, with its title and the deciding question', async () => {
    filing.by.getCase = { status: 200, body: caseBody({ outcome: saved('handoff') }) };
    filing.by.interview = {
      status: 200,
      body: {
        step: {
          outcome: {
            key: 'abroad_pension',
            title: label('Пенсия от чужбина', 'Pension from abroad'),
          },
        },
      },
    };
    const r = await review();
    expect(r.notIncluded).toEqual([
      {
        outcomeKey: 'abroad_pension',
        reason: 'handoff',
        title: { bg: 'Пенсия от чужбина', en: 'Pension from abroad' },
        edit: { screen: 'interview', key: 'S6' },
      },
    ]);
  });

  it('still lists it, without a title, when the interview read fails or names another outcome', async () => {
    filing.by.getCase = { status: 200, body: caseBody({ outcome: saved('handoff') }) };
    filing.by.interview = 'throw';
    expect((await review()).notIncluded[0]).toMatchObject({
      outcomeKey: 'abroad_pension',
      title: null,
    });
    filing.by.interview = {
      status: 200,
      body: { step: { outcome: { key: 'other', title: label('Друго', 'Other') } } },
    };
    expect((await review()).notIncluded[0].title).toBeNull();
  });

  it('lists nothing for other reasons, no outcome, or an outcome in a shape it does not know', async () => {
    for (const outcome of [saved('noReturn'), saved('notCovered'), null, saved('weird'), 'x']) {
      filing.by.getCase = { status: 200, body: caseBody({ outcome }) };
      expect((await review()).notIncluded).toEqual([]);
    }
  });

  it('does not read the interview when there is no handoff', async () => {
    await review();
    expect(log.some((c) => c.op === 'interview')).toBe(false);
  });
});

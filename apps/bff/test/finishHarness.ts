import { Readable, Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { FinishFilingClient } from '../src/clients/finishFiling.js';
import type { PdfResponse, SubmissionClient } from '../src/clients/submission.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { OidcClient } from '../src/oidc.js';
import { ApprovalService } from '../src/services/approval.js';
import { FinishService } from '../src/services/finish.js';
import { HomeService } from '../src/services/home.js';
import { PrepareService } from '../src/services/prepare.js';
import { MemorySessionStore } from '../src/session.js';
import type { DocumentClient, FilingClient, UpstreamResponse } from '../src/upstream.js';

export type Call = { op: string; args: unknown[] };
type Answer = UpstreamResponse | 'throw';

export class Recorder {
  calls: Call[] = [];
  by: Record<string, Answer> = {};
  ops = () => this.calls.map((c) => c.op);
  callOf = (op: string) => this.calls.find((c) => c.op === op);
  protected pick(op: string, ...args: unknown[]): Promise<UpstreamResponse> {
    this.calls.push({ op, args });
    const r = this.by[op];
    if (r === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(r ?? { status: 200, body: {} });
  }
}

/** One shared call log so the order across both services can be asserted. */
export class FakeFiling extends Recorder implements FinishFilingClient {
  constructor(log: Call[]) {
    super();
    this.calls = log;
  }
  listCases(_t: string) {
    return this.pick('listCases');
  }
  interview(_t: string, id: string) {
    return this.pick('interview', id);
  }
  getCase(_t: string, id: string) {
    return this.pick('getCase', id);
  }
  details(_t: string, id: string, reveal: boolean) {
    return this.pick('details', id, reveal);
  }
  putDetails(_t: string, id: string, body: unknown, ifMatch: string | undefined) {
    return this.pick('putDetails', id, body, ifMatch);
  }
  computation(_t: string, id: string) {
    return this.pick('computation', id);
  }
  missing(_t: string, id: string) {
    return this.pick('missing', id);
  }
  caseDocuments(_t: string, id: string) {
    return this.pick('caseDocuments', id);
  }
  transition(_t: string, id: string, to: string, ifMatch: string, note?: string) {
    return note === undefined
      ? this.pick('transition', id, to, ifMatch)
      : this.pick('transition', id, to, ifMatch, note);
  }
}

export class FakeSubmission extends Recorder implements SubmissionClient {
  pdfAnswer: PdfResponse = {
    status: 200,
    contentType: 'application/pdf',
    stream: Readable.from([Buffer.from('%PDF-1.7 synthetic')]),
  };
  constructor(log: Call[]) {
    super();
    this.calls = log;
  }
  list(_t: string, id: string) {
    return this.pick('list', id);
  }
  create(_t: string, body: { caseId: string; caseVersion: number }, key: string) {
    return this.pick('create', body, key);
  }
  get(_t: string, id: string) {
    return this.pick('getPreparation', id);
  }
  async pdf(_t: string, id: string) {
    this.calls.push({ op: 'pdf', args: [id] });
    return this.pdfAnswer;
  }
}

export const oidc: OidcClient = {
  authorizeUrl: () => '',
  exchangeCode: async () => {
    throw new Error('unused');
  },
  refresh: async () => {
    throw new Error('unused');
  },
  verifyAccessToken: async (token) => {
    if (!token.startsWith('access-')) throw new Error('bad token');
    return { userId: 'user-1', roles: ['TAX_USER'] };
  },
  register: async () => ({ status: 202, body: {} }),
  verifyEmail: async () => ({ status: 204, body: undefined }),
  requestPasswordReset: async () => ({ status: 202, body: {} }),
  confirmPasswordReset: async () => ({ status: 204, body: undefined }),
};
export const unusedFiling = {} as FilingClient;
export const unusedDocs = {} as DocumentClient;

export const CASE = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
export const PREP = '8b1d2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';
export const OTHER_CASE = '11111111-2222-4333-8444-555555555555';
export const base = `/api/v1/cases/${CASE}`;
export const CSRF = 'csrf-token-for-tests';

export const caseBody = (over: Record<string, unknown> = {}) => ({
  id: CASE,
  taxYear: 2026,
  currency: 'EUR',
  status: 'in_progress',
  version: 7,
  ...over,
});

export const label = (bg: string, en: string) => ({ bg, en });

/** A computation shaped like tax-engine's: an employment income, one relief, the tax steps. */
export function computation(over: Record<string, unknown> = {}) {
  return {
    incomes: [
      { id: 'inc-1', category: 'EMPLOYMENT', refs: ['item:doc-1'] },
      { id: 'inc-2', category: 'EMPLOYMENT', refs: ['item:doc-2'] },
      { id: 'inc-3', category: 'RENT', refs: ['answer:R3'] },
    ],
    reliefs: [{ key: 'children' }],
    tax: { result: '-412.50', discount: { eligible: false, amount: '0.00' } },
    steps: [
      {
        id: 'income.inc-1',
        label: label('Трудов доход', 'Employment income'),
        value: '18000.00',
        refs: ['item:doc-1'],
      },
      {
        id: 'income.inc-2',
        label: label('Трудов доход', 'Employment income'),
        value: '6000.00',
        refs: ['item:doc-2'],
      },
      { id: 'income.inc-3', label: label('Наем', 'Rent'), value: '1234.50', refs: ['answer:R3'] },
      {
        id: 'base.total',
        label: label('Обща основа', 'Total base'),
        value: '25234.50',
        refs: ['income:inc-1'],
      },
      {
        id: 'relief.children',
        label: label('Деца', 'Children'),
        value: '1000.00',
        refs: ['answer:S3'],
      },
      { id: 'tax.due', label: label('Данък', 'Tax due'), value: '2423.45', refs: ['income:inc-1'] },
      {
        id: 'credit.cashless',
        label: label('Кредит', 'Credit'),
        value: '10.00',
        refs: ['answer:L8'],
      },
      {
        id: 'tax.result',
        label: label('Резултат', 'Result'),
        value: '-412.50',
        refs: ['income:inc-1'],
      },
    ],
    issues: [],
    verify: [],
    ...over,
  };
}

export const warn = (code: string, refs: string[] = []) => ({
  severity: 'WARNING',
  code,
  refs,
  text: label(`Внимание ${code}`, `Warning ${code}`),
});
export const error = (code: string, refs: string[] = []) => ({
  severity: 'ERROR',
  code,
  refs,
  text: label(`Грешка ${code}`, `Error ${code}`),
});

export interface Harness {
  app: FastifyInstance;
  filing: FakeFiling;
  submission: FakeSubmission;
  log: Call[];
  lines: string[];
  headers: Record<string, string>;
  cookie: string;
}

/** The app with fake services, one shared call log and a captured log stream. */
export async function makeHarness(userId = 'user-1'): Promise<Harness> {
  const lines: string[] = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  const config = loadConfig({ LOG_LEVEL: 'info' });
  const clock = 1_800_000_000_000;
  const store = new MemorySessionStore(() => clock);
  await store.set(
    {
      id: 'sess-1',
      userId,
      roles: ['TAX_USER'],
      accessToken: 'access-session',
      refreshToken: 'r',
      accessExpiresAt: clock + 600_000,
      csrfToken: CSRF,
      createdAt: clock,
      lastSeenAt: clock,
    },
    1800,
  );
  const log: Call[] = [];
  const filing = new FakeFiling(log);
  const submission = new FakeSubmission(log);
  filing.by.getCase = { status: 200, body: caseBody() };
  filing.by.computation = {
    status: 200,
    body: {
      caseVersion: 7,
      rulePackVersion: '1.0.0',
      computedAt: '2026-12-09T10:00:00Z',
      computation: computation(),
    },
  };
  filing.by.missing = { status: 200, body: { case: caseBody(), currency: 'EUR', missing: [] } };
  // filing-service answers a transition with the case itself (filing.yaml); the BFF also accepts `{ case }`
  filing.by.transition = { status: 200, body: caseBody({ status: 'ready_for_review' }) };
  submission.by.list = { status: 200, body: { preparations: [] } };
  const app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    finish: {
      finish: new FinishService(filing, submission),
      prepare: new PrepareService(filing, submission),
      home: new HomeService(filing),
      approval: new ApprovalService(filing),
    },
    logStream,
    now: () => clock,
  });
  const cookie = `${sessionCookieName(config)}=sess-1`;
  const headers = { cookie, 'x-csrf-token': CSRF };
  return { app, filing, submission, log, lines, headers, cookie };
}

import { Writable } from 'node:stream';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ObligationsClient, PackAddress } from '../src/clients/obligations.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { ObligationsRequest } from '../src/schemas/obligations.js';
import { ObligationsService } from '../src/services/obligations.js';
import { MemorySessionStore } from '../src/session.js';
import type { FilingClient, UpstreamResponse } from '../src/upstream.js';
import { OpenApiContract } from './contract/openapi.js';
import { CSRF, oidc, unusedDocs } from './finishHarness.js';

const text = (bg: string, en: string) => ({ bg, en });

const QUESTIONS = {
  taxYear: 2026,
  packVersion: '2026.2.0',
  currency: 'EUR',
  languages: ['bg', 'en'],
  questions: [
    {
      key: 'uninsured',
      type: 'yes_no',
      text: text('Имаше ли месец без здравно осигуряване?', 'Was there a month without insurance?'),
      help: null,
      options: [],
      askWhen: [],
      optional: false,
      amounts: [],
    },
  ],
};

const DATE = {
  ruleKey: 'annual_personal_return',
  title: text('Годишна данъчна декларация', 'Annual tax return'),
  period: '2026',
  due: '2027-05-01',
  effectiveDue: '2027-05-04',
  passed: false,
  optional: false,
};

const RESULT = {
  taxYear: 2026,
  packVersion: '2026.2.0',
  currency: 'EUR',
  asOf: '2027-01-10',
  annualReturn: { status: 'required', text: text('Трябва да подадете.', 'You must file.') },
  obligations: [
    {
      key: 'annual_return',
      code: 'A1',
      title: DATE.title,
      actions: ['file', 'pay'],
      authority: 'nra',
      recurrence: 'year',
      optional: false,
      reasons: [{ text: text('Причина.', 'A reason.'), questions: ['work'] }],
      next: DATE,
      dates: [DATE],
      needsDate: null,
      legalRef: 'ЗДДФЛ чл. 50',
      note: null,
      documents: [{ docType: 'sb_45_1', title: text('Бележка', 'Statement'), known: true }],
      amounts: [],
      penalty: null,
      support: { level: 'partly', note: null },
      verify: false,
    },
  ],
  undecided: [{ key: 'gift_tax', title: text('Данък', 'Tax'), missing: ['gift'] }],
  hints: [{ key: 'pension_not_taxed', text: text('Съвет.', 'A hint.') }],
};

const BODY: ObligationsRequest = {
  asOf: '2027-01-10',
  answers: { resident: 'yes', work: ['employed'], activity_from: '2026-03-17', rent: [] },
};

class FakeEngine implements ObligationsClient {
  calls: { token: string; pack: PackAddress; body?: ObligationsRequest }[] = [];
  reply: UpstreamResponse | 'throw' = { status: 200, body: RESULT };

  questions(token: string, pack: PackAddress) {
    this.calls.push({ token, pack });
    return this.answer();
  }

  obligations(token: string, pack: PackAddress, body: ObligationsRequest) {
    this.calls.push({ token, pack, body });
    return this.answer();
  }

  private answer(): Promise<UpstreamResponse> {
    if (this.reply === 'throw') return Promise.reject(new Error('connect ECONNREFUSED'));
    return Promise.resolve(this.reply);
  }
}

const NOW = 1_800_000_000_000;
const BASE = '/api/v1/jurisdictions/BG/2026';
const contract = new OpenApiContract('bff.yaml');
const QUESTIONS_PATH = '/api/v1/jurisdictions/{country}/{year}/obligation-questions';
const OBLIGATIONS_PATH = '/api/v1/jurisdictions/{country}/{year}/obligations';

let app: FastifyInstance;
let engine: FakeEngine;
let headers: Record<string, string>;
let lines: string[];

beforeEach(async () => {
  engine = new FakeEngine();
  lines = [];
  const config = loadConfig({ LOG_LEVEL: 'debug' });
  const store = new MemorySessionStore(() => NOW);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: 'access-session',
      refreshToken: 'r',
      accessExpiresAt: NOW + 600_000,
      csrfToken: CSRF,
      createdAt: NOW,
      lastSeenAt: NOW,
    },
    1800,
  );
  app = await buildApp({
    config,
    store,
    oidc,
    filing: {} as unknown as FilingClient,
    documents: unusedDocs,
    obligations: new ObligationsService(engine),
    logStream: new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString('utf8'));
        done();
      },
    }),
    now: () => NOW,
  });
  headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
});

afterEach(async () => {
  await app.close();
});

const problemOf = (res: LightMyRequestResponse) => res.json<{ code: string; errors?: unknown }>();

const questions = (url = `${BASE}/obligation-questions`, h = headers) =>
  app.inject({ method: 'GET', url, headers: h });
const obligations = (payload: object = BODY, url = `${BASE}/obligations`, h = headers) =>
  app.inject({ method: 'POST', url, headers: h, payload });

describe('GET /api/v1/jurisdictions/:country/:year/obligation-questions (TX20)', () => {
  it("passes the pack's questions on, asked with the caller's own token", async () => {
    engine.reply = { status: 200, body: QUESTIONS };
    const res = await questions();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(QUESTIONS);
    expect(engine.calls).toEqual([
      { token: 'access-session', pack: { country: 'BG', year: 2026 } },
    ]);
    contract.check('get', QUESTIONS_PATH, res);
  });

  it('needs a session, and a country and year that are one', async () => {
    const anonymous = await questions(undefined, {});
    expect(anonymous.statusCode).toBe(401);
    contract.check('get', QUESTIONS_PATH, anonymous);
    for (const at of ['bg/2026', 'BG/20x6', 'BGR/2026']) {
      const res = await questions(`/api/v1/jurisdictions/${at}/obligation-questions`);
      expect(res.statusCode).toBe(404);
      expect(problemOf(res).code).toBe('jurisdiction_not_found');
    }
    expect(engine.calls).toHaveLength(0);
  });

  it.each(['not_found', 'obligations_not_defined', 'tax_year_not_supported'])(
    'keeps the engine 404 %s (the flag is off, or the year has none)',
    async (code) => {
      engine.reply = { status: 404, body: { code } };
      const res = await questions();
      expect(res.statusCode).toBe(404);
      expect(problemOf(res).code).toBe(code);
      contract.check('get', QUESTIONS_PATH, res);
    },
  );
});

describe('POST /api/v1/jurisdictions/:country/:year/obligations (TX20)', () => {
  it('passes the answers and the result on unchanged and lets nothing be cached', async () => {
    const res = await obligations();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(RESULT);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(engine.calls).toEqual([
      { token: 'access-session', pack: { country: 'BG', year: 2026 }, body: BODY },
    ]);
    contract.check('post', OBLIGATIONS_PATH, res);
  });

  it('needs a session and, with a cookie, the CSRF token', async () => {
    expect((await obligations(BODY, undefined, {})).statusCode).toBe(401);
    const forged = await obligations(BODY, undefined, { cookie: headers['cookie'] ?? '' });
    expect(forged.statusCode).toBe(403);
    expect(problemOf(forged).code).toBe('csrf_token_invalid');
    contract.check('post', OBLIGATIONS_PATH, forged);
    expect(engine.calls).toHaveLength(0);
  });

  it.each([
    ['no date', { answers: {} }],
    ['a date that is not one', { asOf: '10.01.2027', answers: {} }],
    ['no answers', { asOf: '2027-01-10' }],
    ['a number as an answer', { asOf: '2027-01-10', answers: { work: 5 } }],
    ['a key that is no question', { asOf: '2027-01-10', answers: { 'Not a key': 'yes' } }],
    ['an unknown field', { ...BODY, email: 'x' }],
  ])('refuses %s without asking the engine', async (_what, payload) => {
    const res = await obligations(payload);
    expect(res.statusCode).toBe(400);
    expect(problemOf(res).code).toBe('validation_failed');
    contract.check('post', OBLIGATIONS_PATH, res);
    expect(engine.calls).toHaveLength(0);
  });

  it('relays which question the engine refused, never a value', async () => {
    const errors = [{ field: 'activity_from', code: 'not_a_date' }];
    engine.reply = {
      status: 400,
      body: { code: 'validation_failed', detail: '2026-03-17 is odd', errors },
    };
    const res = await obligations();
    expect(res.statusCode).toBe(400);
    expect(problemOf(res).errors).toEqual(errors);
    expect(res.body).not.toContain('2026-03-17');
  });

  it('says that the engine cannot be reached, with a problem and no detail', async () => {
    engine.reply = 'throw';
    const res = await obligations();
    expect(res.statusCode).toBe(502);
    expect(problemOf(res).code).toBe('upstream_error');
    contract.check('post', OBLIGATIONS_PATH, res);
  });

  it('writes no answer to the log, whether the call works or fails', async () => {
    await obligations();
    engine.reply = 'throw';
    await obligations();
    await obligations({ ...BODY, asOf: 'broken' });
    const log = lines.join('');
    expect(log).toContain('/obligations');
    for (const secret of ['2026-03-17', 'employed', 'activity_from', 'resident']) {
      expect(log).not.toContain(secret);
    }
  });
});

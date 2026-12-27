import { Writable } from 'node:stream';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AdvanceTaxClient } from '../src/clients/advanceTax.js';
import type { PackAddress } from '../src/clients/obligations.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { AdvanceTaxRequest } from '../src/schemas/advanceTax.js';
import { AdvanceTaxService } from '../src/services/advanceTax.js';
import { MemorySessionStore } from '../src/session.js';
import type { FilingClient, UpstreamResponse } from '../src/upstream.js';
import { OpenApiContract } from './contract/openapi.js';
import { CSRF, oidc, unusedDocs } from './finishHarness.js';

const text = (bg: string, en: string) => ({ bg, en });

const DUE = {
  ruleKey: 'advance_tax_quarterly',
  title: text('Авансов данък', 'Advance tax'),
  period: '2026-Q1',
  due: '2026-04-30',
  effectiveDue: '2026-04-30',
  legalRef: 'ЗДДФЛ чл. 67',
};
const PACK = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.5.0',
  packChecksum: 'c'.repeat(64),
};

const LAYOUT = {
  ...PACK,
  kinds: [
    {
      code: '306',
      name: text('Свободна професия', 'Liberal profession'),
      group: 'business',
      groupName: text('Дейност', 'Work'),
      expensePercent: '25',
      legalRef: 'ЗДДФЛ чл. 29',
    },
  ],
  quarters: [
    { quarter: 1, period: '2026-Q1', due: DUE },
    { quarter: 4, period: '2026-Q4', due: null },
  ],
  noAdvance: text('За четвъртото не се внася.', 'None for the fourth.'),
};

const SUMS = {
  income: '1234.56',
  expenses: '308.64',
  taxable: '925.92',
  contributions: '100.00',
  base: '825.92',
  tax: '82.59',
  withheld: '0.00',
  paid: '0.00',
};

const RESULT = {
  ...PACK,
  blocked: false,
  form: {
    code: '4001',
    name: text('Декларация', 'Declaration'),
    legalRef: 'ЗДДФЛ чл. 55',
    fileAvailable: false,
    fileNote: text('Няма файл.', 'No file.'),
    filingNote: text('Електронно.', 'Electronically.'),
  },
  quarters: [
    {
      quarter: 1,
      period: '2026-Q1',
      status: 'OWED',
      explanation: text('Дължи се.', 'Owed.'),
      lines: [],
      groups: [],
      sums: SUMS,
      yearToDate: SUMS,
      toPay: '82.59',
      overpaid: '0.00',
      due: DUE,
      cells: [],
    },
  ],
  findings: [],
  verify: [{ key: 'rounding', text: text('Закръгляне.', 'Rounding.') }],
  notChecked: [],
};

const BODY: AdvanceTaxRequest = {
  quarters: [
    {
      quarter: 1,
      contributions: '100.00',
      paid: '0.00',
      incomes: [
        { kind: '306', amount: '1234.56', payerWithholds: false, withheld: null, ref: 'q1-1' },
      ],
    },
  ],
};

class FakeEngine implements AdvanceTaxClient {
  calls: { token: string; pack: PackAddress; body?: AdvanceTaxRequest }[] = [];
  reply: UpstreamResponse | 'throw' = { status: 200, body: RESULT };

  layout(token: string, pack: PackAddress) {
    this.calls.push({ token, pack });
    return this.answer();
  }

  compute(token: string, pack: PackAddress, body: AdvanceTaxRequest) {
    this.calls.push({ token, pack, body });
    return this.answer();
  }

  private answer(): Promise<UpstreamResponse> {
    if (this.reply === 'throw') return Promise.reject(new Error('connect ECONNREFUSED'));
    return Promise.resolve(this.reply);
  }
}

const NOW = 1_800_000_000_000;
const BASE = '/api/v1/jurisdictions/BG/2026/advance-tax';
const contract = new OpenApiContract('bff.yaml');
const COMPUTE_PATH = '/api/v1/jurisdictions/{country}/{year}/advance-tax';
const LAYOUT_PATH = `${COMPUTE_PATH}/layout`;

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
    advanceTax: new AdvanceTaxService(engine),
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

const codeOf = (res: LightMyRequestResponse) => res.json<{ code: string }>().code;
const layout = (url = `${BASE}/layout`, h = headers) =>
  app.inject({ method: 'GET', url, headers: h });
const compute = (payload: object = BODY, url = BASE, h = headers) =>
  app.inject({ method: 'POST', url, headers: h, payload });

/** A request with one income, one of its fields changed. */
const income = (over: object) => ({
  quarters: [{ quarter: 1, incomes: [{ kind: '306', amount: '1.00', ...over }] }],
});

describe('GET /api/v1/jurisdictions/:country/:year/advance-tax/layout (TX23)', () => {
  it("passes the pack's kinds and quarters on, asked with the caller's own token", async () => {
    engine.reply = { status: 200, body: LAYOUT };
    const res = await layout();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(LAYOUT);
    expect(engine.calls).toEqual([
      { token: 'access-session', pack: { country: 'BG', year: 2026 } },
    ]);
    contract.check('get', LAYOUT_PATH, res);
  });

  it('needs a session, and a country and year that are one', async () => {
    const anonymous = await layout(undefined, {});
    expect(anonymous.statusCode).toBe(401);
    contract.check('get', LAYOUT_PATH, anonymous);
    const res = await layout('/api/v1/jurisdictions/bg/2026/advance-tax/layout');
    expect(res.statusCode).toBe(404);
    expect(codeOf(res)).toBe('jurisdiction_not_found');
    expect(engine.calls).toHaveLength(0);
  });

  it.each(['not_found', 'advance_tax_not_defined', 'tax_year_not_supported'])(
    'keeps the engine 404 %s (the flag is off, or the year has none)',
    async (code) => {
      engine.reply = { status: 404, body: { code } };
      const res = await layout();
      expect(res.statusCode).toBe(404);
      expect(codeOf(res)).toBe(code);
      contract.check('get', LAYOUT_PATH, res);
    },
  );
});

describe('POST /api/v1/jurisdictions/:country/:year/advance-tax (TX23)', () => {
  it('passes the amounts and the result on unchanged and lets nothing be cached', async () => {
    const res = await compute();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(RESULT);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(engine.calls).toEqual([
      { token: 'access-session', pack: { country: 'BG', year: 2026 }, body: BODY },
    ]);
    contract.check('post', COMPUTE_PATH, res);
  });

  it('sends an earlier quarter without its incomes as it is: they are not known, not none', async () => {
    const body = { quarters: [{ quarter: 1, paid: '50.00' }, ...BODY.quarters.slice(1)] };
    await compute(body);
    expect(engine.calls[0]?.body).toEqual(body);
  });

  it('needs a session and, with a cookie, the CSRF token', async () => {
    expect((await compute(BODY, undefined, {})).statusCode).toBe(401);
    const forged = await compute(BODY, undefined, { cookie: headers['cookie'] ?? '' });
    expect(forged.statusCode).toBe(403);
    expect(codeOf(forged)).toBe('csrf_token_invalid');
    contract.check('post', COMPUTE_PATH, forged);
    expect(engine.calls).toHaveLength(0);
  });

  it.each([
    ['no quarter', { quarters: [] }],
    ['a fifth quarter', { quarters: [{ quarter: 5 }] }],
    ['an amount as a number', income({ amount: 10 })],
    ['an amount below zero', income({ amount: '-1.00' })],
    ['three decimals', income({ amount: '1.005' })],
    ['an unknown field', income({ payerName: 'x' })],
    ['a name beside the quarters', { ...BODY, email: 'x' }],
  ])('refuses %s without asking the engine', async (_what, payload) => {
    const res = await compute(payload);
    expect(res.statusCode).toBe(400);
    expect(codeOf(res)).toBe('validation_failed');
    contract.check('post', COMPUTE_PATH, res);
    expect(engine.calls).toHaveLength(0);
  });

  it("relays the engine's refusal by its code, never a value", async () => {
    engine.reply = {
      status: 400,
      body: { code: 'advance_tax_kind_unknown', detail: 'the amount 1234.56 is odd' },
    };
    const res = await compute();
    expect(res.statusCode).toBe(400);
    expect(codeOf(res)).toBe('advance_tax_kind_unknown');
    expect(res.body).not.toContain('1234.56');
  });

  it('says that the engine cannot be reached, with a problem and no detail', async () => {
    engine.reply = 'throw';
    const res = await compute();
    expect(res.statusCode).toBe(502);
    expect(codeOf(res)).toBe('upstream_error');
    contract.check('post', COMPUTE_PATH, res);
  });

  it('writes no amount to the log, whether the call works or fails', async () => {
    await compute();
    engine.reply = 'throw';
    await compute();
    await compute({ quarters: [{ quarter: 9, contributions: '777.77' }] });
    const log = lines.join('');
    expect(log).toContain('/advance-tax');
    for (const secret of ['1234.56', '82.59', '777.77', 'contributions', 'incomes']) {
      expect(log).not.toContain(secret);
    }
  });
});

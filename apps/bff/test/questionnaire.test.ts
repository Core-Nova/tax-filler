// AF57: the questionnaire of a firm's private client. Her portal routes (her own token, her firm case) and the firm's
// read under her firm grant (token exchange only), with fake services checked against their contracts (hops) and the
// answers against bff-firm.yaml.
import { Writable } from 'node:stream';
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import type { PortalAccessChanged } from '../src/models/portal.js';
import type { QuestionnaireProgress, QuestionnaireReview } from '../src/models/questionnaire.js';
import { QuestionnaireService, type GrantExchange } from '../src/services/questionnaire.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { OpenApiContract } from './contract/openapi.js';
import { contractFile } from './contract/serviceContract.js';
import { example } from './contract/consumer/example.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  KEY,
  MEMBER,
  OTHER_FIRM,
  START,
  cookie,
  firmApp,
  jwt,
  memberToken,
  page,
  type FirmApp,
} from './firmHarness.js';

const HER = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e';
const OTHER_CLIENT = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const CASE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const GRANT = '8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f1a';
const OLD_GRANT = '9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b';
const ACCESS = '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f';
const CONTACT = '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a';
/** A made-up answer: it must never reach a log line. */
const SECRET_ANSWER = '98765.43';

const herToken = jwt({ sub: HER, ws: FIRM, ws_roles: ['contact'] });
const actingToken = jwt({ sub: HER, act: { sub: MEMBER } });
const write = { cookie, 'x-csrf-token': CSRF };
const bffFirm = new OpenApiContract('bff-firm.yaml');

const access = (over: Partial<PortalAccessChanged> = {}): PortalAccessChanged => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: ACCESS,
  clientId: CLIENT,
  contactId: CONTACT,
  accountId: HER,
  active: true,
  rights: ['upload'],
  entityIds: [],
  ...over,
});

const firmCase = (over: Record<string, unknown> = {}) => ({
  id: CASE,
  taxYear: 2026,
  country: 'BG',
  currency: 'EUR',
  status: 'in_progress',
  version: 3,
  firmId: FIRM,
  firmClientId: CLIENT,
  ...over,
});

const PROGRESS = {
  blocks: [
    { key: 'situation', title: { bg: 'Положение', en: 'Situation' }, state: 'done' },
    { key: 'income', title: { bg: 'Доходи', en: 'Income' }, state: 'current' },
  ],
  answered: 2,
  total: 5,
  complete: false,
  submittedAt: null,
  locked: false,
  lockReason: null,
};

const PACK = {
  taxYear: 2026,
  version: '2026.0.24',
  packChecksum: 'a'.repeat(64),
  currency: 'EUR',
  blocks: [
    { key: 'situation', title: { bg: 'Положение', en: 'Situation' } },
    { key: 'income', title: { bg: 'Доходи', en: 'Income' } },
  ],
  questions: [
    {
      key: 'S1',
      block: 'situation',
      type: 'SINGLE',
      text: { bg: 'Работиш ли?', en: 'Do you work?' },
      options: [
        { value: 'employed', label: { bg: 'Да', en: 'Yes' } },
        { value: 'none', label: { bg: 'Не', en: 'No' } },
      ],
    },
    { key: 'E1', block: 'income', type: 'MONEY', text: { bg: 'Заплата', en: 'Salary' } },
    { key: 'E2', block: 'income', type: 'MONEY', text: { bg: 'Друго', en: 'Other' } },
  ],
  outcomes: [],
};

const exampleOf = (file: string, schema: string) =>
  example(contractFile(file), { $ref: `#/components/schemas/${schema}` }, 'minimal') as Record<
    string,
    unknown
  >;
const filingExample = (schema: string) => exampleOf('filing.yaml', schema);

const problemOf = (status: number, code: string, extra: Record<string, unknown> = {}) => ({
  status,
  body: { type: `https://example.test/${code}`, title: 'Refused', status, code, ...extra },
});

interface ProblemBody {
  code?: string;
  reason?: string;
}
const codeOf = (res: LightMyRequestResponse) => res.json<ProblemBody>().code;

class FakeExchange implements GrantExchange {
  calls: { token: string; grantId: string }[] = [];
  answer: UpstreamResponse = { status: 200, body: { access_token: actingToken } };
  exchange(subjectToken: string, grantId: string): Promise<UpstreamResponse> {
    this.calls.push({ token: subjectToken, grantId });
    return Promise.resolve(this.answer);
  }
}

let ctx: FirmApp;
let exchange: FakeExchange;
let flag: boolean;
let lines: string[];
afterEach(async () => {
  await ctx.app.close();
});

/** A BFF with the questionnaire; her portal access to CLIENT is known. */
async function build(token = herToken, on = true) {
  exchange = new FakeExchange();
  flag = on;
  lines = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  ctx = await firmApp(token, 2000, undefined, (upstream) => ({
    config: loadConfig({ LOG_LEVEL: 'info' }),
    logStream,
    questionnaire: new QuestionnaireService(upstream, exchange, {
      enabled: () => Promise.resolve(flag),
      now: () => START,
    }),
  }));
  await ctx.portalAccess.apply(access());
  ctx.upstream.answers['identity POST /v1/delegations/firm'] = {
    status: 201,
    body: grantOf(GRANT),
  };
}

const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const tokensTo = (service: string) =>
  ctx.upstream.seen.filter((s) => s.service === service).map((s) => s.token);

const postStart = (payload: object, headers: Record<string, string> = write) =>
  ctx.app.inject({ method: 'POST', url: '/api/portal/v1/return/start', headers, payload });

const putAnswer = (headers: Record<string, string> = { ...write, 'if-match': '"3"' }) =>
  ctx.app.inject({
    method: 'PUT',
    url: '/api/portal/v1/return/answers/E1?year=2026',
    headers,
    payload: { value: SECRET_ANSWER },
  });

const postSubmit = (headers: Record<string, string> = write) =>
  ctx.app.inject({ method: 'POST', url: '/api/portal/v1/return/submit', headers });

function withHerCase(over: Record<string, unknown> = {}) {
  ctx.upstream.answers['filing GET /v1/cases'] = { status: 200, body: [firmCase(over)] };
}

describe('portal questionnaire: flag and who may (AF57)', () => {
  it('flag off: every route is 404 and no service is asked', async () => {
    await build(herToken, false);
    const reads = ['progress', 'review', 'interview'].map((r) => get(`/api/portal/v1/return/${r}`));
    for (const res of await Promise.all(reads)) expect(res.statusCode).toBe(404);
    expect((await postStart({ year: 2026 })).statusCode).toBe(404);
    expect((await putAnswer()).statusCode).toBe(404);
    expect((await postSubmit()).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('a client group that is not hers is 404; a firm member never reaches the portal routes', async () => {
    await build();
    const other = await get(`/api/portal/v1/return/progress?client=${OTHER_CLIENT}`);
    expect(other.statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
    await ctx.app.close();
    await build(memberToken);
    expect((await get('/api/portal/v1/return/progress')).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('a portal contact of another firm is refused before any service is asked', async () => {
    await build(jwt({ sub: HER, ws: OTHER_FIRM, ws_roles: ['contact'] }));
    const read = await get('/api/portal/v1/return/progress');
    expect([403, 404]).toContain(read.statusCode);
    const started = await postStart({ year: 2026, country: 'BG' });
    expect([403, 404]).toContain(started.statusCode);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('another contact of the firm sees only her own cases: filing answers for her token', async () => {
    await build(jwt({ sub: MEMBER, ws: FIRM, ws_roles: ['contact'] }));
    await ctx.portalAccess.apply(access({ accountId: MEMBER }));
    ctx.upstream.answers['filing GET /v1/cases'] = { status: 200, body: [] };
    const res = await get('/api/portal/v1/return/progress');
    expect(res.statusCode).toBe(404);
    expect(codeOf(res)).toBe('questionnaire_not_started');
    bffFirm.check('get', '/api/portal/v1/return/progress', res);
  });

  it('every write needs the CSRF token on a cookie session', async () => {
    await build();
    withHerCase();
    const noToken = { cookie };
    expect((await postStart({ year: 2026 }, noToken)).statusCode).toBe(403);
    expect((await putAnswer({ ...noToken, 'if-match': '"3"' })).statusCode).toBe(403);
    expect((await postSubmit(noToken)).statusCode).toBe(403);
    expect(ctx.upstream.seen).toEqual([]);
  });
});

describe('portal questionnaire: start (AF57)', () => {
  it('gives the firm her grant for the year first, with her own token and the scopes the firm needs', async () => {
    await build();
    ctx.upstream.answers['filing POST /v1/cases/firm-client'] = { status: 201, body: firmCase() };
    expect((await postStart({ year: 2026, country: 'BG' })).statusCode).toBe(201);
    const [grant, open] = ctx.upstream.seen;
    expect(grant?.call.path).toBe('/v1/delegations/firm');
    expect(grant?.token).toBe(herToken);
    expect(grant?.call.body).toEqual({
      firmId: FIRM,
      taxYear: 2026,
      country: 'BG',
      scopes: ['case:read', 'documents:read', 'filing:prepare'],
    });
    expect(open?.call.path).toBe('/v1/cases/firm-client');
  });

  it('a grant identity refuses (403 not_a_contact) is 404 and no case is opened', async () => {
    await build();
    ctx.upstream.answers['identity POST /v1/delegations/firm'] = problemOf(403, 'not_a_contact');
    const res = await postStart({ year: 2026, country: 'BG' });
    expect([res.statusCode, codeOf(res)]).toEqual([404, 'not_found']);
    bffFirm.check('post', '/api/portal/v1/return/start', res);
    expect(tokensTo('filing')).toEqual([]);
  });

  it('opens her case with her own token for the firm of her token and her client group (201)', async () => {
    await build();
    ctx.upstream.answers['filing POST /v1/cases/firm-client'] = { status: 201, body: firmCase() };
    const res = await postStart({ year: 2026, country: 'bg' });
    expect(res.statusCode).toBe(201);
    bffFirm.check('post', '/api/portal/v1/return/start', res);
    const call = ctx.upstream.seen.find((s) => s.call.path === '/v1/cases/firm-client');
    expect(call?.token).toBe(herToken);
    expect(call?.call.body).toEqual({
      taxYear: 2026,
      country: 'BG',
      firmId: FIRM,
      clientId: CLIENT,
    });
  });

  it('without a country takes the registry default; the registry down is 503 engine_unavailable', async () => {
    await build();
    ctx.upstream.answers['taxengine GET /v1/jurisdictions'] = {
      status: 200,
      body: { jurisdictions: [], default: { country: 'BG', taxYear: 2026 } },
    };
    ctx.upstream.answers['filing POST /v1/cases/firm-client'] = { status: 201, body: firmCase() };
    expect((await postStart({ year: 2026 })).statusCode).toBe(201);
    expect(ctx.upstream.seen.at(-1)?.call.body).toMatchObject({ country: 'BG' });
    ctx.upstream.answers['taxengine GET /v1/jurisdictions'] = 'throw';
    const down = await postStart({ year: 2026 });
    expect(down.statusCode).toBe(503);
    expect(codeOf(down)).toBe('engine_unavailable');
  });

  it('a second start continues with the existing case (409 case_exists is 200 with it)', async () => {
    await build();
    ctx.upstream.answers['filing POST /v1/cases/firm-client'] = problemOf(409, 'case_exists', {
      caseId: CASE,
    });
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}`] = { status: 200, body: firmCase() };
    const res = await postStart({ year: 2026, country: 'BG' });
    expect(res.statusCode).toBe(200);
    expect(res.json<{ id: string }>().id).toBe(CASE);
    bffFirm.check('post', '/api/portal/v1/return/start', res);
  });

  it('passes on grant_required (409) and keys_unavailable (503); a bad body is 400 before any call', async () => {
    await build();
    ctx.upstream.answers['filing POST /v1/cases/firm-client'] = problemOf(409, 'grant_required');
    const grant = await postStart({ year: 2026, country: 'BG' });
    expect([grant.statusCode, codeOf(grant)]).toEqual([409, 'grant_required']);
    bffFirm.check('post', '/api/portal/v1/return/start', grant);
    ctx.upstream.answers['filing POST /v1/cases/firm-client'] = problemOf(503, 'keys_unavailable');
    const keys = await postStart({ year: 2026, country: 'BG' });
    expect([keys.statusCode, codeOf(keys)]).toEqual([503, 'keys_unavailable']);
    bffFirm.check('post', '/api/portal/v1/return/start', keys);
    const calls = ctx.upstream.seen.length;
    for (const bad of [{}, { year: 1999 }, { year: 2026, country: 'BGR' }, { year: 2026, x: 1 }]) {
      expect((await postStart(bad)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(calls);
  });
});

describe('portal questionnaire: progress and interview (AF57)', () => {
  it('progress: her newest firm case, abandoned and other firms left out; not started is 404', async () => {
    await build();
    ctx.upstream.answers['filing GET /v1/cases'] = {
      status: 200,
      body: [
        firmCase({ id: OLD_GRANT, taxYear: 2027, status: 'abandoned' }),
        firmCase({ id: GRANT, taxYear: 2027, firmId: OTHER_FIRM }),
        firmCase(),
      ],
    };
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/progress`] = {
      status: 200,
      body: PROGRESS,
    };
    const res = await get('/api/portal/v1/return/progress');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json<QuestionnaireProgress>()).toMatchObject({
      caseId: CASE,
      taxYear: 2026,
      version: 3,
      answered: 2,
    });
    bffFirm.check('get', '/api/portal/v1/return/progress', res);
    expect(tokensTo('filing').every((t) => t === herToken)).toBe(true);
    const none = await get('/api/portal/v1/return/progress?year=2025');
    expect(codeOf(none)).toBe('questionnaire_not_started');
  });

  it('progress shows the lock and its reason once the return went to her for approval', async () => {
    await build();
    withHerCase({ status: 'awaiting_client_approval' });
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/progress`] = {
      status: 200,
      body: { ...PROGRESS, locked: true, lockReason: 'sent_for_approval' },
    };
    const res = await get('/api/portal/v1/return/progress');
    expect(res.json<QuestionnaireProgress>()).toMatchObject({
      locked: true,
      lockReason: 'sent_for_approval',
    });
    bffFirm.check('get', '/api/portal/v1/return/progress', res);
  });

  it('interview: the self-filing interview of her case, Back with `at`, a bad key dropped', async () => {
    await build();
    withHerCase();
    const body = filingExample('InterviewResponse');
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/interview`] = { status: 200, body };
    const res = await get('/api/portal/v1/return/interview?at=S2');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(body);
    expect(ctx.upstream.pathOf('filing', `/v1/cases/${CASE}/interview`)).toBe(
      `/v1/cases/${CASE}/interview?at=S2`,
    );
    await get('/api/portal/v1/return/interview?at=..%2Fx');
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/cases/${CASE}/interview`);
  });
});

describe('portal questionnaire: answers, review and submit (AF57)', () => {
  it('saves an answer with If-Match; the lock reaches her with its reason; nothing of it is logged', async () => {
    await build();
    withHerCase();
    const body = filingExample('InterviewResponse');
    ctx.upstream.answers[`filing PUT /v1/cases/${CASE}/answers/E1`] = { status: 200, body };
    const saved = await putAnswer();
    expect(saved.statusCode).toBe(200);
    const call = ctx.upstream.seen.at(-1);
    expect(call?.call.headers).toEqual({ 'if-match': '"3"' });
    expect(call?.call.body).toEqual({ value: SECRET_ANSWER });
    ctx.upstream.answers[`filing PUT /v1/cases/${CASE}/answers/E1`] = problemOf(
      409,
      'answers_locked',
      { reason: 'sent_for_approval' },
    );
    const locked = await putAnswer();
    expect(locked.statusCode).toBe(409);
    expect(locked.json<ProblemBody>()).toMatchObject({
      code: 'answers_locked',
      reason: 'sent_for_approval',
    });
    bffFirm.check('put', '/api/portal/v1/return/answers/{key}', locked);
    ctx.upstream.answers[`filing PUT /v1/cases/${CASE}/answers/E1`] = problemOf(
      403,
      'owner_in_person_required',
    );
    const refused = await putAnswer();
    expect([refused.statusCode, codeOf(refused)]).toEqual([403, 'owner_in_person_required']);
    ctx.upstream.answers[`filing PUT /v1/cases/${CASE}/answers/E1`] = 'throw';
    expect((await putAnswer()).statusCode).toBe(502);
    expect((await putAnswer({ ...write, 'if-match': 'x' })).statusCode).toBe(400);
    expect(lines.join('')).not.toContain(SECRET_ANSWER);
  });

  it('review: her answers by section with the pack texts; without the pack, untitled', async () => {
    await build();
    withHerCase();
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/progress`] = {
      status: 200,
      body: PROGRESS,
    };
    ctx.upstream.answers[`filing GET /v1/cases/${CASE}/answers`] = {
      status: 200,
      body: { case: firmCase(), answers: { S1: 'employed', E1: SECRET_ANSWER, GONE: 'x' } },
    };
    ctx.upstream.answers['taxengine GET /v1/BG/2026/questions'] = { status: 200, body: PACK };
    const res = await get('/api/portal/v1/return/review');
    expect(res.statusCode).toBe(200);
    bffFirm.check('get', '/api/portal/v1/return/review', res);
    const review = res.json<QuestionnaireReview>();
    expect(review.currency).toBe('EUR');
    expect(review.sections.map((s) => s.key)).toEqual(['situation', 'income']);
    expect(review.sections[0]?.answers).toEqual([
      {
        key: 'S1',
        type: 'SINGLE',
        text: { bg: 'Работиш ли?', en: 'Do you work?' },
        value: 'employed',
        choices: [{ bg: 'Да', en: 'Yes' }],
      },
    ]);
    expect(review.sections[1]?.answers.map((a) => a.key)).toEqual(['E1']);
    ctx.upstream.answers['taxengine GET /v1/BG/2026/questions'] = 'throw';
    const plain = await get('/api/portal/v1/return/review');
    expect(plain.statusCode).toBe(200);
    expect(plain.json<QuestionnaireReview>().sections[0]).toMatchObject({
      key: 'answers',
      title: null,
    });
    bffFirm.check('get', '/api/portal/v1/return/review', plain);
    expect(lines.join('')).not.toContain(SECRET_ANSWER);
  });

  it('submit: 204; case_not_complete and answers_locked passed on with their members', async () => {
    await build();
    withHerCase();
    ctx.upstream.answers[`filing POST /v1/cases/${CASE}/submit`] = { status: 204, body: undefined };
    const sent = await postSubmit();
    expect(sent.statusCode).toBe(204);
    bffFirm.check('post', '/api/portal/v1/return/submit', sent);
    ctx.upstream.answers[`filing POST /v1/cases/${CASE}/submit`] = problemOf(
      409,
      'case_not_complete',
    );
    const open = await postSubmit();
    expect([open.statusCode, codeOf(open)]).toEqual([409, 'case_not_complete']);
    ctx.upstream.answers[`filing POST /v1/cases/${CASE}/submit`] = problemOf(
      409,
      'answers_locked',
      { reason: 'approved' },
    );
    const locked = await postSubmit();
    expect(locked.json<ProblemBody>()).toMatchObject({
      code: 'answers_locked',
      reason: 'approved',
    });
    bffFirm.check('post', '/api/portal/v1/return/submit', locked);
  });
});

/** One identity grant as `GET /v1/delegations` lists it in `held`. */
const grantOf = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  clientUserId: HER,
  accountantUserId: MEMBER,
  granteeKind: 'firm',
  firmId: FIRM,
  scopes: ['case:read'],
  taxYears: [2026],
  countries: ['BG'],
  expiresAt: '2027-12-31T22:00:00Z',
  status: 'active',
  createdAt: '2026-12-01T09:00:00Z',
  revokedAt: null,
  ...extra,
});

/** The firm's side: practice (client, portal accesses), identity (held grants), then filing with the acting token. */
function firmWorld(over: { grants?: unknown[]; accesses?: unknown[] } = {}) {
  ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = {
    status: 200,
    body: { ...exampleOf('practice.yaml', 'ClientGroup'), id: CLIENT, firmId: FIRM },
  };
  const portalAccess = exampleOf('practice.yaml', 'PortalAccess');
  ctx.upstream.answers['practice GET /v1/portal-access'] = {
    status: 200,
    body: page(
      over.accesses ?? [
        {
          ...portalAccess,
          id: ACCESS,
          firmId: FIRM,
          data: { clientId: CLIENT, contactId: CONTACT, accountId: HER, rights: [] },
        },
      ],
    ),
  };
  ctx.upstream.answers['identity GET /v1/delegations'] = {
    status: 200,
    body: { given: [], held: over.grants ?? [grantOf(GRANT)], invitations: [] },
  };
  ctx.upstream.answers['filing GET /v1/cases'] = { status: 200, body: [firmCase()] };
  ctx.upstream.answers[`filing GET /v1/cases/${CASE}/progress`] = { status: 200, body: PROGRESS };
  ctx.upstream.answers[`filing GET /v1/cases/${CASE}/answers`] = {
    status: 200,
    body: { case: firmCase(), answers: { S1: 'employed', E1: SECRET_ANSWER } },
  };
  ctx.upstream.answers['taxengine GET /v1/BG/2026/questions'] = { status: 200, body: PACK };
}

const FIRM_URL = `/api/firm/v1/clients/${CLIENT}/questionnaire`;

/** The ways the firm has no live grant to read under: each must be 404 questionnaire_not_found. */
const NO_GRANT_WORLDS: (() => void)[] = [
  () => {
    firmWorld({ accesses: [] });
  },
  () => {
    firmWorld({
      grants: [
        grantOf(GRANT, { firmId: OTHER_FIRM }),
        grantOf(OLD_GRANT, { expiresAt: '2026-12-01T00:00:00Z' }),
        grantOf(KEY, { status: 'revoked' }),
        grantOf(CASE, { granteeKind: 'accountant', firmId: null }),
      ],
    });
  },
  () => {
    firmWorld();
    exchange.answer = { status: 400, body: { error: 'invalid_grant' } };
  },
];

describe('firm client page: the questionnaire (AF57)', () => {
  it('reads her case only with the token exchanged under her firm grant', async () => {
    await build(memberToken);
    firmWorld();
    const res = await get(FIRM_URL);
    expect(res.statusCode).toBe(200);
    bffFirm.check('get', '/api/firm/v1/clients/{id}/questionnaire', res);
    expect(res.json<QuestionnaireReview>().progress.caseId).toBe(CASE);
    expect(exchange.calls).toEqual([{ token: memberToken, grantId: GRANT }]);
    expect(tokensTo('filing').length).toBeGreaterThan(0);
    expect(tokensTo('filing').every((t) => t === actingToken)).toBe(true);
    expect(tokensTo('practice').every((t) => t === memberToken)).toBe(true);
    expect(ctx.upstream.pathOf('practice', '/v1/portal-access')).toBe(
      `/v1/portal-access?client=${CLIENT}&limit=100`,
    );
    expect(lines.join('')).not.toContain(SECRET_ANSWER);
  });

  it('a member without the client gets practice refusal; nothing else is asked', async () => {
    await build(memberToken);
    firmWorld();
    ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = problemOf(404, 'not_found');
    const res = await get(FIRM_URL);
    expect(res.statusCode).toBe(404);
    expect(exchange.calls).toEqual([]);
    expect(tokensTo('filing')).toEqual([]);
    expect(tokensTo('identity')).toEqual([]);
  });

  it('no portal account, no live grant of this firm, or a refused exchange: 404 questionnaire_not_found', async () => {
    await build(memberToken);
    for (const setup of NO_GRANT_WORLDS) {
      ctx.upstream.answers = {};
      setup();
      const res = await get(FIRM_URL);
      expect(res.statusCode).toBe(404);
      expect(codeOf(res)).toBe('questionnaire_not_found');
      bffFirm.check('get', '/api/firm/v1/clients/{id}/questionnaire', res);
    }
    expect(tokensTo('filing')).toEqual([]);
  });

  it('identity down at the exchange is 502; the answers stay out of the log', async () => {
    await build(memberToken);
    firmWorld();
    exchange.answer = { status: 503, body: undefined };
    const res = await get(FIRM_URL);
    expect(res.statusCode).toBe(502);
    expect(tokensTo('filing')).toEqual([]);
    expect(lines.join('')).not.toContain(SECRET_ANSWER);
  });

  it('flag off is 404; a contact token never reaches the firm route', async () => {
    await build(memberToken, false);
    firmWorld();
    expect((await get(FIRM_URL)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
    await ctx.app.close();
    await build(herToken);
    expect((await get(FIRM_URL)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });
});

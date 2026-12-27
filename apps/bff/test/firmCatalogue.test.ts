import { afterEach, describe, expect, it } from 'vitest';
import { OpenApiContract } from './contract/openapi.js';
import {
  CLIENT,
  CSRF,
  JOB,
  KEY,
  cookie,
  envelope,
  firmApp,
  memberToken,
  type FirmApp,
} from './firmHarness.js';

/** The parts of the answers the tests read. */
interface Answer {
  code: string;
  status: { label: string };
  partial?: string[];
  currency: string | null;
  services: unknown;
  templates: { status: string };
  deadlineTitles: unknown;
  items: { status: { label: string }; actions: { label: string }[] }[];
  conditional: {
    notApplicable: boolean;
    title: { en: string };
    conditions: { title: { en: string } | null }[];
  }[];
}

const contract = new OpenApiContract('bff-firm.yaml');
let ctx: FirmApp;
afterEach(async () => {
  await ctx.app.close();
});

const write = { cookie, 'x-csrf-token': CSRF };
const ENTITY = '7d2c4c1e-1111-4a4a-9b9b-000000000011';
const TEMPLATE = '7d2c4c1e-1111-4a4a-9b9b-000000000012';
const SERVICE = '7d2c4c1e-1111-4a4a-9b9b-000000000013';
const text = (bg: string, en: string) => ({ bg, en });
const DECISIONS = '/api/firm/v1/deadlines/decisions';
const decide = (payload: object) =>
  ctx.app.inject({ method: 'PUT', url: DECISIONS, headers: write, payload });

const service = {
  key: 'vat_monthly',
  name: text('Месечно ДДС', 'Monthly VAT'),
  group: 'vat',
  description: text('Дневници и декларация', 'Ledgers and return'),
  buyers: ['company'],
  recurrence: 'monthly',
  stepCount: 1,
  documentCount: 1,
  verify: true,
  firmService: { id: SERVICE, status: 'live' },
};
const detail = {
  service,
  steps: [text('Проверка на фактурите', 'Check the invoices')],
  documents: [{ type: 'bank_statement', name: text('Извлечение', 'Statement'), kind: 'other' }],
  deadlines: ['vat_return_monthly', 'not_in_a_pack'],
  dueRule: 'vat_return_monthly',
  dueDays: 14,
  preparedBy: 'accountant',
  review: 'second_person',
  clientApproves: true,
  records: ['jobs'],
};
const calendar = {
  taxYear: 2026,
  currency: 'EUR',
  packVersion: '2026.3.0',
  packChecksum: 'x',
  nonWorkingDaysApplied: false,
  deadlines: [
    {
      ruleKey: 'vat_return_monthly',
      title: text('Справка-декларация по ЗДДС', 'VAT return'),
      serviceKeys: ['vat_monthly'],
      entityKinds: ['company'],
      period: '2026-03',
      due: '2026-04-14',
      legalRef: 'ЗДДС чл. 125',
      penalty: null,
      verify: false,
    },
  ],
  obligations: [],
  penalties: [],
  facts: [
    {
      key: 'dividend_decided',
      type: 'boolean',
      title: text('Взето решение за дивидент', 'Dividend decided'),
      perPeriod: true,
    },
  ],
};
const refusal = (status: number, code: string) => ({
  status,
  body: { type: 'x', title: 'Refused', status, code },
});
const off = refusal(404, 'not_found').body;

const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const post = (url: string, payload?: unknown, headers: Record<string, string> = {}) =>
  ctx.app.inject({
    method: 'POST',
    url,
    headers: { ...write, ...headers },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });

describe('ready-made services (TX16)', () => {
  it('passes the catalogue on with its filters and the member token', async () => {
    ctx = await firmApp();
    const body = {
      country: 'BG',
      version: 1,
      verify: true,
      groups: [{ key: 'vat', name: text('ДДС', 'VAT'), count: 1 }],
      items: [service],
    };
    ctx.upstream.answers['practice GET /v1/service-catalogue'] = { status: 200, body };
    const res = await get('/api/firm/v1/service-catalogue?group=vat&q=vat&other=1');
    contract.check('get', '/api/firm/v1/service-catalogue', res);
    expect(res.json<Answer>()).toEqual(body);
    const seen = ctx.upstream.seen.at(-1);
    expect(seen?.token).toBe(memberToken);
    expect(seen?.call.path).toBe('/v1/service-catalogue?group=vat&q=vat');
    expect((await get('/api/firm/v1/service-catalogue?group=Bad%20one')).statusCode).toBe(400);
  });

  it('names the deadline rules of a service; a rule no pack holds has no title', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['practice GET /v1/service-catalogue/vat_monthly'] = {
      status: 200,
      body: detail,
    };
    ctx.upstream.answers['taxengine GET /v1/BG/2026/deadlines'] = { status: 200, body: calendar };
    const res = await get('/api/firm/v1/service-catalogue/vat_monthly');
    contract.check('get', '/api/firm/v1/service-catalogue/{key}', res);
    expect(res.json<Answer>().deadlineTitles).toEqual([
      { ruleKey: 'vat_return_monthly', title: text('Справка-декларация по ЗДДС', 'VAT return') },
      { ruleKey: 'not_in_a_pack', title: null },
    ]);
    expect(res.json<Answer>()).not.toHaveProperty('partial');
  });

  it('shows a service without the names when tax-engine is away, and passes a 404 of the service on', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['practice GET /v1/service-catalogue/vat_monthly'] = {
      status: 200,
      body: detail,
    };
    ctx.upstream.answers['taxengine GET /v1/BG/2026/deadlines'] = 'throw';
    const res = await get('/api/firm/v1/service-catalogue/vat_monthly');
    contract.check('get', '/api/firm/v1/service-catalogue/{key}', res);
    expect(res.json<Answer>().partial).toEqual(['deadlineTitles']);
    ctx.upstream.answers['practice GET /v1/service-catalogue/other'] = { status: 404, body: off };
    expect((await get('/api/firm/v1/service-catalogue/other')).statusCode).toBe(404);
  });

  it('passes the suggestions of a client on', async () => {
    ctx = await firmApp();
    const body = {
      clientId: CLIENT,
      items: [
        {
          serviceKey: 'vat_monthly',
          name: service.name,
          group: 'vat',
          recurrence: 'monthly',
          entityId: ENTITY,
          reason: text('Регистрирано по ДДС', 'Registered for VAT'),
        },
      ],
      missingFacts: [{ entityId: ENTITY, fact: 'employees' }],
    };
    ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}/service-suggestions`] = {
      status: 200,
      body,
    };
    const res = await get(`/api/firm/v1/clients/${CLIENT}/service-suggestions`);
    contract.check('get', '/api/firm/v1/clients/{id}/service-suggestions', res);
    expect(res.json<Answer>()).toEqual(body);
    expect((await get('/api/firm/v1/clients/nope/service-suggestions')).statusCode).toBe(404);
  });
});

const seeded = { created: [{ id: SERVICE, key: 'vat_monthly' }], skipped: ['payroll'] };
const CHOSEN = { keys: ['vat_monthly', 'payroll'], language: 'en' };

function add(body: unknown = CHOSEN) {
  return post('/api/firm/v1/service-catalogue/add', body);
}

describe('adding chosen services in both places (TX16)', () => {
  it('makes the services, then the job templates, and says what each step made', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['practice POST /v1/services/seed'] = { status: 201, body: seeded };
    ctx.upstream.answers['work POST /v1/job-templates/seed'] = {
      status: 201,
      body: {
        created: [{ id: TEMPLATE, serviceKey: 'vat_monthly', name: 'Monthly VAT' }],
        skipped: ['payroll'],
        ruleFallbacks: [
          { serviceKey: 'vat_monthly', dueRule: 'vat_return_monthly', dueDaysAfterPeriod: 14 },
        ],
      },
    };
    const res = await add();
    contract.check('post', '/api/firm/v1/service-catalogue/add', res);
    expect(res.json<Answer>()).toEqual({
      services: seeded,
      templates: { status: 'done', created: 1, skipped: 1, ruleFallbacks: ['vat_monthly'] },
    });
    expect(ctx.upstream.seen.map((s) => `${s.service} ${s.call.path}`)).toEqual([
      'practice /v1/services/seed',
      'work /v1/job-templates/seed',
    ]);
    for (const seen of ctx.upstream.seen) {
      expect(seen.call.body).toEqual({ keys: ['vat_monthly', 'payroll'], language: 'en' });
    }
  });

  it.each([
    ['throw' as const, 'upstream_unavailable'],
    [refusal(503, 'engine_unavailable'), 'engine_unavailable'],
    [refusal(403, 'permission_missing'), 'permission_missing'],
  ])(
    'tells that the services are there and the templates are not, and can be repeated: %j',
    async (answer, code) => {
      ctx = await firmApp();
      ctx.upstream.answers['practice POST /v1/services/seed'] = { status: 201, body: seeded };
      ctx.upstream.answers['work POST /v1/job-templates/seed'] = answer;
      const res = await add();
      contract.check('post', '/api/firm/v1/service-catalogue/add', res);
      expect(res.json<Answer>().services).toEqual(seeded);
      expect(res.json<Answer>().templates).toMatchObject({ status: 'failed', code, created: 0 });
      ctx.upstream.answers['practice POST /v1/services/seed'] = {
        status: 201,
        body: { created: [], skipped: ['vat_monthly', 'payroll'] },
      };
      ctx.upstream.answers['work POST /v1/job-templates/seed'] = {
        status: 201,
        body: { created: [], skipped: [], ruleFallbacks: [] },
      };
      expect((await add()).json<Answer>().templates.status).toBe('done');
    },
  );

  it('says the templates are off when work-service does not offer them', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['practice POST /v1/services/seed'] = { status: 201, body: seeded };
    ctx.upstream.answers['work POST /v1/job-templates/seed'] = { status: 404, body: off };
    expect((await add()).json<Answer>().templates.status).toBe('off');
  });

  it('stops at a refusal of the first step', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['practice POST /v1/services/seed'] = {
      status: 403,
      body: { type: 'x', title: 'No', status: 403, code: 'permission_missing' },
    };
    const res = await add();
    expect(res.statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(1);
  });

  it('refuses bad keys and a write without the CSRF token before any call', async () => {
    ctx = await firmApp();
    expect((await add({ keys: [] })).statusCode).toBe(400);
    expect((await add({ keys: ['Not a key'] })).statusCode).toBe(400);
    expect((await add({ keys: ['payroll'], price: '10.00' })).statusCode).toBe(400);
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/service-catalogue/add',
      headers: { cookie },
      payload: { keys: ['payroll'] },
    });
    expect(res.statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

describe('one-off work and the document list (TX16)', () => {
  const start = { clientId: CLIENT, entityId: ENTITY, date: '2026-12-09', sendRequest: true };
  const url = `/api/firm/v1/job-templates/${TEMPLATE}/start`;

  it('starts work with the idempotency key and passes a refusal on', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`work POST /v1/job-templates/${TEMPLATE}/start`] = {
      status: 201,
      body: { jobId: JOB, due: '2026-12-23', dueSource: 'days' },
    };
    const res = await post(url, start, { 'idempotency-key': KEY });
    contract.check('post', '/api/firm/v1/job-templates/{id}/start', res);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      body: start,
      headers: { 'idempotency-key': KEY },
    });
    ctx.upstream.answers[`work POST /v1/job-templates/${TEMPLATE}/start`] = {
      status: 409,
      body: { type: 'x', title: 'Conflict', status: 409, code: 'template_paused' },
    };
    const refused = await post(url, start, { 'idempotency-key': KEY });
    expect(refused.statusCode).toBe(409);
    expect(refused.json<Answer>().code).toBe('template_paused');
  });

  it('needs a key, a day and nothing it does not know', async () => {
    ctx = await firmApp();
    const key = { 'idempotency-key': KEY };
    expect((await post(url, start)).statusCode).toBe(400);
    expect((await post(url, { ...start, date: 'today' }, key)).statusCode).toBe(400);
    expect((await post(url, { ...start, fee: '1.00' }, key)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('sends the document list of a job, with or without a day', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`work POST /v1/jobs/${JOB}/document-request`] = {
      status: 201,
      body: envelope('request', 'sent', {
        data: { clientId: CLIENT, items: [{ title: 'Bank statement' }] },
      }),
    };
    const path = `/api/firm/v1/jobs/${JOB}/document-request`;
    const res = await post(path, { due: '2026-12-15' });
    contract.check('post', '/api/firm/v1/jobs/{id}/document-request', res);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({ due: '2026-12-15' });
    expect((await post(path)).statusCode).toBe(201);
    expect((await post(path, { due: 'soon' })).statusCode).toBe(400);
  });
});

describe('deadlines of a year with those a person decides on (TX15)', () => {
  const made = {
    year: 2026,
    created: 4,
    existing: 1,
    conditional: [
      {
        entityId: ENTITY,
        clientId: CLIENT,
        ruleKey: 'vat_return_monthly',
        conditions: [
          { fact: 'dividend_decided', op: 'eq', value: 'true' },
          { fact: 'unknown_fact', op: 'gt', value: '25000.00' },
        ],
        optional: false,
        once: false,
        periods: [{ period: '2026-03', due: '2026-04-14' }],
        notApplicable: true,
      },
    ],
  };

  it('names each rule and what its conditions ask', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work POST /v1/deadlines/generate'] = { status: 200, body: made };
    ctx.upstream.answers['taxengine GET /v1/BG/2026/deadlines'] = { status: 200, body: calendar };
    const res = await post('/api/firm/v1/deadlines/generate?year=2026');
    contract.check('post', '/api/firm/v1/deadlines/generate', res);
    expect(ctx.upstream.pathOf('work', '/v1/deadlines')).toBe('/v1/deadlines/generate?year=2026');
    const entry = res.json<Answer>().conditional[0];
    expect(res.json<Answer>().currency).toBe('EUR');
    expect(entry?.title.en).toBe('VAT return');
    expect(entry?.conditions[0]).toMatchObject({
      type: 'boolean',
      perPeriod: true,
      title: { en: 'Dividend decided' },
    });
    expect(entry?.conditions[1]).toMatchObject({ type: null, title: null });
    expect(entry?.notApplicable).toBe(true);
  });

  it('keeps that a deadline does not apply, and refuses a body with anything missing', async () => {
    ctx = await firmApp();
    const body = {
      entityId: ENTITY,
      ruleKey: 'vat_return_monthly',
      year: 2026,
      notApplicable: true,
    };
    ctx.upstream.answers['work PUT /v1/deadlines/decisions'] = { status: 204, body: undefined };
    const res = await decide(body);
    expect(res.statusCode).toBe(204);
    contract.check('put', DECISIONS, res);
    ctx.upstream.answers['work PUT /v1/deadlines/decisions'] = { status: 404, body: off };
    expect((await decide(body)).statusCode).toBe(404);
    expect((await decide({ ...body, year: undefined })).statusCode).toBe(400);
  });

  it('gives the result without names when tax-engine is away; a refusal of work-service goes back', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work POST /v1/deadlines/generate'] = {
      status: 200,
      body: { year: 2026, created: 0, existing: 0, conditional: made.conditional },
    };
    ctx.upstream.answers['taxengine GET /v1/BG/2026/deadlines'] = 'throw';
    const res = await post('/api/firm/v1/deadlines/generate?year=2026');
    contract.check('post', '/api/firm/v1/deadlines/generate', res);
    expect(res.json<Answer>()).toMatchObject({ partial: ['titles'], currency: null });
    ctx.upstream.answers['work POST /v1/deadlines/generate'] = { status: 404, body: off };
    expect((await post('/api/firm/v1/deadlines/generate?year=2026')).statusCode).toBe(404);
    expect((await post('/api/firm/v1/deadlines/generate')).statusCode).toBe(400);
  });
});

describe('registrations and certificates (TX19)', () => {
  const registration = envelope('registration', 'filed', {
    data: { kind: 'manager_change', clientId: CLIENT, entityId: ENTITY },
    actions: [
      { key: 'instruct', kind: 'transition', to: 'instructions', input: ['instructionsDue'] },
    ],
  });

  it('are records of work-service with labels and the kind filter', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/registrations'] = {
      status: 200,
      body: { items: [registration], nextCursor: null },
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/registrations?kind=manager_change&client=${CLIENT}`,
      headers: { cookie, 'accept-language': 'en' },
    });
    contract.check('get', '/api/firm/v1/{records}', res);
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(
      `/v1/registrations?client=${CLIENT}&kind=manager_change`,
    );
    const item = res.json<Answer>().items[0];
    expect(item?.status.label).toBe('Filed');
    expect(item?.actions[0]?.label).toBe('Instructions received');
  });

  it('passes the kinds on as they are', async () => {
    ctx = await firmApp();
    const body = {
      country: 'BG',
      version: 1,
      verify: true,
      types: [
        {
          key: 'manager_change',
          group: 'registration',
          name: text('Смяна на управител', 'Change of manager'),
          authority: 'registry_agency',
          form: 'А4',
          serviceKey: 'commercial_register_change',
          newEntity: false,
          event: text('Дата на решението', 'Date of the decision'),
          term: { days: 7, verify: true },
          fee: {
            paper: { amount: '10.00', currency: 'EUR' },
            electronic: { amount: '5.00', currency: 'EUR' },
            verify: true,
          },
          checks: [],
          documents: [{ name: text('Протокол', 'Minutes'), notarised: true, optional: false }],
          followUps: [
            {
              key: 'bank',
              name: text('Нови данни в банката', 'New data at the bank'),
              serviceKey: 'x',
            },
          ],
        },
      ],
    };
    ctx.upstream.answers['work GET /v1/registration-types'] = { status: 200, body };
    const res = await get('/api/firm/v1/registration-types');
    contract.check('get', '/api/firm/v1/registration-types', res);
    expect(res.json<Answer>()).toEqual(body);
  });

  it('makes the chosen follow-up jobs and labels the registration', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`work POST /v1/registrations/${JOB}/follow-ups`] = {
      status: 200,
      body: { ...registration, status: { key: 'entered', tone: 'success' } },
    };
    const url = `/api/firm/v1/registrations/${JOB}/follow-ups`;
    const res = await post(url, { keys: ['bank'] }, { 'accept-language': 'bg' });
    contract.check('post', '/api/firm/v1/registrations/{id}/follow-ups', res);
    expect(res.json<Answer>().status.label).toBe('Вписано или издадено');
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({ keys: ['bank'] });
    expect((await post(url, { keys: [] })).statusCode).toBe(400);
    ctx.upstream.answers[`work POST /v1/registrations/${JOB}/follow-ups`] = {
      status: 409,
      body: { type: 'x', title: 'Conflict', status: 409, code: 'not_entered' },
    };
    expect((await post(url)).json<Answer>().code).toBe('not_entered');
  });
});

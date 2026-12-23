import { afterEach, describe, expect, it } from 'vitest';
import { penaltyView } from '../src/services/penalties.js';
import { CSRF, JOB, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const send = (method: 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: write, ...(payload ? { payload } : {}) });

const preferences = {
  locale: 'bg',
  timeZone: 'Europe/Sofia',
  quietHours: { enabled: true, start: '22:00', end: '07:00' },
  notifications: [
    {
      eventKey: 'conversation.mention',
      audience: 'member',
      label: 'Споменаване',
      locked: false,
      channels: [{ channel: 'email', enabled: true, default: true }],
    },
  ],
};

describe('notification settings of the signed-in person (AF19, AF20)', () => {
  it('reads and changes the preferences with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['notification GET /v1/notifications/preferences'] = {
      status: 200,
      body: preferences,
    };
    const res = await get('/api/firm/v1/notifications/preferences');
    expect(res.json()).toEqual(preferences);
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'notification', token: memberToken });

    const change = {
      quietHours: { enabled: false },
      settings: [{ eventKey: 'conversation.mention', channel: 'email', enabled: false }],
    };
    const put = await send('PUT', '/api/firm/v1/notifications/preferences', change);
    expect(put.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      path: '/v1/notifications/preferences',
      body: change,
    });
  });

  it('refuses a malformed change and relays a locked key unchanged', async () => {
    ctx = await firmApp();
    const bad = [
      { quietHours: { enabled: true, start: '25:99' } },
      { settings: [{ eventKey: 'a', channel: 'email' }] },
      { locale: 'de' },
      { extra: 1 },
    ];
    for (const body of bad) {
      expect((await send('PUT', '/api/firm/v1/notifications/preferences', body)).statusCode).toBe(
        400,
      );
    }
    const locked = { type: 'x', title: 'Locked', status: 400, code: 'locked_setting' };
    ctx.upstream.answers['notification PUT /v1/notifications/preferences'] = {
      status: 400,
      body: locked,
    };
    const res = await send('PUT', '/api/firm/v1/notifications/preferences', {
      settings: [{ eventKey: 'security.login', channel: 'email', enabled: false }],
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('locked_setting');
  });

  it('lists, registers and removes devices', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['notification GET /v1/notifications/devices'] = {
      status: 200,
      body: { devices: [] },
    };
    expect((await get('/api/firm/v1/notifications/devices')).json()).toEqual({ devices: [] });
    const device = { token: 'ExponentPushToken[abc]', platform: 'android' };
    expect((await send('POST', '/api/firm/v1/notifications/devices', device)).statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({ method: 'POST', body: device });
    expect(
      (await send('POST', '/api/firm/v1/notifications/devices', { ...device, platform: 'tv' }))
        .statusCode,
    ).toBe(400);
    ctx.upstream.answers[`notification DELETE /v1/notifications/devices/${JOB}`] = {
      status: 204,
      body: undefined,
    };
    expect((await send('DELETE', `/api/firm/v1/notifications/devices/${JOB}`)).statusCode).toBe(
      204,
    );
    expect((await send('DELETE', '/api/firm/v1/notifications/devices/nope')).statusCode).toBe(404);
  });

  it('reads the inbox with a limit and marks a notice read', async () => {
    ctx = await firmApp();
    const res = await get('/api/firm/v1/notifications/inbox?limit=20&evil=1');
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.path).toBe('/v1/notifications/inbox?limit=20');
    expect((await get('/api/firm/v1/notifications/inbox?limit=500')).statusCode).toBe(400);
    ctx.upstream.answers[`notification POST /v1/notifications/inbox/${JOB}/read`] = {
      status: 204,
      body: undefined,
    };
    expect((await send('POST', `/api/firm/v1/notifications/inbox/${JOB}/read`)).statusCode).toBe(
      204,
    );
  });
});

/** One notice of the member's inbox, with or without its audience. */
const inboxItem = (id: string, audience?: 'team' | 'clients') => ({
  id,
  eventKey: 'work.job.assigned',
  title: 'T',
  body: 'B',
  path: `/firm/jobs/${JOB}`,
  createdAt: '2026-12-09T08:30:00Z',
  ...(audience ? { audience } : {}),
});

describe('the notice audience of the Updates tabs (AF45)', () => {
  it('passes the inbox through with each notice audience, path and no extra field added', async () => {
    ctx = await firmApp();
    const inbox = {
      items: [
        inboxItem(JOB, 'team'),
        inboxItem('00000000-0000-4000-8000-000000000001', 'clients'),
        inboxItem('00000000-0000-4000-8000-000000000002'),
      ],
    };
    ctx.upstream.answers['notification GET /v1/notifications/inbox'] = { status: 200, body: inbox };
    const res = await get('/api/firm/v1/notifications/inbox');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(inbox);
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'notification', token: memberToken });
  });
});

describe('the firm access log (AF28)', () => {
  it('reads one page from audit-service with the cursor and limit', async () => {
    ctx = await firmApp();
    const page = { items: [], nextCursor: null };
    ctx.upstream.answers['audit GET /v1/audit/firm'] = { status: 200, body: page };
    const res = await get('/api/firm/v1/access-log?limit=50&cursor=abc&evil=1');
    expect(res.json()).toEqual(page);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'audit',
      token: memberToken,
      call: { path: '/v1/audit/firm?cursor=abc&limit=50' },
    });
  });

  it('AF04: passes the member, action, result and time filters on, and refuses bad ones', async () => {
    ctx = await firmApp();
    const page = { items: [], nextCursor: null };
    ctx.upstream.answers['audit GET /v1/audit/firm'] = { status: 200, body: page };
    const member = '3f2b8c1e-5d4a-4b7e-9a10-0c1d2e3f4a5b';
    const from = '2026-11-30T22:00:00.000Z';
    const to = '2026-12-02T22:00:00.000Z';
    const res = await get(
      `/api/firm/v1/access-log?actorId=${member}&permission=job.read&result=deny&from=${from}&to=${to}&limit=50`,
    );
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.path).toBe(
      `/v1/audit/firm?actorId=${member}&permission=job.read&result=deny&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&limit=50`,
    );
    expect((await get('/api/firm/v1/access-log?result=maybe')).statusCode).toBe(400);
    expect((await get('/api/firm/v1/access-log?from=2026-12-01')).statusCode).toBe(400);
  });

  it('relays the refusal of a member who is not a partner', async () => {
    ctx = await firmApp();
    const denied = { type: 'x', title: 'No', status: 403, code: 'permission_missing' };
    ctx.upstream.answers['audit GET /v1/audit/firm'] = { status: 403, body: denied };
    const res = await get('/api/firm/v1/access-log');
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('permission_missing');
    expect((await get('/api/firm/v1/access-log?limit=0')).statusCode).toBe(400);
  });
});

const pack = {
  taxYear: 2026,
  currency: 'EUR',
  deadlines: [
    {
      ruleKey: 'vat_return',
      title: { bg: 'ДДС декларация', en: 'VAT return' },
      period: '2026-11',
      due: '2026-12-14',
      legalRef: 'ЗДДС',
      penalty: 'late_vat',
      verify: true,
    },
    {
      ruleKey: 'annual',
      title: { bg: 'Годишна', en: 'Annual' },
      period: '2026',
      due: '2027-03-31',
      penalty: null,
    },
  ],
  penalties: [
    {
      key: 'late_vat',
      legalRef: 'ЗДДС чл. 180',
      min: null,
      max: '500.00',
      repeatMax: null,
      verify: true,
    },
  ],
};

describe('the penalty view (AF42)', () => {
  it('joins each deadline to its fine and keeps unknown amounts null', () => {
    const view = penaltyView(pack);
    expect(view.taxYear).toBe(2026);
    expect(view.rules).toHaveLength(2);
    expect(view.rules[0]?.penalty).toEqual({
      key: 'late_vat',
      legalRef: 'ЗДДС чл. 180',
      min: null,
      max: '500.00',
      repeatMax: null,
      verify: true,
    });
    expect(view.rules[1]?.penalty).toBeNull();
    expect(view.rules[1]?.verify).toBe(true);
  });

  it('is empty for an answer that is no rule pack', () => {
    expect(penaltyView('nope')).toEqual({ taxYear: null, currency: null, rules: [] });
  });

  it('passes a rule title as the pack wrote it, in any of its languages (CY19 LocalText)', () => {
    const deadline = {
      ruleKey: 'xt_return',
      period: 'year',
      due: '2027-03-31',
      legalRef: null,
      verify: true,
    };
    const view = penaltyView({
      taxYear: 2026,
      currency: 'XTS',
      deadlines: [
        {
          ...deadline,
          title: { qaa: '[[Annual return]]', en: 'Annual return', English: 'dropped', n: 1 },
        },
        { ...deadline, ruleKey: 'untitled', title: { en: 3 } },
      ],
    });
    expect(view.rules[0]?.title).toEqual({ qaa: '[[Annual return]]', en: 'Annual return' });
    expect(view.rules[1]?.title).toBeNull();
  });

  it('serves the view for a year, defaulting to the current one', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['taxengine GET /v1/BG/2026/deadlines'] = { status: 200, body: pack };
    const res = await get('/api/firm/v1/penalties');
    expect(res.statusCode).toBe(200);
    expect(res.json().rules).toHaveLength(2);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'taxengine',
      call: { path: '/v1/BG/2026/deadlines' },
    });
    await get('/api/firm/v1/penalties?year=2025');
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/BG/2025/deadlines');
    await get('/api/firm/v1/penalties?year=2026&country=xt');
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/XT/2026/deadlines');
    expect((await get('/api/firm/v1/penalties?country=BGR')).statusCode).toBe(400);
  });

  it('relays a year without a pack and refuses a bad year', async () => {
    ctx = await firmApp();
    const missing = { type: 'x', title: 'No', status: 404, code: 'tax_year_not_supported' };
    ctx.upstream.answers['taxengine GET /v1/BG/2019/deadlines'] = { status: 404, body: missing };
    const res = await get('/api/firm/v1/penalties?year=2019');
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('tax_year_not_supported');
    expect((await get('/api/firm/v1/penalties?year=abc')).statusCode).toBe(400);
  });
});

describe('the deadline risk list (AF42)', () => {
  it('keeps the interest basis of a fine and nothing when the pack has none', () => {
    const view = penaltyView({
      ...pack,
      penalties: [
        {
          key: 'late_vat',
          legalRef: 'ЗДДС',
          max: '5112.92',
          interest: 'ДОПК чл. 175',
          verify: true,
        },
      ],
    });
    expect(view.rules[0]?.penalty?.interest).toBe('ДОПК чл. 175');
    expect(penaltyView(pack).rules[0]?.penalty).not.toHaveProperty('interest');
  });

  it('passes sort=-risk on to work-service with the other filters and carries the risk data back', async () => {
    ctx = await firmApp();
    const item = {
      id: '11111111-1111-4111-8111-111111111111',
      type: 'deadline',
      version: 1,
      data: {
        ruleKey: 'vat',
        due: '2026-12-14',
        penaltyMax: '5112.92',
        penaltyCurrency: 'EUR',
        riskScore: '1704.31',
      },
    };
    ctx.upstream.answers['work GET /v1/deadlines'] = {
      status: 200,
      body: { items: [item], nextCursor: null },
    };
    const res = await get('/api/firm/v1/deadlines?status=upcoming&sort=-risk&limit=20');
    expect(res.statusCode).toBe(200);
    expect(res.json().items[0].data.riskScore).toBe('1704.31');
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(
      '/v1/deadlines?status=upcoming&sort=-risk&limit=20',
    );
  });
});

const automation = (id: string, status: string, data: object) => ({
  id,
  type: 'automation',
  version: 1,
  status: { key: status, tone: 'info' },
  data,
  actions: [],
});
const automationPage = {
  items: [
    automation('00000000-0000-4000-8000-00000000a001', 'on', {
      name: 'Documents in',
      trigger: { event: 'request.completed' },
      action: { command: 'notify.requested', params: {} },
    }),
    automation('00000000-0000-4000-8000-00000000a002', 'off', {
      name: 'Reminder',
      trigger: { event: 'job.status_changed', afterDays: 3 },
      action: { command: 'notify.requested' },
    }),
    automation('00000000-0000-4000-8000-00000000a003', 'on', { name: 'Broken' }),
  ],
  nextCursor: null,
};

const workKinds = {
  kinds: [
    {
      type: 'job',
      initialStatus: 'waiting',
      statuses: [
        { key: 'waiting', tone: 'warning', terminal: false },
        { key: 'filed', tone: 'success', terminal: false },
        { key: 'invoiced', tone: 'success', terminal: true },
      ],
      transitions: [
        { key: 'file', from: ['waiting'], to: 'filed', permission: 'job.file', input: [] },
        {
          key: 'invoice',
          from: ['filed'],
          to: 'invoiced',
          permission: 'job.file',
          input: [],
          automatic: 'billing.firm_invoice.issued.v1',
        },
      ],
    },
    {
      type: 'task',
      initialStatus: 'open',
      statuses: [{ key: 'open', tone: 'neutral', terminal: true }],
      transitions: [],
    },
  ],
};

const billingKinds = {
  kinds: [
    {
      type: 'invoice',
      initialStatus: 'draft',
      statuses: [
        { key: 'draft', tone: 'neutral', terminal: false },
        { key: 'issued', tone: 'info', terminal: false },
        { key: 'paid', tone: 'success', terminal: true },
      ],
      transitions: [
        { key: 'issue', from: ['draft'], to: 'issued', permission: 'invoice.issue', input: [] },
        {
          key: 'pay',
          from: ['issued'],
          to: 'paid',
          permission: 'invoice.issue',
          input: [],
          automatic: 'payment.recorded',
        },
      ],
    },
  ],
};

/** One served kind with the given statuses (the first is the initial one) and no moves. */
function kindsOf(...kinds: [string, string[]][]) {
  return {
    kinds: kinds.map(([type, keys]) => ({
      type,
      initialStatus: keys[0],
      statuses: keys.map((key, i) => ({ key, tone: 'neutral', terminal: i === keys.length - 1 })),
      transitions: [],
    })),
  };
}

describe('the Workflows page (AF52)', () => {
  it('serves each kind from its service, the rest from the list, and the rules with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/automations'] = { status: 200, body: automationPage };
    ctx.upstream.answers['work GET /v1/record-kinds'] = { status: 200, body: workKinds };
    ctx.upstream.answers['billing GET /v1/record-kinds'] = { status: 200, body: billingKinds };
    const others: [string, string, [string, string[]]][] = [
      ['practice', 'clients', ['client', ['prospect', 'client']]],
      ['conversation', 'threads', ['thread', ['open', 'archived']]],
      ['compliance', 'aml-files', ['aml_file', ['draft', 'approved']]],
      ['document', 'files', ['file', ['uploading', 'received']]],
      ['identity', 'invites', ['invite', ['open', 'expired', 'accepted', 'cancelled']]],
      ['identity', 'members', ['member', ['active', 'inactive']]],
      ['identity', 'absences', ['absence', ['set']]],
    ];
    for (const service of new Set(others.map(([s]) => s))) {
      const mine = others.filter(([s]) => s === service).map(([, , k]) => k);
      ctx.upstream.answers[`${service} GET /v1/record-kinds`] = {
        status: 200,
        body: kindsOf(...mine),
      };
    }
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/workflows',
      headers: { cookie, 'accept-language': 'en' },
    });
    expect(res.statusCode).toBe(200);
    const view = res.json();
    const jobs = view.kinds.find((k: { type: string }) => k.type === 'jobs');
    expect(jobs).toMatchObject({ service: 'work', origin: 'service' });
    expect(jobs.statuses[0]).toEqual({ key: 'waiting', label: 'Waiting', terminal: false });
    expect(jobs.statuses.at(-1)).toMatchObject({ key: 'invoiced', terminal: true });
    expect(jobs.transitions[1]).toEqual({
      key: 'invoice',
      from: ['filed'],
      to: 'invoiced',
      automatic: 'billing.firm_invoice.issued.v1',
    });
    const invoices = view.kinds.find((k: { type: string }) => k.type === 'invoices');
    expect(invoices).toMatchObject({ service: 'billing', origin: 'service' });
    expect(invoices.statuses[0].key).toBe('draft');
    expect(invoices.transitions[1]).toMatchObject({ key: 'pay', automatic: 'payment.recorded' });
    const extraWork = view.kinds.find((k: { type: string }) => k.type === 'extra-work');
    expect(extraWork).toMatchObject({ origin: 'unavailable', statuses: [] });
    const deadlines = view.kinds.find((k: { type: string }) => k.type === 'deadlines');
    expect(deadlines).toMatchObject({ origin: 'unavailable', statuses: [] });
    for (const [service, type, [, keys]] of others) {
      const kind = view.kinds.find((k: { type: string }) => k.type === type);
      expect(kind).toMatchObject({ service, origin: 'service' });
      expect(kind.statuses.map((s: { key: string }) => s.key)).toEqual(keys);
    }
    expect(view.kinds.every((k: { origin: string }) => k.origin !== 'bff')).toBe(true);
    expect(view.kinds).toHaveLength(37);
    expect(view.automations).toEqual({
      access: 'shown',
      rules: [
        {
          id: '00000000-0000-4000-8000-00000000a001',
          name: 'Documents in',
          on: true,
          event: 'request.completed',
          command: 'notify.requested',
        },
        {
          id: '00000000-0000-4000-8000-00000000a002',
          name: 'Reminder',
          on: false,
          event: 'job.status_changed',
          afterDays: 3,
          command: 'notify.requested',
        },
      ],
    });
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'work',
      token: memberToken,
      call: { method: 'GET', path: '/v1/automations?limit=100' },
    });
    const asked = ctx.upstream.seen.filter((s) => s.call.path === '/v1/record-kinds');
    expect(asked.map((s) => s.service).sort()).toEqual([
      'billing',
      'compliance',
      'conversation',
      'document',
      'identity',
      'practice',
      'work',
    ]);
    expect(asked.every((s) => s.token === memberToken)).toBe(true);
  });
});

describe('the Workflows page when a service is away (AF52)', () => {
  it('shows the kinds of a service that does not answer as unavailable and keeps the rest', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/record-kinds'] = 'throw';
    const res = await get('/api/firm/v1/workflows');
    expect(res.statusCode).toBe(200);
    const kinds = res.json().kinds as {
      type: string;
      service: string;
      origin: string;
      statuses: unknown[];
    }[];
    const work = kinds.filter((k) => k.service === 'work');
    expect(work.length).toBeGreaterThan(0);
    expect(work.every((k) => k.origin === 'unavailable' && k.statuses.length === 0)).toBe(true);
    ctx.upstream.answers['identity GET /v1/record-kinds'] = {
      status: 200,
      body: kindsOf(['member', ['active', 'inactive']]),
    };
    const rest = (await get('/api/firm/v1/workflows')).json().kinds as typeof kinds;
    expect(rest.find((k) => k.type === 'members')).toMatchObject({ origin: 'service' });
    expect(rest.find((k) => k.type === 'jobs')).toMatchObject({ origin: 'unavailable' });
    expect(kinds.find((k) => k.type === 'clients')).toMatchObject({ origin: 'unavailable' });
    ctx.upstream.answers['work GET /v1/record-kinds'] = { status: 500, body: { code: 'internal' } };
    const failed = (await get('/api/firm/v1/workflows')).json();
    expect(failed.kinds.find((k: { type: string }) => k.type === 'jobs').origin).toBe(
      'unavailable',
    );
  });

  it('keeps a service answer for a minute and asks again after a failure', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/record-kinds'] = 'throw';
    await get('/api/firm/v1/workflows');
    ctx.upstream.answers['work GET /v1/record-kinds'] = { status: 200, body: workKinds };
    await get('/api/firm/v1/workflows');
    ctx.upstream.answers['work GET /v1/record-kinds'] = 'throw';
    const kept = (await get('/api/firm/v1/workflows')).json();
    expect(kept.kinds.find((k: { type: string }) => k.type === 'jobs').origin).toBe('service');
    const asked = ctx.upstream.seen.filter(
      (s) => s.service === 'work' && s.call.path === '/v1/record-kinds',
    );
    expect(asked).toHaveLength(2);
  });
});

describe('the Workflows page, labels and rules (AF52)', () => {
  it('labels in Bulgarian by default', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/record-kinds'] = { status: 200, body: workKinds };
    const res = await get('/api/firm/v1/workflows');
    const jobs = res.json().kinds.find((k: { type: string }) => k.type === 'jobs');
    expect(jobs.statuses[0].label).toBe('Чака');
  });

  it('keeps the kinds when the member may not read the rules or work-service is away', async () => {
    ctx = await firmApp();
    const denied = { type: 'x', title: 'No', status: 403, code: 'forbidden' };
    ctx.upstream.answers['work GET /v1/automations'] = { status: 403, body: denied };
    const forbidden = (await get('/api/firm/v1/workflows')).json();
    expect(forbidden.automations).toEqual({ access: 'forbidden', rules: [] });
    expect(forbidden.kinds.length).toBeGreaterThan(0);
    ctx.upstream.answers['work GET /v1/automations'] = 'throw';
    const away = await get('/api/firm/v1/workflows');
    expect(away.statusCode).toBe(200);
    expect(away.json().automations).toEqual({ access: 'unavailable', rules: [] });
  });

  it('passes a 404 (no active firm) through', async () => {
    ctx = await firmApp();
    const missing = { type: 'x', title: 'No', status: 404, code: 'not_found' };
    ctx.upstream.answers['work GET /v1/automations'] = { status: 404, body: missing };
    expect((await get('/api/firm/v1/workflows')).statusCode).toBe(404);
  });
});

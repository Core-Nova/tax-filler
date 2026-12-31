// V48: the deletion of a firm or of a client group. The partner routes are identity-service's answers relayed with the
// member's own token; a session acting for a client is refused; nothing of it is on the portal. Made-up ids only.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import type { Deps } from '../src/appDeps.js';
import { FIRM_EVENT_TYPES } from '../src/models/firmEvents.js';
import { OpenApiContract } from './contract/openapi.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  MEMBER,
  cookie,
  firmApp,
  jwt,
  memberToken,
  type FirmApp,
} from './firmHarness.js';

const contract = new OpenApiContract('bff-firm.yaml');
let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const BASE = '/api/firm/v1/erasure-requests';
const UPSTREAM = '/v1/firms/current/erasure-requests';
const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const write = { cookie, 'x-csrf-token': CSRF };

const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const post = (url: string, body?: object, headers: Record<string, string> = write) =>
  ctx.app.inject({ method: 'POST', url, headers, ...(body ? { payload: body } : {}) });

const erasure = (status: string, over: object = {}) => ({
  id: ID,
  firmId: FIRM,
  clientId: null,
  status,
  handover: 'received',
  requestedBy: MEMBER,
  requestedAt: '2026-12-09T10:00:00Z',
  confirmedAt: null,
  notBefore: null,
  startedAt: null,
  completedAt: null,
  cancellable: true,
  services: [
    {
      service: 'practice-service',
      state: 'blocked',
      reasons: ['aml_retention_running', 'legal_hold'],
      confirmedAt: null,
      deleted: {},
      kept: [],
    },
  ],
  ...over,
});
const refusal = (status: number, code: string) => ({
  status,
  body: {
    type: `https://taxfiller.example/problems/${code}`,
    title: 'Problem',
    status,
    code,
  },
});

describe('firm erasure: partner routes (V48)', () => {
  it('lists with the member token and keeps the answer out of caches', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`identity GET ${UPSTREAM}`] = {
      status: 200,
      body: { items: [erasure('waiting')] },
    };
    const res = await get(BASE);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(ctx.upstream.seen[0]?.token).toBe(memberToken);
    contract.check('GET', BASE, res);
  });

  it('asks for the whole firm and for one client group with the validated body', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`identity POST ${UPSTREAM}`] = {
      status: 201,
      body: erasure('requested'),
    };
    const firm = await post(BASE, { handover: 'declined' });
    expect(firm.statusCode).toBe(201);
    contract.check('POST', BASE, firm);
    await post(BASE, { handover: 'received', clientId: CLIENT });
    expect(ctx.upstream.seen.map((s) => s.call.body)).toEqual([
      { handover: 'declined' },
      { handover: 'received', clientId: CLIENT },
    ]);
  });

  it.each([
    [{}],
    [{ handover: 'maybe' }],
    [{ handover: 'received', clientId: 'all' }],
    [{ handover: 'received', firmId: FIRM }],
  ])('refuses the body %j without calling identity', async (body) => {
    ctx = await firmApp();
    const res = await post(BASE, body);
    expect(res.statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('confirms and cancels one request; an id that is not one reaches nothing', async () => {
    ctx = await firmApp();
    const confirmed = erasure('waiting', { notBefore: '2027-01-08T10:00:00Z' });
    ctx.upstream.answers[`identity POST ${UPSTREAM}/${ID}/confirmation`] = {
      status: 200,
      body: confirmed,
    };
    ctx.upstream.answers[`identity POST ${UPSTREAM}/${ID}/cancellation`] = {
      status: 200,
      body: erasure('cancelled', { cancellable: false }),
    };
    contract.check('POST', `${BASE}/{id}/confirmation`, await post(`${BASE}/${ID}/confirmation`));
    contract.check('POST', `${BASE}/{id}/cancellation`, await post(`${BASE}/${ID}/cancellation`));
    const bad = await post(`${BASE}/everything/confirmation`);
    expect(bad.statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(2);
  });

  it.each([
    ['POST', '', 403, 'reauthentication_required'],
    ['POST', '', 403, 'partner_only'],
    ['GET', '', 404, 'not_found'],
    ['POST', '', 409, 'erasure_pending'],
    ['POST', `/${ID}/confirmation`, 404, 'erasure_not_found'],
    ['POST', `/${ID}/confirmation`, 409, 'second_partner_required'],
    ['POST', `/${ID}/confirmation`, 409, 'confirmation_too_early'],
    ['POST', `/${ID}/cancellation`, 409, 'erasure_state'],
  ] as const)('relays %s %s %i %s', async (method, suffix, status, code) => {
    ctx = await firmApp();
    ctx.upstream.answers[`identity ${method} ${UPSTREAM}${suffix}`] = refusal(status, code);
    const body = suffix ? undefined : { handover: 'received' };
    const res = method === 'GET' ? await get(BASE + suffix) : await post(BASE + suffix, body);
    expect(res.statusCode).toBe(status);
    expect(res.json()).toMatchObject({ code });
    contract.check(method, BASE + suffix.replace(ID, '{id}'), res);
  });

  it('refuses a change without the CSRF token and a portal contact altogether', async () => {
    ctx = await firmApp();
    expect((await post(BASE, { handover: 'received' }, { cookie })).statusCode).toBe(403);
    await ctx.app.close();
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
    expect((await get(BASE)).statusCode).toBe(404);
    expect((await post(`${BASE}/${ID}/cancellation`)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('refuses a session that is acting for a client, before identity is called', async () => {
    const acting = { current: () => Promise.resolve({}), tokenFor: () => Promise.resolve() };
    ctx = await firmApp(
      memberToken,
      2000,
      undefined,
      () => ({ delegation: { delegations: {}, acting } }) as unknown as Partial<Deps>,
    );
    for (const res of [
      await get(BASE),
      await post(BASE, { handover: 'received' }),
      await post(`${BASE}/${ID}/confirmation`),
      await post(`${BASE}/${ID}/cancellation`),
    ]) {
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: 'owner_in_person_required' });
    }
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

describe('firm erasure never reaches a client (no tipping-off, V48)', () => {
  it('has no portal route and no portal schema that mentions it', () => {
    const yaml = readFileSync(
      new URL('../../../contracts/openapi/bff-firm.yaml', import.meta.url),
      'utf8',
    );
    const portalPaths = yaml.split(/^ {2}(?=\/)/m).filter((p) => p.startsWith('/api/portal/'));
    expect(portalPaths.length).toBeGreaterThan(10);
    for (const path of portalPaths) {
      expect(path.split(/^components:/m)[0]).not.toMatch(/erasure/i);
    }
    expect(ctxRoutes()).not.toMatch(/portal[^\n]*erasure/i);
  });

  it('is in no event a browser hears', () => {
    expect(Object.keys(FIRM_EVENT_TYPES).filter((s) => s.includes('erasure'))).toEqual([]);
  });

  it('answers a contact nothing, and asks identity nothing', async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
    const res = await get('/api/portal/v1/erasure-requests');
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('aml_retention');
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

/** The portal's route sources: none may name the erasure upstream. */
function ctxRoutes(): string {
  return [
    'portal',
    'portalContext',
    'portalChat',
    'portalPayments',
    'portalProposals',
    'returnPortal',
  ]
    .map((name) => readFileSync(new URL(`../src/routes/${name}.ts`, import.meta.url), 'utf8'))
    .map((source) => `portal ${source.replaceAll('\n', ' ')}`)
    .join('\n');
}

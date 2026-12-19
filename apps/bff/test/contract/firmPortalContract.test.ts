// Real answers of the firm (`/api/firm/v1`) and portal (`/api/portal/v1`) routes, with fake firm services, against
// contracts/openapi/bff-firm.yaml (TP04d), problem details included.
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, it } from 'vitest';
import {
  CLIENT,
  FIRM,
  KEY,
  MEMBER,
  cookie,
  envelope,
  firmApp,
  jwt,
  memberToken,
  page,
  type FirmApp,
} from '../firmHarness.js';
import { OpenApiContract } from './openapi.js';

const contract = new OpenApiContract('bff-firm.yaml');
let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const get = (url: string, headers: Record<string, string> = { cookie }) =>
  ctx.app.inject({ method: 'GET', url, headers });
const fits = (method: string, path: string, res: LightMyRequestResponse) =>
  contract.check(method, path, res);

const today = {
  memberId: MEMBER,
  asOf: '2026-12-09T09:00:00Z',
  myWork: { open: 5, dueToday: 1, overdue: 2, triage: 3 },
  waitingForMyReview: { jobs: 2, approvals: 1, timesheets: 0 },
  risk: { atRisk: 1, missed: 0, amlDue: 2, expiring: 1 },
  myTimeThisWeek: {
    weekStart: '2026-12-07',
    hours: '12.50',
    targetHours: '40.00',
    submitted: false,
  },
};

describe('firm API answers fit bff-firm.yaml', () => {
  it('me: the member with the firm, and with the firm part missing', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['identity GET /v1/firms/current'] = {
      status: 200,
      body: { id: FIRM, name: 'Sample Accounting Ltd', timezone: 'Europe/Sofia', version: 3 },
    };
    fits('get', '/api/firm/v1/me', await get('/api/firm/v1/me'));
    ctx.upstream.answers['identity GET /v1/firms/current'] = 'throw';
    fits('get', '/api/firm/v1/me', await get('/api/firm/v1/me'));
  });

  it('today: complete, and with every slow or failing part in `partial`', async () => {
    ctx = await firmApp(memberToken, 30);
    ctx.upstream.answers[`insights GET /v1/today/${MEMBER}`] = { status: 200, body: today };
    ctx.upstream.answers['work GET /v1/jobs'] = {
      status: 200,
      body: page([envelope('job', 'review')], { review: 1 }),
    };
    ctx.upstream.answers['conversation GET /v1/triage-items'] = { status: 200, body: page([]) };
    fits('get', '/api/firm/v1/today', await get('/api/firm/v1/today'));
    ctx.upstream.answers[`insights GET /v1/today/${MEMBER}`] = 'hang';
    ctx.upstream.answers['work GET /v1/jobs'] = { status: 500, body: { code: 'boom' } };
    fits('get', '/api/firm/v1/today', await get('/api/firm/v1/today'));
  });

  it('the triage inbox and a client overview', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/triage-items'] = { status: 200, body: page([]) };
    fits('get', '/api/firm/v1/triage', await get('/api/firm/v1/triage'));
    ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = {
      status: 200,
      body: envelope('client', 'client', { id: CLIENT }),
    };
    fits(
      'get',
      '/api/firm/v1/clients/{id}/overview',
      await get(`/api/firm/v1/clients/${CLIENT}/overview`),
    );
  });

  it('workflows (AF52): served, listed and unavailable kinds, with the rules and without them', async () => {
    ctx = await firmApp();
    const rule = envelope('automation', 'on', {
      id: KEY,
      data: {
        name: 'Documents in',
        trigger: { event: 'request.completed', afterDays: 2 },
        action: { command: 'notify.requested' },
      },
    });
    ctx.upstream.answers['work GET /v1/automations'] = { status: 200, body: page([rule]) };
    ctx.upstream.answers['work GET /v1/record-kinds'] = {
      status: 200,
      body: {
        kinds: [
          {
            type: 'job',
            initialStatus: 'filed',
            statuses: [
              { key: 'filed', tone: 'success', terminal: false },
              { key: 'invoiced', tone: 'success', terminal: true },
            ],
            transitions: [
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
        ],
      },
    };
    fits('get', '/api/firm/v1/workflows', await get('/api/firm/v1/workflows'));
    ctx.upstream.answers['work GET /v1/automations'] = { status: 403, body: { code: 'forbidden' } };
    fits('get', '/api/firm/v1/workflows', await get('/api/firm/v1/workflows'));
  });

  it('problem details: no session', async () => {
    ctx = await firmApp();
    fits('get', '/api/firm/v1/today', await get('/api/firm/v1/today', {}));
  });
});

describe('known mismatches between the firm routes and bff-firm.yaml (reported in TP04d)', () => {
  // Mismatches reported in TP04d, now corrected in bff-firm.yaml; kept as regression tests.
  it('403 csrf_token_invalid: DenyProblem in bff-firm.yaml does not allow the code', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/timer/start',
      headers: { cookie },
      payload: {},
    });
    fits('post', '/api/firm/v1/timer/start', res);
  });

  it('404 for a token without a firm: /api/firm/v1/me does not list 404', async () => {
    ctx = await firmApp(jwt({}));
    fits('get', '/api/firm/v1/me', await get('/api/firm/v1/me'));
  });

  it('404 for a token that is not a portal contact: /api/portal/v1/home does not list 404', async () => {
    ctx = await firmApp(memberToken);
    fits('get', '/api/portal/v1/home', await get('/api/portal/v1/home'));
  });
});

describe('portal API answers fit bff-firm.yaml', () => {
  it('home: a pay to-do, and billing down as partial', async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
    await ctx.portalAccess.apply({
      eventId: KEY,
      occurredAt: '2026-12-09T09:00:00Z',
      firmId: FIRM,
      portalAccessId: '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f',
      clientId: CLIENT,
      contactId: '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a',
      accountId: MEMBER,
      active: true,
      rights: ['pay', 'upload', 'approve'],
      entityIds: [],
    });
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = {
      status: 200,
      body: page([
        envelope('invoice', 'overdue', { data: { number: '0000000007', dueDate: '2026-12-01' } }),
      ]),
    };
    fits('get', '/api/portal/v1/home', await get('/api/portal/v1/home'));
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = 'throw';
    fits('get', '/api/portal/v1/home', await get('/api/portal/v1/home'));
    fits('get', '/api/portal/v1/home', await get('/api/portal/v1/home', {}));
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { isoWeekMonday } from '../src/services/firmScreens.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  MEMBER,
  cookie,
  envelope,
  firmApp,
  jwt,
  memberToken,
  page,
  type FakeFirmUpstream,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const get = (url: string, headers: Record<string, string> = { cookie }) =>
  ctx.app.inject({ method: 'GET', url, headers });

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

describe('firm gate (AX13)', () => {
  it('asks for sign-in without a session', async () => {
    ctx = await firmApp();
    const res = await get('/api/firm/v1/today', {});
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('unauthenticated');
  });

  it('is 404 for a token without an active firm, and for a portal contact', async () => {
    for (const token of [jwt({}), jwt({ ws: FIRM, ws_roles: ['contact'] })]) {
      ctx = await firmApp(token);
      for (const url of ['/api/firm/v1/today', '/api/firm/v1/jobs', '/api/firm/v1/me']) {
        const res = await get(url);
        expect(res.statusCode).toBe(404);
        expect(res.json().code).toBe('not_found');
      }
      expect(ctx.upstream.seen).toEqual([]);
      await ctx.app.close();
    }
  });

  it('accepts a bearer token with ws (phone app)', async () => {
    ctx = await firmApp();
    const res = await get('/api/firm/v1/me', { authorization: `Bearer ${memberToken}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().csrfToken).toBeUndefined();
  });
});

describe('GET /api/firm/v1/me', () => {
  it('is the member from the token with the firm from identity and the CSRF token', async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['accountant', 'contact'] }));
    ctx.upstream.answers['identity GET /v1/firms/current'] = {
      status: 200,
      body: { id: FIRM, name: 'Sample Accounting Ltd', timezone: 'Europe/Sofia', version: 3 },
    };
    const res = await get('/api/firm/v1/me');
    expect(res.statusCode).toBe(200);
    const me = res.json();
    expect(me).toMatchObject({
      memberId: MEMBER,
      firmId: FIRM,
      roles: ['accountant'],
      csrfToken: CSRF,
    });
    expect(me.firm).toEqual({ id: FIRM, name: 'Sample Accounting Ltd', timezone: 'Europe/Sofia' });
    expect(me.permissions).toContain('job.read');
    expect(me.permissions).not.toContain('firm.manage');
    expect(me.partial).toBeUndefined();
  });

  it('still answers when identity is down (partial firm), and passes identity refusals on', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['identity GET /v1/firms/current'] = 'throw';
    const down = await get('/api/firm/v1/me');
    expect(down.statusCode).toBe(200);
    expect(down.json()).toMatchObject({ partial: ['firm'], csrfToken: CSRF });
    const inactive = { type: 'x', title: 'Forbidden', status: 403, code: 'member_inactive' };
    ctx.upstream.answers['identity GET /v1/firms/current'] = { status: 403, body: inactive };
    const refused = await get('/api/firm/v1/me');
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toEqual(inactive);
  });
});

interface TodayBody {
  partial?: string[];
  sections: { key: string; items?: { id: string }[] }[];
}
const jobRow = (id: string) => envelope('job', 'review', { id });
const deadlineRow = (jobId: string, riskScore?: string) =>
  envelope('deadline', 'upcoming', { data: { jobId, ...(riskScore ? { riskScore } : {}) } });
const idsOf = (screen: TodayBody) =>
  screen.sections.find((s) => s.key === 'my-jobs')?.items?.map((i) => i.id);

describe('composed screens', () => {
  it('today joins insights counts and the lists, with labels, using the member token everywhere', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`insights GET /v1/today/${MEMBER}`] = { status: 200, body: today };
    ctx.upstream.answers['work GET /v1/jobs'] = {
      status: 200,
      body: page([envelope('job', 'review')], { review: 1, waiting: 2 }),
    };
    ctx.upstream.answers['conversation GET /v1/triage-items'] = {
      status: 403,
      body: { code: 'permission_missing', status: 403 },
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/today',
      headers: { cookie, 'accept-language': 'en' },
    });
    expect(res.statusCode).toBe(200);
    const screen = res.json();
    expect(screen.partial).toBeUndefined();
    expect(screen.sections.map((s: { key: string }) => s.key)).toEqual([
      'my-work',
      'waiting-for-review',
      'risk',
      'my-time',
      'meetings',
      'my-jobs',
    ]);
    expect(screen.sections[0]).toEqual({
      key: 'my-work',
      count: 5,
      items: [
        { key: 'due-today', count: 1 },
        { key: 'overdue', count: 2 },
        { key: 'triage', count: 3 },
      ],
    });
    const jobs = screen.sections[5];
    expect(jobs.count).toBe(3);
    expect(jobs.items[0].status.label).toBe('In review');
    expect(jobs.items[0].actions[0].label).toBe('Approve');
    expect(ctx.upstream.pathOf('work', '/v1/jobs')).toBe(`/v1/jobs?assignee=${MEMBER}&limit=50`);
    expect(new Set(ctx.upstream.seen.map((s) => s.token))).toEqual(new Set([memberToken]));
    expect(ctx.upstream.seen.every((s) => s.call.timeoutMs === 2000)).toBe(true);
  });

  it('today orders my jobs by the penalty risk of their deadlines, unknown amounts after, and hides the helper', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`insights GET /v1/today/${MEMBER}`] = { status: 200, body: today };
    ctx.upstream.answers['work GET /v1/jobs'] = {
      status: 200,
      body: page([jobRow('j-none'), jobRow('j-low'), jobRow('j-high'), jobRow('j-zero')]),
    };
    ctx.upstream.answers['work GET /v1/deadlines'] = {
      status: 200,
      body: page([
        deadlineRow('j-low', '12.50'),
        deadlineRow('j-high', '99.99'),
        deadlineRow('j-high', '1000.00'),
        deadlineRow('j-zero', '0.00'),
        deadlineRow('j-none'),
      ]),
    };
    const res = await get('/api/firm/v1/today');
    const screen: TodayBody = res.json();
    expect(screen.partial).toBeUndefined();
    expect(screen.sections.map((s) => s.key)).not.toContain('job-risk');
    const ids = idsOf(screen);
    // highest first; no score and a zero score keep the service order after the scored ones
    expect(ids).toEqual(['j-high', 'j-low', 'j-none', 'j-zero']);
    expect(ctx.upstream.pathOf('work', '/v1/deadlines')).toBe('/v1/deadlines?limit=100');
  });

  it('today keeps the service order when the deadlines carry no score or cannot be read', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`insights GET /v1/today/${MEMBER}`] = { status: 200, body: today };
    ctx.upstream.answers['work GET /v1/jobs'] = {
      status: 200,
      body: page([envelope('job', 'review', { id: 'b' }), envelope('job', 'review', { id: 'a' })]),
    };
    ctx.upstream.answers['work GET /v1/deadlines'] = 'throw';
    const res = await get('/api/firm/v1/today');
    const screen: TodayBody = res.json();
    expect(screen.partial).toBeUndefined();
    expect(idsOf(screen)).toEqual(['b', 'a']);
  });
});

describe('composed screens: partial answers', () => {
  it('a failing or slow part is partial, never a whole-page error', async () => {
    ctx = await firmApp(memberToken, 30);
    ctx.upstream.answers[`insights GET /v1/today/${MEMBER}`] = 'hang';
    ctx.upstream.answers['work GET /v1/jobs'] = { status: 500, body: { code: 'boom' } };
    ctx.upstream.answers['conversation GET /v1/triage-items'] = { status: 200, body: page([]) };
    const res = await get('/api/firm/v1/today');
    expect(res.statusCode).toBe(200);
    // an accountant holds invoice.read, so the invoice counts are among what insights would have filled
    expect(res.json().partial).toEqual([
      'my-work',
      'waiting-for-review',
      'risk',
      'my-time',
      'invoices',
      'meetings',
      'my-jobs',
    ]);
    expect(res.json().sections.map((s: { key: string }) => s.key)).toEqual(['my-triage']);
  });

  it('client overview: the client read decides (404 unchanged), other parts degrade', async () => {
    ctx = await firmApp();
    const missing = { type: 'x', title: 'Not found', status: 404, code: 'not_found' };
    ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = { status: 404, body: missing };
    const gone = await get(`/api/firm/v1/clients/${CLIENT}/overview`);
    expect(gone.statusCode).toBe(404);
    expect(gone.json()).toEqual(missing);

    ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = {
      status: 200,
      body: envelope('client', 'client', { id: CLIENT }),
    };
    ctx.upstream.answers['billing GET /v1/invoices'] = 'throw';
    const res = await get(`/api/firm/v1/clients/${CLIENT}/overview`);
    expect(res.statusCode).toBe(200);
    expect(res.json().partial).toEqual(['invoices']);
    expect(res.json().sections[0].items[0].status.label).toBe('Клиент');
    expect(ctx.upstream.pathOf('practice', '/v1/contacts')).toBe(
      `/v1/contacts?client=${CLIENT}&limit=50`,
    );
    expect((await get('/api/firm/v1/clients/not-a-uuid/overview')).statusCode).toBe(404);
  });
});

describe('triage inbox lists (AF37)', () => {
  it('triage: the waiting and overdue lists ask the service for them (AF37)', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/triage-items'] = { status: 200, body: page([]) };
    await get('/api/firm/v1/triage');
    const paths = ctx.upstream.seen.map((s) => s.call.path);
    expect(paths).toContain('/v1/triage-items?status=waiting&limit=10');
    expect(paths).toContain('/v1/triage-items?overdue=true&limit=10');
  });

  it('triage of one client: every list asks the service with the client, a bad id is 400, nothing else passes', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/triage-items'] = { status: 200, body: page([]) };
    expect((await get(`/api/firm/v1/triage?client=${CLIENT}&evil=1`)).statusCode).toBe(200);
    const paths = ctx.upstream.seen.map((s) => s.call.path);
    expect(paths).toHaveLength(5);
    expect(paths).toContain(`/v1/triage-items?status=new&client=${CLIENT}&limit=10`);
    expect(paths).toContain(`/v1/triage-items?overdue=true&client=${CLIENT}&limit=10`);
    expect(paths.every((p) => p.includes(`client=${CLIENT}`) && !p.includes('evil'))).toBe(true);
    const before = ctx.upstream.seen.length;
    const bad = await get('/api/firm/v1/triage?client=not-a-uuid');
    expect(bad.statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(before);
  });
});

interface Body {
  sections: { key: string; items: unknown[] }[];
}

describe('meetings of the day (AX12)', () => {
  it('today lists the meetings of the day with their status label in the caller language', async () => {
    ctx = await firmApp();
    const meeting = {
      meetingId: '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b91',
      clientId: CLIENT,
      start: '2026-12-09T09:00:00Z',
      end: '2026-12-09T09:30:00Z',
      status: 'accepted',
    };
    const bare = {
      meetingId: '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b92',
      start: '2026-12-09T11:00:00Z',
      status: 'x',
    };
    ctx.upstream.answers[`insights GET /v1/today/${MEMBER}`] = {
      status: 200,
      body: { ...today, meetings: [meeting, bare] },
    };
    ctx.upstream.answers['work GET /v1/jobs'] = { status: 200, body: page([]) };
    ctx.upstream.answers['conversation GET /v1/triage-items'] = { status: 200, body: page([]) };
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/today',
      headers: { cookie, 'accept-language': 'bg' },
    });
    const section = res.json<Body>().sections.find((s) => s.key === 'meetings');
    expect(section).toEqual({
      key: 'meetings',
      count: 2,
      items: [{ ...meeting, statusLabel: 'Потвърдена' }, bare],
    });
  });

  it('today has an empty meetings section when insights sends none (older release)', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`insights GET /v1/today/${MEMBER}`] = { status: 200, body: today };
    ctx.upstream.answers['work GET /v1/jobs'] = { status: 200, body: page([]) };
    ctx.upstream.answers['conversation GET /v1/triage-items'] = { status: 200, body: page([]) };
    const res = await get('/api/firm/v1/today');
    const section = res.json<Body>().sections.find((s) => s.key === 'meetings');
    expect(section).toEqual({ key: 'meetings', count: 0, items: [] });
  });

  it('planner items of kind meeting keep their times and get a state label', async () => {
    ctx = await firmApp();
    const item = {
      date: '2026-12-09',
      kind: 'meeting',
      refId: '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b91',
      memberId: MEMBER,
      clientId: CLIENT,
      state: 'scheduled',
      startsAt: '2026-12-09T09:00:00Z',
      endsAt: '2026-12-09T09:30:00Z',
    };
    ctx.upstream.answers['insights GET /v1/planner'] = {
      status: 200,
      body: { weekStart: '2026-12-07', weekEnd: '2026-12-13', items: [item], capacity: [] },
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/planner?week=2026-W50',
      headers: { cookie, 'accept-language': 'en' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<Body>().sections[0]?.items).toEqual([{ ...item, stateLabel: 'Scheduled' }]);
  });
});

describe('composed screens: triage, planner, reports, search, firm', () => {
  it('triage: each list counts only its own status, though the service counts them all', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/triage-items'] = {
      status: 200,
      body: page([], { assigned: 1, new: 4 }),
    };
    const { sections } = (await get('/api/firm/v1/triage')).json();
    const counts = sections.map((s: { key: string; count: number }) => [s.key, s.count]);
    expect(Object.fromEntries(counts)).toEqual({
      new: 4,
      'assigned-to-me': 1,
      snoozed: 0,
      waiting: 0,
      overdue: 5,
    });
  });

  it('triage: the inbox read decides permission, the lists use the member id', async () => {
    ctx = await firmApp();
    const denied = { status: 403, code: 'permission_missing', title: 'Forbidden', type: 'x' };
    ctx.upstream.answers['conversation GET /v1/triage-items'] = { status: 403, body: denied };
    const res = await get('/api/firm/v1/triage');
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(denied);
    const paths = ctx.upstream.seen.map((s) => s.call.path);
    expect(paths).toContain(`/v1/triage-items?status=assigned&assignee=${MEMBER}&limit=10`);
  });

  it('planner: ISO week to its Monday; a bad week is 400', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['insights GET /v1/planner'] = {
      status: 200,
      body: {
        weekStart: '2026-12-07',
        weekEnd: '2026-12-13',
        items: [{ date: '2026-12-08', kind: 'job_due', refId: CLIENT, state: 'review' }],
        capacity: [],
      },
    };
    const res = await get('/api/firm/v1/planner?week=2026-W50');
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.pathOf('insights', '/v1/planner')).toBe('/v1/planner?week=2026-12-07');
    expect(res.json().sections[0].items[0].stateLabel).toBe('За преглед');
    await get('/api/firm/v1/planner');
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/planner?week=2026-12-09');
    expect((await get('/api/firm/v1/planner?week=2026-W54')).statusCode).toBe(400);
    expect(isoWeekMonday('2026-W53')).toBe('2026-12-28');
    expect(isoWeekMonday('2027-W53')).toBeUndefined();
    expect(isoWeekMonday('2026-W01')).toBe('2025-12-29');
  });

  it('reports: filters passed on; an insights 400 comes back unchanged', async () => {
    ctx = await firmApp();
    const bad = { type: 'x', title: 'Bad', status: 400, code: 'invalid_period' };
    ctx.upstream.answers['insights GET /v1/reports/wip'] = { status: 400, body: bad };
    const res = await get('/api/firm/v1/reports/wip?from=2026-12-31&to=2026-01-01&x=1');
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual(bad);
    expect(ctx.upstream.pathOf('insights', '/v1/reports')).toBe(
      '/v1/reports/wip?from=2026-12-31&to=2026-01-01',
    );
    ctx.upstream.answers['insights GET /v1/reports/wip'] = {
      status: 200,
      body: {
        name: 'wip',
        asOf: today.asOf,
        rows: [{ clientId: CLIENT }],
        totals: { hours: '3.00' },
      },
    };
    const ok = await get('/api/firm/v1/reports/wip');
    expect(ok.json().sections).toEqual([
      { key: 'rows', count: 1, items: [{ clientId: CLIENT }] },
      { key: 'totals', items: [{ hours: '3.00' }] },
    ]);
  });

  it('reports (AF26): the new reports pass through as rows and totals; the own-rows-only refusal comes back as it is', async () => {
    ctx = await firmApp();
    const row = { clientId: CLIENT, openRequests: 2, waitingSince: '2026-12-01', waitingDays: 16 };
    ctx.upstream.answers['insights GET /v1/reports/documents-waiting'] = {
      status: 200,
      body: {
        name: 'documents-waiting',
        asOf: today.asOf,
        rows: [row],
        totals: { clients: '1', requests: '2' },
      },
    };
    const ok = await get('/api/firm/v1/reports/documents-waiting?client=' + CLIENT);
    expect(ok.json().sections).toEqual([
      { key: 'rows', count: 1, items: [row] },
      { key: 'totals', items: [{ clients: '1', requests: '2' }] },
    ]);
    expect(ctx.upstream.pathOf('insights', '/v1/reports')).toBe(
      '/v1/reports/documents-waiting?client=' + CLIENT,
    );
    const denied = { type: 'x', title: 'Forbidden', status: 403, code: 'permission_missing' };
    ctx.upstream.answers['insights GET /v1/reports/response-times'] = { status: 403, body: denied };
    const res = await get('/api/firm/v1/reports/response-times?member=' + CLIENT);
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(denied);
  });

  it("reports: the report's own `partial: [amounts]` reaches the screen as a section of names", async () => {
    ctx = await firmApp();
    ctx.upstream.answers['insights GET /v1/reports/revenue'] = {
      status: 200,
      body: { name: 'revenue', asOf: today.asOf, rows: [], partial: ['amounts'] },
    };
    const res = await get('/api/firm/v1/reports/revenue');
    expect(res.json().sections).toEqual([
      { key: 'rows', count: 0, items: [] },
      { key: 'partial', items: [{ name: 'amounts' }] },
    ]);
  });
});

describe('reply times report (AF26)', () => {
  it('reports (AF26): reply times pass through per member and week with their totals', async () => {
    ctx = await firmApp();
    const row = {
      memberId: CLIENT,
      weekStart: '2026-12-14',
      replies: 3,
      medianHours: '1.50',
      p90Hours: '6.25',
    };
    const totals = { replies: '3', medianHours: '1.50', p90Hours: '6.25' };
    ctx.upstream.answers['insights GET /v1/reports/reply-times'] = {
      status: 200,
      body: { name: 'reply-times', asOf: today.asOf, rows: [row], totals },
    };
    const ok = await get('/api/firm/v1/reports/reply-times?from=2026-12-01&to=2026-12-20');
    expect(ok.json()).toMatchObject({
      sections: [
        { key: 'rows', count: 1, items: [row] },
        { key: 'totals', items: [totals] },
      ],
    });
    expect(ctx.upstream.pathOf('insights', '/v1/reports')).toBe(
      '/v1/reports/reply-times?from=2026-12-01&to=2026-12-20',
    );
  });
});

describe('composed screens: search and firm settings', () => {
  it('search: hit types become record types; too short is 400; insights down is partial', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['insights GET /v1/search'] = {
      status: 200,
      body: {
        items: [
          { type: 'client', id: CLIENT, label: 'Sample Trade EOOD', state: 'client' },
          { type: 'planet', id: CLIENT, label: 'x' },
        ],
      },
    };
    const res = await get('/api/firm/v1/search?q=sample');
    expect(res.json()).toEqual({
      items: [
        {
          type: 'clients',
          id: CLIENT,
          title: 'Sample Trade EOOD',
          state: 'client',
          stateLabel: 'Клиент',
        },
      ],
    });
    expect(ctx.upstream.pathOf('insights', '/v1/search')).toBe('/v1/search?q=sample&limit=20');
    expect((await get('/api/firm/v1/search?q=a')).statusCode).toBe(400);
    ctx.upstream.answers['insights GET /v1/search'] = { status: 503, body: { code: 'boom' } };
    const down = await get('/api/firm/v1/search?q=sample');
    expect(down.statusCode).toBe(200);
    expect(down.json()).toEqual({ items: [], partial: ['search'] });
  });

  it('firm settings: ETag passed on, PATCH sends If-Match and a merge patch, conflicts unchanged', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['identity GET /v1/firms/current'] = {
      status: 200,
      body: { id: FIRM, name: 'Sample Accounting Ltd' },
      etag: '"3"',
    };
    const read = await get('/api/firm/v1/firm');
    expect(read.headers.etag).toBe('"3"');
    const conflict = {
      type: 'x',
      title: 'Conflict',
      status: 409,
      code: 'record_changed',
      currentVersion: 4,
    };
    ctx.upstream.answers['identity PATCH /v1/firms/current'] = { status: 409, body: conflict };
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: '/api/firm/v1/firm',
      headers: {
        cookie,
        'x-csrf-token': CSRF,
        'if-match': '"3"',
        'content-type': 'application/merge-patch+json',
      },
      payload: JSON.stringify({ timezone: 'Europe/Sofia' }),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual(conflict);
    const call = ctx.upstream.seen.at(-1)?.call;
    expect(call).toMatchObject({
      method: 'PATCH',
      body: { timezone: 'Europe/Sofia' },
      headers: { 'if-match': '"3"', 'content-type': 'application/merge-patch+json' },
    });
  });
});

describe('composed screens: satisfaction reports (AF43)', () => {
  it('reports (AF43): the satisfaction reports pass through, the flag-off 404 comes back as it is', async () => {
    ctx = await firmApp();
    const row = { memberId: MEMBER, ratings: 3, average: '4.33', positive: 2, negative: 0 };
    ctx.upstream.answers['insights GET /v1/reports/satisfaction-by-member'] = {
      status: 200,
      body: {
        name: 'satisfaction-by-member',
        asOf: today.asOf,
        rows: [row],
        totals: { ratings: '3', average: '4.33' },
      },
    };
    const ok = await get(
      '/api/firm/v1/reports/satisfaction-by-member?from=2026-12-01&to=2026-12-31',
    );
    expect(ok.json().sections).toEqual([
      { key: 'rows', count: 1, items: [row] },
      { key: 'totals', items: [{ ratings: '3', average: '4.33' }] },
    ]);
    ctx.upstream.answers['insights GET /v1/reports/satisfaction-by-client'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    expect((await get('/api/firm/v1/reports/satisfaction-by-client')).statusCode).toBe(404);
  });
});

const inv = (status: string, total: string, paid?: string) =>
  envelope('invoice', status, {
    data: {
      total: { amount: total, currency: 'EUR' },
      ...(paid ? { paid: { amount: paid, currency: 'EUR' } } : {}),
    },
  });
const job = (id: string, title: string, status: string, due?: string) =>
  envelope('job', status, { id, data: { title, ...(due ? { due } : {}) } });

function railAnswers(upstream: FakeFirmUpstream, extra: Record<string, unknown> = {}) {
  const a = upstream.answers;
  a[`practice GET /v1/clients/${CLIENT}`] = {
    status: 200,
    body: envelope('client', 'client', {
      id: CLIENT,
      data: { since: 2024, riskNote: 'cash heavy' },
    }),
  };
  a['practice GET /v1/assignments'] = {
    status: 200,
    body: page([
      envelope('assignment', 'active', {
        data: { leadId: MEMBER, backupId: null, restricted: true },
      }),
    ]),
  };
  a['compliance GET /v1/aml-files'] = {
    status: 200,
    body: page([
      envelope('aml-file', 'approved', { data: { rating: 'high', nextReview: '2027-03-01' } }),
    ]),
  };
  a['practice GET /v1/engagements'] = {
    status: 200,
    body: page([
      envelope('engagement', 'active', { data: { fee: { amount: '100.50', currency: 'EUR' } } }),
      envelope('engagement', 'active', { data: { fee: { amount: '20', currency: 'EUR' } } }),
      envelope('engagement', 'ended', { data: { fee: { amount: '999.00', currency: 'EUR' } } }),
    ]),
  };
  a['billing GET /v1/invoices'] = {
    status: 200,
    body: page([
      inv('issued', '120.00'),
      inv('overdue', '50.00', '10.25'),
      inv('paid', '70.00', '70.00'),
      inv('draft', '5.00'),
      // V50: a credit note is `issued` and not owed; what it took back is in the invoice's `credited`
      envelope('invoice', 'issued', {
        data: { kind: 'credit_note', total: { amount: '-30.00', currency: 'EUR' } },
      }),
      envelope('invoice', 'issued', {
        data: {
          total: { amount: '30.00', currency: 'EUR' },
          credited: { amount: '30.00', currency: 'EUR' },
        },
      }),
    ]),
  };
  a['practice GET /v1/entities'] = {
    status: 200,
    body: page([
      envelope('entity', 'active', { id: 'e1', data: { name: 'Alfa Ltd', entityKind: 'company' } }),
      envelope('entity', 'active', { id: 'e2', data: { name: 'Ivan', entityKind: 'person' } }),
    ]),
  };
  a['work GET /v1/jobs'] = {
    status: 200,
    body: page([
      job('j1', 'E', 'waiting', '2026-12-20'),
      job('j2', 'A', 'in_progress', '2026-12-10'),
      job('j3', 'done', 'filed', '2026-12-01'),
      job('j4', 'none', 'review'),
      job('j5', 'C', 'review', '2026-12-12'),
      job('j6', 'D', 'waiting', '2026-12-15'),
      job('j7', 'F', 'waiting', '2026-12-31'),
    ]),
  };
  Object.assign(a, extra);
}

describe('client rail (AF50)', () => {
  it('gathers lead, backup, AML, risk, fee, money owed and the next four jobs in one answer', async () => {
    ctx = await firmApp();
    railAnswers(ctx.upstream);
    const res = await get(`/api/firm/v1/clients/${CLIENT}/rail`);
    expect(res.statusCode).toBe(200);
    const rail = res.json();
    expect(rail).toMatchObject({
      clientId: CLIENT,
      status: 'client',
      since: 2024,
      leadId: MEMBER,
      backupId: null,
      restricted: true,
      risk: 'high',
      riskNote: 'cash heavy',
      aml: { status: 'approved', nextReview: '2027-03-01' },
      fee: { amount: '120.50', currency: 'EUR' },
      owed: { amount: '159.75', currency: 'EUR', invoices: 3, overdue: true },
    });
    expect(rail.next.map((j: { id: string }) => j.id)).toEqual(['j2', 'j5', 'j6', 'j1']);
    expect(rail.next[0].stateLabel).toBe('В работа');
    expect(rail.partial).toBeUndefined();
    expect(ctx.upstream.seen.every((s) => s.token === memberToken)).toBe(true);
  });

  it('lists the group companies for the switcher, and none when the group has one', async () => {
    ctx = await firmApp();
    railAnswers(ctx.upstream);
    const many = (await get(`/api/firm/v1/clients/${CLIENT}/rail`)).json();
    expect(many.companies).toEqual([
      { id: 'e1', name: 'Alfa Ltd', kind: 'company' },
      { id: 'e2', name: 'Ivan', kind: 'person' },
    ]);
    ctx.upstream.answers['practice GET /v1/entities'] = {
      status: 200,
      body: page([envelope('entity', 'active', { id: 'e1', data: { name: 'Alfa Ltd' } })]),
    };
    const single = (await get(`/api/firm/v1/clients/${CLIENT}/rail`)).json();
    expect(single.companies).toBeUndefined();
    expect(single.partial).toBeUndefined();
    ctx.upstream.answers['practice GET /v1/entities'] = 'throw';
    const failed = (await get(`/api/firm/v1/clients/${CLIENT}/rail`)).json();
    expect(failed.companies).toBeUndefined();
    expect(failed.partial).toEqual(['companies']);
  });

  it('a part that fails is named in partial and the rest still answers', async () => {
    ctx = await firmApp();
    railAnswers(ctx.upstream, {
      'billing GET /v1/invoices': 'throw',
      'compliance GET /v1/aml-files': { status: 500, body: {} },
    });
    const res = await get(`/api/firm/v1/clients/${CLIENT}/rail`);
    expect(res.statusCode).toBe(200);
    const rail = res.json();
    expect(rail.partial).toEqual(['aml', 'owed']);
    expect(rail.owed).toBeUndefined();
    expect(rail.aml).toBeUndefined();
    expect(rail.risk).toBeUndefined();
    expect(rail.leadId).toBe(MEMBER);
  });

  it('nothing owed is 0.00; the client read decides 404 and a bad id', async () => {
    ctx = await firmApp();
    railAnswers(ctx.upstream, { 'billing GET /v1/invoices': { status: 200, body: page([]) } });
    const ok = await get(`/api/firm/v1/clients/${CLIENT}/rail`);
    expect(ok.json().owed).toMatchObject({ amount: '0.00', invoices: 0, overdue: false });
    const missing = { type: 'x', title: 'Not found', status: 404, code: 'not_found' };
    ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = { status: 404, body: missing };
    const gone = await get(`/api/firm/v1/clients/${CLIENT}/rail`);
    expect(gone.statusCode).toBe(404);
    expect(gone.json()).toEqual(missing);
    expect((await get('/api/firm/v1/clients/nope/rail')).statusCode).toBe(404);
  });

  it('asks without a session: 401', async () => {
    ctx = await firmApp();
    expect((await get(`/api/firm/v1/clients/${CLIENT}/rail`, {})).statusCode).toBe(401);
  });
});

interface BoardBody {
  sections: { key: string; count?: number; items: { status: { label?: string } }[] }[];
  partial?: string[];
}

describe('onboarding board', () => {
  it('reads one page of each list with the member token and labels the envelopes', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['practice GET /v1/leads'] = {
      status: 200,
      body: page([
        envelope('lead', 'won', {
          data: { name: 'Sample Lead', kind: 'company', clientId: CLIENT },
        }),
      ]),
    };
    ctx.upstream.answers['practice GET /v1/clients'] = {
      status: 200,
      body: page(
        [
          envelope('client', 'prospect', {
            id: CLIENT,
            data: { name: 'Sample Group', kind: 'company' },
          }),
        ],
        { prospect: 1, client: 9 },
      ),
    };
    for (const key of [
      'compliance GET /v1/aml-files',
      'work GET /v1/meetings',
      'practice GET /v1/proposals',
      'practice GET /v1/intake-forms',
    ])
      ctx.upstream.answers[key] = { status: 200, body: page([]) };
    const res = await get('/api/firm/v1/onboarding');
    expect(res.statusCode).toBe(200);
    const body = res.json<BoardBody>();
    expect(body.sections.map((s) => s.key)).toEqual([
      'leads',
      'prospects',
      'meetings',
      'aml-files',
      'proposals',
      'intake-forms',
    ]);
    const prospects = body.sections.find((s) => s.key === 'prospects');
    expect(prospects?.count).toBe(1);
    expect(prospects?.items[0]?.status.label).toBe('Потенциален клиент');
    expect(body.partial).toBeUndefined();
    expect(ctx.upstream.pathOf('practice', '/v1/leads')).toBe('/v1/leads?limit=100');
    expect(ctx.upstream.pathOf('practice', '/v1/clients')).toBe(
      '/v1/clients?status=prospect&limit=100',
    );
    expect(ctx.upstream.pathOf('work', '/v1/meetings')).toBe('/v1/meetings?limit=100');
    expect(ctx.upstream.pathOf('compliance', '/v1/aml-files')).toBe('/v1/aml-files?limit=100');
    expect(ctx.upstream.pathOf('practice', '/v1/intake-forms')).toBe('/v1/intake-forms?limit=100');
  });

  it('passes the leads refusal on unchanged, and degrades the other lists', async () => {
    ctx = await firmApp();
    const denied = {
      type: 'about:blank',
      title: 'Forbidden',
      status: 403,
      code: 'permission_missing',
    };
    ctx.upstream.answers['practice GET /v1/leads'] = { status: 403, body: denied };
    const refused = await get('/api/firm/v1/onboarding');
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toEqual(denied);

    ctx.upstream.answers['practice GET /v1/leads'] = { status: 200, body: page([]) };
    ctx.upstream.answers['work GET /v1/meetings'] = 'throw';
    ctx.upstream.answers['compliance GET /v1/aml-files'] = {
      status: 403,
      body: denied,
    };
    const res = await get('/api/firm/v1/onboarding');
    expect(res.statusCode).toBe(200);
    const body = res.json<BoardBody>();
    expect(body.partial).toEqual(['meetings']);
    const keys = body.sections.map((s) => s.key);
    expect(keys).not.toContain('aml-files');
    expect(keys).toContain('leads');
  });
});

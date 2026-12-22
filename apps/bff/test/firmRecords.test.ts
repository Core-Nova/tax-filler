import { afterEach, describe, expect, it } from 'vitest';
import { RECORD_COPY } from '../src/models/recordCopy.js';
import { RECORD_OWNERS } from '../src/models/records.js';
import {
  CLIENT,
  CSRF,
  JOB,
  KEY,
  MEMBER,
  cookie,
  envelope,
  firmApp,
  memberToken,
  page,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };

/** The members these tests read from a record, a page of records or a problem. */
interface Answer {
  items: { status: { label: string } }[];
  status: { label: string };
  code: string;
}

describe('firm record routes (AX13)', () => {
  it('lists through the owning service: contract filters only, assignee=me is the member id', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['billing GET /v1/invoices'] = {
      status: 200,
      body: page([envelope('invoice', 'overdue')]),
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/invoices?assignee=me&client=${CLIENT}&status=issued,overdue&evil=1`,
      headers: { cookie, 'accept-language': 'en' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<Answer>().items[0]?.status.label).toBe('Overdue');
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'billing',
      token: memberToken,
      call: {
        method: 'GET',
        path: `/v1/invoices?status=issued%2Coverdue&assignee=${MEMBER}&client=${CLIENT}`,
      },
    });
  });

  it('every record type of the contract reaches its owner; an unknown type or a bad id is 404', async () => {
    ctx = await firmApp();
    for (const [type, owner] of Object.entries(RECORD_OWNERS)) {
      const res = await ctx.app.inject({
        method: 'GET',
        url: `/api/firm/v1/${type}/${JOB}`,
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      expect(ctx.upstream.seen.at(-1)).toMatchObject({
        service: owner,
        call: { path: `/v1/${type}/${JOB}` },
      });
    }
    const unknown = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/planets',
      headers: { cookie },
    });
    expect(unknown.statusCode).toBe(404);
    const badId = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/jobs/7',
      headers: { cookie },
    });
    expect(badId.statusCode).toBe(404);
  });

  it('read sets the ETag from the version; create passes the Idempotency-Key and answers 201 with Location', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`work GET /v1/jobs/${JOB}`] = {
      status: 200,
      body: envelope('job', 'review'),
    };
    const read = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/jobs/${JOB}`,
      headers: { cookie },
    });
    expect(read.headers.etag).toBe('"4"');
    expect(read.json<Answer>().status.label).toBe('За преглед');

    ctx.upstream.answers['work POST /v1/jobs'] = { status: 201, body: envelope('job', 'waiting') };
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/jobs',
      headers: { ...write, 'idempotency-key': KEY },
      payload: { title: 'VAT return' },
    });
    expect(created.statusCode).toBe(201);
    expect(created.headers.location).toBe(`/api/firm/v1/jobs/${JOB}`);
    expect(ctx.upstream.seen.at(-1)?.call).toEqual({
      method: 'POST',
      path: '/v1/jobs',
      body: { title: 'VAT return' },
      headers: { 'idempotency-key': KEY },
    });
  });

  it('edit sends a merge patch with If-Match; a stale version comes back unchanged', async () => {
    ctx = await firmApp();
    const stale = {
      type: 'x',
      title: 'Conflict',
      status: 409,
      code: 'record_changed',
      currentVersion: 5,
    };
    ctx.upstream.answers[`work PATCH /v1/jobs/${JOB}`] = { status: 409, body: stale };
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/firm/v1/jobs/${JOB}`,
      headers: { ...write, 'if-match': '"4"', 'content-type': 'application/merge-patch+json' },
      payload: JSON.stringify({ due: null }),
    });
    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toEqual(stale);
    expect(ctx.upstream.seen.at(-1)?.call).toEqual({
      method: 'PATCH',
      path: `/v1/jobs/${JOB}`,
      body: { due: null },
      headers: { 'if-match': '"4"', 'content-type': 'application/merge-patch+json' },
    });
  });
});

describe('firm record routes: the lead pipeline (AF39)', () => {
  it('lists leads with their stage labels and moves one to lost with a reason, bg and en', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['practice GET /v1/leads'] = {
      status: 200,
      body: page([envelope('lead', 'proposal_sent')]),
    };
    const list = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/leads?status=new,contacted',
      headers: { cookie, 'accept-language': 'bg' },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json<Answer>().items[0]?.status.label).toBe('Изпратена оферта');
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/leads?status=new%2Ccontacted');

    ctx.upstream.answers[`practice POST /v1/leads/${JOB}/transitions`] = {
      status: 200,
      body: envelope('lead', 'lost'),
    };
    const lost = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/leads/${JOB}/transitions`,
      headers: { ...write, 'if-match': '"4"', 'accept-language': 'en' },
      payload: { to: 'lost', input: { lostReason: 'price' } },
    });
    expect(lost.statusCode).toBe(200);
    expect(lost.json<Answer>().status.label).toBe('Lost');
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      body: { to: 'lost', input: { lostReason: 'price' } },
    });
  });
});

describe('firm record routes: expiry filters and sending (AF33, AF32)', () => {
  it('lists registers by expiringWithin and KEP certificates by holder', async () => {
    ctx = await firmApp();
    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/poas?expiringWithin=30&entity=${CLIENT}&bad=1`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/poas?entity=${CLIENT}&expiringWithin=30`);
    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/keps?holder=${MEMBER}&expiringWithin=0`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/keps?holder=${MEMBER}&expiringWithin=0`);
    const bad = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/poas?expiringWithin=-1',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('sends a proposal with If-Match and the cover text; a bad channel is 400; the lock problem passes through', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`practice POST /v1/proposals/${JOB}/send`] = {
      status: 200,
      body: envelope('proposal', 'sent'),
    };
    const sent = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/proposals/${JOB}/send`,
      headers: { ...write, 'if-match': '"2"', 'accept-language': 'en' },
      payload: { message: 'Please sign', channel: 'email' },
    });
    expect(sent.statusCode).toBe(200);
    expect(sent.json<Answer>().status.label).toBe('Sent');
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'practice',
      call: {
        method: 'POST',
        path: `/v1/proposals/${JOB}/send`,
        body: { message: 'Please sign', channel: 'email' },
        headers: { 'if-match': '"2"' },
      },
    });
    const bad = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/proposals/${JOB}/send`,
      headers: write,
      payload: { channel: 'fax' },
    });
    expect(bad.statusCode).toBe(400);
    const locked = {
      type: 'x',
      title: 'Locked',
      status: 409,
      code: 'record_locked',
      lockReason: 'proposal_sent',
    };
    ctx.upstream.answers[`practice POST /v1/proposals/${JOB}/send`] = { status: 409, body: locked };
    const again = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/proposals/${JOB}/send`,
      headers: write,
    });
    expect(again.json()).toEqual(locked);
  });
});

describe('inviting a portal contact', () => {
  it('forwards the invite command with If-Match and no body; the answer is labelled; problems pass through', async () => {
    ctx = await firmApp();
    const path = `/v1/portal-access/${JOB}/invite`;
    ctx.upstream.answers[`practice POST ${path}`] = {
      status: 200,
      body: envelope('portal-access', 'invited'),
    };
    const sent = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/portal-access/${JOB}/invite`,
      headers: { ...write, 'if-match': '"3"', 'accept-language': 'en' },
    });
    expect(sent.statusCode).toBe(200);
    expect(sent.json<Answer>().status.label).toBe('Invited');
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'practice',
      call: { method: 'POST', path, headers: { 'if-match': '"3"' } },
    });
    for (const [status, code] of [
      [503, 'identity_unavailable'],
      [409, 'version_conflict'],
      [400, 'validation_failed'],
    ] as const) {
      const problem = { type: 'x', title: 't', status, code };
      ctx.upstream.answers[`practice POST ${path}`] = { status, body: problem };
      const res = await ctx.app.inject({
        method: 'POST',
        url: `/api/firm/v1/portal-access/${JOB}/invite`,
        headers: { ...write, 'if-match': '"3"' },
      });
      expect(res.statusCode).toBe(status);
      expect(res.json()).toEqual(problem);
    }
    const bad = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/portal-access/not-an-id/invite',
      headers: write,
    });
    expect(bad.statusCode).toBe(404);
  });
});

describe('firm record routes: operations and failures (AX13)', () => {
  it('transition, history, bulk and delete reach the service; locked and deny problems pass through', async () => {
    ctx = await firmApp();
    const locked = {
      type: 'x',
      title: 'Locked',
      status: 409,
      code: 'record_locked',
      lockReason: 'job_filed',
    };
    ctx.upstream.answers[`work POST /v1/jobs/${JOB}/transitions`] = { status: 409, body: locked };
    const moved = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/jobs/${JOB}/transitions`,
      headers: { ...write, 'if-match': '4' },
      payload: { to: 'review', input: { reviewerId: MEMBER } },
    });
    expect(moved.json()).toEqual(locked);

    const deny = { type: 'x', title: 'Forbidden', status: 403, code: 'reviewer_must_differ' };
    ctx.upstream.answers[`work DELETE /v1/jobs/${JOB}`] = { status: 403, body: deny };
    const del = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/firm/v1/jobs/${JOB}`,
      headers: { ...write, 'if-match': '"4"' },
    });
    expect(del.statusCode).toBe(403);
    expect(del.json()).toEqual(deny);

    ctx.upstream.answers[`work DELETE /v1/tasks/${JOB}`] = { status: 204, body: undefined };
    const gone = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/firm/v1/tasks/${JOB}`,
      headers: write,
    });
    expect(gone.statusCode).toBe(204);

    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/jobs/${JOB}/history?limit=5&x=1`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/jobs/${JOB}/history?limit=5`);

    const bulk = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/triage-items/bulk',
      headers: write,
      payload: { ids: [JOB], action: 'assign', input: { assignee: MEMBER } },
    });
    expect(bulk.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'conversation',
      call: { path: '/v1/triage-items/bulk' },
    });
  });
});

describe('triage item commands and the overdue filter (AF37)', () => {
  it('passes a command to conversation-service with If-Match and the body, and refuses an unknown one', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/triage-items/${JOB}/wait`,
      headers: { ...write, 'if-match': '"3"' },
      payload: {},
    });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'conversation',
      call: {
        method: 'POST',
        path: `/v1/triage-items/${JOB}/wait`,
        headers: { 'if-match': '"3"' },
      },
    });
    const snooze = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/triage-items/${JOB}/snooze`,
      headers: { ...write, 'if-match': '"3"' },
      payload: { until: '2026-12-20T07:00:00Z' },
    });
    expect(snooze.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      body: { until: '2026-12-20T07:00:00Z' },
    });
    const unknown = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/triage-items/${JOB}/delete-everything`,
      headers: { ...write, 'if-match': '"3"' },
      payload: {},
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('lists the overdue items and nothing else is added to the query', async () => {
    ctx = await firmApp();
    await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/triage-items?overdue=true&evil=1',
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/triage-items?overdue=true');
  });
});

describe('thread states (AF13)', () => {
  it('marks a thread read or unread for the caller and refuses another command', async () => {
    ctx = await firmApp();
    for (const command of ['read', 'unread']) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: `/api/firm/v1/threads/${JOB}/${command}`,
        headers: write,
        payload: {},
      });
      expect(res.statusCode).toBe(200);
      expect(ctx.upstream.seen.at(-1)).toMatchObject({
        service: 'conversation',
        call: { method: 'POST', path: `/v1/threads/${JOB}/${command}` },
      });
    }
    const other = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/threads/${JOB}/delete`,
      headers: write,
      payload: {},
    });
    expect(other.statusCode).toBe(404);
  });

  it('passes the state filters of the thread list and nothing else', async () => {
    ctx = await firmApp();
    await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/threads?waiting=us&unread=true&overdue=true&evil=1',
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(
      '/v1/threads?overdue=true&waiting=us&unread=true',
    );
    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/messages?thread=${JOB}`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/messages?thread=${JOB}`);
    const bad = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/threads?waiting=nobody',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('one thread by id (deep link of the inbox)', () => {
  it('relays the read with the member token and labels the thread', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/threads/' + JOB] = {
      status: 200,
      body: envelope('thread', 'open'),
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/threads/${JOB}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'conversation',
      token: memberToken,
      call: { method: 'GET', path: `/v1/threads/${JOB}` },
    });
  });

  it('answers the 404 of the service (restricted client, other firm, deleted) as it is, and refuses a bad id before calling', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/threads/' + JOB] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const gone = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/threads/${JOB}`,
      headers: { cookie },
    });
    expect(gone.statusCode).toBe(404);
    expect(gone.json<Answer>().code).toBe('not_found');
    const before = ctx.upstream.seen.length;
    const bad = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/threads/not-a-uuid',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(before);
  });

  it('is refused without a session', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({ method: 'GET', url: `/api/firm/v1/threads/${JOB}` });
    expect(res.statusCode).toBe(401);
  });
});

describe('firm record routes: validation, CSRF and service failures (AX13)', () => {
  it('validates shapes before calling anyone', async () => {
    ctx = await firmApp();
    const cases = [
      {
        method: 'PATCH',
        url: `/api/firm/v1/jobs/${JOB}`,
        headers: { ...write, 'if-match': 'yesterday' },
        payload: {},
      },
      {
        method: 'POST',
        url: '/api/firm/v1/jobs',
        headers: { ...write, 'idempotency-key': 'k1' },
        payload: {},
      },
      {
        method: 'POST',
        url: `/api/firm/v1/jobs/${JOB}/transitions`,
        headers: write,
        payload: { input: {} },
      },
      {
        method: 'POST',
        url: '/api/firm/v1/jobs/bulk',
        headers: write,
        payload: { ids: [], action: 'x' },
      },
      { method: 'GET', url: '/api/firm/v1/jobs?limit=500', headers: { cookie } },
    ] as const;
    for (const c of cases) {
      const res = await ctx.app.inject(c as never);
      expect(res.statusCode, c.url).toBe(400);
    }
    const malformed = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/firm/v1/jobs/${JOB}`,
      headers: { ...write, 'content-type': 'application/merge-patch+json' },
      payload: '{not json',
    });
    expect(malformed.statusCode).toBe(400);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('a cookie session needs the CSRF header on changes; a bearer token does not', async () => {
    ctx = await firmApp();
    const noCsrf = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/jobs',
      headers: { cookie },
      payload: {},
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json<Answer>().code).toBe('csrf_token_invalid');
    const bearer = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/jobs',
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {},
    });
    expect(bearer.statusCode).toBe(200);
    expect(ctx.upstream.seen).toHaveLength(1);
  });

  it('service failures: 5xx and no answer are 502, 503 audit_unavailable stays, 401 is never the caller', async () => {
    ctx = await firmApp();
    const url = `/api/firm/v1/jobs/${JOB}`;
    const answers = [
      [{ status: 500, body: { code: 'internal', detail: 'stack' } }, 502, 'upstream_error'],
      ['throw', 502, 'upstream_unavailable'],
      [{ status: 503, body: { code: 'audit_unavailable', status: 503 } }, 503, 'audit_unavailable'],
      [{ status: 401, body: { code: 'invalid_token' } }, 502, 'upstream_error'],
    ] as const;
    for (const [answer, status, code] of answers) {
      ctx.upstream.answers[`work GET /v1/jobs/${JOB}`] = answer as never;
      const res = await ctx.app.inject({ method: 'GET', url, headers: { cookie } });
      expect(res.statusCode).toBe(status);
      expect(res.json<Answer>().code).toBe(code);
      expect(JSON.stringify(res.json())).not.toContain('stack');
    }
  });
});

describe('record copy (AX13)', () => {
  it('has bg and en copy for every status the BFF itself names in a title or label', () => {
    const incomplete = Object.entries(RECORD_COPY).filter(([, c]) => !c.bg || !c.en);
    expect(incomplete).toEqual([]);
  });
});

describe('who may file for an entity (AF33)', () => {
  it('passes the view of practice-service on with the member token; the authority is checked; problems pass through', async () => {
    ctx = await firmApp();
    const path = `/v1/entities/${JOB}/filing-authority`;
    const view = {
      entityId: JOB,
      authority: 'nssi',
      asOf: '2026-12-18',
      filers: [],
      firmPower: null,
    };
    ctx.upstream.answers[`practice GET ${path}`] = { status: 200, body: view };
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/entities/${JOB}/filing-authority?authority=nssi`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(view);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'practice',
      call: { method: 'GET', path: `${path}?authority=nssi` },
    });
    ctx.upstream.answers[`practice GET ${path}`] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const off = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/entities/${JOB}/filing-authority`,
      headers: { cookie },
    });
    expect(off.statusCode).toBe(404);
    const bad = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/entities/${JOB}/filing-authority?authority=customs`,
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
    const notAnId = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/entities/nope/filing-authority',
      headers: { cookie },
    });
    expect(notAnId.statusCode).toBe(404);
  });
});

describe('firm record routes: automation rules and tasks made by hand (Settings → Automations, New task)', () => {
  const rule = {
    name: 'Tell the team',
    trigger: { event: 'job.status_changed', afterDays: 2 },
    conditions: [{ field: 'to', op: 'eq', value: 'filed' }],
    action: {
      command: 'notify.requested',
      params: { eventKey: 'work.automation', recipients: 'job_members' },
    },
  };

  it('creates, edits, pauses and deletes a rule at work-service, labelled in the member language', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work POST /v1/automations'] = {
      status: 201,
      body: envelope('automation', 'on', { data: rule }),
    };
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/automations',
      headers: { ...write, 'idempotency-key': KEY, 'accept-language': 'en' },
      payload: rule,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json<Answer>().status.label).toBe('On');
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      path: '/v1/automations',
      body: rule,
    });

    ctx.upstream.answers[`work PATCH /v1/automations/${JOB}`] = {
      status: 200,
      body: envelope('automation', 'on', { data: rule }),
    };
    await ctx.app.inject({
      method: 'PATCH',
      url: `/api/firm/v1/automations/${JOB}`,
      headers: { ...write, 'if-match': '"4"', 'content-type': 'application/merge-patch+json' },
      payload: JSON.stringify({ name: 'Tell everyone', repeatEveryDays: null }),
    });
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PATCH',
      path: `/v1/automations/${JOB}`,
      body: { name: 'Tell everyone', repeatEveryDays: null },
      headers: { 'if-match': '"4"' },
    });

    ctx.upstream.answers[`work POST /v1/automations/${JOB}/transitions`] = {
      status: 200,
      body: envelope('automation', 'off', { data: rule }),
    };
    const paused = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/automations/${JOB}/transitions`,
      headers: { ...write, 'if-match': '"4"' },
      payload: { to: 'off' },
    });
    expect(paused.json<Answer>().status.label).toBe('Изключена');

    ctx.upstream.answers[`work DELETE /v1/automations/${JOB}`] = { status: 204, body: undefined };
    const gone = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/firm/v1/automations/${JOB}`,
      headers: { ...write, 'if-match': '"4"' },
    });
    expect(gone.statusCode).toBe(204);
  });

  it("passes work-service's refusal of a member without automation.manage through", async () => {
    ctx = await firmApp();
    const deny = { type: 'x', title: 'Forbidden', status: 403, code: 'permission_missing' };
    ctx.upstream.answers['work POST /v1/automations'] = { status: 403, body: deny };
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/automations',
      headers: write,
      payload: rule,
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual(deny);
  });

  it('creates a task by hand and lists one member tasks by assignee', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work POST /v1/tasks'] = {
      status: 201,
      body: envelope('task', 'open', { data: { title: 'Call the bank' } }),
    };
    const body = {
      title: 'Call the bank',
      source: 'manual',
      priority: 'normal',
      assigneeId: MEMBER,
    };
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/tasks',
      headers: write,
      payload: body,
    });
    expect(created.statusCode).toBe(201);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      path: '/v1/tasks',
      body,
    });

    ctx.upstream.answers['work GET /v1/tasks'] = {
      status: 200,
      body: page([envelope('task', 'open', { data: { title: 'Call the bank' } })]),
    };
    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/tasks?assignee=${MEMBER}&limit=100`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/tasks?assignee=${MEMBER}&limit=100`);
  });
});

describe('firm record routes: an entity size class (AF41)', () => {
  const sized = { sizeClass: 'small', sizeClassAsOf: '2025-12-31' };
  const entityData = { clientId: CLIENT, name: 'Example Ltd', entityKind: 'company', ...sized };

  it('passes the size class and its date to practice on create and edit, and back on read', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['practice POST /v1/entities'] = {
      status: 201,
      body: envelope('entity', 'active', { data: entityData }),
    };
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/entities',
      headers: { ...write, 'idempotency-key': KEY },
      payload: entityData,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json<{ data: Record<string, unknown> }>().data).toMatchObject(sized);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      path: '/v1/entities',
      body: entityData,
    });

    ctx.upstream.answers[`practice PATCH /v1/entities/${JOB}`] = {
      status: 200,
      body: envelope('entity', 'active', { data: { ...entityData, sizeClass: 'medium' } }),
    };
    const edited = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/firm/v1/entities/${JOB}`,
      headers: { ...write, 'if-match': '"4"', 'content-type': 'application/merge-patch+json' },
      payload: JSON.stringify({ sizeClass: 'medium', sizeClassAsOf: '2026-12-31' }),
    });
    expect(edited.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({
      sizeClass: 'medium',
      sizeClassAsOf: '2026-12-31',
    });

    ctx.upstream.answers[`practice GET /v1/entities/${JOB}`] = {
      status: 200,
      body: envelope('entity', 'active', { data: entityData }),
    };
    const read = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/entities/${JOB}`,
      headers: { cookie },
    });
    expect(read.json<{ data: Record<string, unknown> }>().data).toMatchObject(sized);
  });

  it('passes a refusal of practice back unchanged', async () => {
    ctx = await firmApp();
    const refused = {
      type: 'x',
      title: 'Validation failed',
      status: 400,
      code: 'validation_failed',
      errors: [{ field: 'sizeClassAsOf', code: 'required' }],
    };
    ctx.upstream.answers[`practice PATCH /v1/entities/${JOB}`] = { status: 400, body: refused };
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/firm/v1/entities/${JOB}`,
      headers: { ...write, 'if-match': '"4"', 'content-type': 'application/merge-patch+json' },
      payload: JSON.stringify({ sizeClass: 'small' }),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual(refused);
  });
});

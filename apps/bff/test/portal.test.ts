import { afterEach, describe, expect, it } from 'vitest';
import type { PortalAccessChanged } from '../src/models/portal.js';
import { chooseClient, dayOf, yearOf } from '../src/services/portal.js';
import {
  CLIENT,
  CSRF,
  FILE_KEY,
  FIRM,
  JOB,
  KEY,
  MEMBER,
  OTHER_FIRM,
  cookie,
  envelope,
  firmApp,
  jwt,
  memberToken,
  page,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const contactToken = jwt({ ws: FIRM, ws_roles: ['contact'] });
const write = { cookie, 'x-csrf-token': CSRF };
const OTHER_CLIENT = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const ENTITY = '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e';
const ACCESS = '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f';
const CONTACT = '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a';

const access = (over: Partial<PortalAccessChanged> = {}): PortalAccessChanged => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: ACCESS,
  clientId: CLIENT,
  contactId: CONTACT,
  accountId: MEMBER,
  active: true,
  rights: ['pay', 'upload', 'approve'],
  entityIds: [],
  ...over,
});

/** A BFF whose session holds a contact token, with one active portal access to CLIENT. */
async function portalApp(token = contactToken) {
  const app = await firmApp(token);
  await app.portalAccess.apply(access());
  return app;
}

describe('portal gate (AX13 slice B)', () => {
  it('a firm member, a contact without an active access, or no session cannot use the portal', async () => {
    ctx = await firmApp(memberToken);
    await ctx.portalAccess.apply(access());
    const member = await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } });
    expect(member.statusCode).toBe(404);
    await ctx.app.close();

    ctx = await firmApp(contactToken);
    const noAccess = await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } });
    expect(noAccess.statusCode).toBe(404);
    const anonymous = await ctx.app.inject({ url: '/api/portal/v1/home' });
    expect(anonymous.statusCode).toBe(401);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('a contact token never reaches the firm module', async () => {
    ctx = await portalApp();
    const res = await ctx.app.inject({ url: '/api/firm/v1/today', headers: { cookie } });
    expect(res.statusCode).toBe(404);
  });

  it('an access of another firm, a deactivated or an older event leaves the contact out', async () => {
    ctx = await firmApp(contactToken);
    await ctx.portalAccess.apply(access({ firmId: OTHER_FIRM }));
    expect(
      (await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } })).statusCode,
    ).toBe(404);
    await ctx.portalAccess.apply(access({ portalAccessId: KEY }));
    await ctx.portalAccess.apply(
      access({ portalAccessId: KEY, active: false, occurredAt: '2026-12-09T10:00:00Z' }),
    );
    await ctx.portalAccess.apply(
      access({ portalAccessId: KEY, occurredAt: '2026-12-09T09:30:00Z' }),
    );
    expect(
      (await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } })).statusCode,
    ).toBe(404);
  });

  it('a changing request with the cookie needs the CSRF token', async () => {
    ctx = await portalApp();
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/invoices/${JOB}/pay`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('csrf_token_invalid');
  });
});

describe('portal home order (AF51)', () => {
  it('home: the first task, the others waiting in rank order, and the latest line from the firm', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = {
      status: 200,
      body: page([
        envelope('invoice', 'issued', { id: ENTITY, data: { number: '2', dueDate: '2026-12-30' } }),
        envelope('invoice', 'issued', { id: JOB, data: { number: '3', kind: 'credit_note' } }),
        envelope('invoice', 'overdue', {
          id: ACCESS,
          data: { number: '1', dueDate: '2026-12-01' },
        }),
      ]),
    };
    ctx.upstream.answers['conversation GET /v1/messages'] = {
      status: 200,
      body: page([
        envelope('message', 'received', {
          id: KEY,
          data: { body: 'Hello', authorKind: 'firm', sentAt: '2026-12-08T10:00:00Z' },
        }),
        envelope('message', 'sent', {
          id: CONTACT,
          data: { body: 'Thanks', authorKind: 'contact', sentAt: '2026-12-09T08:00:00Z' },
        }),
      ]),
    };
    const res = await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } });
    const home = res.json();
    expect(home.first.id).toBe(ACCESS);
    expect(home.waiting.map((t: { id: string }) => t.id)).toEqual([ENTITY]);
    expect(home.todos.map((t: { id: string }) => t.id)).toEqual([ACCESS, ENTITY]);
    expect(home.latest).toEqual({ id: KEY, preview: 'Hello', sentAt: '2026-12-08T10:00:00Z' });
    expect(home.partial).toBeUndefined();
    expect(ctx.upstream.pathOf('conversation', '/v1/messages')).toContain(`client=${CLIENT}`);
  });

  it('home: a chat that does not answer is partial; the to-dos still come', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = {
      status: 200,
      body: page([envelope('invoice', 'overdue', { data: { number: '1' } })]),
    };
    ctx.upstream.answers['conversation GET /v1/messages'] = 'throw';
    const home = (await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } })).json();
    expect(home.first.id).toBe(JOB);
    expect(home.latest).toBeUndefined();
    expect(home.partial).toEqual(['messages']);
  });
});

/** A synthetic document request with one missing required line, one received and one optional. */
function request(over: Record<string, unknown> = {}) {
  return {
    id: ENTITY,
    clientId: CLIENT,
    status: 'sent',
    due: '2026-12-20',
    lines: [
      { id: ACCESS, title: 'Sample statement', required: true, received: false },
      { id: CONTACT, title: 'Sample receipt', required: true, received: true },
      { id: KEY, title: 'Sample extra', required: false, received: false },
    ],
    ...over,
  };
}

describe('portal home document requests', () => {
  it('home: a request_item to-do per missing required line, ranked before payments', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = {
      status: 200,
      body: page([envelope('invoice', 'issued', { id: JOB, data: { number: '2' } })]),
    };
    ctx.upstream.answers['work GET /v1/portal/requests'] = {
      status: 200,
      body: { items: [request(), request({ id: OTHER_CLIENT, status: 'complete' })] },
    };
    const home = (await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } })).json();
    expect(home.first).toEqual({
      kind: 'request_item',
      id: ENTITY,
      itemId: ACCESS,
      title: 'Sample statement',
      due: '2026-12-20',
      actions: [],
    });
    expect(home.todos.map((t: { kind: string }) => t.kind)).toEqual(['request_item', 'pay']);
    expect(home.partial).toBeUndefined();
  });

  it('home: the flag off (404) adds nothing; a request of another client group is left out', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['work GET /v1/portal/requests'] = { status: 404, body: undefined };
    const off = (await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } })).json();
    expect(off.todos).toEqual([]);
    expect(off.partial).toBeUndefined();
    ctx.upstream.answers['work GET /v1/portal/requests'] = {
      status: 200,
      body: { items: [request({ clientId: OTHER_CLIENT })] },
    };
    const url = `/api/portal/v1/home?client=${CLIENT}`;
    const other = (await ctx.app.inject({ url, headers: { cookie } })).json();
    expect(other.todos).toEqual([]);
  });

  it('home: work down is partial (requests); the payments still come', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = {
      status: 200,
      body: page([envelope('invoice', 'overdue', { data: { number: '1' } })]),
    };
    ctx.upstream.answers['work GET /v1/portal/requests'] = 'throw';
    const home = (await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } })).json();
    expect(home.first.kind).toBe('pay');
    expect(home.partial).toEqual(['requests']);
  });
});

describe('portal routes (AX13 slice B)', () => {
  it('home: a pay to-do per invoice with something to pay, labelled', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = {
      status: 200,
      body: page([
        envelope('invoice', 'overdue', { data: { number: '0000000007', dueDate: '2026-12-01' } }),
        envelope('invoice', 'paid', { id: KEY }),
      ]),
    };
    const res = await ctx.app.inject({
      url: '/api/portal/v1/home',
      headers: { cookie, 'accept-language': 'en' },
    });
    expect(res.statusCode).toBe(200);
    const pay = {
      kind: 'pay',
      id: JOB,
      title: '0000000007',
      due: '2026-12-01',
      status: { key: 'overdue', tone: 'info', label: 'Overdue' },
      actions: [],
    };
    expect(res.json()).toEqual({ todos: [pay], first: pay, waiting: [] });
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'billing', token: contactToken });
  });

  it('home: billing down is partial, never a failed page', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['billing GET /v1/portal/invoices'] = 'throw';
    const res = await ctx.app.inject({ url: '/api/portal/v1/home', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ todos: [], waiting: [], partial: ['pay'] });
  });

  it('upload: registers the file with document-service and answers where to PUT', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['document POST /v1/files'] = {
      status: 201,
      body: {
        ...envelope('file', 'uploading', { id: KEY }),
        upload: {
          uploadUrl: 'http://s3.local/put',
          method: 'PUT',
          headers: { 'content-type': 'application/pdf' },
          expiresAt: '2026-12-09T10:10:00Z',
        },
      },
    };
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/requests/${JOB}/items/${ENTITY}/upload`,
      headers: write,
      payload: { fileName: 'statement.pdf', contentType: 'application/pdf', size: 1200 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      uploadUrl: 'http://s3.local/put',
      headers: { 'content-type': 'application/pdf' },
      expiresAt: '2026-12-09T10:10:00Z',
      fileId: KEY,
    });
    expect(ctx.upstream.seen.find((s) => s.service === 'document')?.call).toMatchObject({
      method: 'POST',
      path: '/v1/files',
      headers: { 'idempotency-key': FILE_KEY },
      body: {
        clientId: CLIENT,
        year: 2026,
        source: 'portal',
        shared: true,
        requestId: JOB,
        requestItemId: ENTITY,
        name: 'statement.pdf',
      },
    });
  });
});

describe('portal routes: upload (AX13 slice B)', () => {
  it('upload: a line of the checklist carries its kind and period to document-service (AF09)', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['work GET /v1/portal/requests'] = {
      status: 200,
      body: {
        items: [
          {
            id: JOB,
            clientId: CLIENT,
            lines: [
              { id: ENTITY, title: 'Bank statements', kind: 'bank_statements', period: '2026-11' },
              { id: KEY, title: 'Other' },
            ],
          },
        ],
      },
    };
    ctx.upstream.answers['document POST /v1/files'] = {
      status: 201,
      body: {
        ...envelope('file', 'uploading', { id: KEY }),
        upload: { uploadUrl: 'http://s3.local/put', expiresAt: 'x' },
      },
    };
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/requests/${JOB}/items/${ENTITY}/upload`,
      headers: write,
      payload: { fileName: 'statement.pdf', contentType: 'application/pdf', size: 1200 },
    });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen.find((s) => s.service === 'document')?.call.body).toMatchObject({
      kind: 'bank_statements',
      period: '2026-11',
      requestItemId: ENTITY,
    });
    expect(ctx.upstream.seen.find((s) => s.service === 'work')?.token).toBe(contactToken);
  });

  it('upload: a line the list does not hold is uploaded without a kind (to sort)', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['work GET /v1/portal/requests'] = { status: 404, body: undefined };
    ctx.upstream.answers['document POST /v1/files'] = {
      status: 201,
      body: {
        ...envelope('file', 'uploading', { id: KEY }),
        upload: { uploadUrl: 'http://s3.local/put', expiresAt: 'x' },
      },
    };
    await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/requests/${JOB}/items/${ENTITY}/upload`,
      headers: write,
      payload: { fileName: 'a.pdf', contentType: 'application/pdf', size: 10 },
    });
    const body = ctx.upstream.seen.find((s) => s.service === 'document')?.call.body as Record<
      string,
      unknown
    >;
    expect(body).not.toHaveProperty('kind');
    expect(body).not.toHaveProperty('period');
  });
});

describe('portal routes: requests and refusals (AX13 slice B)', () => {
  it('requests: the checklist of the contact, narrowed to the client asked for, passed on from work-service', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['work GET /v1/portal/requests'] = {
      status: 200,
      body: {
        items: [
          { id: JOB, clientId: CLIENT, status: 'sent', lines: [] },
          { id: KEY, clientId: OTHER_CLIENT, status: 'sent', lines: [] },
        ],
      },
    };
    const all = await ctx.app.inject({ url: '/api/portal/v1/requests', headers: { cookie } });
    expect(all.statusCode).toBe(200);
    expect(all.json().items).toHaveLength(2);
    const one = await ctx.app.inject({
      url: `/api/portal/v1/requests?client=${CLIENT}`,
      headers: { cookie },
    });
    expect(one.json().items.map((r: { id: string }) => r.id)).toEqual([JOB]);
    const other = await ctx.app.inject({
      url: `/api/portal/v1/requests?client=${OTHER_CLIENT}`,
      headers: { cookie },
    });
    expect(other.statusCode).toBe(404);
    ctx.upstream.answers['work GET /v1/portal/requests'] = { status: 404, body: undefined };
    const off = await ctx.app.inject({ url: '/api/portal/v1/requests', headers: { cookie } });
    expect(off.statusCode).toBe(404);
  });

  it('upload: a refusal of document-service passes through unchanged', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['document POST /v1/files'] = {
      status: 422,
      body: { status: 422, code: 'unsupported_content_type', title: 'x', type: 'x' },
    };
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/requests/${JOB}/items/${ENTITY}/upload`,
      headers: { ...write, 'idempotency-key': KEY },
      payload: { fileName: 'x.exe', contentType: 'application/x-msdownload', size: 1 },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('unsupported_content_type');
    expect(ctx.upstream.seen.find((s) => s.service === 'document')?.call.headers).toEqual({
      'idempotency-key': KEY,
    });
  });
});

const FILE = 'a1b2c3d4-0e1f-4a2b-8c3d-4e5f6a7b8c9d';

function complete(over: Record<string, unknown> = {}) {
  return {
    method: 'POST' as const,
    url: `/api/portal/v1/requests/${JOB}/items/${ENTITY}/upload/complete`,
    headers: write,
    payload: { fileId: FILE, ...over },
  };
}

function own(data: Record<string, unknown> = {}) {
  return {
    status: 200,
    body: envelope('file', 'uploading', {
      id: FILE,
      data: {
        source: 'portal',
        clientId: CLIENT,
        requestId: JOB,
        requestItemId: ENTITY,
        uploadedBy: MEMBER,
        ...data,
      },
    }),
  };
}

describe('portal upload completion', () => {
  it("completes the contact's own upload for this request and item", async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`document GET /v1/files/${FILE}`] = own();
    ctx.upstream.answers[`document POST /v1/files/${FILE}/complete`] = {
      status: 200,
      body: envelope('file', 'received'),
    };
    const res = await ctx.app.inject(complete());
    expect(res.statusCode).toBe(200);
    expect(res.json().status.key).toBe('received');
    expect(ctx.upstream.seen.map((s) => s.call.path)).toEqual([
      `/v1/files/${FILE}`,
      `/v1/files/${FILE}/complete`,
    ]);
  });

  it.each([
    ['another contact', { uploadedBy: 'someone-else' }],
    ['another request', { requestId: ENTITY }],
    ['another item', { requestItemId: JOB }],
    ['another client group', { clientId: OTHER_CLIENT }],
    ['a file the firm filed', { source: 'manual' }],
  ])('refuses %s with 404 and completes nothing', async (_name, data) => {
    ctx = await portalApp();
    ctx.upstream.answers[`document GET /v1/files/${FILE}`] = own(data);
    const res = await ctx.app.inject(complete());
    expect(res.statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(1);
  });

  it('passes on document-service refusals, and rejects a bad body or a foreign client', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`document GET /v1/files/${FILE}`] = { status: 404, body: undefined };
    expect((await ctx.app.inject(complete())).statusCode).toBe(404);
    ctx.upstream.answers[`document GET /v1/files/${FILE}`] = own();
    ctx.upstream.answers[`document POST /v1/files/${FILE}/complete`] = {
      status: 422,
      body: { status: 422, code: 'size_mismatch', title: 'x', type: 'x' },
    };
    const refused = await ctx.app.inject(complete());
    expect(refused.statusCode).toBe(422);
    expect(refused.json().code).toBe('size_mismatch');
    expect((await ctx.app.inject(complete({ fileId: 'nope' }))).statusCode).toBe(400);
    const foreign = await ctx.app.inject({
      ...complete(),
      url: `${complete().url}?client=${OTHER_CLIENT}`,
    });
    expect(foreign.statusCode).toBe(404);
  });
});

describe('portal routes: approvals (AX13 slice B)', () => {
  it('approval answer: comment becomes the question, If-Match passes on; a question needs a comment', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`work POST /v1/approvals/${JOB}/answer`] = {
      status: 200,
      body: envelope('approval', 'query'),
    };
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/approvals/${JOB}`,
      headers: { ...write, 'if-match': '"3"', 'accept-language': 'en' },
      payload: { answer: 'question', comment: 'Why is the tax higher?' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status.label).toBeTruthy();
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      headers: { 'if-match': '"3"' },
      body: { answer: 'question', question: 'Why is the tax higher?' },
    });
    const bad = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/approvals/${JOB}`,
      headers: write,
      payload: { answer: 'question' },
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('portal routes: invoices and conversation (AX13 slice B)', () => {
  it('invoices, one invoice and pay go to billing-service portal operations', async () => {
    ctx = await portalApp();
    ctx.upstream.answers[`billing POST /v1/portal/invoices/${JOB}/checkout`] = {
      status: 200,
      body: { checkoutUrl: 'https://pay.example/c/1' },
    };
    await ctx.app.inject({ url: '/api/portal/v1/invoices?limit=5&x=1', headers: { cookie } });
    await ctx.app.inject({ url: `/api/portal/v1/invoices/${JOB}`, headers: { cookie } });
    const pay = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/invoices/${JOB}/pay`,
      headers: write,
    });
    expect(pay.json()).toEqual({ checkoutUrl: 'https://pay.example/c/1' });
    expect(ctx.upstream.seen.map((s) => `${s.call.method} ${s.call.path}`)).toEqual([
      'GET /v1/portal/invoices?limit=5',
      `GET /v1/portal/invoices/${JOB}`,
      `POST /v1/portal/invoices/${JOB}/checkout`,
    ]);
  });

  it('messages and documents read the client group of the contact; a message goes to its chat', async () => {
    ctx = await portalApp();
    await ctx.app.inject({ url: '/api/portal/v1/messages', headers: { cookie } });
    await ctx.app.inject({ url: '/api/portal/v1/documents?q=bank', headers: { cookie } });
    const sent = await ctx.app.inject({
      method: 'POST',
      url: '/api/portal/v1/messages',
      headers: write,
      payload: { body: 'Hello' },
    });
    expect(sent.statusCode).toBe(200);
    expect(ctx.upstream.seen.map((s) => `${s.service} ${s.call.method} ${s.call.path}`)).toEqual([
      `conversation GET /v1/messages?client=${CLIENT}`,
      `document GET /v1/files?client=${CLIENT}&q=bank`,
      'conversation POST /v1/messages',
    ]);
    expect(ctx.upstream.seen[2]?.call.body).toEqual({ clientId: CLIENT, body: 'Hello' });
  });

  it("two client groups: client is required, and must be one of the contact's", async () => {
    ctx = await portalApp();
    await ctx.portalAccess.apply(
      access({ portalAccessId: KEY, clientId: OTHER_CLIENT, entityIds: [ENTITY] }),
    );
    const ambiguous = await ctx.app.inject({ url: '/api/portal/v1/messages', headers: { cookie } });
    expect(ambiguous.statusCode).toBe(400);
    expect(ambiguous.json().code).toBe('client_required');
    const foreign = await ctx.app.inject({
      url: `/api/portal/v1/documents?client=${JOB}`,
      headers: { cookie },
    });
    expect(foreign.statusCode).toBe(404);
    const named = await ctx.app.inject({
      url: `/api/portal/v1/messages?client=${OTHER_CLIENT}`,
      headers: { cookie },
    });
    expect(named.statusCode).toBe(200);
    await ctx.app.inject({
      method: 'POST',
      url: '/api/portal/v1/messages',
      headers: write,
      payload: { body: 'Hi', entityId: ENTITY },
    });
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({ clientId: OTHER_CLIENT, body: 'Hi' });
    expect(ctx.upstream.seen).toHaveLength(2);
  });
});

describe('portal away notice (AF05)', () => {
  it("asks conversation-service for the contact's own client with the contact token and passes the notice on", async () => {
    ctx = await portalApp();
    const notice = { away: true, memberId: MEMBER, coverId: JOB, until: '2026-12-10' };
    ctx.upstream.answers['conversation GET /v1/away'] = { status: 200, body: notice };
    const res = await ctx.app.inject({ url: '/api/portal/v1/away', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(notice);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'conversation',
      token: contactToken,
      call: { method: 'GET', path: `/v1/away?client=${CLIENT}` },
    });
  });

  it('a client the contact has no access to never reaches the service', async () => {
    ctx = await portalApp();
    const res = await ctx.app.inject({
      url: `/api/portal/v1/away?client=${OTHER_CLIENT}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

describe('portal feedback (AF43)', () => {
  const FEEDBACK = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const asked = {
    pending: {
      id: FEEDBACK,
      kind: 'job',
      subjectId: JOB,
      clientId: CLIENT,
      requestedAt: '2026-12-09T09:00:00Z',
    },
    recent: null,
  };

  it('the prompt and the rating go to conversation-service with the contact token, the comment passes on unread', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['conversation GET /v1/feedback/prompt'] = { status: 200, body: asked };
    const prompt = await ctx.app.inject({
      url: '/api/portal/v1/feedback/prompt',
      headers: { cookie },
    });
    expect(prompt.statusCode).toBe(200);
    expect(prompt.json()).toEqual(asked);

    ctx.upstream.answers[`conversation PUT /v1/feedback/${FEEDBACK}`] = {
      status: 200,
      body: { ...asked.pending, score: 5 },
    };
    const rated = await ctx.app.inject({
      method: 'PUT',
      url: `/api/portal/v1/feedback/${FEEDBACK}`,
      headers: write,
      payload: { score: 5, comment: 'Example comment' },
    });
    expect(rated.statusCode).toBe(200);
    expect(rated.json().score).toBe(5);
    expect(ctx.upstream.seen.map((s) => `${s.service} ${s.call.method} ${s.call.path}`)).toEqual([
      'conversation GET /v1/feedback/prompt',
      `conversation PUT /v1/feedback/${FEEDBACK}`,
    ]);
    expect(ctx.upstream.seen[1]?.call.body).toEqual({ score: 5, comment: 'Example comment' });
  });

  it('a score outside 1 to 5, extra fields or a long comment are 400 and never reach the service; closed and flag-off answers come back', async () => {
    ctx = await portalApp();
    for (const payload of [
      { score: 0 },
      { score: 6 },
      { score: 3.5 },
      {},
      { score: 3, x: 1 },
      { score: 3, comment: 'x'.repeat(501) },
    ]) {
      const res = await ctx.app.inject({
        method: 'PUT',
        url: `/api/portal/v1/feedback/${FEEDBACK}`,
        headers: write,
        payload,
      });
      expect(res.statusCode).toBe(400);
    }
    expect(
      (
        await ctx.app.inject({
          method: 'PUT',
          url: '/api/portal/v1/feedback/nope',
          headers: write,
          payload: { score: 4 },
        })
      ).statusCode,
    ).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);

    const closed = { type: 'x', title: 'Conflict', status: 409, code: 'feedback_closed' };
    ctx.upstream.answers[`conversation PUT /v1/feedback/${FEEDBACK}`] = {
      status: 409,
      body: closed,
    };
    const late = await ctx.app.inject({
      method: 'PUT',
      url: `/api/portal/v1/feedback/${FEEDBACK}`,
      headers: write,
      payload: { score: 4 },
    });
    expect(late.statusCode).toBe(409);
    expect(late.json()).toEqual(closed);
    ctx.upstream.answers['conversation GET /v1/feedback/prompt'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    expect(
      (await ctx.app.inject({ url: '/api/portal/v1/feedback/prompt', headers: { cookie } }))
        .statusCode,
    ).toBe(404);
  });

  it('a firm member cannot use the portal feedback routes', async () => {
    ctx = await firmApp(memberToken);
    await ctx.portalAccess.apply(access());
    expect(
      (await ctx.app.inject({ url: '/api/portal/v1/feedback/prompt', headers: { cookie } }))
        .statusCode,
    ).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });
});

describe('portal routes: entities, account, not offered (AX13 slice B)', () => {
  it('entities: per client group from practice-service, narrowed to the access; a refusal passes on', async () => {
    ctx = await portalApp();
    await ctx.portalAccess.apply(
      access({ portalAccessId: KEY, clientId: OTHER_CLIENT, entityIds: [ENTITY] }),
    );
    const entities = [
      { id: ENTITY, name: 'Sample Trade EOOD', kind: 'company' },
      { id: KEY, name: 'Other', kind: 'person' },
    ];
    for (const clientId of [CLIENT, OTHER_CLIENT])
      ctx.upstream.answers[`practice GET /v1/portal/clients/${clientId}/entities`] = {
        status: 200,
        body: { items: entities.map((e) => ({ ...e, clientId })) },
      };
    const res = await ctx.app.inject({ url: '/api/portal/v1/entities', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([
      { id: ENTITY, clientId: CLIENT, name: 'Sample Trade EOOD', kind: 'company' },
      { id: KEY, clientId: CLIENT, name: 'Other', kind: 'person' },
      { id: ENTITY, clientId: OTHER_CLIENT, name: 'Sample Trade EOOD', kind: 'company' },
    ]);
    ctx.upstream.answers[`practice GET /v1/portal/clients/${CLIENT}/entities`] = {
      status: 403,
      body: { status: 403, code: 'permission_missing', title: 'x', type: 'x' },
    };
    const refused = await ctx.app.inject({ url: '/api/portal/v1/entities', headers: { cookie } });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('permission_missing');
  });

  it('account names the contact; operations no service offers yet are 501', async () => {
    ctx = await portalApp();
    const account = await ctx.app.inject({ url: '/api/portal/v1/account', headers: { cookie } });
    expect(account.json()).toEqual({ contactId: CONTACT });
    for (const [method, url] of [
      ['GET', '/api/portal/v1/meetings'],
      ['POST', '/api/portal/v1/colleagues'],
      ['POST', '/api/portal/v1/changes'],
    ] as const) {
      const res = await ctx.app.inject({ method, url, headers: write, payload: {} });
      expect(res.statusCode).toBe(501);
      expect(res.json().code).toBe('not_implemented');
    }
    expect(ctx.upstream.seen).toEqual([]);
  });
});

describe('portal helpers', () => {
  it('chooseClient prefers the named client, then the entity, then the only one', () => {
    const a = { ...access(), accessId: ACCESS, at: '' } as never;
    expect(chooseClient([a], undefined)).toEqual({ ok: true, clientId: CLIENT });
    expect(chooseClient([a], OTHER_CLIENT)).toEqual({ ok: false, code: 'not_found' });
    expect(chooseClient([], undefined)).toEqual({ ok: false, code: 'client_required' });
  });

  it("a portal upload on new year's night in Sofia is filed in the new year", () => {
    expect(yearOf(Date.parse('2026-12-31T22:30:00Z'))).toBe(2027);
    expect(dayOf(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
    expect(dayOf(new Date('2026-07-01T20:59:00Z'))).toBe('2026-07-01');
  });
});

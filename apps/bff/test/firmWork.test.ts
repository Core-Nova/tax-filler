import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, JOB, KEY, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const checklist = { jobId: JOB, version: 2, items: [{ text: 'Collect invoices', done: false }] };
const REF = `work:job:${JOB}`;

const putChecklist = (payload: object, headers: Record<string, string>) =>
  ctx.app.inject({
    method: 'PUT',
    url: `/api/firm/v1/jobs/${JOB}/checklist`,
    headers: { ...write, ...headers },
    payload,
  });

const postComment = (payload: object, headers: Record<string, string> = {}) =>
  ctx.app.inject({
    method: 'POST',
    url: '/api/firm/v1/comments',
    headers: { ...write, ...headers },
    payload,
  });

describe('job checklist and comment routes (AF10)', () => {
  it('reads the checklist from work-service with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`work GET /v1/checklists/${JOB}`] = { status: 200, body: checklist };
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/jobs/${JOB}/checklist`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(checklist);
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'work', token: memberToken });
  });

  it('saves the checklist with If-Match; a locked job is 409 unchanged; a missing If-Match is 400', async () => {
    ctx = await firmApp();
    const body = { items: [{ text: 'Collect invoices', done: true, extra: 1 }] };
    expect((await putChecklist(body, {})).statusCode).toBe(400);
    expect((await putChecklist(body, { 'if-match': '"2"' })).statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      path: `/v1/checklists/${JOB}`,
      body: { items: [{ text: 'Collect invoices', done: true }] },
      headers: { 'if-match': '"2"' },
    });
    const locked = { type: 'x', title: 'Locked', status: 409, code: 'record_locked' };
    ctx.upstream.answers[`work PUT /v1/checklists/${JOB}`] = { status: 409, body: locked };
    const refused = await putChecklist(body, { 'if-match': '"2"' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().code).toBe('record_locked');
  });

  it('a cookie session needs the CSRF token to save', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({
      method: 'PUT',
      url: `/api/firm/v1/jobs/${JOB}/checklist`,
      headers: { cookie, 'if-match': '"2"' },
      payload: { items: [] },
    });
    expect(res.statusCode).toBe(403);
  });

  it('lists the comments of a record and refuses a bad reference', async () => {
    ctx = await firmApp();
    const comments = { items: [], nextCursor: null };
    ctx.upstream.answers['conversation GET /v1/comments'] = { status: 200, body: comments };
    const ok = await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/comments?record=${REF}&limit=50&evil=1`,
      headers: { cookie },
    });
    expect(ok.json()).toEqual(comments);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'conversation',
      call: { path: `/v1/comments?record=${encodeURIComponent(REF)}&limit=50` },
    });
    const bad = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/comments?record=nope',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('posts a comment with mentions and an idempotency key; a refused mention comes back as the service said', async () => {
    ctx = await firmApp();
    const made = await postComment(
      { record: REF, body: 'Please check @Sample', mentions: [KEY] },
      { 'idempotency-key': KEY },
    );
    expect(made.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      path: '/v1/comments',
      body: { record: REF, body: 'Please check @Sample', mentions: [KEY] },
      headers: { 'idempotency-key': KEY },
    });
    expect((await postComment({ record: REF, body: '' })).statusCode).toBe(400);
    ctx.upstream.answers['conversation POST /v1/comments'] = {
      status: 400,
      body: { type: 'x', title: 'No', status: 400, code: 'mention_not_allowed' },
    };
    const refused = await postComment({ record: REF, body: 'hi', mentions: [KEY] });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().code).toBe('mention_not_allowed');
  });
});

describe('inbox settings routes (AF37)', () => {
  it('reads and sets the inbox settings of conversation-service (AF37); 404 comes back as the service said', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/inbox/settings'] = {
      status: 200,
      body: { firstReplyHours: 4 },
    };
    const read = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/inbox/settings',
      headers: { cookie },
    });
    expect(read.json()).toEqual({ firstReplyHours: 4 });
    const set = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/inbox/settings',
      headers: write,
      payload: { firstReplyHours: 8 },
    });
    expect(set.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      path: '/v1/inbox/settings',
      body: { firstReplyHours: 8 },
    });
    for (const payload of [{ firstReplyHours: 0 }, { firstReplyHours: 'x' }, {}]) {
      const bad = await ctx.app.inject({
        method: 'PUT',
        url: '/api/firm/v1/inbox/settings',
        headers: write,
        payload,
      });
      expect(bad.statusCode).toBe(400);
    }
    ctx.upstream.answers['conversation GET /v1/inbox/settings'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const off = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/inbox/settings',
      headers: { cookie },
    });
    expect(off.statusCode).toBe(404);
  });
});

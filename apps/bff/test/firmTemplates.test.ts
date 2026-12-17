import { afterEach, describe, expect, it } from 'vitest';
import {
  CLIENT,
  CSRF,
  JOB,
  KEY,
  cookie,
  firmApp,
  memberToken,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const ENTITY = '5a6b7c8d-9eaf-4b01-8c3d-4e5f6a7b8c9d';
const TEMPLATE = '4f5a6b7c-8d9e-4fa0-9b2c-3d4e5f6a7b8c';
const message = {
  kind: 'message',
  name: 'Reminder',
  content: { subject: 'About {job.title}', body: 'Hello {client.name}' },
};

describe('firm templates routes (AF38)', () => {
  it('lists with only the contract filters and reads one with its versions', async () => {
    ctx = await firmApp();
    const list = { items: [] };
    ctx.upstream.answers['work GET /v1/templates'] = { status: 200, body: list };
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/template-library?kind=message&status=active&q=rem&evil=1',
      headers: { cookie },
    });
    expect(res.json()).toEqual(list);
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'work', token: memberToken });
    expect(ctx.upstream.seen[0]?.call.path).toBe('/v1/templates?kind=message&status=active&q=rem');
    const bad = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/template-library?kind=weird',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(400);
    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/template-library/${TEMPLATE}`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/templates/${TEMPLATE}`);
    const notId = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/template-library/nope',
      headers: { cookie },
    });
    expect(notId.statusCode).toBe(404);
  });

  it('creates and edits; an edit needs If-Match; the service refusals come back unchanged', async () => {
    ctx = await firmApp();
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/template-library',
      headers: write,
      payload: message,
    });
    expect(created.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      path: '/v1/templates',
      body: message,
    });
    const extra = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/template-library',
      headers: write,
      payload: { ...message, owner: 'x' },
    });
    expect(extra.statusCode).toBe(400);

    const edit = { name: 'Reminder', content: { subject: 'S', body: 'B' } };
    const url = `/api/firm/v1/template-library/${TEMPLATE}`;
    expect(
      (await ctx.app.inject({ method: 'PUT', url, headers: write, payload: edit })).statusCode,
    ).toBe(400);
    const done = await ctx.app.inject({
      method: 'PUT',
      url,
      headers: { ...write, 'if-match': '"1"' },
      payload: edit,
    });
    expect(done.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      path: `/v1/templates/${TEMPLATE}`,
      headers: { 'if-match': '"1"' },
    });

    const problem = {
      type: 'x',
      title: 'Not valid',
      status: 400,
      code: 'validation_failed',
      errors: [{ field: 'content.body', code: 'unknown_field' }],
    };
    ctx.upstream.answers['work POST /v1/templates'] = { status: 400, body: problem };
    const refused = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/template-library',
      headers: write,
      payload: message,
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().errors[0].code).toBe('unknown_field');
  });
});

describe('firm templates use on a job (AF38)', () => {
  it('previews a draft, renders for a job and applies with the version and context', async () => {
    ctx = await firmApp();
    const preview = {
      kind: 'message',
      content: message.content,
      context: { 'client.name': 'Sample Client' },
    };
    await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/template-library/preview',
      headers: write,
      payload: preview,
    });
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      path: '/v1/templates/preview',
      body: preview,
    });

    const use = { version: 2, context: { 'client.name': 'Sample Client' } };
    const base = `/api/firm/v1/jobs/${JOB}/templates/${TEMPLATE}`;
    for (const action of ['render', 'apply']) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: `${base}/${action}`,
        headers: write,
        payload: use,
      });
      expect(res.statusCode).toBe(200);
      expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
        path: `/v1/jobs/${JOB}/templates/${TEMPLATE}/${action}`,
        body: use,
      });
    }
    const empty = await ctx.app.inject({ method: 'POST', url: `${base}/apply`, headers: write });
    expect(empty.statusCode).toBe(200);
    const bad = await ctx.app.inject({
      method: 'POST',
      url: `${base}/apply`,
      headers: write,
      payload: { version: 0 },
    });
    expect(bad.statusCode).toBe(400);
    const plain = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/template-library/${TEMPLATE}/render`,
      headers: write,
      payload: {},
    });
    expect(plain.statusCode).toBe(200);
  });

  it('archives, restores, seeds and reads uses and versions; a cookie session needs the CSRF token', async () => {
    ctx = await firmApp();
    for (const action of ['archive', 'restore']) {
      await ctx.app.inject({
        method: 'POST',
        url: `/api/firm/v1/template-library/${TEMPLATE}/${action}`,
        headers: write,
      });
      expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/templates/${TEMPLATE}/${action}`);
    }
    await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/template-library/seed',
      headers: write,
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/templates/seed');
    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/template-library/uses?target=${JOB}`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/templates/uses?target=${JOB}`);
    expect(
      (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/firm/v1/template-library/uses',
          headers: { cookie },
        })
      ).statusCode,
    ).toBe(400);
    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/template-library/${TEMPLATE}/versions/2`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/templates/${TEMPLATE}/versions/2`);
    await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/template-library/fields',
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/templates/fields');
    const noCsrf = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/template-library/seed',
      headers: { cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
    void KEY;
  });
});

describe('firm templates draft e-mail (AF38)', () => {
  it('makes a draft e-mail of the job client from a message template and stops at the first refusal', async () => {
    ctx = await firmApp();
    const base = `/api/firm/v1/jobs/${JOB}/templates/${TEMPLATE}/draft-mail`;
    const rendered = { kind: 'message', subject: 'S', body: 'B' };
    ctx.upstream.answers[`work POST /v1/jobs/${JOB}/templates/${TEMPLATE}/render`] = {
      status: 200,
      body: rendered,
    };
    ctx.upstream.answers[`work GET /v1/jobs/${JOB}`] = {
      status: 200,
      body: { data: { clientId: CLIENT, entityId: ENTITY } },
    };
    ctx.upstream.answers['conversation POST /v1/mail'] = {
      status: 201,
      body: { id: 'm1', status: { key: 'draft' } },
    };
    const payload = { to: ['client@example.test'], context: { 'client.name': 'Sample Client' } };
    const res = await ctx.app.inject({ method: 'POST', url: base, headers: write, payload });
    expect(res.statusCode).toBe(201);
    expect(res.json().id).toBe('m1');
    const mail = ctx.upstream.seen.at(-1);
    expect(mail).toMatchObject({
      service: 'conversation',
      call: { method: 'POST', path: '/v1/mail' },
    });
    expect(mail?.call.body).toEqual({
      clientId: CLIENT,
      entityId: ENTITY,
      to: ['client@example.test'],
      subject: 'S',
      body: 'B',
    });
    expect(mail?.call.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(ctx.upstream.seen[0]?.call.body).toEqual({ context: payload.context });

    expect(
      (
        await ctx.app.inject({
          method: 'POST',
          url: base,
          headers: write,
          payload: { to: ['nope'] },
        })
      ).statusCode,
    ).toBe(400);
    ctx.upstream.answers[`work POST /v1/jobs/${JOB}/templates/${TEMPLATE}/render`] = {
      status: 200,
      body: { kind: 'checklist', items: [] },
    };
    const before = ctx.upstream.seen.length;
    const wrong = await ctx.app.inject({ method: 'POST', url: base, headers: write, payload });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().code).toBe('not_a_message');
    expect(ctx.upstream.seen.length).toBe(before + 1);
    ctx.upstream.answers[`work POST /v1/jobs/${JOB}/templates/${TEMPLATE}/render`] = {
      status: 404,
      body: { code: 'not_found', status: 404 },
    };
    expect(
      (await ctx.app.inject({ method: 'POST', url: base, headers: write, payload })).statusCode,
    ).toBe(404);
  });
});

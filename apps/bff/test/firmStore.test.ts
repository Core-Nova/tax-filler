import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, JOB, KEY, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const files = `/api/firm/v1/files/${JOB}`;

const inject = (
  method: 'GET' | 'POST',
  url: string,
  headers: Record<string, string> = {},
  payload?: object,
) =>
  ctx.app.inject({
    method,
    url,
    headers: method === 'GET' ? { cookie, ...headers } : { ...write, ...headers },
    ...(payload ? { payload } : {}),
  });

describe('restore from the bin (AF11)', () => {
  it('passes the restore with If-Match and the member token', async () => {
    ctx = await firmApp();
    const res = await inject('POST', `${files}/restore`, { 'if-match': '"3"' });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'document',
      token: memberToken,
      call: { method: 'POST', path: `/v1/files/${JOB}/restore`, headers: { 'if-match': '"3"' } },
    });
  });

  it('needs If-Match and a file id', async () => {
    ctx = await firmApp();
    expect((await inject('POST', `${files}/restore`)).statusCode).toBe(400);
    expect(
      (await inject('POST', '/api/firm/v1/files/nope/restore', { 'if-match': '"1"' })).statusCode,
    ).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('relays a refusal unchanged', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document POST /v1/files/${JOB}/restore`] = {
      status: 409,
      body: { type: 'x', title: 'No', status: 409, code: 'transition_not_allowed' },
    };
    const res = await inject('POST', `${files}/restore`, { 'if-match': '"3"' });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('transition_not_allowed');
  });
});

describe('versions (AF11)', () => {
  it('lists, registers the next version and completes it', async () => {
    ctx = await firmApp();
    const body = { contentType: 'application/pdf', size: 1200, name: 'v2.pdf' };
    expect((await inject('GET', `${files}/versions`)).statusCode).toBe(200);
    expect((await inject('POST', `${files}/versions`, {}, body)).statusCode).toBe(200);
    expect((await inject('POST', `${files}/versions/2/complete`)).statusCode).toBe(200);
    expect(ctx.upstream.seen.map((s) => `${s.call.method} ${s.call.path}`)).toEqual([
      `GET /v1/files/${JOB}/versions`,
      `POST /v1/files/${JOB}/versions`,
      `POST /v1/files/${JOB}/versions/2/complete`,
    ]);
    expect(ctx.upstream.seen[1]?.call.body).toEqual(body);
  });

  it('refuses a version without a size or with another property, and a bad number', async () => {
    ctx = await firmApp();
    expect(
      (await inject('POST', `${files}/versions`, {}, { contentType: 'application/pdf' }))
        .statusCode,
    ).toBe(400);
    expect(
      (await inject('POST', `${files}/versions`, {}, { contentType: 'a/b', size: 1, x: 1 }))
        .statusCode,
    ).toBe(400);
    expect((await inject('POST', `${files}/versions/zero/complete`)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

function answerDownload(path: string) {
  ctx.upstream.answers[`document GET ${path}`] = {
    status: 200,
    body: undefined,
    file: {
      contentType: 'application/pdf',
      disposition: 'attachment',
      bytes: Buffer.from('%PDF-1.4 test'),
    },
  };
}

describe('download (AF11)', () => {
  it('streams the current bytes and an older version as attachments, never cached', async () => {
    ctx = await firmApp();
    answerDownload(`/v1/files/${JOB}/content`);
    answerDownload(`/v1/files/${JOB}/versions/1/content`);
    for (const url of [`${files}/content`, `${files}/versions/1/content`]) {
      const res = await inject('GET', url);
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toBe('attachment');
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.rawPayload.toString()).toBe('%PDF-1.4 test');
    }
    expect(ctx.upstream.seen.every((s) => s.token === memberToken)).toBe(true);
  });

  it('relays the service refusal (a file the member may not see is 404)', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document GET /v1/files/${JOB}/content`] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    expect((await inject('GET', `${files}/content`)).statusCode).toBe(404);
  });

  it('answers 502 when the service is down', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document GET /v1/files/${JOB}/content`] = 'throw';
    expect((await inject('GET', `${files}/content`)).statusCode).toBe(502);
  });
});

describe('the last visit and the new filters (AF11)', () => {
  it('marks a client as seen', async () => {
    ctx = await firmApp();
    const body = { clientId: KEY };
    expect((await inject('POST', '/api/firm/v1/files/visits', {}, body)).statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      method: 'POST',
      path: '/v1/files/visits',
      body,
    });
    expect(
      (await inject('POST', '/api/firm/v1/files/visits', {}, { clientId: 'x' })).statusCode,
    ).toBe(400);
  });

  it('passes the period, status, source and new filters of the file list and nothing else', async () => {
    ctx = await firmApp();
    const q = `client=${KEY}&period=2026-11&docStatus=new&source=nra&new=true&evil=1`;
    expect((await inject('GET', `/api/firm/v1/files?${q}`)).statusCode).toBe(200);
    const url = new URL(`http://x${ctx.upstream.seen[0]?.call.path}`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client: KEY,
      docStatus: 'new',
      source: 'nra',
      new: 'true',
      period: '2026-11',
    });
    expect((await inject('GET', '/api/firm/v1/files?period=2026')).statusCode).toBe(200);
    expect((await inject('GET', '/api/firm/v1/files?docStatus=zzz')).statusCode).toBe(400);
  });

  it('passes the coveredFor filter of the task, job and inbox lists, and refuses one that is not an id', async () => {
    ctx = await firmApp();
    for (const type of ['tasks', 'jobs', 'triage-items']) {
      expect(
        (await inject('GET', `/api/firm/v1/${type}?coveredFor=${KEY}&status=open`)).statusCode,
      ).toBe(200);
    }
    for (const seen of ctx.upstream.seen) {
      const url = new URL(`http://x${seen.call.path}`);
      expect(url.searchParams.get('coveredFor')).toBe(KEY);
    }
    expect(ctx.upstream.seen.map((s) => s.service)).toEqual(['work', 'work', 'conversation']);
    expect((await inject('GET', '/api/firm/v1/tasks?coveredFor=me')).statusCode).toBe(400);
  });
});

const lastPath = () => ctx.upstream.seen.at(-1)?.call.path;

describe('a paper with special data (TX21)', () => {
  it('passes the wish to open it on the record, the content and a version', async () => {
    ctx = await firmApp();
    for (const part of ['', '/content', '/versions/2/content']) {
      await inject('GET', `${files}${part}?show=special`);
      expect(lastPath()).toBe(`/v1/files/${JOB}${part}?show=special`);
      await inject('GET', `${files}${part}`);
      expect(lastPath()).toBe(`/v1/files/${JOB}${part}`);
    }
  });

  it('refuses another value and relays the refusal of the service', async () => {
    ctx = await firmApp();
    for (const part of ['', '/content', '/versions/2/content']) {
      expect((await inject('GET', `${files}${part}?show=all`)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(0);
    ctx.upstream.answers[`document GET /v1/files/${JOB}/content`] = {
      status: 428,
      body: { type: 'x', title: 'No', status: 428, code: 'special_data_confirmation_required' },
    };
    const res = await inject('GET', `${files}/content`);
    expect(res.statusCode).toBe(428);
    expect(res.json()).toMatchObject({ code: 'special_data_confirmation_required' });
  });

  it('asks nothing of the kind of another record', async () => {
    ctx = await firmApp();
    await inject('GET', `/api/firm/v1/jobs/${JOB}?show=special`);
    expect(lastPath()).toBe(`/v1/jobs/${JOB}`);
  });
});

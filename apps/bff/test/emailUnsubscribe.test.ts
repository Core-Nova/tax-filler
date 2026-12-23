import { afterEach, describe, expect, it } from 'vitest';
import { firmApp, type FirmApp } from './firmHarness.js';
import { OpenApiContract } from './contract/openapi.js';

const contract = new OpenApiContract('bff.yaml');
const TOKEN = 'YWJj.ZGVm-_x';
let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const post = (url: string, payload: object) => ctx.app.inject({ method: 'POST', url, payload });

describe('the page of the unsubscribe link in e-mail (U11)', () => {
  it('names the category without a session, CSRF token or upstream token, and changes nothing', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`notification GET /v1/email/unsubscribe/${TOKEN}`] = {
      status: 200,
      body: { category: 'reminders', subscribed: true },
    };
    const res = await post('/api/v1/email/unsubscribe/view', { token: TOKEN });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ category: 'reminders', subscribed: true });
    const seen = ctx.upstream.seen.at(-1);
    expect(seen?.service).toBe('notification');
    expect(seen?.token).toBe('');
    expect(seen?.call).toMatchObject({ method: 'GET', path: `/v1/email/unsubscribe/${TOKEN}` });
    contract.check('post', '/api/v1/email/unsubscribe/view', res);
  });

  it('switches the category off with a POST upstream', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`notification POST /v1/email/unsubscribe/${TOKEN}`] = {
      status: 200,
      body: { category: 'digest', subscribed: false },
    };
    const res = await post('/api/v1/email/unsubscribe', { token: TOKEN });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'POST',
      path: `/v1/email/unsubscribe/${TOKEN}`,
    });
    contract.check('post', '/api/v1/email/unsubscribe', res);
  });

  it('relays a bad token and the flag being off unchanged', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`notification POST /v1/email/unsubscribe/${TOKEN}`] = {
      status: 400,
      body: { type: 'x', title: 'Invalid', status: 400, code: 'invalid_token' },
    };
    ctx.upstream.answers[`notification GET /v1/email/unsubscribe/${TOKEN}`] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    const bad = await post('/api/v1/email/unsubscribe', { token: TOKEN });
    expect(bad.statusCode).toBe(400);
    expect(bad.json<{ code: string }>().code).toBe('invalid_token');
    contract.check('post', '/api/v1/email/unsubscribe', bad);
    const off = await post('/api/v1/email/unsubscribe/view', { token: TOKEN });
    expect(off.statusCode).toBe(404);
    contract.check('post', '/api/v1/email/unsubscribe/view', off);
  });

  it('refuses a token that is not a link token before calling anything, and limits tries per address', async () => {
    ctx = await firmApp();
    for (const payload of [
      {},
      { token: '' },
      { token: '../v1/x' },
      { token: 'a/b' },
      { token: TOKEN, x: 1 },
    ]) {
      expect((await post('/api/v1/email/unsubscribe', payload)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(0);
    ctx.upstream.answers[`notification GET /v1/email/unsubscribe/${TOKEN}`] = {
      status: 200,
      body: { category: 'reminders', subscribed: true },
    };
    let last = 0;
    for (let i = 0; i < 40; i += 1) {
      last = (await post('/api/v1/email/unsubscribe/view', { token: TOKEN })).statusCode;
    }
    expect(last).toBe(429);
  });
});

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CSRF, CLIENT, JOB, cookie, firmApp, jwt, warmUp, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
beforeAll(warmUp, 30_000);
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const send = (method: 'PUT' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: write, ...(payload ? { payload } : {}) });

const controls = { urgentOnly: false, mutes: [] };
const bases = ['/api/firm/v1/notifications', '/api/v1/notifications'];

describe('mutes, "urgent only", the daily digest and the firm defaults (AF20)', () => {
  it.each(bases)(
    'passes the controls of %s to notification-service with the caller token',
    async (base) => {
      ctx = await firmApp();
      ctx.upstream.answers['notification GET /v1/notifications/controls'] = {
        status: 200,
        body: controls,
      };
      expect((await get(`${base}/controls`)).json()).toEqual(controls);
      ctx.upstream.answers['notification PUT /v1/notifications/controls/urgent-only'] = {
        status: 200,
        body: { ...controls, urgentOnly: true },
      };
      expect(
        (await send('PUT', `${base}/controls/urgent-only`, { enabled: true })).json().urgentOnly,
      ).toBe(true);
      expect(
        (await send('PUT', `${base}/controls/urgent-only`, { enabled: 'yes' })).statusCode,
      ).toBe(400);
      expect(
        (await send('PUT', `${base}/controls/urgent-only`, { enabled: true, x: 1 })).statusCode,
      ).toBe(400);
    },
  );

  it('mutes and unmutes a client or a thread by id only; anything else is refused before the service', async () => {
    ctx = await firmApp();
    const base = bases[0];
    ctx.upstream.answers['notification PUT /v1/notifications/controls/mutes'] = {
      status: 200,
      body: controls,
    };
    const mute = { kind: 'client', sourceId: CLIENT, until: '2026-12-30T10:00:00Z' };
    expect((await send('PUT', `${base}/controls/mutes`, mute)).statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({ method: 'PUT', body: mute });
    const before = ctx.upstream.seen.length;
    for (const bad of [
      { ...mute, kind: 'firm' },
      { ...mute, sourceId: 'Иван Иванов' },
      { ...mute, until: 'tomorrow' },
      { ...mute, name: 'Иван' },
    ]) {
      expect((await send('PUT', `${base}/controls/mutes`, bad)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(before);
    ctx.upstream.answers[`notification DELETE /v1/notifications/controls/mutes/thread/${JOB}`] = {
      status: 204,
      body: undefined,
    };
    expect((await send('DELETE', `${base}/controls/mutes/thread/${JOB}`)).statusCode).toBe(204);
    expect((await send('DELETE', `${base}/controls/mutes/client/nope`)).statusCode).toBe(404);
    expect((await send('DELETE', `${base}/controls/mutes/other/${JOB}`)).statusCode).toBe(404);
  });

  it('changes the digest and resets a switch through the preferences; an on digest needs an hour', async () => {
    ctx = await firmApp();
    const base = bases[1];
    ctx.upstream.answers['notification PUT /v1/notifications/preferences'] = {
      status: 200,
      body: {},
    };
    const change = {
      digest: { enabled: true, hour: 8 },
      settings: [{ eventKey: 'document.read', channel: 'email', reset: true }],
    };
    expect((await send('PUT', `${base}/preferences`, change)).statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({ body: change });
    for (const bad of [
      { digest: { enabled: true } },
      { digest: { enabled: true, hour: 24 } },
      { settings: [{ eventKey: 'a', channel: 'email' }] },
    ]) {
      expect((await send('PUT', `${base}/preferences`, bad)).statusCode).toBe(400);
    }
    expect(
      (await send('PUT', `${base}/preferences`, { digest: { enabled: false } })).statusCode,
    ).toBe(200);
  });

  it('reads and changes the firm defaults on the firm path only; the service checks firm.manage', async () => {
    ctx = await firmApp();
    const base = bases[0];
    ctx.upstream.answers['notification GET /v1/notifications/firm-defaults'] = {
      status: 200,
      body: { notifications: [] },
    };
    expect((await get(`${base}/firm-defaults`)).json()).toEqual({ notifications: [] });
    expect((await get(`${bases[1]}/firm-defaults`)).statusCode).toBe(404);
    const change = {
      settings: [{ eventKey: 'conversation.mention', channel: 'push', enabled: false }],
    };
    ctx.upstream.answers['notification PUT /v1/notifications/firm-defaults'] = {
      status: 403,
      body: { type: 'x', title: 'Forbidden', status: 403, code: 'forbidden' },
    };
    expect((await send('PUT', `${base}/firm-defaults`, change)).statusCode).toBe(403);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({ method: 'PUT', body: change });
    expect(
      (await send('PUT', `${base}/firm-defaults`, { settings: [{ eventKey: 'a' }] })).statusCode,
    ).toBe(400);
  });

  it('has no firm defaults route for a person without a firm', async () => {
    ctx = await firmApp(jwt({}));
    expect((await get(`/api/firm/v1/notifications/firm-defaults`)).statusCode).toBe(404);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, JOB, cookie, firmApp, jwt, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

/** A person with no firm: the token has no `ws`. */
const personToken = jwt({});
const base = '/api/v1/notifications';
const write = { cookie, 'x-csrf-token': CSRF };
const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const send = (method: 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: write, ...(payload ? { payload } : {}) });

const preferences = {
  locale: 'bg',
  timeZone: 'Europe/Sofia',
  quietHours: { enabled: false },
  notifications: [
    {
      eventKey: 'document.read',
      audience: 'account',
      label: 'Документ е прочетен',
      locked: false,
      channels: [{ channel: 'push', enabled: true, default: true }],
    },
  ],
};

describe("a person's own notification settings, devices and inbox (O06)", () => {
  it("reads and changes the preferences with the caller's own token, no firm needed", async () => {
    ctx = await firmApp(personToken);
    ctx.upstream.answers['notification GET /v1/notifications/preferences'] = {
      status: 200,
      body: preferences,
    };
    expect((await get(`${base}/preferences`)).json()).toEqual(preferences);
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'notification', token: personToken });
    const change = { settings: [{ eventKey: 'document.read', channel: 'push', enabled: false }] };
    expect((await send('PUT', `${base}/preferences`, change)).statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      path: '/v1/notifications/preferences',
      body: change,
    });
  });

  it('refuses a malformed change before the service and relays a locked key unchanged', async () => {
    ctx = await firmApp(personToken);
    for (const body of [{ locale: 'de' }, { extra: 1 }, { settings: [{ eventKey: 'a' }] }]) {
      expect((await send('PUT', `${base}/preferences`, body)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(0);
    ctx.upstream.answers['notification PUT /v1/notifications/preferences'] = {
      status: 400,
      body: { type: 'x', title: 'Locked', status: 400, code: 'setting_locked' },
    };
    const res = await send('PUT', `${base}/preferences`, {
      settings: [{ eventKey: 'account.verified', channel: 'in_app', enabled: false }],
    });
    expect(res.json().code).toBe('setting_locked');
  });

  it('registers, lists and removes a device; a bad platform or id is refused', async () => {
    ctx = await firmApp(personToken);
    ctx.upstream.answers['notification GET /v1/notifications/devices'] = {
      status: 200,
      body: { devices: [] },
    };
    expect((await get(`${base}/devices`)).json()).toEqual({ devices: [] });
    const device = { token: 'ExponentPushToken[fakeToken1234]', platform: 'ios' };
    expect((await send('POST', `${base}/devices`, device)).statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({ method: 'POST', body: device });
    expect((await send('POST', `${base}/devices`, { ...device, platform: 'tv' })).statusCode).toBe(
      400,
    );
    ctx.upstream.answers[`notification DELETE /v1/notifications/devices/${JOB}`] = {
      status: 204,
      body: undefined,
    };
    expect((await send('DELETE', `${base}/devices/${JOB}`)).statusCode).toBe(204);
    expect((await send('DELETE', `${base}/devices/nope`)).statusCode).toBe(404);
  });

  it('reads the inbox with a limit and marks a notice read', async () => {
    ctx = await firmApp(personToken);
    expect((await get(`${base}/inbox?limit=20&evil=1`)).statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.path).toBe('/v1/notifications/inbox?limit=20');
    expect((await get(`${base}/inbox?limit=500`)).statusCode).toBe(400);
    ctx.upstream.answers[`notification POST /v1/notifications/inbox/${JOB}/read`] = {
      status: 204,
      body: undefined,
    };
    expect((await send('POST', `${base}/inbox/${JOB}/read`)).statusCode).toBe(204);
  });

  it('needs a session, and a change needs the CSRF token', async () => {
    ctx = await firmApp(personToken);
    expect((await ctx.app.inject({ method: 'GET', url: `${base}/preferences` })).statusCode).toBe(
      401,
    );
    const noCsrf = await ctx.app.inject({
      method: 'PUT',
      url: `${base}/preferences`,
      headers: { cookie },
      payload: {},
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().code).toBe('csrf_token_invalid');
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('answers 502 when the notification service does not answer', async () => {
    ctx = await firmApp(personToken);
    ctx.upstream.answers['notification GET /v1/notifications/preferences'] = 'throw';
    expect((await get(`${base}/preferences`)).statusCode).toBe(502);
  });

  it('passes the e-mail preferences with the own token, refuses a malformed change and relays 404', async () => {
    ctx = await firmApp(personToken);
    const categories = [{ category: 'reminders', optional: true, enabled: true }];
    ctx.upstream.answers['notification GET /v1/email-preferences'] = {
      status: 200,
      body: { categories },
    };
    expect((await get(`${base}/email-preferences`)).json()).toEqual({ categories });
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'notification', token: personToken });
    const change = { settings: [{ category: 'reminders', enabled: false }] };
    expect((await send('PUT', `${base}/email-preferences`, change)).statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      path: '/v1/email-preferences',
      body: change,
    });
    const seen = ctx.upstream.seen.length;
    for (const body of [{}, { settings: [] }, { settings: [{ category: 'x' }] }, { a: 1 }]) {
      expect((await send('PUT', `${base}/email-preferences`, body)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(seen);
    ctx.upstream.answers['notification GET /v1/email-preferences'] = {
      status: 404,
      body: { type: 'x', title: 'Not found', status: 404, code: 'not_found' },
    };
    expect((await get(`${base}/email-preferences`)).statusCode).toBe(404);
  });
});

describe('text settings of a person (AF21)', () => {
  const settings = { viberOptIn: false, stopped: false, hasPhone: true };
  const path = 'notification GET /v1/notifications/preferences/texts';

  it("passes the settings with the caller's own token and the change as validated", async () => {
    ctx = await firmApp(personToken);
    ctx.upstream.answers[path] = { status: 200, body: settings };
    expect((await get(`${base}/preferences/texts`)).json()).toEqual(settings);
    expect(ctx.upstream.seen[0]).toMatchObject({ service: 'notification', token: personToken });
    const change = { viberOptIn: true };
    expect((await send('PUT', `${base}/preferences/texts`, change)).statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      method: 'PUT',
      path: '/v1/notifications/preferences/texts',
      body: change,
    });
  });

  it('refuses an empty or odd change before the service and relays 404, 409 and 503', async () => {
    ctx = await firmApp(personToken);
    for (const body of [{}, { viberOptIn: 'yes' }, { stopped: 1 }, { number: '+359000000001' }]) {
      expect((await send('PUT', `${base}/preferences/texts`, body)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(0);
    for (const [status, code] of [
      [404, 'not_found'],
      [409, 'no_phone'],
      [503, 'address_unavailable'],
    ] as const) {
      ctx.upstream.answers['notification PUT /v1/notifications/preferences/texts'] = {
        status,
        body: { type: 'x', title: 'x', status, code },
      };
      const res = await send('PUT', `${base}/preferences/texts`, { stopped: true });
      expect(res.statusCode).toBe(status);
      expect(res.json().code).toBe(code);
    }
  });

  it('has no text settings under the firm path', async () => {
    ctx = await firmApp(personToken);
    const res = await get('/api/firm/v1/notifications/preferences/texts');
    expect(res.statusCode).toBe(404);
  });
});

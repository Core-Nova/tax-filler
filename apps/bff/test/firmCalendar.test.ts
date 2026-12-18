import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const ID = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const meeting = {
  title: 'Example meeting',
  start: '2027-01-12T08:00:00Z',
  end: '2027-01-12T09:00:00Z',
};

describe('firm calendar routes (AF16)', () => {
  it('passes the view and its filters to work-service with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/calendar'] = { status: 200, body: { items: [] } };
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/calendar?from=2027-01-11&to=2027-01-17&scope=me&layers=meetings,deadlines&x=1',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const seen = ctx.upstream.seen.at(-1);
    expect(seen?.token).toBe(memberToken);
    expect(seen?.call.path).toBe(
      '/v1/calendar?from=2027-01-11&to=2027-01-17&scope=me&layers=meetings%2Cdeadlines',
    );
  });

  it('refuses a malformed range or layer before calling anything', async () => {
    ctx = await firmApp();
    for (const query of [
      'from=nope&to=2027-01-17',
      'from=2027-01-11',
      'from=2027-01-11&to=2027-01-17&layers=tasks',
    ]) {
      const res = await ctx.app.inject({
        method: 'GET',
        url: `/api/firm/v1/calendar?${query}`,
        headers: { cookie },
      });
      expect(res.statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('books, reads, changes, cancels and answers, keeping the service status and code', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work POST /v1/calendar/meetings'] = { status: 201, body: { id: ID } };
    ctx.upstream.answers[`work PUT /v1/calendar/meetings/${ID}`] = {
      status: 403,
      body: { code: 'not_organiser', status: 403 },
    };
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/calendar/meetings',
      headers: write,
      payload: meeting,
    });
    expect(created.statusCode).toBe(201);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual(meeting);

    const changed = await ctx.app.inject({
      method: 'PUT',
      url: `/api/firm/v1/calendar/meetings/${ID}`,
      headers: write,
      payload: meeting,
    });
    expect(changed.statusCode).toBe(403);
    expect(changed.json().code).toBe('not_organiser');

    await ctx.app.inject({
      method: 'GET',
      url: `/api/firm/v1/calendar/meetings/${ID}`,
      headers: { cookie },
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/calendar/meetings/${ID}`);
    await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/calendar/meetings/${ID}/cancel`,
      headers: write,
      payload: {},
    });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/calendar/meetings/${ID}/cancel`);
    const answered = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/calendar/meetings/${ID}/response`,
      headers: write,
      payload: { response: 'tentative' },
    });
    expect(answered.statusCode).toBe(200);
    const bad = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/calendar/meetings/${ID}/response`,
      headers: write,
      payload: { response: 'maybe' },
    });
    expect(bad.statusCode).toBe(400);
    const unknown = await ctx.app.inject({
      method: 'POST',
      url: '/api/firm/v1/calendar/meetings',
      headers: write,
      payload: { ...meeting, extra: 1 },
    });
    expect(unknown.statusCode).toBe(400);
    const notAnId = await ctx.app.inject({
      method: 'GET',
      url: '/api/firm/v1/calendar/meetings/nope',
      headers: { cookie },
    });
    expect(notAnId.statusCode).toBe(404);
  });
});

describe('the answer link of an invitation (AF16)', () => {
  it('takes the answer link without a session or a CSRF token, passes it on without any token and limits tries', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work POST /v1/calendar/rsvp'] = {
      status: 409,
      body: { code: 'link_used', status: 409 },
    };
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/calendar/rsvp',
      payload: { token: 'a.b' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('link_used');
    const seen = ctx.upstream.seen.at(-1);
    expect(seen?.token).toBe('');
    expect(seen?.call.body).toEqual({ token: 'a.b' });

    expect(
      (await ctx.app.inject({ method: 'POST', url: '/api/v1/calendar/rsvp', payload: {} }))
        .statusCode,
    ).toBe(400);
    let last = 0;
    for (let i = 0; i < 40; i += 1) {
      last = (
        await ctx.app.inject({
          method: 'POST',
          url: '/api/v1/calendar/rsvp',
          payload: { token: 'a.b' },
        })
      ).statusCode;
    }
    expect(last).toBe(429);
  });
});

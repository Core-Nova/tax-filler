import { afterEach, describe, expect, it } from 'vitest';
import type { PortalAccessChanged } from '../src/models/portal.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  KEY,
  MEMBER,
  cookie,
  firmApp,
  jwt,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const contactToken = jwt({ ws: FIRM, ws_roles: ['contact'] });
const write = { cookie, 'x-csrf-token': CSRF };
const OTHER_CLIENT = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const ACCESS = '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f';
const CONTACT = '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a';
const BOOKING = '1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a';
const TEAM_MEMBER = '2e3f4a5b-6c7d-4e8f-9a0b-1c2d3e4f5a6b';

const access = (over: Partial<PortalAccessChanged> = {}): PortalAccessChanged => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: ACCESS,
  clientId: CLIENT,
  contactId: CONTACT,
  accountId: MEMBER,
  active: true,
  rights: ['upload'],
  entityIds: [],
  ...over,
});

async function portalApp(extra: PortalAccessChanged[] = []) {
  const app = await firmApp(contactToken);
  await app.portalAccess.apply(access());
  for (const e of extra) await app.portalAccess.apply(e);
  return app;
}

const rules = {
  slotMinutes: 30,
  bufferMinutes: 10,
  horizonWeeks: 4,
  noticeHours: 24,
  cancelHours: 24,
};
const week = [{ weekday: 1, startMinute: 540, endMinute: 720 }];

describe('firm booking routes (AF17)', () => {
  it('passes the rules and hours to work-service with the member token and keeps its answer', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/booking/settings'] = {
      status: 200,
      body: { custom: false },
    };
    ctx.upstream.answers['work PUT /v1/booking/settings'] = {
      status: 403,
      body: { code: 'permission_missing', status: 403 },
    };
    const read = await ctx.app.inject({
      url: '/api/firm/v1/booking/settings',
      headers: { cookie },
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual({ custom: false });

    const refused = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/booking/settings',
      headers: write,
      payload: rules,
    });
    expect(refused.statusCode).toBe(403);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual(rules);

    ctx.upstream.answers[`work PUT /v1/booking/hours/${TEAM_MEMBER}`] = { status: 204, body: null };
    const hours = await ctx.app.inject({
      method: 'PUT',
      url: `/api/firm/v1/booking/hours/${TEAM_MEMBER}`,
      headers: write,
      payload: { intervals: week },
    });
    expect(hours.statusCode).toBe(204);
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/booking/hours/${TEAM_MEMBER}`);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({ intervals: week });
  });

  it('refuses bad rules and hours before calling anything', async () => {
    ctx = await firmApp();
    const bad = [
      { url: '/api/firm/v1/booking/settings', payload: { ...rules, slotMinutes: 5 } },
      { url: '/api/firm/v1/booking/settings', payload: { slotMinutes: 30 } },
      { url: '/api/firm/v1/booking/settings', payload: { ...rules, extra: 1 } },
      {
        url: `/api/firm/v1/booking/hours/${TEAM_MEMBER}`,
        payload: { intervals: [{ weekday: 8, startMinute: 0, endMinute: 60 }] },
      },
      { url: `/api/firm/v1/booking/hours/${TEAM_MEMBER}`, payload: {} },
    ];
    for (const { url, payload } of bad) {
      const res = await ctx.app.inject({ method: 'PUT', url, headers: write, payload });
      expect(res.statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

describe('portal booking routes (AF17)', () => {
  it('lists the slots of the contact client with the contact token and names the client for work-service', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['work GET /v1/portal/booking/slots'] = {
      status: 200,
      body: { slots: [] },
    };
    const res = await ctx.app.inject({
      url: `/api/portal/v1/booking/slots?client=${CLIENT}&from=2027-01-11&to=2027-01-17`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ slots: [] });
    const seen = ctx.upstream.seen.at(-1);
    expect(seen?.token).toBe(contactToken);
    expect(seen?.call.path).toBe(
      `/v1/portal/booking/slots?clientId=${CLIENT}&from=2027-01-11&to=2027-01-17`,
    );
    // the only client is taken when none is named
    await ctx.app.inject({ url: '/api/portal/v1/booking/slots', headers: { cookie } });
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(`/v1/portal/booking/slots?clientId=${CLIENT}`);
  });

  it('a client the contact has no access to is 404 and nothing is called; two clients need a choice', async () => {
    ctx = await portalApp();
    const other = await ctx.app.inject({
      url: `/api/portal/v1/booking/slots?client=${OTHER_CLIENT}`,
      headers: { cookie },
    });
    expect(other.statusCode).toBe(404);
    const book = await ctx.app.inject({
      method: 'POST',
      url: '/api/portal/v1/booking/meetings',
      headers: write,
      payload: { client: OTHER_CLIENT, memberId: TEAM_MEMBER, start: '2027-01-12T08:00:00Z' },
    });
    expect(book.statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
    await ctx.app.close();

    ctx = await portalApp([access({ portalAccessId: KEY, clientId: OTHER_CLIENT })]);
    const unclear = await ctx.app.inject({
      url: '/api/portal/v1/booking/slots',
      headers: { cookie },
    });
    expect(unclear.statusCode).toBe(400);
    expect(unclear.json().code).toBe('client_required');
  });

  it('books, moves and cancels, keeping work-service status and code (409 slot_unavailable, too_late)', async () => {
    ctx = await portalApp();
    const slot = { memberId: TEAM_MEMBER, start: '2027-01-12T08:00:00Z' };
    ctx.upstream.answers['work POST /v1/portal/booking/meetings'] = {
      status: 409,
      body: { code: 'slot_unavailable', status: 409 },
    };
    const taken = await ctx.app.inject({
      method: 'POST',
      url: '/api/portal/v1/booking/meetings',
      headers: write,
      payload: { ...slot, topic: ' Annual return ' },
    });
    expect(taken.statusCode).toBe(409);
    expect(taken.json().code).toBe('slot_unavailable');
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({
      clientId: CLIENT,
      ...slot,
      topic: 'Annual return',
    });

    ctx.upstream.answers[`work POST /v1/portal/booking/meetings/${BOOKING}/reschedule`] = {
      status: 409,
      body: { code: 'too_late', status: 409 },
    };
    const late = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/booking/meetings/${BOOKING}/reschedule`,
      headers: write,
      payload: slot,
    });
    expect(late.json().code).toBe('too_late');

    ctx.upstream.answers[`work POST /v1/portal/booking/meetings/${BOOKING}/cancel`] = {
      status: 200,
      body: { status: 'cancelled' },
    };
    const cancelled = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/booking/meetings/${BOOKING}/cancel`,
      headers: write,
    });
    expect(cancelled.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.token).toBe(contactToken);
  });
});

describe('portal booking routes: bounds and own bookings (AF17)', () => {
  it('bounds the bodies and ids, needs the CSRF token, and is closed to a firm member', async () => {
    ctx = await portalApp();
    for (const payload of [
      { memberId: TEAM_MEMBER },
      { memberId: TEAM_MEMBER, start: '2027-01-12T08:00:00Z', topic: 'x'.repeat(81) },
      { memberId: TEAM_MEMBER, start: '2027-01-12T08:00:00Z', extra: true },
    ]) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/portal/v1/booking/meetings',
        headers: write,
        payload,
      });
      expect(res.statusCode).toBe(400);
    }
    const notId = await ctx.app.inject({
      method: 'POST',
      url: '/api/portal/v1/booking/meetings/not-an-id/cancel',
      headers: write,
    });
    expect(notId.statusCode).toBe(404);
    const noCsrf = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/booking/meetings/${BOOKING}/cancel`,
      headers: { cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(ctx.upstream.seen).toEqual([]);
    await ctx.app.close();

    ctx = await firmApp();
    await ctx.portalAccess.apply(access());
    const member = await ctx.app.inject({
      url: '/api/portal/v1/booking/slots',
      headers: { cookie },
    });
    expect(member.statusCode).toBe(404);
  });

  it('lists the own bookings, narrowed to a client the contact holds', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['work GET /v1/portal/booking/meetings'] = {
      status: 200,
      body: { items: [] },
    };
    const res = await ctx.app.inject({
      url: `/api/portal/v1/booking/meetings?client=${CLIENT}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe(
      `/v1/portal/booking/meetings?clientId=${CLIENT}`,
    );
    const none = await ctx.app.inject({
      url: '/api/portal/v1/booking/meetings',
      headers: { cookie },
    });
    expect(none.statusCode).toBe(200);
    expect(ctx.upstream.seen.at(-1)?.call.path).toBe('/v1/portal/booking/meetings');
  });
});

import { once } from 'node:events';
import { request, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  compareSeq,
  firmEventOf,
  type BusHandler,
  type FirmEvent,
} from '../src/models/firmEvents.js';
import { ClientAccessCheck, type EventAccess, type Listener } from '../src/services/eventAccess.js';
import { FirmEventHub, frameOf, type Subscriber } from '../src/services/firmEvents.js';
import {
  CLIENT,
  FIRM,
  FakeFirmUpstream,
  JOB,
  KEY,
  MEMBER,
  OTHER_FIRM,
  cookie,
  firmApp,
  jwt,
  memberToken,
  type FirmApp,
} from './firmHarness.js';

const OTHER_MEMBER = 'ae0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b';
const RESTRICTED = 'bf1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b3c';

const event = (over: Partial<FirmEvent> = {}): FirmEvent => ({
  seq: `1000-${KEY}`,
  firmId: FIRM,
  clientId: CLIENT,
  type: 'job.changed',
  id: JOB,
  ...over,
});

/** Access by a fixed list of (member, client) pairs that may not see. */
class FakeAccess implements EventAccess {
  denied = new Set<string>();
  forgotten: string[] = [];
  async maySee(listener: Listener, clientId: string) {
    return !this.denied.has(`${listener.memberId}:${clientId}`);
  }
  forget(clientId: string) {
    this.forgotten.push(clientId);
  }
}

function listener(memberId: string, firmId: string) {
  const frames: string[] = [];
  let ended = false;
  const sub: Subscriber = {
    memberId,
    firmId,
    token: 't',
    send: (f) => frames.push(f),
    end: () => {
      ended = true;
    },
  };
  return { sub, frames, ended: () => ended };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('firm event hub (AX13 slice B)', () => {
  it('another firm never receives an event; the frame holds type and id only', async () => {
    const hub = new FirmEventHub(new FakeAccess(), { bufferSize: 10, bufferMs: 60_000 });
    const mine = listener(MEMBER, FIRM);
    const theirs = listener(OTHER_MEMBER, OTHER_FIRM);
    hub.subscribe(mine.sub);
    hub.subscribe(theirs.sub);
    hub.publish(event());
    hub.publish(event({ firmId: OTHER_FIRM, id: KEY, seq: `1001-${JOB}` }));
    await settle();
    expect(mine.frames).toEqual([
      `id: 1000-${KEY}\ndata: {"type":"job.changed","id":"${JOB}"}\n\n`,
    ]);
    expect(theirs.frames).toEqual([
      frameOf(event({ firmId: OTHER_FIRM, id: KEY, seq: `1001-${JOB}` })),
    ]);
  });

  it('a member who may not see the client gets nothing; a firm-wide record reaches everyone', async () => {
    const access = new FakeAccess();
    access.denied.add(`${OTHER_MEMBER}:${RESTRICTED}`);
    const hub = new FirmEventHub(access, { bufferSize: 10, bufferMs: 60_000 });
    const lead = listener(MEMBER, FIRM);
    const other = listener(OTHER_MEMBER, FIRM);
    hub.subscribe(lead.sub);
    hub.subscribe(other.sub);
    hub.publish(event({ clientId: RESTRICTED }));
    const firmWide = event({ type: 'timesheet.changed', seq: `1002-${KEY}` });
    delete firmWide.clientId;
    hub.publish(firmWide);
    await settle();
    expect(lead.frames).toHaveLength(2);
    expect(other.frames).toEqual([frameOf(firmWide)]);
  });

  it('resumes after Last-Event-ID from the buffer, checked against access again', async () => {
    const access = new FakeAccess();
    const hub = new FirmEventHub(access, { bufferSize: 10, bufferMs: 60_000 });
    hub.publish(event({ seq: `1000-${KEY}` }));
    hub.publish(event({ seq: `2000-${KEY}`, id: KEY }));
    hub.publish(event({ seq: `3000-${KEY}`, clientId: RESTRICTED }));
    hub.publish(event({ seq: `4000-${KEY}`, firmId: OTHER_FIRM }));
    access.denied.add(`${MEMBER}:${RESTRICTED}`);
    const back = listener(MEMBER, FIRM);
    hub.subscribe(back.sub, `1000-${KEY}`);
    await settle();
    expect(back.frames).toEqual([frameOf(event({ seq: `2000-${KEY}`, id: KEY }))]);
  });

  it('keeps only bufferSize events and only for bufferMs', async () => {
    let now = 0;
    const hub = new FirmEventHub(new FakeAccess(), {
      bufferSize: 2,
      bufferMs: 1000,
      now: () => now,
    });
    hub.publish(event({ seq: `1-${KEY}` }));
    hub.publish(event({ seq: `2-${KEY}` }));
    hub.publish(event({ seq: `3-${KEY}` }));
    const a = listener(MEMBER, FIRM);
    hub.subscribe(a.sub, `0-${KEY}`);
    await settle();
    expect(a.frames.map((f) => f.split('\n')[0])).toEqual([`id: 2-${KEY}`, `id: 3-${KEY}`]);
    now = 5000;
    const b = listener(MEMBER, FIRM);
    hub.subscribe(b.sub, `0-${KEY}`);
    await settle();
    expect(b.frames).toEqual([]);
  });

  it("a deactivated member's stream ends; a client access change asks again", async () => {
    const access = new FakeAccess();
    const hub = new FirmEventHub(access, { bufferSize: 10, bufferMs: 60_000 });
    const gone = listener(OTHER_MEMBER, FIRM);
    const stays = listener(MEMBER, FIRM);
    const unsubscribe = hub.subscribe(gone.sub);
    hub.subscribe(stays.sub);
    hub.publish(
      event({ type: 'member.changed', id: OTHER_MEMBER, deactivatedMember: OTHER_MEMBER }),
    );
    hub.publish(event({ type: 'client.changed', id: CLIENT, accessChanged: true }));
    await settle();
    expect(gone.ended()).toBe(true);
    expect(stays.ended()).toBe(false);
    expect(access.forgotten).toEqual([CLIENT]);
    unsubscribe();
    expect(hub.size).toBe(1);
  });

  it('subscribes to the firm event subjects of the bus', async () => {
    const got: { handler?: BusHandler } = {};
    const subjects: string[] = [];
    const hub = new FirmEventHub(new FakeAccess(), { bufferSize: 10, bufferMs: 60_000 });
    await hub.listen({
      subscribe: async (names, h) => {
        subjects.push(...names);
        got.handler = h;
      },
    });
    const a = listener(MEMBER, FIRM);
    hub.subscribe(a.sub);
    const handler = got.handler as BusHandler;
    handler('billing.firm_invoice.paid.v1', {
      eventId: KEY,
      occurredAt: '2026-12-09T10:00:00Z',
      firmId: FIRM,
      invoiceId: JOB,
      clientId: CLIENT,
    });
    handler('notify.requested', { firmId: FIRM, id: JOB });
    await settle();
    expect(subjects).toContain('billing.firm_invoice.paid.v1');
    expect(a.frames).toEqual([
      `id: ${Date.parse('2026-12-09T10:00:00Z')}-${KEY}\ndata: {"type":"invoice.changed","id":"${JOB}"}\n\n`,
    ]);
  });
});

describe('firm event mapping', () => {
  it('maps subjects to type and record id; drops payloads without firm or id', () => {
    expect(firmEventOf('work.job.status_changed.v1', { firmId: FIRM, jobId: JOB }, 5)).toEqual({
      seq: `5-${JOB}`,
      firmId: FIRM,
      type: 'job.changed',
      id: JOB,
    });
    expect(
      firmEventOf(
        'identity.member.deactivated.v1',
        { firmId: FIRM, userId: MEMBER, memberId: KEY },
        5,
      )?.deactivatedMember,
    ).toBe(MEMBER);
    expect(firmEventOf('work.job.status_changed.v1', { jobId: JOB }, 5)).toBeUndefined();
    expect(firmEventOf('practice.portal.access_changed.v1', { firmId: FIRM }, 5)).toBeUndefined();
  });

  it('orders by time, then by event id', () => {
    expect(compareSeq(`2-${KEY}`, `10-${KEY}`)).toBeLessThan(0);
    expect(compareSeq(`10-b`, `10-a`)).toBeGreaterThan(0);
    expect(compareSeq(`10-a`, `10-a`)).toBe(0);
  });
});

describe('client access check', () => {
  it('asks practice-service with the member token, caches, forgets, and fails closed', async () => {
    const upstream = new FakeFirmUpstream();
    let now = 0;
    const check = new ClientAccessCheck(upstream, { timeoutMs: 50, ttlMs: 1000, now: () => now });
    const who = { memberId: MEMBER, firmId: FIRM, token: memberToken };
    upstream.answers[`practice GET /v1/clients/${RESTRICTED}`] = { status: 404, body: {} };
    expect(await check.maySee(who, CLIENT)).toBe(true);
    expect(await check.maySee(who, CLIENT)).toBe(true);
    expect(await check.maySee(who, RESTRICTED)).toBe(false);
    expect(upstream.seen.map((s) => [s.token, s.call.path])).toEqual([
      [memberToken, `/v1/clients/${CLIENT}`],
      [memberToken, `/v1/clients/${RESTRICTED}`],
    ]);
    check.forget(CLIENT);
    await check.maySee(who, CLIENT);
    now = 2000;
    await check.maySee(who, RESTRICTED);
    expect(upstream.seen).toHaveLength(4);
    upstream.answers[`practice GET /v1/clients/${CLIENT}`] = 'hang';
    check.forget(CLIENT);
    expect(await check.maySee(who, CLIENT)).toBe(false);
    upstream.answers[`practice GET /v1/clients/${CLIENT}`] = { status: 503, body: {} };
    expect(await check.maySee(who, CLIENT)).toBe(false);
  });
});

interface StreamResult {
  status: number;
  headers: Record<string, unknown>;
  text: string;
}

/** Opens the stream on a listening BFF and collects what arrives until `until` says stop (or the stream ends). */
async function openStream(
  ctx: FirmApp,
  headers: Record<string, string>,
  until: (text: string) => boolean,
): Promise<StreamResult> {
  const port = (ctx.app.server.address() as AddressInfo).port;
  const req = request({ port, path: '/api/firm/v1/events', headers });
  req.end();
  const [res] = (await once(req, 'response')) as [IncomingMessage];
  let text = '';
  for await (const chunk of res) {
    text += (chunk as Buffer).toString();
    if (until(text)) break;
  }
  req.destroy();
  return { status: res.statusCode ?? 0, headers: res.headers, text };
}

describe('GET /api/firm/v1/events', () => {
  let ctx: FirmApp;
  afterEach(async () => ctx?.app.close());

  it('streams events of the firm and heartbeats, unbuffered', async () => {
    ctx = await firmApp();
    await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const stream = openStream(
      ctx,
      { cookie },
      (t) => t.includes('job.changed') && t.includes(':hb'),
    );
    await new Promise((r) => setTimeout(r, 30));
    ctx.hub.publish(event({ firmId: OTHER_FIRM, id: KEY, type: 'invoice.changed' }));
    ctx.hub.publish(event());
    const res = await stream;
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/event-stream; charset=utf-8');
    expect(res.headers['x-accel-buffering']).toBe('no');
    expect(res.text).toContain(frameOf(event()));
    expect(res.text).not.toContain('invoice.changed');
    expect(res.text).toContain(':hb\n\n');
  });

  it('replays after Last-Event-ID; an expired token ends the stream; a contact gets 404', async () => {
    ctx = await firmApp(
      jwt({ ws: FIRM, ws_roles: ['accountant'], exp: Date.parse('2026-12-09T10:00:01Z') / 1000 }),
    );
    await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    ctx.hub.publish(event({ seq: `1-${KEY}` }));
    ctx.hub.publish(event({ seq: `2-${KEY}`, id: KEY }));
    const res = await openStream(ctx, { cookie, 'last-event-id': `1-${KEY}` }, () => false);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain(`id: 1-${KEY}`);
    expect(res.text).toContain(`id: 2-${KEY}`);
    expect(ctx.hub.size).toBe(0);
    await ctx.app.close();

    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
    const contact = await ctx.app.inject({ url: '/api/firm/v1/events', headers: { cookie } });
    expect(contact.statusCode).toBe(404);
  });
});

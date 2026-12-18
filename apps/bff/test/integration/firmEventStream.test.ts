// The firm event stream over a real socket (SSE, TP04d): the built BFF listens on a port and a plain HTTP client reads
// what arrives, unbuffered, with heartbeats, replay after Last-Event-ID and the end of the stream at token expiry.
import { once } from 'node:events';
import { request, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FirmEvent } from '../../src/models/firmEvents.js';
import { frameOf } from '../../src/services/firmEvents.js';
import {
  CLIENT,
  FIRM,
  JOB,
  KEY,
  MEMBER,
  OTHER_FIRM,
  cookie,
  firmApp,
  jwt,
  warmUp,
  type FirmApp,
} from '../firmHarness.js';

beforeAll(warmUp, 30_000);

const event = (over: Partial<FirmEvent> = {}): FirmEvent => ({
  seq: `1000-${KEY}`,
  firmId: FIRM,
  clientId: CLIENT,
  type: 'job.changed',
  id: JOB,
  ...over,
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
  path = '/api/firm/v1/events',
): Promise<StreamResult> {
  const port = (ctx.app.server.address() as AddressInfo).port;
  const req = request({ port, path, headers });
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
    await vi.waitFor(() => expect(ctx.hub.size).toBe(1), { timeout: 5000 });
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

describe('GET /api/portal/v1/events (AF15)', () => {
  let ctx: FirmApp;
  afterEach(async () => ctx?.app.close());

  it("streams chat.changed of the contact's own client group only", async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
    await ctx.portalAccess.apply({
      eventId: KEY,
      occurredAt: '2026-12-09T09:00:00Z',
      firmId: FIRM,
      portalAccessId: KEY,
      clientId: CLIENT,
      contactId: KEY,
      accountId: MEMBER,
      active: true,
      rights: [],
      entityIds: [],
    });
    await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const stream = openStream(
      ctx,
      { cookie },
      (t) => t.includes('chat.changed') && t.includes(':hb'),
      '/api/portal/v1/events',
    );
    await vi.waitFor(() => expect(ctx.portalHub.size).toBe(1), { timeout: 5000 });
    const chat = event({ type: 'chat.changed', id: JOB, seq: `2-${KEY}-chat` });
    ctx.portalHub.publish(event({ type: 'chat.changed', id: KEY, clientId: KEY, seq: `1-${KEY}` }));
    ctx.portalHub.publish(chat);
    const res = await stream;
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/event-stream; charset=utf-8');
    expect(res.text).toContain(frameOf(chat));
    expect(res.text).not.toContain(`"id":"${KEY}"`);
  });
});

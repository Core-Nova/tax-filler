// Live chat in the BFF (AF15): chat events on the firm and portal streams, the portal hub's client check, and the chat
// state routes of both sides passed to conversation-service with the caller's own token. Made-up ids only.
import { afterEach, describe, expect, it } from 'vitest';
import {
  CHAT_CHANGED,
  CHAT_EVENT_SUBJECTS,
  chatEventOf,
  chatEventsOf,
  firmEventsOf,
  FIRM_EVENT_SUBJECTS,
  type BusHandler,
} from '../src/models/firmEvents.js';
import type { PortalAccessChanged } from '../src/models/portal.js';
import { PortalChatAccess } from '../src/services/eventAccess.js';
import { FirmEventHub, type Subscriber } from '../src/services/firmEvents.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  JOB,
  KEY,
  MEMBER,
  cookie,
  firmApp,
  jwt,
  type FirmApp,
} from './firmHarness.js';

const THREAD = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const OTHER_CLIENT = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const payload = (over: Record<string, unknown> = {}) => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  messageId: JOB,
  threadId: THREAD,
  clientId: CLIENT,
  channel: 'chat',
  ...over,
});

describe('chat events (AF15)', () => {
  it('a chat message of either side and a read marker become chat.changed with the thread id', () => {
    const at = Date.parse('2026-12-09T09:00:00Z');
    const received = firmEventsOf('conversation.message.received.v1', payload(), 0);
    expect(received.map((e) => [e.type, e.id])).toEqual([
      ['message.changed', JOB],
      [CHAT_CHANGED, THREAD],
    ]);
    expect(received[1]).toMatchObject({ firmId: FIRM, clientId: CLIENT, seq: `${at}-${KEY}-chat` });
    expect(firmEventsOf('conversation.message.sent.v1', payload(), 0)).toHaveLength(2);
    const read = { ...payload({ readerKind: 'contact', readAt: '2026-12-09T09:00:00Z' }) };
    delete (read as Record<string, unknown>).channel;
    expect(chatEventOf('conversation.chat.read.v1', read, 0)).toMatchObject({
      type: CHAT_CHANGED,
      id: THREAD,
    });
    expect(FIRM_EVENT_SUBJECTS).toContain('conversation.chat.read.v1');
    expect(new Set(FIRM_EVENT_SUBJECTS).size).toBe(FIRM_EVENT_SUBJECTS.length);
  });

  it('an e-mail, an unfiled thread or another subject is no chat event', () => {
    const mail = firmEventsOf('conversation.message.received.v1', payload({ channel: 'email' }), 0);
    expect(mail.map((e) => e.type)).toEqual(['message.changed']);
    expect(chatEventOf('conversation.message.sent.v1', payload({ clientId: undefined }), 0)).toBe(
      undefined,
    );
    expect(chatEventOf('work.job.assigned.v1', payload(), 0)).toBe(undefined);
    expect(chatEventOf('conversation.chat.read.v1', 'not json', 0)).toBe(undefined);
  });
});

function subscriber(clientIds: string[]) {
  const frames: string[] = [];
  const sub: Subscriber = {
    memberId: MEMBER,
    firmId: FIRM,
    token: 't',
    clientIds,
    send: (f) => frames.push(f),
    end: () => undefined,
  };
  return { sub, frames };
}

const noBus: BusHandler = () => undefined;
const settle = () => new Promise<void>((r) => setImmediate(r));

describe('portal chat stream hub (AF15)', () => {
  it('a contact hears only the chats of their own client groups, read from the chat subjects', async () => {
    const hub = new FirmEventHub(new PortalChatAccess(), {
      bufferSize: 10,
      bufferMs: 60_000,
      subjects: CHAT_EVENT_SUBJECTS,
      eventsOf: chatEventsOf,
    });
    const bus = { handler: noBus, subjects: [] as string[] };
    await hub.listen({
      subscribe: async (s, h) => {
        bus.subjects = s;
        bus.handler = h;
      },
    });
    const { handler, subjects } = bus;
    expect(subjects).toEqual(CHAT_EVENT_SUBJECTS);
    const mine = subscriber([CLIENT]);
    const other = subscriber([OTHER_CLIENT]);
    const nobody = subscriber([]);
    hub.subscribe(mine.sub);
    hub.subscribe(other.sub);
    hub.subscribe(nobody.sub);
    handler('conversation.message.sent.v1', payload());
    await settle();
    handler('conversation.message.received.v1', payload({ channel: 'email' }));
    handler('conversation.message.sent.v1', payload({ clientId: undefined }));
    await settle();
    expect(mine.frames).toHaveLength(1);
    expect(mine.frames[0]).toContain(`"type":"${CHAT_CHANGED}","id":"${THREAD}"`);
    expect(other.frames).toEqual([]);
    expect(nobody.frames).toEqual([]);
  });
});

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const contactAccess = (): PortalAccessChanged => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f',
  clientId: CLIENT,
  contactId: '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a',
  accountId: MEMBER,
  active: true,
  rights: [],
  entityIds: [],
});

const STATE = { threadId: THREAD, unread: 2, readByOtherAt: null, lastMessageAt: null };

describe('chat state routes (AF15)', () => {
  it('portal: state and read go to conversation-service for the contact own client, with their token', async () => {
    const token = jwt({ ws: FIRM, ws_roles: ['contact'] });
    ctx = await firmApp(token);
    await ctx.portalAccess.apply(contactAccess());
    ctx.upstream.answers['conversation GET /v1/chat/state'] = { status: 200, body: STATE };
    ctx.upstream.answers['conversation POST /v1/chat/read'] = {
      status: 200,
      body: { ...STATE, unread: 0 },
    };
    const state = await ctx.app.inject({ url: '/api/portal/v1/chat', headers: { cookie } });
    expect(state.statusCode).toBe(200);
    expect(state.json()).toEqual(STATE);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'conversation',
      token,
      call: { method: 'GET', path: `/v1/chat/state?client=${CLIENT}` },
    });
    const noCsrf = await ctx.app.inject({
      method: 'POST',
      url: '/api/portal/v1/chat/read',
      headers: { cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
    const read = await ctx.app.inject({
      method: 'POST',
      url: '/api/portal/v1/chat/read',
      headers: { cookie, 'x-csrf-token': CSRF },
    });
    expect(read.statusCode).toBe(200);
    expect(read.json().unread).toBe(0);
    const foreign = await ctx.app.inject({
      url: `/api/portal/v1/chat?client=${OTHER_CLIENT}`,
      headers: { cookie },
    });
    expect(foreign.statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(2);
  });

  it('portal: the flag off (404) is relayed unchanged', async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }));
    await ctx.portalAccess.apply(contactAccess());
    ctx.upstream.answers['conversation GET /v1/chat/state'] = {
      status: 404,
      body: { code: 'not_found', status: 404 },
    };
    const res = await ctx.app.inject({ url: '/api/portal/v1/chat', headers: { cookie } });
    expect(res.statusCode).toBe(404);
  });

  it('firm: state and read of a client chat with the member token; a bad id calls nothing', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['conversation GET /v1/chat/state'] = { status: 200, body: STATE };
    ctx.upstream.answers['conversation POST /v1/chat/read'] = { status: 200, body: STATE };
    const state = await ctx.app.inject({
      url: `/api/firm/v1/clients/${CLIENT}/chat`,
      headers: { cookie },
    });
    expect(state.statusCode).toBe(200);
    expect(ctx.upstream.pathOf('conversation', '/v1/chat/state')).toBe(
      `/v1/chat/state?client=${CLIENT}`,
    );
    const read = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/clients/${CLIENT}/chat/read`,
      headers: { cookie, 'x-csrf-token': CSRF },
    });
    expect(read.statusCode).toBe(200);
    expect(ctx.upstream.pathOf('conversation', '/v1/chat/read')).toBe(
      `/v1/chat/read?client=${CLIENT}`,
    );
    const bad = await ctx.app.inject({
      url: '/api/firm/v1/clients/nope/chat',
      headers: { cookie },
    });
    expect(bad.statusCode).toBe(404);
    expect(ctx.upstream.seen.filter((s) => s.service === 'conversation')).toHaveLength(2);
  });
});

// Live chat in the app (AF15): the chat's offline queue on the MB06 store (order, idempotency key kept, waiting on no
// connection, refused kept with its code, retry, per chat and person) and the chat lines (sides, queued bubbles, "seen").
import type { RecordEnvelope } from '@taxfiller/api-types';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { lineOf, queuedLines, withSeen, type ChatLine } from '../src/features/chat/model/chatLines';
import {
  ChatOutbox,
  OUTBOX_STORAGE_KEY,
  type QueuedMessage,
} from '../src/features/chat/model/chatOutbox';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';

const queued = (n: number, over: Partial<QueuedMessage> = {}): QueuedMessage => ({
  localId: `local-${n}`,
  key: `key-${n}`,
  userId: 'u-1',
  scope: 'portal:c-1',
  body: `Example text ${n}`,
  createdAt: `2026-12-09T10:0${n}:00Z`,
  ...over,
});

describe('chat outbox (AF15)', () => {
  it('sends in order with the kept keys and forgets what went through', async () => {
    const store = createMemoryStore();
    const outbox = new ChatOutbox(store);
    await outbox.add(queued(1));
    await outbox.add(queued(2));
    await outbox.add(queued(3, { scope: 'firm:c-1' }));
    const send = vi.fn(async () => undefined);
    const result = await outbox.flush(send, 'u-1', 'portal:c-1');
    expect(result).toEqual({ sent: 2, left: 0 });
    expect(send.mock.calls.map((c) => (c as unknown as [QueuedMessage])[0].key)).toEqual([
      'key-1',
      'key-2',
    ]);
    expect((await outbox.all()).map((q) => q.localId)).toEqual(['local-3']);
  });

  it('stops at no connection and keeps the rest waiting; a refusal is kept with its code until retried', async () => {
    const outbox = new ChatOutbox(createMemoryStore());
    await outbox.add(queued(1));
    await outbox.add(queued(2));
    const offline = vi.fn(async () => {
      throw new ApiError(0, 'network');
    });
    expect(await outbox.flush(offline, 'u-1', 'portal:c-1')).toEqual({ sent: 0, left: 2 });
    expect(offline).toHaveBeenCalledTimes(1);
    const refused = vi.fn(async () => {
      throw new ApiError(400, 'validation_failed');
    });
    await outbox.flush(refused, 'u-1', 'portal:c-1');
    const after = await outbox.of('u-1', 'portal:c-1');
    expect(after.map((q) => q.failed)).toEqual(['validation_failed', 'validation_failed']);
    const send = vi.fn(async () => undefined);
    expect(await outbox.flush(send, 'u-1', 'portal:c-1')).toEqual({ sent: 0, left: 2 });
    await outbox.retry('local-1');
    expect(await outbox.flush(send, 'u-1', 'portal:c-1')).toEqual({ sent: 1, left: 1 });
    await outbox.remove('local-2');
    expect(await outbox.of('u-1', 'portal:c-1')).toEqual([]);
  });

  it('another person never sends or sees my queue; clear empties the store; a broken store starts empty', async () => {
    const store = createMemoryStore();
    const outbox = new ChatOutbox(store);
    await outbox.add(queued(1));
    expect(await outbox.of('u-2', 'portal:c-1')).toEqual([]);
    const send = vi.fn(async () => undefined);
    await outbox.flush(send, 'u-2', 'portal:c-1');
    expect(send).not.toHaveBeenCalled();
    await outbox.clear();
    expect(await store.get(OUTBOX_STORAGE_KEY)).toBeNull();
    await store.set(OUTBOX_STORAGE_KEY, 'not json');
    expect(await outbox.all()).toEqual([]);
  });

  it('two flushes of one chat at once share one run', async () => {
    const outbox = new ChatOutbox(createMemoryStore());
    await outbox.add(queued(1));
    const send = vi.fn(async () => undefined);
    const [a, b] = await Promise.all([
      outbox.flush(send, 'u-1', 'portal:c-1'),
      outbox.flush(send, 'u-1', 'portal:c-1'),
    ]);
    expect(a).toBe(b);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

const record = (id: string, data: Record<string, unknown>): RecordEnvelope =>
  ({
    id,
    type: 'message',
    version: 1,
    data,
    status: { key: 'sent' },
    actions: [],
  }) as unknown as RecordEnvelope;

describe('chat lines (AF15)', () => {
  it('each side sees its own messages on the right', () => {
    const fromClient = record('m-1', {
      authorKind: 'contact',
      direction: 'in',
      body: 'Q',
      sentAt: '2026-12-09T10:00:00Z',
    });
    const fromFirm = record('m-2', {
      authorKind: 'member',
      direction: 'out',
      body: 'A',
      sentAt: '2026-12-09T10:05:00Z',
    });
    expect([lineOf(fromClient, 'contact').mine, lineOf(fromFirm, 'contact').mine]).toEqual([
      true,
      false,
    ]);
    expect([lineOf(fromClient, 'member').mine, lineOf(fromFirm, 'member').mine]).toEqual([
      false,
      true,
    ]);
  });

  it('queued bubbles say sending, waiting or failed', () => {
    const lines = queuedLines(
      [queued(1), queued(2), queued(3, { failed: 'validation_failed' })],
      'local-1',
    );
    expect(lines.map((l) => l.delivery)).toEqual(['sending', 'waiting', 'failed']);
    expect(lines.every((l) => l.mine)).toBe(true);
  });

  it('"seen" goes under the latest of my sent messages the other side read, and nowhere without a read time', () => {
    const lines: ChatLine[] = [
      { id: 'a', body: '', mine: true, sentAt: '2026-12-09T10:00:00Z' },
      { id: 'b', body: '', mine: false, sentAt: '2026-12-09T10:01:00Z' },
      { id: 'c', body: '', mine: true, sentAt: '2026-12-09T10:02:00Z' },
      { id: 'd', body: '', mine: true, sentAt: '2026-12-09T10:09:00Z' },
      { id: 'e', body: '', mine: true, sentAt: '2026-12-09T10:03:00Z', delivery: 'waiting' },
    ];
    const seen = withSeen(lines, '2026-12-09T10:05:00Z');
    expect(seen.filter((l) => l.seen).map((l) => l.id)).toEqual(['c']);
    expect(withSeen(lines, null)).toBe(lines);
  });
});

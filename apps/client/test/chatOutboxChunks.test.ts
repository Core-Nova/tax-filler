// The chat outbox on the chunked store (MB06 leftover): Cyrillic round trip under a 2048-byte value limit,
// migration from the old single key, the cap, and an unreadable store. Message texts are made-up examples.
import { describe, expect, it, vi } from 'vitest';
import {
  ChatOutbox,
  MAX_OUTBOX_BYTES,
  MAX_OUTBOX_MESSAGES,
  OUTBOX_STORAGE_KEY,
  OutboxFullError,
  type QueuedMessage,
} from '../src/features/chat/model/chatOutbox';
import { byteLength, type ChunkDiagnostic } from '../src/features/questionnaire/model/chunkedStore';
import type { KeyValueStore } from '../src/features/questionnaire/model/keyValueStore';

const LIMIT = 2048;

/** A store with the platform limit: a value over `limit` bytes throws. */
class FakeStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  maxValue = 0;
  broken = false;

  async get(key: string): Promise<string | null> {
    if (this.broken) throw new Error('store unreadable');
    return this.data.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    const bytes = byteLength(value);
    this.maxValue = Math.max(this.maxValue, bytes);
    if (bytes > LIMIT) throw new Error(`value of ${bytes} bytes is over the limit`);
    this.data.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.data.delete(key);
  }
}

const queued = (n: number, body = `Примерно съобщение ${n}`): QueuedMessage => ({
  localId: `local-${n}`,
  key: `key-${n}`,
  userId: 'u-1',
  scope: 'portal:c-1',
  body,
  createdAt: '2026-12-09T10:00:00Z',
});

describe('chat outbox on chunked storage', () => {
  it('keeps messages larger than one secure-store value, Cyrillic intact, and reads them after a restart', async () => {
    const store = new FakeStore();
    const outbox = new ChatOutbox(store);
    const long = 'Примерен дълъг текст. '.repeat(120); // about 5 KB in UTF-8
    await outbox.add(queued(1, long));
    await outbox.add(queued(2));
    expect(store.maxValue).toBeLessThanOrEqual(LIMIT);
    expect(store.data.size).toBeGreaterThan(2);
    const reopened = await new ChatOutbox(store).all();
    expect(reopened.map((q) => q.body)).toEqual([long, 'Примерно съобщение 2']);
  });

  it('reads the old single-key format and removes it with the first write', async () => {
    const store = new FakeStore();
    await store.set(OUTBOX_STORAGE_KEY, JSON.stringify([queued(1)]));
    const outbox = new ChatOutbox(store);
    expect((await outbox.all()).map((q) => q.localId)).toEqual(['local-1']);
    await outbox.add(queued(2));
    expect(store.data.has(OUTBOX_STORAGE_KEY)).toBe(false);
    expect((await outbox.all()).map((q) => q.localId)).toEqual(['local-1', 'local-2']);
  });

  it('sends and forgets as before, and clear leaves nothing behind', async () => {
    const store = new FakeStore();
    const outbox = new ChatOutbox(store);
    await outbox.add(queued(1));
    const send = vi.fn(async () => undefined);
    expect(await outbox.flush(send, 'u-1', 'portal:c-1')).toEqual({ sent: 1, left: 0 });
    expect(store.data.size).toBe(0);
    await outbox.add(queued(2));
    await outbox.clear();
    expect(store.data.size).toBe(0);
  });

  it('refuses a message over the count cap and drops nothing older', async () => {
    const outbox = new ChatOutbox(new FakeStore());
    for (let i = 1; i <= MAX_OUTBOX_MESSAGES; i++) await outbox.add(queued(i, 'ok'));
    await expect(outbox.add(queued(999, 'ok'))).rejects.toBeInstanceOf(OutboxFullError);
    const all = await outbox.all();
    expect(all).toHaveLength(MAX_OUTBOX_MESSAGES);
    expect(all[0]?.localId).toBe('local-1');
    await outbox.remove('local-1');
    await outbox.add(queued(999, 'ok')); // room again: the refusal did not poison the write chain
    expect((await outbox.all()).at(-1)?.localId).toBe('local-999');
  });

  it('refuses a message over the byte cap', async () => {
    const outbox = new ChatOutbox(new FakeStore());
    const big = 'я'.repeat(2500); // 5000 bytes
    let stored = 0;
    while (stored < 40) {
      try {
        await outbox.add(queued(stored + 1, big));
      } catch (e) {
        expect(e).toBeInstanceOf(OutboxFullError);
        break;
      }
      stored += 1;
    }
    expect(stored).toBeGreaterThan(10);
    expect(stored).toBeLessThan(40);
    expect(byteLength(JSON.stringify(await outbox.all()))).toBeLessThanOrEqual(MAX_OUTBOX_BYTES);
    expect(await outbox.all()).toHaveLength(stored);
  });

  it('an unreadable store gives an empty outbox and one content-free code, never a throw', async () => {
    const store = new FakeStore();
    const codes: ChunkDiagnostic[] = [];
    const outbox = new ChatOutbox(store, (c) => codes.push(c));
    await outbox.add(queued(1));
    store.broken = true;
    expect(await outbox.all()).toEqual([]);
    expect(codes).toEqual(['store_unreadable']);
    store.broken = false;
    await store.set(`${OUTBOX_STORAGE_KEY}.manifest`, 'not json');
    expect(await outbox.all()).toEqual([]);
    expect(codes).toEqual(['store_unreadable', 'manifest_unreadable']);
    expect(codes.join(' ')).not.toMatch(/съобщение/);
  });
});

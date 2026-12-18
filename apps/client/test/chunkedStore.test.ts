import { describe, expect, it, vi } from 'vitest';
import {
  type ChunkDiagnostic,
  ChunkedText,
  byteLength,
  checksum,
  splitByBytes,
} from '../src/features/questionnaire/model/chunkedStore';
import {
  AnswerQueue,
  MAX_QUEUED_ANSWERS,
  MAX_QUEUE_BYTES,
  PENDING_STORAGE_KEY,
  QueueFullError,
  type PendingAnswer,
} from '../src/features/questionnaire/model/answerQueue';
import type { KeyValueStore } from '../src/features/questionnaire/model/keyValueStore';
import {
  createEncryptedStore,
  runtimeCrypto,
} from '../src/features/questionnaire/api/encryptedStore';

const LIMIT = 2048;
const KEY = 'test.blob';

/** A store with the platform limit: a value over `limit` bytes throws; `failAt` makes write step N throw. */
class FakeStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  steps = 0;
  maxValue = 0;
  failAt: number | null = null;

  constructor(private readonly limit = LIMIT) {}

  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    this.step();
    const bytes = byteLength(value);
    this.maxValue = Math.max(this.maxValue, bytes);
    if (bytes > this.limit) throw new Error(`value of ${bytes} bytes is over the limit`);
    this.data.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.step();
    this.data.delete(key);
  }

  private step(): void {
    this.steps += 1;
    if (this.failAt !== null && this.steps === this.failAt) throw new Error('crash');
  }

  /** Same data, no failure injection: what the app sees after a restart. */
  reopen(): FakeStore {
    const next = new FakeStore(this.limit);
    for (const [k, v] of this.data) next.data.set(k, v);
    return next;
  }
}

const cyrillic = 'Доход от наем на имот в гр. София '.repeat(60);
const emoji = '🏠💶📄 '.repeat(200);
const mixed = `${cyrillic}${emoji}ASCII only ${'ж'.repeat(333)}`;

describe('byte-accurate splitting', () => {
  it('measures UTF-8 bytes, not string length', () => {
    expect(byteLength('abc')).toBe(3);
    expect(byteLength('Ж')).toBe(2);
    expect(byteLength('€')).toBe(3);
    expect(byteLength('🏠')).toBe(4);
    expect('🏠'.length).toBe(2);
  });

  it('keeps every chunk within the budget and loses nothing, for Cyrillic, emoji and a mix', () => {
    for (const text of [cyrillic, emoji, mixed, 'x'.repeat(5000), 'Ж'.repeat(1401)]) {
      const chunks = splitByBytes(text, 1400);
      expect(chunks.join('')).toBe(text);
      for (const c of chunks) expect(byteLength(c)).toBeLessThanOrEqual(1400);
      expect(chunks.length).toBeGreaterThanOrEqual(Math.ceil(byteLength(text) / 1400));
    }
  });

  it('never splits a character: an emoji that would straddle the edge moves whole to the next chunk', () => {
    const chunks = splitByBytes('aaa🏠bbb', 5);
    expect(chunks).toEqual(['aaa', '🏠b', 'bb']);
    expect(chunks.every((c) => !/[\uD800-\uDBFF]$/.test(c))).toBe(true);
  });

  it('gives no chunks for an empty text', () => {
    expect(splitByBytes('', 10)).toEqual([]);
  });
});

describe('ChunkedText round trip', () => {
  it.each([
    ['nothing', ''],
    ['one small value', 'x'],
    ['Cyrillic over several chunks', cyrillic],
    ['emoji over several chunks', emoji],
    ['a mix', mixed],
  ])('%s', async (_name, text) => {
    const store = new FakeStore();
    const blob = new ChunkedText(store, KEY);
    await blob.write(text);
    expect(await new ChunkedText(store, KEY).read()).toBe(text === '' ? null : text);
    expect(store.maxValue).toBeLessThanOrEqual(LIMIT);
  });

  it('replaces a longer text with a shorter one and keeps only two generations on the device', async () => {
    const store = new FakeStore();
    const blob = new ChunkedText(store, KEY);
    for (const text of [mixed, cyrillic, 'short', emoji, 'last']) await blob.write(text);
    expect(await blob.read()).toBe('last');
    const keys = [...store.data.keys()];
    expect(keys.filter((k) => k.includes('.g')).length).toBeLessThanOrEqual(
      splitByBytes(emoji, 1400).length + 1,
    );
    await blob.clear();
    expect([...store.data.keys()]).toEqual([]);
  });

  it('removes stale chunks of earlier generations on the next write', async () => {
    const store = new FakeStore();
    const blob = new ChunkedText(store, KEY);
    await blob.write(mixed);
    await blob.write(mixed + '1');
    await blob.write('a');
    await blob.write('b');
    const chunkKeys = [...store.data.keys()].filter((k) => /\.g\d+\.c\d+$/.test(k));
    expect(chunkKeys).toHaveLength(2); // current and previous, one chunk each
  });
});

async function stepsOf(run: (blob: ChunkedText) => Promise<void>, seed: string | null) {
  const probe = new FakeStore();
  const blob = new ChunkedText(probe, KEY);
  if (seed !== null) await blob.write(seed);
  probe.steps = 0;
  await run(blob);
  return probe.steps;
}

describe('crash safety', () => {
  it('after a crash at any step of a write, the old or the new text is readable, never a mix', async () => {
    const oldText = mixed;
    const newText = `${emoji}${cyrillic}`;
    const total = await stepsOf((b) => b.write(newText), oldText);
    expect(total).toBeGreaterThan(5);
    for (let n = 1; n <= total; n++) {
      const store = new FakeStore();
      await new ChunkedText(store, KEY).write(oldText);
      store.steps = 0;
      store.failAt = n;
      await expect(new ChunkedText(store, KEY).write(newText)).rejects.toThrow('crash');
      const seen = await new ChunkedText(store.reopen(), KEY).read();
      expect([oldText, newText], `crash at step ${n}`).toContain(seen);
      // the next write after the crash works and cleans up what the crash left behind
      const after = store.reopen();
      await new ChunkedText(after, KEY).write('next');
      expect(await new ChunkedText(after, KEY).read()).toBe('next');
      await new ChunkedText(after, KEY).write('next two');
      expect([...after.data.keys()].filter((k) => /\.c\d+$/.test(k))).toHaveLength(2);
    }
  });

  it('after a crash at any step of the first write, the text is absent or complete', async () => {
    const total = await stepsOf((b) => b.write(mixed), null);
    for (let n = 1; n <= total; n++) {
      const store = new FakeStore();
      store.failAt = n;
      await expect(new ChunkedText(store, KEY).write(mixed)).rejects.toThrow('crash');
      expect([null, mixed], `crash at step ${n}`).toContain(
        await new ChunkedText(store.reopen(), KEY).read(),
      );
    }
  });

  it('after a crash at any step of a clear, the old text or nothing is readable', async () => {
    const total = await stepsOf((b) => b.clear(), mixed);
    for (let n = 1; n <= total; n++) {
      const store = new FakeStore();
      await new ChunkedText(store, KEY).write(mixed);
      store.steps = 0;
      store.failAt = n;
      await expect(new ChunkedText(store, KEY).clear()).rejects.toThrow('crash');
      expect([null, mixed], `crash at step ${n}`).toContain(
        await new ChunkedText(store.reopen(), KEY).read(),
      );
    }
  });
});

describe('damaged and old data', () => {
  it('migrates the old single-key format on first read and drops it on the first write', async () => {
    const store = new FakeStore(10_000);
    store.data.set(KEY, 'old format value');
    const blob = new ChunkedText(store, KEY);
    expect(await blob.read()).toBe('old format value');
    await blob.write('new value');
    expect(store.data.has(KEY)).toBe(false);
    expect(await blob.read()).toBe('new value');
  });

  it('a checksum mismatch in the newest generation falls back to the previous one, with one diagnostic', async () => {
    const store = new FakeStore();
    const codes: ChunkDiagnostic[] = [];
    const blob = new ChunkedText(store, KEY, { onDiagnostic: (c) => codes.push(c) });
    await blob.write('first version');
    await blob.write('second version');
    const manifest = JSON.parse(store.data.get(`${KEY}.manifest`) ?? '{}') as {
      cur: { g: number };
    };
    store.data.set(`${KEY}.g${manifest.cur.g}.c0`, 'second versioX'); // same length, wrong content
    expect(await blob.read()).toBe('first version');
    expect(codes).toEqual(['generation_fallback']);
  });

  it('a missing chunk (count mismatch) in the newest generation falls back too', async () => {
    const store = new FakeStore();
    const blob = new ChunkedText(store, KEY);
    await blob.write(cyrillic);
    await blob.write(emoji);
    const manifest = JSON.parse(store.data.get(`${KEY}.manifest`) ?? '{}') as {
      cur: { g: number };
    };
    store.data.delete(`${KEY}.g${manifest.cur.g}.c1`);
    expect(await blob.read()).toBe(cyrillic);
  });

  it('when nothing is readable the result is empty, with one diagnostic and no throw', async () => {
    const store = new FakeStore();
    const codes: ChunkDiagnostic[] = [];
    const blob = new ChunkedText(store, KEY, { onDiagnostic: (c) => codes.push(c) });
    await blob.write('only version');
    for (const k of [...store.data.keys()]) if (k.includes('.c0')) store.data.set(k, 'garbage');
    expect(await blob.read()).toBeNull();
    expect(codes).toEqual(['store_unreadable']);
    store.data.set(`${KEY}.manifest`, '{not json');
    codes.length = 0;
    expect(await blob.read()).toBeNull();
    expect(codes).toEqual(['manifest_unreadable']);
    const broken: KeyValueStore = {
      get: async () => {
        throw new Error('keystore locked');
      },
      set: async () => undefined,
      remove: async () => undefined,
    };
    const lockedCodes: ChunkDiagnostic[] = [];
    const locked = new ChunkedText(broken, KEY, { onDiagnostic: (c) => lockedCodes.push(c) });
    expect(await locked.read()).toBeNull();
    expect(lockedCodes).toEqual(['store_unreadable']);
  });

  it('a blob can be written again after its manifest was damaged', async () => {
    const store = new FakeStore();
    const blob = new ChunkedText(store, KEY);
    await blob.write('one');
    store.data.set(`${KEY}.manifest`, '[]');
    await blob.write('two');
    expect(await blob.read()).toBe('two');
  });

  it('checksum differs for different texts', () => {
    expect(checksum('a')).not.toBe(checksum('b'));
  });
});

const pending = (key: string, value: PendingAnswer['value']): PendingAnswer => ({
  userId: 'u1',
  caseId: 'c1',
  key,
  value,
  version: 1,
});

describe('AnswerQueue on a store with a 2048-byte value limit', () => {
  it('keeps a long Cyrillic queue, survives a restart and never writes a value over the limit', async () => {
    const store = new FakeStore();
    const queue = new AnswerQueue(store);
    for (let i = 0; i < 60; i++) {
      await queue.enqueue(pending(`A${i}`, `Описание на имот номер ${i} 🏠 `.repeat(3)));
    }
    expect(store.maxValue).toBeLessThanOrEqual(LIMIT);
    const reopened = await new AnswerQueue(store.reopen()).all();
    expect(reopened).toHaveLength(60);
    expect(reopened[59]?.key).toBe('A59');
    await queue.clear();
    expect([...store.data.keys()]).toEqual([]);
  });

  it('stays under the limit through the encrypted store as well (base64 and tag overhead)', async () => {
    const crypto = runtimeCrypto();
    expect(crypto).not.toBeNull();
    const raw = new FakeStore();
    const keys = new FakeStore();
    const encrypted = createEncryptedStore(raw, keys, crypto!);
    const queue = new AnswerQueue(encrypted);
    for (let i = 0; i < 30; i++) await queue.enqueue(pending(`A${i}`, `Ж${'я'.repeat(120)}${i}`));
    expect(raw.maxValue).toBeLessThanOrEqual(LIMIT);
    expect(raw.maxValue).toBeGreaterThan(1500); // chunks really are large, not trivially small
    expect(await queue.all()).toHaveLength(30);
    expect(await new AnswerQueue(encrypted).all()).toHaveLength(30);
  });

  it('reads a queue written in the old single-key format and moves it to chunks', async () => {
    const store = new FakeStore(10_000);
    store.data.set(
      PENDING_STORAGE_KEY,
      JSON.stringify([pending('A1', 'yes'), pending('A2', 'no')]),
    );
    const queue = new AnswerQueue(store);
    expect((await queue.all()).map((p) => p.key)).toEqual(['A1', 'A2']);
    await queue.enqueue(pending('A3', 'maybe'));
    expect(store.data.has(PENDING_STORAGE_KEY)).toBe(false);
    expect((await new AnswerQueue(store).all()).map((p) => p.key)).toEqual(['A1', 'A2', 'A3']);
  });

  it('starts empty and reports one diagnostic when the stored queue is unreadable', async () => {
    const store = new FakeStore();
    const codes: ChunkDiagnostic[] = [];
    const queue = new AnswerQueue(store, (c) => codes.push(c));
    await queue.enqueue(pending('A1', 'yes'));
    store.data.set(`${PENDING_STORAGE_KEY}.manifest`, 'garbage');
    expect(await queue.all()).toEqual([]);
    expect(codes).toEqual(['manifest_unreadable']);
  });
});

describe('queue cap', () => {
  it('refuses the answer over the count cap and keeps every older one', async () => {
    const store = new FakeStore(100_000);
    const queue = new AnswerQueue(store);
    for (let i = 0; i < MAX_QUEUED_ANSWERS; i++) await queue.enqueue(pending(`A${i}`, 1));
    await expect(queue.enqueue(pending('extra', 1))).rejects.toBeInstanceOf(QueueFullError);
    const all = await queue.all();
    expect(all).toHaveLength(MAX_QUEUED_ANSWERS);
    expect(all[0]?.key).toBe('A0');
    // a newer answer to a question already queued replaces it and is still accepted
    await queue.enqueue(pending('A5', 2));
    expect((await queue.all()).at(-1)).toMatchObject({ key: 'A5', value: 2 });
    // and the queue keeps working after a refusal
    await queue.discard('c1', 'A0');
    await queue.enqueue(pending('extra', 1));
    expect(await queue.all()).toHaveLength(MAX_QUEUED_ANSWERS);
  });

  it('refuses the answer over the byte cap', async () => {
    const queue = new AnswerQueue(new FakeStore(100_000));
    const big = 'Ж'.repeat(5000);
    let stored = 0;
    for (; stored < 100; stored++) {
      try {
        await queue.enqueue(pending(`A${stored}`, big));
      } catch (e) {
        expect(e).toBeInstanceOf(QueueFullError);
        break;
      }
    }
    expect(stored).toBeGreaterThan(0);
    expect(stored).toBeLessThan(100);
    const bytes = byteLength(JSON.stringify(await queue.all()));
    expect(bytes).toBeLessThanOrEqual(MAX_QUEUE_BYTES);
    expect(await queue.all()).toHaveLength(stored);
  });

  it('a storage failure while saving does not throw to the caller', async () => {
    const store = new FakeStore();
    const queue = new AnswerQueue(store);
    store.failAt = 1;
    await expect(queue.enqueue(pending('A1', 'x'))).resolves.toBeUndefined();
    vi.restoreAllMocks();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Api } from '../src/api/client';
import { ApiError } from '../src/api/client';
import { UploadTransferError, type PickedFile } from '../src/documents/io';
import { DropResults } from '../src/features/documents/components/DropResults';
import { type DropItem, overallPercent } from '../src/features/documents/model/dropQueue';
import {
  UploadQueue,
  type Uploader,
  createBlobHolder,
} from '../src/features/documents/model/uploadQueue';
import { parseQueue, serializeQueue } from '../src/features/documents/model/uploadPersist';
import { isRetryable, retryDelay } from '../src/features/documents/model/uploadRetry';
import { ChunkedText, byteLength } from '../src/features/questionnaire';
import { type KeyValueStore, createMemoryStore } from '../src/platform/keyValueStore';
import { html } from './render';

const api = {} as Api;
const file = (name: string): PickedFile => ({
  name,
  type: 'application/pdf',
  size: 100,
  blob: new Blob(['x']),
});

/** Lets promises and zero-delay timers run. */
const settle = () => vi.advanceTimersByTimeAsync(0);

interface Call {
  name: string;
  signal: AbortSignal;
  progress: (p: number) => void;
  ok: () => void;
  fail: (e: unknown) => void;
}

function recorder(calls: Call[]): Uploader {
  return (_api, _case, f, { signal }, progress) =>
    new Promise((ok, fail) => {
      calls.push({ name: f.name, signal, progress, ok: () => ok('doc'), fail });
    });
}

function harness(
  opts: {
    store?: ReturnType<typeof createMemoryStore>;
    blobs?: ReturnType<typeof createBlobHolder>;
  } = {},
) {
  const calls: Call[] = [];
  const upload = recorder(calls);
  const store = opts.store ?? createMemoryStore();
  const blobs = opts.blobs ?? createBlobHolder();
  const queue = new UploadQueue({ store, blobs, upload, random: () => 0.5 });
  queue.attach(api);
  return { queue, calls, store, blobs };
}

const states = (q: UploadQueue) => q.getSnapshot().map((i) => [i.name, i.state]);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const at = (attempt: number, r: number) => retryDelay(attempt, () => r);

describe('retry rules', () => {
  it('repeats no connection, 5xx and 429, and nothing else', () => {
    expect(isRetryable(new ApiError(0, 'network'))).toBe(true);
    expect(isRetryable(new UploadTransferError(0))).toBe(true);
    expect(isRetryable(new UploadTransferError(503))).toBe(true);
    expect(isRetryable(new ApiError(500, 'x'))).toBe(true);
    expect(isRetryable(new ApiError(429, 'rate_limited'))).toBe(true);
    expect(isRetryable(new ApiError(400, 'x'))).toBe(false);
    expect(isRetryable(new ApiError(413, 'file_too_large'))).toBe(false);
    expect(isRetryable(new UploadTransferError(403))).toBe(false);
    expect(isRetryable(new Error('boom'))).toBe(false);
  });

  it('doubles the wait with jitter and stops growing at the cap', () => {
    expect([1, 2, 3, 4].map((n) => at(n, 0))).toEqual([500, 1000, 2000, 4000]);
    expect([1, 2, 3, 4].map((n) => at(n, 0.999))).toEqual([999, 1999, 3998, 7996]);
    expect(at(10, 0)).toBe(15000);
    expect(at(10, 0.999)).toBeLessThan(30000);
  });
});

describe('the queue: progress and cancel', () => {
  it('shows progress per file and overall, two files at a time', async () => {
    const { queue, calls } = harness();
    await queue.add([file('a.pdf'), file('b.pdf'), file('c.pdf')], 'case-1');
    expect(states(queue)).toEqual([
      ['a.pdf', 'uploading'],
      ['b.pdf', 'uploading'],
      ['c.pdf', 'waiting'],
    ]);
    calls[0]!.progress(40);
    calls[1]!.progress(20.4);
    expect(queue.getSnapshot().map((i) => i.percent)).toEqual([40, 20, 0]);
    expect(overallPercent(queue.getSnapshot())).toBe(20);
    calls[0]!.ok();
    await settle();
    expect(states(queue)).toEqual([
      ['a.pdf', 'done'],
      ['b.pdf', 'uploading'],
      ['c.pdf', 'uploading'],
    ]);
    expect(overallPercent(queue.getSnapshot())).toBe(40);
  });

  it('tells the idle listener once when the batch is over', async () => {
    const { queue, calls } = harness();
    const idle = vi.fn();
    queue.onIdle(idle);
    await queue.add([file('a.pdf'), file('b.pdf')], 'case-1');
    calls[0]!.ok();
    await settle();
    expect(idle).not.toHaveBeenCalled();
    calls[1]!.ok();
    await settle();
    expect(idle).toHaveBeenCalledTimes(1);
  });
});

describe('the queue: retries', () => {
  it('retries a network error after the backoff, from zero, and then succeeds', async () => {
    const { queue, calls } = harness();
    await queue.add([file('a.pdf')], 'case-1');
    calls[0]!.progress(70);
    calls[0]!.fail(new UploadTransferError(0));
    await settle();
    expect(queue.getSnapshot()[0]).toMatchObject({ state: 'waiting', attempt: 1, percent: 0 });
    await vi.advanceTimersByTimeAsync(749);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1); // attempt 1: 500 + 0.5 * 500
    expect(calls).toHaveLength(2);
    calls[1]!.fail(new ApiError(503, 'unavailable'));
    await settle();
    await vi.advanceTimersByTimeAsync(1499); // attempt 2: 1000 + 0.5 * 1000
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(3);
    calls[2]!.ok();
    await settle();
    expect(states(queue)).toEqual([['a.pdf', 'done']]);
  });

  it('follows the whole schedule and then waits for a manual retry', async () => {
    const { queue, calls } = harness();
    await queue.add([file('a.pdf')], 'case-1');
    const waits: number[] = [];
    for (let n = 0; n < 5; n += 1) {
      calls[n]!.fail(new ApiError(429, 'rate_limited'));
      await settle();
      const before = calls.length;
      let waited = 0;
      while (calls.length === before) {
        await vi.advanceTimersByTimeAsync(250);
        waited += 250;
      }
      waits.push(waited);
    }
    expect(waits).toEqual([750, 1500, 3000, 6000, 12000]);
    calls[5]!.fail(new ApiError(500, 'x'));
    await settle();
    expect(queue.getSnapshot()[0]).toMatchObject({ state: 'failed', code: 'x' });
    await vi.advanceTimersByTimeAsync(60000);
    expect(calls).toHaveLength(6);
    queue.retry(1);
    await settle();
    expect(calls).toHaveLength(7);
    expect(queue.getSnapshot()[0]).toMatchObject({ state: 'uploading', attempt: 0 });
  });

  it('does not retry a 4xx answer', async () => {
    const { queue, calls } = harness();
    await queue.add([file('a.pdf')], 'case-1');
    calls[0]!.fail(new ApiError(422, 'unreadable_file'));
    await settle();
    await vi.advanceTimersByTimeAsync(120000);
    expect(calls).toHaveLength(1);
    expect(queue.getSnapshot()[0]).toMatchObject({ state: 'failed', code: 'unreadable_file' });
  });
});

describe('the queue: cancel', () => {
  it('cancels a working file, aborts its transfer and starts the next one', async () => {
    const { queue, calls } = harness();
    await queue.add([file('a.pdf'), file('b.pdf'), file('c.pdf')], 'case-1');
    queue.cancel(1);
    await settle();
    expect(calls[0]!.signal.aborted).toBe(true);
    expect(states(queue)).toEqual([
      ['b.pdf', 'uploading'],
      ['c.pdf', 'uploading'],
    ]);
    calls[0]!.fail(new UploadTransferError(0)); // the aborted transfer ends: no retry, no row
    await settle();
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(3);
  });

  it('cancels a file waiting for its retry', async () => {
    const { queue, calls } = harness();
    await queue.add([file('a.pdf')], 'case-1');
    calls[0]!.fail(new UploadTransferError(0));
    await settle();
    queue.cancel(1);
    await vi.advanceTimersByTimeAsync(60000);
    expect(calls).toHaveLength(1);
    expect(queue.getSnapshot()).toEqual([]);
  });

  it('fails a file at once when there is no case', async () => {
    const { queue, calls } = harness();
    await queue.add([file('a.pdf')], undefined);
    expect(calls).toHaveLength(0);
    expect(queue.getSnapshot()[0]).toMatchObject({ state: 'failed', code: 'generic' });
  });

  it('keeps going without a screen: uploads wait for a session, then start', async () => {
    const calls: string[] = [];
    const queue = new UploadQueue({
      store: createMemoryStore(),
      blobs: createBlobHolder(),
      upload: async (_a, _c, f) => void calls.push(f.name),
      random: () => 0,
    });
    await queue.add([file('a.pdf')], 'case-1');
    expect(calls).toEqual([]);
    queue.attach(api);
    await settle();
    expect(calls).toEqual(['a.pdf']);
  });
});

describe('persistence', () => {
  it('saves metadata only and restores after a reload', async () => {
    const store = createMemoryStore();
    const blobs = createBlobHolder();
    const first = harness({ store, blobs });
    await first.queue.add([file('a.pdf'), file('b.pdf'), file('c.pdf')], 'case-1');
    first.calls[0]!.ok();
    await settle();
    const saved = (await new ChunkedText(store, 'documents.uploadQueue.v1').read()) ?? '';
    expect(saved).not.toContain('blob');
    expect(JSON.parse(saved)).toHaveLength(2); // the finished file is not kept

    // reload: a new queue on the same store; the bytes of b.pdf are still in the session, c.pdf's are not
    blobs.delete(3);
    const second = harness({ store, blobs });
    await second.queue.restore();
    await settle();
    expect(second.calls.map((c) => c.name)).toEqual(['b.pdf']);
    expect(second.queue.getSnapshot()).toMatchObject([
      { name: 'b.pdf', state: 'uploading', caseId: 'case-1' },
      { name: 'c.pdf', state: 'failed', code: 'file_gone' },
    ]);
    await second.queue.add([file('d.pdf')], 'case-1');
    expect(second.queue.getSnapshot().map((i) => i.id)).toEqual([2, 3, 4]);
  });

  it('cuts a full queue into chunks a phone keystore takes, and restores it (MB06)', async () => {
    const data = new Map<string, string>();
    const store: KeyValueStore = {
      get: (k) => Promise.resolve(data.get(k) ?? null),
      set: (k, v) => {
        data.set(k, v);
        return Promise.resolve();
      },
      remove: (k) => {
        data.delete(k);
        return Promise.resolve();
      },
    };
    const blobs = createBlobHolder();
    const first = harness({ store, blobs });
    // 20 waiting files with long Cyrillic names: about 6 KB of JSON, three times one keystore value
    const names = Array.from(
      { length: 20 },
      (_, i) => `${'Документ за доход '.repeat(6)}${String(i)}.pdf`,
    );
    await first.queue.add(names.map(file), 'case-1');
    await settle();
    const values = [...data.values()];
    expect(values.length).toBeGreaterThan(3);
    for (const v of values) expect(byteLength(v)).toBeLessThanOrEqual(1400);
    expect(data.has('documents.uploadQueue.v1')).toBe(false);

    const second = harness({ store, blobs });
    await second.queue.restore();
    await settle();
    expect(second.queue.getSnapshot().map((i) => i.name)).toEqual(names);
  });

  it('reads a queue saved in the old single-value form and replaces it with chunks', async () => {
    const store = createMemoryStore();
    const old = JSON.stringify([{ id: 7, name: 'old.pdf', state: 'failed', code: 'x' }]);
    await store.set('documents.uploadQueue.v1', old);
    const { queue } = harness({ store });
    await queue.restore();
    expect(queue.getSnapshot()).toMatchObject([{ name: 'old.pdf', state: 'failed' }]);
    await queue.add([file('new.pdf')], 'case-1');
    await settle();
    expect(await store.get('documents.uploadQueue.v1')).toBeNull();
    expect(await store.get('documents.uploadQueue.v1.manifest')).not.toBeNull();
  });

  it('forgets everything on sign-out: uploads stop, rows and saved metadata go', async () => {
    const store = createMemoryStore();
    const { queue, calls, blobs } = harness({ store });
    await queue.add([file('a.pdf'), file('b.pdf'), file('c.pdf')], 'case-1');
    await settle();
    expect(calls).toHaveLength(2);
    await queue.forget();
    expect(calls.every((c) => c.signal.aborted)).toBe(true);
    expect(queue.getSnapshot()).toEqual([]);
    expect(blobs.get(3)).toBeUndefined();
    await settle();
    const again = harness({ store });
    await again.queue.restore();
    expect(again.queue.getSnapshot()).toEqual([]);
  });

  it('reads damaged data as an empty queue and keeps at most 20 rows', () => {
    expect(parseQueue('not json')).toEqual([]);
    expect(parseQueue('{"a":1}')).toEqual([]);
    expect(parseQueue(JSON.stringify([{ id: 1, name: 'a', state: 'bogus' }, 5]))).toEqual([]);
    const many: DropItem[] = Array.from({ length: 30 }, (_, i) => ({
      id: i + 1,
      name: `f${i}.pdf`,
      state: 'failed',
      percent: 0,
    }));
    expect(JSON.parse(serializeQueue(many))).toHaveLength(20);
  });
});

describe('rows', () => {
  const rows: DropItem[] = [
    { id: 1, name: 'a.pdf', state: 'uploading', percent: 30 },
    { id: 2, name: 'b.pdf', state: 'waiting', percent: 0, attempt: 2 },
    { id: 3, name: 'c.pdf', state: 'failed', percent: 0, code: 'network' },
  ];

  it('gives the bars a progressbar role with their value', () => {
    const out = html(<DropResults items={rows} overall={15} onClear={() => undefined} />);
    expect(out).toContain('role="progressbar"');
    expect(out).toContain('aria-valuenow="30"');
    expect(out).toContain('aria-valuenow="15"');
    expect(out).toContain('aria-valuemax="100"');
    expect(out).toContain('drop-retry-3');
    expect(out).toContain('drop-cancel-1');
    expect(out).toContain('опит 2');
  });
});

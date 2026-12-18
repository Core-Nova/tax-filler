import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import {
  AnswerQueue,
  PENDING_STORAGE_KEY,
  type PendingAnswer,
  isRetryable,
} from '../src/features/questionnaire/model/answerQueue';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';
import type { InterviewResponse } from '../src/interview/types';

const item = (key: string, value: PendingAnswer['value'], version = 4): PendingAnswer => ({
  userId: 'u1',
  caseId: 'c1',
  key,
  value,
  version,
});

function response(version: number): InterviewResponse {
  return {
    case: { id: 'c1', taxYear: 2026, currency: 'EUR', status: 'in_progress', version },
    step: {
      schemaVersion: 1,
      question: null,
      done: true,
      progress: { answered: 1, total: 2 },
      blocks: [],
    },
    currentValue: null,
    answers: {},
  };
}

describe('which failures are queued', () => {
  it('queues network errors, timeouts and gateway errors', () => {
    for (const status of [0, 408, 502, 503, 504]) {
      expect(isRetryable(new ApiError(status, 'x'))).toBe(true);
    }
  });

  it('does not queue validation errors, conflicts or anything that is not an API error', () => {
    for (const status of [400, 401, 403, 404, 409, 422, 500]) {
      expect(isRetryable(new ApiError(status, 'x'))).toBe(false);
    }
    expect(isRetryable(new Error('boom'))).toBe(false);
  });
});

describe('AnswerQueue', () => {
  let store = createMemoryStore();
  let queue: AnswerQueue;
  beforeEach(() => {
    store = createMemoryStore();
    queue = new AnswerQueue(store);
  });

  it('replays in the order the answers were given, chaining the case version', async () => {
    await queue.enqueue(item('A1', 'yes', 4));
    await queue.enqueue(item('A2', 1000, 4));
    await queue.enqueue(item('A3', ['x'], 4));
    const send = vi.fn(async (p: PendingAnswer) => response(p.version + 1));
    const r = await queue.flush(send, 'u1');
    expect(send.mock.calls.map(([p]) => [p.key, p.version])).toEqual([
      ['A1', 4],
      ['A2', 5],
      ['A3', 6],
    ]);
    expect(r.stillQueued).toBe(0);
    expect(r.last?.key).toBe('A3');
    expect(await queue.all()).toEqual([]);
    expect(await store.get(PENDING_STORAGE_KEY)).toBeNull();
    expect(await store.get(`${PENDING_STORAGE_KEY}.manifest`)).toBeNull();
  });

  it('keeps the answer and what follows when the connection is still down', async () => {
    await queue.enqueue(item('A1', 'yes'));
    await queue.enqueue(item('A2', 'no'));
    const send = vi.fn(async (): Promise<InterviewResponse> => {
      throw new ApiError(0, 'network');
    });
    const r = await queue.flush(send, 'u1');
    expect(send).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ stillQueued: 2 });
    expect((await queue.all()).map((p) => p.key)).toEqual(['A1', 'A2']);
  });

  it('on a 409 drops the queued answers of that case and reports the conflict', async () => {
    await queue.enqueue(item('A1', 'yes'));
    await queue.enqueue(item('A2', 'no'));
    const send = vi.fn(async (): Promise<InterviewResponse> => {
      throw new ApiError(409, 'case_changed');
    });
    const r = await queue.flush(send, 'u1');
    expect(send).toHaveBeenCalledTimes(1);
    expect(r.conflictCaseId).toBe('c1');
    expect(r.stillQueued).toBe(0);
    expect(await queue.all()).toEqual([]);
  });

  it('drops an answer the server refuses and goes on with the next', async () => {
    await queue.enqueue(item('A1', 'bad'));
    await queue.enqueue(item('A2', 'ok'));
    const send = vi.fn(async (p: PendingAnswer) => {
      if (p.key === 'A1') throw new ApiError(422, 'validation_failed');
      return response(9);
    });
    const r = await queue.flush(send, 'u1');
    expect(r.rejectedCode).toBe('validation_failed');
    expect(r.last?.key).toBe('A2');
    expect(await queue.all()).toEqual([]);
  });

  it('a newer answer to the same question replaces the older one', async () => {
    await queue.enqueue(item('A1', 'yes'));
    await queue.enqueue(item('A2', 'no'));
    await queue.enqueue(item('A1', 'no'));
    expect((await queue.all()).map((p) => [p.key, p.value])).toEqual([
      ['A2', 'no'],
      ['A1', 'no'],
    ]);
  });

  it('survives a restart: a new queue on the same store sees the answers', async () => {
    await queue.enqueue(item('A1', 'yes'));
    const reopened = new AnswerQueue(store);
    expect(await reopened.pendingFor('u1', 'c1')).toEqual([item('A1', 'yes')]);
    expect(await reopened.pendingFor('u2', 'c1')).toEqual([]);
    const r = await reopened.flush(async () => response(5), 'u1');
    expect(r.stillQueued).toBe(0);
    expect(await new AnswerQueue(store).all()).toEqual([]);
  });

  it('stores only what is needed and ignores unreadable data', async () => {
    await queue.enqueue(item('A1', 'yes'));
    const chunk = (await store.get(`${PENDING_STORAGE_KEY}.g1.c0`)) ?? '[]';
    const raw = JSON.parse(chunk) as object[];
    expect(Object.keys(raw[0]!).sort()).toEqual(['caseId', 'key', 'userId', 'value', 'version']);
    await queue.clear();
    await store.set(PENDING_STORAGE_KEY, '{not json'); // old single-key format, damaged
    expect(await queue.all()).toEqual([]);
    await store.set(PENDING_STORAGE_KEY, JSON.stringify([{ key: 1 }, item('A1', 'x')]));
    expect(await queue.all()).toEqual([item('A1', 'x')]);
  });

  it('shares one run between concurrent flushes', async () => {
    await queue.enqueue(item('A1', 'yes'));
    const send = vi.fn(async () => response(5));
    await Promise.all([queue.flush(send, 'u1'), queue.flush(send, 'u1')]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('clear removes everything', async () => {
    await queue.enqueue(item('A1', 'yes'));
    await queue.clear();
    expect(await queue.all()).toEqual([]);
  });
});

describe('where the queue is kept', () => {
  it('uses the platform secure storage, which on the web is memory only and never localStorage', async () => {
    const local = { setItem: vi.fn(), getItem: vi.fn(() => null), removeItem: vi.fn() };
    vi.stubGlobal('localStorage', local);
    try {
      const { createPersistentStore } =
        await import('../src/features/questionnaire/api/persistentStore');
      const store = createPersistentStore();
      await store.set('k', 'v');
      expect(await store.get('k')).toBe('v');
      await store.remove('k');
      expect(await store.get('k')).toBeNull();
      expect(local.setItem).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

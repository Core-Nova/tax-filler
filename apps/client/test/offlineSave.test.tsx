// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { setAnswerQueue } from '../src/features/questionnaire/api/answerQueueInstance';
import { QuestionPerScreenProbe } from './offlineProbe';
import { AnswerQueue, QueueFullError } from '../src/features/questionnaire/model/answerQueue';
import { RETRY_EVERY_MS } from '../src/features/questionnaire/model/saveStatus';
import { createMemoryStore } from '../src/platform/keyValueStore';
import { forgetCase } from '../src/features/questionnaire/model/stepMemory';
import type { InterviewResponse } from '../src/interview/types';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router }));

function reply(key: string | null, version: number): InterviewResponse {
  return {
    case: { id: 'c1', taxYear: 2026, currency: 'EUR', status: 'in_progress', version },
    step: {
      schemaVersion: 1,
      question: key ? { key, block: 'b', type: 'TEXT', text: { bg: key, en: key } } : null,
      done: key === null,
      progress: { answered: 0, total: 3 },
      blocks: [],
    },
    currentValue: null,
    answers: {},
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

type PutResult = 'network' | 'timeout' | 409 | 422 | 'ok';

/** A fake BFF: the answer endpoint follows `puts`, one result per call (the last one repeats). */
function fakeServer(puts: PutResult[]) {
  const sent: { key: string; ifMatch: string | null; body: string }[] = [];
  let version = 7;
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/v1/bootstrap')) return json({ code: 'not_found' }, 404); // older BFF: /me instead
    if (url.endsWith('/api/v1/me')) return json({ id: 'u1', roles: [], via: 'cookie' });
    if (url.endsWith('/api/v1/flags')) return json({ flags: {}, revision: 1 });
    if (url.endsWith('/api/v1/cases')) return json({ ...reply('Q1', version).case });
    if (url.includes('/answers/')) {
      const headers = init?.headers as Record<string, string>;
      sent.push({
        key: decodeURIComponent(url.split('/answers/')[1]!),
        ifMatch: headers['if-match'] ?? null,
        body: String(init?.body),
      });
      const result = puts[Math.min(sent.length - 1, puts.length - 1)];
      if (result === 'network') throw new TypeError('offline');
      if (result === 'timeout') return json({ code: 'upstream_timeout' }, 504);
      if (typeof result === 'number') return json({ code: 'x' }, result);
      version += 1;
      return json(reply('Q2', version));
    }
    return json(reply('Q1', version));
  });
  return { fetchFn, sent };
}

async function open() {
  renderDom(<QuestionPerScreenProbe routeKey="Q1" />);
  await screen.findByTestId('probe-key');
}

async function answer(value = '5000') {
  fireEvent.click(screen.getByTestId(`give-${value}`));
}

/**
 * The hook starts listening in a passive effect, which React may run a moment after the "Not
 * saved" text is on screen. A test that fires the trigger before that would be lost, so it waits
 * for the listener to exist first.
 */
async function connectivityListenerAdded(added: MockInstance<typeof window.addEventListener>) {
  await waitFor(() => expect(added).toHaveBeenCalledWith('online', expect.any(Function)));
}

async function retryTimerStarted(started: MockInstance<typeof setInterval>) {
  // vi.waitFor, not waitFor: setInterval is faked in this test and starting a timer changes no DOM
  await vi.waitFor(() =>
    expect(started).toHaveBeenCalledWith(expect.any(Function), RETRY_EVERY_MS),
  );
}

const store = createMemoryStore();

describe('saving an answer while offline', () => {
  beforeEach(() => {
    forgetCase();
    router.replace.mockClear();
    router.push.mockClear();
    setAnswerQueue(new AnswerQueue(store));
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    await new AnswerQueue(store).clear();
  });

  it('on a network error keeps the question on screen, queues the answer and shows Not saved', async () => {
    const server = fakeServer(['network']);
    vi.stubGlobal('fetch', server.fetchFn);
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-status').textContent).toBe('queued'));
    expect(screen.getByTestId('probe-key').textContent).toBe('Q1');
    expect(screen.getByTestId('probe-pending').textContent).toBe('5000');
    expect(router.push).not.toHaveBeenCalled();
    const queued = await new AnswerQueue(store).all();
    expect(queued).toEqual([{ userId: 'u1', caseId: 'c1', key: 'Q1', value: '5000', version: 7 }]);
  });

  it('queues a timeout (gateway timeout) the same way', async () => {
    vi.stubGlobal('fetch', fakeServer(['timeout']).fetchFn);
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-status').textContent).toBe('queued'));
  });

  it('refuses the answer with the no-connection message when the offline queue is full', async () => {
    vi.stubGlobal('fetch', fakeServer(['network']).fetchFn);
    vi.spyOn(AnswerQueue.prototype, 'enqueue').mockRejectedValue(new QueueFullError());
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-error').textContent).toBe('network'));
    expect(screen.getByTestId('probe-status').textContent).toBe('idle');
    expect(screen.getByTestId('probe-key').textContent).toBe('Q1');
  });

  it('does not queue a validation error: it shows the error and keeps nothing', async () => {
    vi.stubGlobal('fetch', fakeServer([422]).fetchFn);
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-error').textContent).toBe('x'));
    expect(screen.getByTestId('probe-status').textContent).toBe('idle');
    expect(await new AnswerQueue(store).all()).toEqual([]);
  });

  it('does not queue a 409: it reloads the step with the changed-elsewhere message', async () => {
    vi.stubGlobal('fetch', fakeServer([409]).fetchFn);
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-error').textContent).toBe('case_changed'));
    expect(await new AnswerQueue(store).all()).toEqual([]);
  });

  it('sends the queued answer when the connection returns, then moves to the next question', async () => {
    const server = fakeServer(['network', 'ok']);
    vi.stubGlobal('fetch', server.fetchFn);
    const added = vi.spyOn(window, 'addEventListener');
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-status').textContent).toBe('queued'));
    await connectivityListenerAdded(added);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/interview/Q2'));
    expect(server.sent).toHaveLength(2);
    expect(server.sent[1]!.ifMatch).toBe('"7"');
    expect(screen.getByTestId('probe-status').textContent).toBe('saved');
    expect(await new AnswerQueue(store).all()).toEqual([]);
  });

  it('Retry sends it at once', async () => {
    const server = fakeServer(['network', 'ok']);
    vi.stubGlobal('fetch', server.fetchFn);
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-status').textContent).toBe('queued'));
    fireEvent.click(screen.getByTestId('probe-retry'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/interview/Q2'));
  });

  it('tries again by itself while it waits', async () => {
    const server = fakeServer(['network', 'ok']);
    vi.stubGlobal('fetch', server.fetchFn);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const started = vi.spyOn(globalThis, 'setInterval');
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-status').textContent).toBe('queued'));
    await retryTimerStarted(started);
    await act(async () => {
      vi.advanceTimersByTime(RETRY_EVERY_MS);
    });
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith('/interview/Q2'));
  });

  it('a 409 on replay drops the answer and reloads the step with a clear message', async () => {
    vi.stubGlobal('fetch', fakeServer(['network', 409]).fetchFn);
    await open();
    await answer();
    await waitFor(() => expect(screen.getByTestId('probe-status').textContent).toBe('queued'));
    fireEvent.click(screen.getByTestId('probe-retry'));
    await waitFor(() =>
      expect(screen.getByTestId('probe-error').textContent).toBe('case_changed_queued'),
    );
    expect(screen.getByTestId('probe-status').textContent).toBe('idle');
    expect(screen.getByTestId('probe-pending').textContent).toBe('');
    expect(await new AnswerQueue(store).all()).toEqual([]);
  });
});

describe('answers left on the device by a closed app', () => {
  beforeEach(() => {
    forgetCase();
    router.replace.mockClear();
    router.push.mockClear();
    setAnswerQueue(new AnswerQueue(store));
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    await new AnswerQueue(store).clear();
  });

  it('after an app restart shows the stored value again and sends it', async () => {
    await new AnswerQueue(store).enqueue({
      userId: 'u1',
      caseId: 'c1',
      key: 'Q1',
      value: '1234',
      version: 7,
    });
    const server = fakeServer(['ok']);
    vi.stubGlobal('fetch', server.fetchFn);
    await open();
    await waitFor(() => expect(server.sent).toHaveLength(1));
    expect(server.sent[0]!.body).toBe(JSON.stringify({ value: '1234' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/interview/Q2'));
  });

  it('after a restart while still offline keeps the value on screen as not saved', async () => {
    await new AnswerQueue(store).enqueue({
      userId: 'u1',
      caseId: 'c1',
      key: 'Q1',
      value: '1234',
      version: 7,
    });
    vi.stubGlobal('fetch', fakeServer(['network']).fetchFn);
    await open();
    await waitFor(() => expect(screen.getByTestId('probe-status').textContent).toBe('queued'));
    expect(screen.getByTestId('probe-pending').textContent).toBe('1234');
    expect((await new AnswerQueue(store).all()).length).toBe(1);
  });
});

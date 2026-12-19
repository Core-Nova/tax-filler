import { describe, expect, it } from 'vitest';
import {
  DownstreamCaller,
  DownstreamNetworkError,
  DownstreamTimeoutError,
  isDownstreamFailure,
  isTimeout,
  retryAfterMs,
  type DownstreamDeps,
} from '../src/clients/downstream.js';
import { RetryBudget } from '../src/clients/retryBudget.js';
import { runWithTrace } from '../src/traceContext.js';

type Step = Response | 'network' | 'hang';

interface Seen {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
}

/** A fetch that plays the given steps in order; `hang` waits until the signal aborts. */
function script(steps: Step[]) {
  const seen: Seen[] = [];
  const fetchFn = (async (input: URL | string, init: RequestInit) => {
    seen.push({
      url: String(input),
      method: init.method,
      headers: init.headers as Record<string, string>,
    });
    const step = steps[Math.min(seen.length - 1, steps.length - 1)]!;
    if (step === 'network') throw new TypeError('fetch failed');
    if (step === 'hang') {
      await new Promise<never>((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    return step as Response;
  }) as typeof fetch;
  return { seen, fetchFn };
}

const status = (code: number, headers: Record<string, string> = {}) =>
  new Response(code === 204 ? null : '{}', { status: code, headers });

function caller(steps: Step[], extra: Partial<DownstreamDeps> = {}) {
  const { seen, fetchFn } = script(steps);
  const sleeps: number[] = [];
  const logs: Record<string, unknown>[] = [];
  const c = new DownstreamCaller({
    fetchFn,
    random: () => 0.5,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    log: (e) => logs.push(e),
    policy: { connectTimeoutMs: 40, totalTimeoutMs: 400, retryBaseMs: 100, retryMaxMs: 1000 },
    ...extra,
  });
  return { c, seen, sleeps, logs };
}

/** A small deterministic generator of draws in [0, 1). */
function lcg(): () => number {
  let seed = 1;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const URL_ = 'http://filing.test:8084/v1/cases';

describe('downstream: retry matrix', () => {
  it.each(['GET', 'HEAD', 'PUT', 'DELETE'])(
    'retries %s after a 503 and returns the next answer',
    async (m) => {
      const { c, seen } = caller([status(503), status(200)]);
      const res = await c.fetch(URL_, { method: m });
      expect(res.status).toBe(200);
      expect(seen).toHaveLength(2);
    },
  );

  it.each([429, 502, 503, 504])('retries status %i', async (code) => {
    const { c, seen } = caller([status(code), status(200)]);
    expect((await c.fetch(URL_)).status).toBe(200);
    expect(seen).toHaveLength(2);
  });

  it.each([400, 401, 403, 404, 409, 412, 422, 500, 501])(
    'does not retry status %i',
    async (code) => {
      const { c, seen } = caller([status(code), status(200)]);
      expect((await c.fetch(URL_)).status).toBe(code);
      expect(seen).toHaveLength(1);
    },
  );

  it('retries a network error and returns the later answer', async () => {
    const { c, seen } = caller(['network', status(200)]);
    expect((await c.fetch(URL_)).status).toBe(200);
    expect(seen).toHaveLength(2);
  });

  it('does not retry a POST without an idempotency key, on a status or a network error', async () => {
    const a = caller([status(503), status(200)]);
    expect((await a.c.fetch(URL_, { method: 'POST', body: '{}' })).status).toBe(503);
    expect(a.seen).toHaveLength(1);
    const b = caller(['network', status(200)]);
    await expect(b.c.fetch(URL_, { method: 'POST' })).rejects.toBeInstanceOf(
      DownstreamNetworkError,
    );
    expect(b.seen).toHaveLength(1);
  });

  it('retries a POST that carries an Idempotency-Key, with the same key each time', async () => {
    const { c, seen } = caller([status(502), status(201)]);
    const res = await c.fetch(URL_, {
      method: 'POST',
      headers: { 'Idempotency-Key': 'k-1' },
      body: '{}',
    });
    expect(res.status).toBe(201);
    expect(seen.map((s) => s.headers['Idempotency-Key'])).toEqual(['k-1', 'k-1']);
  });

  it('retries a POST when the call says it is safe (retry: true) and not an idempotent GET when told not to', async () => {
    const a = caller([status(503), status(200)]);
    expect((await a.c.fetch(URL_, { method: 'POST' }, { retry: true })).status).toBe(200);
    const b = caller([status(503), status(200)]);
    expect((await b.c.fetch(URL_, {}, { retry: false })).status).toBe(503);
  });

  it('stops after maxAttempts and returns the last answer as it is', async () => {
    const { c, seen } = caller([status(503)], { policy: { maxAttempts: 3, totalTimeoutMs: 400 } });
    expect((await c.fetch(URL_)).status).toBe(503);
    expect(seen).toHaveLength(3);
  });

  it('maxAttempts 1 turns retries off', async () => {
    const { c, seen } = caller([status(503), status(200)], { policy: { maxAttempts: 1 } });
    expect((await c.fetch(URL_)).status).toBe(503);
    expect(seen).toHaveLength(1);
  });
});

describe('downstream: backoff with full jitter', () => {
  it.each([0, 0.25, 0.999])(
    'waits random * min(max, base * 2^(attempt-1)) with random %s',
    async (r) => {
      const { c, sleeps } = caller([status(503)], {
        random: () => r,
        policy: { maxAttempts: 4, retryBaseMs: 100, retryMaxMs: 250, totalTimeoutMs: 5000 },
      });
      await c.fetch(URL_);
      // ceilings: 100, 200, 250 (capped)
      expect(sleeps).toHaveLength(3);
      expect(sleeps[0]).toBeCloseTo(r * 100);
      expect(sleeps[1]).toBeCloseTo(r * 200);
      expect(sleeps[2]).toBeCloseTo(r * 250);
    },
  );

  it('never waits more than the cap or less than zero, over many draws', async () => {
    const random = lcg();
    for (let i = 0; i < 50; i++) {
      const { c, sleeps } = caller([status(503)], {
        random,
        policy: { maxAttempts: 5, retryBaseMs: 50, retryMaxMs: 120, totalTimeoutMs: 5000 },
        budgetRatio: 1,
      });
      await c.fetch(URL_);
      for (const s of sleeps) {
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(120);
      }
    }
  });
});

describe('downstream: Retry-After', () => {
  it('waits at least the Retry-After of a 429 or 503', async () => {
    const { c, sleeps } = caller([status(429, { 'retry-after': '1' }), status(200)], {
      random: () => 0.1,
      policy: { retryAfterCapMs: 2000, totalTimeoutMs: 5000 },
    });
    expect((await c.fetch(URL_)).status).toBe(200);
    expect(sleeps).toEqual([1000]);
  });

  it('does not wait for a Retry-After above the cap and returns that answer', async () => {
    const { c, seen, sleeps } = caller([status(503, { 'retry-after': '120' }), status(200)], {
      policy: { retryAfterCapMs: 2000, totalTimeoutMs: 5000 },
    });
    const res = await c.fetch(URL_);
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('120');
    expect(seen).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it('reads delta seconds and HTTP dates', () => {
    expect(retryAfterMs('3', 0)).toBe(3000);
    expect(retryAfterMs('Thu, 01 Jan 1970 00:00:05 GMT', 2000)).toBe(3000);
    expect(retryAfterMs('Thu, 01 Jan 1970 00:00:01 GMT', 5000)).toBe(0);
    expect(retryAfterMs('soon', 0)).toBeUndefined();
    expect(retryAfterMs(null, 0)).toBeUndefined();
  });
});

describe('downstream: timeouts', () => {
  it('a service that never answers is a connect timeout', async () => {
    const { c } = caller(['hang'], {
      policy: { connectTimeoutMs: 20, totalTimeoutMs: 300, maxAttempts: 1 },
    });
    const err = await c.fetch(URL_).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DownstreamTimeoutError);
    expect((err as DownstreamTimeoutError).phase).toBe('connect');
    expect(isTimeout(err)).toBe(true);
    expect(isDownstreamFailure(err)).toBe(true);
  });

  it('the total deadline covers reading the body after the headers arrived', async () => {
    const fetchFn = (async (_u: unknown, init: RequestInit) => {
      const stream = new ReadableStream({
        start(controller) {
          init.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
        },
      });
      return new Response(stream, { status: 200 });
    }) as typeof fetch;
    const c = new DownstreamCaller({
      fetchFn,
      policy: { connectTimeoutMs: 500, totalTimeoutMs: 60 },
    });
    const res = await c.fetch(URL_);
    const err = await res.text().catch((e: unknown) => e);
    expect(isTimeout(err)).toBe(true);
  });

  it('a timeout carries the service name and no address', async () => {
    const { c } = caller(['hang'], {
      services: { 'http://filing.test:8084': { name: 'filing' } },
      policy: { connectTimeoutMs: 10, maxAttempts: 1 },
    });
    const err = (await c.fetch(URL_).catch((e: unknown) => e)) as Error;
    expect(err.message).toContain('filing');
    expect(err.message).not.toContain('8084');
  });

  it('a retry after a connect timeout fits inside the deadline', async () => {
    const { c, seen } = caller(['hang', status(200)], {
      policy: { connectTimeoutMs: 20, totalTimeoutMs: 1000, retryBaseMs: 1, retryMaxMs: 1 },
    });
    expect((await c.fetch(URL_)).status).toBe(200);
    expect(seen).toHaveLength(2);
  });

  it('does not retry once the deadline of the whole call is used up', async () => {
    const { c, seen } = caller(['hang', status(200)], {
      policy: { connectTimeoutMs: 500, totalTimeoutMs: 40, retryBaseMs: 1 },
    });
    await expect(c.fetch(URL_)).rejects.toBeInstanceOf(DownstreamTimeoutError);
    expect(seen).toHaveLength(1);
  });

  it('the deadline order is: service setting, then the call, then the default', async () => {
    const services = {
      'http://filing.test:8084': { name: 'filing', policy: { totalTimeoutMs: 30 } },
    };
    const { c } = caller(['hang'], {
      services,
      policy: { connectTimeoutMs: 5000, totalTimeoutMs: 5000, maxAttempts: 1 },
    });
    // test-quality: allow-clock measures the real elapsed time of a real deadline
    const started = Date.now();
    const err = await c.fetch(URL_, {}, { timeoutMs: 4000 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DownstreamTimeoutError);
    expect((err as DownstreamTimeoutError).phase).toBe('total');
    // test-quality: allow-clock same measurement
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('downstream: retry budget', () => {
  it('lets retries through only while the budget has tokens, then fails fast', async () => {
    const { c, seen } = caller([status(503)], {
      budgetRatio: 0,
      policy: { maxAttempts: 2, totalTimeoutMs: 5000 },
    });
    // the budget starts with 5 tokens: five calls retry, the sixth does not
    for (let i = 0; i < 6; i++) await c.fetch(URL_);
    expect(seen).toHaveLength(6 + 5);
  });

  it('refills with traffic: ratio 0.5 earns one retry per two requests', async () => {
    const budget = new RetryBudget(0.5, 10, 0);
    expect(budget.tryWithdraw()).toBe(false);
    budget.recordRequest();
    expect(budget.tryWithdraw()).toBe(false);
    budget.recordRequest();
    expect(budget.tryWithdraw()).toBe(true);
    expect(budget.tryWithdraw()).toBe(false);
  });

  it('never holds more than its maximum', () => {
    const budget = new RetryBudget(1, 3, 3);
    for (let i = 0; i < 10; i++) budget.recordRequest();
    const taken = [1, 2, 3, 4].filter(() => budget.tryWithdraw()).length;
    expect(taken).toBe(3);
  });

  it('keeps a budget per service', async () => {
    const { c, seen } = caller([status(503)], {
      budgetRatio: 0,
      policy: { maxAttempts: 2, totalTimeoutMs: 5000 },
    });
    for (let i = 0; i < 6; i++) await c.fetch(URL_);
    const before = seen.length;
    await c.fetch('http://document.test:8085/v1/documents');
    expect(seen.length).toBe(before + 2);
  });
});

describe('downstream: trace headers and pass-through', () => {
  const trace = {
    requestId: 'req-12345678',
    traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01',
    tracestate: 'vendor=abc',
  };

  it('sends the request id, a child traceparent and the tracestate, on every attempt', async () => {
    const { c, seen } = caller([status(503), status(200)]);
    await runWithTrace(trace, () => c.fetch(URL_));
    expect(seen).toHaveLength(2);
    const spans = new Set<string>();
    for (const s of seen) {
      expect(s.headers['x-request-id']).toBe('req-12345678');
      expect(s.headers['tracestate']).toBe('vendor=abc');
      const m = /^00-0af7651916cd43dd8448eb211c80319c-([0-9a-f]{16})-01$/.exec(
        s.headers['traceparent']!,
      );
      expect(m).not.toBeNull();
      expect(m![1]).not.toBe('b7ad6b7169203331');
      spans.add(m![1]!);
    }
    expect(spans.size).toBe(2);
  });

  it('adds no trace headers outside a request', async () => {
    const { c, seen } = caller([status(200)]);
    await c.fetch(URL_);
    expect(seen[0]!.headers['traceparent']).toBeUndefined();
    expect(seen[0]!.headers['x-request-id']).toBeUndefined();
  });

  it('passes Authorization and the other headers through exactly', async () => {
    const { c, seen } = caller([status(200)]);
    await runWithTrace(trace, () =>
      c.fetch(URL_, {
        method: 'PUT',
        headers: { authorization: 'Bearer abc.def', 'if-match': '"3"', 'x-act': 'u-9' },
        body: '{}',
      }),
    );
    expect(seen[0]!.headers['authorization']).toBe('Bearer abc.def');
    expect(seen[0]!.headers['if-match']).toBe('"3"');
    expect(seen[0]!.headers['x-act']).toBe('u-9');
  });

  it('logs service, method and reason of a retry but no address, header or token', async () => {
    const { c, logs } = caller([status(503), status(200)], {
      services: { 'http://filing.test:8084': { name: 'filing' } },
    });
    await c.fetch(URL_, { headers: { authorization: 'Bearer secret-token' } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ service: 'filing', method: 'GET', attempt: 1, reason: 503 });
    expect(JSON.stringify(logs)).not.toMatch(/secret-token|8084|cases/);
  });
});

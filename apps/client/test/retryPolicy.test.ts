import { describe, expect, it, vi } from 'vitest';
import { Api, ApiError } from '../src/api/client';
import {
  RETRY_LIMITS,
  backoffDelay,
  isIdempotentMethod,
  newIdempotencyKey,
  parseRetryAfter,
  shouldRetry,
} from '../src/api/retryPolicy';

const base = { hasIdempotencyKey: false, attempt: 1 };

describe('shouldRetry', () => {
  it('repeats reads and replacements on a network failure or a gateway error', () => {
    for (const method of ['GET', 'PUT', 'DELETE']) {
      for (const status of [0, 408, 502, 503, 504]) {
        expect(shouldRetry({ ...base, method, status })).toBe(true);
      }
    }
  });

  it('repeats a POST only with an Idempotency-Key', () => {
    expect(shouldRetry({ ...base, method: 'POST', status: 0 })).toBe(false);
    expect(shouldRetry({ ...base, method: 'POST', status: 503, hasIdempotencyKey: true })).toBe(
      true,
    );
    expect(isIdempotentMethod('post')).toBe(false);
  });

  it('never repeats a 4xx other than 408 and 429, nor a 500', () => {
    for (const status of [400, 401, 403, 404, 409, 412, 422, 426, 500]) {
      expect(shouldRetry({ ...base, method: 'GET', status })).toBe(false);
    }
  });

  it('repeats a 429 only when Retry-After is given and not too long', () => {
    expect(shouldRetry({ ...base, method: 'GET', status: 429 })).toBe(false);
    expect(shouldRetry({ ...base, method: 'GET', status: 429, retryAfterMs: 2000 })).toBe(true);
    expect(
      shouldRetry({
        ...base,
        method: 'GET',
        status: 429,
        retryAfterMs: RETRY_LIMITS.maxRetryAfterMs + 1,
      }),
    ).toBe(false);
  });

  it('stops after the maximum number of repeats', () => {
    expect(shouldRetry({ ...base, method: 'GET', status: 0, attempt: 2 })).toBe(true);
    expect(shouldRetry({ ...base, method: 'GET', status: 0, attempt: 3 })).toBe(false);
    expect(shouldRetry({ ...base, method: 'GET', status: 0, maxRetries: 0 })).toBe(false);
  });
});

describe('delays', () => {
  it('doubles the ceiling each attempt, with jitter, up to a limit', () => {
    expect(backoffDelay(1, () => 0.999)).toBeLessThan(RETRY_LIMITS.baseDelayMs);
    expect(backoffDelay(2, () => 0.999)).toBeLessThan(RETRY_LIMITS.baseDelayMs * 2);
    expect(backoffDelay(2, () => 0.999)).toBeGreaterThan(RETRY_LIMITS.baseDelayMs);
    expect(backoffDelay(20, () => 0.999)).toBeLessThan(RETRY_LIMITS.maxDelayMs);
    expect(backoffDelay(3, () => 0)).toBe(0);
  });

  it('waits at least as long as Retry-After', () => {
    expect(backoffDelay(1, () => 0, 3000)).toBe(3000);
  });

  it('reads Retry-After as seconds or as a date', () => {
    expect(parseRetryAfter('3')).toBe(3000);
    expect(
      parseRetryAfter('Wed, 21 Oct 2026 07:28:05 GMT', Date.parse('2026-10-21T07:28:00Z')),
    ).toBe(5000);
    expect(parseRetryAfter('soon')).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });

  it('makes a different key each time', () => {
    expect(newIdempotencyKey()).not.toBe(newIdempotencyKey());
    expect(newIdempotencyKey().length).toBeGreaterThanOrEqual(16);
  });
});

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function api(responses: (Response | 'network')[]) {
  const calls: { method: string; headers: Record<string, string> }[] = [];
  const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
    calls.push({
      method: String(init?.method),
      headers: init?.headers as Record<string, string>,
    });
    const next = responses[Math.min(calls.length - 1, responses.length - 1)]!;
    if (next === 'network') throw new TypeError('offline');
    return next.clone();
  });
  const sleep = vi.fn(async () => undefined);
  const onConnection = vi.fn();
  const client = new Api({
    baseUrl: 'http://bff',
    fetchImpl: fetchImpl as unknown as typeof fetch,
    sleep,
    random: () => 0.5,
    onConnection,
  });
  return { client, calls, sleep, onConnection };
}

describe('the request layer', () => {
  it('repeats a read after a network failure and returns the later answer', async () => {
    const { client, calls, sleep } = api(['network', json({ cases: [] }, 200)]);
    await expect(client.listCases()).resolves.toEqual({ cases: [] });
    expect(calls).toHaveLength(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('gives up with a network error after the repeats and reports no connection', async () => {
    const { client, calls, onConnection } = api(['network']);
    await expect(client.listCases()).rejects.toMatchObject({ status: 0, code: 'network' });
    expect(calls).toHaveLength(3);
    expect(onConnection).toHaveBeenLastCalledWith(false);
  });

  it('reports the connection as back when an answer arrives', async () => {
    const { client, onConnection } = api([json({}, 200)]);
    await client.listCases();
    expect(onConnection).toHaveBeenLastCalledWith(true);
  });

  it('does not repeat a 404 or a 409', async () => {
    for (const status of [404, 409]) {
      const { client, calls } = api([json({ code: 'x' }, status)]);
      await expect(client.listCases()).rejects.toBeInstanceOf(ApiError);
      expect(calls).toHaveLength(1);
    }
  });

  it('waits for Retry-After on a 429', async () => {
    const { client, calls, sleep } = api([
      json({ code: 'rate_limited' }, 429, { 'retry-after': '2' }),
      json({}, 200),
    ]);
    await client.listCases();
    expect(calls).toHaveLength(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it('sends one Idempotency-Key on a create and the same key on its repeat', async () => {
    const { client, calls } = api([json({ code: 'x' }, 503), json({ id: 'c1' }, 200)]);
    await client.createCase(2026);
    expect(calls).toHaveLength(2);
    const key = calls[0]!.headers['idempotency-key'];
    expect(key).toBeTruthy();
    expect(calls[1]!.headers['idempotency-key']).toBe(key);
  });

  it('does not repeat a POST that has no key', async () => {
    const { client, calls } = api(['network']);
    await expect(client.signOutEverywhere()).rejects.toMatchObject({ status: 0 });
    expect(calls).toHaveLength(1);
  });

  it('leaves the answer save to the offline queue: one try, no repeats', async () => {
    const { client, calls } = api(['network']);
    await expect(client.putAnswer('c1', 'A1', 'x', 3)).rejects.toMatchObject({ status: 0 });
    expect(calls).toHaveLength(1);
  });
});

import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { DownstreamCaller, configureDownstream } from '../src/clients/downstream.js';
import { downstreamSettings, parseServiceTimeouts } from '../src/clients/downstreamConfig.js';
import { HttpEstimateClient } from '../src/clients/estimate.js';
import { loadConfig } from '../src/config.js';
import { HttpOidcClient } from '../src/oidc.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { EstimateService } from '../src/services/estimate.js';
import { MemorySessionStore } from '../src/session.js';
import { unusedDocs, unusedFiling } from './finishHarness.js';

/** A fixed clock (2026-12-09T09:00:00Z): the result does not depend on the hour the test runs. */
const FIXED_NOW = 1_796_806_800_000;

let app: FastifyInstance;

afterEach(async () => {
  await app.close();
  configureDownstream({});
});

async function start(fetchFn: typeof fetch, policy = {}) {
  configureDownstream({
    fetchFn,
    sleep: async () => undefined,
    random: () => 0,
    policy: { connectTimeoutMs: 30, totalTimeoutMs: 200, ...policy },
  });
  const config = loadConfig({});
  app = await buildApp({
    config,
    store: new MemorySessionStore(() => FIXED_NOW),
    oidc: new HttpOidcClient(config),
    filing: unusedFiling,
    documents: unusedDocs,
    estimate: new EstimateService(
      new HttpEstimateClient(config.TAX_ENGINE_URL),
      new MemoryRateLimiter(() => FIXED_NOW),
      { limit: 100, windowSeconds: 60 },
    ),
  });
}

const hangs = ((_u: unknown, init: RequestInit) =>
  new Promise((_, reject) => {
    init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  })) as typeof fetch;

describe('trace propagation through the BFF', () => {
  it('forwards the incoming traceparent (new span), tracestate and request id downstream', async () => {
    const seen: Record<string, string>[] = [];
    await start((async (_u: unknown, init: RequestInit) => {
      seen.push(init.headers as Record<string, string>);
      return new Response('{"result":"0.00"}', { status: 200 });
    }) as typeof fetch);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/estimate',
      payload: { taxYear: 2026 },
      headers: {
        traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01',
        tracestate: 'vendor=1',
        'x-request-id': 'client-req-0001',
      },
    });
    expect(res.statusCode).toBe(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]!['x-request-id']).toBe('client-req-0001');
    expect(seen[0]!['tracestate']).toBe('vendor=1');
    expect(seen[0]!['traceparent']).toMatch(
      /^00-0af7651916cd43dd8448eb211c80319c-[0-9a-f]{16}-01$/,
    );
    expect(seen[0]!['traceparent']).not.toContain('b7ad6b7169203331');
  });

  it('starts a trace when the request has none, and keeps it for the retry', async () => {
    const seen: string[] = [];
    let n = 0;
    await start((async (_u: unknown, init: RequestInit) => {
      seen.push((init.headers as Record<string, string>)['traceparent']!);
      return new Response('{}', { status: ++n === 1 ? 503 : 200 });
    }) as typeof fetch);
    await app.inject({ method: 'POST', url: '/api/v1/estimate', payload: { taxYear: 2026 } });
    // the estimate is a pure calculation and is retried
    expect(seen).toHaveLength(2);
    expect(seen[0]!.split('-')[1]).toBe(seen[1]!.split('-')[1]);
    expect(seen[0]!.split('-')[2]).not.toBe(seen[1]!.split('-')[2]);
  });
});

const confirm = () =>
  app.inject({
    method: 'POST',
    url: '/api/v1/auth/password-reset/confirm',
    payload: { token: 'tkn-123456', newPassword: 'a-long-enough-password-1' },
  });

describe('errors from a downstream call', () => {
  it('a service that does not answer in time is 504 upstream_timeout', async () => {
    await start(hangs);
    const res = await confirm();
    expect(res.statusCode).toBe(504);
    expect(res.json()).toMatchObject({ code: 'upstream_timeout', status: 504 });
    expect(res.headers['content-type']).toContain('application/problem+json');
  });

  it('an unreachable service stays 502 upstream_error', async () => {
    await start((async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch);
    const res = await confirm();
    expect(res.statusCode).toBe(502);
    expect(res.json().code).toBe('upstream_error');
  });

  it('does not retry the single-use password reset POST', async () => {
    let calls = 0;
    await start((async () => {
      calls++;
      return new Response('{}', { status: 503 });
    }) as typeof fetch);
    expect((await confirm()).statusCode).toBe(502);
    expect(calls).toBe(1);
  });
});

describe('configuration', () => {
  it('reads name=ms pairs and ignores the rest', () => {
    expect(parseServiceTimeouts('filing=4000, submission=15000,bad,x=-1,y=abc')).toEqual({
      filing: 4000,
      submission: 15000,
    });
  });

  it('maps the service addresses to names with their configured deadline', async () => {
    const config = loadConfig({
      DOWNSTREAM_SERVICE_TIMEOUTS_MS: 'filing=100',
      DOWNSTREAM_MAX_ATTEMPTS: '2',
    });
    const deps = downstreamSettings(config, () => undefined);
    expect(deps.policy?.maxAttempts).toBe(2);
    expect(deps.services?.['http://localhost:8084']).toEqual({
      name: 'filing',
      policy: { totalTimeoutMs: 100 },
    });
    expect(deps.services?.['http://localhost:8085']).toEqual({ name: 'document' });
    // the filing deadline wins over the 4000 ms a client passes
    // test-quality: allow-clock measures the real elapsed time of a real deadline
    const started = Date.now();
    const caller = new DownstreamCaller({
      ...deps,
      fetchFn: hangs,
      policy: { ...deps.policy, maxAttempts: 1, connectTimeoutMs: 5000 },
    });
    await expect(
      caller.fetch('http://localhost:8084/v1/cases', {}, { timeoutMs: 4000 }),
    ).rejects.toThrow(/total timeout/);
    // test-quality: allow-clock same measurement
    expect(Date.now() - started).toBeLessThan(1500);
  });
});

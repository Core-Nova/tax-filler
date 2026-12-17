import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { EstimateClient } from '../src/clients/estimate.js';
import { loadConfig } from '../src/config.js';
import { MemoryRateLimiter, type RateLimiter } from '../src/rateLimit.js';
import { EstimateService } from '../src/services/estimate.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const answer = {
  currency: 'EUR',
  result: '-120.00',
  low: '-132.00',
  high: '-108.00',
  verify: ['estimate.band_percent'],
};

class FakeEngine implements EstimateClient {
  bodies: unknown[] = [];
  reply: UpstreamResponse | 'throw' = { status: 200, body: answer };
  async estimate(body: unknown) {
    this.bodies.push(body);
    if (this.reply === 'throw') throw new Error('connection refused');
    return this.reply;
  }
}

let app: FastifyInstance;
let engine: FakeEngine;
let lines: string[];
let clock: { now: number };

async function build(limiter?: RateLimiter, limit = 3) {
  lines = [];
  clock = { now: 1_800_000_000_000 };
  engine = new FakeEngine();
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'info' }),
    store: new MemorySessionStore(() => clock.now),
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    estimate: new EstimateService(engine, limiter ?? new MemoryRateLimiter(() => clock.now), {
      limit,
      windowSeconds: 60,
    }),
    logStream,
    now: () => clock.now,
  });
}

const post = (payload: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url: '/api/v1/estimate', payload: payload as object, headers });

beforeEach(() => build());

describe('POST /api/v1/estimate', () => {
  it('needs no session and no CSRF token and passes the answer through unchanged', async () => {
    const res = await post({ taxYear: 2026, employmentTaxable: '18000.00', children: 1 });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(answer);
    expect(engine.bodies).toEqual([{ taxYear: 2026, employmentTaxable: '18000.00', children: 1 }]);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('passes the country on in capitals and refuses a malformed one (CY17)', async () => {
    await post({ taxYear: 2026, country: 'de' });
    expect(engine.bodies).toEqual([{ taxYear: 2026, country: 'DE' }]);
    expect((await post({ taxYear: 2026, country: 'DEU' })).statusCode).toBe(400);
    expect(engine.bodies).toHaveLength(1);
  });

  it('works with a stale cookie too, since no cookie is used', async () => {
    const res = await post({ taxYear: 2026 }, { cookie: 'tf_session=gone' });
    expect(res.statusCode).toBe(200);
  });

  it.each([
    ['an amount as a JSON number', { taxYear: 2026, rentGross: 1200.5 }],
    ['three decimals', { taxYear: 2026, rentGross: '1200.555' }],
    ['a negative amount', { taxYear: 2026, freelanceGross: '-5.00' }],
    ['no tax year', { rentGross: '1.00' }],
    ['an unknown field', { taxYear: 2026, egn: '0000000000' }],
    ['too many children', { taxYear: 2026, children: 99 }],
  ])('refuses %s with validation_failed and calls nothing', async (_name, body) => {
    const res = await post(body);
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('validation_failed');
    expect(engine.bodies).toHaveLength(0);
  });

  it('refuses a missing body', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/estimate' });
    expect(res.statusCode).toBe(400);
  });

  it('keeps the status and code of a refusal by the engine', async () => {
    engine.reply = { status: 404, body: { code: 'year_not_supported', detail: 'taxYear' } };
    const res = await post({ taxYear: 2031 });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('year_not_supported');
  });

  it('answers 502 upstream_error when the engine is down or fails', async () => {
    engine.reply = 'throw';
    expect((await post({ taxYear: 2026 })).json().code).toBe('upstream_error');
    engine.reply = { status: 500, body: { code: 'internal_error' } };
    const res = await post({ taxYear: 2026 });
    expect(res.statusCode).toBe(502);
  });

  it('never writes the amounts to the log', async () => {
    await post({ taxYear: 2026, employmentTaxable: '73219.55', rentGross: '4812.19' });
    await post({ taxYear: 2026, rentGross: '9999.999' });
    const log = lines.join('');
    expect(log).not.toContain('73219.55');
    expect(log).not.toContain('4812.19');
    expect(log).not.toContain('9999.999');
  });
});

describe('rate limit', () => {
  it('lets the first calls through and then answers 429 with Retry-After', async () => {
    for (let i = 0; i < 3; i++) expect((await post({ taxYear: 2026 })).statusCode).toBe(200);
    const res = await post({ taxYear: 2026 });
    expect(res.statusCode).toBe(429);
    expect(res.json().code).toBe('rate_limited');
    expect(Number(res.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(engine.bodies).toHaveLength(3);
  });

  it('counts invalid requests too, so probing is limited', async () => {
    for (let i = 0; i < 3; i++) await post({ nonsense: true });
    expect((await post({ taxYear: 2026 })).statusCode).toBe(429);
  });

  it('starts again in the next window', async () => {
    for (let i = 0; i < 4; i++) await post({ taxYear: 2026 });
    clock.now += 61_000;
    expect((await post({ taxYear: 2026 })).statusCode).toBe(200);
  });

  it('limits each client address on its own', async () => {
    for (let i = 0; i < 4; i++) await post({ taxYear: 2026 });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/estimate',
      payload: { taxYear: 2026 },
      remoteAddress: '10.9.8.7',
    });
    expect(res.statusCode).toBe(200);
  });

  it('lets the call through when the limiter store fails', async () => {
    await build({
      hit: async () => {
        throw new Error('redis down');
      },
    });
    expect((await post({ taxYear: 2026 })).statusCode).toBe(200);
  });
});

describe('MemoryRateLimiter', () => {
  it('stores no address in clear in its keys', async () => {
    const limiter = new MemoryRateLimiter(() => 0);
    await limiter.hit('estimate', '203.0.113.9', 1, 60);
    const keys = [...(limiter as unknown as { counts: Map<string, number> }).counts.keys()];
    expect(JSON.stringify(keys)).not.toContain('203.0.113.9');
  });
});

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import {
  type DependencyHealthClient,
  HttpDependencyHealthClient,
} from '../src/clients/deepHealth.js';
import { loadConfig } from '../src/config.js';
import type { OidcClient } from '../src/oidc.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { DeepHealthService } from '../src/services/deepHealth.js';
import { MemorySessionStore } from '../src/session.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

/** Answers from a list, one per call; counts the calls. */
class ScriptedHealth implements DependencyHealthClient {
  calls = 0;
  constructor(private answers: boolean[]) {}
  up(): Promise<boolean> {
    const answer = this.answers[Math.min(this.calls, this.answers.length - 1)] ?? false;
    this.calls += 1;
    return Promise.resolve(answer);
  }
}

let app: FastifyInstance | undefined;
let upstream: Server | undefined;

function closeUpstream(): Promise<void> {
  const server = upstream;
  upstream = undefined;
  return new Promise<void>((resolve) => {
    if (server)
      server.close(() => {
        resolve();
      });
    else resolve();
  });
}

afterEach(async () => {
  await app?.close();
  app = undefined;
  await closeUpstream();
});

async function make(client: DependencyHealthClient, limiter = new MemoryRateLimiter()) {
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent' }),
    store: new MemorySessionStore(),
    oidc: {} as OidcClient,
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
    deepHealth: { service: new DeepHealthService(client, 0), limiter },
  });
  return app;
}

/** A stand-in for a Spring service's /actuator/health with a given status code and body. */
async function actuator(status: number, body: string): Promise<string> {
  upstream = createServer((req, res) => {
    res.writeHead(req.url === '/actuator/health' ? status : 404, {
      'content-type': 'application/json',
    });
    res.end(req.url === '/actuator/health' ? body : '{}');
  });
  await new Promise<void>((resolve) => upstream?.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((upstream.address() as AddressInfo).port)}`;
}

describe('GET /api/v1/health/deep (OP19)', () => {
  it('answers UP without a session when the service and its database are up', async () => {
    const res = await (
      await make(new ScriptedHealth([true]))
    ).inject({
      method: 'GET',
      url: '/api/v1/health/deep',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'UP' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('answers 503 DOWN with no detail when the service reports itself down', async () => {
    const res = await (
      await make(new ScriptedHealth([false]))
    ).inject({
      method: 'GET',
      url: '/api/v1/health/deep',
    });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'DOWN' });
  });

  it('limits calls per address with 429 and retry-after', async () => {
    const built = await make(new ScriptedHealth([true]));
    const codes: number[] = [];
    for (let i = 0; i < 31; i += 1) {
      codes.push((await built.inject({ method: 'GET', url: '/api/v1/health/deep' })).statusCode);
    }
    expect(codes.slice(0, 30).every((c) => c === 200)).toBe(true);
    const last = await built.inject({ method: 'GET', url: '/api/v1/health/deep' });
    expect(last.statusCode).toBe(429);
    expect(last.headers['retry-after']).toBeDefined();
  });

  it('does not exist when the BFF runs without it', async () => {
    app = await buildApp({
      config: loadConfig({ LOG_LEVEL: 'silent' }),
      store: new MemorySessionStore(),
      oidc: {} as OidcClient,
      filing: {} as FilingClient,
      documents: {} as DocumentClient,
    });
    const res = await app.inject({ method: 'GET', url: '/api/v1/health/deep' });
    expect(res.statusCode).toBe(404);
  });
});

describe('DeepHealthService', () => {
  it('keeps an answer for the cache period and asks again after it', async () => {
    let now = 1_000;
    const client = new ScriptedHealth([true, false]);
    const service = new DeepHealthService(client, 5000, () => now);
    expect(await service.up()).toBe(true);
    now += 4_999;
    expect(await service.up()).toBe(true);
    expect(client.calls).toBe(1);
    now += 1;
    expect(await service.up()).toBe(false);
    expect(client.calls).toBe(2);
  });

  it('shares one check between concurrent callers', async () => {
    const client = new ScriptedHealth([true]);
    const service = new DeepHealthService(client, 5000, () => 0);
    expect(await Promise.all([service.up(), service.up(), service.up()])).toEqual([
      true,
      true,
      true,
    ]);
    expect(client.calls).toBe(1);
  });
});

describe('HttpDependencyHealthClient', () => {
  it('is up only for a 200 whose status is UP', async () => {
    expect(await new HttpDependencyHealthClient(await actuator(200, '{"status":"UP"}')).up()).toBe(
      true,
    );
  });

  it.each([
    [503, '{"status":"DOWN"}'],
    [200, '{"status":"OUT_OF_SERVICE"}'],
    [200, 'not json'],
  ])('is down for %i %s', async (status, body) => {
    expect(await new HttpDependencyHealthClient(await actuator(status, body)).up()).toBe(false);
  });

  it('is down when nothing answers', async () => {
    const url = await actuator(200, '{"status":"UP"}');
    await closeUpstream();
    expect(await new HttpDependencyHealthClient(url, 500).up()).toBe(false);
  });
});

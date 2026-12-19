import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Registry } from '@prometheus-io/client';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildApp } from '../src/app.js';
import { DownstreamCaller } from '../src/clients/downstream.js';
import { loadConfig } from '../src/config.js';
import {
  type MetricsRecorder,
  PromMetrics,
  SLO_BUCKETS,
  configureMetrics,
  downstreamOutcome,
} from '../src/metrics.js';
import type { OidcClient } from '../src/oidc.js';
import { registerMetricsRoute } from '../src/routes/metrics.js';
import { MemorySessionStore } from '../src/session.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

// synthetic values only
const UUID = '0b9d6c0e-1111-4222-8333-444455556666';
const EMAIL = 'someone.synthetic@example.test';

async function appWithMetrics() {
  return buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent' }),
    store: new MemorySessionStore(() => 1_800_000_000_000),
    oidc: {} as OidcClient,
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
  });
}

describe('GET /metrics', () => {
  beforeEach(() => configureMetrics(new PromMetrics(new Registry())));
  afterEach(() => configureMetrics());

  it('answers without a session in the Prometheus text format, with the default process metrics', async () => {
    const app = await appWithMetrics();
    const res = await app.inject({ method: 'GET', url: '/metrics' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.body).toContain('# TYPE http_server_requests_seconds histogram');
    expect(res.body).toContain('# TYPE process_cpu_user_seconds_total counter');
    await app.close();
  });

  it('records a request under its route template, with the SLO buckets', async () => {
    const app = await appWithMetrics();
    await app.inject({ method: 'GET', url: '/api/v1/health' });
    const text = (await app.inject({ method: 'GET', url: '/metrics' })).body;
    expect(text).toContain(
      'http_server_requests_seconds_count{method="GET",uri="/api/v1/health",status="200"} 1',
    );
    for (const bound of SLO_BUCKETS) {
      expect(text).toContain(`http_server_requests_seconds_bucket{le="${bound}",method="GET"`);
    }
    // each sample line is `name{labels} value`
    const samples = text.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
    for (const line of samples) expect(line).toMatch(/^[a-zA-Z_:][\w:]*(\{.*\})? \S+$/);
    await app.close();
  });

  it('does not count scrapes', async () => {
    const app = await appWithMetrics();
    await app.inject({ method: 'GET', url: '/metrics' });
    const text = (await app.inject({ method: 'GET', url: '/metrics' })).body;
    expect(text).not.toContain('uri="/metrics"');
    await app.close();
  });

  it('records a path with an id under its template, and never holds the id or an e-mail address', async () => {
    const app = await appWithMetrics();
    await app.inject({
      method: 'GET',
      url: `/api/v1/cases/${UUID}?email=${EMAIL}`,
      headers: { 'x-request-id': `req-${UUID}`, 'x-forwarded-for': '203.0.113.9' },
    });
    await app.inject({ method: 'GET', url: `/nothing/${UUID}/${EMAIL}` });
    await app.inject({ method: 'PROPFIND', url: `/${UUID}` });
    const text = (await app.inject({ method: 'GET', url: '/metrics' })).body;
    expect(text).toMatch(/uri="\/api\/v1\/cases\/:\w+"/);
    expect(text).toContain('uri="NOT_FOUND"');
    expect(text).not.toContain(UUID);
    expect(text).not.toContain(EMAIL);
    expect(text).not.toContain('203.0.113.9');
    await app.close();
  });
});

describe('metrics never break a request', () => {
  const throwing: MetricsRecorder = {
    request() {
      throw new Error('collector failed');
    },
    downstream() {
      throw new Error('collector failed');
    },
    pageView() {
      throw new Error('collector failed');
    },
    async render() {
      throw new Error('collector failed');
    },
  };

  it('swallows a throwing recorder: the request is answered, the scrape says 503', async () => {
    const app = Fastify();
    registerMetricsRoute(app, throwing);
    app.get('/ok', async () => ({ ok: true }));
    expect((await app.inject({ method: 'GET', url: '/ok' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/metrics' })).statusCode).toBe(503);
    await app.close();
  });

  it('swallows a throwing recorder in a downstream call', async () => {
    configureMetrics(throwing);
    const caller = new DownstreamCaller({
      fetchFn: async () => new Response('{}', { status: 200 }),
      services: { 'http://filing.test': { name: 'filing-service' } },
    });
    const res = await caller.fetch('http://filing.test/v1/cases');
    expect(res.status).toBe(200);
    configureMetrics();
  });
});

describe('downstream call metrics', () => {
  afterEach(() => configureMetrics());

  it('records an attempt by service name and outcome, never the address', async () => {
    const prom = new PromMetrics(new Registry(), { defaults: false });
    configureMetrics(prom);
    const caller = new DownstreamCaller({
      fetchFn: async () => new Response('{}', { status: 503 }),
      services: { 'http://filing.test': { name: 'filing-service', policy: { maxAttempts: 1 } } },
    });
    await caller.fetch(`http://filing.test/v1/cases/${UUID}?email=${EMAIL}`);
    const { body } = await prom.render();
    expect(body).toContain(
      'bff_downstream_requests_seconds_count{downstream="filing-service",outcome="5xx"} 1',
    );
    expect(body).not.toContain(UUID);
    expect(body).not.toContain(EMAIL);
    expect(body).not.toContain('filing.test');
  });

  it('names the outcome of a failure by its kind', () => {
    expect(downstreamOutcome(200, undefined)).toBe('2xx');
    expect(downstreamOutcome(undefined, 'DownstreamTimeoutError')).toBe('timeout');
    expect(downstreamOutcome(undefined, 'DownstreamNetworkError')).toBe('network');
  });
});

const DEPLOY = join(import.meta.dirname, '../../../deploy/k8s/base/apps');

function load(file: string): never {
  return parse(readFileSync(join(DEPLOY, file), 'utf8')) as never;
}

describe('/metrics stays private', () => {
  it('is on no Kong route (the public gateway)', () => {
    const kong = load('kong/kong.yml') as {
      services: { routes: { name: string; paths: string[] }[] }[];
    };
    const paths = kong.services.flatMap((s) => s.routes.flatMap((r) => r.paths));
    expect(paths.length).toBeGreaterThan(5);
    for (const p of paths) {
      const hit = p.startsWith('~')
        ? new RegExp(`^${p.slice(1)}`).test('/metrics')
        : '/metrics'.startsWith(p);
      expect(hit, `Kong path ${p}`).toBe(false);
    }
  });

  it('reaches no ingress backend but the web apps', () => {
    for (const file of ['ingress/ingress.yaml', 'ingress/admin-ingress.yaml']) {
      const text = readFileSync(join(DEPLOY, file), 'utf8');
      const ingresses = text
        .split(/^---$/m)
        .map((d) => parse(d) as { kind?: string; spec?: { rules: { http: { paths: never[] } }[] } })
        .filter((d) => d?.kind === 'Ingress');
      for (const ing of ingresses) {
        const paths = ing.spec!.rules.flatMap((r) => r.http.paths) as {
          path: string;
          backend: { service: { name: string } };
        }[];
        for (const p of paths.filter((x) => '/metrics'.startsWith(x.path))) {
          expect(['client', 'admin-web'], `${file} ${p.path}`).toContain(p.backend.service.name);
        }
      }
    }
  });
});

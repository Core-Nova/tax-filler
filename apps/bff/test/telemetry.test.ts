import type { FastifyInstance } from 'fastify';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  type ReadableSpan,
} from '@opentelemetry/sdk-trace';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { DownstreamCaller, configureDownstream } from '../src/clients/downstream.js';
import { HttpEstimateClient } from '../src/clients/estimate.js';
import { loadConfig } from '../src/config.js';
import { HttpOidcClient } from '../src/oidc.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { EstimateService } from '../src/services/estimate.js';
import { MemorySessionStore } from '../src/session.js';
import {
  NO_TELEMETRY,
  configureTelemetry,
  startTelemetry,
  telemetrySettings,
  type Telemetry,
} from '../src/telemetry.js';
import { runWithTrace } from '../src/traceContext.js';
import { unusedDocs, unusedFiling } from './finishHarness.js';

/** A fixed clock (2026-12-09T09:00:00Z): the result does not depend on the hour the test runs. */
const FIXED_NOW = 1_796_806_800_000;

const CALLER = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
const SETTINGS = { endpoint: 'http://unused:4318/v1/traces', sampleRatio: 1, serviceName: 'bff' };

let app: FastifyInstance | undefined;
let tracing: Telemetry = NO_TELEMETRY;

afterEach(async () => {
  await app?.close();
  app = undefined;
  await tracing.shutdown();
  configureTelemetry(NO_TELEMETRY);
  configureDownstream({});
});

function traced(): InMemorySpanExporter {
  const exporter = new InMemorySpanExporter();
  tracing = startTelemetry(SETTINGS, new SimpleSpanProcessor({ exporter }));
  configureTelemetry(tracing);
  return exporter;
}

function everything(spans: ReadableSpan[]): string {
  return JSON.stringify(
    spans.map((s) => ({
      name: s.name,
      attributes: s.attributes,
      status: s.status,
      events: s.events,
    })),
  );
}

describe('telemetrySettings', () => {
  it('is off without an endpoint (blank counts as none)', () => {
    expect(telemetrySettings({})).toBeUndefined();
    expect(telemetrySettings({ OTEL_EXPORTER_OTLP_ENDPOINT: '  ' })).toBeUndefined();
  });

  it('appends the traces path to the base endpoint and samples everything by default', () => {
    expect(
      telemetrySettings({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://otel-collector:4318/' }),
    ).toEqual({
      endpoint: 'http://otel-collector:4318/v1/traces',
      sampleRatio: 1,
      serviceName: 'bff',
    });
  });

  it('takes the traces endpoint, the sampler ratio (clamped) and the service name as given', () => {
    expect(
      telemetrySettings({
        OTEL_EXPORTER_OTLP_ENDPOINT: 'http://other:4318',
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'http://collector:4318/v1/traces',
        OTEL_TRACES_SAMPLER_ARG: '7',
        OTEL_SERVICE_NAME: 'bff-dev',
      }),
    ).toEqual({
      endpoint: 'http://collector:4318/v1/traces',
      sampleRatio: 1,
      serviceName: 'bff-dev',
    });
    expect(
      telemetrySettings({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://c', OTEL_TRACES_SAMPLER_ARG: 'x' })
        ?.sampleRatio,
    ).toBe(1);
  });
});

describe('downstream client spans', () => {
  it('one span per attempt, its id in the traceparent sent, the path without the query string', async () => {
    const exporter = traced();
    const sent: string[] = [];
    const caller = new DownstreamCaller({
      services: { 'http://filing:8084': { name: 'filing-service' } },
      fetchFn: (async (_u: unknown, init: RequestInit) => {
        sent.push((init.headers as Record<string, string>)['traceparent']!);
        return new Response('{}', { status: sent.length === 1 ? 503 : 200 });
      }) as typeof fetch,
      sleep: async () => undefined,
      random: () => 0,
    });

    await runWithTrace({ requestId: 'rid-1', traceparent: CALLER }, () =>
      caller.fetch('http://filing:8084/v1/cases/abc?term=private-value'),
    );

    const spans = exporter.getFinishedSpans();
    expect(spans.map((s) => s.attributes['http.response.status_code'])).toEqual([503, 200]);
    spans.forEach((span, i) => {
      expect(span.spanContext().traceId).toBe('0af7651916cd43dd8448eb211c80319c');
      expect(span.parentSpanContext?.spanId).toBe('b7ad6b7169203331');
      expect(sent[i]).toBe(`00-${span.spanContext().traceId}-${span.spanContext().spanId}-01`);
      expect(span.attributes['url.path']).toBe('/v1/cases/abc');
      expect(span.attributes['peer.service']).toBe('filing-service');
    });
    expect(everything(spans)).not.toContain('private-value');
  });

  it('a failed attempt records the error class name only', async () => {
    const exporter = traced();
    const caller = new DownstreamCaller({
      fetchFn: (async () => {
        throw new Error('connect ECONNREFUSED private-value');
      }) as typeof fetch,
      policy: { maxAttempts: 1 },
    });

    await expect(caller.fetch('http://filing:8084/v1/x')).rejects.toThrow();

    const [span] = exporter.getFinishedSpans();
    expect(span?.attributes['error.type']).toBe('DownstreamNetworkError');
    expect(span?.status.code).toBe(2);
    expect(everything(exporter.getFinishedSpans())).not.toContain('private-value');
  });

  it('sends the old fresh-span header when tracing is off', async () => {
    const sent: string[] = [];
    const caller = new DownstreamCaller({
      fetchFn: (async (_u: unknown, init: RequestInit) => {
        sent.push((init.headers as Record<string, string>)['traceparent']!);
        return new Response('{}');
      }) as typeof fetch,
    });
    await runWithTrace({ requestId: 'rid-1', traceparent: CALLER }, () =>
      caller.fetch('http://filing:8084/v1/x'),
    );
    expect(sent[0]).toMatch(/^00-0af7651916cd43dd8448eb211c80319c-[0-9a-f]{16}-01$/);
    expect(sent[0]).not.toContain('b7ad6b7169203331');
  });
});

describe('request spans', () => {
  it("joins the caller's trace, names the route template and parents the downstream span", async () => {
    const exporter = traced();
    const sent: string[] = [];
    configureDownstream({
      fetchFn: (async (_u: unknown, init: RequestInit) => {
        sent.push((init.headers as Record<string, string>)['traceparent']!);
        return new Response('{"result":"0.00"}', { status: 200 });
      }) as typeof fetch,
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

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/estimate?term=private-value',
      payload: { taxYear: 2026 },
      headers: { traceparent: CALLER },
    });

    expect(res.statusCode).toBe(200);
    const spans = exporter.getFinishedSpans();
    const server = spans.find((s) => s.kind === 1);
    const client = spans.find((s) => s.kind === 2);
    expect(server?.name).toBe('POST /api/v1/estimate');
    expect(server?.parentSpanContext?.spanId).toBe('b7ad6b7169203331');
    expect(server?.attributes['http.response.status_code']).toBe(200);
    expect(client?.parentSpanContext?.spanId).toBe(server?.spanContext().spanId);
    expect(sent[0]).toBe(`00-0af7651916cd43dd8448eb211c80319c-${client?.spanContext().spanId}-01`);
    expect(everything(spans)).not.toContain('private-value');
  });
});

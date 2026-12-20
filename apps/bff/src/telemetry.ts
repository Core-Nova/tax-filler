import {
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Context,
  type Span,
  type Tracer,
} from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import {
  BatchSpanProcessor,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  TracerProvider,
  type SpanProcessor,
} from '@opentelemetry/sdk-trace';

/**
 * C20: OpenTelemetry traces of the BFF, started only when an OTLP endpoint is configured (docs/engineering/tracing.md).
 *
 * Spans carry technical facts only: method, route template (never the raw URL), downstream service name, host and path
 * without the query string, status code and error class name. Never a header, cookie, body, query string, user id or
 * error message (CLAUDE.md, "Non-negotiables").
 */
export interface TelemetrySettings {
  /** The OTLP/HTTP traces URL (`.../v1/traces`). */
  endpoint: string;
  /** Share of new traces kept (0..1); a caller's sampled flag is followed (parent based). */
  sampleRatio: number;
  serviceName: string;
}

/** How a span ended: an HTTP status, or the class name of the error that stopped the call. */
export interface SpanOutcome {
  status?: number | undefined;
  error?: string | undefined;
}

/** A started span: its W3C `traceparent` (for the headers of the call it stands for) and how to end it. */
export interface TraceSpan {
  traceparent: string;
  end(outcome: SpanOutcome): void;
}

/** Starts the spans; the no-op one (tracing off) returns undefined and callers keep their old behaviour. */
export interface Telemetry {
  /** An incoming request; `parent` is the caller's valid traceparent, if any. */
  serverSpan(method: string, route: string, parent: string | undefined): TraceSpan | undefined;
  /** One attempt of a downstream call; `parent` is the current request's traceparent. */
  clientSpan(
    service: string,
    method: string,
    target: URL,
    parent: string | undefined,
  ): TraceSpan | undefined;
  shutdown(): Promise<void>;
}

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;

export const NO_TELEMETRY: Telemetry = {
  serverSpan: () => undefined,
  clientSpan: () => undefined,
  shutdown: async () => undefined,
};

function blankToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** The OpenTelemetry variables the settings read (a subset of the validated config). */
export type TelemetryEnv = Partial<
  Record<
    | 'OTEL_EXPORTER_OTLP_ENDPOINT'
    | 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT'
    | 'OTEL_TRACES_SAMPLER_ARG'
    | 'OTEL_SERVICE_NAME',
    string | undefined
  >
>;

/** The settings from the standard OpenTelemetry variables; undefined (tracing off) without an endpoint. */
export function telemetrySettings(
  env: TelemetryEnv,
  defaultName = 'bff',
): TelemetrySettings | undefined {
  const base = blankToUndefined(env.OTEL_EXPORTER_OTLP_ENDPOINT);
  const endpoint =
    blankToUndefined(env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) ??
    (base ? `${base.replace(/\/+$/, '')}/v1/traces` : undefined);
  if (!endpoint) return undefined;
  const ratio = Number(blankToUndefined(env.OTEL_TRACES_SAMPLER_ARG) ?? '1');
  return {
    endpoint,
    sampleRatio: Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 1,
    serviceName: blankToUndefined(env.OTEL_SERVICE_NAME) ?? defaultName,
  };
}

/** The parent context a traceparent stands for; the root context when there is none. */
export function parentContext(traceparent: string | undefined): Context {
  const [, traceId, spanId, flags] = (traceparent && TRACEPARENT.exec(traceparent)) || [];
  if (!traceId || !spanId || !flags) return ROOT_CONTEXT;
  return trace.setSpanContext(ROOT_CONTEXT, {
    traceId,
    spanId,
    traceFlags: parseInt(flags, 16),
    isRemote: true,
  });
}

function traceparentOf(span: Span): string {
  const c = span.spanContext();
  return `00-${c.traceId}-${c.spanId}-${c.traceFlags.toString(16).padStart(2, '0')}`;
}

function handle(span: Span, errorFrom: number): TraceSpan {
  return {
    traceparent: traceparentOf(span),
    end: (outcome) => {
      if (outcome.status !== undefined)
        span.setAttribute('http.response.status_code', outcome.status);
      if (outcome.error) span.setAttribute('error.type', outcome.error);
      if (outcome.error || (outcome.status ?? 0) >= errorFrom) {
        span.setStatus({ code: SpanStatusCode.ERROR });
      }
      span.end();
    },
  };
}

/** Spans through an OpenTelemetry tracer; `provider` is flushed and closed on shutdown. */
export class OtelTelemetry implements Telemetry {
  constructor(
    private readonly tracer: Tracer,
    private readonly provider: { shutdown(): Promise<void> },
  ) {}

  serverSpan(method: string, route: string, parent: string | undefined): TraceSpan {
    const attributes: Attributes = { 'http.request.method': method, 'http.route': route };
    const span = this.tracer.startSpan(
      `${method} ${route}`,
      { kind: SpanKind.SERVER, attributes },
      parentContext(parent),
    );
    return handle(span, 500);
  }

  clientSpan(service: string, method: string, target: URL, parent: string | undefined): TraceSpan {
    const attributes: Attributes = {
      'http.request.method': method,
      'peer.service': service,
      'server.address': target.hostname,
      // the path only: a query string can hold personal data
      'url.path': target.pathname,
    };
    if (target.port) attributes['server.port'] = Number(target.port);
    const span = this.tracer.startSpan(
      `${method} ${service}`,
      { kind: SpanKind.CLIENT, attributes },
      parentContext(parent),
    );
    return handle(span, 400);
  }

  shutdown(): Promise<void> {
    return this.provider.shutdown();
  }
}

/** A tracer provider exporting to `settings.endpoint` (or to the given processor, in tests). */
export function startTelemetry(settings: TelemetrySettings, processor?: SpanProcessor): Telemetry {
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ 'service.name': settings.serviceName }),
    sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(settings.sampleRatio) }),
    spanProcessors: [
      processor ??
        new BatchSpanProcessor({ exporter: new OTLPTraceExporter({ url: settings.endpoint }) }),
    ],
  });
  return new OtelTelemetry(provider.getTracer('taxfiller-bff'), provider);
}

let shared: Telemetry = NO_TELEMETRY;

/** Set once by `server.ts`; tests set their own and put NO_TELEMETRY back. */
export function configureTelemetry(telemetry: Telemetry): void {
  shared = telemetry;
}

export function telemetry(): Telemetry {
  return shared;
}

interface TracedRequest {
  method: string;
  routeOptions?: { url?: string | undefined } | undefined;
}

const requestSpans = new WeakMap<object, TraceSpan>();

/** Starts the span of an incoming request; returns its traceparent, or undefined when tracing is off. */
export function startRequestSpan(
  req: TracedRequest,
  parent: string | undefined,
): string | undefined {
  // the route template (`/api/v1/cases/:id`), never the raw URL with its ids and query string
  const route = req.routeOptions?.url ?? 'unmatched';
  const span = shared.serverSpan(req.method, route, parent);
  if (!span) return undefined;
  requestSpans.set(req, span);
  return span.traceparent;
}

/** Ends the span of an incoming request with its status code. */
export function endRequestSpan(req: object, status: number): void {
  requestSpans.get(req)?.end({ status });
  requestSpans.delete(req);
}

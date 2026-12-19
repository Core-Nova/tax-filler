import { Counter, Histogram, Registry, collectDefaultMetrics } from '@prometheus-io/client';
import { guardValue, methodLabel, routeLabel, statusLabel } from './metricLabels.js';

/**
 * OP01 (Y12): Prometheus metrics of the BFF, served on `GET /metrics` (routes/metrics.ts, not routed by the ingress or
 * Kong). Names and labels follow the Kotlin services' Micrometer series so the shared alerts (deploy/platform/monitoring/
 * rules.yaml) cover the BFF without a rule of its own:
 *
 * - `http_server_requests_seconds{method, uri, status}`: histogram of incoming requests; `uri` is the route template.
 * - `bff_downstream_requests_seconds{downstream, outcome}`: histogram of one attempt of a call to another service;
 *   `downstream` is the configured service name, `outcome` a status class (`2xx`) or `timeout` / `network`.
 * - `bff_analytics_views_total{outcome}`: page views of `POST /api/analytics/view` (OP03) that reached the sending step:
 *   `sent`, `failed` (Umami down or refusing) or `rate_limited`; the route itself is never a label.
 * - the default process and Node.js metrics.
 *
 * Labels are guarded (metricLabels.ts); no user, firm, case or token value is ever a label. A failing collector never
 * breaks a request: every record call swallows its errors.
 */
export const SLO_BUCKETS = [0.05, 0.1, 0.25, 0.5, 1, 1.5, 2.5, 5];

/** What the request hook and the downstream caller report to. An interface so tests can replace the registry. */
export interface MetricsRecorder {
  request(method: string, route: string | undefined, status: number, seconds: number): void;
  downstream(service: string, outcome: string, seconds: number): void;
  pageView(outcome: string): void;
  render(): Promise<{ contentType: string; body: string }>;
}

export class PromMetrics implements MetricsRecorder {
  readonly registry: Registry;
  private readonly requests: Histogram<'method' | 'uri' | 'status'>;
  private readonly calls: Histogram<'downstream' | 'outcome'>;
  private readonly views: Counter<'outcome'>;

  constructor(registry: Registry = new Registry(), options: { defaults?: boolean } = {}) {
    this.registry = registry;
    if (options.defaults ?? true) collectDefaultMetrics({ register: registry });
    this.requests = new Histogram({
      name: 'http_server_requests_seconds',
      help: 'Incoming HTTP requests by method, route template and status.',
      labelNames: ['method', 'uri', 'status'],
      buckets: SLO_BUCKETS,
      registers: [registry],
    });
    this.calls = new Histogram({
      name: 'bff_downstream_requests_seconds',
      help: 'Attempts of calls to other services by service name and outcome.',
      labelNames: ['downstream', 'outcome'],
      buckets: SLO_BUCKETS,
      registers: [registry],
    });
    this.views = new Counter({
      name: 'bff_analytics_views_total',
      help: 'Page views sent to the product analytics store by outcome.',
      labelNames: ['outcome'],
      registers: [registry],
    });
  }

  request(method: string, route: string | undefined, status: number, seconds: number): void {
    this.requests
      .labels({ method: methodLabel(method), uri: routeLabel(route), status: statusLabel(status) })
      .observe(seconds);
  }

  downstream(service: string, outcome: string, seconds: number): void {
    this.calls
      .labels({ downstream: guardValue(service), outcome: guardValue(outcome) })
      .observe(seconds);
  }

  pageView(outcome: string): void {
    this.views.labels({ outcome: guardValue(outcome) }).inc();
  }

  async render(): Promise<{ contentType: string; body: string }> {
    return { contentType: this.registry.contentType, body: await this.registry.metrics() };
  }
}

/** Wraps a recorder so that none of its failures reaches a request. */
export class SafeMetrics implements MetricsRecorder {
  constructor(private readonly inner: MetricsRecorder) {}

  request(method: string, route: string | undefined, status: number, seconds: number): void {
    try {
      this.inner.request(method, route, status, seconds);
    } catch {
      // metrics are best effort
    }
  }

  downstream(service: string, outcome: string, seconds: number): void {
    try {
      this.inner.downstream(service, outcome, seconds);
    } catch {
      // metrics are best effort
    }
  }

  pageView(outcome: string): void {
    try {
      this.inner.pageView(outcome);
    } catch {
      // metrics are best effort
    }
  }

  render(): Promise<{ contentType: string; body: string }> {
    return this.inner.render();
  }
}

let shared: MetricsRecorder | undefined;

/** The process-wide recorder (created on first use, so importing this module costs nothing). */
export function metrics(): MetricsRecorder {
  shared ??= new SafeMetrics(new PromMetrics());
  return shared;
}

/** Tests: replaces (or, without an argument, drops) the process-wide recorder. */
export function configureMetrics(recorder?: MetricsRecorder): void {
  shared = recorder ? new SafeMetrics(recorder) : undefined;
}

/** The outcome label of a downstream attempt: a status class, or the failure kind. */
export function downstreamOutcome(status: number | undefined, error: string | undefined): string {
  if (status !== undefined) return `${Math.floor(status / 100)}xx`;
  return error === 'DownstreamTimeoutError' ? 'timeout' : 'network';
}

# Tracing (C20)

OpenTelemetry traces across the Kotlin services and the BFF, sent over OTLP to a collector. **Off by default**: nothing
is traced, sampled or exported unless an endpoint is configured, so tests and ordinary local runs are unchanged.

## Turning it on locally

1. Start the collector and Jaeger (optional compose profile, inside the VM; not part of `pnpm infra:up`):

   ```sh
   docker compose --profile tracing up -d otel-collector jaeger
   ```

   Through the VM from Windows: `wsl -d Ubuntu-24.04 -- docker compose -f <repo path in the VM>/docker-compose.yml --profile tracing up -d otel-collector jaeger`
   (`node scripts/lib/linux-host.mjs --where` prints the path).

2. Run the services and the BFF with the endpoint (the collector publishes OTLP/HTTP on 4318, OTLP/gRPC on 4317):

   ```sh
   OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
   ```

3. Open Jaeger on <http://localhost:16686>. One trace spans the BFF request, its downstream calls and the services'
   own server and client spans.

Stop with `docker compose --profile tracing stop otel-collector jaeger`. Jaeger keeps traces in memory only.
The cluster trace store is described under "In the cluster (OP04)" below. The collector config is `infra/otel-collector/config.yaml` (OTLP in, batch, `debug` exporter at `basic` verbosity, OTLP
out to Jaeger).

## Configuration

| Variable                                                | Kotlin services                                                      | BFF                        |
| ------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` (base URL)                | yes, `/v1/traces` appended                                           | yes, `/v1/traces` appended |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` (full URL, wins)   | yes                                                                  | yes                        |
| `MANAGEMENT_OTLP_TRACING_ENDPOINT` (Spring's, full URL) | yes, wins over both above                                            | no                         |
| `OTEL_TRACES_SAMPLER_ARG` (0..1, new traces kept)       | default of `management.tracing.sampling.probability`; 1.0 when unset | yes; 1.0 when unset        |
| `MANAGEMENT_TRACING_SAMPLING_PROBABILITY`               | yes, wins                                                            | no                         |
| `OTEL_SERVICE_NAME`                                     | no: `spring.application.name`                                        | yes; `bff` when unset      |

A caller's sampled flag is followed (parent based), so a trace the BFF keeps is kept downstream too. In a cluster use
`MANAGEMENT_OTLP_TRACING_ENDPOINT` for the Kotlin services: `MANAGEMENT_*` needs no entry in a service's
`config.schema.yaml` ([configuration.md](configuration.md)); an `OTEL_*` variable set by a deployment would have to be
declared there first. A blank value counts as unset.

## How it is wired

- **Kotlin services.** The `taxfiller.spring-service` convention plugin adds Micrometer Tracing with the OpenTelemetry
  bridge and the OTLP exporter (versions from the Spring Boot BOM). `libs/web` holds the rest:
  `tracing/TracingEnvironment` (an `EnvironmentPostProcessor`) maps the variables above onto Spring Boot's properties as
  the lowest-priority source; without an endpoint it sets `management.tracing.enabled=false` (no exporter) and
  excludes Spring Boot's tracer auto-configurations (`OpenTelemetryTracingAutoConfiguration`,
  `MicrometerTracingAutoConfiguration`, `NoopTracerAutoConfiguration`), so there is no `Tracer` bean and observations
  feed metrics only, as before C20;
  `tracing/TracingAutoConfiguration` wraps every `SpanExporter` bean in `RedactingSpanExporter`. Incoming requests,
  `RestClient`/`RestTemplate` calls built from Spring's builders and other Micrometer observations become spans; W3C
  `traceparent` is read and written, so the services join the BFF's trace. No service's `application.yml` changes.
- **Logs.** The shared log pattern (`libs/web/src/main/resources/taxfiller-logback.xml`) prints
  `[requestId] [traceId,spanId] [actor]`; both ids are empty while tracing is off.
- **BFF.** `src/telemetry.ts` starts an OpenTelemetry tracer provider (`@opentelemetry/sdk-trace`, OTLP/HTTP exporter)
  from `server.ts` only when an endpoint is set. The `onRequest` hook in `app.ts` starts a server span (parent: the
  caller's valid `traceparent`) and puts its id into the request's trace context (`src/traceContext.ts`);
  `clients/downstream.ts` opens one client span per attempt and sends that span's id in `traceparent`, so the ids the
  services see are the spans the BFF exports. With tracing off the BFF behaves as before (F10: same trace id, a fresh
  span id per attempt).
- **document-service.** Not traced yet: it receives and logs the BFF's `traceparent` like any service, but exports no
  spans of its own (left for later: `opentelemetry-instrumentation-fastapi` with the same variables, off by default).

## What a span may carry

Spans leave the process, so they follow the same rule as logs (CLAUDE.md, "Non-negotiables"): **no personal or tax
data**. A span holds technical facts only: method, route template, downstream service name, host, path, status code,
duration and the class name of an error.

- Never a URL query string or fragment, a header, a cookie, a body, a principal or user id, a caller address, or an
  exception message or stack trace.
- Kotlin: `RedactingSpanExporter` enforces this at export, whatever instrumentation made the span: URL attributes
  (`http.url`, `url.full`, `uri`, ...) lose the query string and fragment; attributes whose key names a header,
  cookie, body, query, principal, user or client address are dropped; an `exception` event keeps `exception.type`
  only; an error status loses its description (Micrometer puts the exception message there).
- BFF: spans are built by hand from the route template (`/api/v1/cases/:id`, never the raw URL), the target's path
  without its query string and the error's class name.
- Adding an attribute: only a value that can never hold input from a person. If unsure, leave it out. Tests:
  `libs/web` `TracingTest`, `TracingContextTest`; `apps/bff/test/telemetry.test.ts`.

## In the cluster (OP04)

Grafana Tempo (chart `grafana/tempo` 1.24.4, single binary, filesystem storage on a 3 Gi `local-path` volume, **7 days**
retention, about 0.2 GB requested) is the trace store. Values: `deploy/platform/monitoring/tempo-values.yaml`. **Written and
checked offline (`pnpm vm vm-logging-check.sh`); not installed**: the owner's `pnpm vm vm-k8s-logging.sh` installs it next to
Loki and Alloy. Tempo is itself the OTLP receiver (gRPC 4317, HTTP 4318, Service `tempo` in `monitoring`), so there is **no
collector in the cluster**: the services and the BFF export straight to it. The local collector and Jaeger above stay the
tool for a laptop.

- **Endpoint.** Kotlin services: `MANAGEMENT_OTLP_TRACING_ENDPOINT=http://tempo.monitoring.svc.cluster.local:4318/v1/traces`;
  BFF: `OTEL_EXPORTER_OTLP_ENDPOINT=http://tempo.monitoring.svc.cluster.local:4318`; sampling `OTEL_TRACES_SAMPLER_ARG` /
  `MANAGEMENT_TRACING_SAMPLING_PROBABILITY` (for example 0.1 in prod, 1.0 in dev). **No deployment or overlay sets these yet**
  (`scripts/k8s-gen-overlays.mjs` has no tracing variable): set them per environment only after Tempo is installed, otherwise
  every service would log failed exports. The application namespaces leave egress open, so no NetworkPolicy change is needed;
  the `monitoring` namespace has none.
- **Grafana.** Data source **Tempo** (`logging/datasource-tempo.yaml`): trace to logs searches Loki for the trace id in the
  taxfiller namespaces around the span; the Loki data source turns the `[traceId,spanId]` of a log line into a link to the
  trace.
- **No personal or tax data.** Scrubbing happens where the span is made (`RedactingSpanExporter` and the hand-built BFF spans,
  above); neither the local collector nor Tempo adds or needs a second scrub (the collector config states it adds nothing),
  and Tempo has no attribute processor of its own. A new instrumentation must follow "What a span may carry".
- **Limits.** Per tenant 5 MB/s ingest (10 MB burst) and 2 MB per trace, so a runaway trace cannot fill the volume.

## Not done yet

- Setting the endpoint in the cluster deployments (after the owner installed Tempo, see above).
- document-service spans (see above).

# libs/web

Spring web building blocks for services: a request-id filter (id in the log context and the response),
a bearer-token filter that requires a valid token on every non-public path and exposes the caller,
problem-details errors (RFC 9457, stable machine-readable `code`), and a log redactor that masks
personal numbers, IBANs, emails and bearer tokens. Wired by `WebAutoConfiguration`.

- Build and test: `.\gradlew.bat :libs:web:build`
- Source: `src/main/kotlin/bg/taxfiller/web`
- Depends on [libs/security](../security/README.md) (and, compile-only, [libs/flags](../flags/README.md)); its only own
  configuration is `taxfiller.error-tracking.*` (error reports, below).
- Tracing (C20, `tracing/`): `TracingEnvironment` turns Micrometer Tracing on only when an OTLP endpoint is set
  (`OTEL_EXPORTER_OTLP_ENDPOINT` or Spring's `management.otlp.tracing.endpoint`), `RedactingSpanExporter` (wrapped
  around every `SpanExporter` bean) strips query strings, private attributes and exception messages; the log pattern
  in `taxfiller-logback.xml` carries `[traceId,spanId]`. The tracing dependencies come from the `taxfiller.spring-service`
  convention plugin. Rules: [docs/engineering/tracing.md](../../docs/engineering/tracing.md). Tests: `TracingTest`,
  `TracingContextTest`.
- Metrics (Y12, `metrics/`): every service serves `/actuator/prometheus` on the port of its health checks, without a
  token (`METRICS_PATH`, public in the bearer filter whatever `public-paths` says). `MetricsEnvironment` adds
  `prometheus` to the service's `management.endpoints.web.exposure.include` (nothing else), the common tag `service` and
  SLO buckets on `http.server.requests`; `taxfiller.metrics.prometheus.enabled=false` opts out. `MetricTagGuard` (a
  `MeterFilter` on every registry) keeps `uri` to route templates or fixed words, `method` to HTTP methods, and replaces
  any tag value that looks like an e-mail address, a UUID or a long number. The registry
  (`micrometer-registry-prometheus`, BOM version) is a runtime dependency of this library. Rules and the scrape set-up:
  [deploy/platform/monitoring/README.md](../../deploy/platform/monitoring/README.md). Tests: `MetricsEndpointTest`,
  `MetricTagGuardTest`.
- Database connections (`database/`): `DatabasePoolEnvironment` gives every service with a database a pool of at most 5
  connections (1 kept open, idle ones closed after 2 minutes, a request waits at most 5 seconds for a free one). A
  service's own `spring.datasource.hikari.*` wins, but the sum over all services must fit PostgreSQL's limit:
  `scripts/db-connections.test.mjs` adds it up. Test: `DatabasePoolEnvironmentTest`.
- Error reports (OP01c, `errors/`, [ADR 0005](../../docs/adr/0005-error-tracking.md)): unexpected errors go to the
  self-hosted GlitchTip ([deploy/platform/glitchtip](../../deploy/platform/glitchtip/README.md)) with the guarantees of
  the BFF's reporter. Two switches: the DSN, `taxfiller.error-tracking.dsn` or the environment variable
  `ERROR_TRACKING_DSN` (empty by default: the `ErrorReporter` bean is `NoErrorReporter`, no thread, no HTTP client), and
  the flag `ops.error_reporting` (off), read at every report through the service's flag client (`FlagSwitchAutoConfiguration`
  over its `FlagSnapshotStore` bean; libs/flags is compile-only here, so a service without it never reports). Other
  settings: `taxfiller.error-tracking.environment` (else `ERROR_TRACKING_ENVIRONMENT`, else `dev`), `max-per-minute`
  (30), `timeout` (2 s). Hooks: `ProblemHandler`'s catch-all 500 (Spring's own 4xx refusals keep their status and are not errors of the service; `ExpectedErrors` leaves out these,
  validation, authorization denials, a client that went away and upstream failures; `ProblemException`s never get there)
  and, with a DSN, the error handler of the `@Scheduled` thread-pool scheduler (`ReportingTaskErrorHandler`, kind `job`;
  it logs as Spring's default did). `ErrorEventFactory` builds the event field by field (route template, method, request
  id, cause chain of at most five with class name, message and 30 frames each: class, method, file name, line; never the
  URL, headers, body, caller, thread or host name); `ErrorScrubber` masks with the log patterns, then names, Cyrillic
  words, UUIDs and runs of 6+ digits, cuts text to 500 characters and keeps at most 20 scalar extras, and drops the event
  if its JSON still matches a pattern or scrubbing throws; `HttpStoreSender` posts it (`java.net.http`, no Sentry SDK)
  from one background thread with a bounded queue (full: dropped), 30 a minute. Reporting never throws and never changes
  the response. The patterns are a copy of `deploy/platform/monitoring/log-patterns.json` in
  `src/main/resources/taxfiller/errors/` (the images are built without `deploy/`): `LogPatternsCopyTest` fails when it
  differs, `.\gradlew.bat :libs:web:syncLogPatterns` refreshes it. Tests: `ErrorReportingTest`, `ErrorDeliveryTest`,
  `ErrorReportingEndpointTest`, `LogPatternsCopyTest` (local stub server only).
  NATS (OP01c, `DeliveryFailureAutoConfiguration`): where libs/messaging is on the class path (compile-only here) and a
  DSN is set, `ConsumerErrorReporting` is installed into messaging's `DeliveryFailures` hook, so a handler that throws
  and a failed outbox publish become events of kind `consumer` with the extras `source`, `name` (durable consumer),
  `subject` (event type) and `attempt` and nothing of the message; the same flag and rate limit apply. Test:
  `ConsumerErrorReportingTest`.
- Authorization (PV06, `authz/`): `RequiresInterceptor` enforces `@Requires` on controller methods with the service's
  `PolicyDecider` bean (each service wires `CataloguePolicyDecider` in its config; without it an annotated endpoint fails
  closed with 500) through `PermissionGuard` (also used directly by service code). The caller comes from a
  `SubjectResolver` (default: the `Principal` of the bearer filter; identity-service resolves Spring Security's `Jwt`),
  the record from the service's one `ResourceOwnerLoader`. `not_found` is 404 with the loader's code, other reasons 403
  with the reason as `code`, both in the problem body; `AccessDeniedListener` beans hear every refusal (identity-service
  writes its `audit.admin` line). Tests: `RequiresTest`.
- Service calls (P06, `authz/ServiceCallInterceptor.kt`): enforces libs/security `@ServiceCall(scope, people)`, fail
  closed. A services-only endpoint needs a client-credentials token whose `aud` is this service
  (`taxfiller.security.service-audience`, default `spring.application.name`; the bearer filter's verifier accepts it besides
  `audience`) and the scope: 403 `service_token_required`, `service_audience_mismatch`, `service_scope_required`. A client
  token on an endpoint that declares neither `@ServiceCall` nor `@Requires`/`@DecidedInService` is 403
  `service_route_required`. The caller comes from a `CallerSource` (default: the bearer filter's `Principal`;
  identity-service reads its `Jwt`). Refusals are logged with the client id and code only. Tests: `ServiceCallTest`.
- Version (PV22, `Version.kt`): `GET /version` in every service, public whatever `taxfiller.security.public-paths` says
  (the bearer filter adds `/version`; identity-service permits it in its own chain). Answers `{service, version, commit,
builtAt}` from `spring.application.name` and the environment variables `TAXFILLER_VERSION`, `TAXFILLER_COMMIT`,
  `TAXFILLER_BUILT_AT` (defaults `dev`, `unknown`, `unknown`); a service may define its own `VersionInfoSource`.
  Tests: `VersionTest`.
- Revoked grants (PV11): the auto-configured `PermissionGuard` takes the service's `RevokedGrants` bean (libs/security;
  libs/messaging's `RevokedGrantCache` in filing- and submission-service) for `DecisionContext.revokedGrantIds`, so a
  revoked grant is refused with `grant_expired` before its token ends; without such a bean none is known.
- Decision records (PV08, [contracts/events/audit.md](../../contracts/events/audit.md)): `PermissionGuard` hands every
  decision (one per permission) to the `DecisionAudit` bean, built from the service's `DecisionRecorder` bean (none:
  every record is lost), `taxfiller.audit.decisions.*` (`service`, default `spring.application.name`;
  `owner-read-sample-rate` 0.0, `owner-write-sample-rate` 1.0) and, with a `MeterRegistry`, the counter
  `taxfiller.authz.decision.records{service,outcome}`. A record that does not exist is recorded through
  `notFound`/`requireFound`. When a staff member's or delegate's record cannot be written the guard throws
  `AuditUnavailableException` (503 `audit_unavailable`). Request id and trace id come from the log context (MDC).
  One access, one record (O02): a decision identical to one already recorded in the same request (same caller,
  permission, record and answer: the endpoint's `@Requires` and the service's own re-check) is not written again
  (`RequestDecisions`, `ServletRequestDecisions`; outside a request every decision is written).
- `KeyUsageGauges` (P07): a libs/security `KeyUsageSink` on a `MeterRegistry`, gauge `taxfiller.sealed.rows.old_key{service,source}`
  (values still sealed with a key other than the active one); the services' key rotation jobs report into it.
- API version prefix and deprecation (PV14, `versioning/`): `ApiVersionConfigurer` serves every `@RestController`
  under `/v1` (`taxfiller.web.api-prefix`, empty turns it off; this library's own tests do), except classes marked
  `@Unversioned` (login pages and other paths browsers open directly, dev helpers). Services write controller paths
  without the prefix; public paths, Spring Security matchers and clients name `/v1/...`. `@DeprecatedEndpoint(since,
sunset, successor)` on a method or controller makes `DeprecationInterceptor` add `Deprecation: @<unix seconds>`,
  `Sunset: <HTTP date>` and `Link: <successor>; rel="successor-version"`; `DeprecationHeaders.of(...)` builds the same
  headers for code that sets them itself. Tests: `ApiVersioningTest`. Rules: [contracts/README.md](../../contracts/README.md#versioning-pv14).

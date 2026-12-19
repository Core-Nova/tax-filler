# ADR 0005: Error tracking with a self-hosted GlitchTip, scrubbed at the source

- **Status:** Accepted (first slice: platform and BFF; Kotlin services done in OP01c; document-service done in OP01d; the app follows)
- **Date:** 2026-12-19
- **Deciders:** project owner
- **Design doc:** item OP01 ("UI · To-do"), phase OP

## Context

Logs (Loki, Y13) and traces (Tempo, OP04) tell us that something failed; they do not group the same failure across
requests and pods or show its stack. An error tracker does. Hosted trackers (Sentry SaaS and others) would receive
stack traces and error messages of a tax platform, and an error message is free text: it can carry an ЕГН, an IBAN,
an e-mail address, a token or a name that some code put into it. CLAUDE.md forbids personal or tax data in logs,
analytics and notifications; error reports are all three at once.

## Decision

1. **GlitchTip, self-hosted** in the cluster (`deploy/platform/glitchtip`, host `errors.taxfiller.localhost`, admin
   address allow list, registration closed). It speaks the Sentry protocol, so any Sentry SDK or a small sender works
   with it, and the data stays on our machine. Its own small PostgreSQL (not the Y09 CloudNativePG cluster, which holds
   tax data and belongs to the prod data namespace); no Valkey (GlitchTip keeps its queue in PostgreSQL when
   `VALKEY_URL` is empty); all-in-one mode (web and worker in one pod) for one VM. Events are kept 30 days.
2. **The BFF reports first**, behind the flag `ops.error_reporting` (off) **and** a DSN that is empty by default: no
   DSN, no reporter object, no network call. Only unexpected errors are reported: the error handler's 500 and a crash
   (`uncaughtExceptionMonitor`, best effort). Never 4xx, validation problems, or 502/504 from a downstream service (the
   failing service reports its own error).
3. **A minimal sender instead of `@sentry/node`.** The SDK instruments http, fastify and the console by itself, keeps
   breadcrumbs with URLs, can attach request data and local variables, and since v8 registers its own OpenTelemetry
   provider next to the BFF's (C20). Each of those is a switch that must stay off forever; a sender of about 100
   lines that builds the event field by field has nothing to switch off. It POSTs to the store endpoint with a 2 s
   timeout and drops the event on any failure; at most 30 events a minute per process.
4. **Scrubbing at the source, with the log patterns.** Message, exception values, tags and extras go through the
   same expressions the log pipeline masks (`deploy/platform/monitoring/log-patterns.json`; a test runs both and
   compares), then through stricter rules of the reporter (two capitalised words in a row, any Cyrillic word, UUIDs,
   runs of 6+ digits). The serialised event is checked once more; a match, or any exception while scrubbing, drops it.
   Extras keep scalars only.

What leaves the BFF in an event: `event_id` (random), `timestamp`, `platform`, `level`, `logger`, `environment`,
`release` (git sha), `tags` (`service`, `kind`, `route` template, `method`, `request_id`), the exception's class name and
scrubbed message, stack frames (file path below `apps/bff/` or `node_modules/`, function name, line, column), scalar
scrubbed extras, `sdk`. Never the URL or query string, headers, cookies, body, user, IP address, breadcrumbs, local
variables or source lines. Traces stay in Tempo; the reporter does no tracing.

## Decision update (OP01c): the Kotlin services use an own sender too

The follow-up below suggested the Sentry Java SDK with `sendDefaultPii=false` and a `BeforeSendCallback`. Weighed for
the JVM, the same reasons as point 3 hold: the SDK installs integrations by itself (uncaught-exception handler, shutdown
hook; with the Spring Boot starter a request filter, logback breadcrumbs and its own exception resolver), and by default
its event processor adds `server_name` (the pod name), thread data, the dependency list (`modules`), OS and runtime
contexts and SDK package lists. `sendDefaultPii=false` covers only user, IP and cookies; every other field is one more
setting that must stay off across upgrades, plus a dependency tree in every image. A test could only check the settings
we know of. The own sender (`libs/web`, package `bg.taxfiller.web.errors`: a sender of about 90 lines on `java.net.http`, the
event factory, scrubber and reporter about 450 more) builds the event field by field, so a test can assert the complete key set of what is sent and that nothing personal is in the
bytes that reach a stub. The DSN is the BFF's variable `ERROR_TRACKING_DSN`; nothing is created without it.

What leaves a Kotlin service: `event_id`, `timestamp`, `platform` (`java`), `level`, `logger` (the service), `environment`,
`release` (`TAXFILLER_COMMIT`), `tags` (`service`, `kind` `request` or `job`, route template, method, request id),
the cause chain (at most five: class name and scrubbed message each) with up to 30 frames each (class, method, file name,
line; no path, source line or local variable), scalar scrubbed extras, `sdk`. The patterns are the log pipeline's file,
shipped in the library as a copy that a test compares with `deploy/platform/monitoring/log-patterns.json` (the images
are built without the deploy folder). Hooks: the shared problem handler's catch-all 500 (not Spring's 4xx refusals,
validation, authorization denials, `ProblemException`s or upstream failures) and, with a DSN, the error handler of the
`@Scheduled` scheduler. Sent on one background thread with a bounded queue (a full queue drops), 30 a minute per
process, 2 s timeout. Details: [libs/web README](../../libs/web/README.md).

## The app (apps/client): a later slice, not this one

Error reports from a browser or phone are a different case, so no client SDK is added now. A later slice needs:

- **Legal basis and consent.** Reports from a person's device are processed on our own host (GlitchTip), not by a
  third party, but they are still processing of device data: check them against the cookie notice and the privacy
  text (identity-service legal texts, V08), decide whether they need consent (the cookie banner, `cookies.consent_banner`)
  or fall under legitimate interest with an opt-out, and update both texts before the first report is sent.
- **Source maps** uploaded to GlitchTip at build time (Expo web export and native bundles), never served publicly.
- **The same scrubbing** before sending (the patterns JSON is data and can be bundled; the app has its own copy of the
  rules only through a generator, never by hand), no breadcrumbs with URLs (routes carry case and document ids), no
  user object, no screenshots or session replay.
- A public ingest path for the browser (`errors.taxfiller.localhost` is behind the admin allow list today): its own
  Ingress for `/api/<project>/store/` and `/envelope/` only, with a rate limit.

## Follow-up items

- **OP01b, app:** the decision above (consent check first), then `@sentry/react-native` or a sender like the BFF's.
- **OP01c, Kotlin services: done** (see "Decision update (OP01c)" below). What remains of it:
  - the owner step: create the project (one for all Kotlin services, `deploy/platform/glitchtip/README.md`), put the DSN
    into the services' Secret, set `ERROR_TRACKING_DSN` and `ERROR_TRACKING_ENVIRONMENT` through
    `scripts/k8s-gen-overlays.mjs` (with the keys in each service's `config.schema.yaml`; tax-engine and billing-service
    declare them already), admit the service pods in GlitchTip's NetworkPolicy, turn `ops.error_reporting` on;
  - NATS consumers: libs/messaging (`ConsumerRunner`, `DurableConsumer`) catches a failing handler itself and is no
    Spring code; a reporter hook there is a separate slice;
  - audit-service and submission-service have no flag client (libs/flags), so they never report until they get one;
  - errors outside Spring MVC's handler (a servlet filter, Spring Security's own chain in identity-service, its
    authorization-server endpoints) reach Spring Boot's `/error` page, not the shared problem handler, and are not
    reported.
- **OP01d, document-service: done.** Not `sentry-sdk` as first planned: for the reasons of point 3 it has an own sender
  too (`services/document-service/src/docscan/errortracking`, stdlib only, no new dependency), with the BFF's variable
  names, the flag `ops.error_reporting`, the same patterns (a shipped copy that a test compares) and the same own rules
  plus document file names and paths. Hooks: the API's catch-all 500 handler and the worker's job handlers. Owner step as
  for the Kotlin services: `ERROR_TRACKING_DSN` in the Secret and the Deployments (API and `document-worker-*`), the pods
  admitted in GlitchTip's NetworkPolicy, the flag on. Details: document-service README, "Error reports to GlitchTip".
- Alerts from GlitchTip (needs a mail account or chat bot, same gap as Alertmanager and Uptime Kuma).

## Consequences

- Nothing changes until the owner installs GlitchTip, creates a project, puts the DSN into the BFF's Secret, sets
  `errorTracking: true` for the environment in `scripts/k8s-gen-overlays.mjs` and turns the flag on.
- Messages lose detail by design (`[name]`, `[number]`, `[text]`); the stack, route and error class remain, which is
  what grouping needs. A report that cannot be scrubbed is lost rather than sent.
- One more stateful platform piece (about 350 Mi requested, 3 Gi of volumes).

## Alternatives considered

- **Sentry SaaS or another hosted tracker:** the data would leave our machine; rejected.
- **Self-hosted Sentry:** a dozen containers (Kafka, ClickHouse, Snuba, Relay), several GB of memory; too heavy for one VM.
- **`@sentry/node` with everything turned off:** possible, but the guarantee would rest on many defaults staying off
  across upgrades, and it would bring a second OpenTelemetry setup; see point 3.
- **Only logs (Loki):** no grouping or stack view; error reports add little cost once the scrubbing exists.

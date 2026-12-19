# ADR 0005: Error tracking with a self-hosted GlitchTip, scrubbed at the source

- **Status:** Accepted. Built: platform manifests, BFF, Kotlin services (OP01c, incl. NATS consumers and the flag client of audit- and submission-service), document-service (OP01d), the app (OP01b) and the generator wiring for all of them. Nothing is installed or applied; what remains is owner work (see "Owner steps")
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

## Decision update (OP01b): the app has an own sender too, directly to GlitchTip with a public DSN

Built in `apps/client/src/features/errorReporting` (README section in apps/client/SKILL.md, "Error reports"). No SDK (bundle size, and the reasons of point 3: no breadcrumbs, no request data). The app sends straight to the store endpoint of its public DSN (`EXPO_PUBLIC_ERROR_TRACKING_DSN`, optional `EXPO_PUBLIC_ERROR_TRACKING_ENVIRONMENT`); there is no BFF tunnel route. A DSN with a password (a secret one) is refused. Off without a DSN. **The flag `ops.error_reporting` is `client: false`, so the app cannot read it: configuration alone switches it on** (the owner decides by setting the DSN at build time). **Consent, assumed until the legal texts say otherwise: a report needs the person's `analytics` cookie consent** (`isAllowed('analytics')`; no purpose for diagnostics exists yet and the cookie notice does not mention error reports, so nothing says they are strictly necessary). On phones there is no consent record (`applicablePurposes(false)` is empty), so phones send nothing until a native purpose and its text exist. Captured: render errors of the app's boundary, `error` and `unhandledrejection` on the web, React Native's global error handler on phones (which also catches the unhandled rejections it surfaces); never an `ApiError`, a failed or aborted request. The event holds only `event_id`, `timestamp`, `platform` (`javascript`), `level`, `environment`, `release` (app version), tags `platform`, `kind` and the route TEMPLATE, the error class and scrubbed message and frames with the base name of the bundle file; at most 10 a minute, 2 s timeout, no retry. The scrubber's patterns are generated from the log patterns (`apps/client/scripts/error-patterns-gen.mjs`; a test compares them with the JSON). Still open: source maps, the public ingest path (below), the legal texts.

## What the app slice had to settle (kept from the plan)

Error reports from a browser or phone are a different case; the list below was the plan and is settled as above except where it says open:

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

- **OP01b, app: built** (own sender, see "Decision update (OP01b)"). What remains is in "Owner steps" below (public ingest Ingress, source maps, consent purpose and texts, DSN in the build).
- **OP01c, Kotlin services: done** (see "Decision update (OP01c)" below). What remains of it:
  - the deployment side is written for every Kotlin service that is deployed: the generator derives them (every
    service in its deployment list whose build depends on libs/web, through `scripts/ci-affected.mjs`; no hand list). With
    `errorTracking: true` for an environment each gets `ERROR_TRACKING_DSN` (optional Secret key
    `KOTLIN_ERROR_TRACKING_DSN`, the one project for the Kotlin services), `ERROR_TRACKING_ENVIRONMENT`, the pod label
    `taxfiller.io/error-reports` (what GlitchTip's NetworkPolicy admits) and, where its flag client is switched by a
    variable (the `*_FLAGS_ENABLED` key of its `config.schema.yaml`), that variable set to `ops.error_reporting` plus
    `TAXFILLER_ENVIRONMENT`. The generator keeps the flags the base ConfigMap already lists in that variable and appends
    `ops.error_reporting` (`errorFlagsValue`); flags an environment sets in its own generator patch must be added there
    too (none does for a Kotlin service today). audit-service and admin-service are not in the apps kustomization yet; they get
    the wiring when they are added to the generator's deployment list. The `config.schema.yaml` of all services declare
    `ERROR_TRACKING_DSN` and `ERROR_TRACKING_ENVIRONMENT` except identity-service's (see "Owner steps"). notification-service's
    egress policy allows GlitchTip; the other Kotlin pods have open egress;
  - NATS consumers: **done.** libs/messaging has no dependency on libs/web, so it defines the port
    `DeliveryFailureReporter` (`DeliveryFailures.kt`) and libs/web's `DeliveryFailureAutoConfiguration` wires the
    reporter to it when a DSN is set. `DurableConsumer` (so `ConsumerRunner`) reports once per delivery whose handler
    threw, `OutboxRelay` (and filing-service's own copy of it) once per failed publish or failed pass. Context: kind
    `consumer`, extras `source`, `name` (durable), `subject` (event type), `attempt`; never payload, headers or ids.
    Not reported: handled messages, duplicates, connect and rebind retries (the broker being away is the platform
    alerts' job, not an error report). A handler that throws on purpose to get a redelivery is reported like any
    other throw;
  - audit-service and submission-service had no flag client (libs/flags), so they never reported: **done**, both now
    have `config/FlagConfig.kt` (the configured snapshot as in filing-service, variables `AUDIT_FLAGS_ENABLED` and
    `SUBMISSION_FLAGS_ENABLED`, `TAXFILLER_ENVIRONMENT`) and the generator sets them (above). admin-service has its own
    flag client (HelpSupportConfig; it needs no variable) and api-gateway is Kong (no code);
  - errors outside Spring MVC's handler (a servlet filter, Spring Security's own chain in identity-service, its
    authorization-server endpoints) reach Spring Boot's `/error` page, not the shared problem handler, and are not
    reported.
- **OP01d, document-service: done.** Not `sentry-sdk` as first planned: for the reasons of point 3 it has an own sender
  too (`services/document-service/src/docscan/errortracking`, stdlib only, no new dependency), with the BFF's variable
  names, the flag `ops.error_reporting`, the same patterns (a shipped copy that a test compares) and the same own rules
  plus document file names and paths. Hooks: the API's catch-all 500 handler and the worker's job handlers. Owner step as
  for the Kotlin services: own GlitchTip project `document-service`, its DSN in the optional Secret key
  `DOCUMENT_ERROR_TRACKING_DSN`, `errorTracking: true` for the environment (the generator then sets `ERROR_TRACKING_DSN` and
  `ERROR_TRACKING_ENVIRONMENT` on the API and `document-worker-*` Deployments), the flag on. The deployment side is written
  (generator, GlitchTip's NetworkPolicy admits the pods, the workers' egress policy allows GlitchTip, `config.schema.yaml`);
  nothing is applied to a cluster. Details: document-service README, "Error reports to GlitchTip".
- Alerts from GlitchTip (needs a mail account or chat bot, same gap as Alertmanager and Uptime Kuma).

## Owner steps (nothing below is done; none of it is applied to a cluster)

1. Install GlitchTip (`pnpm vm vm-k8s-glitchtip.sh`, runbook 6.7).
2. Create the projects and take their DSNs with the host replaced by the in-cluster Service: `bff` (Node),
   `services` (Java, all Kotlin services), `document-service` (Python), and one for the app (JavaScript).
3. Put the DSNs into the optional keys of the Secret `app-credentials` (`BFF_ERROR_TRACKING_DSN`,
   `KOTLIN_ERROR_TRACKING_DSN`, `DOCUMENT_ERROR_TRACKING_DSN`); the app's public DSN goes into the build
   (`EXPO_PUBLIC_ERROR_TRACKING_DSN`).
4. Run `pnpm k8s:render:error-tracking` (builds all environments with it forced on in a temporary folder, validates them with
   kubeconform and asserts on the built manifests; nothing is applied), then set `errorTracking: true` per environment in `scripts/k8s-gen-overlays.mjs`, run `pnpm k8s:gen`, and turn
   `ops.error_reporting` on in the admin panel (BFF, document-service; the Kotlin services read it from their
   `*_FLAGS_ENABLED` variable, which the generator sets). GlitchTip's NetworkPolicy and notification-service's egress
   policy already admit the pods (label `taxfiller.io/error-reports`).
5. Declare `ERROR_TRACKING_DSN` and `ERROR_TRACKING_ENVIRONMENT` in `services/identity-service/config.schema.yaml` (copy
   the keys of billing-service; left out because another change was editing that file), and when audit-service or
   admin-service is deployed, add it to the generator's deployment list (the rest is derived).
6. The app: a public ingest path (own Ingress for `/api/<project>/store/` and `/envelope/` only, with CORS and a rate
   limit; the admin host is behind the allow list), source maps uploaded at build time and never served publicly, a
   diagnostics consent purpose (today the `analytics` cookie consent is assumed; phones send nothing without a native
   purpose), and the notice texts (cookie notice and privacy text) that mention error reports.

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

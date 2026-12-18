# ADR 0005: Error tracking with a self-hosted GlitchTip, scrubbed at the source

- **Status:** Accepted (first slice: platform and BFF; app, Kotlin services and document-service follow)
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
- **OP01c, Kotlin services:** a shared `libs/` module (Sentry Java SDK with `sendDefaultPii=false`, no request data,
  a `BeforeSendCallback` with the same patterns, read from the same JSON), wired through the flag client; each service
  gets it through its config, one DSN per service project.
- **OP01d, document-service:** Python `sentry-sdk` with `send_default_pii=False`, `include_local_variables=False`,
  no integrations that capture requests or logs as breadcrumbs, and a `before_send` with the same patterns.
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

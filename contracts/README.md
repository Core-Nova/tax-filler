# Contracts

Public shapes shared between the client, the BFF and the services: the HTTP API of each service, the
client-facing API of the BFF, and the events on NATS.

| Contract | What it covers | Describes |
| --- | --- | --- |
| [questions](questions/README.md) | The interview question format served by tax-engine rule packs | prose |
| [computation](computation/README.md) | How tax-engine computes the result, form rows and the missing list (H13–H24) | prose |
| [documents](documents/README.md) | The documents page end to end: needed documents, scanning, confirmation | prose |
| [permissions](permissions/README.md) | Permission catalogue: permissions, role and relationship bundles, service sets, deny reasons; generated into Kotlin, TypeScript and Python (`pnpm authz:check`); shared decision test vectors (`vectors.yaml`); shared decision-record examples (`decision-records.yaml`, PV08); the [endpoint matrix](permissions/endpoints.md) (operation → permission, generated) | built (every Kotlin service decides with it; matrix checked in `pnpm contracts:check`) |
| [events/notify.md](events/notify.md) | The `notify.email.requested` command | prose |
| [events/usage.md](events/usage.md) | Usage events and counters for the admin panel | prose |
| [events/audit.md](events/audit.md) | `audit.decision.v1`: one record per access decision (PV08), sampling, transport per service, fail-closed rule, metrics | built (Kotlin services and document-service publish it; no consumer yet) |
| [events/export.md](events/export.md) | "Download my data" (M14): the BFF fan-out to `GET /v1/users/me/export` of five services, the file, limits, failure rules | prose |
| [events/versions.yaml](events/versions.yaml) | Payload schema version of every subject (PV15): publishers stamp `schemaVersion`, a breaking change raises it and ships an upcaster, consumers read tolerantly (each has a test that feeds it a newer `schemaVersion` with an unknown field, PV15b); `pnpm contracts:check` compares it with `asyncapi/events.yaml` (`x-schema-version`) | built (libs/messaging, docscan.events) |
| [openapi/bff.yaml](openapi/bff.yaml) | Client-facing API of `apps/bff`: `/api/v1`, `/api/v1/flags`, `/api/admin/*` | built (from the code) |
| [openapi/identity.yaml](openapi/identity.yaml) | identity-service: registration, `/users/me`, second factor, admin accounts, sign-in steps; standard OIDC endpoints listed | built (from the code) |
| [openapi/tax-engine.yaml](openapi/tax-engine.yaml) | tax-engine: interview, validation, required documents, rule pack | built (from the code) |
| [openapi/filing.yaml](openapi/filing.yaml) | filing-service: cases, answers, documents, proposals | built (from the code) |
| [openapi/document.yaml](openapi/document.yaml) | document-service: upload, scan, pages | built (checked against the code) |
| [openapi/submission.yaml](openapi/submission.yaml) | submission-service: prepare a return and download the PDF | **design only**, the service is not built |
| [openapi/audit.yaml](openapi/audit.yaml) | audit-service: "who saw my data" (`/v1/audit/me`) and the hash-chain check (PV09) | built (from the code) |
| [openapi/bff-firm.yaml](openapi/bff-firm.yaml) | Client-facing API of `apps/bff` for the firm workspace (`/api/firm/v1`: screen routes, SSE, record routes) and the client portal (`/api/portal/v1`) | **design only** (AX01) |
| [openapi/practice.yaml](openapi/practice.yaml) | practice-service: client groups, entities, contacts, facts, assignments, services, engagements, proposals, powers of attorney, KEP register, intake forms, portal access | slice A built (AX06: clients, entities, contacts, facts, assignments; checked against the code), the rest design (AX01) |
| [openapi/work.yaml](openapi/work.yaml) | work-service: jobs, tasks, checklists, deadlines, document requests, meetings, NRA letters, client approvals, time and timesheets, capacity, automations | slice A built (AX07: jobs, tasks, checklists; checked against the code), the rest design (AX01) |
| [openapi/conversation.yaml](openapi/conversation.yaml) | conversation-service: mailboxes, inbound mail, triage, threads, client chat, firm e-mail, comments and mentions, templates | slice A built (AX08: mailboxes, the inbound webhook, triage items; checked against the code), the rest design (AX01) |
| [openapi/compliance.yaml](openapi/compliance.yaml) | compliance-service: AML (ЗМИП) files, risk rating, partner approval, re-review, training log | slice A built (AX09: AML files with answers, checks, owners, documents and moves; checked against the code), the training log design (AX01) |
| [openapi/billing.yaml](openapi/billing.yaml) | billing-service, firm invoicing: invoices with lines and VAT, numbering per firm, issue, credit notes, extra work and write-offs; payments, reminders, the portal's invoices and checkout, the payment webhook, billing settings, client slots per workspace and season (AC08) | built (AX10 slices A and B; checked against the code) |
| [openapi/notification.yaml](openapi/notification.yaml) | notification-service: the caller's notification preferences, push devices and in-app inbox (AX11), the M14 export, the dev template preview | built (AX11; not yet compared with the controllers by `pnpm contracts:check`, see notification-service README) |
| [openapi/insights.yaml](openapi/insights.yaml) | insights-service: Today counts, reports, planner, search (read only, event-fed) | slice A built (AX12: Today); reports, planner, search design |
| [asyncapi/events.yaml](asyncapi/events.yaml) | Every event and command on NATS, with publishers and consumers (AsyncAPI 3.0) | built (from the code) |
| [service-calls.yaml](service-calls.yaml) | Every HTTP hop between services inside the cluster: caller, target, route, the token it carries and the check the target makes; the source of the app namespace's NetworkPolicies (P06) | built (checked against the code in `pnpm contracts:check`, policies by `pnpm k8s:gen`) |

The firm-workspace files (AX01) share one record shape: a `RecordEnvelope` (`id`, `type`, `version`, `firmId`, `data`,
`status`, `actions`, `lock`, `links`), edits as JSON Merge Patch with `If-Match`, status changes through
`POST /{records}/{id}/transitions`, and 409 `record_changed`, `record_locked`, `transition_not_allowed`,
`delete_not_allowed`. Their permissions are the catalogue's firm and portal keys ([permissions](permissions/README.md#firms)).

Every service and the BFF answer `GET /version` without a token (`{service, version, commit, builtAt}`, PV22): it is in
each OpenAPI file above; the BFF adds `GET /api/admin/system/versions` for the admin System page.

admin-service's own HTTP API is [openapi/admin.yaml](openapi/admin.yaml) (TP04j; its flag and usage endpoints as the BFF passes them on are `/api/admin/flags*`, `/api/admin/usage*` in `bff.yaml`) and `events/usage.md` describes its counters.
notification-service's HTTP side is [openapi/notification.yaml](openapi/notification.yaml) (AX11); its catalogue of event keys for `notify.requested` is `services/notification-service/catalogue/notifications.yaml`.

## Service-to-service calls (P06)

No route trusts the cluster network. [service-calls.yaml](service-calls.yaml) lists every hop; each carries a token the
target verifies (issuer, signature, expiry, `aud`) and checks:

- **service**: the caller's own client-credentials token from identity-service, one scope per client. identity sets `aud`
  to the one service the scope is for (libs/security `Scopes.SERVICE_AUDIENCES`: `flags:read` admin-service,
  `contact-points:read` identity-service, `deadlines:read` tax-engine), so the token is refused everywhere else. The
  target's endpoint declares `@ServiceCall(scope = ...)` (libs/web enforces: client token, own audience, scope; 403
  `service_token_required`, `service_audience_mismatch`, `service_scope_required`). Callers cache the token until 30 s
  before it expires (libs/security `ClientCredentialsTokens`; the BFF's `ServiceTokenSource`).
- **user**: the person's token (aud `taxfiller-api`) forwarded; the target decides on `sub` with `@Requires` or
  `@DecidedInService`, or serves rule pack data (`@NoPermission`, marked `data: rule-pack`).
- **keys** (JWKS), **client-secret** (the token endpoint) and **edge** (ingress-nginx, Kong; webhooks are signed).

A client token on an endpoint that declares neither `@ServiceCall` nor a catalogue permission is refused (403
`service_route_required`). The NetworkPolicies of the app namespace are generated from the same map
(`deploy/k8s/base/apps/policies/service-calls.yaml`): deny all ingress, then exactly these hops. NATS has one user per
service (P06a) whose permissions are generated from the operations of `asyncapi/events.yaml` and its `x-nats` block
(streams, groups of services behind one operation id, `x-consumer: ordered|core` for a receive without a durable): see
[deploy/README.md](../deploy/README.md#nats-users-p06a). A new publish or consumer needs its operation here first, then
`pnpm k8s:gen`; without it the service's NATS user is refused.

Index of every document: [docs/README.md](../docs/README.md).

## How code relates to these files

Be clear about what exists today:

- **The YAML files are written by hand, from the code.** No contract is generated from code, and no
  server-side DTO is generated from a contract: Kotlin data classes, zod schemas in the BFF and pydantic
  models in document-service are written by hand to match.
- **TypeScript types are generated from every OpenAPI file** ([packages/api-types](../packages/api-types/README.md),
  AX02; `pnpm --filter @taxfiller/api-types check` is part of `pnpm lint`). The client, the admin app and the
  BFF use them, so for the TypeScript side a shape change in a contract fails `tsc` where the code no longer
  fits it.
- **Kotlin clients of the service-to-service hops are generated (F02).** For every hop of
  [service-calls.yaml](service-calls.yaml) a Kotlin service makes with a token, [libs/contract-clients](../libs/contract-clients/README.md)
  holds the request and response data classes and one interface per operation (`pnpm contracts:clients`;
  `pnpm contracts:check` fails on drift and on a hop whose route is not in its target's contract). filing-service's
  tax-engine clients use them; the other hand-written clients move over one by one (the library's README).
- **Kotlin server stubs are generated too (C17).** For every contract of a Kotlin service,
  [libs/contract-servers](../libs/contract-servers/README.md) holds one `<OperationId>Endpoint` interface per operation
  with its Spring Web mapping and the contract's data classes (the clients' own where they have them;
  `pnpm contracts:servers`). `pnpm contracts:check` fails on drift and when a controller that implements an endpoint
  declares another route. tax-engine's `PackController` and `PackUiController` are the pilot; why and what is left:
  [ADR 0004](../docs/adr/0004-generated-server-stubs.md).
- **What each service serves is compared with its file (AX03).** A `ServedContractTest` in filing, identity,
  submission, tax-engine and audit (springdoc, on the test classpath only, so no environment serves it) and
  `tests/test_served_contract.py` in document-service (FastAPI's own document) compare the operations (method and
  path), query parameter names, whether a request body is taken, and the top-level property names of the JSON
  request and the first 2xx JSON response (`libs/testing` `ServedContract`). Free-form objects, nested shapes,
  headers and status codes are not compared. What springdoc cannot see is listed with its reason in the test (the
  Spring Authorization Server endpoints, form fields, `@JsonUnwrapped`). The test runs in the service's `check`,
  and CI reruns it when the contract file alone changes. The firm-workspace files (AX01) are design only until
  their services exist; each new service adds the same test.
- **Access is checked too.** `pnpm contracts:check`
  (part of `pnpm lint`) fails when an operation's `x-permission` differs from what the Kotlin controller
  declares, or when a controller endpoint is missing from the contract (filing, identity, submission,
  tax-engine; see [permissions](permissions/README.md#endpoint-matrix)).
- **Some tests do check shapes**, but against hand-written expectations, not against these files:
  `apps/client/test/rulepack-contract.test.ts` (rule pack against what the client renders),
  `services/tax-engine/.../DocumentsTest.kt` (required documents "in the contract shape"), the usage event
  tests in identity-service and filing-service, and the notification end-to-end test. They are the
  contract tests; they pin the behaviour the files describe.
- **When code and a contract differ, the code is right** and the contract has a bug: fix the file in the
  same change. Where the files record a difference from a design document, they say so.
- **Change rule.** A change to a route, a DTO, an error `code`, a header or an event payload updates its
  contract file in the same commit, and `pnpm contracts:lint` passes. Changes are additive within a version
  (old mobile app versions live for months).

The BFF (Fastify) is not compared this way: its routes are not described by a schema it serves. Its types come
from bff.yaml instead (packages/api-types), so what it sends fails `tsc` when it no longer fits the contract.

## Conventions the files follow

- **Errors**: `application/problem+json` (RFC 9457) with `type`, `title`, `status`, a stable machine-readable
  `code`, optional `detail`, `requestId` and `errors` (`field`, `code`). Clients map `code` to text. From
  `libs/web` (`Problem.kt`), mirrored by document-service (`problems.py`) and the BFF (`routes/problem.ts`).
  One exception: identity-service answers a missing or invalid bearer token with Spring Security's plain 401.
  Every checked operation may also answer **503 `audit_unavailable`** (`AuditUnavailable` in each file): the record of
  a staff member's or a delegate's access decision could not be written, so the request was refused rather than run
  unaudited ([events/audit.md](events/audit.md)). It is not a deny reason; the client asks to try again shortly.
- **Services**: bearer JWT from identity-service (RS256, audience `taxfiller-api`). Authorize on the token
  `sub`, audit on `act.sub`. Each operation names what it needs in `x-permission`: catalogue keys from
  [permissions/catalogue.yaml](permissions/catalogue.yaml) (a list means all of them), or `none` with a short
  `x-permission-reason` (public, anonymous, no user data); `x-permission-note` may add a condition (such as
  `?reveal=egn` needing `case.personal.reveal`). `pnpm contracts:check` enforces it, compares it with the Kotlin
  controllers and keeps the [endpoint matrix](permissions/endpoints.md) current. Someone who may not see a record
  gets 404, not 403; any other permission refusal is 403 with a deny reason as `code` (`DenyReason` in each file,
  equal to the catalogue's `denyReasons`; response `Forbidden`).
- **BFF**: cookie session (`__Host-` prefix behind TLS) plus the `X-CSRF-Token` header on changing
  requests; bearer tokens for the mobile app. The admin API has its own cookie and origin.
- **Jurisdiction (CY01)**: a return belongs to a country (`Country`, ISO 3166-1 alpha-2) and is pinned to a `Jurisdiction`
  `{country, taxYear, packVersion, currency, languages}` (the rule pack's header, `rulepacks/<country>/<year>/pack.yaml`).
  Both are optional while Bulgaria is the only country: absent means BG. They are in bff.yaml and filing.yaml (`Case`,
  `CreateCaseRequest`), submission.yaml (`Preparation`), document.yaml (`country` on `Document` and `CreateDocument`) and
  events.yaml (`country`, `packVersion` on `CaseEvent` and `DocumentBase`, additive, schema version unchanged). The
  contract comes first: the services serve them from CY09 (cases), CY14 (documents), and the served-contract tests
  tolerate only "in the contract but not served" for these names until then. Errors: `jurisdiction_not_supported` (no
  pack for that country and year, like `tax_year_not_supported`) and `jurisdiction_not_open` (reserved until the pack
  registry, CY07, where it becomes a deny reason with the `jurisdictionOpen` condition).
- **Concurrency**: the case `version` in the body, sent back in `If-Match`; a stale value is 409
  `case_changed` (not 412, and there is no `ETag` header).
- **Idempotency**: no HTTP service reads `Idempotency-Key` today (the BFF SKILL says it should; the code does
  not). Events carry a message id (`Nats-Msg-Id`) for de-duplication. `submission.yaml` plans the header.

## Versioning (PV14)

- **Prefix.** Every internal service answers under `/v1`. One place does it: `ApiVersionConfigurer` in
  [libs/web](../libs/web/README.md) puts the prefix in front of every `@RestController` (property
  `taxfiller.web.api-prefix`, default `/v1`); controllers carry no prefix of their own. document-service
  (FastAPI) mounts its routers with `API_PREFIX = "/v1"` (`docscan/api/app.py`). Public paths, security matchers,
  clients (`apps/bff/src/clients`, `HttpFilingClient`, `SnapshotSource`, `packages/flags`) and the contracts name the
  full path. `scripts/kotlin-endpoints.mjs` adds the prefix when it reads controllers, so `pnpm contracts:check`
  compares the contract with what is served.
- **BFF.** The public API stays `/api/v1/...` (the client and the admin app already use it; `servers` in `bff.yaml` is
  the host only). The admin panel's own API, `/api/admin/*`, is not versioned: it has one consumer shipped together with
  the BFF.
- **Not prefixed** (the `@Unversioned` annotation in libs/web, or not a controller of ours):
  `/actuator/**` and document-service `/health/*`; `/version`; `/.well-known/**`; the OAuth and OpenID endpoints of
  Spring Authorization Server (`/oauth2/**`, `/userinfo`, `/connect/**`); the sign-in pages browsers open directly
  (`/login`, `/login/otp/**`, `/logout`, `/assets/**`, `/error`); and `/dev/templates` (notification-service, dev and
  local profiles only). Edge routing (Kong, ingress) names only these and `/api`, so it did not change.
- **Version number.** `info.version` in every OpenAPI file is semantic (`MAJOR.MINOR.PATCH`): additive changes raise the
  minor, fixes the patch, a breaking change needs a new path prefix (`/v2`) and the major. `1.0.0` is the `/v1` prefix
  as introduced; `submission.yaml` is `1.0.0-draft` until the service exists.
- **Breaking changes.** `pnpm contracts:diff` runs [oasdiff](https://github.com/oasdiff/oasdiff) (a local binary, else the
  image `tufin/oasdiff` through Docker, in the VM on Windows) against each file at the latest `v*` tag and fails on
  breaking changes (`oasdiff breaking --fail-on ERR`). `pnpm contracts:diff <ref>` compares with another tag or commit.
  Without a tag or without oasdiff/Docker it prints why and passes; the `contracts` CI job runs it with all tags fetched.
  The first release tag should be cut after the `/v1` move, since moving every path is a breaking change by itself.
- **Deprecation.** An endpoint that is going away says so in its answers: `Deprecation: @<unix seconds>` (RFC 9745),
  `Sunset: <HTTP date>` (RFC 8594) and `Link: <successor>; rel="successor-version"`. Kotlin: `@DeprecatedEndpoint(since,
  sunset, successor)` on a method or controller (libs/web); BFF: `deprecated({since, sunset, successor})` as an
  `onRequest` hook (`apps/bff/src/routes/deprecation.ts`). Mark the operation `deprecated: true` in the contract in the
  same change and keep it for at least one release cycle of the mobile app (months).

## GraphQL (GQ05)

[graphql/](graphql/schema.graphql) holds the SDL of the BFF's read-only pilot (ADR 0003), the operations the client may
send (`operations/`), the generated allow list (`persisted-operations.json`) and `fields.yaml`, which names the REST
route behind every root field. `pnpm contracts:check` (so `pnpm lint`) runs `scripts/graphql-contract.mjs`:

- **Breaking changes**: the schema is compared with the one at the latest release tag `v*` (the base of
  `pnpm contracts:diff`) using graphql-js `findBreakingChanges`; a removed field or type, a changed type or a new
  required argument fails. With no tag it prints why and passes. `node scripts/graphql-contract.mjs <ref>` compares
  with another tag or commit.
- **Operations**: every file in `operations/` is one query named as the file and validates against the schema.
- **Persisted operations**: `pnpm --filter @taxfiller/bff graphql:gen --check` must pass (run `graphql:gen` after changing
  the schema or an operation).
- **Field map**: every root field has an entry in `fields.yaml` and every route it names exists in a contract.
  [permissions/endpoints.md](permissions/endpoints.md) then lists each operation with the fields it reads, the route
  behind them and that route's permission, so the matrix shows what a GraphQL call can reach.

## Lint

```
pnpm contracts:lint
```

runs:

- `redocly lint` (`@redocly/cli`, a root devDependency, so it works offline) on `contracts/openapi/*.yaml` with [redocly.yaml](redocly.yaml): the
  recommended rules, minus three relaxations that each have their reason written in that file;
- `asyncapi validate` (`@asyncapi/cli@2`, still fetched with `pnpm dlx`) on `asyncapi/events.yaml`. It prints one informational hint
  (a newer AsyncAPI version exists); that is not an error.

The first run downloads the AsyncAPI tool into the pnpm store (free disk fell by roughly 2 GB when this was first run on the
development machine; check free space on drive C first). pnpm may print a warning that
its dependency check failed when dev servers hold `node_modules`; the lint does not use `node_modules`.

## API documentation portal (OP09)

```
pnpm docs:api
```

builds `build/api-docs/` (git-ignored; open `index.html`): one self-contained Redoc page per `openapi/*.yaml`
(`redocly build-docs`, run in parallel), an `events.html` table of the channels in `asyncapi/events.yaml`
(key, subject, first paragraph, messages) and an index. A contract that says it is a design (`x-design-only: true`, or
"design contract", "design only" or "not built yet" in the first 600 characters of its description) gets a
"design only, not served" badge on the index; today that is `submission.yaml`. New contracts are picked up by name.

Offline: Redocly links the Redoc script from its CDN; the script copies the same version from `node_modules`
into `assets/` and points the pages there. The pages make no requests. What is left in the output is the
"API docs by Redocly" link (only a link) and the `example.com` addresses of the contracts' own examples.

**Internal only.** The contracts describe admin and internal routes (admin, audit, service calls). Do not publish
the folder or serve it from a public host. No contract carries an `x-internal` marker yet, so there is no `--public`
mode; follow-up: mark internal operations or files, then let the script leave them out.

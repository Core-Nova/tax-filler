# bff

Backend-for-frontend (TypeScript, Fastify, zod, Redis sessions): the only API the client calls. It signs
users in through identity-service, keeps the web session in a cookie plus Redis, and forwards calls to
filing-service and document-service. Port 8080. Contract and rules: [SKILL.md](SKILL.md).

## Run on macOS, Linux or Windows

Port **8080**. Needs Node 22 and pnpm, `pnpm install` at the root, and `pnpm infra:up` (Redis for sessions). It calls
identity-service (:8081) and the other services on their local ports; a service that is not running only breaks the
screens that need it.

| Goal                                | Command                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Run it with everything else (way A) | `pnpm dev:stack` from the root, or `pnpm dev:stack -- --only identity,bff`                                               |
| Run it alone                        | `pnpm --filter @taxfiller/bff dev` (reloads on change)                                                                   |
| Tests and type check                | `pnpm --filter @taxfiller/bff test` and `pnpm --filter @taxfiller/bff typecheck`                                         |
| Container image (way B)             | `docker build -f apps/bff/Dockerfile -t taxfiller/bff:dev .` from the root; on Windows `pnpm vm docker-build-all.sh bff` |
| Kubernetes (way C)                  | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                     |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## Run, test

```bash
pnpm --filter @taxfiller/bff dev          # tsx watch src/server.ts
pnpm --filter @taxfiller/bff start        # tsx src/server.ts
pnpm --filter @taxfiller/bff test         # vitest run
pnpm --filter @taxfiller/bff typecheck    # tsc --noEmit
pnpm --filter @taxfiller/bff depcruise    # layer rules: routes -> services -> clients, no cycles (CI too)
```

Test kinds: unit tests with fake services (`test/*.test.ts`), real sockets (`test/integration/`), the BFF's own answers
against `bff.yaml` and `bff-firm.yaml` (`test/contract/*Contract.test.ts`), and the consumer contract tests of the BFF's
calls to each service against that service's contract file (`test/contract/consumer/`, no running service; see SKILL.md,
"Tests").

Needs `pnpm infra:up` (Redis) and identity-service on :8081. Image: `apps/bff/Dockerfile`
(build context is the repository root).

## Configuration

Environment variables, parsed with zod in `src/config.ts` (defaults are for local development):

| Variable                                                                                                             | Default                                                    | Meaning                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`, `HOST`                                                                                                       | `8080`, `0.0.0.0`                                          | Listen address                                                                                                                                                               |
| `IDENTITY_ISSUER`                                                                                                    | `http://localhost:8081`                                    | Token issuer as seen by the browser                                                                                                                                          |
| `IDENTITY_INTERNAL_URL`                                                                                              | `http://localhost:8081`                                    | Where this process reaches identity-service                                                                                                                                  |
| `CLIENT_ID`, `CLIENT_SECRET`                                                                                         | `taxfiller-bff`, dev secret                                | OIDC client of the BFF                                                                                                                                                       |
| `PUBLIC_URL`, `APP_URL`                                                                                              | `:8080`, `:8082`                                           | Own public address, web app address                                                                                                                                          |
| `FILING_URL`, `DOCUMENT_URL`                                                                                         | `:8084`, `:8085`                                           | Upstream services                                                                                                                                                            |
| `SUBMISSION_URL`                                                                                                     | `http://localhost:8089`                                    | submission-service: prepared returns and their PDF                                                                                                                           |
| `ADMIN_URL`                                                                                                          | `http://localhost:8087`                                    | admin-service, the feature flag snapshot                                                                                                                                     |
| `PRACTICE_URL`, `WORK_URL`, `CONVERSATION_URL`                                                                       | `:8091`, `:8092`, `:8093`                                  | Firm services behind `/api/firm/v1` (records and composed screens, AX13)                                                                                                     |
| `COMPLIANCE_URL`, `INSIGHTS_URL`, `BILLING_URL`                                                                      | `:8094`, `:8095`, `:8096`                                  | Firm services behind `/api/firm/v1` (insights: today, planner, reports, search)                                                                                              |
| `ACCOUNTING_URL`                                                                                                     | `http://localhost:8097`                                    | accounting-service: accounting profiles, VAT months (TX15) and company tax years (TX19); the layout and the dates come from `TAX_ENGINE_URL`                                 |
| `VAT_IMPORT_RATE_LIMIT`, `VAT_IMPORT_RATE_WINDOW_SECONDS`                                                            | `30`, `600`                                                | Ledger files of another program read per member and window, previews and imports together (429 `rate_limited`)                                                               |
| `FIRM_SCREEN_TIMEOUT_MS`                                                                                             | `2000`                                                     | Deadline of each call of a composed firm screen; a slower part is listed in `partial`                                                                                        |
| `PAYMENT_ACTION_HOSTS`                                                                                               | empty                                                      | OP14: hosts a payment's customer step (`actionUrl`) may be on; empty drops the address (status still shown); https only, http on localhost when `FLAGS_ENVIRONMENT` is `dev` |
| `NATS_URL`                                                                                                           | `nats://localhost:4222`                                    | JetStream: firm event stream (SSE) and the portal access projection; empty turns both off                                                                                    |
| `NATS_USER`                                                                                                          | empty                                                      | P06a: the BFF's NATS user (`bff`); reply inbox `_INBOX.bff`; empty: anonymous (compose only)                                                                                 |
| `NATS_PASSWORD`                                                                                                      | empty                                                      | its password (Secret `nats-credentials`, key `NATS_PASSWORD_BFF`)                                                                                                            |
| `FIRM_EVENT_ACCESS_TTL_SECONDS`                                                                                      | `60`                                                       | How long a member's "may see this client" answer is kept for the event stream                                                                                                |
| `FLAGS_CLIENT_ID`, `FLAGS_CLIENT_SECRET`                                                                             | `taxfiller-bff-service`, dev secret                        | client_credentials client for the flag snapshot (scope `flags:read`, `aud` admin-service only (P06), token cached until expiry)                                              |
| `FLAGS_SERVICE_TOKEN`                                                                                                | none                                                       | Fixed `flags:read` token; when set it replaces the client-credentials fetch                                                                                                  |
| `ADMIN_CLIENT_ID`, `ADMIN_CLIENT_SECRET`                                                                             | `taxfiller-admin`, dev secret                              | OIDC client of the admin panel                                                                                                                                               |
| `ADMIN_APP_ORIGIN`                                                                                                   | `http://localhost:8088`                                    | Origin of `apps/admin`; `/api/admin/**` answers only to it (else 404) and gets CORS                                                                                          |
| `ADMIN_SESSION_IDLE_MINUTES`, `ADMIN_SESSION_MAX_HOURS`                                                              | `15`, `8`                                                  | Admin session lifetime                                                                                                                                                       |
| `IDENTITY_ADMIN_URL`                                                                                                 | `IDENTITY_INTERNAL_URL`                                    | Identity's `/admin/users` API                                                                                                                                                |
| `FLAGS_ENVIRONMENT`, `FLAGS_REFRESH_SECONDS`                                                                         | `dev`, `30`                                                | Flag environment and refresh period                                                                                                                                          |
| `VERSION_ENVIRONMENT`                                                                                                | `FLAGS_ENVIRONMENT`                                        | Environment name on the admin System page (PV22)                                                                                                                             |
| `TAXFILLER_VERSION`, `TAXFILLER_COMMIT`, `TAXFILLER_BUILT_AT`                                                        | `dev`, `unknown`, `unknown`                                | This build, answered by `GET /version` (set by the image build or the deployment)                                                                                            |
| `FLAGS_REGISTRY_PATH`                                                                                                | `flags/registry.yaml` in the repo                          | Registry file when it is elsewhere                                                                                                                                           |
| `REDIS_URL`                                                                                                          | `redis://:dev-redis@localhost:6379`                        | Session store                                                                                                                                                                |
| `AUDIENCE`                                                                                                           | `taxfiller-api`                                            | Expected token audience                                                                                                                                                      |
| `COOKIE_SECURE`                                                                                                      | `false`                                                    | `true` behind TLS (cookie gets the `__Host-` prefix)                                                                                                                         |
| `SESSION_IDLE_MINUTES`, `SESSION_MAX_HOURS`                                                                          | `30`, `12`                                                 | Session lifetime                                                                                                                                                             |
| `LOG_LEVEL`                                                                                                          | `info`                                                     | Log level                                                                                                                                                                    |
| `ERROR_TRACKING_DSN`                                                                                                 | empty                                                      | GlitchTip DSN (OP01, from the optional Secret key `BFF_ERROR_TRACKING_DSN`); empty: no reporter, no network call. Reports also need the flag `ops.error_reporting`           |
| `ERROR_TRACKING_TIMEOUT_MS`, `ERROR_TRACKING_MAX_PER_MINUTE`                                                         | `2000`, `30`                                               | Deadline of one report; reports per minute per process (the rest are dropped)                                                                                                |
| `ERROR_TRACKING_PATTERNS_PATH`                                                                                       | `deploy/platform/monitoring/log-patterns.json` in the repo | The shared redaction patterns when they are elsewhere                                                                                                                        |
| `UMAMI_URL`, `UMAMI_WEBSITE_ID`                                                                                      | empty                                                      | Umami for page views (OP03; id from the optional Secret key `UMAMI_WEBSITE_ID`); either empty: nothing sent. Also needs `ops.product_analytics`                              |
| `UMAMI_TIMEOUT_MS`, `ANALYTICS_RATE_LIMIT`, `ANALYTICS_RATE_WINDOW_SECONDS`                                          | `1500`, `60`, `60`                                         | Deadline of one page view sent to Umami; page views per session or client address per window                                                                                 |
| `DOWNSTREAM_TIMEOUT_MS`, `DOWNSTREAM_CONNECT_TIMEOUT_MS`                                                             | `4000`, `1000`                                             | Deadline of a downstream call with its retries; wait for response headers (F10)                                                                                              |
| `DOWNSTREAM_MAX_ATTEMPTS`, `DOWNSTREAM_RETRY_BASE_MS`, `_RETRY_MAX_MS`, `_RETRY_AFTER_CAP_MS`, `_RETRY_BUDGET_RATIO` | `3`, `100`, `1000`, `2000`, `0.1`                          | Retries of idempotent calls: tries (1 = off), backoff bounds, longest Retry-After waited, retries per request                                                                |
| `DOWNSTREAM_SERVICE_TIMEOUTS_MS`                                                                                     | empty                                                      | Deadline per service, e.g. `filing=4000,submission=30000`; wins over the call's own                                                                                          |

## Feature flags

`GET /api/v1/flags` returns `{ flags: { "<key>": value }, revision }` for the flags marked `client: true`
in [flags/registry.yaml](../../flags/README.md), evaluated for the signed-in user (token subject and
roles) or, when nobody is signed in, the values everyone gets. The BFF reads the flags through
OpenFeature ([packages/flags](../../packages/flags/README.md)), refreshes admin-service's snapshot every
30 seconds and falls back to its last snapshot and then the registry defaults. Code: `src/routes/flags.ts`,
`src/services/flags.ts`.

## Admin routes

`/api/admin/**` serves [apps/admin](../admin/README.md) only: the request's `Origin` (or, without one, `Host`)
must be `ADMIN_APP_ORIGIN`, otherwise 404. Sign-in is a second OIDC login (client `taxfiller-admin`):
`GET /api/admin/auth/login`, `/callback`, `POST /api/admin/auth/logout`, `GET /api/admin/me` (user, roles,
`csrfToken`). The session lives in Redis under its own prefix with the cookie `tf_admin` (`__Host-tf_admin` when
`COOKIE_SECURE`), and changing requests need the `x-csrf-token` header. A user without ADMIN, SUPPORT or ANALYST
gets no session. Proxies, each role-checked here and again upstream: `/api/admin/flags*` to admin-service (ADMIN),
`/api/admin/users*` to identity's admin API (SUPPORT, ADMIN; `PUT .../roles` ADMIN only). Code: `src/routes/admin*.ts`,
`src/services/admin*.ts`, `src/clients/`.

## Payment attempts and the customer's step (OP14)

`POST /api/portal/v1/invoices/:id/charges` (202) and `GET /api/portal/v1/invoices/:id/attempts` relay billing-service's
attempts as sent, with one check on `actionUrl` (`services/paymentAttempts.ts`): it is kept only while `status` is
`requires_action`, only for an https address (http on localhost when `FLAGS_ENVIRONMENT` is `dev`), without a user name or
password, and only when its host is in `PAYMENT_ACTION_HOSTS`. Otherwise the field is dropped and the status is still
sent. Amounts are not logged.

Client follow-up (apps/client, not done here): the charge answer is no longer always `pending`:

- `pending`: wait for the invoice to change (poll the attempts or the invoice).
- `failed` at once: show `failureReason` (`card_declined`, `insufficient_funds`, `expired_method`, `mandate_revoked`,
  `authentication_failed`, `provider_unavailable`, `method_removed`, `other`) and offer another method; the invoice is unchanged.
- `requires_action`: when `actionUrl` is present open it (new tab or in-app browser) so the customer finishes the step,
  then poll the attempts; without `actionUrl` show "waiting for confirmation". The outcome arrives later as `succeeded`
  or `failed` with `authentication_failed`. An attempt in this state is open (a new charge is 409 `payment_in_progress`).
- Add `requires_action` and `authentication_failed` to the client's status and reason texts (bg and en).
- The BFF contract `contracts/openapi/bff-firm.yaml` (`PaymentAttempt`) still lacks `requires_action`,
  `authentication_failed` and `actionUrl`; it is outside apps/bff, so a follow-up must add them and regenerate
  `packages/api-types`.

## Layers

Target layout `routes/`, `services/`, `clients/`, `schemas/`, `models/`, `config/`; the rules are in
`.dependency-cruiser.cjs` and bite as files move out of the flat `src/`. Today's findings (8 routes importing
`clients/records.ts`) are in `.dependency-cruiser-known-violations.json`: `depcruise` tolerates them, a new one
fails; after fixing some, `pnpm --filter @taxfiller/bff depcruise:baseline` shrinks the list (CE03). See the
[code guidelines](../../docs/engineering/code-guidelines.md).

---
name: svc-admin-service
description: Contract and rules for admin-service, the feature flag store and admin back end. Use when adding a flag, changing targeting rules or an admin endpoint.
---

# admin-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (own database `admin`), Flyway, NATS JetStream.
Layers as in the code guidelines; evaluation code comes from `libs/flags` and is never copied.

**Builds alone:** `.\gradlew.bat :services:admin-service:check`; it depends on `libs/*` only, never on another service, and CI runs it only when it or a lib it uses changes.

## Contracts

- [events/usage.md](../../contracts/events/usage.md): the usage events it counts
- [openapi/admin.yaml](../../contracts/openapi/admin.yaml): `/v1/flags/snapshot`, `/v1/admin/flags*`, `/v1/usage/*` (TP04j), `/v1/help/*`, `/v1/support/*`, `/v1/admin/help/*`, `/v1/admin/support/*` (OP08). The BFF passes the admin ones on as `/api/admin/flags*` and `/api/admin/usage*` in [openapi/bff.yaml](../../contracts/openapi/bff.yaml).

## Responsibilities

- Hold flag overrides and targeting per flag and environment; the registry
  (`flags/registry.yaml`) says which flags exist, an unknown key is refused (404).
- Keep a history of every change (who = token `act` else `sub`, when, old, new), written in the same
  transaction as the value.
- Serve a snapshot to services; announce changes on `flags.changed` (stream `FLAGS`) after commit.
- Keep daily usage counters from domain events (contract: `contracts/events/usage.md`) and serve them to
  the admin panel (`/usage/summary|daily|funnel`).

## Rules

- Flags never decide authorization or which tax rule applies.
- No personal data in flag rules or logs: allow lists hold opaque subject ids, log lines hold
  flag key, environment, actor id and the size of the allow list, never its content.
- Every endpoint checks for itself: the snapshot needs a machine token for admin-service with the scope `flags:read` (`@ServiceCall`, P06, then `FlagRequestGate`; no catalogue
  service set covers it yet), `/admin/flags/**` declares `@Requires("admin.flags.write")` (PV06: only ADMIN holds it, with
  a second factor, through the admin client (`azp` `taxfiller-admin`, PV12), never a delegated token; 403
  `staff_role_required` / `second_factor_required` / `staff_client_required`).
- A failed publish never fails or rolls back a change; readers poll every 30 s as a safety net.
- Adding a flag is an entry in `flags/registry.yaml`, no code and no migration here.
- Time comes from an injected `Clock`.

## Usage counters

- Durable pull consumers named `admin-service-usage-*` on `user.registered`, `user.verified` (IDENTITY),
  `case.>` (FILING), `document.extracted`, `document.failed` (DOCUMENT), `notify.email.sent|failed` (NOTIFY);
  missing streams are created at start. Constants come from `libs/messaging`, never literals.
- `UsageEventMapper` turns a payload into counts and drops every id; `daily_counter` holds counts only.
  The day is the calendar day of `occurredAt` in Europe/Sofia. `UsageRecorder` stores the event id in
  `processed_event` and the increments in one transaction: the same event id counts once. Ids older than
  8 days are deleted hourly.
- document-service events carry no `eventId` or `occurredAt`: the id is derived from `Nats-Msg-Id`, the time is
  the moment of receipt. `scans_read` needs every confidence at least 0.90, else `scans_needs_review`.
- `/usage/**`: `@Requires("usage.read")` (PV06): the staff roles whose catalogue bundle holds it, which since the
  catalogue are ANALYST, ADMIN **and SUPPORT** (SUPPORT got 403 before), in person with a second factor; `UsageRequestGate`
  checks the range (from, to required, at most 366 days, 400 problem codes `missing_from`, `missing_to`,
  `invalid_date`, `invalid_range`, `range_too_long`, `invalid_tax_year`).
- Never log or store a payload, user id, case id, email or field value in the usage path.

## Product analytics (OP03)

- `/usage/summary` adds `analytics` (contract `UsageAnalytics`): aggregates of the self-hosted Umami for `today`, `7d`, `30d`
  (Sofia days), cached 60 s. `ProductAnalyticsService` asks nothing unless the source is configured (`UMAMI_URL` and a UUID
  `UMAMI_WEBSITE_ID`) and `ops.product_analytics` is on (`AnalyticsFlags`, OpenFeature over the service's own snapshot);
  an outage is `unavailable`, never an error of the summary.
- Umami's API lives only in `client/UmamiAnalyticsClient` behind `model/ProductAnalyticsSource`; never log or rethrow a
  response body. `RouteTemplateFilter` shows a path only when every segment is a lower-case word or a placeholder;
  anything else (ids, numbers, addresses, query strings) is counted as `(other)`.
- Same permission as the counters (`usage.read`); the answer holds counts only, never a user, session or address.
- Tests: `ProductAnalyticsTest.kt` (client against canned answers, filter, flag off, outage, Sofia windows, cache),
  `ProductAnalyticsApiTest.kt` (off by default; on with a canned Umami for ANALYST; a taxpayer refused before Umami is asked).

## Help articles and support inbox (OP08)

Behind the flag `support.help_center` (default off), read through libs/flags: `HelpSupportConfig` builds the service's own
`FlagSnapshotStore` over `LocalSnapshotSource` (its own `FlagStateLoader`, refreshed every 30 s) and `HelpCenterFlagGate`
answers 404 `not_found` on `/v1/help/**`, `/v1/support/**`, `/v1/admin/help/**` and `/v1/admin/support/**` before the access
check. Migration `V4__help_support.sql` (`help_article`, `support_request`, `support_reply`).

- `GET /v1/help/articles?lang=&q=`, `GET /v1/help/articles/{slug}?lang=`: published articles only, `bg` unless `lang=en`
  (400 `invalid_language`), `q` matches the title, case ignored; `@NoPermission` (reference text), a token is still needed.
- `/v1/support/requests` (GET, POST) and `/{id}`: `@Requires("account.manage", resource = SELF)`, the owner in person;
  rows are read by `owner_id = sub`, so another person's request is 404 `request_not_found`. A person may have 5 requests
  that are not closed (409 `too_many_open_requests`). Categories: account, documents, filing, payments, other.
- `/v1/admin/help/articles*`: `help.articles.write` (ADMIN only), reading drafts included. Slug and language never
  change; 409 `article_exists`.
- `/v1/admin/support/requests*`: `support.inbox` (SUPPORT and ADMIN): the inbox by status without message text (platform
  decision); one request, a reply (status `answered`; 409 `request_closed`) and close (idempotent) are decided on the
  request itself (`@Requires(resource = "support-request")`, `SupportRequestOwners`, the service's one
  `ResourceOwnerLoader`), so the decision record names the person who sent it and they see the access under "who saw my
  data". A missing request is 404 `request_not_found` before the handler. Staff are stored as the token's audit actor.
- Messages and replies are personal data: never logged (log lines hold ids, the category, the actor id and counts); they
  are not encrypted at rest (the service has no field encryption).
- Export (M14, V49): `GET /v1/users/me/export` (`account.export`, in person; `AccountExportController`,
  `SupportRequestService.export`) gives the caller's own requests with the answers in the shape of `/v1/support/requests`:
  never a staff id. Not behind the flag, because stored messages are the person's either way; the log line holds the count.
  Flow: [contracts/events/export.md](../../contracts/events/export.md). Test: `AccountExportTest.kt`.
- Erasure (M14): the durable consumer `admin-service-user-deleted` on `user.deleted` (IDENTITY; `UserDeletedConsumer`,
  `ConsumerRunner` of libs/messaging, on while `taxfiller.admin.nats.enabled`) deletes the person's requests; the replies
  go with them (`on delete cascade`). Idempotent, acknowledged after the commit. In the same transaction the first
  delivery for a person marks `erased_user` (V5: id and time) and writes `user.erasure_completed {eventId, occurredAt,
userId, service: "admin-service"}` to the outbox (`OutboxErasureEventRecorder`); the relay publishes it to the IDENTITY
  stream. A redelivery erases again but confirms once. identity-service expects admin-service in its erasure status.
- Tests: `HelpSupportTest.kt` (flag off, drafts hidden, search, roles refused, another user's request, logs clean, the
  decision record naming the owner, erasure after `user.deleted`).

## Decision records (PV08)

- Every access decision (`@Requires` on the flag and usage endpoints) is written by libs/web's `PermissionGuard` to the
  service's outbox (`outbox_event`, migration `V3__outbox.sql`, libs/messaging `JdbcOutboxStore` and
  `OutboxDecisionRecorder`; `config/AuditOutboxConfig.kt`) and published by the relay to `audit.decision.v1` on the
  `AUDIT` stream while `taxfiller.admin.nats.enabled` is true. Every caller here is staff, so a record that cannot be
  written refuses the request with 503 `audit_unavailable` ([contracts/events/audit.md](../../contracts/events/audit.md)).

## Development flags

- `config/DevFlagSeedRunner` (profiles `dev` and `local` only, like identity's DevSeedRunner; refuses the environment
  `prod` whatever the profile): at start, `service/DevFlagSeeder` switches on for everyone, in the served environment,
  the boolean flags `ADMIN_DEV_FLAGS_ON` names (keys, or `client`: every `client: true` flag of the registry) less
  `ADMIN_DEV_FLAGS_EXCEPT`. Through `FlagChangeCommands`, so validated, in the history as `dev-seed` and announced.
- Only flags with no override are switched: a value set in the panel or written back by an e2e spec survives restarts.
- `pnpm dev:stack -- --e2e` sets `client` and leaves `cookies.consent_banner` and `account.consent_gate` off
  (`scripts/lib/dev-stack-env.mjs`); no deployment sets these variables.
- Tests: `DevFlagSeedTest.kt` (selection, fresh database, kept override, second start, `prod` refused, no runner
  without the profile).

## Tests

`FlagApiTest` (MockMvc against the dev PostgreSQL, test tokens from `libs/security` testFixtures),
unit tests for the gate, the rule validator and the publisher, and the ArchUnit layer test.
`UsageTest` covers the mapper, counting per metric (tax year, Sofia day boundary), idempotency, stored columns,
cleanup, the usage API roles, shapes and date validation. `ServedContractTest` (TP04j) compares the API springdoc builds on the test classpath with `contracts/openapi/admin.yaml`. The NATS consumers themselves are not tested against a broker.

## Configuration schema (F02a)

`config.schema.yaml` declares every environment variable the service takes (property, type, default, secret);
`pnpm config:check` compares it with `application.yml`, the deployment, the overlays' patches and the secret templates
([docs/engineering/configuration.md](../../docs/engineering/configuration.md)). A new setting is declared there in the same change.

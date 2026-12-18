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
- [openapi/admin.yaml](../../contracts/openapi/admin.yaml): `/v1/flags/snapshot`, `/v1/admin/flags*`, `/v1/usage/*` (TP04j). The BFF passes the admin ones on as `/api/admin/flags*` and `/api/admin/usage*` in [openapi/bff.yaml](../../contracts/openapi/bff.yaml).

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

## Decision records (PV08)

- Every access decision (`@Requires` on the flag and usage endpoints) is written by libs/web's `PermissionGuard` to the
  service's outbox (`outbox_event`, migration `V3__outbox.sql`, libs/messaging `JdbcOutboxStore` and
  `OutboxDecisionRecorder`; `config/AuditOutboxConfig.kt`) and published by the relay to `audit.decision.v1` on the
  `AUDIT` stream while `taxfiller.admin.nats.enabled` is true. Every caller here is staff, so a record that cannot be
  written refuses the request with 503 `audit_unavailable` ([contracts/events/audit.md](../../contracts/events/audit.md)).

## Tests

`FlagApiTest` (MockMvc against the dev PostgreSQL, test tokens from `libs/security` testFixtures),
unit tests for the gate, the rule validator and the publisher, and the ArchUnit layer test.
`UsageTest` covers the mapper, counting per metric (tax year, Sofia day boundary), idempotency, stored columns,
cleanup, the usage API roles, shapes and date validation. `ServedContractTest` (TP04j) compares the API springdoc builds on the test classpath with `contracts/openapi/admin.yaml`. The NATS consumers themselves are not tested against a broker.

## Configuration schema (F02a)

`config.schema.yaml` declares every environment variable the service takes (property, type, default, secret);
`pnpm config:check` compares it with `application.yml`, the deployment, the overlays' patches and the secret templates
([docs/engineering/configuration.md](../../docs/engineering/configuration.md)). A new setting is declared there in the same change.

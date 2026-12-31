---
name: svc-audit-service
description: Contract and rules for the audit trail — append-only, hash-chained store of every access decision record (audit.decision.v1), the "who saw my data" endpoint and the chain check. Use when adding an audited action, reading the trail or building the "who accessed my data" view.
---

# audit-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `audit`), NATS JetStream. Port 8090.

**Builds alone:** `.\gradlew.bat :services:audit-service:check`; `libs/*` only, never another service; CI picks it up
from `settings.gradle.kts` without a workflow edit.

Contract: [openapi/audit.yaml](../../contracts/openapi/audit.yaml). Record shape and producers:
[events/audit.md](../../contracts/events/audit.md), `DecisionRecord` in
[asyncapi/events.yaml](../../contracts/asyncapi/events.yaml).

## The record (PV09, as built)

`decision_record`: every field of `audit.decision.v1` (`decision_id` primary key, `decided_at`, `service`, `subject`,
`actor`, `relationship`, `bundle`, `permission`, `resource_type`, `resource_id`, `result`, `reason`,
`needs_second_approver`, `request_id`, `trace_id`, `schema_version`) plus `received_at`, `day` (UTC day of receipt),
`seq` (1, 2, 3 … within the day), `prev_hash` (64 zeros for seq 1) and `hash` = sha256(prev_hash + canonical JSON).
The canonical JSON is `DecisionRecords.toJson` (libs/security) of the record with its time normalised to UTC
milliseconds. Ids and codes only: no names, e-mails, identifiers or values, ever.

`subject` is the token `sub` (whose data the token is for), `actor` the token `act.sub`, `owner` whose data the
resource is (V2), `firm_id` the firm the resource belongs to (V3, AX11). This replaces the planned
`audit_event` shape of the first draft of this page (IP and user-agent hashes are not collected).

## Rules

- **Append-only.** A trigger refuses UPDATE and TRUNCATE always and DELETE unless the retention function
  `purge_decision_records(cutoff)` (SECURITY DEFINER) set its transaction-local flag, and even then only for days
  before 1 January five years before the current year. The local setup has one owner role per database, so a REVOKE
  would be undoable by that role; the trigger is the guard, and `AuditTrailTest` proves UPDATE, DELETE, TRUNCATE and a
  hand-set flag are refused. An environment with a separate application role grants it SELECT and INSERT only.
- **Serialised chain.** Each append runs in its own transaction holding `pg_advisory_xact_lock('AUDI', day)`, so the
  consumer, a second replica and this service's own decisions never take the same `seq`.
- **Idempotent** on `decisionId` (checked under the lock, backed by the primary key). Acknowledged after commit.
- **Tolerant reader.** Unknown fields are ignored (and not hashed); `schemaVersion` other than 1, a missing required
  field, an invalid time, result or decision id: dropped with a warning naming the reason, never the payload.
- **Consumer** `audit-service-decisions` on `audit.decision.v1` (stream AUDIT): retried until it is stored (backoff
  up to an hour, libs/messaging), so a database outage loses nothing within the stream's 30 days.
- **Chain verification:** `ChainVerificationService` (pages of 1000 rows), the nightly job (previous UTC day, 01:30;
  logs ok or the first broken `seq` and its code `seq_gap`, `prev_mismatch`, `hash_mismatch`) and
  `GET /v1/audit/chain/{day}` (`audit.read.all`).
- **Retention** (design A-PV-5): the current year and the five before it; the nightly job (03:00 UTC) calls the purge
  function with 1 January of (year − `retention-years`). Fewer than 5 years stops the start; the database refuses too.
- **Erasure** (`user.deleted`, durable `audit-service-user-deleted`): records are **kept** for the legal period. They
  carry only the opaque subject UUID, whose link to a person is erased in identity-service. The service notes the id in
  `erased_subject` (purged with the same retention) and does not answer `user.erasure_completed`; identity does not
  wait for it.
- **Its own decisions** go straight into its trail through `LocalDecisionRecorder` (no outbox, no message back to this
  service, so no loop: storing a record decides nothing). Staff reads of the chain are always recorded; an owner
  reading their own list is sampled at `owner-read-sample-rate` (default 0, none kept), so looking at the trail does
  not fill it.

- **A deleted firm or client group** (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md)): its records are **kept** for their period too, unchanged and chained,
  and later ones are still taken (they are about access that happened before). The service answers identity's question (nothing
  stands against it) and confirms with `identity.firm.erasure_completed.v1`: `kept` says `access_log`, how many records and the day
  the retention job removes the last of them. Tables `scope_erasure` and `outbox_event` (V6), code `config/FirmErasureConfig`,
  `service/FirmTrailPolicy`; a new table needs a rule in `repository/AuditErasure.kt`.

## API

- `GET /v1/audit/me?cursor=&limit=` (`audit.read.own`, the caller's own account, owner in person): records where
  (`subject` = caller or `owner` = caller) and the acting person (`actor`, else `subject`) is not the caller, newest
  first; allows and refusals. A delegate, a staff member or a service on the caller's data are listed; the caller
  acting in person is not. Items:
  `decisionId`, `time`, `actor {relationship, bundle, id}`, `service`, `permission`, `resourceType`, `result`. The
  client shows a label from `relationship`/`bundle` ("your accountant", "support", "service filing-service").
  **No tipping-off (V22, ЗМИП чл. 80 `[verify]`):** records of `compliance-service`, of an `aml.*` permission or of the
  types `aml_file` and `training_entry` are never listed here, whatever they name as subject or owner (in the query, so
  pages stay full); they stay in the firm's log below. `model/TaxpayerView.kt` decides the visibility of every `firm`
  permission of the catalogue, and `TaxpayerViewGuardTest` fails when one is added without a decision
  ([check](../../docs/legal/aml-tipping-off-check-2026-12.md)).
- `GET /v1/audit/firm?cursor=&limit=` (`audit.read.firm` on the active firm, `ResourceTypes.ACTIVE_FIRM`; only the
  `partner` firm role holds it; AX11): every record whose `firm_id` is the caller's active firm (`ws` with `ws_roles`; a solo `ws` is 404), by anyone
  (members, portal contacts, staff, services, the partners' own reads), allows and refusals, newest first. Same items
  and paging as `/v1/audit/me`. Another firm role is 403 `permission_missing`, no active firm 404. AF04: `actorId` (the
  acting id, `actor` else `subject`, as typed), `permission`, `result` (`allow`/`deny`) and `from` (included) / `to` (not
  included, ISO-8601 instants) narrow the whole log, not a page (`FirmFilterRequest` bound from the query, checked in
  `AccessHistoryService`: 400 `invalid_filter`, `invalid_result`, `invalid_period`). Test `AuditTrailTest` (AF04).
- `GET /v1/audit/admin?cursor=&limit=&staffId=&permission=` (`audit.read.all`, ADMIN; X18): records whose `relationship` is `staff` (an allow to a staff
  bundle) by anyone, newest first; `staffId` matches the acting id (`actor`, else `subject`), `permission` one catalogue key. Same items
  and paging as `/v1/audit/me`. Refusals have no relationship and are not listed. Index `decision_record_staff` (V5). The admin
  panel's Audit screen reads it through the BFF (`/api/admin/audit`). Test `AuditTrailTest` (X18).
- `GET /v1/audit/chain/{day}` (`audit.read.all`): `{day, records, ok, lastHash, brokenAtSeq, problem}`.
- The BFF relays the first as `GET /api/v1/account/data-access`.
- O02: what reaches it for an owner, as the producers make it (a delegate's document read, a staff member on one account,
  notification-service reading contact points), is listed once each (`AuditTrailTest`); the source-level coverage of
  the producers is `scripts/audit-coverage.test.mjs`.

**`owner`** (V2, nullable): the resource's owner, a minor additive field of `audit.decision.v1` filled by every builder
from `Resource.owner`. The hash covers it only when set (`DecisionRecords.canonicalJson`), so rows stored before it
existed verify unchanged; those rows match "who saw my data" on `subject` only.

**`firmId`** (V3, nullable, column `firm_id`, partial index with the time): the firm of the decided resource
(`Resource.firm`), added to `audit.decision.v1` the same way (AX11). Hashed only when set, like `owner`, so older rows
and chains verify unchanged; a value that is not a UUID is dropped on reading. Rows stored before it have no firm and
are not in a firm's log.

**`clientId`** (V4, nullable, column `client_id`, partial index with the firm and the time): the client group of the
decided resource (`Resource.client`, which every firm service sets), added to `audit.decision.v1` the same way (AF28,
"who opened which client"). Hashed only when set; a value that is not a UUID is left out by every builder and dropped on
reading. `GET /v1/audit/firm?clientId=` keeps the records about one client group (400 `invalid_client` for a value that
is not a UUID); items carry `clientId`. Rows stored before it have no client and do not show under the filter.

Not built yet: the accountant's "my actions" view, a security-team query API, monthly partitions.

## Tests

`UnitTests.kt` (hash, tolerant reader, cursor, retention cutoff, layers, every endpoint declares access) and
`AuditTrailTest.kt` (chain and idempotency, consumer path, refused UPDATE/DELETE/TRUNCATE, tamper detection, retention
floor, erasure, `/v1/audit/me` filtering and paging, the firm's log and its permission, the chain endpoint's permission and its own records). Fixtures use
random UUIDs only.

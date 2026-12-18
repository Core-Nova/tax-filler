# Audit events: `audit.decision.v1`

Every access decision on the platform produces one decision record (PV08). The record is the raw material of the audit
trail that audit-service keeps (PV09, `services/audit-service/SKILL.md`): its durable consumer `audit-service-decisions`
reads the `AUDIT` stream (30 days) and appends each record once to an append-only, hash-chained table. Machine-readable shape: `DecisionRecord` in [asyncapi/events.yaml](../asyncapi/events.yaml).
Shared examples, run by the Kotlin, TypeScript and Python builders:
[permissions/decision-records.yaml](../permissions/decision-records.yaml).

## The record

| Field | Meaning |
| --- | --- |
| `schemaVersion` | `1`. Additive changes keep it; a breaking change is a new subject, `audit.decision.v2`, published alongside for a while. A reader accepts any value from 1 up (a newer producer is read tolerantly) |
| `decisionId` | UUID of the record; also the outbox row id and the `Nats-Msg-Id`, so a relay that publishes twice is de-duplicated |
| `time` | When it was decided, UTC with milliseconds (`2026-11-29T10:15:30.123Z`) |
| `service` | The deciding service (`spring.application.name`, or `taxfiller.audit.decisions.service`) |
| `subject` | Token `sub`: whose data the token is for. A service token is named by its client id (`taxfiller-filing-service`) |
| `actor` | Token `act.sub`: who acts for the subject under a grant; null without a delegate |
| `relationship`, `bundle` | Why it was allowed (`owner`, `delegate`, `staff`, `service`, `member`, `contact`, `custodian`, `workspace`, `everyone`) and by which bundle (`owner`, `delegate`, a staff role, a service name); null on a deny |
| `permission` | The catalogue key decided (`case.read`). An endpoint that needs two permissions produces two records |
| `resourceType`, `resourceId` | What was asked about. The id only when it is a UUID; anything else (a value a caller typed in a path) is null |
| `owner` | Whose data it is: the resource's owner (a token `sub`); null for platform records and records not found. **Minor, additive change to schemaVersion 1** (2026-11-30, PV09): every builder sends it, readers accept records without it |
| `firmId` | The firm the decided resource belongs to (`Resource.firm`); null outside a firm. **Minor, additive change to schemaVersion 1** (2026-12-10, AX11): every builder sends it, readers accept records without it |
| `clientId` | The client group the decided resource belongs to (`Resource.client`, only when it is a UUID); null outside a client. **Minor, additive change to schemaVersion 1** (2026-12-18, AF28): every builder sends it, readers accept records without it |
| `result`, `reason` | `allow` or `deny`; the deny reason (catalogue `denyReasons`) or null |
| `needsSecondApprover` | An allow that still has to go through the second-approver workflow |
| `requestId`, `traceId` | The request's `X-Request-Id`; the trace id when a tracer runs (none does yet, so null) |

Never in a record: names, e-mail addresses, EGN or any identifier, amounts, answers, document content, the grant's
scopes. Fixtures use synthetic UUIDs.

## What is recorded

- **Every deny**, of anyone.
- **Every allow of a delegate, staff or a service.**
- **Allows of an owner on their own data are sampled**: `taxfiller.audit.decisions.owner-read-sample-rate` (default
  `0.0`, none kept) for reads, `owner-write-sample-rate` (default `1.0`, all kept) for everything else. A read is a
  permission with a `read` segment after the resource (`case.read`, `document.read`, `audit.read.own`, `usage.read`);
  `case.personal.reveal` and every change count as writes. document-service reads the same rates from
  `AUDIT_OWNER_READ_SAMPLE_RATE` and `AUDIT_OWNER_WRITE_SAMPLE_RATE`.

A record is kept when `draw < rate` for a random draw in `[0, 1)`, so 0.0 keeps none and 1.0 keeps all.

## Where it is decided and written

Kotlin: one place. `PermissionGuard` (libs/web) asks the decision function and hands every decision to `DecisionAudit`
(libs/security, Spring-free), which builds the record, samples it, writes it through the service's `DecisionRecorder`
bean and counts the outcome. The `@Requires` check, `@DecidedInService` paths (`CaseAccessService.authorize`,
`PreparationAccess`, `PreconditionService`) and list filters all go through the guard; a record that does not exist is
recorded as `not_found` through `PermissionGuard.notFound` / `requireFound`. The recorder is `OutboxDecisionRecorder`
(libs/messaging): an allow joins the caller's transaction when there is one (the check before a handler runs has none
and commits at once), a deny is written in a transaction of its own (`REQUIRES_NEW`) because the request then rolls
back. The service's outbox relay publishes it; its publisher also makes sure of the `AUDIT` stream.

| Service | Transport |
| --- | --- |
| filing-service | its own outbox (`OutboxRepository`, I15), through `OutboxWriter` |
| identity-service | its outbox (`JdbcOutboxStore`, D17) |
| submission-service | its outbox (`JdbcOutboxStore`, M14) |
| notification-service | its outbox (`JdbcOutboxStore`, M14); relayed while `taxfiller.notification.erasure.enabled` |
| admin-service | new outbox (`V3__outbox.sql`, `JdbcOutboxStore`, relay on the `AUDIT` stream) while `taxfiller.admin.nats.enabled` |
| tax-engine | nothing to record: every endpoint is `@NoPermission` (a guard without a recorder would refuse staff and delegates) |
| document-service | no outbox: `DecisionAuditor` (`docscan.services.audit`) publishes each record straight to NATS before the request goes on |
| BFF | does not decide yet; `toDecisionRecord` in packages/authz is ready for it |
| audit-service | no outbox: `LocalDecisionRecorder` appends its own decisions straight to its trail (no loop: storing a record decides nothing) |

## When a record cannot be written

- **Staff, delegates and firm members: fail closed** (members since AX05: they work on other people's data). The
  request is refused with **503 `audit_unavailable`** (problem+json; not a
  deny reason, the client asks to try again shortly). Kotlin: `AuditUnavailableException` in libs/web; Python:
  `ProblemError(503, "audit_unavailable")`.
- **Owners, portal contacts on their own client's data, and services: the request goes on** and the loss is counted.
- A service with no `DecisionRecorder` bean loses every record, so its staff, delegate and member requests are refused.

## Where it is kept (PV09)

audit-service stores every record in `decision_record` (all fields above plus `received_at`, `day`, `seq`, `prev_hash`,
`hash`). Rows form one chain per UTC day of receipt: `hash = sha256(prev_hash + canonical JSON)`, where the canonical
JSON is `DecisionRecords.canonicalJson`: `toJson` of the record with its time normalised to UTC milliseconds and
`owner`, `firmId` and `clientId` left out when null, so records stored before those fields existed still verify; other fields a later additive change
brings are ignored (tolerant reader) and not hashed. A record whose `schemaVersion` is missing or below 1, or that lacks a required
field, is dropped with a warning naming the reason. Duplicates (same `decisionId`) are acknowledged and not stored again.
UPDATE, DELETE and TRUNCATE are refused by a trigger; only the retention function removes days older than 1 January
five years before the current year. `GET /v1/audit/me` ("who saw my data": records whose `subject` or `owner` is the
caller, made by someone else), `GET /v1/audit/firm` (the active firm's access log: records whose `firmId` is the
caller's firm, by anyone, optionally of one client (`clientId`); `audit.read.firm`, partners only) and `GET /v1/audit/chain/{day}` are in
[openapi/audit.yaml](../openapi/audit.yaml).

## Metrics

Kotlin: Micrometer counter `taxfiller.authz.decision.records` with tags `service` and `outcome` (`recorded`,
`sampled_out`, `lost`), registered when the service has a `MeterRegistry`. document-service keeps the same three counts
on `DecisionAuditor.counts` (it has no metrics endpoint yet) and logs each loss with the permission and result only.

## Relation to `case.data_accessed`

The record covers what `case.data_accessed` was for (a delegate's read of a case), so that event is **deprecated** in
the catalogue but still published; nothing was removed. Its only extra is `category` (details, computation, documents,
answers). Producer: filing-service `OutboxCaseEventRecorder.delegateRead` (called from `CaseController`,
`DocumentController`, `ComputationService`, `DocumentEntryService`, `TaxpayerDetailsService`). Consumers: none act on it;
admin-service's durable `admin-service-usage-case` on `case.>` receives it and ignores it. Retire it once audit-service
reads `audit.decision.v1`.

Back to [contracts](../README.md) · index of every document: [docs/README.md](../../docs/README.md).

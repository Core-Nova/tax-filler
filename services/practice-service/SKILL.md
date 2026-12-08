---
name: svc-practice-service
description: Contract and rules for practice-service, the firm's client side (AX06) — client groups and their lifecycle, entities, contacts with roles, pinned facts, assignments and restricted-client access, on the record pattern of libs/records. Use when changing a practice record type, its state machine, client access or the practice events.
---

# practice-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `practice`), NATS JetStream. Port 8091.

**Builds alone:** `.\gradlew.bat :services:practice-service:check`; `libs/*` only, never another service.

Contract: [openapi/practice.yaml](../../contracts/openapi/practice.yaml) (the spec; `ServedContractTest` compares what
springdoc sees with it). Events: `practice.*` and the identity member events in
[asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace architecture" tab; statuses from
`LIFE` in [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html).

## Built (slice A)

| Record (`type`, table)                  | Statuses and moves (action key)                                                                                                                                                                               | Write permission |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| client group (`client`, `client_group`) | prospect → client (events, later slices); client → leaving `offboard` (input `handoverDate`); leaving → former `handover`; former → client `takeback`. Moves need `client.offboard` (partner). Never deleted. | `client.write`   |
| entity (`entity`)                       | active ↔ dormant (`dormant`, `reactivate`), active/dormant → closed `close`, closed → active `reopen`                                                                                                         | `client.write`   |
| contact (`contact`)                     | active ↔ inactive (`deactivate`, `activate`); roles per entity (or the whole group) in `data.roles`                                                                                                           | `client.write`   |
| fact (`fact`)                           | `pinned` only; unpin = delete; `pinnedBy` set by the server                                                                                                                                                   | `client.write`   |
| assignment (`assignment`)               | `active` only; one per client group (409 `duplicate`); lead, backup, team, `restricted`                                                                                                                       | `client.assign`  |

Plus `POST /v1/clients/bulk` (action `assign`, per-id results, restriction kept). Reads need `client.read`.

Not built yet: slice B (service catalogue, engagements, proposals, `send`, e-signature behind `SignatureProvider`,
`/sign-callback`), slice C (powers of attorney, KEP register, intake forms, portal access). Their paths are listed as
pending in `scripts/contract-permissions.mjs` (`KOTLIN_PENDING`) and ignored in `ServedContractTest`; each slice
removes its prefixes.

## Rules

- **Record pattern** (libs/records): envelope with `status{key,tone}`, `actions` (the moves this caller's firm roles
  hold, plus `edit`/`delete`), `lock`; `ETag`/`If-Match` (428 missing, 409 `record_changed`); JSON Merge Patch
  (`application/merge-patch+json`), validated against the type's `*Data` DTO after the merge; `Idempotency-Key` on
  creates (a retry returns the record the first request made; another body is 422); a history line per change with
  field names only.
- **Tenancy.** The firm is the token's `ws`, never the request. Every transaction starts with `FirmScope.bind`
  (`FirmTransactions`); every table except `outbox_event` has forced RLS on `firm_id`; queries still filter by firm.
  The `/{id}` loader (`RecordAccessService`) reads in the caller's firm, so another firm's record is 404; the resource
  carries `client`, so a restricted client is 404 for unassigned people without `client.restricted.read`. Lists leave
  them out the same way. A create names its client in the body: the client itself is decided there
  (`ClientReferences`; hidden or missing is 400 `validation_failed` on `clientId`).
- **Member ids** in assignments (`leadId`, `backupId`, `teamIds`) and in events are account ids (token `sub`,
  identity `MemberData.userId`): the ids the decision function and `client_access` use.
- **Locks.** A former client is locked (`client_former`), and so is every record of it (edits, moves, deletes,
  creates under it: 409 `record_locked`); the client's own `takeback` still works.
- **Access projection.** Assignment changes update this service's `client_access` in the same transaction and publish
  `practice.client.access_changed.v1` (`restricted`, `memberIds`). `identity.member.joined.v1` /
  `identity.member.deactivated.v1` feed `member_status` (durables `practice-identity-member-joined`,
  `practice-identity-member-deactivated`): a deactivated member is refused at once (`member_inactive`). The guard
  reads the projection through `FirmScopedFacts` (binds the decision's firm).
- **Events** go through the outbox (`outbox_event`, relay every 2 s, stream `PRACTICE`); access decision records
  (`audit.decision.v1`) use the same outbox. Ids and status codes only.
- **Flag** `firm.practice` (default off, targeting key = firm id): off, every `/v1` route is 404 (`PracticeFlagGate`,
  before the access check). Until the service can fetch admin-service's snapshot (it needs a service token), an
  environment turns flags on with `PRACTICE_FLAGS_ENABLED=firm.practice`.
- Lists page by offset behind an opaque cursor; `sort` is `name`, `createdAt`, `updatedAt` or `status` (`-` for
  descending); `q` matches the name (entity: also register number, contact: also e-mail, fact: text).

## Tests

`ClientGroupTest`, `ChildRecordsTest`, `AssignmentTest`, `IsolationAndEventsTest` (RLS, member events, relay),
`FlagOffTest`, `ServedContractTest`, `ArchitectureTest`. Against the local PostgreSQL `practice` database, each JVM in
a throwaway schema; made-up names and random UUIDs only.

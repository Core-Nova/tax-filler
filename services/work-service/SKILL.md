---
name: svc-work-service
description: Contract and rules for work-service, the firm's work (AX07) — jobs and their pipeline (preparer, reviewer, client approval, filing with the NRA number), tasks and checklists per job, jobs made from signed proposals and from work.create_from_template, on the record pattern of libs/records. Later slices add document requests, NRA letters, meetings, approvals, time, capacity, automations and deadlines. Use when changing a work record type, its state machine, job access, the work events or the consumers of practice's events.
---

# work-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `work`), NATS JetStream. Port 8092.

**Builds alone:** `.\gradlew.bat :services:work-service:check`; `libs/*` only, never another service.

Contract: [openapi/work.yaml](../../contracts/openapi/work.yaml) (the spec; `ServedContractTest` compares what springdoc
sees with it, the later slices' paths listed as not built yet). Events: `work.*`, the practice and identity events it
consumes in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace architecture" tab;
statuses from `LIFE` in [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html).

## Built (slice A)

| Record (`type`, table)                    | Statuses and moves (action key)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Write permission |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| job (`job`)                               | waiting → in_progress `start`, back `wait`; in_progress → review `toreview` (input `reviewerId`, optional); review → client_approval `request-approval`; review/client_approval → ready_to_file `approve` and → in_progress `sendback` (input `comment`, kept as the history note), both `job.review`; ready_to_file → filed `file` (`job.file`, input `nraNumber`, `filedAt` ISO date-time with offset), → review `reopen` (`job.file`). Filed and invoiced lock with `job_filed`. `invoiced` comes from billing (later) | `job.write`      |
| task (`task`)                             | open → in_progress `start`, in_progress → open `back`, open/in_progress → done `done` and → cancelled `cancel`, done/cancelled → open `reopen`                                                                                                                                                                                                                                                                                                                                                                            | `job.write`      |
| checklist (`job_checklist`, not a record) | `GET`/`PUT /v1/checklists/{jobId}`: steps replaced as a whole with `If-Match` on its own version; ticking stores `doneBy` (account id) and `doneAt`; locked with a filed job                                                                                                                                                                                                                                                                                                                                              | `job.write`      |

Plus `POST /v1/jobs/bulk` and `/v1/tasks/bulk`: `assign` (jobs `preparerId`/`reviewerId`, tasks `assigneeId`; null
unassigns) or a move's action key, each id in its own transaction with its own result code. Reads need `job.read`.

## Rules

- **Record pattern** (libs/records), as in practice-service: envelope with `status{key,tone}`, `actions` (the moves
  this caller's firm roles hold and whose guards pass, plus `edit`/`delete`), `lock`; `ETag`/`If-Match` (428 missing,
  409 `record_changed`); JSON Merge Patch validated against the `*Data` DTO after the merge; `Idempotency-Key` on
  creates; a history line per change with field names only.
- **Reviewer is never the preparer** (`reviewer_must_differ`, 403): `toreview` refuses a named reviewer who is the
  preparer, `approve` and `sendback` refuse the preparer as caller, an edit refuses `reviewerId = preparerId`.
- **Clients.** Client groups and entities live in practice-service. A job names its `clientId` (required; the service
  keeps no entity list, so it cannot derive it and does not check that the entity belongs to the client) and the
  client is decided through the decision function (a hidden restricted client is 400 `not_found` on `clientId`). A
  task is firm-wide (no client), of a client, or of a job (the job's client, filled in; another is `not_job_client`).
  Client and entity never change. A former client's lock is not known here yet.
- **Tenancy.** The firm is the token's `ws`. Every transaction starts with `FirmScope.bind` (`FirmTransactions`); every
  table except `outbox_event` has forced RLS on `firm_id`; queries still filter by firm. The `/{id}` loader
  (`RecordAccessService`, also for `/checklists/{jobId}`) reads in the caller's firm (another firm: 404) and the
  resource carries the client, so a restricted client's work is 404 for unassigned people; lists leave it out.
- **Access projection.** `practice.client.access_changed.v1` → `client_access`, `practice.portal.access_changed.v1` →
  `portal_access` (`AccessProjection(jdbc, portal = true)`), `identity.member.joined.v1` / `.deactivated.v1` →
  `member_status` (a deactivated member is refused at once, `member_inactive`). The guard reads it through
  `FirmScopedFacts`. Member ids are account ids (token `sub`).
- **Jobs from events.** `practice.proposal.signed.v1` carries the engagements the signature made (additive field
  `engagements`, AX07): one `waiting` job per engagement, titled `<serviceKey> <period>` (never a name), history actor
  `system`. `work.create_from_template` makes a job when it names `entityId` and `serviceKey` (additive; templates and
  automations come with slice C). Each event once per firm (`consumed_event`); one job per engagement and period
  (unique index; a manual duplicate is 409 `duplicate`). Nothing is made for a firm with `firm.work` off.
- **Money.** A job's `fee` is in the currency of its period's year (`Currency.forTaxYear`, `wrong_currency`).
- **Events** through the outbox (`outbox_event`, relay every 2 s, stream `WORK`, `work.>`): `work.job.status_changed.v1`
  on every move (client, from, to, preparer and reviewer), `work.job.assigned.v1` when preparer or reviewer change.
  Ids and codes only; the NRA number, titles and comments never leave the service. Access decision records
  (`audit.decision.v1`) use the same outbox.
- **Flag** `firm.work` (default off, targeting key = firm id): off, every `/v1` route is 404 (`WorkFlagGate`, before the
  access check). Until the service can fetch admin-service's snapshot, an environment turns it on with
  `WORK_FLAGS_ENABLED=firm.work`.
- Lists page by offset behind an opaque cursor; `sort` is `name`, `createdAt`, `updatedAt`, `status` or `due` (`-` for
  descending); `q` matches the title; filters `status`, `client`, `entity`, `assignee` (preparer, reviewer or
  assignee), `period` (jobs), `job` (tasks), `due`.

## Next slices

B: document requests and items, NRA letters, meetings and slots, client approvals (`request-approval` then creates the
approval record). C: time entries and timesheets, capacity, automations, deadlines from tax-engine rule packs. Paths
still pending are in `KOTLIN_PENDING` (scripts/contract-permissions.mjs) and in `ServedContractTest`.

## Tests

`JobTest` (record pattern, access, the pipeline with guards and lock, events, bulk), `TaskTest`, `ChecklistTest`,
`IsolationAndEventsTest` (RLS, member events, jobs from a signed proposal and from the command, portal projection,
relay), `FlagOffTest`, `ServedContractTest`, `ArchitectureTest`. Against the local PostgreSQL `work` database, each JVM
in a throwaway schema; made-up titles and random UUIDs only.

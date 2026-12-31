---
name: svc-work-service
description: Contract and rules for work-service, the firm's work (AX07) — jobs and their pipeline (preparer, reviewer, client approval, filing with the NRA number), tasks and checklists per job, jobs made from signed proposals and from work.create_from_template, document requests with items and reminders, meetings and booking slots, the NRA letters register and client approvals answered through the portal, time entries and weekly timesheets, capacity per member, automation rules and deadlines (generated from tax-engine rule packs), recurring job templates whose jobs are generated ahead with due dates from the rule packs' compliance calendar (AF08), on the record pattern of libs/records. Use when changing a work record type, its state machine, job access, the portal answer, timesheets, capacity, the automation rule language, deadline generation, the work events or the consumers of practice's and identity's events.
---

# work-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `work`), NATS JetStream. Port 8092.

**Builds alone:** `.\gradlew.bat :services:work-service:check`; `libs/*` only, never another service.

Contract: [openapi/work.yaml](../../contracts/openapi/work.yaml) (the spec; `ServedContractTest` compares what springdoc
sees with it; every path is served). Events: `work.*`, the practice and identity events it
consumes in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace architecture" tab;
statuses from `LIFE` in [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html).

## Built (slice A)

| Record (`type`, table)                    | Statuses and moves (action key)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Write permission |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| job (`job`)                               | waiting → in_progress `start`, back `wait`; in_progress → review `toreview` (input `reviewerId`, optional); review → client_approval `request-approval`; review/client_approval → ready_to_file `approve` and → in_progress `sendback` (input `comment`, kept as the history note), all three `job.review` and never the preparer; ready_to_file → filed `file` (`job.file`, input `nraNumber`, `filedAt` ISO date-time with offset), → review `reopen` (`job.file`). Filed and invoiced lock with `job_filed`. `invoiced` comes from billing-service: `billing.firm_invoice.issued.v1` moves each filed job in `jobIds` (`JobInvoicing`, the system past the lock, once per event, `firm.work` on). Pause on overdue: `billing.firm_invoice.overdue.v1` with `pauseWork` holds the client group (`billing_hold`, `JobHolds`), jobs created meanwhile get the read-only `billingHold: true`; `paid` / `credited` release the invoice's hold and, when the client's last goes, the system clears the mark (history line `billingHold`) | `job.write`      |
| task (`task`)                             | open → in_progress `start`, in_progress → open `back`, open/in_progress → done `done` and → cancelled `cancel`, done/cancelled → open `reopen`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `job.write`      |
| checklist (`job_checklist`, not a record) | `GET`/`PUT /v1/checklists/{jobId}`: steps replaced as a whole with `If-Match` on its own version; ticking stores `doneBy` (account id) and `doneAt`; locked with a filed job                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `job.write`      |

Plus `POST /v1/jobs/bulk` and `/v1/tasks/bulk`: `assign` (jobs `preparerId`/`reviewerId`, tasks `assigneeId`; null
unassigns) or a move's action key, each id in its own transaction with its own result code. Reads need `job.read`.

## Built (slice B)

| Record (`type`, table)    | Statuses and moves (action key)                                                                                                                                                                                                                                                                                     | Write permission |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| request (`doc_request`)   | sent → viewed `view`; sent/viewed/partial → cancelled `cancel`; cancelled → sent `reopen`. `partial` and `complete` only from `POST /items/{itemId}/received` (`If-Match`; first item partial, last complete). `POST /remind` (202) counts `reminders` and sends `notify.requested`                                 | `job.write`      |
| meeting (`meeting`)       | scheduled → accepted `accept` → done `done` (input `notes`, stored in `data.notes`); scheduled/accepted → cancelled `cancel`; cancelled → scheduled `reschedule`                                                                                                                                                    | `meeting.write`  |
| slot (`slot`)             | free, booked (no moves, no edit): a meeting's `slotId` books it (`meetingId`), cancelling or deleting the meeting frees it; a booked slot is not deleted (`booked`)                                                                                                                                                 | `meeting.write`  |
| nra_letter (`nra_letter`) | received → drafting `start`, back `back`; drafting → approval `toapproval`; approval → drafting `sendback` (input `comment`, history note) and → filed `approve`, both `job.review` (the approver is not the `ownerId`, `reviewer_must_differ`; stored as `partnerApprovedBy`); filed → closed `close`. Not deleted | `job.write`      |
| approval (`approval`)     | sent → approved / query only by the client's `POST /answer` (`portal.approve`); query → sent `resend`. An approved one is not deleted (`approved`) and keeps its `documentIds`                                                                                                                                      | `job.write`      |

- **Requests.** Items live in `data.items`; the server keeps each item's `id`, `received` and `documentId` (an edit
  keeps an item by its `id`, anything else is new); a complete or cancelled request's items do not change (`closed`).
  A `jobId` is a job of the same client (`not_job_client`), and every request change recounts the job's
  `documents` {received, expected} (non-cancelled requests; a filed job keeps its count). The reminder goes to the
  client group's portal contacts with the `upload` right (account ids from `portal_access`), event key
  `work.request.reminder`, refs `requestId` and `clientId`. A scheduled one looks at `lastReminderOn` again on the locked
  request, so two replicas sweeping at once remind once.
- **Client approvals and the job.** The job's `request-approval` opens an approval (job's client, entity and title)
  unless one is `sent` already; an approval made by hand needs its job in review or client_approval
  (`not_in_review`), none waiting (409 `duplicate`), and moves a job in review to client_approval. The reviewer goes
  first: from review, both ways need `job.review` and refuse the preparer (`reviewer_must_differ`). `ApprovalLinks`
  joins the two rules (wired `@Lazy` in config: both rules sit in the registry the record services are built on).
- **The portal answer.** `POST /v1/approvals/{id}/answer` (`If-Match`) is decided with `portal.approve` on the
  approval's client (`ws_roles: [contact]` and a `portal_access` row with the `approve` right; another client's
  contact gets 404, one without the right 403); the contact must also hold the approval's entity (the access's
  `entity_ids`, empty = all; else 404). `approve` stores `answeredAt` and moves a job still in client_approval to
  ready_to_file as the system on the contact's behalf (`Caller.systemFor`: history and the job event name the
  contact). `question` needs `question` (400 `input.question`), stores it in `data.question` (never in history or
  events) and leaves the job waiting.
- **Meetings and slots.** `end` after `start` (`before_start`); one slot per member and start (409 `duplicate`, a
  unique index too); a meeting without `hostId` takes the slot's member. Lists filter `from`/`to` on the start date
  and sort by `start`; `assignee` matches the host, the slot's member and a letter's owner too.
- **Letters.** `clientId` is required (no entity list here; the contract says so); client and entity never change.
- **Events** (outbox, ids and codes only): `work.request.sent.v1` (made or reopened), `work.request.completed.v1`,
  `work.approval.requested.v1` (opened or sent again), `work.approval.answered.v1` (`approved` or `query`; the
  contract's enum was `approved, changes_requested, declined`, changed: the portal answers approve or ask), and the
  command `notify.requested` (stream NOTIFY, added to the relay's streams).
- **`document.received`** (durable `work-document-received`, stream `DOCUMENT`, `RequestItemService.documentReceived`): the
  request holding item `requestItemId` for the event's `clientId` (same firm, `withItem`) gets that item marked received
  with `documentId` (the first item `partial`, the last `complete`), as the system. Once per event (`consumed_event`),
  nothing for `firm.work` off, a missing `clientId`, another client or firm, no or several matching requests, a request
  that is not open, or an item already in (it keeps its first document). Test `DocumentReceivedTest`.
- Reminders of document requests: see "Document requests per job (AF09)". Not yet: reminders for approvals
  (no endpoint in the contract), clients accepting meetings through the portal.

## Rules

- **Record pattern** (libs/records), as in practice-service: envelope with `status{key,tone}`, `actions` (the moves
  this caller's firm roles hold and whose guards pass, plus `edit`/`delete`), `lock`; `ETag`/`If-Match` (428 missing,
  409 `record_changed`); JSON Merge Patch validated against the `*Data` DTO after the merge; `Idempotency-Key` on
  creates; a history line per change with field names only.
- **Reviewer is never the preparer** (`reviewer_must_differ`, 403): `toreview` refuses a named reviewer who is the
  preparer, `approve`, `sendback` and `request-approval` refuse the preparer as caller, an edit refuses
  `reviewerId = preparerId`. From review on `preparerId` is fixed (400 `immutable`, also in a bulk `assign`), so nobody
  clears their own name to approve their own work; `sendback` frees it. A job without a preparer gets the sender as its
  preparer with `toreview`. NRA letters follow the same two rules with `ownerId`, from `toapproval` on (`AuthorRules`).
  **One-person firm:** the caller who is the only active member in `member_status` (`MemberCalendar`, asked only when
  they are the author) passes these guards, and `approve` / `request-approval` write the history note
  `no_second_reviewer` (a code; the app has the text). A firm whose members are not known yet stays strict, a second
  active member of any role ends the exception, and a timesheet is never approved by its own member (`SoleMemberTest`).
- **Clients.** Client groups and entities live in practice-service. A job names its `clientId` (required; the service
  keeps no entity list, so it cannot derive it and does not check that the entity belongs to the client) and the
  client is decided through the decision function (a hidden restricted client is 400 `not_found` on `clientId`). A
  task is firm-wide (no client), of a client, or of a job (the job's client, filled in; another is `not_job_client`).
  Client and entity never change. A former client's lock is not known here yet.
- **Tenancy.** The firm is the token's `ws` (only with `ws_roles`: a `ws` alone is a solo workspace and behaves like no `ws`, `FirmClaims`, `SoloWorkspaceTest`). Every transaction starts with `FirmScope.bind` (`FirmTransactions`); every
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
- **Tasks from other services** (AX08). `work.create_task` (conversation-service's triage `to-task`; durable
  `work-work-create-task`) makes one task with the `taskId` the command names (`createIn` takes the id), `source`
  from the command, the client group (and entity) and assignee and due date it names, as the system, once per event
  and never twice per task id; nothing for a firm with `firm.work` off. The command carries no text: the task is
  titled `Task from a record` and keeps `sourceRef` (`conversation:triage-item:{id}`, read-only, set by the service
  only), through which the client shows the source record's own title (the triage item's sealed `taskTitle`).
- **Absence and cover** (AF05). identity's `identity.member.absence_set.v1` / `.absence_removed.v1` → `member_absence`
  (dates and cover by membership id) and `member_directory`, written by libs/records' `AbsenceProjection`; a removed
  absence keeps its row without dates, so a late or redelivered `absence_set` does not bring it back. A record the
  **system** makes for a member who is away today (Europe/Sofia) goes to their cover (`AbsenceRouting`, called by
  `TaskFactory` and `JobFactory`; the rule is libs/records' `AbsenceCover`): the cover is active and, for a restricted
  client, assigned to it (a partner's role is not known here); a cover who is away too hands on once, never back; else
  the assignee stays. `work.create_task` with `assigneeChosen: true` (a person named the assignee), everything
  a member creates or assigns, and records assigned before the absence never move. A job's reviewer never becomes its
  preparer this way; no event names a preparer today, so the jobs the system makes are still unassigned. The record
  keeps the absent member's account id in the read-only `coveredFor` (tasks and jobs; it stays when the record is
  reassigned), and the lists of both filter on it: what the cover handled, for the member who is back.
  **Flag `firm.absence_cover`** (AF05, default off, read per firm; `WORK_FLAGS_ENABLED`): the **sweep**
  (`AbsenceCoverService.sweep`, every 15 minutes, off with `taxfiller.work.automations.sweep-enabled`) gives open or
  started **tasks** that fall due from today to the last day of an absence to the cover, whoever assigned them
  (history line `system`, `coveredFor` keeps the member who was away, so a task moves once and the hand-back finds it);
  the cover is the same `AbsenceCover` rule and `member_absence` projection, a cover who may not see a restricted client
  gets none of its tasks, tasks without a due date or due after the absence stay. The sweep finds firms with an absence
  running through the select-only policy `app.absence_sweep = 'on'` on `member_absence` (V7), then works in each firm's
  own transaction. `GET /v1/hand-back` (`job.read`, the caller's own, flag off: `summary` null): for the caller's latest
  absence that ended within 14 days, the ids of the tasks with `coveredFor` the caller changed since it began, and the
  counts done and open. Nothing is handed back automatically: the member reassigns a task with an ordinary edit.
  Tests `AbsenceHandBackTest`.
- **Money.** A job's `fee` is in the currency of its period's year (`CurrencyCalendar` from `taxfiller.work.currency-since`, written from the packs, CY06; `wrong_currency`).
- **Events** through the outbox (`outbox_event`, relay every 2 s, stream `WORK`, `work.>`): `work.job.status_changed.v1`
  on every move (client, from, to, preparer and reviewer), `work.job.assigned.v1` when preparer or reviewer change,
  `work.job.planned.v1` (AX12) for a new job and every change of its due date or budget (status, preparer, reviewer,
  due, `budgetHours`), `work.time_entry.changed.v1` (AX12) on every time entry create, edit and delete (member, day,
  minutes, billable, job, client, `deleted`; never the note), and `work.meeting.changed.v1` (AX12) on every meeting create, edit, move and delete (client, host, start, end, status, `deleted`; never title, place or notes; `MeetingFeedRules`; insights-service has no consumer yet, so its planner shows no meetings). insights-service plans capacity and counts hours from them.
  Search feed (AX12): `JobSearchFeedRules` publishes `search.doc.upserted.v1` (`job`, label = the job's title, state = status) on create and when the title or status changes, and `search.doc.removed.v1` on delete, through the same outbox (stream `SEARCH`). Test `SearchFeedTest`.
  Since AX12 both also name `preparerId`, `reviewerId` and the `due` date (assigned also `clientId` and `status`), and
  the timesheet events the week's `minutes`, for insights-service's read models (additive, version 1). Ids and codes only; the NRA number, titles and comments never leave the service. Access decision records
  (`audit.decision.v1`) use the same outbox.
- **Flag** `firm.work` (default off, targeting key = firm id): off, every `/v1` route is 404 (`WorkFlagGate`, before the
  access check). Until the service can fetch admin-service's snapshot, an environment turns it on with
  `WORK_FLAGS_ENABLED=firm.work`.
- Lists page by offset behind an opaque cursor; `sort` is `name`, `createdAt`, `updatedAt`, `status` or `due` (`-` for
  descending); `q` matches the title; filters `status`, `client`, `entity`, `assignee` (preparer, reviewer or
  assignee), `period` (jobs), `job` (tasks), `due`.

## Built (slice C)

| Record (`type`, table)    | Statuses and moves (action key)                                                                                                                                                                                                                                  | Write permission    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| deadline (`deadline`)     | upcoming → met `met`, upcoming → missed `miss`, met/missed → upcoming `reopen`                                                                                                                                                                                   | `job.write`         |
| time_entry (`time_entry`) | open, submitted, approved: no moves; it follows its week's timesheet and is locked (`timesheet_submitted`) once the week is submitted                                                                                                                            | `time.submit`       |
| timesheet (`timesheet`)   | open → submitted `submit` (the member's own week; anyone else's: 403 `permission_missing`), submitted → approved `approve` (`time.approve`, never the member: `reviewer_must_differ`), submitted → open `sendback` (`time.approve`, `input.comment` as the note) | (no edit or delete) |
| automation (`automation`) | on → off `pause`, off → on `resume`                                                                                                                                                                                                                              | `automation.manage` |

- **Time entries.** A member logs their own time; another member's needs `time.approve` too (the guard's 403). The
  client group is the job's, else the task's, else `clientId` (another one is `not_job_client`), or none (firm time).
  `week` is the ISO week of `date` (server). A submitted or approved week takes no new or moved entries (409
  `record_locked`). Every change recounts the job's `spentHours` (minutes / 60, two decimals; a filed job keeps its
  value) and makes the week's timesheet when missing. A job with time entries is not deleted (`has_time_entries`).
- **Timesheets** (`/v1/timesheets/{memberId}/{week}`, no `/{id}` route: `@Requires(..., ACTIVE_FIRM)` and the service
  decides the member): one per member and ISO week (unique index; made on first read or with the first entry,
  `insert ... on conflict do nothing`). Another member's week needs `time.approve`, else 404. `totalMinutes`,
  `billableMinutes` and `entryIds` are counted on every read, never stored. The kind moves while locked
  (`RecordKind.movesWhenLocked`): the envelope shows `lock: timesheet_submitted` and still offers `approve` /
  `sendback`. A move takes every entry of the week to the same status (a version and history line each) and
  `submit` / `approve` publish `work.timesheet.submitted.v1` / `.approved.v1` (member, week).
- **Capacity** (`GET /v1/capacity`, `report.read`, nothing stored; the formula is libs/common `WeekCapacity`, shared
  with insights-service's planner and workload report): per member and ISO week touching `from`..`to` (at
  most 26): `taxfiller.work.capacity.hours-per-day` (8) on Monday to Friday less the days of identity's absences
  (`identity.member.absence_set.v1` → `member_absence`, membership ids mapped to account ids through
  `member_directory`, filled from `identity.member.joined.v1`), against the unspent budget (`budgetHours` −
  `spentHours`) of the member's open jobs (as preparer) due that week. Members: active members plus preparers. A removed
  absence counts no more (AF05). Not known here: public holidays, part-time hours, recurring admin.
- **Deadlines.** One per entity, `ruleKey`, `year` and `period` (code check and unique index; 409 `duplicate`); a
  `jobId` gives the client group. `POST /v1/deadlines/generate?year=` (`firm.manage`) reads the year's rule pack
  `deadlines` section through `DeadlineSource` (`TaxEngineDeadlineSource`: tax-engine `GET /v1/{country}/{year}/deadlines`, country `taxfiller.work.country`,
  generated `GetDeadlinesApi`, so the answer must be of the contract's shape, the caller's token forwarded; 404 = no section, other
  failures, an unreadable answer and no token 503 `engine_unavailable`). tax-engine serves the section since AX11 (2026 pack; its
  service keys are `vat_monthly`, `payroll`, `self_insured`, `advance_tax`, `personal_return`, `sole_trader_return`,
  `annual_accounts`, `no_activity`, so a firm's catalogue needs those keys for generation to match); the route still
  sits behind the flag `firm.deadline_generation` (off: 404) until the owner turns it on, and tests use
  `FakeDeadlineSource` (`TaxEngineDeadlineSourceTest` reads the real response shape). For each entity the firm has jobs for, the
  deadlines whose `serviceKeys` name one of its jobs' services are made (`generated: true`, as the system for the
  caller), but only when nothing about it is open (TX02, `DeadlineApplicability`): a rule with `conditions` on facts of the
  entity, `optional` or `once` comes back in `conditional` (entity, rule, conditions, periods) and creates nothing, so the
  no-activity declaration is offered and not made. `PUT /v1/deadlines/decisions` (TX31, `firm.manage`, table `deadline_not_applicable`,
  V31) keeps for a year that such a rule does not apply to an entity, or takes it back; the entry then stays in `conditional` with
  `notApplicable: true` and no deadline is touched. The title is the rule's name in the pack with the period (`Справка-декларация по ЗДДС · 2026-09`), the rule key only when the pack
  names none. The stored `due` is the last day the duty can be met (moved off a day off), the date of the act beside it (`statutoryDue`); dates, periods and fines are the rule pack's (`[verify]` there) and never computed or invented here. The
  penalty risk (AF42, flag `firm.penalty_risk`, off): generation also copies the pack's fine of the deadline onto the record
  (`penaltyMax`, `penaltyCurrency`, `penaltyRef`, `penaltyVerify`, read-only, from `TaxEngineDeadlineSource` joining `penalty` to `penalties`);
  reads add `riskScore` = `penaltyMax / (1 + days left)` (days never below 0; 0 when met or no amount; `model/PenaltyRisk`, no
  tax-year constant) and `GET /v1/deadlines?sort=-risk` orders by the same formula in SQL (400 `sort unknown` with the flag off). The
  no-activity declaration (30 June, Закон за счетоводството чл. 38, ал. 9, т. 2) comes from a catalogue service with key `no_activity`.
  **Reminders** (TX30, flag `firm.deadline_reminders`, off; `DeadlineReminders`, a sweep every 15 minutes, `taxfiller.work.deadline-reminders`):
  an open deadline publishes `work.deadline.due_soon.v1` once at 7 days and once at 1 day before its date and `work.deadline.missed.v1`
  once after it passed (up to 14 days back). The record does not move: the firm may have filed and not noted it. The person who does
  the work gets one notice per pass (`work.deadline.due_soon`, `work.deadline.overdue`), however many deadlines it is about: the
  preparer of the deadline's job, else the client's lead, else the backup, else the only member of a firm of one; the cover when
  that person is away. With nobody to tell, only the event goes out. A deadline whose job is filed or invoiced is left alone. `deadline_alert`
  (V30) notes what was told; when an alerted deadline is met, deleted or moved the next pass deletes the note and publishes
  `work.deadline.closed.v1` (a moved one is told about again; one marked missed stays missed).
- **Automations.** The rule language (`AutomationRules`, kept small): `trigger.event` is one of `job.status_changed`,
  `job.assigned`, `request.sent`, `request.completed`, `approval.requested`, `approval.answered`,
  `timesheet.submitted`, `timesheet.approved`, `deadline.due_soon`, `deadline.missed` (both only with `firm.deadline_reminders`),
  `proposal.signed`; `trigger.afterDays` waits that many days;
  `conditions` (all must hold) compare a fact of the event (`eq`, `ne`, `in` a list, `gte`/`lte` numbers else text);
  facts are the event payload's ids and codes, plus for an event naming a job the job's current `jobStatus`,
  `entityId` and `clientId`, and for one naming a deadline its current `deadlineStatus`; a missing fact fails.
  `action.command` is `notify.requested` (`recipients` `job_members` or `client_contacts` with a portal `right`; the notice is
  `work.automation` or `work.automation_contact` by the recipients, `noticeKey`, unless `eventKey` names another of the catalogue) or `work.create_from_template` (`serviceKey`, optional
  `templateId`, default the rule id, and `period`). `repeatEveryDays` checks again after an issued run. The
  `OutboxWorkEventRecorder` hands every `work.*.v1` event to `AutomationEngine` in the transaction of the change (a
  signed proposal through `JobFactory`, once); every run is a row of `automation_run` (`issued`, `skipped`,
  `cancelled`); waiting runs are fired by `AutomationScheduler` (`taxfiller.work.automations.sweep-enabled`, every
  minute) through the RLS policy `automation_run_sweep` (reads due runs' firm and id only), each in its own firm
  transaction. Commands go through the outbox, never a direct call, with ids and codes only (`automationId` in
  `refs`).
- **Notices of the work itself (AX11, `WorkNotices`).** The second observer of the work events (`WorkEventObservers`: notices,
  then automations) writes `notify.requested` with the key `work.<event>` in the same transaction. Whoever made the change is
  never told. `job.assigned`: only the members newly put on the job (a job the system makes ahead tells nobody);
  `job.status_changed`: preparer and reviewer, except the client's approval, which `approval.answered` tells;
  `approval.answered`: the people of the job; `request.completed`: the preparer of the request's job, else the client's lead or
  backup, or their cover (`ResponsibleMember`, shared with the deadline reminders); `timesheet.approved`: the member;
  `proposal.signed`: the client's lead. To the client's contacts who hold the right for that company: `request.sent` (`upload`)
  and `approval.requested` (`approve`), both silent for a personal return (`caseId`), where filing-service and the weekly
  `work.request.missing` tell the person. A submitted timesheet has no notice: this service does not know which members may
  approve; the approval list shows it. Tests: `WorkNoticesTest`.

## Templates library (AF38)

One firm library of four kinds: task list, checklist, message (subject and body) and document-request list. Flag
`firm.templates` (off by default; `/v1/templates/**` and `/v1/jobs/*/templates/**` answer 404 while it is off).
Tables `firm_template`, `firm_template_version`, `template_use` (V6, forced RLS by firm). Code: `model/TemplateText.kt`
(the placeholder engine), `model/Templates.kt`, `service/TemplateRules.kt` (validation), `service/TemplateRenderer.kt`,
`service/TemplateLibraryService.kt`, `service/TemplateApplyService.kt`, `service/TemplateSeeds.kt`,
`controller/TemplateController.kt`, `config/TemplateConfig.kt`.

- Placeholders are `{group.name}` from a fixed list (`GET /v1/templates/fields`): `client.name`, `entity.name`,
  `firm.name`, `sender.name` (from the caller's context) and `job.title`, `job.period`, `job.service`, `deadline`,
  `today` (always from the job; a forged context value for a job field is ignored). No code runs: a token is looked up,
  inserted once and never rescanned; values lose control characters and are cut at 200 characters; the HTML output
  is escaped. An unknown field is refused at save (`unknown_field`, 400, with the path such as `content.items.2.text`).
  The older `{{client}}` text of conversation-service message templates is a separate thing and is untouched.
- Every edit is a new version (`If-Match` on the version, 412/428 otherwise); a name is unique among active templates;
  archived templates cannot be edited or applied (409 `archived`) and can be restored. `template_use` records the
  version a job used (`GET /v1/templates/uses?target=`); a task made from a task list has `source` template and
  `templateKey` `<id>@<version>`.
- Apply (`POST /v1/jobs/{jobId}/templates/{templateId}/apply`, `job.write`): task list makes tasks (due date relative to
  the job's due date, else today in Europe/Sofia), checklist appends steps not yet present, request list makes a
  document request for the job's client on the portal channel; a message is not applicable (400 `not_applicable`);
  a filed job answers 409 `record_locked`. `.../render` previews any kind for a job (`job.read`); `POST
/v1/templates/preview` previews an unsaved draft.
- `POST /v1/templates/seed` (`firm.manage`) adds six synthetic Bulgarian templates and skips names that exist.
- Tests: `TemplateTextTest`, `TemplateTest`, `TemplateFlagOffTest`, `ServedContractTest`.

## Document requests per job (AF09)

Flag `firm.document_requests` (off by default, needs `firm.work`; read per firm). Behind it: the job's "waiting on
client" kept by the arrivals, scheduled reminders and `GET /v1/portal/requests` (404 while off). Off, requests work by
hand as before. The record keeps working with and without the flag: a line may always carry `kind` (document-service's
firm-file kinds), `period` (`2026-11`, `2026-Q4`, `2026`), `note` and `required` (default true); the request is complete
when every required line has a file (`no_required_line` 400 when none is required), so an optional line never blocks it.
Server-kept `sentOn` (day it went out, reset on reopen), `autoReminders` (scheduled ones since) and `lastReminderOn`.

- **Waiting on client** (`JobClientWait`, called from `RequestRules.saved`): a request with a `jobId` that goes out (made or
  reopened) moves a job in progress back to `waiting` (the `wait` move, as the system); the request completing (the last
  required line's `document.received`, `RequestItemService.documentReceived`, once per event) starts a waiting job when no
  other request of the job that is not cancelled is still open. A job past review is never touched. The job's own
  `work.job.status_changed.v1` follows; the history names `system`.
- **Scheduled reminders** (`RequestReminderService.sweep`, `RequestReminderScheduler`, every
  `taxfiller.work.request-reminders.interval-ms`, default 15 min; off with `automations.sweep-enabled=false`): an open request
  is reminded `days` after `sentOn` (default 3 and 7), then every `repeat-days` (7), at most `max` (12); only scheduled
  reminders move the cadence (`autoReminders`), a nudge by hand (`POST /remind`, `reminders`) does not. A client group is
  reminded once a day: a request nudged or reminded today (any request of the group) is skipped. Stops when the request is
  complete or cancelled (not open). The reminder is the existing `notify.requested` (`work.request.reminder`, ids only), so
  quiet hours, channels and unsubscribe are notification-service's catalogue; no new event. The sweep finds firms through
  the `doc_request_sweep` select policy (V8, `app.request_sweep`), then binds each firm.
- **Portal list** (`PortalRequestService`): `GET /v1/portal/requests` (`@DecidedInService("portal.upload")`): requests that
  went out and are not cancelled of the client groups the contact holds `upload` on (from `portal_access`), narrowed to the
  entities the access names; lines with `kind`, `period`, `note`, `required`, `received` and `progress`. A line is uploaded
  through document-service (`requestId`, `requestItemId`); the BFF adds the line's `kind` and `period`, so the file is
  `received`, not `to_sort` (AF12 has nothing to sort).
- A request is made from the job in the client (`JobRequestsCard`), or from an AF38 document-request list template (which
  already links the request to the job); both go through the same rules.
- Tests: `DocumentRequestsTest` (flag on: lines, job waits and starts, two requests, cadence, once a day, reopen, portal list),
  `RequestTest` (flag off: job untouched, portal 404), `ServedContractTest`.

## Capacity settings and budget alerts (AF36)

Behind the flag `firm.reports` (off). `capacity_setting` (V9) holds the firm's weekly hours (`member_sub = ''`) and a member's
own (0 to 80, two places); `GET /v1/capacity/settings` (`report.read`), `PUT /v1/capacity/settings/default` and
`PUT /v1/capacity/settings/members/{memberId}` (`firm.manage`, an active member only, a null `weeklyHours` takes a member's own away); every
change emits `work.capacity.changed.v1` (ids and hours). `GET /v1/capacity` takes a day as a fifth of the member's week
(own, else firm, else `hours-per-day` times 5), less absences. A job's `budgetHours` is the budget of its engagement for the period (one job per
engagement and period); when `spentHours` grows past 80 and 100 per cent of it, `BudgetAlerts` tells the preparer and reviewer once per
job and percent (`budget_alert`, V9, `on conflict do nothing`; a jump past both sends the 100 per cent one), through the
catalogue keys `work.budget.warning` and `work.budget.exceeded` (refs `jobId` and `percent`, never hours or names).
The threshold list is `taxfiller.work.budget.alert-percents`. Tests `CapacitySettingsTest`,
`CapacitySettingsFlagOffTest`, `BudgetAlertTest`.

**Money budget (AF36 rest).** A job's `budgetAmount` (`Money`: decimal string and currency, above zero, the currency of the period's year like the fee, 400
`wrong_currency`) is the engagement's budget in money for the period. With `firm.time_tracking` on too, `TimeValueRecorder` asks `BudgetAlerts.checkValue` after
every priced entry: the job's billable time at the rates of the entry's day (`TimeValueStore.pricedOfJob`, only rows in the budget's currency, unrated or not billable
time counts nothing) against the budget; 80 and 100 per cent alert the preparer and reviewer once each through the same catalogue keys
(`work.budget.warning` / `.exceeded`), with their own sent list `budget_value_alert` (V26), so hours and money each alert once per share. No amount is in the alert. Setting or
raising the budget after the time was logged alerts at the next entry, not at once. Test `BudgetValueAlertTest`.

**Planner (AF36 rest, flag `firm.reports`).** `GET /v1/planner/week?week=` (`report.read`; 400 without a valid ISO week): per member of `GET /v1/capacity` the capacity,
absence and planned hours of the week (the same `CapacityService` numbers) with the open jobs (by preparer) and tasks (by assignee) due that week and the work nobody has
(`unassigned`); items of restricted clients the caller may not see are left out. `POST /v1/planner/moves` (`firm.manage`; `{kind: job|task, id, memberId}`) hands the job's
`preparerId` or the task's `assigneeId` to an active member (400 `not_member` otherwise, never a portal contact or a deactivated member) through `RecordCommandService.editIn`, the
ordinary edit: write permission on the record's client, the lock check (409 `record_locked`), the reviewer-is-not-preparer rule (403), a preparer fixed from review on (400 `immutable`), the
history line, `work.job.assigned.v1` and `work.job.planned.v1`. `WeekPlanService`. Test `PlannerTest`. WIP in fees is not here: it is `wipFees` of insights-service's profitability report.

## Time tracking (AF24, flag `firm.time_tracking`)

Off by default (the routes below answer 404, entries work as before). V20 adds four tables with forced row-level security:
`running_timer` (primary key `(firm_id, member_sub)`, so one timer per member is the rule, not a check; `segment_started_at` null while
paused, `accumulated_seconds` before the segment), `time_setting` (the firm's rounding step 1, 5, 6, 10, 15, 30 or 60 minutes, `up` or
`nearest`), `rate_card` (per member: billable and cost rate per hour; per service: billable rate and a billable default; a check keeps
a cost rate off services) and `time_value` (the value of each time entry at the rates of the day it was logged).

- **Timer** (`/v1/timer`, `time.submit`, only the caller's own): `GET`, `POST /start` (`jobId`, `taskId`, `billable`), `/pause`, `/resume`,
  `/stop` (optional `note`), `DELETE`. The server holds the state and answers `elapsedSeconds` at `serverTime`, so it survives an
  app restart. Starting the same target resumes a paused timer; another stops the running one into an entry first (`stoppedEntryId`).
  A job or task the caller may not reach is `validation_failed` on `jobId` / `taskId` (the client check of entries). `billable` defaults to
  the service's setting. Stop makes an entry of the member for today through `createIn` (the entry rules: client access, a locked week 409
  `record_locked` keeps the timer, a history line naming the member, `source: timer`, read-only), with the minutes rounded by the firm's
  rule (`TimeRounding`: at least one step, at most a day; a timer that ran no second logs nothing).
- **Entries** keep the manual path and its audit trail (history line of who and when, field names only; no free text in events).
  `source` (`manual`, `timer`) is read-only. `billable` defaults to the service's setting of the job (else true).
- **Rates** (`/v1/time-settings`): `GET` (`job.read`: rounding, billable rates, `currency` of the year from the rule pack, `canManage`; the cost
  rate is in the answer only for `firm.manage`), `PUT /rounding`, `/members/{id}` (billable and cost rate, an active member only, both null
  removes), `/services/{key}` (`firm.manage`). Rates are decimals 0 to 10 000 with two places. The member's billable rate wins over the service's.
- **Value of time** (`GET /v1/time-values?from&to`, `report.read`, at most 366 days): per client group and currency the billable minutes, the
  billed minutes (entries on `invoiced` jobs), unrated minutes, billable value, billed value, WIP in fees (billable value not on an invoiced
  job) and, for `firm.manage` only, the cost. Client groups the caller may not see are left out (the records' restricted-client rule). Each
  saved entry is priced by `TimeValueRecorder` (a `TimeEntryHooks`): the rates of that moment in `time_value`, kept on an edit that changes
  neither member nor job (unless it had no rate); removed with the entry; the currency is that of the entry's year (`currency-since`). **Events
  carry no rates or amounts** (owner decision 2026-12-11): insights-service reads this route with the caller's token.
- Not built: a rate per task or per client, back-filling entries logged while the flag was off, tracking time offline on the phone.

Tests `TimerTest`, `TimeRoundingTest`, `TimeRatesTest` (rates, permissions, values, restricted client, isolation, no amounts in events),
`TimeTrackingFlagOffTest`.

## Calendar (AF16, flag `firm.calendar`)

Meetings with colleagues and client contacts live here, in their own tables (`calendar_meeting`, `calendar_attendee`,
`calendar_reminder_sent`, `calendar_rsvp_use`; migration V16, forced row-level security) and not in the `meeting` record
kind, which stays the client's booking of a slot. No new service: the data is the firm's work, the guards and the outbox
are already here, and a separate service would only have copied the firm tables.

- Routes under `/v1/calendar`: the merged view (`GET`, `scope=firm|me`, `layers`, at most 62 days; meetings, deadlines
  from the `deadline` records, absences from the member projection), meeting create, read, replace, cancel, the caller's own
  answer, and the public `POST /v1/calendar/rsvp`. Permissions reuse `job.read` and `meeting.write`; changing or cancelling
  is the organiser's or `firm.manage`'s. Restricted clients' meetings and deadlines are hidden from members not assigned.
- Time is stored as UTC with the IANA zone (default Europe/Sofia). The title is sealed: it is in no event and no log.
- Invitations: every attendee gets `notify.calendar_invite.requested` through the outbox (method REQUEST or CANCEL).
  `sequence` rises only when the title, time, zone, place or link change (so mailed links stay good for people who are
  still invited); a time change resets all answers. notification-service builds the `.ics` and resolves the address.
- Answer links: HMAC-SHA256 tokens (`WORK_CALENDAR_RSVP_KEYS`, `id:secret,...`, the first signs, all verify, so keys rotate),
  bound to one meeting, one account, one answer and one sequence, valid until a day after the meeting ends, single use
  (`calendar_rsvp_use`). Errors: `link_invalid` 400, `link_expired` 410, `link_superseded` 410, `link_used` 409,
  `meeting_cancelled` 409. Answers by e-mail (iTIP REPLY) are not read; that needs the inbound mail of AF14.
- Reminders: `MeetingReminderScheduler` (`taxfiller.work.calendar.reminder-interval-ms`) sends `notify.requested`
  (`work.meeting.reminder`, `work.meeting.reminder_contact`, ref `meetingId`), once per meeting time and minutes; a moved
  meeting is reminded again. Declined attendees are skipped.
- Later, not built: two-way sync with Google and Microsoft 365.

## Client booking link (AF17, flags `firm.booking` and `firm.calendar`)

A signed-in portal contact books a free time of the client's team (AF04 lead, backup, team; projected into
`client_team` from `practice.client.access_changed`, so only for changes after deployment). Everything is 404 unless
both flags are on (`BookingFlagGate`).

- Tables (V24, forced RLS): `booking_setting` (one row per firm: slot 10-240 min, buffer 0-120, horizon 1-12 weeks,
  notice 0-168 h, cancel window 0-168 h; defaults 30/0/4/24/24), `booking_hours` (member, weekday 1-7, start and
  end minute, Europe/Sofia), `client_team`, `booking` (links one AF16 meeting; unique partial index on
  `(firm, member, starts_at)` where booked).
- Firm side (`/v1/booking`): `GET settings` (`job.read`), `PUT settings` (`firm.manage`), `PUT hours/{memberId}`
  (`meeting.write` for own hours, `firm.manage` for anyone's).
- Portal side (`/v1/portal/booking`, decision record `portal.message`, token role `contact`): `GET slots`,
  `GET meetings`, `POST meetings`, `POST meetings/{id}/reschedule`, `POST meetings/{id}/cancel`.
- Free time per member = weekly hours, minus AF16 meetings (declined ones do not count), minus AF05 absence days,
  minus the buffer around each, inside notice to horizon. Slots step in real time from the start of each interval,
  so the DST weeks work (spring 3 real hours for 02:00-06:00 local, autumn 5).
- Race safety: `pg_advisory_xact_lock` per firm and member, recompute under the lock, then the unique index; a taken
  slot is 409 `slot_unavailable`. Other refusals: `too_late` (inside the cancel window), `too_many` (3 active per
  contact), `cancelled`.
- A booking creates an AF16 meeting (organiser = member, the contact an accepted attendee, reminders 60 min and 1 day)
  and sends the .ics invitation through the outbox; reschedule keeps the meeting (sequence + 1), cancel sends CANCEL.
- The older `meeting` and `slot` record kinds stay as they are: the firm-side record where a member books for a
  client. Portal booking uses the booking table plus the calendar and does not migrate them.

## Recurring work (AF08, flag `firm.recurring_work`)

Off by default (every `/v1/job-templates` route answers 404, `RecurringWorkFlagGate`). Record type `job_template` (table
`job_template`, V25, forced RLS; firm-wide, no client group): active ↔ paused (`pause`, `resume`); reading is `job.read`,
writing, moving and generating `firm.manage`; history lines and `audit.decision.v1` as for every record. Code:
`model/RecurringWork.kt` (`JobTemplateKind`, `Recurrence`, `RecurrencePeriods`), `service/JobTemplateRules.kt`,
`service/RecurringJobGenerator.kt`, `repository/RecurringWorkStore.kt`, `controller/JobTemplateController.kt`,
`config/RecurringWorkConfig.kt`.

- **Template** (`JobTemplateData`): `name`, catalogue `serviceKey`, `recurrence` (monthly, quarterly, yearly; `once` and `event` below), exactly one
  due source (400 `required` / `conflict` on `dueRule`): `dueRule`, a `ruleKey` of the rule pack's `deadlines` section
  (the compliance calendar, AX11: `vat_return_monthly`, `declaration_1_monthly`, `declaration_6_monthly`,
  `annual_personal_return`, `financial_statements_publication`, ...), or `dueDaysAfterPeriod` for work no rule sets
  (calendar arithmetic from the period end, firm data, not tax law); `leadDays` (default 45), `checklist` (up to 50
  distinct steps) and `tasks` (`title`, `dueOffsetDays` from the job's due date, `priority`).
- **Compliance calendar.** No new data: the per-country, per-year `deadlines.yaml` of the tax-engine rule packs
  (`rulepacks/BG/<year>/deadlines.yaml`, versioned with the pack) through the same
  `DeadlineSource` as `/deadlines/generate`. A date is the working day the term ends on (`effectiveDue` of tax-engine's
  answer, TX02; the statutory date of a pack without a holiday calendar); a generated deadline keeps the date of the act in `statutoryDue`
  when a day off moved it. One made before keeps its date. A rule's periods that do not fit the recurrence are left
  out. A year without a pack (404) gives nothing; a rule no pack read holds is listed in `missingRules`.
- **Generation** (`POST /v1/job-templates/generate?asOf=`, default today Europe/Sofia, years 2020-2100): for every active
  template, the engagements of its service as the firm's jobs know them (jobs with `engagementId`, made from
  `practice.proposal.signed.v1`; work-service keeps no engagement list), and every period due from `asOf` to `leadDays`
  after it (packs from the year before `asOf` up to the year of the furthest window). One `waiting` job each, titled
  `<name> <period>` with `engagementId`, `period`, `due`, plus the checklist steps (`ChecklistService.append`) and the
  tasks (`source` template, `templateKey` `recurring:<id>@<version>`). As the system for the caller (history names the
  caller), in one firm transaction; the caller's token goes to tax-engine (503 `engine_unavailable` when it does not
  answer). **Idempotent:** a period whose engagement already has a job (`job_engagement_period`), or that generation made
  before (`recurring_job` ledger, primary key firm, template, engagement, period; kept when the job is deleted), counts
  as `existing`. Logs carry counts only; no event of its own (the new jobs' `work.job.planned.v1` and the rest follow as
  for any new job).
- Not built: using a template from `work.create_from_template`, a preparer per template.
- Tests `RecurringWorkTest` (checks, access, moves, generation from `FakeDeadlineSource` years 2035-2037: the window, two
  engagements, an existing job, reruns, a deleted job, own days, paused, missing rule), `RecurringWorkFlagOffTest`.

## Ready-made job templates (TX04, flag `firm.service_catalogue`)

Data: [libs/service-catalogue](../../libs/service-catalogue/README.md), shared with practice-service. Off (default) the three routes are 404
(`ServiceTemplateFlagGate`) and the recurrences `once` and `event` are 400 `not_available`; `firm.recurring_work` is needed too.

- **Seed** (`POST /v1/job-templates/seed`, `firm.manage`, `JobTemplateSeeder`, `CatalogueTemplates`): checklist, standard tasks (ask for
  documents, review, client approval), `requestItems` with `docType` and `kind`, `requestDaysBefore`, `preparedBy`, `review`,
  `clientApproves` (the last three are information for the team; the job machine decides who may approve). The packs of this and the next year
  are read with the caller's token: a rule none of them holds becomes `pendingDueRule` (server field) beside `dueDaysAfterPeriod`,
  and the answer's `ruleFallbacks` names it. Generation uses the pending rule as soon as a pack holds it; an edit of the due source drops it.
- **`once` and `event`** templates make nothing by themselves and take no `leadDays`. `POST /v1/job-templates/{id}/start` (`job.write`,
  `Idempotency-Key`, `JobStarter`) makes the job for a client and entity on a date: due on the first date of the rule whose period holds
  that day, else the template's days after it (`dueSource` `rule`, `days`, `none`). The caller's right on the client is checked by the record rules.
- **Document list in one step** (`POST /v1/jobs/{id}/document-request`, or `sendRequest` when starting; `JobRequestSender`): one portal
  request with the template's items, once per job (409 `already_requested`; `no_request_list` without one). `templateId` on jobs and
  requests is set by the server. Generation never contacts a client: only a member sends the list.
- Tests: `JobTemplateSeedTest`, `ServiceTemplateFlagOffTest`.

## Scheduled recurring work (TX04, flag `firm.recurring_schedule`)

Off by default; needs `firm.recurring_work` too, both read per firm. `RecurringSchedule.sweep()` (`event/RecurringScheduler`, every six hours,
`taxfiller.work.recurring.interval-ms`, one switch with the other sweeps: `sweep-enabled`) runs the generation above for every firm with an
active template, as the system, with work-service's own token (`deadlines:read`) and each year's calendar read once per pass. Row policy
`job_template_sweep` (V28, `app.recurring_sweep`) shows the sweep the firms only. The ledger `recurring_job` keeps a period from being made twice by a
second pass, replica or request; a firm whose generation fails (tax-engine away) is logged by code and tried at the next pass.

- **Engagements without a job.** `client_engagement` (V28, forced RLS; ids, service key, dates) is filled from
  `practice.engagement.created.v1` and `.ended.v1` (durables `work-practice-engagement-created`, `-ended`; any order, redelivery harmless),
  whatever the flags say. With the flag on, generation (the request too) uses it beside the engagements the jobs name, and its dates
  count: nothing due before the start, after the end only periods that were over by then, one period only for `singlePeriod` (AF59).
- Events from before TX04 carry no `clientId` and are left out: such an engagement is known by its first job, as before.
- Nothing is sent to a client by the sweep. Tests: `RecurringScheduleTest`, `KnownEngagementTest`, `RecurringJobGeneratorTest`.

## Registrations and certificates (TX14, flag `firm.registrations`)

Off by default (`/v1/registrations` and `/v1/registration-types` answer 404, `RegistrationFlagGate`). Record type `registration` (V29, forced
RLS, always of a client group); reading `job.read`, writing `job.write`, `file` and `answer` `job.file`. Tax-law skill:
`skills/tax-law/bg/registrations-and-local-taxes`.

- **The kinds are data**: `registrations/<CC>.yaml` of [libs/service-catalogue](../../libs/service-catalogue/README.md), served by
  `GET /v1/registration-types`: form, authority, documents with their types, what the event date means, term, state fee (paper,
  electronic), days the authority takes, follow-ups. `RegistrationRules` knows no term or amount. Gaps in the sources are left out.
- **Machine** (`RegistrationKind`): preparing → waiting_client → signed → filed (`incomingNumber` required) → entered; filed → instructions
  (`instructionsDue` required) → filed again (`answer`); refused, withdrawn → preparing (dates and numbers cleared). Dates default to
  today in Sofia and are never in the future. One with an incoming number is not deleted (`filed`).
- **Dates** (`RegistrationDeadlineSync`): `due` = event date plus the kind's term, and the officer's date, are records of the deadline register
  (`registrationId`, period the event date, `2027-03-10/2` for a second event of the day; `letter_response` for instructions). Filing or
  answering makes them `met`; a new event date, a refusal, a withdrawal or a delete removes the open one. A company without an
  entity yet has the date on the registration only.
- **After the entry** (`POST /v1/registrations/{id}/follow-ups`, `RegistrationFollowUps`): a job per chosen follow-up, once, due by its own term from
  `enteredOn` when a law sets one; `followUps` says which job is whose.
- Not built: sending the documents of a registration to the client as a request, a reminder of its own, the register's case watch,
  local taxes. Tests: `RegistrationTest`, `RegistrationFlagOffTest`, `RegistrationCatalogueTest` (lib).

## Record kinds (AF52)

`GET /v1/record-kinds` (`RecordKindController`, `RecordKindCatalogue`, `firm.read`, any member of the active firm, no
flag: it is code, the same for every firm) serves every kind of `RecordKinds.ALL` with `kind.lifecycle()`: its statuses
(initial first, `terminal` where no move leaves) and its moves, from the machine `/transitions` enforces plus the kind's
`otherMoves`, the machines the service's own logic moves records with: the client's answers of an approval
(`ApprovalKind.answers`), a request's items received (`RequestKind.receipts`, `RequestItemService`), a slot booked and
freed (`SlotKind.bookings`, `SlotBookings`) and a time entry following its week (`TimeEntryKind.follows`,
`TimeEntryRules`). Moves only the system makes are `automatic` with what makes them (a job's `invoice` on
`billing.firm_invoice.issued.v1`); the machine refuses them to members (`permission_missing`). A status change outside
these machines is a bug: `RecordKindsTest` tries every pair of statuses through the machines against the served moves and
checks every status is reached from the initial one. The BFF's Workflows page reads it.

## The individual client's return (AF58, AF59, AF60)

Design: `docs/superpowers/specs/2026-12-21-individual-journey-design.md` ("work-service: the return's document request
and job"). Flags (per firm): `portal.return_documents` (return requests, the sync, line states and their routes, the
reminders that follow them) and `portal.journey` (the personal return job's plan, following filing's approval, the
"return filed" notice, `GET /v1/portal/returns`); `firm.aml_required` (practice's gate) is read for the AML hold.

- **Projections** (V27): `client_case` (filing's `case.created` with `firmId` and `firmClientId`; `locked` from
  `case.status_changed`, locked from `awaiting_client_approval` on; `case.answered` names no firm, so its firm is looked
  up through the select-only policy `app.case_lookup`), `return_sync` (the sync queue; the sweep reads it through
  `app.return_sync_sweep`), `client_status` (practice's `practice.client.status_changed.v1`). `ReturnCaseEvents`,
  `ReturnHolds`. The job of a signed proposal and
  the case are made by two events that can come at the same moment: both take `ClientCaseStore.lockClient` first, so the second
  sees the first and the job always gets its `caseId`.
- **Sync** (`ReturnRequestSync`, pure step `ReturnLinePlan`): one request per firm, client group and case (`kind:
return`, `caseId`, unique index), made when filing first requires a line. Lines are keyed by `(docType, copy)`; a new
  pair is `needed` (or `not_available_yet` when the pack's `availableFrom` is later), a pair no longer required is
  `withdrawn` (a sent file stays on it), a pair required again is `needed` or `sent`. Only `source: rules` lines are
  touched; a line the firm adds has no source. Nothing changes while the case is locked; a cancelled request is left
  alone. Triggers: `case.created`, `case.answered` (debounced `returns.sync-debounce-seconds`), the case unlocked, the
  personal return job made. filing is read with work-service's own token (`HttpRequiredDocuments`, scope
  `documents:required`, call map `work-filing-required-documents`); a failure keeps the row and doubles the wait up to
  `sync-retry-max-seconds`. The sweep (`ReturnSyncScheduler`) runs with `automations.sweep-enabled`.
- **Line states** (`RequestLines.kt`, `RequestLineService`): `needed`, `not_available_yet`, `dont_have`, `sent`,
  `accepted`, `rejected`, `withdrawn`; a line stored before AF58 reads as `sent` or `needed` from `received`. Client
  routes `/v1/portal/requests/{id}/items/{itemId}/dont-have|later|reopen` (`portal.upload` on the request's client
  group and entity; `later` at most 12 months ahead, 400 `until_too_far`), firm routes
  `/v1/requests/{id}/items/{itemId}/accept|reject|reopen` (`job.write`), all with `If-Match`. An upload moves a line to
  `sent` (also from `rejected`); `reject` stores `rejectReason` {code, note} (shown to her, never in a notice) and sends
  `work.request.item_rejected`. The request is complete when every required line is `sent`, `accepted`, `dont_have` or
  `withdrawn`. Every move writes `work.request.item_changed.v1` (ids and codes, reason `upload|client|firm|sync|sweep`).
- **Reminders** (`RequestReminderService`): with `portal.return_documents` on, a `not_available_yet` line whose day
  has come is `needed` again and the contacts get `work.request.item_available`; only a request with a required
  `needed` or `rejected` line is reminded; a return's request gets `work.request.missing` every
  `returns.missing-every-days` days from `sentOn` instead of the AF09 cadence.
- **Job** (`PersonalReturnPlanner`, a port of `JobFactory`): a signed engagement of `returns.service-key` is due on the
  pack's `returns.due-rule` date for its year (tax-engine with the service's own token, scope `deadlines:read`; none:
  no due date), carries the year's case and is held (`holds: [aml]`, `start` is 409 `job_on_hold`) when
  `firm.aml_required` is on and the client group is not a `client` in `client_status`; `to: client` clears the hold.
- **Approval** (`ReturnApprovals`): `case.awaiting_approval` moves the case's job to client_approval (system move
  `await-client` from waiting or in progress, `request-approval` from review), which opens the approval with `caseId`;
  `case.approved` answers it `approved` for the case's actor and moves the job to ready_to_file. The two have a consumer
  each, so either may be read first: an approval read first takes the job through both steps. Filing the job
  (`file`, NRA number on the job) sends `work.return.filed` to the contacts with `approve` (`PortalReturnFiledNotice`).
  `caseId` rides on `work.request.sent.v1`, `work.approval.*.v1` and `work.job.status_changed.v1`.
- **Portal** `GET /v1/portal/returns?client=` (`portal.read`, any portal access to the group): one item per job with a
  case: status `preparing|awaiting_approval|approved|filed`, due, NRA number and time, waiting approval, holds.
- Tests: `ReturnDocumentsTest`, `ReturnLinesTest`, `ReturnJobTest`, `ReturnFlagOffTest` (filing faked by
  `FakeRequiredDocuments`, tax-engine by `FakeDeadlineSource`).

## Who may file (AF33, flag `firm.filer_check`, default off)

`file` (ready_to_file → filed) on a job of an entity also needs the caller (token `sub`) to be listed by practice-service's
authorities register for that entity at the NRA today (`FilerCheck`, called from `JobRules.moving`): a valid filing power
of their own, or the firm's power and an assignment to the client group. Otherwise 403 `filer_not_authorised` (a workflow
deny reason of the catalogue); practice-service unreachable or no machine token is 503 `filers_unavailable` and nothing
changes. A system move, a job with no entity, or the flag off is not checked. practice-service is asked with
work-service's own token (`HttpFilerDirectory` over the generated `GetFilingAuthorityForServiceApi`, scope `filers:read`,
call map `work-practice-filers`, `taxfiller.work.practice-url` / `WORK_PRACTICE_URL`); a 404 there means no filer.
Tests: `FilerCheckTest`, `JobRulesTest`.

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

identity-service asks (`identity.firm.erasure_requested.v1`), then announces (`identity.firm.deleted.v1`,
`identity.firm.client_deleted.v1`); this service answers, deletes and confirms through libs/records `erasure`
(`config/FirmErasureConfig`, durables `work-identity-firm-erasure-requested`, `-deleted`, `-client-deleted`). No flag here: the
request is behind identity's `firm.data_erasure`.

- **Every table has a rule** in `repository/WorkErasure.kt`: deleted, goes with its parent, or stays and why. A new table needs
  one, and a firm's table needs `select guard_erased_scope('<table>'[, 'client_id']);` in its migration (from `V33`); without
  them `FirmErasureTest` fails.
- **After the mark** (`scope_erasure`) the database refuses rows of that firm or client group (SQLSTATE `TFERA`): the
  consumer drops the event, a request gets 404. Never set `app.erasure` anywhere else to get around it.
- Nothing here stands against a deletion. Time worked for a client group goes with it; the weeks keep their totals.


## Not yet

Reminders for approvals, clients accepting meetings through the portal, the
deadline scheduler events, a scheduled run of recurring work (AF08), and a template store for `work.create_from_template` jobs (the firm library below holds task, checklist, request and message templates, not job templates).

Not built for booking (AF17): a public link for prospects (needs a captcha and rate limits; later), a notice to the member when a client books (they see it in the calendar), working hours in other zones, partial-day absences.

## Tests

- Event contract (TP05, `src/test/kotlin/.../contract/EventContractTest.kt`, no Spring context): the `work.*` events, the search feed and notify.requested from `OutboxWorkEventRecorder` are built with a fixed clock and each payload is validated against its schema in `contracts/asyncapi/events.yaml` (after the `schemaVersion` stamp; a field the schema does not declare fails too). `EventSchemaAssert` needs `libs.json.schema.validator`. The repo-level check is `scripts/event-contracts.mjs`.

- Unit tests (TP04b, `src/test/kotlin/bg/taxfiller/work/unit/`, no Spring context and no database): `JobPipelineTest` (allowed
  moves and guards of the job machine: the preparer never approves, sends back or asks the client, a named reviewer is not
  the preparer, only the system invoices, filed and invoiced jobs lock, the sole member exception), `OtherMachinesTest`
  (tasks, timesheets, NRA letters, deadlines, requests, meetings, approvals), `JobRulesTest` (immutable client, entity and
  preparer, fee and money budget in the year's currency, one job per engagement and period, billing hold, NRA number and
  time on filing, send-back comment, follow-up events), `TemplateRulesTest`, `RecurrenceAndWeeksTest` (periods, leap
  years, ISO weeks, the running timer), `RecurringJobGeneratorTest` (a fixed clock, compliance calendar dates or the
  firm's days, leads, reruns, missing rules), `TimeEntryRulesTest` and `TimesheetRulesTest` (whose time, ISO week, locked
  weeks, the job's hours in decimals, week follow-up and events), `BudgetAlertsTest`, `CapacityServiceTest` (decimal
  hours, absences, planned hours, settings), `ChecklistServiceTest`, `RecordViewsTest`. Concrete repositories and
  services are Mockito mocks, interfaces have small in-memory fakes; `anyK()` and `captureK()` in `UnitFixtures.kt`.
  SQL, RLS and the HTTP layer stay in the Spring tests below.

`JobTest` (record pattern, access, the pipeline with guards and lock, events, bulk), `TaskTest`, `ChecklistTest`,
`RequestTest` (items, reminders, job document count), `MeetingTest` (slots booked and freed), `NraLetterTest`,
`ApprovalTest` (request-approval, the portal answer moving the job, approvals by hand), `TimeTest` (entries,
job hours, the week's totals, submit / approve / send back, locks, access), `DeadlineTest` (record pattern and
generation from `FakeDeadlineSource`), `CapacityTest` (absences set and removed, joined events, planned hours), `AbsenceCoverTest` (who gets a system-made task, `coveredFor`), `AutomationTest`
(rule checks, runs at once, later, repeated and cancelled, `proposal.signed`), `PlanningIsolationTest` (RLS on
slice C's tables, generation 404 with its flag off),
`IsolationAndEventsTest` (RLS, member events, jobs from a signed proposal and from the command, portal projection,
relay), `InvoicedJobsTest` (billing's issued invoice moves filed jobs to invoiced, once; other firms; newer payloads), `BillingHoldTest` (overdue with the pause marks new jobs until paid or credited; without it or of another firm nothing), `FlagOffTest`, `RecurringWorkTest`, `RecurringWorkFlagOffTest`, `ServedContractTest`, `ArchitectureTest`. Against the local PostgreSQL `work` database, each JVM
in a throwaway schema; made-up titles and random UUIDs only.

## Configuration schema (F02a)

`config.schema.yaml` declares every environment variable the service takes (property, type, default, secret);
`pnpm config:check` compares it with `application.yml`, the deployment, the overlays' patches and the secret templates
([docs/engineering/configuration.md](../../docs/engineering/configuration.md)). A new setting is declared there in the same change. The tax-engine client is the generated `GetDeadlinesApi` of `libs/contract-clients` (call map `work-deadlines`).

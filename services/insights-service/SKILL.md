---
name: svc-insights-service
description: Contract and rules for insights-service — the firm workspace's read models fed by events (AX12; Today counts per member from work, practice, compliance, billing and identity events, filtered by the client_access projection, rebuildable by replaying the streams; reports, planner and search in slice B). Use when changing the Today counts, the read-model tables, the consumed firm events or the rebuild.
---

# insights-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `insights`), NATS JetStream. Port 8095. Read only: it owns no
records, publishes no events of its own (only `audit.decision.v1` decision records) and holds ids, codes, states,
dates and counts. Design: "Firm workspace architecture" tab ("insights is event-fed read models, rebuildable from
events at any time").

**Builds alone:** `.\gradlew.bat :services:insights-service:check`; `libs/*` only, never another service; CI picks it up
from `settings.gradle.kts` without a workflow edit.

Contract: [openapi/insights.yaml](../../contracts/openapi/insights.yaml) (the spec; `ServedContractTest` compares what
springdoc sees with it; slice B's reports, planner and search are pending there and in `KOTLIN_PENDING`). Events consumed:
the `insights-service_receive*` operations of [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml).

## Built (slice A)

`GET /v1/today/{memberId}` (`job.read`, firm from the token `ws`): the counts of one member's day. `memberId` is the
member's account id (token `sub`). A member reads their own; another member's day needs `firm.manage` (a partner,
decided by the guard and recorded; else 403 `permission_missing`) and a member of the caller's firm (`member_status`
or their jobs; else 404). A bad id is 404.

| Count                            | From                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `myWork.open / dueToday / overdue` | `job_fact`: jobs the member prepares, not `filed`/`invoiced`; due today / before today (Europe/Sofia) |
| `waitingForMyReview.jobs`        | jobs the member reviews in `review`                                                                   |
| `waitingForMyReview.approvals`   | `today_item` approvals the member asked for (`actorId` of `work.approval.requested.v1`), not answered |
| `waitingForMyReview.timesheets`  | `time_fact` weeks of others `submitted` (only roles holding `time.approve`)                           |
| `risk.atRisk`                    | the member's jobs (preparer or reviewer) due within 7 days, not yet `ready_to_file`                   |
| `risk.missed`                    | the member's open jobs with a missed deadline (`deadline_fact`)                                       |
| `risk.amlDue`                    | AML files `submitted`, `high_risk` or `rereview_due` (only roles holding `aml.read`)                  |
| `risk.expiring`                  | powers of attorney and КЕП expiring within 30 days                                                    |
| `myTimeThisWeek`                 | the member's ISO week in `time_fact` (hours from the week's minutes once submitted), target 40.00     |
| `invoices.unpaid / overdue`      | `invoice_fact` issued or overdue / overdue (only roles holding `invoice.read`; else left out)          |

`asOf` is when the firm's read models last took in an event (`projection_state`). Days and the target are product
defaults (`taxfiller.insights.today.*`), not tax rules.

## Rules

- **Access, as the source services.** Every count leaves out restricted clients the caller is not assigned to unless
  their role holds `client.restricted.read` (`client_access` from `practice.client.access_changed.v1`), so a hidden
  client changes no count. Sections a role does not cover are not counted at all. A deactivated member is refused at
  once (`member_status`, `member_inactive`); a portal contact has no route here (404).
- **Tenancy.** Every table except `outbox_event` has `firm_id` and forced RLS; every transaction starts with
  `FirmScope.bind` (`FirmTransactions`); every query still filters by `firm_id`.
- **Read models** (`V1__insights.sql`): `job_fact`, `deadline_fact`, `invoice_fact`, `time_fact`, `today_item`
  (approvals, AML files, expiring POA/КЕП), `projection_state`, plus libs/records' `client_access`, `member_status`,
  `portal_access`. `search_doc` comes with search in slice B. Each row keeps `updated_at` = the newest event's
  `occurredAt`: an older or repeated event changes nothing (at-least-once delivery, out of order, replays).
- **Events consumed** (durables `insights-<producer>-<event>`): identity member joined/deactivated; practice client and
  portal access, POA/КЕП expiring (producer not built yet); work job status changed/assigned, approval
  requested/answered, timesheet submitted/approved, deadline due soon/missed (producer not built yet); compliance AML
  submitted/high risk/approved/re-review due; billing firm invoice issued/paid/overdue/credited. work-service's job
  events name `preparerId`, `reviewerId` and `due`, and its timesheet events `minutes`, since AX12 (additive, version 1);
  a job event from before keeps what the row had. A job's due date changed by an edit alone shows at its next move or
  assignment (work-service sends no event for it).
- **Not counted (yet):** triage. conversation-service announces new triage items but not when they are assigned or
  done, so an event-fed count could only grow; it needs a triage status event first.
- **Rebuild.** `RebuildService` replays every subscribed subject from the start of its stream (an ephemeral pull
  consumer that acknowledges nothing, `NatsStreamReplay`) through the same handlers; run it with
  `taxfiller.insights.rebuild-on-start=true` (`INSIGHTS_REBUILD_ON_START`). Safe on a live database; what the
  streams no longer hold (30 days) stays as it was.
- **Flag** `firm.insights` (default off, targeting key = firm id): off, every `/v1` route is 404 (`InsightsFlagGate`,
  before the access check). `INSIGHTS_FLAGS_ENABLED=firm.insights` turns it on until the service reads admin-service's
  snapshot.
- **No personal data**: ids, codes, dates and counts only; amounts are not in the events, so none here in slice A.

## Slice B (design, pending in the contract)

Reports (`report.read`), the capacity planner and search over `search_doc` (PostgreSQL full text with `unaccent` and
trigram), filtered by access.

---
name: svc-insights-service
description: Contract and rules for insights-service — the firm workspace's read models fed by events (AX12; Today counts per member, management reports with money per currency, the capacity planner and the global search over search_doc, from work, practice, conversation, compliance, billing, identity and search-feed events, filtered by the client_access projection, rebuildable by replaying the streams). Use when changing the Today counts, a report, the planner, search, the read-model tables, the consumed firm events or the rebuild.
---

# insights-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `insights`, extensions `unaccent` and `pg_trgm`), NATS JetStream.
Port 8095. Read only: it owns no records, publishes no events of its own (only `audit.decision.v1` decision records)
and holds ids, codes, states, dates, counts, hours and (search only) labels, never an amount (the revenue and aging reports read invoice totals from billing-service when built). Design: "Firm workspace architecture" tab ("insights is event-fed read models, rebuildable from
events at any time").

**Builds alone:** `.\gradlew.bat :services:insights-service:check`; `libs/*` only, never another service; CI picks it up
from `settings.gradle.kts` without a workflow edit.

Contract: [openapi/insights.yaml](../../contracts/openapi/insights.yaml) (the spec; `ServedContractTest` compares what
springdoc sees with it; nothing is pending). Events consumed:
the `insights-service_receive*` operations of [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml).

## Built (slice A)

`GET /v1/today/{memberId}` (`job.read`, firm from the token `ws`, only with `ws_roles`: a solo workspace behaves like no `ws`, `FirmClaims`, `SoloWorkspaceTest`): the counts of one member's day. `memberId` is the
member's account id (token `sub`). A member reads their own; another member's day needs `firm.manage` (a partner,
decided by the guard and recorded; else 403 `permission_missing`) and a member of the caller's firm (`member_status`
or their jobs; else 404). A bad id is 404.

| Count                              | From                                                                                                                             |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `myWork.open / dueToday / overdue` | `job_fact`: jobs the member prepares, not `filed`/`invoiced`; due today / before today (Europe/Sofia)                            |
| `myWork.triage`                    | `today_item` triage items assigned to the member and `assigned` (only roles holding `triage.manage`)                             |
| `waitingForMyReview.jobs`          | jobs the member reviews in `review`                                                                                              |
| `waitingForMyReview.approvals`     | `today_item` approvals the member asked for (`actorId` of `work.approval.requested.v1`), not answered                            |
| `waitingForMyReview.timesheets`    | `time_fact` weeks of others `submitted` (only roles holding `time.approve`)                                                      |
| `risk.atRisk`                      | the member's jobs (preparer or reviewer) due within 7 days, not yet `ready_to_file`                                              |
| `risk.missed`                      | the member's open jobs with a missed deadline (`deadline_fact`)                                                                  |
| `risk.amlDue`                      | AML files `submitted`, `high_risk` or `rereview_due` (only roles holding `aml.read`)                                             |
| `risk.expiring`                    | powers of attorney and КЕП expiring within 30 days                                                                               |
| `myTimeThisWeek`                   | the member's time entries this week (`time_entry_fact`); a week with none known: the submitted timesheet's minutes; target 40.00 |
| `invoices.unpaid / overdue`        | `invoice_fact` issued, partly paid or overdue / overdue (only roles holding `invoice.read`; else left out)                       |

Penalty risk (AF42): insights holds no fine and no risk score (work events carry none), so Today's lists are not ordered here.
The BFF orders "my jobs" by the `riskScore` work-service puts on deadlines (flag `firm.penalty_risk`; BFF SKILL, "Today ordered by penalty risk").

`asOf` is when the firm's read models last took in an event (`projection_state`). Days and the target are product
defaults (`taxfiller.insights.today.*`), not tax rules.

## Rules

- **Access, as the source services.** Every count leaves out restricted clients the caller is not assigned to unless
  their role holds `client.restricted.read` (`client_access` from `practice.client.access_changed.v1`), so a hidden
  client changes no count. Sections a role does not cover are not counted at all. A deactivated member is refused at
  once (`member_status`, `member_inactive`); a portal contact has no route here (404).
- **Tenancy.** Every table except `outbox_event` has `firm_id` and forced RLS; every transaction starts with
  `FirmScope.bind` (`FirmTransactions`); every query still filters by `firm_id`.
- **Read models** (`V1__insights.sql`, `V2__reports_planner_search.sql`): `job_fact` (with budget and filing day),
  `deadline_fact`, `invoice_fact` (status, due, issued and paid days; no amounts), `time_fact`, `time_entry_fact`,
  `absence_fact`, `member_directory`, `search_doc`, `today_item` (approvals, AML files, expiring POA/КЕП, triage),
  `projection_state`, plus libs/records' `client_access`, `member_status`, `portal_access`. Each row keeps `updated_at` = the newest event's
  `occurredAt`: an older or repeated event changes nothing (at-least-once delivery, out of order, replays).
- **Events consumed** (durables `insights-<producer>-<event>`): identity member joined/deactivated; practice client and
  portal access, POA/КЕП expiring (producer not built yet); work job status changed/assigned, approval
  requested/answered, timesheet submitted/approved, deadline due soon/missed/closed (TX30; a closed one keeps its row and leaves every report); compliance AML
  submitted/high risk/approved/re-review due; billing firm invoice issued/partly paid/paid/overdue/credited. work-service's job
  events name `preparerId`, `reviewerId` and `due`, and its timesheet events `minutes`, since AX12 (additive, version 1);
  a job event from before keeps what the row had. Since slice B also identity absence set (and, AF05, removed); work job planned (new job,
  due date or budget changed) and time entry changed; conversation triage item created/changed; the search feed
  upserted/removed. AF26: conversation message received (`insights-conversation-message-received`) and reply sent
  (`insights-conversation-reply-sent`) into `message_fact` (V11: firm, message, thread, client when filed, direction
  `in`/`out`, the reply's author, the instant; a redelivery keeps the row).
- **Triage** comes from `conversation.triage.item_created.v1` and `conversation.triage.item_changed.v1` (AX12: every
  change of status, assignee or client group, from commands and the snooze sweep).
- **Rebuild.** `RebuildService` replays every subscribed subject from the start of its stream (an ephemeral pull
  consumer that acknowledges nothing, `NatsStreamReplay`) through the same handlers; run it with
  `taxfiller.insights.rebuild-on-start=true` (`INSIGHTS_REBUILD_ON_START`). Safe on a live database; what the
  streams no longer hold (30 days) stays as it was.
- **Flag** `firm.insights` (default off, targeting key = firm id): off, every `/v1` route is 404 (`InsightsFlagGate`,
  before the access check). `INSIGHTS_FLAGS_ENABLED=firm.insights` turns it on until the service reads admin-service's
  snapshot.
- **No personal data**: ids, codes, dates, counts and hours, never an amount; the only names are search labels (above).

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

identity-service asks (`identity.firm.erasure_requested.v1`), then announces (`identity.firm.deleted.v1`,
`identity.firm.client_deleted.v1`); this service answers, deletes and confirms through libs/records `erasure`
(`config/FirmErasureConfig`, durables `insights-identity-firm-erasure-requested`, `-deleted`, `-client-deleted`). No flag here: the
request is behind identity's `firm.data_erasure`.

- **Every table has a rule** in `repository/InsightsErasure.kt`: deleted, goes with its parent, or stays and why. A new table needs
  one, and a firm's table needs `select guard_erased_scope('<table>'[, 'client_id']);` in its migration (from `V14`); without
  them `FirmErasureTest` fails.
- **After the mark** (`scope_erasure`) the database refuses rows of that firm or client group (SQLSTATE `TFERA`): the
  consumer drops the event, a request gets 404. Never set `app.erasure` anywhere else to get around it.
- Everything here is a copy, and all of it goes. A rebuild from the streams cannot bring it back (the mark refuses it).


## Built (slice B)

`GET /v1/reports/{name}` (`report.read`; period `from`..`to`, default start of this month to today, at most 366
days; filters `client`, `member`; 400 `invalid_period`, `period_too_long`, `invalid_client`, `invalid_member`; an
unknown name 404). Every report leaves out clients the caller may not see, like the Today counts.

| Report                                              | Rows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wip`                                               | per client: open jobs, billable hours logged in the period on jobs not yet `invoiced`                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `workload`                                          | per member: open jobs, planned / capacity / absence hours over the ISO weeks touching the period                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `utilisation`                                       | per member: billable hours in the period against the period's working hours less absences                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `aging`                                             | per client, bucket (`current`, `d1_30` ... `d90_plus` past due at `to`) and currency: open issued invoices                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `revenue`                                           | per currency: issued (credited left out), paid, and still unpaid of the issued, in the period                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `deadlines`                                         | per preparer, jobs due in the period: met (filed by the due date), late, missed, open                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `deadlines-at-risk`                                 | deadlines due soon or missed of open jobs, with the preparer and days left (no period)                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `aml`                                               | AML files per state (no period); also needs `aml.read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `overdue-work`                                      | AF26: open jobs past their due date, most overdue first (no period), with preparer and days late                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `deadlines-upcoming`                                | AF26: open jobs due from today to 30 days ahead (no period)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `documents-waiting`                                 | AF26: per client group, document requests sent and not completed since (`request_fact`, from `work.request.sent/completed.v1`), oldest sending and days waiting (no period)                                                                                                                                                                                                                                                                                                                                                                 |
| `response-times`                                    | AF26: per assignee, triage items done in the period (`triage_fact`): average and median hours from arrival to done, and items still assigned                                                                                                                                                                                                                                                                                                                                                                                                |
| `reply-times`                                       | AF26, behind `firm.reports`: per member and ISO week of the reply (the firm's days), first replies given in the period with the median and 90th percentile (`percentile_cont`, linear) of the hours from the first client message after the thread's previous reply to that reply (`message_fact`); totals `replies`, `medianHours`, `p90Hours` over all rows (a grouping set). A reply with no client message before it does not count; client messages more than 90 days before the period are not looked at. Test `ReplyTimesReportTest` |
| `satisfaction-by-member` / `satisfaction-by-client` | AF43, behind `firm.feedback` (404 while off for the firm): the 1 to 5 ratings clients gave in the period (`feedback_fact`, V6, from `conversation.feedback.rated.v1`, the newest `rated_at` per `feedbackId` wins), per member (the job's preparer or the reply's author) or per client group: ratings, average (two places), good (4 or 5), poor (1 or 2). Ids and scores only, never a comment                                                                                                                                            |

| `hours-billed` / `revenue-by-client` / `profitability` | AF36, behind `firm.reports` (404 while off for the firm): `hours-billed` per client the hours logged, billable and billed (billable minutes of jobs that are `invoiced`); `revenue-by-client` invoices issued in the period and paid, per client and currency (credited invoices left out, billing's `invoice-totals` as for `revenue`); `profitability` per client and currency: billable, billed and unbilled hours, the revenue issued and the revenue per billable hour. No cost rate is stored, so there is no margin. WIP is the existing `wip` report (unbilled hours; the fee amounts are in work-service, not here). Amounts missing when billing is down: the rows keep their hours and `partial` names `amounts` |

**CSV export (AF36).** `GET /v1/reports/{name}/export` (`report.read` plus the permissions of the report, flag `firm.reports`) streams the same rows as UTF-8 with a byte order mark, CRLF lines, a header from the row keys, Money as `<key>` and `<key>Currency`, no names (ids only), no totals row. A text cell that starts with `= + - @` or a tab is prefixed with `'`. `delimiter=semicolon` (default) or `comma`; `decimal=point` (default) or `comma` (needs the semicolon, as Bulgarian Excel expects). `ReportCsvWriter`; tests `ReportCsvWriterTest`, `FirmFinanceReportsTest`, `FirmReportsFlagOffTest`.

**Fees in profitability (AF24).** With `firm.time_tracking` on for the firm, `profitability` rows also hold `billableValue`, `billedValue`, `wipFees` (work in progress in fees: billable value not on an invoiced job), `unratedHours` and, for a caller with `firm.manage` only, `cost`, `margin` (billable value less cost) and `realisedMargin` (revenue issued less cost), in the row's currency; a currency with time but no revenue gets its own row. Totals add `fees.billable.<CUR>`, `fees.wip.<CUR>`, `fees.cost.<CUR>`, `fees.margin.<CUR>`. The values are not events (they carry no amounts): `MoneyReports` reads work-service's `GET /v1/time-values` with the caller's token (`HttpTimeValues`, `taxfiller.insights.work.url`, timeout 2 s), which prices entries at the rates of the day they were logged and leaves out client groups and costs the caller may not see. 404 there (flag off) means no fee fields and no `partial`; a failure or timeout keeps hours and revenue and marks `partial: [values]`. The `wip` report stays in hours; WIP in fees is `wipFees` here (AF36 rest: there is no separate billed marker for entries; billing's issued invoice moves the job to `invoiced` in work-service (`InvoicedJobsTest`), and the entries on an `invoiced` job are the billed ones, the rest of the priced billable time is WIP; the client's Reports screen shows the columns). Tests `ProfitabilityFeesTest`, `HttpTimeValuesTest`.

**Capacity (AF36).** `capacity_fact` (V7: firm, member or `''` for the firm default, weekly hours or null after a removal; the newest `updated_at` wins) is fed by `work.capacity.changed.v1` (durable `insights-work-capacity-changed`). The planner's capacity, `workload` and `utilisation` take a member's day as a fifth of their own weekly hours, else of the firm default, else of `taxfiller.insights.reports.hours-per-day`. Test `CapacityHoursTest`.

**Own rows only (AF26, AF43).** `workload`, `utilisation`, `hours-billed`, `deadlines`, `overdue-work`, `response-times`, `reply-times` and the two satisfaction reports name members: a role
holding `firm.manage` (partner) reads everyone, any other role only its own rows (the member filter is narrowed to the
caller; asking for another member is 403 `permission_missing`). `response-times` ends at the triage item's "done"; the
time to the firm's first reply is `reply-times` (from `conversation.reply.sent.v1`).

`aging` and `revenue` also need `invoice.read`, `aml` `aml.read` (asked of the guard and recorded; else 403
`permission_missing`). Money is libs/common `Money`, summed per currency only: rows carry `Money`, totals are keyed
`amount.BGN` / `amount.EUR`, BGN and EUR are never added.

`GET /v1/planner?week=&member=` (`report.read`; 400 `invalid_week`): the week's open jobs due (`job_due`), deadlines
of open jobs, one `absence` item per day away and the `meeting` items, and `capacity` per member. Meetings come from
`work.meeting.changed.v1` (durable `insights-work-meeting-changed`) into `meeting_fact` (V8: ids, instants, host, status;
never a title, place, note or name; newest event wins, a deleted meeting keeps a marked row so an older event cannot bring it
back). A `meeting` item shows on the day it starts in the firm's time zone (`startsAt`, `endsAt`), not when `cancelled` or
deleted, filtered by client access like every entry. The event names the host only (no participants), so a meeting is the
host's: `?member=` filters by host, a meeting with no client shows to its host only, and `GET /v1/today/{memberId}` lists
the member's meetings of today in `meetings` (`meetingId`, `clientId`, `start`, `end`, `status`).

**Capacity is one formula.** libs/common `WeekCapacity` (Monday to Friday at `hoursPerDay`, less absent working
days; planned = budget − time spent of open jobs due that week, never below zero) is what work-service's
`/v1/capacity` uses too; `taxfiller.insights.reports.hours-per-day` must equal work's
`taxfiller.work.capacity.hours-per-day` (both 8). Budgets come from `work.job.planned.v1`, time spent from
`work.time_entry.changed.v1` (summed per job here), absences from `identity.member.absence_set.v1` (memberships turned
into account ids through `member_directory`, from `identity.member.joined.v1`). `identity.member.absence_removed.v1`
(AF05) empties the dates of the `absence_fact` row (V4): the days count again, and the row stays so that a late or
redelivered `absence_set` does not bring the absence back.

`GET /v1/search?q=&type=&limit=` (`client.read`; 400 `query_too_short`, `query_too_long`, `invalid_type`,
`invalid_limit`): `search_doc`, PostgreSQL only (design: measure before a search cluster). The label is stored with
`lower(unaccent(label))` (trigram GIN index) and its `simple` tsvector; a document matches when it contains the query,
when the full-text words match, or when a word is close (`word_similarity` ≥ 0.5, so a typo still finds it); best
first by trigram similarity. A restricted client's documents match only for its members and roles holding
`client.restricted.read`; removed documents keep their row with the label emptied, so a replayed older event cannot
bring them back.

**Names in search (decision).** `search_doc` is the one place insights keeps names. It is fed by the search feed
`search.doc.upserted.v1` / `.removed.v1` (libs/messaging `SearchEvents`, stream `SEARCH`), whose `label` is the name or
number exactly as its source shows it unsealed in its own lists: a field the source seals at rest (a conversation's
subject and sender, an AML file's owners and answers) is never sent and so can never be searched. practice-service (client, entity, contact as `person`), work-service (job), billing-service (invoice, by number), document-service (file, by name) and conversation-service (thread) publish it (AX12 follow-up); a conversation thread has no label of its own (its subject is sealed), so it is announced as type `thread` with the fixed neutral label `Conversation`, its client group and its state (`open`, `archived`), behind conversation-service's flag `firm.conversation_search`; the hit carries `clientId`, so the app shows the client's name next to the label and opens the thread of that client, and no message content is ever in the index; a source that is down
leaves its records unsearchable until it announces them again. The stream keeps 30 days like
the other firm events: a rebuild keeps what it no longer holds.

**Money over HTTP (owner decision, 2026-12-11).** Firm events carry ids, codes and dates only, never amounts:
`billing.firm_invoice.issued.v1` names the invoice and its `dueDate`, and `invoice_fact` keeps status and days (V3 dropped
the total and currency columns V2 had added). `billing.firm_invoice.partly_paid.v1` (AX12) sets status `partial` on an issued
or partly paid invoice only: overdue, paid or credited ones stay as they are, a later overdue/paid/credited event always takes over, and
a part payment seen before the issued event keeps the row. It carries no amount; what was paid so far comes with the totals
(`paid` on `GET /v1/invoice-totals`, same currency, zero when nothing is paid) when a report is built and is never stored here
(no amount in the database). `aging` and `revenue.unpaid` count an open invoice with its total less paid (`InvoiceAmount.outstanding()`,
never below zero), per currency; `issued` and `paid` revenue (also `revenue-by-client`, `profitability`) keep the full total. Today
shows counts only. An answer without `paid` means nothing paid. The `aging` and `revenue` reports (`MoneyReports`) read the invoice facts
in a firm transaction, end it, and then ask billing-service for the totals (`GET /v1/invoice-totals?ids=`, `invoice.read`,
200 ids a call) through the `BillingTotals` port (`HttpBillingTotals`, wired in `InsightsConfig`; a fake in tests) with the
caller's own bearer token, so billing applies its own permission and client restrictions; an invoice it does not return is
left out of the amounts. Timeout `taxfiller.insights.billing.timeout-ms` (2 s, env `INSIGHTS_BILLING_TIMEOUT_MS`), address
`INSIGHTS_BILLING_URL` (default `http://localhost:8096`). If billing refuses, errors or is too slow, the report still
answers 200: no rows, the counts it can give (aging: `invoices`) and `partial: [amounts]` (the `Report.partial` list, named
as the BFF's `partial` names its sections), never a half-summed amount. Amounts stay decimal per currency and are never
added across currencies. A part paid invoice therefore shows only what is still open, as of the report; a later
part payment shows at the next report, whatever order the events came in (event order only decides the `partial` status). Tests
`PartlyPaidInvoicesTest`, `HttpBillingTotalsTest`.

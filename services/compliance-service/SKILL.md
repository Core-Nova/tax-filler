---
name: svc-compliance-service
description: Contract and rules for compliance-service, the firm's AML (ЗМИП) files (AX09) — one file per client group and review round with risk answers and the rating they give, the checks (identity, register extract, beneficial owners, source of funds, PEP and sanctions screening, rating, partner approval for high risk), beneficial owners, document references, submit/approve/reject/re-review with the partner-only and reviewer-must-differ guards, review dates, earlier review rounds, how long a file is kept and the partner's hold, answers and owners sealed at rest, the events practice-service waits for before a prospect becomes a client, the staff training log, re-review reminders and the retention of former clients' files. Use when changing an AML file, its checks, scoring, sealing, the review rules, the training log, the sweeps or the compliance events.
---

# compliance-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `compliance`), NATS JetStream. Port 8094.

**Builds alone:** `.\gradlew.bat :services:compliance-service:check`; `libs/*` only, never another service.

Contract: [openapi/compliance.yaml](../../contracts/openapi/compliance.yaml) (the spec; `ServedContractTest` compares
what springdoc sees with it). Events: `compliance.*` and the identity and
practice events it consumes in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace
architecture" tab; checks and scoring from the demo [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html)
(`AML_CHECKS`, `riskOf`).

**Legal status.** The AML rules here are engineering placeholders from the approved demo, not legal requirements:
the scoring weights and thresholds, the review intervals (low 2 years, medium 1 year, high 6 months), the register
extract's maximum age (6 months) and the retention period of a former client's files (5 years after the relationship
ends, from the design) are all `[verify]` against ЗМИП and its implementing rules before a firm relies on them; the
service names no legal basis for any of them. They are config values (`taxfiller.compliance.review.*`,
`taxfiller.compliance.retention.period`) or one replaceable bean (`RiskScoring`), never hard-coded in the services.

## Built (slices A and B)

| Record (`type`, table) | Statuses and moves (action key)                                                                                                                                                                                                                                                                                                                                                                                 | Write permission                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| AML file (`aml_file`)  | draft → submitted `submit` (every check done and a rating; else 422 `checks_incomplete` with `missing`; offered only when ready); submitted → approved `approve` / → rejected `reject` (`input.comment`); approved → rereview `rereview` (checks start again) → submitted. Submitted, approved and rejected are locked (`aml_submitted`, `aml_approved`, `aml_rejected`); only a draft is deleted (`not_draft`) | `aml.write`; approving a high rating also `aml.approve` |

Plus the parts, each a change of the file at the version read (`If-Match`, a history line naming the part): `PUT
/answers` (the rating follows), `PUT /checks/{key}`, `POST/PATCH/DELETE /owners`, `POST/DELETE /documents`. Reads need
`aml.read`. Reception and portal contacts have no AML permission.

## Rules

- **Record pattern** (libs/records), as in conversation-service: envelope, `status{key,tone}`, `actions`, `ETag` /
  `If-Match` (428 missing, 409 `record_changed`), JSON Merge Patch on the header (`lastReview`, `nextReview`, `note`;
  every other field is server-kept and ignored in a patch), `Idempotency-Key` on the create and on adding an owner or
  a document (a retry answers the file as it is now), history lines with field names only.
- **One open file per group.** A create names its client group, decided through the decision function with
  `aml.write` (a hidden restricted client is 400 `not_found` on `clientId`); a group with a `draft`, `submitted` or
  `rereview` file is 409 `duplicate` (also a partial unique index). The client never changes.
- **Rating.** `RiskScoring` (`PlaceholderRiskScoring`, the demo's `riskOf` `[verify]`): country other than BG 2, cash
  business 2, PEP 3, complex ownership 2; ≥4 `high`, ≥2 `medium`, else `low`. A politically exposed person (`pep` = `yes`: the
  client, a beneficial owner, or somebody related to one) is always `high`, whatever the score (ЗМИП чл. 35, 36, 38), so
  a partner approves, on a re-review too. Submitting, approving and reopening rate the file again from its sealed
  answers, so a rating stored by an earlier release never decides who approves. High-risk countries have no list yet
  (counsel decides it). `ratingReasons` are the answer keys that
  scored. Every change derives rating and reasons from the answers; without answers there is no rating.
- **Checks.** `id`, `reg`, `ubo`, `funds`, `pep`, `rating`, and `partner` exactly while the rating is high. A done check
  keeps `doneAt` and `doneBy`; `reg` done needs `evidenceDate` no older than the extract age (422 `extract_too_old`);
  no evidence date in the future; `partner` is ticked by the partner's approval only (400 `not_allowed`).
- **Guards.** The preparer (who started or last submitted the file) never approves or rejects it
  (`reviewer_must_differ`). A high rating is approved only by a role holding `aml.approve` (partner only in the
  catalogue): the state machine refuses with `partner_only` and the approval asks the decision function for
  `aml.approve` too, so the decision is recorded. Approving sets `approvedBy`, `lastReview` (today, Europe/Sofia) and
  `nextReview` (+ the rating's interval).
- **Earlier rounds** (V7, `AmlRounds`, `aml_round`). A re-review works on the same file; when it opens (by a member or
  the review sweep) the round before it is kept whole as it stood: answers, checks, owners, documents, rating, preparer,
  `submittedAt`, `approvedBy`, `approvedAt`, dates, note. The content is one sealed object in `sealed_content` (type
  `aml_round`, so the re-seal job covers it); the row has no update policy. `GET /{id}/rounds` (`aml.read`) reads them,
  newest first. How long the file is kept is not part of a round. Files approved before V7 have no `approvedAt`.
- **Superseded, not removed.** Taking an owner or a document off a file that was ever submitted marks it
  `supersededAt`/`supersededBy`; only a draft forgets it. A superseded part no longer changes, does not count as a
  duplicate and is not announced by the expiry alerts, but its owner is still found by `q`.
- **Kept longer, and held** (`AmlRetentionController`, `AmlRetentionService`, `RetentionPolicy`; `aml.approve`, any status, `If-Match`).
  `PUT /{id}/retention` only lengthens: `longer_term` sets a later end, at most `retention.max-extension` (2 years, ЗМИП
  чл. 67, ал. 6 `[verify]`) after the ordinary end, once for all requests; `calendar_year` counts the period from a 1
  January no later than next year's (ал. 4 and 5), also while the client is active. `keepUntil` is the later of what
  applies; `retention` holds the parts. `PUT|DELETE /{id}/hold` places and lifts a hold (`firm_decision`,
  `legal_claim`): a held file is hidden from the sweep by its policy, checked again before the delete, and a held draft is
  not deletable (`on_hold`). The hold is per file and survives the client coming back and leaving again.
- **No tipping-off** (ЗМИП чл. 80): codes, field names, history lines and error codes about keeping or holding a file say
  which date changed, never why; there is no free text, no event and no notice. Do not add a code or a comment in a
  response that names the reason (`NoTippingOffGuardTest`).
- **Sealed personal data.** The risk answers and the beneficial owners (names, identifiers, dates of birth, country,
  share) are never in `data`, history lines, events or logs: one JSON object per file in `sealed_content`,
  AES-256-GCM under the field key (`COMPLIANCE_FIELD_KEYS`, `kid:base64` like conversation-service; the development
  key is refused behind an https issuer), bound to firm, type and id, opened into a copy of `data` for the response.
  `q` is an owner's whole name or identifier, matched through keyed HMAC indexes (`ownerIndex`, never in a response),
  under every configured key (P07). Key rotation (runbook 5.2): the re-seal job (`SealedContentReseal`, every 5 min,
  `COMPLIANCE_RESEAL_*`) moves `sealed_content` rows to the active key and recomputes `ownerIndex` in the row's firm
  transaction (compare-and-set; cross-firm reads through the select-only policy `app.sweep = 'reseal'`, V3); log line
  `sealed rows by key id` and gauge `taxfiller.sealed.rows.old_key`. Test `KeyRotationTest`.
  Deleting a draft erases its sealed row.
- **Tenancy.** The firm is the token's `ws` (only with `ws_roles`: a `ws` alone is a solo workspace and behaves like no `ws`, `FirmClaims`, `SoloWorkspaceTest`). Every transaction starts with `FirmScope.bind` (`FirmTransactions`);
  every table except `outbox_event` has forced RLS on `firm_id`. The `/{id}` loader reads in the caller's firm and the
  resource carries the client, so another firm's or a restricted client's file is 404; lists leave them out.
- **Access projection.** `practice.client.access_changed.v1` → `client_access`, `practice.portal.access_changed.v1` →
  `portal_access`, `identity.member.joined.v1` / `.deactivated.v1` → `member_status` (`member_inactive` at once),
  read by the guard through `FirmScopedFacts`. Member ids are account ids (token `sub`).
- **Events** through the outbox (relay every 2 s, stream `COMPLIANCE`, `compliance.>`): `compliance.aml.submitted.v1`
  on submit (and `compliance.aml.high_risk.v1` when the rating is high), `compliance.aml.approved.v1` on approval;
  ids and the rating only. practice-service consumes the approval: with `firm.aml_required` on for a firm, a prospect
  becomes a client only after it (its `AmlGate`). Access decision records (`audit.decision.v1`) use the same outbox.
- **Flag** `firm.compliance` (default off, targeting key = firm id): off, every `/v1` route is 404
  (`ComplianceFlagGate`, before the access check). An environment turns it on with
  `COMPLIANCE_FLAGS_ENABLED=firm.compliance` until the service reads admin-service's snapshot.

## Slice B: training log, reminders, retention, screening

- **Training log** (`/v1/training-log`, table `training_entry`, not a record envelope): list newest training first
  (`member`, `year` 2000-2100, offset cursor; `aml.read`), log with `Idempotency-Key` (`aml.write`; a retry answers the
  first entry, the key with another body 422 `idempotency_key_reused`; `trainedOn` after today 400 `in_future`),
  delete by a partner (`aml.approve`; others 403 `partner_only`; another firm's entry 404 through the loader, which
  knows `training_entry` besides the record types). Entries are never edited. History lines (type `training_entry`)
  on create and delete, in `record_activity`, with no values.
- **Re-review reminders** (`ReviewReminderService`, scheduled by `SweepScheduler`): an approved file whose
  `nextReview` is within `review.reminder-lead` (30 days, a product default) gets one reminder per review date
  (`aml_review_reminder`): `compliance.aml.rereview_due.v1` (actor null) and `notify.requested` (event key
  `compliance.aml.rereview_due`, refs `amlFileId`, `clientId`) to the preparer and reviewer, those identity reported
  deactivated left out. On the date itself the system moves the file to `rereview` (`moveIn` with the system caller:
  checks start again, history actor `system`).
- **Identity document expiry** (AF33, flag `firm.aml_id_expiry`, default off; `IdExpiryService`, one batch per
  `SweepScheduler` tick; V5): an `id_card` document reference may carry `expiresOn` (any other kind: 400 `not_allowed`
  on `expiresOn`). A submitted, approved or re-review file with one warns its preparer and reviewer (deactivated left
  out) 30 days and 7 days before and on the day or later, once each (`aml_id_alert`, one row per file, document and
  threshold; a pass past a threshold sends the sharpest only): `notify.requested`, keys
  `compliance.aml.id_expiring_30|_7|_expired`, refs `amlFileId`, `clientId`, members only. No domain event. The sweep
  reads across firms through its own read-only policies (`app.id_expiry_sweep`). Tests: `IdExpiryTest` (on), the
  flag-off case in `RemindersAndRetentionTest`.
- **Retention** (`RetentionService`): `practice.client.status_changed.v1` to `former` sets `keepUntil` = that day
  (Europe/Sofia) + `retention.period` (`P5Y` `[verify]`) on every file of the client, by the system with a history
  line; becoming a client (again) removes it, while a partner's later start or end and a hold stay for the next time; a redelivery changes nothing. The sweep deletes a file whose `keepUntil` has
  passed and that nobody holds, with its sealed answers and owners, its earlier rounds, its reminders and identity document
  alerts and its history lines. Its evidence is released (below). The status and its event time are kept
  in `client_status` (V4, older or repeated events change nothing), so a file created for a client already former gets
  the same `keepUntil` on create, whichever of event and file came first (clients that became former before V4 are unknown).
- **Lost prospects and the end of a clearance** (V47): the status `lost` starts the period for every file without an end date
  `[verify]`, `prospect` (reopened) clears it except for a rejected file, and an unknown status changes nothing.
  `compliance.aml.clearance_ended.v1` (ids only) is published when a file is rejected or an approved file is deleted;
  practice-service then starts no new work for the group.
- **People who never became clients** (L1-23): a file rejected while the group is a `prospect`, or while practice-service never
  reported a status of it, gets `keepUntil` from the rejection date (ЗМИП чл. 67 does not name the start for this case
  `[verify]`). Becoming a client removes it; the end of the relationship then sets the ordinary one. An approved
  or submitted file of a prospect the firm loses gets its end date from the status `lost` (above). Test `RejectedProspectTest`.
- **Evidence** (L1-12, `EvidenceReleases`, `EvidenceReferences`): document-service holds every firm file attached to an AML
  file until `compliance.aml.evidence_released.v1` (outbox, in the transaction of the change; ids and a reason). The sweep that deletes
  a file sends `retention_ended` (document-service deletes the evidence); a reference taken off a draft, or a deleted draft,
  sends `detached` (only the hold ends). Files another AML file of the firm still references, superseded references
  included, are left out and go with the last one; a lock per firm keeps two deletions at once from both leaving them out. A held or
  prolonged file is never swept, so its evidence is not released either. No event when there is nothing to name. The BFF does not relay
  the subject. Test `EvidenceReleaseTest`.
- **Evidence nobody confirmed** (V43, `EvidenceChecks`): document-service holds a file from the mark on, before the reference exists. It asks
  about marks older than an hour (`document.evidence_unconfirmed`, durable `compliance-document-evidence-unconfirmed`); the answer
  `compliance.aml.evidence_checked.v1` says per file whether an AML file of the firm references it (superseded references count) and
  repeats the question's `markedAt`. Reads only; the same question may be answered twice. Test `EvidenceCheckTest`.
- **Sweeps across firms.** Like work-service's automation sweep: each names itself for the transaction
  (`app.review_sweep`, `app.retention_sweep`), which opens a read-only `for select` policy (`aml_file_review_sweep`,
  `aml_review_reminder_review_sweep`, `aml_file_retention_sweep`) on just the rows it looks for; every change then
  happens in a transaction bound to the file's firm. Timer `taxfiller.compliance.sweep.*` (hourly, batches of 100,
  off in tests). The sweeps run whatever the `firm.compliance` flag says: they only touch files that exist.
- **Screening.** `ScreeningProvider` with one implementation, `ManualScreening`: no PEP or sanctions list is queried;
  the member who records the `pep` check as done answers for it (`doneBy`). A list provider would replace the bean.

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

identity-service asks (`identity.firm.erasure_requested.v1`), then announces (`identity.firm.deleted.v1`,
`identity.firm.client_deleted.v1`); this service answers, deletes and confirms through libs/records `erasure`
(`config/FirmErasureConfig`, durables `compliance-identity-firm-erasure-requested`, `-deleted`, `-client-deleted`). No flag here: the
request is behind identity's `firm.data_erasure`.

- **Every table has a rule** in `repository/ComplianceErasure.kt`: deleted, goes with its parent, or stays and why. A new table needs
  one, and a firm's table needs `select guard_erased_scope('<table>'[, 'client_id']);` in its migration (from `V8`); without
  them `FirmErasureTest` fails.
- **After the mark** (`scope_erasure`) the database refuses rows of that firm or client group (SQLSTATE `TFERA`): the
  consumer drops the event, a request gets 404. Never set `app.erasure` anywhere else to get around it.
- **A client group** goes only when no AML file of it is left (`aml_retention_running`); the retention sweep deletes them when their time
  comes. A file on hold (`legal_hold`) stops the client group and the firm.
- **A whole firm** goes, but its AML files stay sealed until the period of each is over (`[verify]`, the ADR weighs the options): files
  without an end get one at the deletion (`RetentionService.firmLeaves`). Nobody can open them, the re-review and identity document
  sweeps leave them alone, the retention sweep deletes them. The confirmation says how many stay (`aml_retention`) and until when; the
  library counts again every day and confirms again when there are fewer.
- `sealed_content` is guarded against new rows only, so its keys go on being rotated.


## Tests

`TrainingLogTest` (log, retry, key reuse, filters and paging, bad input, reception, other firm, partner-only delete,
history, RLS), `RemindersAndRetentionTest` (one reminder per date with event and notification, deactivated members,
the move to re-review by the system, `keepUntil` set and removed by practice's events, the retention sweep deleting
sealed fields and history, the sweep policies read-only), `AmlFileTest` (create, retry, duplicate, permissions, other firm and restricted clients, header edits, submit and its
missing checks, locks, both guards, approval dates, high risk and the partner, rejection, re-review, delete rule,
events), `AmlPartsTest` (answers and rating, checks and the extract's age, owners sealed and found by index, idempotent
adds, documents), `IsolationAndEventsTest` (RLS, member events, portal contacts, relay), `AmlFileIntegrationTest` (TP04a: races on approve, submit and a client's second file, writes by another firm and reception, four eyes for partners, rating moves with answers; one case `@Disabled` for a known 500 in the second-file race), `AmlRetentionTest` (longer only, the limit, the calendar year, the hold and the sweep, no event), `RetentionDatesTest` (the dates alone), `AmlRoundsTest` (rounds read, sealed and unchangeable, superseded parts, everything gone with the file), `FlagOffTest`,
`ServedContractTest`, `ArchitectureTest` (layers, `@Requires`, the placeholder scoring, manual screening). Against the local PostgreSQL
`compliance` database, each JVM in a throwaway schema; made-up names, identifiers of zeros and random UUIDs only.

## Configuration schema (F02a)

`config.schema.yaml` declares every environment variable the service takes (property, type, default, secret);
`pnpm config:check` compares it with `application.yml`, the deployment, the overlays' patches and the secret templates
([docs/engineering/configuration.md](../../docs/engineering/configuration.md)). A new setting is declared there in the same change. The field keys (`COMPLIANCE_FIELD_KEYS`) are a secret and only come from the Secret.

## Record kinds (AF52)

`GET /v1/record-kinds` (`RecordKindController`, `RecordKindCatalogue`, `firm.read`, any member of the active firm, no
flag: it is code, the same for every firm) serves every kind of `RecordKinds.ALL` with `kind.lifecycle()`: the AML
file's statuses (initial first, `terminal` where no move leaves) and its four moves, from the machine `/transitions`
enforces. The service moves no file by itself (the review reminder and the retention sweep change no status), so no move
is `automatic`. `RecordKindsTest` tries every pair of statuses through the machine against the served moves.

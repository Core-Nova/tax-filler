---
name: svc-filing-service
description: Contract and rules for the tax-case service — cases per taxpayer and year, interview answers, income items, status machine and client approval. Use when changing the questionnaire flow, case states, or how documents and answers become form input.
---

# filing-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (relational core + JSONB answers).

**Builds alone:** `.\gradlew.bat :services:filing-service:check`; it depends on `libs/*` only, never on another service, and CI runs it only when it or a lib it uses changes.

## Contracts

- [openapi/filing.yaml](../../contracts/openapi/filing.yaml): cases, answers, documents and proposals
- [questions/README.md](../../contracts/questions/README.md): the interview step shape it stores answers for
- [documents/README.md](../../contracts/documents/README.md): needed documents, scanning and confirmation
- [computation/README.md](../../contracts/computation/README.md): the computation it snapshots
- [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml): the events it consumes and publishes

## Layout (W08)

Package `bg.taxfiller.filing`, one layer per sub-package (code guideline 1); the root holds only `FilingApplication`.

| Package                 | Holds                                                                                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `controller/`           | HTTP in and out only: `CaseController` (cases, interview, answers), `DocumentController` (required list, documents, proposals, confirm, typed values) and the other endpoints; each calls one service method                  |
| `service/`              | Business rules and transactions: `InterviewService`, `CaseDocumentsService`, `DocumentConfirmationService`, `ProposalIntake` (document events to proposals), `FieldValues` and `FieldCorrections` (pure checks), and the rest |
| `repository/`           | SQL, one aggregate each: `CaseRepository` (`tax_case`, `answer`; rows read by `TaxCaseRows`), `ProposalRepository`, `ItemRepository`, …                                                                                       |
| `entity/`               | Row shapes that do not leave the repository/service boundary                                                                                                                                                                  |
| `dto/`                  | Wire shapes of `contracts/openapi/filing.yaml`: `CaseDtos` (`CaseResponse`, `InterviewResponse`, …), `DocumentDtos`, …                                                                                                        |
| `model/`                | Domain types: `TaxCase`, `ApprovalMark`, `UsageMarker`, `Proposal`, `Item`, `DocumentValues`, `WriteContext`, …                                                                                                               |
| `mapper/`               | Pure model to DTO functions: `InterviewMapper`, `DocumentMapper`, …                                                                                                                                                           |
| `client/`               | Other services behind interfaces: `EngineClient` (`HttpEngineClient`), the jurisdiction, deadline and billing clients                                                                                                         |
| `event/`                | JetStream consumers and publishers that call a service: `DocumentEventConsumer`, `CaseUsageEvents` (`NatsCaseUsageEvents`), the outbox relay, …                                                                               |
| `config/`               | Wiring and properties: `FilingProperties`, `EngineClientConfig`, `UsageEventsConfig`, …                                                                                                                                       |
| `crypto/`, `migration/` | Field encryption and the start-up data migration                                                                                                                                                                              |

`ArchitectureTest` enforces it: the shared layer rules (frozen store, empty) plus the module's own rules (root package,
repository never sees a service, controller or DTO; controllers never reach clients, repositories or entities; mappers and
models depend on no service, repository or client).

## Responsibilities

- Own the **tax case**: one taxpayer, one tax year, one form family.
- Store interview answers and typed income/relief items with provenance.
- Hold taxpayer tax identity (names, ЕГН/ЛНЧ, address, IBAN), field-encrypted.
- Drive the interview by asking tax-engine "what next?" and persisting answers.
- Accept extracted document fields from document-service as _proposals_; they
  become case data only when the user (or accountant) confirms them.
- Case status machine, including client approval of accountant-prepared returns.
- Store each computed result as an immutable snapshot with the rule-pack version.

## Model

```
tax_case(id, taxpayer_id, country, tax_year, currency, status, pack_version, rule_pack_version, kind,
         original_case_id, original_version, workspace_id, prepared_by, created_at, updated_at, version)
   -- one original per (taxpayer_id, country, tax_year); corrections beside it (PV20, CY09)
taxpayer_details(case_id, names, details_enc/details_kid/details_schema_version, phone, email, details_jsonb,
                 egn_enc/egn_kid, iban_enc/iban_kid, address_enc/address_kid, ... until the CY10 contract step)
   -- replaces the planned taxpayer_identity; the sealed details document (CY10), see "Taxpayer details"
answer(case_id, question_key, value_jsonb, source, answered_by, answered_at, obsolete_at)   -- obsolete_at: PV17, kept but not used
item(id, case_id, kind, payload_jsonb, source_document_id, confirmed_by, confirmed_at)
   -- kind: employment | freelance | rent | sale | dividend | relief_children | ...
computation(case_id, case_version, rule_pack_version, rule_pack_checksum, result_jsonb, computed_at)   -- pk (case_id, case_version)
approval(case_id, computation_id, approved_by, approved_at)
```

### Case history (PV18)

`case_history(id, case_id, seq, kind, subject, actor_id, case_version, occurred_at, old_enc/old_kid, new_enc/new_kid)`
(V16, expand-only, `on delete cascade` so erasure removes it). It is **not** the outbox (`outbox_event` carries events with
ids and counts, never values); the table name `case_event` was left alone to avoid confusion with `CaseEventRecorder`.

- **One row per change**, written by `CaseHistoryRecorder` (`event/`, `SealingCaseHistoryRecorder`) in the transaction of
  the change, so a failed or rolled-back change leaves none. `CaseHistoryRepository.append` demands a transaction
  (`MANDATORY`), takes the case row lock and numbers the entry `max(seq) + 1`: numbers are per case, gap-free, from 1
  (unique `(case_id, seq)` as backstop).
- Kinds (`HistoryKind`): `answer_set` (subject = question key; old and new value), `answer_obsoleted` (an answer the engine
  reports obsolete is kept and marked, PV17; its value as old), `answer_cleared` (reserved for a real removal; none yet), `details_changed` (subject `details`; the whole details before and after),
  `document_confirmed` (confirm of a proposal or typed entry; subject `docType:documentId`; values before and after),
  `document_removed` (subject = document id; old values), `document_requested`, `document_request_cancelled`,
  `document_request_item_dismissed` (N12, subject = request id or `requestId:itemId`; kinds and reason codes only), `version_restored` (PV19, V20; subject = the restored version), `status_changed` (subject `status`; old and new status, for a
  transition and for the automatic drop to `in_progress`; never the client's note), `computation_stored` (the call that
  stored it; new = `{caseVersion, rulePackVersion}`, never the result).
- `actor_id` is the token's `act.sub` else `sub`; `occurred_at` comes from the injected `Clock`; `case_version` is the
  version after the change.
- **Sealed:** old and new values are always stored sealed with `FieldCipher` (AES-GCM bound to case id and the column name
  `old_enc` / `new_enc`; renaming a column makes stored values unreadable), whatever they are, because answers, details and
  document values can carry personal data. The `subject` is a stable key and never a personal value.
- **Read model:** `CaseHistoryService.events(caseId, principal)` returns the opened events in order. It needs `case.read`
  and `case.personal.reveal` (the taxpayer in person), as it shows personal values whole. It has no endpoint.
- **Actor role (PV19, V20 `actor_role`):** every new entry records in what capacity the actor acted, from the request's
  principal (`RequestActorRoleSource`): `owner` (in person), `delegate` (`act` claim), `staff` (break-glass claim),
  `system` (no request: consumer, scheduler). Older rows have none; the timeline derives `owner` when the actor is the
  taxpayer, else `delegate`.

### History, compare and restore (PV19)

`controller/CaseVersionController`, `service/CaseVersionService`, `service/VersionDiffs` (pure), `service/SealedHistoryValues`.

- `GET /v1/cases/{id}/history` (`case.read`): the timeline, oldest first: `seq`, `kind`, `at`, `caseVersion`, `subject`,
  `actorRole`, and `statusFrom`/`statusTo` for `status_changed`; never a name or another value. `complete` is false when
  replaying the history does not give the answers stored now (answers older than the history): compare then shows only
  what the history holds and restore is refused.
- `GET /v1/cases/{id}/versions/{from}/compare/{to}` (`case.read`): the answers in force at a version are the history's
  `answer_set` values up to it minus `answer_obsoleted`/`answer_cleared`; diffs by key (`added`, `removed`, `changed`).
  Form rows (`formRows` of the stored computation) are compared when both versions have a stored result, by code, amounts
  as decimals; else `formRows` is absent and `versionsWithoutComputation` names the versions. 0 to the current version,
  else 404 `version_not_found`. A delegate's comparison writes `case.data_accessed` (`answers`, plus `computation` when
  rows are compared), as the interview and the computation do.
- `POST /v1/cases/{id}/restore` `{version}` (`case.write`; a delegate within the grant may; the data lock refuses a
  locked case, 403 `case_locked`): one transaction: `CaseRepository.bumpVersion` (the ordinary `bumpAndDrop`, so a ready,
  prepared, awaiting or approved case drops to `in_progress`, approval marks cleared, `case.status_changed`), a
  `version_restored` entry (subject = the version, new = `{fromVersion, changed}`), `writeAnswer` for each answer that
  differs (`answer_set`) and `markAnswersObsolete` for answers not in force then (`answer_obsoleted`, kept). Without
  `If-Match` the version read is expected (409 `case_changed` when someone changed it in between). 409
  `nothing_to_restore` (same answers), `history_incomplete`; 404 `version_not_found` (not earlier than the current).
  Documents and details are not restored; answers are not re-validated (the next interview step marks what no longer
  applies).
- Tests: `CaseVersionTest`, `VersionDiffsTest`.
- Not recorded: the interview's outcome and rule-pack version (derived, no version bump), usage markers, reads.

### Jurisdiction of a case (CY09)

A case is pinned to a **country, tax year and pack version** (V22). `country` (ISO 3166-1 alpha-2; every older case is
BG), `pack_version` (the pin), `kind` (original / corrective, PV20) and `workspace_id` (null for a personal case; the seam
for accountant workspaces, AC03, which will set it when a workspace opens a case for a managed taxpayer; nothing writes it
yet) are columns of `tax_case`.

### Taxpayer (AC01)

Every case belongs to a taxpayer (identity-service, table `taxpayer`): `tax_case.taxpayer_id`. A person's own taxpayer has
their account id, so every existing value already is one (V25 only documents it); a managed taxpayer's id is the `sub` of a
custodian token and its cases carry `workspace_id`. `taxpayer_details.taxpayer_id` (V25: nullable, backfilled from the case,
filled on insert by the trigger `taxpayer_details_fill_taxpayer`; NOT NULL next release, `db/next-release/
taxpayer_details_taxpayer_not_null.sql`) keys every details row by the taxpayer too.

Access is decided on the taxpayer: `CaseResources.of` gives the case's taxpayer as the resource owner. With flag
`accountant.taxpayer_access` (default off; `FILING_FLAGS_ENABLED`, `config/FlagConfig.kt`, targeting key the taxpayer) the
resource also carries the case's `country` and `workspace` (`tax_case.workspace_id`): the decision function then lets the
custodian of that workspace (AC05 token, `ws` = the workspace) work on a managed taxpayer's case, refuses a custodian of
another workspace (`workspace_mismatch`) and holds a grant to its countries (`grant_country_mismatch`). Off, the resource is
as before AC01. Tests: `TaxpayerAccessTest` (flag on: own, other person, custodian, other workspace, other client,
accountant in person, delegate, revoked grant, countries, details key), `TaxpayerAccessOffTest`, `TaxpayerKeysBackfillTest`.
**Opening a managed taxpayer's case (AC06).** `POST /v1/cases` is decided in `service/CaseOpeningAccess` (the controller is
`@DecidedInService`): the taxpayer in person as before (`case.manage` on the own account; a delegate is refused with
`owner_in_person_required`). With `accountant.taxpayer_access` on for the taxpayer, a custodian token (actor, no grant, `ws`)
may open too: an existing case is returned when `case.read` allows it (its workspace; another workspace
`workspace_mismatch`, a personal case 404); a **new** case is `case.create` on the taxpayer's record in the token's workspace
with the season's slots as facts (condition `slotAvailable`), read from billing-service's counter
`GET /v1/workspaces/{id}/slots/{season}/facts?taxpayerId=` with the caller's token (`SlotFactsSource`, `client/BillingSlotFacts`,
`config/SlotConfig`, `taxfiller.filing.slots.billing-url` = `BILLING_URL`, 3 s). No usable answer (a 4xx, billing's flag off)
refuses with `slot_limit_reached`; billing down is 503 `slots_unavailable` and nothing is opened. The new case gets
`tax_case.workspace_id`, and its `case.created` carries `workspaceId` and `taxpayerId` (`WorkspaceCaseCreated`), from which
billing counts the slot (AC08). Flag off: a custodian is refused as before (404). billing-service answers the custodian
token on the facts route only, for the taxpayer in the token and its workspace (billing SKILL, "Custodian on the facts
route"). Tests: `CustodianCaseOpeningTest` (also over HTTP: the custodian's own token reaches a stand-in of billing's
facts route), `CustodianCaseOpeningOffTest`. No migration (`workspace_id` is V22).

- **Opening** (`POST /v1/cases`, `service/CaseOpeningService`): `country` and `taxYear` are optional. The list of
  jurisdictions is tax-engine's pack registry, `GET /v1/jurisdictions` with the caller's token (`client/TaxEngineJurisdictions`,
  `model/JurisdictionSource`), kept per caller (`sub`, because country flags are per caller) for
  `taxfiller.filing.jurisdictions-ttl` (default 30 s, `client/CachedJurisdictions`, at most 10 000 callers). A missing
  country is the registry's default, a missing year the default's year (or the newest open year of the named country).
  Not listed: 400 `jurisdiction_not_supported` (unknown or malformed country, or one whose flag is off for the caller) or
  400 `tax_year_not_supported` (listed country, unlisted year). An existing case of the taxpayer there is returned, also
  in a `closed` year (existing cases, late and corrective returns, reprints); a **new** case needs an `open` year, else
  409 `jurisdiction_not_open`. With both fields named an existing case is returned without asking the registry. When
  the registry cannot be read: 503 `engine_unavailable`, nothing stored, no built-in fallback list and no stale entry
  (a year an admin closed must stop taking cases). The old `supported-years` setting is gone.
- **Closed years** `[verify]`: Bulgarian law allows a late annual return (with a fine, ЗДДФЛ чл. 80; skill
  bg-deadlines-and-penalties) and corrections within the limitation period (ДОПК, 5 years `[verify]`), so a year stays
  `open` in the registry while late returns are allowed; `closed` is the admins' decision that the period is over. A
  correction of a filed case is not gated by the registry here (it belongs to an existing case; the correction window
  is informational, PV20); gating it on a closed year is left open.
- **Pin.** A new case stores the registry entry's `packVersion` and `currency`. The compute and missing bodies carry the
  pin (`CaseInput.packVersion`; an older case without one sends `rule_pack_version`). `rule_pack_version` keeps its
  QX04 meaning: the version the engine last answered with, moved by every interview step; that step also pins a case
  that has no pin yet (backfill: V22 copied `rule_pack_version` into `pack_version`; a case without either is pinned to
  the version in force at its next interview step). A pinned case keeps its pin.
- **Pin versus the engine.** tax-engine serves only its image's version of a year (loading pinned versions is CY08).
  When a computation comes back with another `packVersion` than the pin, it is stored with the version that produced
  it (rule 4), a warning `pack_version_not_served: <country>/<year> pinned <v> computed with <v>` is logged (pack data
  only, no case or person), and the computation response carries `pinnedPackVersion` and `packNotice:
pack_version_not_served` (`StoredComputation.packNotice`). The case is not refused: refusing would stop every running
  case at each pack release until CY08.
- **Currency** is the pack's (CY06), set from the registry entry and never editable. The database keeps only the ISO
  4217 shape (`tax_case_currency_iso`); the BGN/EUR-by-year rule left the table (it was Bulgarian law).
- **Uniqueness.** `tax_case_one_original_per_jurisdiction` (taxpayer, country, year) where `kind = 'original'`.
  Corrections cannot be unique per (taxpayer, country, year, kind): PV20 allows several in a row, one open at a time
  (`tax_case_one_open_correction`). Expand-then-contract: the PV20 index `tax_case_one_original` (taxpayer, year) and the
  `country` default `'BG'` stay for one release because the previous release inserts without a country and names that
  index in `on conflict`; dropping both is the next release's contract step. Until then one original per taxpayer and
  year holds across countries.
- **Corrections** copy the original's country, pin, served version, currency and workspace (`CorrectionRepository`).

**Engine calls (CY05).** `HttpEngineClient` calls tax-engine on `/v1/{country}/{year}/...` with the case's country and
year (`TaxCase.jurisdiction`); so does the correction-window client (`CorrectionWindowSource.windowOf(jurisdiction)`).
The deadline reminders work per tax year, not per case, and use `taxfiller.filing.country` (`FILING_COUNTRY`, default
BG), which no longer decides anything about cases. Events (`case.*`) and the scan subject do not carry the country yet
(document-service publishes on its own `SCAN_COUNTRY`).

## Status machine

The diagram is the target machine; "Enforced today" below says what exists.

```
draft → in_progress → ready_for_review → (awaiting_client_approval →) approved
      → filing → filed → closed
prepared | approved → filed            (PV20: "I have filed it", the taxpayer in person)
any pre-filed state → abandoned
filed → correcting → filed            (not used: a correction is a new case, see "Corrective returns")
```

- `awaiting_client_approval` is meant for a return an accountant prepared ("send to the client"); since PV11 the
  endpoint lets any holder of `filing.prepare` send it (an accountant's delegated token with `filing:prepare`, or the
  owner), so `prepared_by` is not checked.
- `approved` binds to one case version (the version pins the data, so the computation of that version). Any later
  change to answers, items or details drops the case back to `in_progress` and voids the approval (PV11, journey 13).
- Only the taxpayer in person (`filing.approve`: `sub` with no `act` claim) may approve or send back.
- **Approval marks (N07, V18).** `tax_case.prepared_by`/`prepared_at` are set by the move to `awaiting_client_approval`
  (actor `act.sub`, else `sub`; the time from the injected `Clock`) and an older approval is cleared there;
  `approved_by`/`approved_at` (the client's `sub`) by the move to `approved`. Both pairs are cleared by every drop to
  `in_progress` (`bumpAndDrop`: answer, typed or confirmed document, document removal, details) and by the client's
  send-back (`CaseRepository.markApproval`). Served as `Case.preparedBy`, `preparedAt`, `approvedBy`, `approvedAt` (ids
  and times, never a name). Test: `ApprovalMarksTest`.

### Enforced today (I12)

- Statuses (`CaseStatus`, migration V7 widened the check constraint; old rows keep their values):
  `in_progress`, `ready_for_review`, `prepared`, `awaiting_client_approval`, `approved` (PV11), `filed` (PV20) and
  `abandoned` are **reachable**; `filing`, `correcting`, `closed` are defined with their transitions but **no endpoint
  reaches them yet** (phase N).
- `CaseTransitions` holds four tables, all unit-tested: `ALLOWED` (the whole machine), `VIA_ENDPOINT` (what the
  endpoint may do), `DROPS_ON_CHANGE` and `permissionFor` (what a move needs besides `case.write`). Everything outside
  the endpoint table is 409 `illegal_transition` with `detail` `from=<status> to=<status>`, a move to the status the
  case already has included; this is checked before the extra permission.
- `POST /v1/cases/{id}/transitions` `{ "to": "<status>" }`, `If-Match: "<version>"` (stale: 409 `case_changed`):
  - `in_progress` to `ready_for_review` only when `GET /v1/cases/{id}/missing` is empty, else 409 `case_not_complete`
    (the delegate then also needs `case:read`);
  - `ready_for_review` to `prepared`, refused while a stored detail has to be corrected (409 `case_not_complete`, `reason` its
    code; the two moves that need an empty list name it too) (V40: with `billing.plan_performance` on, recorded for billing's paid plans in the
    same transaction, see "Paid plans: full performance");
  - **client approval (PV11):** `ready_for_review` or `prepared` to `awaiting_client_approval` ("send to the client"):
    `filing.prepare` (delegate scope `filing:prepare`) and an empty missing list (409 `case_not_complete`; the delegate
    also needs `case:read`); `awaiting_client_approval` to `approved`: `filing.approve`, in person (delegate: 403
    `owner_in_person_required`); `awaiting_client_approval` to `in_progress` ("send back"): `filing.approve` in person,
    with an optional `note` (at most 500 characters; a note with any other move is 400 `validation_failed`), stored in
    `tax_case.status_note_enc` (V12, sealed with `FieldCipher` since V13), returned as `Case.statusNote` and cleared by the next status change; never in an event
    or a log. The extra permissions are decided on resource type `case.status` (`CaseAccessService.requireStatusChange`);
  - `in_progress`, `ready_for_review`, `prepared`, `awaiting_client_approval` or `approved` to `abandoned`: the taxpayer
    in person only (`case.manage`, in-person; delegate: 403 `owner_in_person_required`). `abandoned` is terminal.
  - **`prepared` or `approved` to `filed` (PV20, "I have filed it"):** the taxpayer says they filed the return with the
    NRA themselves (submission-service only prepares). `filing.submit` in person (delegate: 403
    `owner_in_person_required`) and a stored computation for the case version (409 `computation_missing`); sets
    `tax_case.filed_by`/`filed_at` (V21, served as `Case.filedBy`, `filedAt`). The move into `filing` is still unreached.
  - Authorization: `case.write` on resource type `case.status` (owner, or a delegate with `case:write` for that year; the
    data lock does not apply to a status change). An unknown status is 400 `unknown_status`.
- **A transition does not bump the case `version`.** The version pins the case data (answers, items, details); the status is
  not data. A reviewed version V stays V through `ready_for_review` and `prepared`, so submission-service's
  `case_changed` check compares against the same V it saw at review. Writing the status is a separate update that holds the
  row lock and never touches `version`.
- **Automatic drop:** every data write (answer, typed document, proposal confirmation, details save) goes through
  `CaseRepository.bumpAndDrop`, which locks the row, bumps the version and, for a case in `ready_for_review`, `prepared`,
  `awaiting_client_approval` or `approved`, sets `in_progress` in the same transaction and records `case.status_changed`
  (from `approved` this voids the approval, journey 13). A case in `abandoned` refuses data writes with 409
  `case_not_editable`; one in `filing`, `filed` or `closed` is refused earlier by the decision function (403
  `case_locked`).
- **Lock decision (PV11).** `CaseResources.LOCKED` is `filing`, `filed`, `closed`: only a case being filed or filed is
  locked for data writes. `awaiting_client_approval` and `approved` are **not** locked: a write by the owner or a
  delegate with `case:write` is allowed and drops the case to `in_progress` (journey 13: approval voided, filing blocked
  until approved again). Before PV11 `approved` was locked, which contradicted the drop rule.
- The only explicit move back to `in_progress` is the client's send-back; otherwise the drop does that.
- Note for the target machine (phase N): filing starts from `approved`.

### Freeze of a filed return (PV20)

A `filed` case is frozen: every data write is 403 `case_locked` (the lock above), every status move from it is 409
`illegal_transition`, and reads change nothing: the interview read does not tidy (no obsolete marks, no pack version
or outcome update; `ReadOnlyCallers.isFrozen`), and `GET .../computation` and `.../missing` compute but do not store.
Its answers, details, document values, stored computation, history and preparations (with the PDF) stay readable.
Test: `CorrectionTest`.

### Corrective returns (PV20, V21)

- A correction is a **new `tax_case` row**: `kind` `corrective` (else `original`), `original_case_id` and
  `original_version` = the case it corrects and that case's version. The corrected case stays `filed`. The unique
  `(taxpayer_id, tax_year)` constraint is replaced by the partial index `tax_case_one_original` (originals only);
  `tax_case_one_open_correction` allows one correction per corrected case that is not `filed`, `closed` or `abandoned`.
- `POST /v1/cases/{id}/corrections` (`filing.prepare` on resource type `case.status`, so the filed case's lock does not
  apply; owner, or a delegate with `filing:prepare` for that year) → 201 the new case. Refused with 409
  `case_not_filed`, `correction_already_open` or `not_latest_return` (only the newest return of the year can be
  corrected, so a filed correction is corrected by the next one). In one transaction (`CorrectionPrefill`): version 1,
  history `correction_started` (subject = the corrected case id), the answers in force, the details (opened and sealed
  again for the new case id) and the stored document values; not copied: computations, pending scans or proposals,
  document requests, approval marks. Event `case.created` as for any case; the log holds ids only.
- **The case of the year** (`POST /v1/cases`, `CaseRepository.currentOf`): the newest correction that is not abandoned,
  else the original, so the existing client flow continues on the correction. `GET /v1/cases` lists newest first per
  year.
- `GET /v1/cases/{id}/correction` (`case.read`, no-store) → `CorrectionState`: the link, `openCorrectionId`, `canStart`
  and `blockedBy`, and the deadline `phase` from the rule pack (`client/TaxEngineCorrectionWindows` reads tax-engine's
  `GET /v1/{country}/{year}/deadlines` `corrections` with the caller's token; `taxfiller.filing.correction-rule-key`):
  `replaces_original` until the filing deadline, `one_correction` until the correction limit, `nra_procedure` after it,
  `unknown` when the engine does not answer. **The phase never refuses**; `noticeRequired` (every phase but
  `replaces_original`) makes the client show "check the deadline with the NRA". The dates are `[verify deadline]` in
  the pack. No date is in this service.

### Outbox and events (I15)

- Table `outbox_event(id, subject, payload jsonb, created_at, published_at, attempts, next_attempt_at)` (V7). Rows are
  written by `CaseEventRecorder` **in the transaction of the change**: a rollback leaves no row.
- `OutboxRelay` (`event/`), run by `OutboxScheduler` every `taxfiller.filing.outbox.interval-ms` (default 2 s) when
  `taxfiller.filing.outbox.relay-enabled` is true (default; tests set it false and call `runOnce()`). It takes due rows in
  creation order with `for update skip locked`, publishes to the `FILING` stream with the row id as `Nats-Msg-Id`
  (JetStream de-duplicates a double publish), sets `published_at`, and on failure sets `attempts + 1` and
  `next_attempt_at = now + min(5 s * 2^attempts, 15 min)`, stopping the batch. Order is kept per pass; a row in backoff
  can be overtaken by later rows, so consumers order by `occurredAt` and `version`. Published rows are purged after 7 days.
  It logs subject, attempts and the exception class, never a payload.
- Events (shapes in `contracts/asyncapi/events.yaml`; ids, statuses, versions and counts only):
  `case.created` (same payload as before, now through the outbox; the old after-commit publish was removed),
  `case.status_changed` (`from`, `to`, `version`, `actorId` = `act.sub` else `sub`, `occurredAt`; transitions and automatic drops),
  `case.data_accessed` (`taxpayerId`, `actorId`, `category` = `details` | `computation` | `documents` | `answers`; only when
  a token with `act` reads `GET .../details`, `.../computation`, `.../documents`, `.../proposals/{id}` or `.../interview`; one
  event per request, written before the read, never a value),
  `case.awaiting_approval` and `case.approved` (PV11, `CaseApprovalStep`: `taxpayerId`, `version`, `actorId`; written
  with the `case.status_changed` of the same move, never the note). notification-service e-mails the client on
  `case.awaiting_approval` (template `return_awaiting_approval`, flag `email.accountant_network`),
  `case.documents_requested` (N12, `CaseDocumentsRequested`: `taxpayerId`, `requestId`, `itemCount`, `actorId`; once per
  new request, in its transaction; never the kinds or notes; notification-service e-mails the client, template
  `documents_requested`).

### Paid plans: full performance (V37, V40)

billing-service records a person's paid plan purchases (flag `billing.withdrawal`); after an early start the right of
withdrawal ends once the service is performed in full (ЗЗП чл. 57, т. 1 `[verify]`, engineering reading, not legal
advice). **What counts (V42, billing decides it): a plan for a term is performed only at the end of its term, whatever was
prepared meanwhile; a one-return plan only by the return of the year and country it was bought for.** For that one-return
plan the moment is when the return is prepared (V40, `[assumption]`, owner not reached), i.e. the move `ready_for_review` → `prepared` (`CaseStatusService.transition`; the BFF makes it once
submission-service stored the PDF of the reviewed version). Not the move to `awaiting_client_approval` (an accountant's
send-to-client, which has no paid plan of the person's), not approval, not `filed`.

- **Which purchase.** A purchase carries no tax year or country, so filing does not name one: it says "account X's return
  for year Y in country Z was prepared at T" and billing marks the one-return purchases of that very year and country
  (`POST /v1/internal/accounts/{accountId}/plan-purchases/performance`, call map `filing-prepared-return`, scope
  `plan-performance:write`, `aud` billing-service; billing SKILL, "Full performance"). The account is the case's
  `taxpayerId` (a person's plan belongs to their own account; a workspace's managed taxpayer has none, and billing
  answers with nothing marked). The V37 route by purchase id stays in the adapter, unused.
- **Flag** `billing.plan_performance` (default off, targeting key the taxpayer): off, nothing is recorded or sent.
- **When.** `FlaggedPreparedReturns` (port `PreparedReturns`) writes `plan_performance_due` (V30: case id, account id,
  tax year, country, `prepared_at`, attempts, `next_attempt_at`, `done_at`, `outcome`; one row per case, cascade with
  the case) **in the transaction of the move**, so a rollback leaves nothing and the move never waits for billing.
  Preparing the same case again resets its row (due again; billing keeps each purchase's first mark, so this is
  idempotent and also marks a plan bought between the two preparations).
- **Sending.** `PlanPerformanceSender` (`service/`), run by `PlanPerformanceJob` every
  `taxfiller.filing.plan-performance.interval-ms` (10 s) while `sender-enabled` (default true; tests false and call
  `runOnce()`), claims due rows in one statement with a 2-minute lease (`for update skip locked`, so replicas never send
  the same row and no transaction is open during the HTTP call), calls billing through `PlanPerformanceRecorder`
  (`client/BillingPlanPerformance`, filing's client token, 3 s timeout) and closes the row: `sent` (billing answered,
  0 or more plans marked), `not_taken` (billing answered 400, 404 or 409: its flag off for the account, a refused body;
  not sent again) or `gave_up` after `max-attempts` (72) failures. A failure (billing down, 5xx, 401/403/429, no token,
  no client configured) is retried after `base-backoff-seconds * 2^attempts` (30 s), capped at `max-backoff-seconds`
  (1 h), and the pass stops. Closing a row is guarded by its `prepared_at`, so a case prepared again while a call was in
  flight stays due. Closed rows are purged after `retention-days` (30). Logs: outcome, attempts, a code and the count
  marked, never an id; `retry` and `gave_up` go to error tracking (`DeliveryFailures`, source `outbox`, name
  `plan-performance`), `not_taken` does not.
- Tests: `PlanPerformanceTest` (flag on: the move records the row and billing, a stand-in, is told afterwards with the
  case's own taxpayer as the account; billing down never fails the move and the row is retried; preparing again keeps
  one row and sends again; billing's 404 closes it as `not_taken`; other moves record nothing),
  `unit/PlanPerformanceSenderTest` (flag off records nothing, sent once, retry with backoff, not taken, given up),
  `BillingPlanPerformanceTest` (both routes, which 4xx are retryable, no client configured), `CaseStatusServiceTest`
  (only the move to `prepared` is recorded).

## API

- `POST /v1/cases`, `GET /v1/cases?taxpayer=`, `GET /v1/cases/{id}`
- `GET /v1/cases/{id}/interview/next` → next question(s) from tax-engine
- `PUT /v1/cases/{id}/answers/{key}`
- `GET /v1/cases/{id}/answers` → case and stored answers, a pure read (PV13b): no engine call, nothing written
- Break-glass (PV13b, `model/ReadOnlyCallers.kt`): a token with claim `bg` lists the cases of `bg.sub` in `GET /v1/cases`
  (each still decided, `breakGlass` condition) and writes nothing on any read: the interview tidies (obsolete marks,
  pack version, saved outcome) only for the owner in person or a delegate with `case:write`, and a computation computed
  for a break-glass read is returned without being stored (no history entry). Test `BreakGlassReadTest`.
- `GET/POST/PUT/DELETE /v1/cases/{id}/items`
- `POST /v1/cases/{id}/proposals/{documentId}/confirm` — accept/correct extracted fields
- `POST /v1/cases/{id}/proposals/confirm-many` — K19, flag `documents.broker_csv` (404 while off for the case's taxpayer): confirms
  the pending proposals of up to 500 documents (the trades of a broker CSV import, one document each) with the values they hold,
  in one write and one version bump (`If-Match` as for confirm). Per document: no proposal yet → `waiting`, confirmed before →
  `alreadyConfirmed`, a warning (`year_mismatch`), not pending, or a value the engine's field list refuses → `refused` with the
  code and field key, left pending; keys the type does not have are left out, as the confirm screen leaves them out.
  `BulkConfirmationController` → `BulkConfirmationService` (reuses `DocumentConfirmationService.validated`); `BulkConfirmationTest`.
- `PUT /v1/cases/{id}/documents/{documentId}/placement` `{docType}` — TX21: where the person puts a scanned document, whatever the
  scan read (`DocumentPlacementService`, columns of V33 on `proposal`). The type read stays in `readType`; nothing moves without this
  call. The same type as read clears the question; another one keeps the document there, and its values are then typed (confirm is
  409 `proposal_not_confirmable`, because they are the values of another type). 400 `doc_type_required`, 404 `proposal_not_found`,
  409 `proposal_already_confirmed`. The list below carries `placedType` and `outsideReturn` (a type the return does not use).
  Tests: `DocumentPlacementTest`, `DocumentPlacementServiceTest`.
- `GET /v1/cases/{id}/documents` — documents with a proposal or stored values, by source
  (`SCANNED` / `TYPED`), status and warnings; no field values except the short `label` (contracts/documents/README.md)
- `GET /v1/cases/{id}/documents/fields/{docType}` (the engine's field list, with `choice` options),
  `GET /v1/cases/{id}/documents/{documentId}/values` (stored values, to edit) and
  `DELETE /v1/cases/{id}/documents/{documentId}` (items and proposal; moves the version) — one document at a time for
  employers, sold properties and donations (J08, `DocumentEntryController`/`DocumentEntryService`). The list
  `GET /v1/cases/{id}/documents` adds `label` (value of the type's `labelField`, at most 80 characters): the one field
  value it carries. A `choice` field accepts only its `options` (`invalid_choice`).
- `GET /v1/cases/{id}/details`, `PUT /v1/cases/{id}/details` — "Your details" (I10), see below
- `GET /v1/cases/{id}/computation` — the computation of the current case version, stored with its rule-pack
  version (I11); `GET /v1/cases/{id}/missing` — the "to finish" list (I13). There is no separate `POST .../compute`
  or `computations/latest`: the GET computes when no result exists for the current version.
- `POST /v1/cases/{id}/transitions` — status change (I12), see "Status machine"; client approval (send to the client,
  approve, send back) is three moves of it (PV11), not separate routes
- AF57, AF60 (a firm's client): `POST /v1/cases/firm-client`, `GET /v1/cases/{id}/progress`,
  `POST /v1/cases/{id}/submit`, `GET /v1/cases/{id}/summary`, `POST /v1/cases/{id}/paid-note`; see "Questionnaire of a
  firm's client" below

Writes use optimistic concurrency (`If-Match` on `version`): the taxpayer and
the accountant may have the same case open.

## Events

Consumes: `document.extracted`, `practice.portal.access_changed.v1` (AF57, durable `filing-practice-portal-access`), `filing.recorded` (planned), `identity.grant.revoked.v1` (PV11, see below),
`user.deleted`, `user.consent_decided` (V13, "Health data consent" below).
Publishes (outbox, I15): `case.created` (with `workspaceId` and `taxpayerId` for a workspace's case, AC06), `case.draft_expiring` and `case.deleted` (V17, the draft purge; V49, its owner's deletion), `case.health_data_erased` ("Health data consent" below), `case.status_changed`, `case.data_accessed` (for audit; deprecated since PV08,
still written), `user.erasure_completed`, and `audit.decision.v1` (PV08: every access decision, written by libs/web's
`PermissionGuard` through `OutboxDecisionRecorder` on this outbox; a missing case is recorded as `not_found` by
`CaseAccessService`; the relay's publisher also makes sure of the `AUDIT` stream; see
[contracts/events/audit.md](../../contracts/events/audit.md)), `case.awaiting_approval` and `case.approved` (PV11),
`case.documents_requested` (N12). AF57: `case.created`, `case.status_changed`, `case.awaiting_approval` and
`case.approved` of a firm's client's case carry `firmId` (`case.created` also `firmClientId` and `taxpayerId`); AF58:
`case.answers_changed` (`caseId`, `taxYear`, `firmId`, optional `firmClientId`; ids only) for every saved answer of a firm's client's case, flag
`portal.questionnaire` (`case.answered` stays the first answer of any case, for the usage counters). AF60:
consumes `work.job.status_changed.v1` (durable `filing-work-job-status-changed`, stream WORK) and writes
`notify.requested` to the outbox (see "Questionnaire of a firm's client").

**Revoked grants (PV11).** `RevokedGrantsConfig` wires libs/messaging's `RevokedGrantCache` (read by libs/web's
`PermissionGuard` as the service's `RevokedGrants`) and `RevokedGrantFollower`, which runs a `RevokedGrantFeed`: an
ordered, ephemeral consumer per instance on `identity.grant.revoked.v1` (stream GRANTS) that starts 10 minutes back, so
a restart replays every revocation whose 5-minute delegated tokens may still be in use. A revoked grant is refused with
403 `grant_expired` at once, though its token is still valid. Entries live until the grant's planned end, at most 24
hours. Off with `taxfiller.filing.consumer-enabled=false` (tests fill the cache themselves).

**Erasure (I16, M14).** `user.deleted {userId}` (durable `filing-user-deleted` on stream IDENTITY,
`UserDeletedConsumer` → `UserErasureService`) deletes every case of that taxpayer in one transaction;
answers, proposals, items, details (encrypted fields) and computations go with them (`on delete
cascade`). `erased_user(user_id, erased_at)` records it and makes it idempotent: a redelivery deletes
again (anything written since) but writes `user.erasure_completed {userId, service: "filing-service"}`
to the outbox only the first time. Outbox rows of the erased cases stay until the relay's 7-day
retention purges them: they hold ids, statuses and counts only. Acknowledged after commit; no
idempotency store (the erasure itself is idempotent). AC09: the same transaction shreds the taxpayer's data key
(see "Per-taxpayer data keys").

**Health data consent (V13, Art. 9(2)(a) GDPR).** identity-service's `user.consent_decided` (durable
`filing-consent-decided` on stream IDENTITY, `ConsentDecidedConsumer` → `HealthConsentService`) keeps the newest
`health_data` decision per account in `health_consent` (V28; an older event never overwrites a newer one; other purposes
are ignored; erased with the account). Which answers and details are health data the rule pack of the case's
jurisdiction says (V35): `PackHealthData` (`client/`, the `HealthDataCatalogue`) reads the questions of the bundled
`questions.yaml` marked `dataCategory: health` with their `noneValues`, and the fields of the `details` group of
`details.yaml` marked the same with the none values of their type (`0` of a count or an amount, `false` of a boolean),
once per pack checksum (BG 2025 and 2026: L2, L3 with `no`, `children.disabled_count` with `0`; a jurisdiction without a
bundled pack has none). The setting `taxfiller.filing.health-data.countries` is gone. A none value may be stored without
the consent [verify]; a child's `disabled` mark and `disabilityDecision` count in every country (service code, not
marked by packs). Left for the owner: whether the disabled-children relief the employer applied (employment certificate,
no question of its own) needs the consent too [verify].

- **Rule** (`HealthDataGate`, `HealthDataService`; flag `consent.health_data`, default off until the client asks for the
  consent; V34: on through `FILING_FLAGS_ENABLED` in local-vm and dev, off in staging and prod until the owner sets
  `healthDataConsent: true` for them in `scripts/k8s-gen-overlays.mjs`, with the client flag, `deploy/README.md`): on a taxpayer's own case (no workspace) without a current consent, an answer to a health question other than
  a none value is 403 `health_consent_required` (`InterviewService.answer`), details that mark a child disabled are the
  same (`TaxpayerDetailsService.save`), and `CaseInputBuilder` leaves the health answers and details out of the engine
  input, so tax-engine applies no disability relief (rule packs unchanged). A case held by an accountant workspace is
  left to the firm, a controller with its own Art. 9(2) basis (DPA 3.3) [verify].
- **Withdrawal** (`HealthDataErasureService`, `HealthDetailsRedactor`, whether the flag is on or not): in every own case that
  was **never filed** (`CaseStatus.neverFiled`: `in_progress`, `ready_for_review`, `prepared`, `awaiting_client_approval`,
  `approved`, `abandoned`; each case is locked and looked at again first), the health answers and their `answer_*` history
  entries are deleted, the children's marks and the health details are cleared in the stored details and in every sealed
  `details_changed` snapshot (opened and sealed again), documents kept under a type the pack marks `dataCategory: health` in
  `documents.yaml` lose their values, proposal and history (the person's placement counts before the type read), and the
  stored computations of older versions are deleted. A case that held any of it moves to a new version (back to
  `in_progress`, as any change) with one `answer_cleared` entry `health_data` without values; an abandoned one stays
  `abandoned` and keeps `updated_at`, so the draft purge does not wait longer. Health data found in the history only leaves
  the present version and status as they are. **No BG pack marks a document type yet**: the mark is read, and does nothing
  until a pack has it.
- **Other services** (outbox, same transaction, one event per such case): `case.health_data_erased {taxpayerId,
preparedBefore?, documentIds}`. submission-service deletes the prepared copies of versions below `preparedBefore` (left out
  when the case held nothing), document-service the papers that prove a disability. Ids and a version only: never a question,
  a type or a value.
- **Left alone**: `filing`, `filed` and `closed` cases (the return as filed is the person's record) and cases a workspace
  holds [verify: owner decision]; no event for them. Values of an employer certificate are not touched (V36). A withdrawal
  applied before this event existed is not applied again: the prepared copies of that time stay. Idempotent; acknowledged
  after commit. Tests `HealthDataWithdrawalTest` (per status),
  Tests `HealthDataConsentTest`, `unit/HealthDataTest`.

## Questionnaire of a firm's client (AF57, AF60)

Design: docs/superpowers/specs/2026-12-21-individual-journey-design.md, "filing-service". Her own case, shared with the
firm by a firm grant (AX04); the firm reads it by token exchange as any delegate. V31 adds `tax_case.firm_id`,
`firm_client_id`, `submitted_at`, `paid_on` and `answer.value_enc` / `value_kid`.

- **Flags** (`FILING_FLAGS_ENABLED`, targeting key the taxpayer, both off): `portal.questionnaire` (opening, progress,
  submit, the lock; 404 while off) and `portal.return_summary` (summary, paid note, the notice after filing; 404 / no
  notice while off). Off, answers behave as before.
- **Opening** (`FirmClientCaseService`, `POST /v1/cases/firm-client {taxYear, country, firmId, clientId}` → 201 `Case`):
  her own token in person (`case.manage` on her account). Needs `privacy.taxpayer_keys` on for her (else 503
  `keys_unavailable`). `clientId` must be hers: her account an active portal contact of that client group at `firmId`,
  from `portal_contact_access` (V32), filing's own copy of `practice.portal.access_changed.v1` (durable
  `filing-practice-portal-access`, `PortalAccessChangedListener` → `PortalContactService`; ids, `active`, `occurredAt`;
  an older event never replaces a newer one; erased with the account), else 403 `not_client_contact`. A live grant she gave to the firm for the year and country is asked of identity-service with her
  token (`GET /v1/delegations`, `given`, `granteeKind firm`, `firmId`, status `active`, not ended; `IdentityFirmGrants`,
  setting `taxfiller.filing.questionnaire.identity-url` = `FILING_IDENTITY_URL`): else 409 `grant_required`, 503
  `grants_unavailable` when identity cannot say. An existing case of hers there is 409 `case_exists` with `caseId`.
  The grant event carries no `firmId`, so there is no local projection of grants.
- **Sealed answers** (`repository/AnswerValues`): an answer of a case with `firm_id` is sealed with `FieldCipher` (her
  data key, `dek:1`, associated data `taxpayer|case|value_enc`) and `value` stays null; every reader goes through
  `CaseRepository.answers` / `storedAnswer`, so interview, checks, computation, history, export and the firm's
  delegated read see the values. The re-seal job (AC09) does not walk `answer`: firm answers are written with the DEK
  from the start. Answers never reach logs, events or notices (test `FirmClientQuestionnaireTest`).
- **Lock** (`AnswerLock`): on a firm's client's case her own answer write from `awaiting_client_approval` on is 409
  `answers_locked {reason: sent_for_approval|approved|filed}` (a filed case is refused earlier by the data lock, 403
  `case_locked`). A delegate's write still sends the case back to `in_progress` (journey 13), which reopens it.
- **Progress** (`GET .../progress`, `case.read`): tax-engine's `blocks`, `progress` and `done` for the stored answers
  (a pure read), `submittedAt`, `locked`, `lockReason`. Firm cases only (404 otherwise).
- **Submit** (`POST .../submit`, `case.manage` in person, 204): sets `submitted_at` once; 409 `case_not_complete` while
  the engine has an open question, 409 `answers_locked` once locked. No event of its own (the design names none): the
  firm reads `submittedAt` from the progress and follows `case.answers_changed` / `case.status_changed`.
- **Answers changed** (AF58): every saved answer of a firm's client's case (hers or the firm's under its grant) writes
  `case.answers_changed` to the outbox with ids and the year only; work-service syncs the return's document request
  from it (debounced there). `case.answered` is still sent once per case, so the usage counter `first_answers` holds.
- **Summary** (`GET .../summary`, `case.read`; `ReturnSummaryMapper`): from the latest stored computation (404
  `computation_not_found` before one): incomes by the engine's `category` (lower case) with the label of the engine's
  step `income.<id>` and the gross; `tax.withheld`; reliefs with an allowed amount and the label of step
  `relief.<key>`; `result {kind: to_pay|refund|nothing, amount}` from the sign of `tax.result`; `verify`; `paidOn`.
  No year-specific rule in filing code: labels and kinds come from the pack through the engine's result.
- **Paid note** (`POST .../paid-note {paidOn}`, `case.manage` in person, 204, also on a filed case): her own note;
  400 `paid_on_invalid` after today (Europe/Sofia) or before the tax year.
- **Required documents for work-service** (`RequiredDocumentsService`): `GET .../documents/required` also takes
  work-service's own token (`@ServiceCall` scope `documents:required`) for a firm's client's case only (403
  `firm_case_required`); filing-service then calls tax-engine with its own client token (scope `documents:rules`,
  `taxfiller.filing.questionnaire.token-url` / `client-secret`; none: 503 `engine_unavailable`).
- **Notice after filing** (`JobStatusChangedConsumer` → `FiledNoticeService`): a `work.job.status_changed.v1` to `filed`
  with `caseId` of a firm's client's case of the same firm writes `notify.requested` (key `case.tax_to_pay` or
  `case.refund_due` from the sign of the latest stored result, nothing when nothing is due; recipient her account,
  refs `caseId`, `recipientAudience` `account`, `firmId` the nil id because it is her own notice, never an amount) to the outbox, its id derived from the job event's id
  (`OutboxRepository.addOnce`), so a redelivery writes it once. An event without `caseId` is ignored (tolerant reader).

## Document requests (N12)

`document_request(id, case_id, requested_by, status open|complete|cancelled, created_at, updated_at)` and
`document_request_item(id, request_id, position, doc_type, note_enc/note_kid, status requested|received|dismissed,
dismiss_reason dont_have|not_applicable|other, received_document_id, updated_at)` (V19, expand-only, `on delete cascade`).
The note (at most 200 characters) is sealed with `FieldCipher` (associated data case id + `note_enc`).
`DocumentRequestController` → `DocumentRequestService` → `DocumentRequestRepository`:

- `POST /v1/cases/{id}/document-requests` `{items:[{docType, note?}]}` (1 to 20): `filing.prepare` on the case and a
  delegated token (the owner gets 403 `delegate_required`); each kind must be known to the year's rule pack
  (`EngineClient.documentFields`, else 400 `unknown_document_type`). 201 with the request.
- `GET /v1/cases/{id}/document-requests` (`case.read`, owner or delegate; `no-store`), newest first.
- `POST .../{requestId}/items/{itemId}/dismiss` `{reason}`: `document.upload`, the owner in person (delegate: 403
  `owner_in_person_required`); 409 `request_item_not_open` / `request_not_open`.
- `POST .../{requestId}/cancel`: `filing.prepare` and `requested_by` = the caller's actor (else 403 `not_requester`).
- **Received:** `event/DocumentArrivals` is called where a document is recorded: `ProposalIntake` (a scan with a type)
  and `ItemRepository.replaceForDocument` (confirmation, typed entry). The first open `requested` item of that kind is
  marked `received` with the document id (one document answers at most one item, so a scan and its confirmation count
  once); a request with nothing left `requested` becomes `complete`.
- Not case data: no version bump, no drop, the approval stands. History kinds `document_requested`,
  `document_request_cancelled`, `document_request_item_dismissed` (actor = `act.sub`, else `sub`).
- A new request writes `case.documents_requested` (ids and the item count) to the outbox in its transaction; dismissing,
  cancelling and receiving write none. notification-service turns it into the client's e-mail (flag
  `email.accountant_network`). Test: `DocumentRequestTest`.

## Client approval by link (AC07)

A managed client approves (or declines) the prepared return without an account, with identity's approval token from the
link and the e-mailed code. Flag `accountant.client_approval_link`, targeted on the taxpayer (off: 404 `not_found`). Code:
`controller/ApprovalLinkController` (`GET /v1/approval-link/case`, `POST /v1/approval-link/decision`),
`service/ApprovalLinkCaseService`, `repository/LinkDecisionRepository` (table `link_decision`, V27),
`config/ApprovalLinkConfig` (`NimbusApprovalLinkTokens`), `mapper/ApprovalLinkMapper`. Tests: `ApprovalLinkCaseTest`,
`ApprovalLinkCaseOffTest`.

- **Token**: in header `X-Approval-Token`, never `Authorization` (the shared bearer filter would refuse it, and the paths
  are public to that filter). Verified here: RS256 against identity's JWKS, issuer, audience
  `taxfiller.filing.approval-links.audience` (`taxfiller-approval-link`), required `sub`, `exp`, `iat`, `act`, `apl`, and
  `act.sub` = `link:<apl.id>`. Missing or invalid: 401.
- **Binding**, checked on every call against the case row (locked for the decision): the token's `apl.case` (never a URL
  value), same taxpayer and workspace (else 404 `case_not_found`), status `awaiting_client_approval` and version equal to
  `apl.ver`. Any data write bumps the version and voids the approval, so a link to a changed return is 410
  `approval_link_revoked`.
- **Single decision**: the `link_decision` row (primary key the link id) is inserted under the case lock; a second
  decision or a replay is 410 `approval_link_used`. `approve` is the taxpayer's approval (`approvedBy` the taxpayer,
  `case.approved` as for an in-person approval) and the return goes on to submission as any approved one. `decline` needs
  a reason (1 to 500 characters; stored only as the sealed status note) and moves the case to `in_progress`.
- **Audit**: each read and decision records an allow with the taxpayer as subject, actor `link:<id>`, relationship owner
  and bundle `approval_link`; when the record is lost or audit is unavailable the call is refused (503).
- The page shows the year, currency, headline result and the main form's rows of the stored result; no name, identifier
  or answer. The PDF is not shown yet: submission-service would have to accept the approval audience.

## Rules

- Authorize on the token's `sub` = `taxpayer_id`; record `act` as `answered_by`.
- **Authorization (PV06).** Every case endpoint declares its permission with `@Requires(..., resource = "case")`
  (`case.read`, `case.write`, `document.read`, `document.upload` + `case.write` for confirm, typed entry and delete;
  `case.manage` for `POST /v1/cases`; `account.export` for the export). `CaseAccessService` is the `ResourceOwnerLoader`
  (`model/CaseResources`: owner `taxpayer_id`, year, locked when `filing`, `filed` or `closed`; PV11) and the
  service-level check for internal calls (missing list, reveal, abandon). Answers: a case the caller has no relationship
  to, or that does not exist, is 404 `case_not_found`; a delegate outside its grant 403 `permission_missing` or
  `grant_year_mismatch` (before PV06 these were 404), a revoked grant 403 `grant_expired` (PV11); a write to a locked
  case 403 `case_locked` (before PV06: 409 `case_not_editable` for filing/filed/closed; the PV06 conflict with the drop
  of `approved` is settled in PV11, see "Lock decision"). `GET /v1/cases` lists only the cases the decision allows to read.
  `Case.taxpayerId` carries the owner for submission-service.
- The service never computes tax. If a number is needed it calls tax-engine.
- Answers are keyed by stable question keys defined in the rule pack; never by
  screen position.
- Opening a past year's case uses that year's rule pack and currency, always.
- Stop screen (J20, migration V9): when an interview step ends in a rule pack outcome, `InterviewService.step` saves `{key, reason, questionKey, packVersion}` on `tax_case` (`outcome_*` columns, keys only, no version bump) and returns it as `Case.outcome` in every case response; it is cleared when an answer change leaves a question unanswered, and a `?at=` revisit leaves it as it is.
- Pack versions (QX04): on every interview step the case's stored `rule_pack_version` is replaced by the `packVersion` the engine returns (no case-version bump); the pin `pack_version` is not moved (CY09, see "Jurisdiction of a case"). Answers are never dropped for a version change. **Obsolete answers (PV17, V14):** an answer the engine lists in `obsolete` (an earlier answer made its question not apply) is no longer deleted: `answer.obsolete_at` is set, `CaseRepository.answers` leaves it out (so interview, documents, computation, export never see it) and `obsoleteAnswerKeys` lists it. Answering the question again replaces the value and clears the mark; a kept answer is never revived by itself. Answers to keys the pack no longer declares stay stored and are ignored, as before.
- Deleting a user erases identity and answers but keeps a minimal filing record
  where the law requires retention (see `skills/design/design-considerations`).

## Tests

- Event contract (TP05, `src/test/kotlin/.../contract/EventContractTest.kt`, no Spring context): the `case.*`, the usage events and user.erasure_completed from its recorders are built with a fixed clock and each payload is validated against its schema in `contracts/asyncapi/events.yaml` (after the `schemaVersion` stamp; a field the schema does not declare fails too). `EventSchemaAssert` needs `libs.json.schema.validator`. The repo-level check is `scripts/event-contracts.mjs`.

- Unit tests (TP04e, `src/test/kotlin/bg/taxfiller/filing/unit/`, no Spring context and no database): the status tables
  (`CaseTransitionsTest`: allowed, endpoint and drop tables, permissions, data lock, who may tidy), `CaseStatusServiceTest`
  (every refusal and the good move, with the access check and repositories mocked), `InterviewServiceTest` (next step,
  answer, obsolete answers, pack pin, saved outcome, with a stub `EngineClient`), `CaseDocumentsServiceTest`,
  `DocumentConfirmationServiceTest`, `ProposalIntakeTest`, `FieldValuesTest` (also `FieldCorrections`), `DetailsRulesTest`,
  `CaseInputAndMissingTest`, `CorrectionPrefillTest`, `CorrectionAndRequestsTest`, `DeadlineReminderServiceTest` and the
  mapper tests. Concrete repositories are mocked with Mockito (`anyK()` and `captureK()` in `UnitFixtures.kt` for Kotlin
  non-null parameters); interfaces (`EngineClient`, `CaseUsageEvents`, `CaseEventRecorder`, `Identifiers`) have in-memory
  stand-ins there. SQL-level rules (lock, version bump, approval marks cleared by a change) stay in the Spring tests.
- State-machine tests (`StatusMachineTest`, `CaseTransitionTableTest`): every illegal transition is rejected (table-driven over all
  pairs), a data write drops ready and prepared cases to `in_progress`; approval is voided
  by any change (`ClientApprovalTest`: send to the client, approve in person, send back with a note, the drop from
  `awaiting_client_approval` and `approved`, a revoked grant refused with `grant_expired`). Outbox tests (`OutboxEventsTest`): same-transaction rows, relay publish, retry, delegate-only `data_accessed`, no payload in logs.
- Concurrency test: two writers, one wins, the other gets 409 `case_changed`.
- Contract tests (Pact) with bff as consumer and tax-engine as provider.
- Encryption test: no ЕГН or IBAN appears in a raw database dump or in logs (`TaxpayerDetailsTest`,
  `crypto/FieldCipherTest`).

## Field encryption (I03)

- `crypto/`: `FieldCipher` (AES-256-GCM, random 12-byte IV per value, stored as `<col>_enc` = base64(iv | ciphertext |
  tag) next to `<col>_kid`), `KeyProvider`. The associated data is `caseId|column`, so a value cannot be moved to
  another row or column. Decryption picks the key by the stored key id: add the new key to `FILING_FIELD_KEYS`
  (`kid1:base64key,kid2:base64key`, 32 bytes each), set `FILING_FIELD_KEY_ACTIVE` to it, keep the old one until
  rows are re-saved, or let the AC09 re-seal job move them (below).
- With no keys configured a fixed development key (`dev-insecure-key`, public) is used; the service **refuses to
  start** when that would happen behind an https issuer (same rule as identity-service's MFA key).
- Column names in the associated data are part of the format (`details_enc`, and until the CY10 contract step `egn_enc`,
  `iban_enc`, `address_enc`, `children_enc`, `spouse_enc`, `repaired_home_enc`): never rename
  them without re-sealing. Never log a plaintext or a ciphertext.

### Per-taxpayer data keys (AC09, envelope encryption)

- **What.** Each taxpayer (`tax_case.taxpayer_id`) gets its own AES-256 data key (DEK). Sealed values of that taxpayer's
  cases (details document and BG columns, history values, status note, document-request notes) are sealed with it and
  stored with key id `dek:1` in `<col>_kid` (a colon never occurs in a `FILING_FIELD_KEYS` id); associated data
  `taxpayerId|caseId|column`. Values with a field-key id stay readable as before: `crypto/TaxpayerFieldCipher` picks by
  the stored key id, never by the flag.
- **Where the keys live.** Table `taxpayer_data_key` (V26, expand only): the DEK wrapped by a key-encryption key (KEK),
  `kek_id`, `created_at`, `rewrapped_at`, `shredded_at`. filing-service keeps the wrapped keys of the taxpayers it holds
  data for; document-service keeps its own (services never share a database). KEKs: `FILING_DATA_KEKS` /
  `FILING_DATA_KEK_ACTIVE` (same format as the field keys); empty = the field keys are the KEK ring (separate keys
  recommended). Wrap: AES-GCM, associated data `dek|<taxpayer id>`. Primitives: libs/security `envelope` (`KeyRing`,
  `DataKeyWrapper`, `AesGcm`, `TtlCache`).
- **Write path behind flag `privacy.taxpayer_keys`** (default off, targeting key the taxpayer; `FILING_FLAGS_ENABLED`).
  On: `service/TaxpayerKeyService.writeKey` gives the DEK, made on first use **in its own transaction** (so a rolled-back
  write never leaves a cached key that is not stored; a race between pods ends with both using the stored row). An
  unknown case gets the field key. Switch the flag on only after every pod runs this release (an older pod cannot open
  `dek:1`).
- **Cache.** Unwrapped DEKs in memory for `FILING_DATA_KEY_CACHE_TTL` (5 min, at most 10 000), the taxpayer of a case for
  an hour. A key shredded by another pod stays usable here at most that long. Keys are never logged.
- **Moving old values (lazy + job).** Lazy: every save seals with the key the flag picks. Job: `TaxpayerKeyScheduler`
  (every `FILING_RESEAL_INTERVAL_MS`, 5 min; off with `FILING_RESEAL_ENABLED=false`, as in tests) rewraps DEKs whose KEK is
  not the active one, and walks `SealedColumnRepository.tables` one batch (`FILING_RESEAL_BATCH`, 200) per table and tick:
  a row whose values are not all sealed with the target key (the DEK while the flag is on for its taxpayer, else the
  active field key, which also retires old field keys, P07) is re-sealed whole, compare-and-set (a row saved meanwhile
  waits for the next walk; a details row is always re-sealed with its document, so the CY10 trigger does not clear it).
  `TaxpayerResealService.resealAll` walks everything at once (tests, runbook). The CY10 contract step must also remove the
  BG detail columns from `SealedColumnRepository.tables`.
- **Crypto-shred.** `UserErasureService` (`user.deleted`) shreds the taxpayer's key in the erasure transaction: the
  wrapped key is set to null and the row stays as a tombstone (`shredded_at`), so no new key is made later (a write with
  the flag on then fails). One `audit.crypto` log line: taxpayer id, reason code, whether a key was destroyed; nothing
  personal. Copies of the sealed values (replica, dump) cannot be opened with this database's keys any more; a database
  backup taken before the shred still holds the wrapped key until its KEK is retired (runbook 5.2a). A managed
  taxpayer's deletion has no event yet: call `TaxpayerKeyService.shred` from its consumer when identity publishes one.
- Tests: libs/security `EnvelopeTest` (round trip, owner binding, KEK rotation and retirement, key ring errors, cache);
  `crypto/TaxpayerFieldCipherTest` (dek:1 round trip, bound to case, column and taxpayer, legacy values, shredded key);
  `TaxpayerDataKeyTest` (flag on: details and history under `dek:1`, one wrapped key, old values read and moved by the job,
  KEK rotation and a ring without the old KEK, shred makes a copy unreadable and refuses new writes, the audit line,
  erasure shreds); `TaxpayerKeysOffTest` (flag off: field key, no DEK, job leaves rows; `dek:1` values still read).

## Taxpayer details (I10)

- Table `taxpayer_details` (V5): names and contact plain; personal number, IBAN and address sealed; `details` jsonb
  holds the computation inputs the questionnaire does not collect (`children.count`, `children.disabled_count`,
  `relief.*`, `advance.freelance`: keys in `contracts/computation/README.md`).
- Read needs `case:read`, write `case:write` (a delegate may do both within the granted scopes and years). The
  personal number is masked (`******1234`) unless the owner in person asks `?reveal=egn` (`case.personal.reveal`;
  a delegate gets 403 `owner_in_person_required`). Echoing the masked number in a PUT keeps the stored one.
- A PUT replaces the whole set, bumps the case version (`If-Match`, 409 `case_changed`) and returns every
  validation problem at once as `validation_failed` with `errors[{field, code}]`. IBAN must be Bulgarian.
- While nothing is stored, GET adds `suggested` from confirmed items (`employee_name`/`recipient_name`,
  `employee_egn`/`recipient_egn`, `payout_iban`/`iban`); suggestions are never stored by a read; a delegate sees suggested EGN and IBAN masked (last 4).
- **Children of forms 2005 and 2006 (DX10, V10).** `taxResidence` (`BG` or `EU_EEA`, plain column `tax_residence`) and
  `children[]` (names, personal number, birth date, residence, the declarant's role т. 1 to 6, the statement т. 6.8, `disabled`,
  the ТЕЛК/НЕЛК decision, the other parent) are part of the details. The children are sealed as **one JSON array** in
  `children_enc`/`children_kid` (`TaxpayerDetailsMapper`, AES-256-GCM, associated data case id + `children_enc`); nothing of
  them is in clear in the database or in a log. The country adapter checks them by path (CY11, see "Country rules") (`children[0].personalId`): first
  and last name and a personal number (ЕГН or ЛНЧ by checksum) required, a birth date required unless the number is an ЕГН,
  `residence`, `role` and `notInStateCare: true` required (`false` is `child_in_state_care`), at most 20. With children
  given, `children.count` and `children.disabled_count` are set from them (a different count sent with them:
  `children_count_mismatch`); without children the counts work as before. Children numbers are masked like the person's
  own and kept when echoed masked (matched by position). A PUT without `children` clears them (whole-set rule); the client
  edits them on Your details (DX12a) and always sends the whole list.
- `GET /v1/cases/{id}/details/children` (`case:read`, `no-store`): the declarant and the children for submission-service to
  print forms 2005 and 2006, at `caseVersion`; numbers whole for the owner in person only (`whole`), masked for a delegate
  (recorded as a delegate read of `details`); `personalIdKind` `EGN` or `LNCH` from the whole number. The data export
  carries `taxResidence` and `children` in clear for the owner.
- **Appendix 10 personal data (DX12b, V11).** `spouse` (Part V т. 6: first, middle, last name, `personalId` ЕГН or ЛНЧ;
  т. 3 `loanSignedBy` `self` | `spouse` | `both`) and `repairedHome` (Part VIII т. 3.1 to 3.5: `region`, `municipality`,
  `settlement`, `postcode`, `street`; one per return, the relief is for one home) are part of the details, each sealed as
  one JSON object (`spouse_enc`/`spouse_kid`, `repaired_home_enc`/`repaired_home_kid`, associated data case id + column).
  Checks (by the adapter since CY11): spouse first and last name and personal number required when the object is given,
  `loanSignedBy` from the set (`invalid_choice`); home `settlement` and `street` required, `postcode` four digits
  (`invalid_postcode`); an empty object is "not given". The spouse's number is masked like the person's own (a delegate
  always sees it masked; echoing the mask keeps the stored one). Whole-set rule: a PUT without them clears them, so the
  client echoes them. Never sent to tax-engine (it reads the answer L7B for whether the spouse claims), never logged; the
  export carries both in clear for the owner. submission-service prints them in Appendix 10 (DX20): it reads `GET /v1/cases/{id}/details?reveal=egn`
  with the caller's token at download time (a 403 for a delegate falls back to the masked read), see its SKILL.

### Sealed details document (CY10)

- **What.** The personal data of the details (the fields BG/2026 `details.yaml` marks `sealed`: `egn`, `iban`, `address`,
  `taxResidence`, `children`, `spouse`, `repairedHome`) are one JSON document (`model/DetailsDocument`, keys = API field
  names, plus `schemaVersion`) sealed with `FieldCipher` in `details_enc`/`details_kid` (associated data case id +
  `details_enc`), with `details_schema_version` plain next to it (V23). Names, phone and e-mail stay plain columns
  (display, reminders); the computation inputs stay the plain `details` jsonb (the engine reads them). The API shapes
  (`GET`/`PUT .../details`, `.../details/children`, the export, the history) did not change.
- **Schema version.** `DetailsDocument.CURRENT_SCHEMA` (1) = `schemaVersion` of BG/2026 `details.yaml` (pack 2026.0.19).
  `TaxpayerDetailsMapper.openDocument` upgrades a document of an older version step by step (`upgrade`, no step yet) and
  refuses one of a newer version (`FieldCipherException`), so a rolled-back pod never misreads a newer document. A new
  schema version raises the constant and adds its step.
- **Expand (this release).** Reads come from the document. Writes go to the document **and** the old sealed columns, so a
  pod of the previous release (which reads and writes the columns only) keeps working during a rolling update. Its
  writes leave the document unchanged; the trigger `taxpayer_details_clear_stale_document` (V23) then clears it, and a
  row without a document is read from its columns until the next save. V24 is a Kotlin migration
  (`migration/DetailsDocumentMigration`, a `JavaMigration` bean Spring Boot hands to Flyway, because it needs the field
  keys): it seals a document from the columns for every row without one, in Flyway's transaction (a row it cannot open
  stops the start). It uses the service-wide field keys only: the taxpayers' data keys come with V26 and their beans wait
  for Flyway. V25 then updates the same rows, so the V23 trigger clears these documents again and the rows are read from
  their columns until the next save. It loads the rows of the table at once (fine for the sizes of the pilot; batch it before a large
  table).
- **Contract (next release, not applied).** `db/next-release/drop_bg_detail_columns.sql` drops the trigger and the
  columns `egn_*`, `iban_*`, `address_*`, `tax_residence`, `children_*`, `spouse_*`, `repaired_home_*`; it fails while a
  row without a document exists. Its header lists the code to remove with it (the column writes and `fromColumns`).
- **Validation comes from the country adapter (CY11).** See "Country rules" below.
- Tests: `DetailsDocumentTest` (sealed document and version, nothing in clear, a previous-release write clears the
  document and the columns are read, the migration, a newer schema refused).

### Country rules (CY11)

- filing-service holds no country's rules. `DetailsValidator` hands the details (keys of the details API, values not given
  left out: `DetailsMaps`) to the case's country adapter through `model/CountryRules` (`client/RegistryCountryRules`:
  `JurisdictionRegistry.detailsRules(country, year)` with the current pack of the case's year); every problem comes back
  by path and code and the PUT is 400 `validation_failed` as before (BG codes unchanged: `BgDetailsCodes` in
  jurisdictions/bg). Valid details are then normalised neutrally (`DetailsNormaliser`: trim, identifiers by the
  country's schemes, dates, the computation inputs by their type in the pack's `details.yaml`).
- Identifiers: `FieldValues` checks the pack document field types `egn`, `eik`, `iban` with the country's
  `IdentifierValidator`s of kind personal_id, company_id, iban (codes `invalid_<type>` as before); the forms' person kind
  (`personalIdKind` `EGN`/`LNCH`) is the adapter's scheme name in upper case.
- The adapters are on the run-time class path only (`runtimeOnly(project(":jurisdictions:bg"))`, ArchitectureTest
  `assertDependsOnlyOnJurisdictionApi`); `taxfiller.filing.countries` (`FILING_COUNTRIES`) limits them, empty = all found.
  The packs' `pack.yaml`, `details.yaml` and `history/manifest.json` are bundled from tax-engine's resources at build time
  (`client/BundledPacks`, like submission-service) until the pack registry serves bundles; the image build copies
  `jurisdictions/` and the packs. A country or year without an adapter or pack is 400 `jurisdiction_not_supported`.
- Left in filing: the details API and model keep the Bulgarian shape (`egn`, children, spouse, repaired home), and when
  children are listed it still derives the computation inputs `children.count` / `children.disabled_count` from them
  (only when the schema's `details` group has those keys).
- Tests: `CountryRulesTest` (BG 2025 and 2026, XT's own scheme and rules, unsupported jurisdictions), the details tests
  (`TaxpayerDetailsTest`, `ChildrenDetailsTest`, `ReliefPartyDetailsTest`) with unchanged expectations; synthetic
  identities from jurisdictions/bg's test fixtures (`testing.Synthetic`).

## Computation and missing (I11, I13)

- `ComputationService` builds `CaseInput` (`CaseInputBuilder`: answers, one item per document with fields of the
  `*_name`, `*_egn`, `*_iban` kinds left out, details) and calls tax-engine `compute`. The result is kept in
  `computation` (V6) keyed `(case_id, case_version)` with the engine's `packVersion` and `packChecksum` (PV17, V15 `rule_pack_checksum`, null for older rows; served as `rulePackChecksum`); a read returns it only for the
  current version, so a changed answer, item or detail always recomputes. Engine failure: 503 `engine_unavailable`,
  nothing stored. Past results stay in the table (history); a result is not re-run when only the pack changes.
- `GET /v1/cases/{id}/missing` = engine `missing` entries, then own `DETAIL` entries `name` (first and last name),
  `egn`, `address`, and `iban` when the stored computation is a refund (`tax.result` below zero), then stored details to
  correct: `StoredDetailsCheck` runs the country adapter's own details check on what is stored, since details saved before
  an adapter rule were never held to it and the engine reads only counts. Entry: `DETAIL`, `key` the path
  (`children[0].personalId`), `refs` `problem:<code>`. **Only `child_age_not_eligible` counts**: checking everything again
  would block returns for formats and missing fields that never blocked them. Not for a frozen case. The estimate
  (`/computation`) is still shown; submission-service refuses to prepare while the list is not empty. Test
  `StoredDetailsCheckTest`.

## Usage events

Publishes on stream `FILING` after commit (`CaseUsageEvents`): `case.answered` (first
answer of a case), `case.documents_started` (first confirmed or typed document), `case.proposal_confirmed`
(`fieldsTotal` = fields with a value proposed or confirmed, `fieldsCorrected` = those whose confirmed value
differs). Once-per-case events use the markers `first_answer_event_at` / `documents_started_event_at`
(migration V4), claimed atomically. Counts only, no values. Contract: `contracts/events/usage.md`.

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

identity-service asks and announces; this service answers (nothing here stands against it), deletes and confirms through libs/records
`erasure` (`config/FirmErasureConfig`, `service/FirmErasurePolicy`, durables `filing-identity-firm-erasure-requested`, `-deleted`,
`-client-deleted`; migration V34). No flag here: identity's `firm.data_erasure` guards the request.

- **A return belongs to its taxpayer.** With a firm go only the returns of the managed taxpayers its workspace still held, whom
  `identity.firm.deleted.v1` names (`taxpayerIds`, kept in `erased_workspace_taxpayer` until done): whatever their status, each deleted
  like a draft with its own `case.deleted`, a correction before its original; then the taxpayer's data key is shredded (`firm_deleted`).
- **A return of the workspace whose taxpayer is not named is a person's**: she claimed the record, and `tax_case.workspace_id` does not say
  so. It only leaves the workspace. Never delete by `workspace_id` alone.
- **Her own return, filled in for a firm**, stays; `firm_id` and `firm_client_id` are cleared, for a client group too.
- `portal_contact_access` goes. Sent outbox rows of the firm go; unsent ones still have to be sent.
- Every table has a rule in `repository/FilingErasure.kt`; `FirmErasureTest` fails for a new one without. A return in the workspace of, or
  for, a deleted firm is refused by the database (SQLSTATE `TFERA`).

## Data export (M14)

`GET /v1/users/me/export` returns every case of the caller: answers, the details **opened** (decrypted with the
field cipher, for the owner), the confirmed document values by document and the last stored computation
(`ComputationRepository.latest`); V49 (`CaseTrail`): the case history with values before and after (the actor as a role,
never an id), the link of a correction, the person's own notes and times, and the document requests as the app shows them
(with `requestedBy`). Grants are identity-service's. Owner in person only: a delegate is refused with 403
`owner_in_person_required`, whatever scopes the grant has. `no-store`; the log line holds counts only. Controller
`AccountExportController`, service `AccountExportService`, mapper `ExportMapper`; test `AccountExportTest`.
Flow and file: [contracts/events/export.md](../../contracts/events/export.md).

## Reminder e-mails (U08, U09)

`ReminderService` asks for `notify.email.requested` (templates `document_ready`, `return_unfinished`; param `link` only, never a document
type, value or amount) through `EmailRequester` (NATS, `NOTIFY` stream). Off unless `taxfiller.filing.reminders.enabled=true`
(`ReminderProperties`: base URL, paths, 3/10/30 day limits, sweep interval). The address is the contact e-mail of the case's
"Your details"; a case without one gets none. `reminder_log(subject, kind, marker)` (V17, no address or text) makes every request
idempotent: `document_ready` at most once an hour per taxpayer (`ProposalIntake` calls `DocumentReminders` after a pending proposal is
stored); `return_unfinished` for an `in_progress` case unchanged 3 days and again 10 days (not once idle 30 days), once per last
change, found by `ReminderScheduler` (hourly). A publish that fails releases its claim. Test: `ReminderTest` (fake clock).

### Draft purge (V17)

Art. 5(1)(e) GDPR (storage limitation; legal review PN12). Behind the flag `privacy.draft_purge` (default **off**: nothing
is warned or deleted until the owner has chosen the period). Code: `DraftPurgeService`, `DraftPurgeRepository`
(table `draft_warning`, V29), `DraftEventRecorder`, `config/DraftPurgeConfig` (`DraftPurgeJob`), model `DraftPurge.kt`.
Test: `DraftPurgeTest` (own clock per run, in the year 2000, so other tests' cases in the shared schema are never touched).

- **Settings** `taxfiller.filing.draft.*`: `period-days` (`FILING_DRAFT_PERIOD_DAYS`) and `warning-days`
  (`FILING_DRAFT_WARNING_DAYS`) are **proposals for the owner: [365] and [30]**; `statuses` (default `in_progress`,
  `ready_for_review`, `abandoned`; `prepared`, `awaiting_client_approval` and `approved` may be added, a filed or filing
  status is refused at start: the person may have filed a prepared return with the NRA and kept only this copy),
  `batch-size` 100, `interval` PT6H, `enabled` (the timer; tests false).
- **Which returns**: a taxpayer's own (`workspace_id` null: a workspace's cases are the firm's, a controller of its own)
  in those statuses, unchanged (`tax_case.updated_at`, moved by every data write and status change) for
  `period - warning`. The account and its other returns stay. Inactive accounts as a whole are identity-service's
  inactivity purge (its SKILL, "Inactivity purge"), which erases everything through `user.deleted`.
- **Warning**: filing-service has no account address and sends no mail for this: the `draft_warning` row and the outbox
  event `case.draft_expiring {caseId, taxYear, taxpayerId, deleteOn}` share a transaction; notification-service mails
  the owner (template `draft_deletion_warning`, address from identity-service). `deleteOn` is never before the whole
  period and never sooner than `warning-days` after the warning. Any change of the case cancels the warning (so does a
  move out of the statuses or into a workspace); a new period without a change warns again.
- **Deletion**: a warned return whose day has come is locked again (`for update ... skip locked`, all conditions checked
  again) and deleted (`tax_case` row; answers, proposals, items, details, computations, history, requests and the warning
  go by `on delete cascade`, its `reminder_log` rows too), with `case.deleted` (the `case.created` payload) in the same
  transaction. document-service (V33) deletes the uploaded files of the draft from it, submission-service the copies
  prepared before the return was reopened or given up.
- **Metrics**: counter `taxfiller.filing.draft.purge` (tag `outcome`: warned, cancelled, deleted, skipped, failed). Logs
  carry counts and ids only.

### The owner deletes one draft (V49)

`DELETE /v1/cases/{id}` (Art. 17(1) GDPR), flag `privacy.draft_delete` (default off: 404 `not_found`). `CaseDeletionController`
calls `DraftDeletionService`, on the purge's path: `DraftPurgeRepository.deleteCase` and `case.deleted` in one transaction,
so document-service and submission-service delete the documents and prepared copies. Tests: `DraftDeletionTest`.

- **Who**: the taxpayer in person (`case.manage`); a delegate gets 403 `owner_in_person_required`, anybody else 404 as for
  an unknown case. Decided in the service, inside the transaction, with the resource type `case.deletion`: the allow record
  (`audit.decision.v1`, ids only) exists only when the deletion does. The case history goes with the case.
- **What**: `CaseStatus.deletable`: `in_progress`, `ready_for_review`, `prepared`, `awaiting_client_approval`, `abandoned`;
  anything else 409 `case_not_deletable`. `prepared` is included, unlike in the purge: there nobody asks, here the person
  decides about their own copy (the client warns first). A workspace's case is 409 `case_held_by_workspace` (the firm's data).
- **Concurrency**: the row is locked, `If-Match` compared (stale or unreadable: 409 `case_changed`), the status read again.
  A second call is 404 and writes no event.
- **Goes with it**: document requests, open ones too (the accountant then gets 404 for the case; no message is sent), and an
  unsent `plan_performance_due` row. **Stays**: grants (per person and year), the filed return a deleted correction was for.

### Deadline reminders (O07)

`DeadlineReminderService` (same scheduler tick) sends template `deadline_reminder` (params `date`, `link`; reason `return.deadline_<n>d`) to the owner of an
`in_progress` case at `taxfiller.filing.reminders.deadline-offsets-days` (default 30, 7, 1) days before the filing deadline, once per case and offset
(`reminder_log` kind `deadline_<n>d`, marker the deadline, so a deadline moved later asks again). Off unless `deadline-enabled` (flag
`email.deadline_reminders`, default off) and `enabled`. The date is **not** in this service: `TaxEngineDeadlineSource` reads rule `annual_personal_return`
(`deadline-rule-key`) of tax-engine's `GET /v1/{country}/{year}/deadlines` for the case's tax year (`[verify]`: the whole pack is unchecked, 30 April of
Y+1, and a weekend or holiday is not moved). tax-engine needs a bearer token and no user is present, so filing-service uses its own client credentials
(`engine-token-url`, `engine-client-id`, `engine-client-secret`, `engine-scope`); blank means the deadline is unavailable and nothing is sent.
A sweep sends only the nearest offset already reached (a service that was away does not send three mails), nothing after the deadline, and only
08:00 to 20:00 Europe/Sofia. Unsubscribing from `reminders` is applied by notification-service; mutes, quiet hours per key and the urgent mark belong to the
catalogue path (firm members and portal contacts) and do not apply to a taxpayer's own mail. Tests: `DeadlineReminderTest` (fake clock across the
offsets, restart, three replicas, failed publish), `TaxEngineDeadlineSourceTest`.

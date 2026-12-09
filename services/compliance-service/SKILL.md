---
name: svc-compliance-service
description: Contract and rules for compliance-service, the firm's AML (ЗМИП) files (AX09) — one file per client group and review round with risk answers and the rating they give, the checks (identity, register extract, beneficial owners, source of funds, PEP and sanctions screening, rating, partner approval for high risk), beneficial owners, document references, submit/approve/reject/re-review with the partner-only and reviewer-must-differ guards, review dates, answers and owners sealed at rest, and the events practice-service waits for before a prospect becomes a client. Use when changing an AML file, its checks, scoring, sealing, the review rules or the compliance events.
---

# compliance-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (database `compliance`), NATS JetStream. Port 8094.

**Builds alone:** `.\gradlew.bat :services:compliance-service:check`; `libs/*` only, never another service.

Contract: [openapi/compliance.yaml](../../contracts/openapi/compliance.yaml) (the spec; `ServedContractTest` compares
what springdoc sees with it; the training log is left out until slice B). Events: `compliance.*` and the identity and
practice events it consumes in [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml). Design: "Firm workspace
architecture" tab; checks and scoring from the demo [docs/demo/firm-workspace.html](../../docs/demo/firm-workspace.html)
(`AML_CHECKS`, `riskOf`).

**Legal status.** The AML rules here are engineering placeholders from the approved demo, not legal requirements:
the scoring weights and thresholds, the review intervals (low 2 years, medium 1 year, high 6 months), the register
extract's maximum age (6 months) and the 5-year retention are all `[verify]` against ЗМИП and its implementing rules
before a firm relies on them. They are config values (`taxfiller.compliance.review.*`) or one replaceable bean
(`RiskScoring`), never hard-coded in the services.

## Built (slice A)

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
  business 2, PEP 3, complex ownership 2; ≥4 `high`, ≥2 `medium`, else `low`. `ratingReasons` are the answer keys that
  scored. Every change derives rating and reasons from the answers; without answers there is no rating.
- **Checks.** `id`, `reg`, `ubo`, `funds`, `pep`, `rating`, and `partner` exactly while the rating is high. A done check
  keeps `doneAt` and `doneBy`; `reg` done needs `evidenceDate` no older than the extract age (422 `extract_too_old`);
  no evidence date in the future; `partner` is ticked by the partner's approval only (400 `not_allowed`).
- **Guards.** The preparer (who started or last submitted the file) never approves or rejects it
  (`reviewer_must_differ`). A high rating is approved only by a role holding `aml.approve` (partner only in the
  catalogue): the state machine refuses with `partner_only` and the approval asks the decision function for
  `aml.approve` too, so the decision is recorded. Approving sets `approvedBy`, `lastReview` (today, Europe/Sofia) and
  `nextReview` (+ the rating's interval).
- **Sealed personal data.** The risk answers and the beneficial owners (names, identifiers, dates of birth, country,
  share) are never in `data`, history lines, events or logs: one JSON object per file in `sealed_content`,
  AES-256-GCM under the field key (`COMPLIANCE_FIELD_KEYS`, `kid:base64` like conversation-service; the development
  key is refused behind an https issuer), bound to firm, type and id, opened into a copy of `data` for the response.
  `q` is an owner's whole name or identifier, matched through keyed HMAC indexes (`ownerIndex`, never in a response).
  Deleting a draft erases its sealed row.
- **Tenancy.** The firm is the token's `ws`. Every transaction starts with `FirmScope.bind` (`FirmTransactions`);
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

## Not built (slice B)

The training log (`/v1/training-log`), re-review reminders (`compliance.aml.rereview_due.v1` and `notify.requested`
from a scheduled sweep), retention (`keepUntil`, deleting files of former clients after the period, 5 years
`[verify]`), and a `ScreeningProvider` (PEP and sanctions screening stays a manual check).

## Tests

`AmlFileTest` (create, retry, duplicate, permissions, other firm and restricted clients, header edits, submit and its
missing checks, locks, both guards, approval dates, high risk and the partner, rejection, re-review, delete rule,
events), `AmlPartsTest` (answers and rating, checks and the extract's age, owners sealed and found by index, idempotent
adds, documents), `IsolationAndEventsTest` (RLS, member events, portal contacts, relay), `FlagOffTest`,
`ServedContractTest`, `ArchitectureTest` (layers, `@Requires`, the placeholder scoring). Against the local PostgreSQL
`compliance` database, each JVM in a throwaway schema; made-up names, identifiers of zeros and random UUIDs only.

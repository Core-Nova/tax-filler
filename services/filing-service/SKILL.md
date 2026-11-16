---
name: svc-filing-service
description: Contract and rules for the tax-case service — cases per taxpayer and year, interview answers, income items, status machine and client approval. Use when changing the questionnaire flow, case states, or how documents and answers become form input.
---

# filing-service

**Stack:** Kotlin, Spring Boot, PostgreSQL (relational core + JSONB answers).

## Contracts

- [openapi/filing.yaml](../../contracts/openapi/filing.yaml): cases, answers, documents and proposals
- [questions/README.md](../../contracts/questions/README.md): the interview step shape it stores answers for
- [documents/README.md](../../contracts/documents/README.md): needed documents, scanning and confirmation
- [computation/README.md](../../contracts/computation/README.md): the computation it snapshots
- [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml): the events it consumes and publishes

## Responsibilities

- Own the **tax case**: one taxpayer, one tax year, one form family.
- Store interview answers and typed income/relief items with provenance.
- Hold taxpayer tax identity (names, ЕГН/ЛНЧ, address, IBAN), field-encrypted.
- Drive the interview by asking tax-engine "what next?" and persisting answers.
- Accept extracted document fields from document-service as *proposals*; they
  become case data only when the user (or accountant) confirms them.
- Case status machine, including client approval of accountant-prepared returns.
- Store each computed result as an immutable snapshot with the rule-pack version.

## Model

```
tax_case(id, taxpayer_id, tax_year, currency, status, rule_pack_version,
         prepared_by, created_at, updated_at, version)
taxpayer_identity(taxpayer_id, enc_payload, key_id)
answer(case_id, question_key, value_jsonb, source, answered_by, answered_at)
item(id, case_id, kind, payload_jsonb, source_document_id, confirmed_by, confirmed_at)
   -- kind: employment | freelance | rent | sale | dividend | relief_children | ...
computation(id, case_id, input_hash, rule_pack_version, result_jsonb, created_at)
approval(case_id, computation_id, approved_by, approved_at)
```

`currency` is derived from `tax_year` (BGN ≤ 2025, EUR ≥ 2026) and never editable.

## Status machine

```
draft → in_progress → ready_for_review → (awaiting_client_approval →) approved
      → filing → filed → closed
any pre-filed state → abandoned
filed → correcting → filed
```

- `awaiting_client_approval` is entered only when `prepared_by` is an accountant.
- `approved` binds to one `computation_id`. Any later change to answers or items
  drops the case back to `in_progress` and voids the approval.
- Only the taxpayer (`sub` with no `act` claim) may approve.
- Today the database allows only `in_progress`, `ready_for_review`, `prepared` and `abandoned`
  (`V1__cases.sql`). No transition rules are enforced yet (item I12); the machine above is the target.

## API

- `POST /cases`, `GET /cases?taxpayer=`, `GET /cases/{id}`
- `GET /cases/{id}/interview/next` → next question(s) from tax-engine
- `PUT /cases/{id}/answers/{key}`
- `GET/POST/PUT/DELETE /cases/{id}/items`
- `POST /cases/{id}/proposals/{documentId}/confirm` — accept/correct extracted fields
- `GET /cases/{id}/documents` — documents with a proposal or stored values, by source
  (`SCANNED` / `TYPED`), status and warnings; never field values (contracts/documents/README.md)
- `POST /cases/{id}/compute` → snapshot; `GET /cases/{id}/computations/latest`
- `POST /cases/{id}/submit-for-approval`, `POST /cases/{id}/approve`

Writes use optimistic concurrency (`If-Match` on `version`): the taxpayer and
the accountant may have the same case open.

## Events

Consumes: `document.extracted`, `filing.recorded`, `delegation.revoked`,
`user.deleted`.
Publishes: `case.created`, `case.status_changed`, `case.approved`,
`case.data_accessed` (for audit).

## Rules

- Authorize on the token's `sub` = `taxpayer_id`; record `act` as `answered_by`.
- The service never computes tax. If a number is needed it calls tax-engine.
- Answers are keyed by stable question keys defined in the rule pack; never by
  screen position.
- Opening a past year's case uses that year's rule pack and currency, always.
- Pack versions (QX04): on every interview step the case's stored `rule_pack_version` is replaced by the `packVersion` the engine returns (no case-version bump). Answers are never dropped for a version change; only the engine's `obsolete` list deletes answers, and answers to keys the pack no longer declares stay stored and are ignored.
- Deleting a user erases identity and answers but keeps a minimal filing record
  where the law requires retention (see `skills/design/design-considerations`).

## Tests

- State-machine tests: every illegal transition is rejected; approval is voided
  by any change.
- Concurrency test: two writers, one wins, the other gets 409 `case_changed`.
- Contract tests (Pact) with bff as consumer and tax-engine as provider.
- Encryption test: no ЕГН or IBAN appears in a raw database dump or in logs.

## Usage events

Publishes on stream `FILING` after commit (`CaseUsageEvents`): `case.created`, `case.answered` (first
answer of a case), `case.documents_started` (first confirmed or typed document), `case.proposal_confirmed`
(`fieldsTotal` = fields with a value proposed or confirmed, `fieldsCorrected` = those whose confirmed value
differs). Once-per-case events use the markers `first_answer_event_at` / `documents_started_event_at`
(migration V4), claimed atomically. Counts only, no values. Contract: `contracts/events/usage.md`.

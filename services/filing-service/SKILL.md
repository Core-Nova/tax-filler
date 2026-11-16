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
taxpayer_details(case_id, names, egn_enc/egn_kid, iban_enc/iban_kid, address_enc/address_kid, phone, email, details_jsonb)
   -- replaces the planned taxpayer_identity; sealed columns, see "Field encryption"
answer(case_id, question_key, value_jsonb, source, answered_by, answered_at)
item(id, case_id, kind, payload_jsonb, source_document_id, confirmed_by, confirmed_at)
   -- kind: employment | freelance | rent | sale | dividend | relief_children | ...
computation(case_id, case_version, rule_pack_version, result_jsonb, computed_at)   -- pk (case_id, case_version)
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
- `GET /cases/{id}/details`, `PUT /cases/{id}/details` — "Your details" (I10), see below
- `GET /cases/{id}/computation` — the computation of the current case version, stored with its rule-pack
  version (I11); `GET /cases/{id}/missing` — the "to finish" list (I13). There is no separate `POST .../compute`
  or `computations/latest`: the GET computes when no result exists for the current version.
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
- Encryption test: no ЕГН or IBAN appears in a raw database dump or in logs (`TaxpayerDetailsTest`,
  `crypto/FieldCipherTest`).

## Field encryption (I03)

- `crypto/`: `FieldCipher` (AES-256-GCM, random 12-byte IV per value, stored as `<col>_enc` = base64(iv | ciphertext |
  tag) next to `<col>_kid`), `KeyProvider`. The associated data is `caseId|column`, so a value cannot be moved to
  another row or column. Decryption picks the key by the stored key id: add the new key to `FILING_FIELD_KEYS`
  (`kid1:base64key,kid2:base64key`, 32 bytes each), set `FILING_FIELD_KEY_ACTIVE` to it, keep the old one until
  rows are re-saved (there is no re-encryption job yet).
- With no keys configured a fixed development key (`dev-insecure-key`, public) is used; the service **refuses to
  start** when that would happen behind an https issuer (same rule as identity-service's MFA key).
- Column names in the associated data are part of the format (`egn_enc`, `iban_enc`, `address_enc`): never rename
  them without re-sealing. Never log a plaintext or a ciphertext.

## Taxpayer details (I10)

- Table `taxpayer_details` (V5): names and contact plain; personal number, IBAN and address sealed; `details` jsonb
  holds the computation inputs the questionnaire does not collect (`children.count`, `children.disabled_count`,
  `relief.*`, `advance.freelance`: keys in `contracts/computation/README.md`).
- Read needs `case:read`, write `case:write` (a delegate may do both within the granted scopes and years). The
  personal number is masked (`******1234`) unless the owner in person asks `?reveal=egn` (a delegate gets 403
  `reveal_owner_only`). Echoing the masked number in a PUT keeps the stored one.
- A PUT replaces the whole set, bumps the case version (`If-Match`, 409 `case_changed`) and returns every
  validation problem at once as `validation_failed` with `errors[{field, code}]`. IBAN must be Bulgarian.
- While nothing is stored, GET adds `suggested` from confirmed items (`employee_name`/`recipient_name`,
  `employee_egn`/`recipient_egn`, `payout_iban`/`iban`); suggestions are never stored by a read; a delegate sees suggested EGN and IBAN masked (last 4).

## Computation and missing (I11, I13)

- `ComputationService` builds `CaseInput` (`CaseInputBuilder`: answers, one item per document with fields of the
  `*_name`, `*_egn`, `*_iban` kinds left out, details) and calls tax-engine `compute`. The result is kept in
  `computation` (V6) keyed `(case_id, case_version)` with the engine's `packVersion`; a read returns it only for the
  current version, so a changed answer, item or detail always recomputes. Engine failure: 503 `engine_unavailable`,
  nothing stored. Past results stay in the table (history); a result is not re-run when only the pack changes.
- `GET /cases/{id}/missing` = engine `missing` entries, then own `DETAIL` entries `name` (first and last name),
  `egn`, `address`, and `iban` when the stored computation is a refund (`tax.result` below zero).

## Usage events

Publishes on stream `FILING` after commit (`CaseUsageEvents`): `case.created`, `case.answered` (first
answer of a case), `case.documents_started` (first confirmed or typed document), `case.proposal_confirmed`
(`fieldsTotal` = fields with a value proposed or confirmed, `fieldsCorrected` = those whose confirmed value
differs). Once-per-case events use the markers `first_answer_event_at` / `documents_started_event_at`
(migration V4), claimed atomically. Counts only, no values. Contract: `contracts/events/usage.md`.

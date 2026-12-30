# Documents contract (phase L)

How the documents page works end to end. Scanning is done by document-service
(`contracts/openapi/document.yaml`); which documents a user needs comes from tax-engine; what the
user confirms becomes case data in filing-service. **Extraction only proposes: nothing enters the
return until the user confirms it.**

## 1. Which documents are needed — tax-engine

`POST /v1/{country}/{year}/documents/required` (CY05; the year-only path is a deprecated BG alias) with `{ "answers": { ... } }` →

```jsonc
{
  "documents": [
    {
      "docType": "sb_45_1",            // matches document-service template doc_type
      "required": true,
      "count": 2,                      // e.g. one per employer (E1 = "2")
      "title": { "bg": "Служебна бележка от работодател", "en": "Employer certificate" },
      "help": { "bg": "...", "en": "..." },
      "because": ["E1"],               // question keys that made it required
      "why": { "bg": "...", "en": "Shows your salary and the tax your employer withheld." },
      "where": { "bg": "...", "en": "Ask each employer for it. It is issued after the year ends." },
      "availableFrom": "2027-01-31",   // absent: exists at once
      "portalKind": "certificate"      // id, certificate, contract, statement, relief, other
    }
  ]
}
```

**Portal fields (AF58, pack 2026.1.0; additive, `schemaVersion` of this contract stays 1).** A document type of
`documents.yaml` may carry four optional fields, served resolved by `documents/required`:

- `why`, `where` (texts in the pack's languages): why the return needs it and where the person gets it. Plain words:
  the engine refuses a pack whose `why` or `where` holds a placeholder (`{…}`, `%s`) or an amount (a number with a
  currency, or money with two decimals), as for notice texts. Absent: the portal shows `help` alone.
- `availableFrom`: the due shape of `deadlines.yaml` (`{ monthsAfterPeriod, day }`, day 1 to 31 or `last`) counted from
  the end of the tax year, served as a date (`{ monthsAfterPeriod: 1, day: 31 }` of 2026 is `2027-01-31`). Not moved off
  weekends or holidays. Absent: available at once (no field in the answer). work-service uses it to start a line as
  "not available yet".
- `portalKind`: the portal's display group, `id`, `certificate`, `contract`, `statement`, `relief` or `other`; always in
  the answer, `other` when the pack gives none.

In BG/2026 every listed type except `other` has `why`, `where` and `portalKind`; `availableFrom` is set for the
employer certificate (31 January), the NRA data (1 March), the on-request certificates `sb_45_5` and `sb_45_7`, the
broker report and the bank certificate (1 January). Where to get a document and from when it exists are `[verify]`
in the pack's comments. The year's payment details are a separate pack file, `payment.yaml`, served by
`GET /v1/{country}/{year}/payment` (AF60; [tax-engine SKILL](../../services/tax-engine/SKILL.md#api)).

**Health mark (additive, no pack uses it yet).** A type of `documents.yaml` may carry `dataCategory: health`: the paper is
health data as a whole (a disability decision). filing-service reads the mark from the bundled pack; when the person withdraws
the `health_data` consent it removes such documents from every own return never filed and names them in
`case.health_data_erased` (`documentIds`), from which document-service deletes the files. document-service also deletes by the
`consent` mark of its own registry of document types.

Rules live in the rule pack (`rulepacks/BG/2026/documents.yaml`), never in code. Initial rules
(from the design tab "UI 2 · Questionnaire", section Documents):

| docType | Required when | count |
| --- | --- | --- |
| `sb_45_1` employer certificate | S1 includes `employed` | E1 (`3+` → 3) |
| `smetka_izplateni_sumi` payment slips (образец № 3а) | F2 includes `companies` and F3 is not `yes`, or R2 in (`company`, `both`); listed (optional) also for F2 `companies` with F3 `yes`. An `sb_45_5` item counts for it (`satisfiedBy`) | any, repeatable |
| `sb_45_5` annual certificate of the payer (чл. 45, ал. 5, образец № 3) | never (issued only on request); listed with F2 `companies` or R2 in (`company`, `both`) | any, repeatable, optional |
| `sb_45_4` (retired) | never listed (`retired: true`): kept so items confirmed under it keep their fields and compute | — |
| `nra_income_statement` one entry per row of the NRA data (DX15) | always | any, repeatable, optional; stands in for `sb_45_1`, `smetka_izplateni_sumi`, `own_business_income`, `other_income` (`satisfiedBy`) |
| `own_business_income` business income per code without a payer document (DX16) | required: S1 `freelance`, F3 `yes` and F2 `companies`; listed also for F2 `individuals` or `abroad` | any, repeatable |
| `sb_45_7` certificate for чл. 35 income (образец № 4, DX16) | never (issued on request); listed with S1 `other_sources` and O2 in (`company`, `both`) | any, repeatable, optional |
| `other_income` one income from other sources, чл. 35 (DX16) | S1 includes `other_sources`; `sb_45_7` or `nra_income_statement` stand in | any, repeatable |
| `notary_deed` one entry per property sold (Appendix 5 Table 1) | P1 includes `realestate` | any, repeatable |
| `broker_statement` one entry per trade of shares, funds, currency or crypto (Appendix 5 Table 2) | P1 includes `securities` | any, repeatable |
| `parent_declaration` (retired, DX10) | never listed: forms 2005 and 2006 are the claimant's own declarations, printed pre-filled by submission-service from the children in "Your details" | — |
| `donation` | L6 = `yes` | any, repeatable |
| `mortgage_bank_certificate` bank certificate of the mortgage interest (чл. 22а) | L7 = `yes`, L7A = `yes` and L7B = `no` (the spouse does not use the relief) | any, repeatable |
| `home_repair_invoice` document for the labour of a home repair (чл. 22е) | L9 = `yes` | any, repeatable |
| `foreign_tax_proof` proof of tax paid abroad (Appendix 9) | A3 = `yes` | any, repeatable |
| `other` | always | optional, any number |

Types without a scanner template yet (`nra_income_statement`, `own_business_income`, `sb_45_7`, `other_income`, `donation`, `mortgage_bank_certificate`, `home_repair_invoice`,
`foreign_tax_proof`, `other`) are stored and shown with "type the values" instead of extracted fields.

### NRA statement, typed business income, other sources (DX15, DX16, DX19)

- **`nra_income_statement`** (DX15): one entry per row of the helper table the NRA shows in the prefilled return (portal.nra.bg,
  with an NRA PIK code or a qualified electronic signature; employers' data are there after 1 March). Fields: `payer_eik`
  (required), `payer_name` (label), `income_code` (required choice: 101 to 103, 301, 3011, 302 to 305, 3061, 306, 307, 401 to
  403, 601, 603 to 606), `amount` (required: for an employer column 5 of its report, before contributions; otherwise the
  gross paid), `contributions`, `tax_withheld`, `main_employer` (checkbox), the employer reliefs `relief_working_capacity`,
  `relief_voluntary_pension`, `relief_voluntary_insurance`, `relief_pension_service`, `relief_donations`, `relief_children`,
  `relief_children_disabled` (same keys as `sb_45_1`), `tax_year`. Entries typed before DX15 (`payer_name`, `total_income`,
  `tax_withheld`) keep their fields (`total_income` stays declared) and are not computed. The engine use: see
  contracts/computation/README.md, "NRA statement".
- **No payslip type** (DX19, finding 17): payslips are not a source for the return. The help of `sb_45_1` and of the NRA
  statement tells a person without a certificate to add the employer's rows from the NRA statement and how to get it.
- **`own_business_income`** (DX16): `description` (label), `income_code` (required choice of 301 to 307 and 3061; rent codes
  are refused), `gross_amount` (required), optional `payer_eik`, `payer_name` (a payer of 304 or 307 then appears in Appendix
  3 Part I), `tax_year`. No contributions field: a self-insured person's contributions come from F6, F7 and the yearly
  balance.
- **`sb_45_7`** (образец № 4 по чл. 45, ал. 7; 2019 text `[verify]`): `payer_name`, `payer_eik`, `tax_year` (required),
  `recipient_name`, `recipient_egn`, rows 1 to 5 `income_601`, `income_603`, `income_604`, `income_605`, `income_606`, row 6
  `tax_withheld` (advance tax under чл. 44а).
- **`other_income`**: `description` (label), `income_code` (required choice 601, 603, 604, 605, 606), `amount` (required),
  `payer_name`, `payer_eik`, `tax_withheld`, `tax_year`.

### Relief documents (DX10 to DX12)

- **`home_repair_invoice`** (Appendix 10 Part VIII т. 6; not attached, чл. 22е, ал. 5): `issuer_name` (required, the label),
  `issuer_eik` (a firm) or `issuer_egn` (a person; ЕГН or ЛНЧ), `document_number` and `document_date` (required),
  `labour_amount` (required: the labour paid, what the relief counts), `total_amount` (optional: the total paid by the
  document, т. 6.5, when it also has materials). The name and the personal number never reach tax-engine. The home's
  address (т. 3.1 to 3.5) is one per return: filing-service details `repairedHome` (DX12b), not a document field.
- **`mortgage_bank_certificate`** (Appendix 10 Part V т. 1, attached): `bank_name` (required), `bank_eik`, `contract_number`,
  `contract_date` (required), `principal`, `interest_on_limit` (required: interest paid in the year on the first
  EUR 51 129.19 of the principal; this is the relief), `interest_total` (all interest of the year, shown as the claim).
  Spouse data of Part V т. 6 (names, ЕГН/ЛНЧ) and т. 3 (who signed the loan) are filing-service details `spouse`
  (sealed, DX12b); whether the spouse claims the relief is the answer L7B.
- **`foreign_tax_proof`** (Appendix 9, attached): `country`, `income_amount`, `tax_paid` (required), `income_kind`,
  `currency`, `document_number`, `document_date`. Nothing is computed from it yet (WARNING `foreign_tax_not_computed`;
  income from abroad routes to an accountant).
- **`donation`** (Appendix 10 Part IV: totals per recipient code 01, 02, 03, which are our classes high, mid, low by cap;
  attached: proof the recipient is on the list and received the gift): `recipient_name`, `recipient_class` (required),
  `amount` (required), and since DX12 `recipient_eik` and `donation_date`. Part IV asks only the totals per code, which
  the engine sums.
- **`parent_declaration`** is retired: never listed, items confirmed under it keep their fields; the engine never read it.

### Employer certificate `sb_45_1` (DX01 to DX05)

The fields follow the official certificate (образец № 1 по чл. 45, ал. 1 ЗДДФЛ; 2025 edition: order ЗМФ-1099, ДВ 109/2025),
see `skills/tax-law/bg/source-documents`. The scalar amounts are the issuing employer's own row of the income table:
`taxable_income` = column 5 (before contributions), `contributions_withheld` = columns 6 to 8, `advance_tax` = column 9,
`income_code` = column 2 (101, 102, 103; empty = 101). `main_employer` is the box "Работодател по основно трудово
правоотношение към 31 декември на данъчната година"; a main employer fills the reconciliation rows: `annual_tax_base`
(row 6) and the reliefs it applied (`relief_working_capacity` row 7, `relief_voluntary_pension` 8,
`relief_voluntary_insurance` 9, `relief_pension_service` 10, `relief_donations` 12, `relief_children` 13,
`relief_children_disabled` 14; an employer that is not the main one fills 7 to 9, 13 and 14 with reliefs used in advance).
`tax_total` (required) is row 20, the tax to deduct. Rows a main employer lists for other employers go in `other_1_*` and
`other_2_*` (EIK, code, column 5, contributions). `employee_egn` takes an ЕГН or an ЛНЧ (field type `egn` accepts both in
filing-service; the scanner type is `personal_id`). Items confirmed before these fields may still carry `tax_withheld`
and `reconciliation_done`; tax-engine reads them as `tax_total` and `main_employer`. The scanner reads the header, row 1.1
(columns 5, 6, 9), row 6 and row 20; the relief rows and other employers' rows are typed.

### Payers' documents: `sb_45_5` and `smetka_izplateni_sumi` (DX06 to DX09)

Both follow the samples of order ЗМФ-996 (ДВ 94/2019; the 2024 and 2025 editions were not found as files, `[verify]`).
`sb_45_5` (образец № 3, issued on request within 14 days): payer box (`payer_name`, `payer_eik`), person
(`recipient_name`, `recipient_egn`: ЕГН/ЛНЧ), `tax_year`, then one column per code group with rows 1 gross before
expenses, 2 contributions, 3 tax under чл. 43, 4 tax under чл. 44: `income_301`, `contributions_301`, `tax_301`;
`income_302_305`, `contributions_302_305`, `tax_302_305`; `income_306_307`, `contributions_306_307`, `tax_306_307`;
`income_401_403`, `tax_401_403`. The form prints no single code; `code_302_305`, `code_306_307`, `code_401_403` are
`choice` fields the person fills where the column needs it (304 and 307 for Appendix 3 Part I, 3061 for a lawyer's 40%).
`smetka_izplateni_sumi` (образец № 3а, one per payment, for business income and rent): payer and person as above,
`contract_number`, `contract_date`, `quarter` (choice 1 to 4, typed: the scanner does not read the boxes), rows 1
`gross_amount`, 2 `statutory_expenses` (an **amount**, 10, 25, 40 or 60% of row 1), 3 `taxable_income`, 4
`taxable_part`, 5 `insurable_income`, 6 `contributions_withheld`, 7 `advance_base`, 8 `tax_withheld`, 9 `net_amount`, and
`income_code` (choice, typed). Neither form is issued for business income to a self-insured person who declared it to
the payer (the forms' notes; чл. 45, ал. 6 now `[verify]`), so with F3 = `yes` the slips are not required; rent slips are
issued anyway. Older slip items may carry `expense_percent`, `payment_date`, `payout_iban`, `self_insured`: only
`expense_percent` is still read (when row 2 is empty). `satisfiedBy` on a document rule names types that stand in for it
when tax-engine counts missing documents (`/missing`).

### Sales: `notary_deed` and `broker_statement` (DX13, DX14)

Both are typed (no official sample exists; Appendix 5, образец 2051, 2025 edition, says what each sale needs).
`notary_deed`, one per property sold: `property_name` (label), `sale_price` (required; from the deed of the sale),
`acquisition_cost` (from the document by which the person acquired the property, a separate paper; not required: 0 for a
gift, not needed for an inherited property), `acquired_by` (choice `purchase`, `built`, `inheritance`, `gift`,
`restitution`; inheritance and restitution are exempt under чл. 13, ал. 1, т. 26, a gift has acquisition price 0 under чл. 33,
ал. 6, т. 3), `share` (text: "1/2", "50" or "50%"; when given, both prices are for the whole property and the share applies
to both; empty = the prices are the person's own), `instalments` (checkbox: the price is paid over several years, code 502)
with `received_in_year` (what the person received in the year), `income_code` (choice 501 or 502), `sale_date`,
`acquisition_date` (they decide the holding period when both are given), and as before `holding`, `home`, `land`,
`currency`. `broker_statement`, one per trade (a lot of the broker's realised gains report): `instrument`, `isin`,
`asset_kind` (choice `shares`, `government_bonds`, `bonds`, `derivatives`, `other` → code 508; `crypto` → 5082; `forex` →
509), `income_code` (choice 508, 5082, 509; used when the kind is not given), `trade_date`, `venue` (exchange or MIC, for the
person and the accountant), `proceeds` and `cost` (required, in euro at the BNB rate of the trade date: other currencies are
not converted), `regulated_market` (meaning unchanged: the trade was made on a regulated EU/EEA market, or is a redemption
by an EU/EEA fund; it exempts only shares, fund units and government securities), `currency`, `tax_year`. Items confirmed
before DX13 have no `asset_kind`: they are read as shares (code 508), as before.

**From a CSV file (K19, flag `documents.broker_csv`).** Instead of typing each trade, the person may upload one CSV file in our
own neutral layout `neutral_csv_v1` (header-only template at `GET /api/v1/documents/broker-csv/template`; columns
`trade_date`, `instrument`, `asset_kind`, `currency`, `proceeds`, `cost`, optional `isin`, `venue`, `regulated_market`,
`income_code`). It is not any broker's export format (none is confirmed from a primary source; broker layouts are `[verify]`).
`POST /api/v1/cases/{id}/documents/broker-csv` makes one `broker_statement` document per row (document-service, events with
`source: import`), filing-service keeps one proposal each, and `POST /api/v1/cases/{id}/proposals/confirm-many` confirms them
as they are; a trade of another year or with a value the field list refuses stays a proposal to check by hand.

### Repeatable documents and names (J08)

A type with `repeatable: true` (employer certificates, notary deeds, broker statements, donations) may get more documents
than `count`; the app shows "Add another", and Edit and Remove on each document. `labelField` names the text field that
names one document in a list ("Employer 1: Acme"); filing-service returns its value as `label` in `GET .../documents`.
A `choice` field has fixed `options`. Full design: `contracts/questions/README.md`, section "Repeaters".

## 2. Upload and scan — BFF in front of document-service

Client → BFF (cookie + CSRF as everywhere) → document-service with the user's token:

| Client call | BFF → document-service |
| --- | --- |
| `GET /api/v1/cases/{caseId}/documents` → `{ required: [...from tax-engine via filing...], documents: [...] }` | `GET /v1/documents?caseId=` + filing-service `GET /v1/cases/{id}/documents/required` |
| `POST /api/v1/cases/{caseId}/documents` `{ docTypeHint, contentType, size, filename }` → `{ documentId, uploadUrl, method, headers }` | `POST /v1/documents` (taxYear from the case) |
| browser `PUT uploadUrl` with the file bytes | directly to S3, not through BFF |
| `POST /api/v1/cases/{caseId}/documents/{documentId}/complete` | `POST /v1/documents/{id}/complete` |
| `GET /api/v1/cases/{caseId}/documents/{documentId}` → status, docType, fields | `GET /v1/documents/{id}` |
| `GET /api/v1/cases/{caseId}/documents/{documentId}/pages/{n}.png` | `GET /v1/documents/{id}/pages/{n}.png` (streamed) |
| `GET /api/v1/cases/{caseId}/documents/{documentId}/text` | `GET /v1/documents/{id}/text` (K27, the recognised text) |
| `DELETE /api/v1/cases/{caseId}/documents/{documentId}` | `DELETE /v1/documents/{id}` |

The pre-signed upload URL points at the S3 store. In development that is `http://localhost:8333`;
the BFF does not rewrite it. In the cluster it must be reachable from the browser through the
ingress at `https://taxfiller.localhost/s3/...` (phase K822 decides; until then documents work in
development only).

Tile states (design tab "UI 4 · Mobile"): needed → uploading → reading → check values → done;
could not read; typed by hand.

## 3. Check values and confirm — filing-service

filing-service consumes `document.extracted` (stream `DOCUMENT`) and stores a **proposal** per
document: the fields with confidence, page and box. It never turns them into case data by itself.

| Endpoint (filing-service; BFF exposes the same under `/api/v1`) | Purpose |
| --- | --- |
| `GET /v1/cases/{id}/documents/required` | calls tax-engine with the case's answers; returns section 1 |
| `GET /v1/cases/{id}/documents` | the case's documents by source: `{ documents: [{ documentId, docType, source, status, warnings, at }] }` (below) |
| `GET /v1/cases/{id}/proposals/{documentId}` | proposed fields: `{ docType, fields: [{ key, label{bg,en}, type, value, confidence, page, bbox }] }` |
| `POST /v1/cases/{id}/proposals/{documentId}/confirm` with `If-Match` and `{ "fields": { key: value } }` | stores confirmed **items** (source = document id, confirmed_by = actor); bumps the case version |
| `POST /v1/cases/{id}/documents/{documentId}/manual` with `{ docType, fields }` | "I don't have it / could not read": typed values become items with source = typed |

Field labels for display come from the scanner template's field keys mapped in the rule pack
(`documents.yaml`, `fields:` per docType with `{bg, en}` labels and the answer type).

`GET /v1/cases/{id}/documents` needs `documents:read` and contains no field values except the short `label` of a repeatable type (J08). One entry per
document that has a proposal or stored values:

| Field | Meaning |
| --- | --- |
| `source` | `SCANNED` (read from an upload) or `TYPED` (values entered by hand, items with source `typed`) |
| `status` | `proposed` (waiting for the user), `confirmed`, `failed` (could not be read) |
| `warnings` | the proposal's warnings (section above); empty for `TYPED` |
| `at` | when the entry last changed (items stored, or proposal received) |

A document that was scanned and then typed by hand is `TYPED` / `confirmed`. A typed document
with no upload at all is listed too, because document-service never saw it.

The BFF's `GET /api/v1/cases/{id}/documents` makes one call to this endpoint (2 s limit; if it
fails the list is shown as document-service reported it) and merges it: each stored document gets
`source`, `proposalStatus`, `confirmed: true` (scanned and confirmed), `typed: true` (typed by hand)
and `warnings` when there are any; typed documents document-service does not list are added as
`{ documentId, status: "done", docType, source: "TYPED", typed: true, createdAt, updatedAt }`.
The app builds tile state from this alone, with no memory of its own for done or typed tiles.

**A document stays where it was added (TX21).** The type the scan reads never moves a document. `docTypeHint` is the tile it was
added to, `docType` the type read, `placedType` the person's own answer. The app shows it on `placedType`, else on the hint, else on
the type read (`placeOf`, apps/client `src/documents/placement.ts`); without any of them it is in "Other documents", never hidden:

| Read as                                    | What the app does                                                                       |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| the tile's type, or `unknown`              | nothing new: check the values, or "we could not read it"                                |
| another type that has a tile               | says what it looks like; "Move it to ..." or "Keep it here"                             |
| a type without a tile, or outside a return | the same question; it moves to "Other documents" (`outsideReturn: true`: it is kept only) |

The answer is `PUT /api/v1/cases/{id}/documents/{documentId}/placement` `{ "docType": "..." }`, which filing-service stores. A
document kept against the type read has its values typed by hand; the values read belong to the other type.

**Special data in a firm's files (TX21).** A file whose type is `special` (health, offences) is listed with `special: true` and
without the values read. They and the bytes open only with `?show=special`: 428 `special_data_confirmation_required` without it, 403 without
`client.special.read` (partner, accountant), and each opening is recorded.

The proposal also carries `warnings` (always present, possibly empty). Today one kind exists:
`{ "code": "year_mismatch", "documentYear": 2022, "caseYear": 2026 }` when the document's
`tax_year` field differs from the case. The UI shows it and asks for one extra tap before
"Looks right"; confirming stays allowed.

Stuck documents: a document left in `queued` or `reading` for 2 minutes is re-queued by the
worker (`attempts` counts tries, starting at 1); after the third try it becomes `failed` with
`failureReason: "processing_timeout"`. Calling `complete` again on a stale document does the same
("Try again" in the UI); on a fresh one it changes nothing.

Confidence handling in the UI: a field with confidence < 0.9 is shown **empty** with an amber hint
"Please type this value" and the outlined place on the page; the user must fill it before "Looks
right" enables. Values ≥ 0.9 are pre-filled but editable.

Authorization: as everywhere — subject owns the case; delegates need `documents:read` /
`documents:write` (+ `case:write` to confirm) for the tax year; strangers get 404.

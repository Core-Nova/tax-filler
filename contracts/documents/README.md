# Documents contract (phase L)

How the documents page works end to end. Scanning is done by document-service
(`contracts/openapi/document.yaml`); which documents a user needs comes from tax-engine; what the
user confirms becomes case data in filing-service. **Extraction only proposes: nothing enters the
return until the user confirms it.**

## 1. Which documents are needed — tax-engine

`POST /v1/{year}/documents/required` with `{ "answers": { ... } }` →

```jsonc
{
  "documents": [
    {
      "docType": "sb_45_1",            // matches document-service template doc_type
      "required": true,
      "count": 2,                      // e.g. one per employer (E1 = "2")
      "title": { "bg": "Служебна бележка от работодател", "en": "Employer certificate" },
      "help": { "bg": "...", "en": "..." },
      "because": ["E1"]                // question keys that made it required
    }
  ]
}
```

Rules live in the rule pack (`rulepacks/2026/documents.yaml`), never in code. Initial rules
(from the design tab "UI 2 · Questionnaire", section Documents):

| docType | Required when | count |
| --- | --- | --- |
| `sb_45_1` employer certificate | S1 includes `employed` | E1 (`3+` → 3) |
| `sb_45_4` certificate for other income | F2 includes `companies`, or R2 in (`company`, `both`) | 1 |
| `smetka_izplateni_sumi` payment slips | F2 includes `companies` | 1, optional |
| `nra_income_statement` | always | 1, optional |
| `parent_declaration` | L1 = `no` | 1 |
| `other` | always | optional, any number |

Types without a scanner template yet (`nra_income_statement`, `parent_declaration`, `other`) are
stored and shown with "type the values" instead of extracted fields.

### Employer certificate `sb_45_1` (DX01 to DX05)

The fields follow the official certificate (образец № 1 по чл. 45, ал. 1 ЗДДФЛ; 2025 edition: order ЗМФ-1099, ДВ 109/2025),
see `skills/tax-law/bg-source-documents`. The scalar amounts are the issuing employer's own row of the income table:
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

### Repeatable documents and names (J08)

A type with `repeatable: true` (employer certificates, notary deeds, broker statements, donations) may get more documents
than `count`; the app shows "Add another", and Edit and Remove on each document. `labelField` names the text field that
names one document in a list ("Employer 1: Acme"); filing-service returns its value as `label` in `GET .../documents`.
A `choice` field has fixed `options`. Full design: `contracts/questions/README.md`, section "Repeaters".

## 2. Upload and scan — BFF in front of document-service

Client → BFF (cookie + CSRF as everywhere) → document-service with the user's token:

| Client call | BFF → document-service |
| --- | --- |
| `GET /api/v1/cases/{caseId}/documents` → `{ required: [...from tax-engine via filing...], documents: [...] }` | `GET /documents?caseId=` + filing-service `GET /cases/{id}/documents/required` |
| `POST /api/v1/cases/{caseId}/documents` `{ docTypeHint, contentType, size, filename }` → `{ documentId, uploadUrl, method, headers }` | `POST /documents` (taxYear from the case) |
| browser `PUT uploadUrl` with the file bytes | directly to S3, not through BFF |
| `POST /api/v1/cases/{caseId}/documents/{documentId}/complete` | `POST /documents/{id}/complete` |
| `GET /api/v1/cases/{caseId}/documents/{documentId}` → status, docType, fields | `GET /documents/{id}` |
| `GET /api/v1/cases/{caseId}/documents/{documentId}/pages/{n}.png` | `GET /documents/{id}/pages/{n}.png` (streamed) |
| `DELETE /api/v1/cases/{caseId}/documents/{documentId}` | `DELETE /documents/{id}` |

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
| `GET /cases/{id}/documents/required` | calls tax-engine with the case's answers; returns section 1 |
| `GET /cases/{id}/documents` | the case's documents by source: `{ documents: [{ documentId, docType, source, status, warnings, at }] }` (below) |
| `GET /cases/{id}/proposals/{documentId}` | proposed fields: `{ docType, fields: [{ key, label{bg,en}, type, value, confidence, page, bbox }] }` |
| `POST /cases/{id}/proposals/{documentId}/confirm` with `If-Match` and `{ "fields": { key: value } }` | stores confirmed **items** (source = document id, confirmed_by = actor); bumps the case version |
| `POST /cases/{id}/documents/{documentId}/manual` with `{ docType, fields }` | "I don't have it / could not read": typed values become items with source = typed |

Field labels for display come from the scanner template's field keys mapped in the rule pack
(`documents.yaml`, `fields:` per docType with `{bg, en}` labels and the answer type).

`GET /cases/{id}/documents` needs `documents:read` and contains no field values except the short `label` of a repeatable type (J08). One entry per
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

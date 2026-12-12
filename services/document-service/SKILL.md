---
name: svc-document-service
description: Contract, pipeline and template format for the document scanning service — rule-based OCR, form identification and field extraction with no LLM or cloud ML. Use when adding a document template, tuning extraction, or changing the upload flow.
---

# document-service

**Stack:** Python 3.12, FastAPI (API) + worker processes (pipeline), OpenCV,
Tesseract 5 (`bul` + `eng` traineddata), pdfplumber / pypdfium2 for text layers,
zxing-cpp for barcodes, PostgreSQL (metadata + extraction JSONB), S3-compatible
object storage (originals), NATS JetStream (jobs and events), ClamAV.

**Builds alone:** in `services/document-service`: `uv sync --frozen` then `uv run pytest -q` (own `pyproject.toml` and `uv.lock`); CI runs it only when this folder, `docker-compose.yml` or `infra/` changes.

**Hard constraint:** no LLM, no cloud OCR, no model trained on user documents.
Everything is deterministic: the same file and template version give the same
output. Note: Tesseract's default LSTM recogniser is a small local neural
network. If that is ruled out, switch to the legacy engine (`--oem 0`, needs the
legacy `tessdata` files) and expect lower accuracy on photos.

## Contracts

- [openapi/document.yaml](../../contracts/openapi/document.yaml): upload, scan and page images
- [documents/README.md](../../contracts/documents/README.md): the upload and scan flow end to end
- [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml): the events it publishes and consumes
- [events/audit.md](../../contracts/events/audit.md): every access decision (document create, read, list, pages,
  complete, delete; the export) becomes an `audit.decision.v1` record (PV08). `services/` decides with the same rules as
  before (`scope_decision`, `document_decision`: owner, or a delegate within scope and years; someone else's document is
  `not_found`) and hands each decision to `api/audit.py` `DecisionAuditor`, which builds the record with
  `docscan.authz.to_decision_record` and publishes it straight to NATS (subject `audit.decision.v1`, stream `AUDIT`,
  `Nats-Msg-Id` = decision id): this service has no transactional outbox. Owners' own reads are sampled
  (`AUDIT_OWNER_READ_SAMPLE_RATE`, default 0.0; writes `AUDIT_OWNER_WRITE_SAMPLE_RATE`, 1.0). When the record cannot be
  published a delegate gets 503 `audit_unavailable`; an owner goes on and `DecisionAuditor.counts["lost"]` grows.
- Revoked grants (PV11): `api/revoked.py` keeps a `RevokedGrantCache` (grant id until the grant's planned end, at most 24
  hours) fed by `RevokedGrantFollower`, an ordered (ephemeral) consumer per instance on `identity.grant.revoked.v1`
  (stream `GRANTS`, `GRANTS_STREAM` / `GRANTS_SUBJECT_PREFIX`) that starts 10 minutes back, started in the API's lifespan
  after NATS connects. A delegated token whose `delegation_id` is in the cache gets 403 `grant_expired` on every route
  (`scope_decision`: after the scope check, before the year; a document is refused before it is looked up, so the answer
  says nothing about it), recorded as a decision like any other. Tests: `tests/test_revoked_grants.py`,
  `tests/service/test_revoked_grants.py`.

## Responsibilities

- Issue pre-signed upload URLs; register documents against an owner and a case.
- Validate, virus-scan and store originals (encrypted, per-tenant key prefix).
- Run the pipeline; store results; publish `document.extracted`.
- Serve page images and field bounding boxes for the confirm screen.
- Delete originals and results on request or at retention expiry.

It does **not** decide what a field means for the tax result; that is the
filing-service / tax-engine mapping.

## Pipeline

```
upload → validate → [has text layer?] ─yes→ words+boxes ─┐
                          └no→ preprocess → OCR → words+boxes ─┤
                                             barcode decode ───┤
                                                               ▼
                         classify (template scoring) → extract → validate → publish
```

1. **Validate:** magic bytes (PDF, JPEG, PNG, HEIC), ≤ 20 MB, ≤ 30 pages, ClamAV.
2. **Text layer:** if a PDF page yields ≥ N words with sane Cyrillic ratio, use
   it. Confidence 1.0 for characters.
3. **Preprocess (image path):** page contour detection and 4-point perspective
   warp; deskew (Hough / projection profile); orientation via Tesseract OSD;
   illumination normalisation; adaptive (Sauvola) binarisation; upscale to
   ~300 DPI equivalent.
4. **OCR:** Tesseract `-l bul+eng`, page segmentation mode chosen by template
   hint after classification (first pass PSM 3; field re-reads PSM 7 with a
   character whitelist, e.g. digits and comma for amounts).
5. **Classify:** for each template compute
   `score = w1·form_number_match + w2·title_phrases + w3·anchor_layout + w4·barcode`.
   Fuzzy match with a small edit distance to survive OCR noise. Accept if
   best ≥ threshold and margin over second ≥ delta; else `unknown`.
6. **Extract:** per template field — locate the anchor label, take the value from
   the declared relative region, apply regex and type parsing. Tables: detect
   ruling lines or column x-positions from the header row.
7. **Validate:** type checks, `bg-identifiers-and-validation` checksums with
   single-substitution repair, template-declared arithmetic rules, cross-page
   consistency. Field confidence = OCR confidence × validation factor.
8. **Publish:** `document.extracted` with `doc_type`, `template_version`,
   `fields[{key, value, raw, confidence, page, bbox, checks[]}]`.

## Template format (data, not code)

Templates live in `templates/<doc_type>/<layout>.yaml` with sample pages and
expected output in `golden/<doc_type>/<layout>/`. See
`templates/sb_45_1/generic.example.yaml`.

- Field types: `text`, `money`, `egn`, `personal_id` (the "ЕГН/ЛН/ЛНЧ" box of the NRA forms: valid as an ЕГН or an
  ЛНЧ; a service number has no checksum and is left to the person), `eik`, `iban`, `year`, `date`, `checkbox`.
- Anchors use the official wording of the form (for `sb_45_1` the 2025 edition of образец № 1).
- A check may carry `when: <checkbox field>`: it runs only when that box is ticked, otherwise it is `skipped`
  (the `sb_45_1` base check runs only on a main employer's certificate). Row values cut to whole units need a
  `tolerance: 1`.
- Region `grid` (a table of row labels × column headers, as on образец № 3): `anchor` is the row label, `column` the
  column header (a string or a list); the value is the words on the row label's line whose centre is within `max_gap`
  of the header's centre, the first header above the row in reading order being used. An empty cell is simply missing.
- Templates (doc types the scanner proposes): `sb_45_1` (label_value, stacked_table; образец № 1), `sb_45_5` (standard;
  certificate under чл. 45, ал. 5, образец № 3: four code-group columns × rows 1 to 4, all `grid` fields) and
  `smetka_izplateni_sumi` (standard, version 2; сметка за изплатени суми, образец № 3а: rows 1 to 9, row 2 an amount,
  checks row 3 = 1 − 2, row 7 = 4 − 6, row 8 ≤ 10% of row 7, row 9 = 1 − 6 − 8). The three are told apart by their
  titles and negative phrases (`чл. 45, ал. 1` / `ал. 4` / `ал. 5`, "СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ", "СЛУЖЕБНА БЕЛЕЖКА").
  The invented `sb_45_4` template is gone (DX06). Neither payer form prints an income code; the code fields are typed.
- Firm documents (AX11, what firms receive most): `invoice` (number, date, supplier and recipient name and EIK, supplier
  VAT number, base, VAT, total; checks VAT = 20% of base `[verify]` other rates, total = base + VAT; one template for sales
  and purchase invoices: the side is chosen when the file is sorted), `bank_statement` (holder, IBAN, period, opening,
  debit, credit, closing; check closing = opening + credit − debit; movements are not read) and `payroll` (employer,
  EIK, month, head count, gross, contributions, tax, net; check net = gross − contributions − tax). Each is one
  synthetic `standard` layout from `docscan.samples` (made-up companies, TEST IBANs); a real supplier's or bank's
  layout needs its own template and samples. Name labels are "Наименование на …" so they never fuzzy-match the
  "ЕИК на …" lines.

Adding a layout:
1. Collect ≥ 5 samples (synthetic or consented, anonymised).
2. Write the YAML; run `make golden doc_type=... layout=...`.
3. The pull request must not lower accuracy on any existing golden set.

## API

- `POST /v1/documents` → `{documentId, uploadUrl}` (pre-signed PUT, 10 min)
- `POST /v1/documents/{id}/complete` → enqueue pipeline
- `GET /version` → `{service, version, commit, builtAt}` from `TAXFILLER_VERSION`, `TAXFILLER_COMMIT`, `TAXFILLER_BUILT_AT` (defaults `dev`/`unknown`), no token (`docscan/api/version.py`, PV22)
- `GET /v1/documents/{id}` → status, `doc_type`, fields
- `GET /v1/documents/{id}/pages/{n}.png` → rendered page for the confirm screen
- `DELETE /v1/documents/{id}`
- `POST /imports/broker-csv` → structured import, no OCR

## Firm files (AX11, `/v1/files`, flag `firm.files`)

The files a firm keeps per client group (and entity), year and kind (folders `<year>/<kind>`, `to_sort` without a
kind), in the record pattern of libs/records rebuilt in Python: `docscan/records.py` (If-Match, merge patch, state
machine, envelope, keyset cursors) and the package `docscan/firm/` (controller → service → repository, with `access`,
`mapper`, `model`, `upload`, `config`, `consumer`; import-linter keeps the layers). Upload as for documents: create
(`Idempotency-Key`) gives the record and a pre-signed PUT, `complete` checks the bytes (`to_sort` / `received`, or
`rejected`). Moves: `to_sort` → `received` → `reviewed` → `booked` (lock `file_booked`, `reopen`), `unreadable`,
`not_needed`; delete puts a file in the bin (`deletedAt`). Tenancy: `firm_id` on every row, every query filters by it
and runs in a transaction bound with `set_config('app.firm_id', …, true)`; migration 0004 forces row-level security on
`firm_file` and the copied RecordsSchema tables (`record_activity`, `idempotency_key`, `client_access`,
`member_status`, `portal_access`). Decisions through `docscan.authz.decide` on resource `file` with firm and client:
members `client.read` / `job.write`, contacts `portal.read` (shared files and own uploads) / `portal.upload`; restricted
clients and anything unseen are 404; each decision is an `audit.decision.v1` record with `firmId`. The worker keeps
the access projection from `identity.member.joined|deactivated.v1` (MEMBERS) and `practice.client|portal.access_changed.v1`
(PRACTICE). A file for a request item publishes `document.received` (ids only). Search feed (AX12): the file's `name` (as the file list shows it; never the note or the content) goes to `search.doc.upserted.v1` (type `file`, state = status) when the file is completed and when its name, status or client changes, and `search.doc.removed.v1` when it goes to the bin, published straight to the bus (stream `SEARCH`, `SEARCH_STREAM` / `SEARCH_SUBJECT_PREFIX`; no outbox here, so a failed publish is logged and never fails the change). Test: `tests/service/test_firm_files.py`. The flag is read through
`docscan/flags.py` (`FlagStore`, the libs/flags evaluation, shared vectors). An environment turns flags on with
`DOCUMENT_FLAGS_ENABLED` (comma-separated keys, default none; `FlagStore.enable` takes only the flags this service
reads and ignores other keys with a warning, as the Kotlin services' `*_FLAGS_ENABLED` do): `firm.files` is on in
`deploy/k8s/overlays/local-vm` only, and in the dev stack when the variable is set in the shell. Until an admin-service
snapshot source is wired nothing else feeds it, so the registry default (off) holds everywhere else. Not built yet: emptying the bin after 30 days, scanning firm files with the
templates, inbound e-mail attachments. Tests: `tests/service/test_firm_files.py`, `tests/test_flags.py`.

## Extraction versions (PV18)

`extraction` holds the current extraction of a document. When a document is scanned again (a changed template set, a
requeue) `Database.save_result` first copies the extraction being replaced into `extraction_version(document_id, version,
template_set_version, result_json, scanned_at, superseded_at)` in the same transaction (migration 3 in
`src/docscan/api/db.py`), so earlier readings are kept, numbered from 1; `get_extraction_versions` lists them with the
current one last. Earlier versions go with the document (`on delete cascade`: delete, `user.deleted`, retention). Nothing
serves old versions over HTTP yet.

## Events

Publishes `document.uploaded`, `document.extracted`, `document.failed`,
`document.deleted`. Consumes `user.deleted`, `case.closed` (retention clock).
On `user.deleted {userId}` the worker deletes the user's originals and page images in S3, then the
rows (extractions cascade), then publishes `user.erasure_completed {eventId, occurredAt, userId,
service: "document-service"}` (`Nats-Msg-Id` `erasure:document-service:<userId>`) and acknowledges.
A failure in any step naks; the step is repeatable (M14).

## Quality targets (measured on the golden set, per doc type)

| Metric | Target at launch |
| --- | --- |
| Form identification accuracy, supported types | ≥ 98% |
| False identification (wrong type accepted) | ≤ 0.5% — prefer `unknown` |
| Field accuracy, text-layer PDFs | ≥ 99.5% |
| Field accuracy, phone photos | ≥ 92%; amounts and identifiers ≥ 97% after validation |
| Fields accepted with a wrong value and high confidence | ≤ 0.2% — the metric that matters most |
| p95 processing time, single page | ≤ 5 s photo, ≤ 1 s text layer |

## Rules

- Extraction proposes; a human confirms. Never mark a field confirmed here.
- Never log field values or OCR text. Log keys, confidences and timings.
- Workers are stateless and horizontally scaled on queue depth; a job is
  idempotent on `(documentId, template_set_version)`.
- Originals are served only through this service with an authorization check,
  never by a public bucket URL.

## Tests

- Golden-set regression in CI on every change to code, templates or the
  Tesseract version (pin it).
- Degradation suite: the same samples rotated, skewed, shadowed, low-resolution,
  folded — generated synthetically from clean pages.
- Fuzzing of the upload validator with malformed PDFs and polyglot files.
- Determinism test: same input twice → byte-identical output.

## Data export (M14)

`GET /v1/users/me/export` (`docscan/api/export.py`) lists the caller's documents: ids, case, year, status, type,
pages, size, content type, times and a **pre-signed GET link** to the stored original (`Storage.presign_get`,
`export_url_ttl` 900 s, one object, saved as an attachment). Rows without a stored object (`awaiting_upload`,
`rejected`) have `null` links. No bytes inline, no extracted value, no OCR text. Owner in person only
(403 `owner_in_person_required`), `no-store`, one log line with a count. This is the one place an original is
reachable by a signed URL; the other rule (originals only through this service's authorization check) holds
everywhere else. Test `tests/service/test_export.py`. Flow and file: [contracts/events/export.md](../../contracts/events/export.md).

## Database migrations

Alembic (`src/docscan/migrations/`), run at start by `Database.open()`; databases from the former runner are stamped,
not recreated. Add a revision, never edit an applied one. Expand then contract: a release only adds; a drop or rename
of something the previous release reads goes in a later release with a `# contract: <reason>` comment
(`pnpm migrations:check`). See the README section "Database migrations".

## Event versions (PV15)

`docscan.events` mirrors `contracts/events/versions.yaml` (`tests/test_events.py` compares them). `Bus.publish` stamps
`schemaVersion`; the worker and the revoked-grant follower read payloads through `decode()`, which applies `UPCASTERS`.

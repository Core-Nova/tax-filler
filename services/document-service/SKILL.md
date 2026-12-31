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

## Core and country adapters (CY12)

`docscan` is the country-neutral core; everything that depends on the country goes through the `ScannerAdapter`
protocol (`docscan/pipeline/adapters.py`) of the adapter for `SCAN_COUNTRY` (default `BG`), found through the entry point group
`taxfiller.scanner_adapters`. `docscan_bg` holds the Bulgarian rules (identifiers, lookalike folding, dates, OCR
languages, script check, synthetic samples). Rules: the core never imports `docscan_<cc>` (AST test and import-linter);
a new country is a new `docscan_<cc>` package plus one entry point, with no change to the core (CY21: the fictional test
country's adapter `tests/docscan_xt` is registered as an entry point in `tests/test_xt_country.py` only, and a generated
XT wage statement is scanned end to end with `SCAN_COUNTRY=XT` and the XT pack's template; it never ships). Details:
[README, Country adapters](README.md#country-adapters).

Templates come from the rule packs (CY13): `rulepacks/<CC>/<YYYY>/templates/` under `DOCSCAN_PACKS` (default: the
repository's packs in tax-engine's resources). A scan classifies only against the templates of its country whose
`validYears` include the case's tax year (or are `any`). Details: [README, Templates from the rule packs](README.md#templates-from-the-rule-packs).

## Contracts

Workers are per country (CY14): the API queues `document.scan.requested.<CC>`, a worker consumes only its own
country's subject through the durable `document-scan-<CC>` (replicas share it), and each country has its own image
(`worker-<cc>` Dockerfile target, only that country's OCR data) and Deployment `document-worker-<cc>`. `/metrics`
(`METRICS_PORT`) gives `docscan_scan_pending` for KEDA. The old `document.scan` is drained by the BG worker for one
release, then removed. See README "Per-country workers".

- [openapi/document.yaml](../../contracts/openapi/document.yaml): upload, scan and page images
- [documents/README.md](../../contracts/documents/README.md): the upload and scan flow end to end
- [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml): the events it publishes and consumes
- [events/audit.md](../../contracts/events/audit.md): every access decision (document create, read, list, pages,
  complete, delete; the export) becomes an `audit.decision.v1` record (PV08). `services/` decides with the same rules as
  before (`scope_decision`, `document_decision`: owner, or a delegate within scope and years; someone else's document is
  `not_found`) and hands each decision to `services/audit.py` `DecisionAuditor`, which builds the record with
  `docscan.authz.to_decision_record` and publishes it straight to NATS (subject `audit.decision.v1`, stream `AUDIT`,
  `Nats-Msg-Id` = decision id): this service has no transactional outbox. Owners' own reads are sampled
  (`AUDIT_OWNER_READ_SAMPLE_RATE`, default 0.0; writes `AUDIT_OWNER_WRITE_SAMPLE_RATE`, 1.0). When the record cannot be
  published a delegate gets 503 `audit_unavailable`; an owner goes on and `DecisionAuditor.counts["lost"]` grows.
- Revoked grants (PV11): `repositories/revoked_grants.py` keeps a `RevokedGrantCache` (grant id until the grant's planned end, at most 24
  hours) fed by `RevokedGrantFollower` (`events/revoked.py`), an ordered (ephemeral) consumer per instance on `identity.grant.revoked.v1`
  (stream `GRANTS`, `GRANTS_STREAM` / `GRANTS_SUBJECT_PREFIX`) that starts 10 minutes back, started in the API's lifespan
  after NATS connects. A delegated token whose `delegation_id` is in the cache gets 403 `grant_expired` on every route
  (`scope_decision`: after the scope check, before the year; a document is refused before it is looked up, so the answer
  says nothing about it), recorded as a decision like any other. Tests: `tests/test_revoked_grants.py`,
  `tests/service/test_revoked_grants.py`.

## Responsibilities

- Issue pre-signed upload URLs; register documents against an owner and a case.
- Validate, virus-scan and store originals (AC09, flag `privacy.taxpayer_keys`: sealed with the taxpayer's data key
  under `taxpayers/<taxpayer id>/`; see "Per-taxpayer data keys").
- Run the pipeline; store results; publish `document.extracted`.
- Serve page images and field bounding boxes for the confirm screen.
- Delete originals and results on request or at retention expiry.

It does **not** decide what a field means for the tax result; that is the
filing-service / tax-engine mapping.

## Code layout (W11)

`src/docscan`, by layer (docs/engineering/code-guidelines.md section 1; import-linter enforces the direction):

| Package                            | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api/`                             | HTTP controllers (FastAPI): `app.py` (app factory and wiring), `principal.py` (caller from the token), `problems.py` (problem+json handlers), `export.py` (`/v1/users/me/export`), `version.py`; `python -m docscan.api`                                                                                                                                                                                                                                                                                                                              |
| `events/`                          | Consumers: `worker.py` (the scan worker; `python -m docscan.worker` runs it through the thin `docscan/worker.py`), `revoked.py` (`RevokedGrantFollower`), `metrics.py` (worker `/metrics`)                                                                                                                                                                                                                                                                                                                                                            |
| `services/`                        | Use cases: `documents.py` (`DocumentService`), `uploads.py` (`UploadInspector`), `audit.py` (`DecisionAuditor`), `datakeys.py`, `export.py` (`ExportService`), `retention.py`                                                                                                                                                                                                                                                                                                                                                                         |
| `repositories/`                    | Data access: `db.py` (`Database`, documents tables), `keystore.py` (wrapped data keys), `revoked_grants.py` (`RevokedGrantCache`, in memory)                                                                                                                                                                                                                                                                                                                                                                                                          |
| `clients/`                         | Outbound adapters: `bus.py` (NATS), `storage.py` (S3), `malware.py` (clamd), `tokens.py` (`TokenVerifier`, identity JWKS)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `schemas/`                         | Contract shapes: `problems.py` (`ProblemError`), `records.py` (libs/records pattern), `events.py` (payload versions, PV15)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `models/`                          | Domain types: `principal.py` (`Principal`), `envelope.py` (sealed objects, AC09)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `pipeline/`                        | The scanning engine, a domain module that imports no layer: `engine.py` (`scan`), `adapters.py`, `imaging.py`, `textlayer.py`, `ocr.py`, `words.py`, `fuzzy.py`, `classify.py`, `extract.py`, `checks.py`, `checkbox.py`, `barcodes.py`, `templates.py`, `expr.py`, `packs.py`, `upload_check.py`, `content_check.py`, `upload_errors.py`, `pdfdoc.py` (the only place that opens a PDF with pdfium, under one lock: pdfium is not thread-safe), `sandbox.py`, `sandbox_child.py`, `pagepng.py`, `iban.py`, `numbers.py`, `brokercsv.py`, `golden.py` |
| `config.py`, `logs.py`, `flags.py` | Shared: `Settings`, JSON logging, the flag client (import no layer)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Order: `api > events > services > repositories | clients > schemas | models`; a layer imports only the ones below it.
Feature packages keep their own layering and contracts: `firm/` (controller > service > repository per feature),
`authz/` (permission decisions; `catalogue.py` is generated), `bankstatement/`, `firmsort/`, `firmretention/`, `saft/`,
`doctypes/` (pure, no layer). Logger names did not change with the move (`docscan.service`, `docscan.revoked`, ...).

## Pipeline

```
upload → validate → [has text layer?] ─yes→ words+boxes ─┐
                          └no→ preprocess → OCR → words+boxes ─┤
                                             barcode decode ───┤
                                                               ▼
                         classify (template scoring) → extract → validate → publish
```

1. **Validate:** size from the object's head (past 20 MB: 413, never read), then ClamAV before any parser (P08,
   `docscan/clients/malware.py`, flag `document.malware_scan`: clamd INSTREAM; a finding is 422 `malware_detected` and
   `document.failed` reason `malware_detected`; no verdict is 503 `malware_scan_unavailable`, the upload waits, fail
   closed), polyglots and active PDF content (`docscan/pipeline/content_check.py`: 422 `polyglot_file`, `active_content`;
   refused, never stripped), magic bytes (PDF, JPEG, PNG; HEIC is not accepted), ≤ 30 pages, and `docscan/pipeline/upload_check.py`
   (K24): picture ≤ 64 million pixels from its header, page sides ≤ 14 400 pt, a page drawn ≤ 25 million pixels, no Flate
   stream past 48 MiB (800 MiB per file). It runs at `complete` (taxpayer uploads and firm files) and again at the start of
   `scan()`. Not covered by the header checks: other PDF filters that expand a lot (RunLength, LZW) and anything that makes
   a parser hang; the scan child below stops those.

   **Scan child (K24, `docscan/pipeline/sandbox.py`):** the worker runs every scan in a child process (`ScanSandbox.scan`, same
   signature and result as `pipeline.scan`), started with `spawn` (also on Windows). One clean child serves up to 50 scans
   (`SCAN_CHILD_MAX_SCANS`) and is started when the worker starts. Limits: wall clock `SCAN_TIMEOUT_SECONDS` (600; a 30-page
   OCR scan takes 36 to 50 s on 1 to 12 CPUs and 202 s on 0.2 CPU, the worker pod's request; while a scan runs the worker
   sends `in_progress` to the queue and touches the document every 30 s, so neither the ack wait of 300 s nor the sweeper's
   120 s apply) and, on Linux, an address-space limit
   `SCAN_MEMORY_LIMIT_MB` (8192, 0 = none; the same scan needs 3 to 4 GB of address space on 12 cores, 0.75 GB resident; the
   pod's own limit is what bounds resident memory). On timeout the child and the Tesseract below it are killed (own session
   and `killpg` on Linux, `taskkill /T` on Windows); a child that dies while scanning or runs out of memory is `ScanCrash`.
   Both are `ScanKilled`. The first stop is not held against the file (memory pressure or a loaded node can kill a good
   scan): the job is nak'd and tried again in a fresh child; a stop on delivery `SCAN_KILL_DELIVERIES` (2) of the job
   (the queue's own count, so a pod that died on the file counts as a try) ends the document `rejected` with failure reason `unreadable_file` (an existing problem
   code), deletes the object as `complete` does for a rejected upload, publishes `document.failed` (status `rejected`,
   reason `unreadable`), acks, and the file is never tried again. Everything else keeps its old path: `ScanError` fails the
   document as `unreadable`, `OcrError`, a child that will not start, or any unexpected exception is retried (nak with
   backoff, `processing_error` after the last delivery). The child sends the prepared pages as PNG (`ScanResult.page_pngs`, byte for byte what the worker
   would encode; `prepared_pages` is empty), not as 260 MB of arrays: with arrays the two processes did not fit the pod's
   1 GiB. The child ends when the worker ends (`close()`, or its parent watch
   if the worker is killed hard) and ignores Ctrl-C. P08 (`docscan/pipeline/sandbox_child.py`): no network and no program but
   Tesseract (an audit hook), its own scratch `TMPDIR` emptied after every scan, no core files, Pillow and OpenCV held to
   the pixel cap. `SCAN_ISOLATION=inline` runs scans in the worker (debugging only, no
   limits; this is an environment setting, not a registry flag). Each stop also counts in `docscan_scan_stopped_total{country,cause}` on `/metrics`. Logs carry the document id, cause (`timeout`, `crash`) and
   exit code, never a name or content.

2. **Text layer:** if a PDF page yields ≥ N words with sane Cyrillic ratio, use
   it. Confidence 1.0 for characters.
3. **Preprocess (image path):** page contour detection and 4-point perspective
   warp; deskew (Hough / projection profile); orientation via Tesseract OSD;
   illumination normalisation; deblur (Q11a, `imaging.deblur`: the edge spread of strong strokes is estimated, and a
   page well above that of a sharp print, 1.22 px against about 0.85 px, is deconvolved with Richardson-Lucy and a
   Gaussian of the extra spread, 60 iterations per pixel of it, at most 150; slightly soft phone photos stay under the
   line); adaptive (Sauvola) binarisation; upscale to ~300 DPI equivalent.
4. **OCR:** Tesseract `-l` with the adapter's languages (BG `bul+eng`), page segmentation mode chosen by template
   hint after classification (first pass PSM 3; field re-reads PSM 7 with a
   character whitelist, e.g. digits and comma for amounts).
   **Barcodes (K09, flag `document.barcodes`, default off, targeting key = document id; `docscan/pipeline/barcodes.py`):** before
   OCR, on the raw page images (a photo as uploaded; a PDF page drawn at 200 DPI, text-layer PDFs too), zxing-cpp reads
   1D barcodes, QR, DataMatrix, PDF417 and Aztec, locally, any rotation, inverted too, and on a doubled copy when the
   first try finds nothing (low resolution). The worker reads the flag through the flag client and passes
   `barcodes_enabled=True` to `scan` (also through the scan child); off, the step does not run and the result is
   byte-for-byte what it was. A payload the country adapter knows (optional `parse_barcode` of the adapter, protocol
   `BarcodeParser`; BG: the fiscal receipt QR, `docscan_bg/fiscal.py`) becomes fields `barcode.<kind>.<field>` with
   confidence 0.99, `source: "barcode"`, `bbox` null, kept after the template fields (a second code of a kind is
   `<kind>_2`); a known payload is not kept raw. Any other payload is kept as raw text only in the result's `barcodes`
   list (`{kind: "unknown", symbology, page, text}`), never in `document.extracted` and never logged (the log carries the
   exception type of a decoder failure and nothing else). The step never fails a scan, never changes `doc_type`,
   `status` or the checks, and does not feed classification yet (`w4` stays absent).
5. **Classify:** for each template compute
   `score = w1·form_number_match + w2·title_phrases + w3·anchor_layout + w4·barcode`.
   Fuzzy match with a small edit distance to survive OCR noise. Accept if
   best ≥ threshold and margin over second ≥ delta; else `unknown`.
6. **Extract:** per template field — locate the anchor label, take the value from
   the declared relative region, apply regex and type parsing. Tables: detect
   ruling lines or column x-positions from the header row. Q11a, OCR path only: a `checkbox` whose text is not a box
   (an empty `[ ]` often reads as "1", "|1" or "(1") is read from the pixels left of its label (`docscan/pipeline/checkbox.py`:
   two bracket stems with inward serifs, not joined; ink in the middle band = ticked; undecided = missing; confidence
   factor 0.85, and 0.85 again when empty). An identifier or IBAN whose long label (20+ letters) is not found within the
   template's edit budget (№ reads as "Ne", "Me" or "Ke", "ЛНЧ" as "НЧ") may take 1 more edit per 10 letters, but the
   value is kept only when its checksum passes, with factor 0.85 and a check `anchor: relaxed`. An identifier that
   passes its checksum is not re-read (the re-read could not change it).
7. **Validate:** type checks, the adapter's identifier checksums (BG: `bg-identifiers-and-validation`) with
   single-substitution repair, template-declared arithmetic rules, cross-page
   consistency. Field confidence = OCR confidence × validation factor. An equality check corroborates its fields (lets
   them reach high confidence on the OCR path) only when both sides are equal to the cent; one that holds only within its
   tolerance passes but confirms nothing (Q11a: a row read without its cents passed `tolerance: 1`).
8. **Publish:** `document.extracted` with `doc_type`, `template_version`,
   `fields[{key, value, raw, confidence, page, bbox, checks[]}]`.

**Which types a person's upload may become (TX06 to TX08), flag `documents.more_types`, off.** The packs have templates for
43 types, but the worker offers only the first seven to a person's upload until the flag is on for the taxpayer
(`events/scan_types.py` → `scan_upload(skip_types=...)`). The type read never moves a document: it stays on the tile it was added
to, and the app says what it was read as and asks (TX21, filing-service `PUT .../documents/{id}/placement`). With the flag on, every scanned type counts except those the registry marks
`special` (sick note, decision of a medical board, penalty act); these are never recognised in a person's upload. A skipped
type ends `unknown`. The firm sorter does not use this flag, and the accuracy tool and the golden sets measure all types.

### Recognised text (K27, flag `documents.recognized_text`, default on)

Every scan, also one that ends `unknown`, gives its text: `pipeline/readtext.py` turns the words into lines with boxes and
picks out the values a person may want to copy: amounts, dates, IBANs (checksum) and the adapter's identifiers (checksum),
each with the words left of it or right above it as a label. A wide gap separates columns, so a row number is never read
into an amount ("5 600,00" is 600.00). It never says what a value means; the person picks it in the app.

The worker keeps it as the object part `text` (`text.json` beside the page images, sealed with the taxpayer's data key like
them and deleted with them). **Medical papers (TX07)**: a template with `recognised_text: fields_only` (sick note, decision of a
medical board) keeps only the words its fields came from, and any other page that names itself a medical paper or prints the
caption of a diagnosis (`health_cues` of the adapter) keeps no text at all. No field, sort rule or event names an illness;
`tests/test_health_papers.py` proves it with a dummy diagnosis on PDFs, a clean image and a photo. What is left: the page image
itself still shows it (who may open an image is the sensitivity rule of the design), and a page whose title and captions are
all misread is not recognised as medical. The text is never in the extraction row, an event or a log. `GET /v1/documents/{id}/text` serves it
under the same decision as the page images; 404 `text_not_found` when none is kept. Tests: `tests/test_readtext.py`,
`tests/service/test_flow.py`.

## Template format (data, not code)

Templates live in the rule packs, `services/tax-engine/src/main/resources/rulepacks/<CC>/<YYYY>/templates/<doc_type>/<layout>.yaml`
(CY13), with sample pages and expected output in `golden/<doc_type>/<layout>/`. See
`rulepacks/BG/2026/templates/sb_45_1/generic.example.yaml`.

- `validYears: [2025, 2026]`: the tax years the layout serves (dated NRA forms); `validYears: any` for a layout that
  does not change with the tax year (invoice, bank statement, payroll); without it, the pack's year. A template
  change is a pack change: new pack version and `pnpm rulepacks:release`.
- `locale` and `languages` default to the country adapter's (`template_locale`, `template_languages`).

- Field types: `text`, `money`, `egn`, `personal_id` (the "ЕГН/ЛН/ЛНЧ" box of the NRA forms: valid as an ЕГН or an
  ЛНЧ; a service number has no checksum and is left to the person), `eik`, `iban`, `year`, `date`, `checkbox`.
- Anchors use the official wording of the form (for `sb_45_1` the 2025 edition of образец № 1).
- A check may carry `when: <checkbox field>`: it runs only when that box is ticked, otherwise it is `skipped`
  (the `sb_45_1` base check runs only on a main employer's certificate). Row values cut to whole units need a
  `tolerance: 1`.
- **Rates and other numbers of the law** (TX06) are in the pack's `templates/constants.yaml`, not in a template: `{vat_standard}`
  in a check is the number, `{vat_standard%}` in a label or phrase the printed form ("20%"). A name the file does not have
  refuses the template.
- `any_of: [<comparison>, <comparison>]` instead of `expr`: the check passes when one holds (the VAT of an invoice is one of
  the rates of the base, or 0). Dates count as days and digit-only texts (`ocr.whitelist: "0123456789"`) as numbers, so
  `days == period_to - period_from + 1` works.
- Region `above` (`row`: how many lines over the label): the name in a letterhead that has no label of its own.
- `until` (regions `below`, `table_cell`): a phrase that ends the table, so the totals under a short table are never read as its
  next rows. Give it to every table with totals under it.
- `ocr.confusions` (`{ "misread": meant }`, equal length, start of a word): tried only when the field's pattern does not match,
  and the value then counts as repaired (never high confidence).
- `recognised_text: fields_only`: see "Recognised text". Use it for every health paper.
- A label that is, letter for letter, the label of another field of the template is not taken for a near one ("ЕИК на
  наемодателя" is two letters from "ЕИК на наемателя").
- Classification: up to three `negative_phrases` found take the whole penalty of 0.5. A template with no title phrase on the page
  is scored on its anchors only when that could change the answer, so 47 templates cost about 45 ms a page (8 cost 14 ms; OCR
  takes one to two seconds). Give a new template two title phrases, three anchors, `threshold: 0.7`, and as negatives the titles
  of the types that share its words.
- Region `grid` (a table of row labels × column headers, as on образец № 3): `anchor` is the row label, `column` the
  column header (a string or a list); the value is the words on the row label's line whose centre is within `max_gap`
  of the header's centre, the first header above the row in reading order being used. An empty cell is simply missing.
- Templates (doc types the scanner proposes): `sb_45_1` (label_value, stacked_table; образец № 1), `sb_45_5` (standard;
  certificate under чл. 45, ал. 5, образец № 3: four code-group columns × rows 1 to 4, all `grid` fields) and
  `smetka_izplateni_sumi` (standard, version 2; сметка за изплатени суми, образец № 3а: rows 1 to 9, row 2 an amount,
  checks row 3 = 1 − 2, row 7 = 4 − 6, row 8 ≤ 10% of row 7, row 9 = 1 − 6 − 8). The three are told apart by their
  titles and negative phrases (`чл. 45, ал. 1` / `ал. 4` / `ал. 5`, "СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ", "СЛУЖЕБНА БЕЛЕЖКА").
  The invented `sb_45_4` template is gone (DX06). Neither payer form prints an income code; the code fields are typed.
- `nra_income_statement` (K18, standard; the statement of the NRA data for the annual return, the helper table of the
  prefilled return at portal.nra.bg; `validYears` 2025 and 2026): person, tax year, date, and up to **8 table rows**
  read with `table_cell` as `row_<n>_payer_name|payer_eik|income_code|amount|contributions|tax_withheld`; checks per
  row (contributions <= income, tax <= 10% of income); the income code must be one the pack knows. A row with no
  contributions or tax must show 0,00 (an empty cell shifts the rows below); a ninth row is not read (the person types
  it). **`[verify]` The NRA publishes no sample of this printout and names no columns**: title ("СПРАВКА ЗА ДОХОДИТЕ"),
  captions and geometry are the synthetic layout of `docscan_bg.samples`, to be replaced by a real, consented printout.
  `documents.yaml` still has `scanned: false` for the type (typed, one item per row); the mapping of `row_<n>_*` to
  items is open. Test: `tests/test_nra_income_statement.py`.
- Firm documents (AX11, what firms receive most): `invoice` (number, date, supplier and recipient name and EIK, supplier
  VAT number, base, VAT, total; checks VAT = a rate of `constants.yaml` times the base, or 0, total = base + VAT; layouts
  `mixed_rates` (a base and VAT per rate) and `no_vat` (the reason for not charging it must be printed); one template for sales
  and purchase invoices: the side is chosen when the file is sorted), `bank_statement` (holder, IBAN, period, opening,
  debit, credit, closing; check closing = opening + credit − debit; movements are not read) and `payroll` (employer,
  EIK, month, head count, gross, contributions, tax, net; check net = gross − contributions − tax). Each is one
  synthetic `standard` layout from `docscan_bg.samples` (made-up companies, TEST IBANs); a real supplier's or bank's
  layout needs its own template and samples. Name labels are "Наименование на …" so they never fuzzy-match the
  "ЕИК на …" lines.

- More firm and personal papers (TX06 to TX08; every layout is synthetic and `[verify]` against a real, consented document):
  - trade: `credit_note`, `debit_note`, `utility_bill`, `vat_protocol`, `foreign_invoice` (english), `customs_import_declaration`,
    `cmr`; till and cash desk: `fiscal_receipt` and `cash_register_daily_report` (80 mm strip), `cash_receipt_order`,
    `cash_payment_order`; bank: `payment_order` (transfer, budget), `loan_schedule` and `lease_schedule` (twelve rows and the
    totals), `mortgage_bank_certificate`; books: `trial_balance` (the totals row only);
  - employment: `employment_contract`, `employment_amendment`, `termination_order`, `sick_note`, `telk_decision`;
  - authorities: `nra_document_request`, `nra_mismatch_notice`, `declaration_receipt_protocol`, `nra_obligations_statement`,
    `vat_registration_act`, `penalty_act`, `local_tax_notice`, `property_valuation_certificate`, `company_status_certificate`;
  - other: `rental_contract`, `civil_contract`, `owner_decision`, `broker_dividend_report` (english, twelve rows),
    `broker_statement` (annual_summary: the keys start with `total_`, because one `broker_statement` item of a return is one
    trade), `foreign_wage_certificate` (german; read with the `bul+eng` data, so its anchors avoid umlauts).
  - A receipt's QR code (K09) gives the same keys; the barcode field gets the check `printed_value`, passed or failed against
    the print.

Adding a layout:

1. Collect ≥ 5 samples (synthetic or consented, anonymised). The synthetic page is a pair of functions (values, drawing) in the
   module of its group under `src/docscan_bg/samples/`, registered in that module's `BUILDERS`; `LAYOUTS` and the golden sets
   follow. A test fails when a template has no sample.
2. Write the YAML; run the accuracy tool (README) over all layouts, old ones included.
3. Add the narrow sort rule (`firmsort/rules/<CC>/v<N>.yaml`, a new version) and set `state: scanned` in the type registry;
   `tests/test_firmsort_templates.py` and `tests/test_doctypes.py` fail until both agree.
4. The pull request must not lower accuracy on any existing golden set.

## API

- `POST /v1/documents` → `{documentId, uploadUrl}` (pre-signed PUT, 10 min)
- `POST /v1/documents/{id}/complete` → enqueue pipeline
- `GET /version` → `{service, version, commit, builtAt}` from `TAXFILLER_VERSION`, `TAXFILLER_COMMIT`, `TAXFILLER_BUILT_AT` (defaults `dev`/`unknown`), no token (`docscan/api/version.py`, PV22)
- `GET /metrics` → Prometheus text (`http_server_requests_seconds{method,uri,status}`: route template, guarded labels, SLO buckets), no token, not routed by the ingress or Kong, scraped by Prometheus only (`docscan/api/metrics.py`, OP01). The worker's own endpoint is on 9102.
- `GET /v1/documents/{id}` → status, `doc_type`, fields
- `GET /v1/documents/{id}/pages/{n}.png` → rendered page for the confirm screen
- `GET /v1/documents/{id}/text` → the lines and values read, for any document type (K27)
- `DELETE /v1/documents/{id}`
- `GET /v1/document-types?group=&kind=` (TX05, flag `documents.type_registry`) → every document type of the country; next section.
- `POST /v1/imports/broker-csv?caseId=&taxYear=` (K19, flag `documents.broker_csv`) → a trade list (`text/csv`, our own neutral
  layout) becomes one `broker_statement` document per row, no OCR; `GET /v1/imports/broker-csv/template` → the header-only
  template (no token). Section "Broker CSV" below.

## Firm files (AX11, `/v1/files`, flag `firm.files`)

The firm of a token is `ws` only with `ws_roles` (`Principal.firm`; a solo `ws` reaches no firm file and does not target the flag).
The files a firm keeps per client group (and entity), year and kind (folders `<year>/<kind>`, `to_sort` without a
kind), in the record pattern of libs/records rebuilt in Python: `docscan/schemas/records.py` (If-Match, merge patch, state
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
(PRACTICE); an event older than the newest one applied to the same member, client or access changes nothing
(`projection_time`, 0017). A file for a request item publishes `document.received` (ids only). Search feed (AX12): the file's `name` (as the file list shows it; never the note or the content) goes to `search.doc.upserted.v1` (type `file`, state = status) when the file is completed and when its name, status or client changes, and `search.doc.removed.v1` when it goes to the bin, published straight to the bus (stream `SEARCH`, `SEARCH_STREAM` / `SEARCH_SUBJECT_PREFIX`; no outbox here, so a failed publish is logged and never fails the change). Test: `tests/service/test_firm_files.py`. The flag is read through
`docscan/flags.py` (`FlagStore`, the libs/flags evaluation, shared vectors). An environment turns flags on with
`DOCUMENT_FLAGS_ENABLED` (comma-separated keys, default none; `FlagStore.enable` takes only the flags this service
reads and ignores other keys with a warning, as the Kotlin services' `*_FLAGS_ENABLED` do): `firm.files` is on in
`deploy/k8s/overlays/local-vm` only, and in the dev stack when the variable is set in the shell.
**Admin-service's flag snapshot (AX11 leftover):** when `ADMIN_URL`, `FLAGS_TOKEN_URL` and `FLAGS_CLIENT_SECRET` are all set,
the API process and the worker poll `GET {ADMIN_URL}/v1/flags/snapshot` (`?environment=` from `FLAGS_ENVIRONMENT` when set)
every `FLAGS_REFRESH_SECONDS` (30) with a client-credentials token for scope `flags:read` (`FLAGS_CLIENT_ID`, default
`taxfiller-document-service`; HTTP Basic against `FLAGS_TOKEN_URL`, cached until 30 s before expiry), `FLAGS_TIMEOUT_SECONDS` (3)
per call. Code: `clients/flag_snapshot.py` (token and HTTP source), `events/flag_refresh.py` (`FlagRefresher`: one asyncio
task, started in the API lifespan and in `Worker.run`, stopped there; the blocking call runs in a worker thread that ends
with the call). Not configured: no refresher exists, nothing is fetched (the default). A failed fetch (network, 401, non-200,
not a JSON object) keeps the last good snapshot and is logged once per outage (status code or exception name only, never a
token or a body), so admin-service being down never flips a flag. Merge: `FlagStore.replace` takes only boolean flags this
service reads (others are ignored); a snapshot entry with a rule is evaluated by the shared evaluation (`everyone`,
`percentage`, `allowList`, `roles`; no `variant`, this service has no variant flags); an entry without a rule, or a flag the
snapshot does not list, keeps the registry default. `DOCUMENT_FLAGS_ENABLED` is a floor: a flag listed there stays on for
everyone whatever the snapshot says (the Kotlin services read only their `*_FLAGS_ENABLED` and the BFF only the snapshot, so
there was no existing merge to copy; this is the rule that never turns off what an environment switched on). Tests:
`tests/test_flag_refresh.py` (fake HTTP transport and clock). Where the snapshot is not configured, or admin-service has
not answered yet, nothing else feeds the store, so the registry default (off) holds there. Sorting firm files by template rules is AF12 (below). The document store (restore, versions, views, retention, the bin
purge) is AF11 ("Document store", below). E-mail attachments: see "E-mail attachments (AF14a)" below. Tests: `tests/service/test_firm_files.py`, `tests/test_flags.py`.

## Document types (TX05, flag `documents.type_registry`)

`src/docscan/doctypes/registry/<CC>/v<N>.yaml` lists every document type of the country, not per tax year (BG: the 212 types of
[bg-document-catalogue](../../skills/tax-law/bg/document-catalogue/SKILL.md) that are not retired). The yearly documents of a
person's return stay in the rule pack's `documents.yaml`. Per type: title and short help (bg, en), `group`, `use` (data or
evidence), `sensitivity` (business, personal, third_party, special), `retention` (a class: years, basis, verify), `kinds` (the
firm-file folders, the usual one first), `feeds` (service catalogue keys, form appendices), `state` and `verify`. `consent` (optional: `health_data`, a paper
that proves a disability; deleted from a person's return when that consent is withdrawn, "Events"). `payroll_sheet`
(sorter) is an alias of `payroll` (template).

- `load_registry` runs in `build_components`: a wrong file (`RegistryError`, the entry is named) stops the service at start; a
  country without a file has an empty registry and the route is 404.
- `GET /v1/document-types` (`api/document_types.py`, `services/document_types.py`): anyone signed in (taxpayer, member, portal
  contact), no permission and no decision record: it is reference text. Flag off: 404. Targeting key: the firm, else `sub`.
- `state` is `scanned` exactly when a template of the packs reads the type, and the sorter's types have the same kinds as here
  (`tests/test_doctypes.py`, which also compares types, marks, use and sensitivity with the skill). Adding a template or a sort
  rule means changing `state` here.
- Retention, all `[verify]`: employment papers take 50 years (insurance code) and the kind `payroll`, whose rule keeps 50, not
  `contracts` (11). The registry informs; what holds a file is still the rule of its kind (`firmretention`), and `other` keeps
  5 years, less than the 11 the registry gives most of the types filed there. A sick note's own period is 5 years, the kind
  `payroll` holds it for 50.

**The type of a firm file and papers with special data (TX21)**, `firm/special.py`, `tests/service/test_file_types.py`. A file has
`docType`, set by a member (in `POST /v1/files`, `PATCH /v1/files/{id}` with `If-Match`, or the sort route; an alias is stored under its
own key, an unknown one is 422 `unknown_doc_type`; column `doc_type`, migration 0016). Without it the sorter's guess
(`sorting.docType`, `confidence`) stands. When either says a type of sensitivity `special`, the record has `special: true`, the
file is listed as before, but `sorting.fields` are left out, and what is in the paper opens only with `?show=special` on
`GET /v1/files/{id}`, `/content` and `/versions/{n}/content`:

- without it: 428 `special_data_confirmation_required` (the client asks first and says what will be shown);
- with it: `client.special.read` (partner, accountant) is decided on `sub` and recorded with the file's id like every decision;
  other roles get 403, and when the record cannot be written the answer is 503 `audit_unavailable` and nothing opens;
- a portal contact is not asked: they see only what is shared with them and their own uploads.

The firm's exports (`client.offboard`, partners, recorded) still contain these papers.

## Record kinds (AF52)

`GET /v1/record-kinds` (`firm/kinds_controller.py`, `firm/kinds.py`, `firm.read`, any member of the active firm,
decided on `sub` and recorded; a portal contact or a token without a firm is 403 `permission_missing`; no flag: it is
code, the same for every firm) serves the firm file's lifecycle (`type: file`, initial `uploading`) in the shape of the
Kotlin services (`RecordKindsPage`): `model.record_kinds()` builds it with `StateMachine.lifecycle` from the very tables
the code moves files with: `FILES` (the member moves of `/transitions`, `job.write`) and `ARRIVALS` (the service's own
moves, `automatic`: `upload.checked` when `complete` accepts, sends to sorting or rejects an upload, `sorting.rules`
when the AF12 rules place a file). Every status write asks one of them first (`complete`, the statement import,
`_reject`, choosing a kind in `edit`, `SortingService._sorted`); an automatic move asked for without `system=True` is
403 `permission_missing` and never offered in `actions`. An e-mail attachment (AF14a) is created at `to_sort`, which
the lifecycle reaches from `uploading`. Tests: `tests/test_record_kinds.py` (every pair of statuses through both
machines against the served moves, every status reachable, automatic moves refused to members),
`tests/service/test_record_kinds.py` (members, the decision record, contacts and tokens without a firm).

## Document store (AF11, flags `firm.files` and `firm.bin_purge`)

Built on the firm files above; migration `0009_document_store.py` (expand only). Everything except the purge needs only
`firm.files`.

- **Metadata.** `source` (`upload`, `portal` = the client, `email`, `scan`, `nra`, `bank`; a contact's upload is always
  `portal`), `docStatus` (`new` on arrival, `processed` when the file is checked or booked, `archived`; a member may set it
  by PATCH; the default list leaves the archive out, `docStatus=archived` shows it), `visibility` (`internal` or
  `shared`, derived from `shared`; internal files never reach a portal contact), `revision` (the version number the file
  holds). A binned file is 404 for a portal contact (read, content and list).
- **Versions** (`firm/store.py`, `store_controller.py`, `store_repository.py`): the file row holds the current version
  (`storage_key` `.../original` for v1, `.../v<N>` after); `firm_file_version` holds the replaced ones and the one being
  uploaded. `POST /v1/files/{id}/versions` gives a pre-signed PUT for number `revision + 1` (one pending at a time),
  `POST .../versions/{n}/complete` runs the first-upload checks (malware scan, magic bytes, content, page count) and
  swaps in one transaction (compare-and-set on `version`; the old bytes become a `replaced` version). A refused version
  changes nothing and its object is deleted. A booked (locked) file takes none (409 `record_locked`). Members only.
- **Download.** The bytes are streamed (`/content`, `/versions/{n}/content`: attachment, `no-store`, `nosniff`) after the
  same decision and decision record as reading the file (resource `file`, `firmId`; a refused one is 404 or 403). No signed
  GET URL is handed out: it would carry no decision record per download and could be shared.
- **Restore** (`POST /v1/files/{id}/restore`, `If-Match`): clears `deletedAt`, history line `restored`, search feed upsert.
- **Views.** List filters `period` (`YYYY-MM` or `YYYY`), `docStatus`, `source`, `new=true` (needs `client`); the first
  page adds `periods` (months with counts), `newCount`, and `data.isNew` on each new file. **Last visit**: `file_visit`
  (member `sub` x client x entity, entity-less files use the nil UUID); `POST /v1/files/visits` sets it and returns the
  earlier one; with no marker the last 14 days are new; a member's own uploads are never new to them. Re-filing is the
  existing PATCH (client, entity, year, kind, period). Bulk upload is client-side: each file is its own record.
- **Retention** (`docscan/firmretention`, pure, import-linter keeps it free of layers): `rules/<CC>/v<N>.yaml` (the highest
  version runs; a change is a new version: BG v2 keeps `other` 5 years, v1 kept 3), country
  `SCAN_COUNTRY`; a file of kind K and year Y is kept until 31 December of Y + `years`. An entity's own period and legal
  hold (AF28, below) come first, and a file on hold itself (L1-12, "Held evidence") before both. `data.retention`
  (`keepUntil`, `held`, `rule`, `verify`; a file on hold: no `keepUntil`, `held`, rule `hold`) is shown to members only. Periods and sources: skills/tax-law/bg/accountant-workflows
  ("Keeping documents"); all `[verify]`. A kind with no rule, and a file without a kind, is not held.
- **Bin purge** (`firm/purge.py`, flag `firm.bin_purge`, targeting key the firm, default off; worker loop
  `Worker._bin_loop`, first run 60 s after start then every `BIN_PURGE_INTERVAL_SECONDS` = 86400): a file in the bin for
  `BIN_RETENTION_DAYS` (30) is deleted (every object under its folder first, then the rows: file, versions, bank
  statement, history; a restore that came first wins) unless retention holds it or the file is on hold itself (L1-12); then it is **archived**: `deletedAt`
  cleared, `docStatus` archived, `shared` false, history line `system` `retention_hold`. It is never deleted by the purge
  while held; once the period has run a member may delete it again. The sweep finds the firms through the extra select
  policy `firm_file_bin_sweep` (binned rows only, only when `app.sweep = 'bin'`), then works one firm at a time under the
  firm's own row-level security. Idempotent; batches of 200. Event `document.file_purged` (ids and `outcome`
  `deleted`|`archived`; id derived from outcome and file, so a repeat sweep never doubles it); logs carry counts only.
- Tests: `tests/service/test_document_store.py` (restore, versions, status and visibility, periods, last visit, retention
  on re-filing, purge: flag off, 30 days, versions' bytes, idempotence, retention hold, per-firm flag, sweep policy),
  `tests/test_firmretention.py`, `tests/service/test_migrations.py` (0009).

## Confidential files (V23, no tipping-off, flag `firm.files` only)

ЗМИП чл. 80 `[verify]`: a client must not learn of the firm's anti-money-laundering work
([check](../../docs/legal/aml-tipping-off-check-2026-12.md)). Migration `0013_confidential_firm_files.py` (expand only):
`firm_file.confidential` (default false) and `confidential_reason` (`firm` | `aml_evidence`). No feature flag: a
confidentiality rule is not a behaviour to switch off.

- **Mark.** `POST /v1/files/{id}/confidential {reason}` (`job.write`, members only, contacts 404; `If-Match` optional, the
  call is idempotent; any status, the bin and a booked file included) sets the mark and `shared: false`.
  `aml_evidence` is never lowered to `firm`. `DELETE .../confidential` (`If-Match` required) takes a `firm` mark away; the
  file stays unshared; `aml_evidence` is 409 `confidential_evidence`. History lines name the field only.
  Code: `firm/store.py` (`mark_confidential`, `unmark_confidential`), `firm/store_controller.py`.
- **AML evidence.** compliance-service keeps references to firm files (`AmlDocumentRef`) and is reached only through the
  BFF; the BFF's `POST /api/firm/v1/aml-files/{id}/documents` marks the file `aml_evidence` here with the member's token
  first and adds the reference only when that succeeded (`apps/bff/src/services/amlEvidence.ts`). No service calls
  another and nothing reads compliance-service's database.
- **Contacts.** A confidential file is left out of a contact's list, counts, folders and periods (`_viewer_filter`) and
  is 404 on read, content and history (`_hidden_from`), the contact's own upload included. Sharing it is 409
  `file_confidential`. A contact's view never carries `note`, `confidential`, `confidentialReason` or `sorting`
  (`mapper.FIRM_ONLY`), and their history lines carry no comment and no such field name.
- **Exports.** The client export (AF28) leaves confidential files out (`ExportStore.client_files(for_client=True)`); the
  firm's own export (AF27) and the bookkeeping files index keep them.
- Tests: `tests/service/test_confidential_files.py`, `tests/service/test_migrations.py` (0013).

### Held evidence (L1-12, no flag)

A file marked `aml_evidence` is **on hold** (`model.on_hold`: the mark is there and `aml_released_at` is null) until
compliance-service lets go of it: everything collected is kept as long as the AML file, then deleted (ЗМИП чл. 67 and чл. 83,
ал. 4). Migration `0018_aml_evidence_hold.py` (expand only): `firm_file.aml_evidence_at` (the last time it was marked) and
`aml_released_at`. No flag: a legal safeguard belongs to the feature it guards (`firm.compliance`).

- **While held** the bin purge archives it as it does under any other rule, a deletion run (AF28) counts it in `kept` and
  `kept.held` and checks again right before each deletion. There is no other way to delete a firm file for good: a member's delete
  is the bin. The words are neutral everywhere (`hold`, `retention_hold`); a contact gets 404 for the file anyway.
- **Release.** The worker (`firm/evidence_consumer.py`, durable `document-aml-evidence`, stream `COMPLIANCE`) consumes
  `compliance.aml.evidence_released.v1` (ids and a reason; compliance-service names only files no AML file of the firm
  references any more) and calls `firm/evidence.py`. `retention_ended`: the stored objects of every version, then the row,
  versions, statement and history are deleted under a row lock, and `search.doc.removed.v1` is sent. `detached` (it left a
  draft): the reason becomes `firm`, so it stays confidential, members decide again, nothing is deleted.
- **What can still postpone a deletion:** a legal hold on the entity, and the period of a kind that has its own accounting or tax rule
  (an invoice shown as evidence of funds). `other` and a file without a kind follow the AML period alone. Such a file stays
  released; the worker's daily loop (`Worker.delete_released`, whatever `firm.bin_purge` says) deletes it once the other
  rule ends. It finds the firms through the select policy `firm_file_aml_release_sweep` (released rows only).
- **Order and repeats.** A repeated event finds nothing. A failed object deletion leaves the row, naks with a growing delay and is
  also retried by the daily loop. A file not marked yet is looked at 6 times, then left alone: an unmarked file is never deleted here. A file
  marked again later than 10 minutes before the release belongs to another AML file and stays. An unreadable payload or unknown reason is
  terminated and deletes nothing. Logs: ids and counts, never what the hold was for.
- **A mark is provisional until confirmed** (migration `0019_provisional_evidence.py`, `aml_unconfirmed`, false for every file
  marked before it): the BFF may die between the mark and the reference, or compliance-service may refuse the reference. The daily loop
  (`Worker.ask_about_marks`) asks about marks older than an hour: `document.evidence_unconfirmed` (document id and `markedAt`, at most 200
  a message). compliance-service answers `compliance.aml.evidence_checked.v1` (durable `document-aml-evidence-checked`):
  referenced confirms the mark for good, not referenced ends the hold like `detached`. The file and its confidentiality stay either way.
  Only an answer ends a hold, never time alone: unanswered, the file stays held and is asked about again the next day. An answer counts
  for the very `markedAt` it names, so one that is late, repeated, overtaken by a release or by a new mark changes nothing. A `detached`
  release within 10 minutes of the mark also only makes the mark provisional.
- Tests: `tests/service/test_evidence_hold.py`, `tests/service/test_evidence_confirm.py`, `tests/service/test_migrations.py` (0018, 0019).

## Client export (AF28, flag `firm.data_protection`)

A partner's export of one client group (`client.offboard`, partners only: another firm role 403 `partner_only`; another
firm 404), also the hand-over package of offboarding (`purpose: handover`). Code: `firm/export_controller.py`
(`/v1/client-exports`), `firm/export.py` (use cases), `firm/export_build.py` (the worker's sweep), `firm/export_store.py`.
No migration: an export lives in the object store only, under `client-exports/<firm>/<export>/` (`job.json`, the parts,
`export.zip`), and is read by firm and id.

- **Collect.** `POST /v1/client-exports {clientId, purpose}` (201, `collecting`). The BFF reads the client's records from
  practice, work, billing, conversation and accounting (vat, payroll, books, corporate) with the partner's token and `PUT`s one JSON object per part
  (`/parts/{practice|work|billing|conversation}`, 25 MB each, 413 `part_too_large`); `POST /build` (202, 409
  `parts_missing` with `missing`) hands it to the worker; `DELETE` gives it up (`failed`, `collect_failed`). An export
  still `collecting` after 60 minutes fails (`collect_timeout`).
- **Build** (worker loop, every `CLIENT_EXPORT_INTERVAL_SECONDS`): `README.txt` (Bulgarian and English), `records/<part>.json`
  as sent, `records/<part>/<type>.csv` for each `{type: {items}}` (every field of a record is a
  column, those in `data` and those beside it: a payment has no `data`; cells that start with `= + - @` are made inert), and
  `files/<entity or group>/<year>/<id>-<name>`: the current version of each file of the client that is not binned,
  uploading, rejected or confidential (V23). Streamed through a spooled temporary file; the parts are deleted once the zip is stored.
  `ready` with `expiresAt` 7 days on (`CLIENT_EXPORT_TTL_DAYS`); an error is `failed` (`build_failed`). One worker at a time
  works on an export (`ExportStore.alone`, a database lock per export) and reads `job.json` again under the lock: during a
  rollout two workers run, and the second must not rebuild or fail what the first finished.
- **Download.** `POST /{id}/link`: a pre-signed GET of 15 minutes, `attachment; filename=client-export-<date>.zip`; each
  link is a decision record. An expired export loses its zip (`expired`).
- Every call is decided and recorded on the client group (resource `client`, `firmId`, `clientId`); responses are
  `private, no-store`. Off, every route is 404. Tests: `tests/service/test_client_export.py`.

## Firm-wide export (AF27, flag `firm.firm_export`, needs `firm.files`)

A partner's export of every client's firm files in one archive. Either flag off (targeting key the firm), every route
is 404; an export already asked for is still built and expired by the worker. Code: `firm/firm_export_controller.py`
(`/v1/firm-exports`), `firm/firm_export.py` (use cases), `firm/firm_export_build.py` (the worker side),
`firm/firm_export_repository.py`; tables `firm_export` and `firm_export_client` (migration 0012, forced row-level
security per firm; the worker finds due jobs across firms with `app.sweep = 'firm_export'`, ids only).

- **Start.** `POST /v1/firm-exports` (202, `queued`): decided as `client.offboard` (the partner-only permission the client
  export uses; no firm-level export permission exists in the catalogue) on resource `firm_export`, recorded. The firm comes
  from the token. The same permission is decided (unrecorded) on each client holding files, with the access projection's
  restrictions: a client the partner may not see is left out and counted (`clientsLeftOut`, never named). One export per
  firm queued or running (partial unique index): 409 `export_running` with `exportId`.
- **Run** (the client export's worker loop, `sweep_exports`): a lease (token, `firm_export_lease_seconds`, renewed after
  each client) so one worker runs a job; one client at a time staged as `clients/<id>.zip` and `clients/<id>.json` (SHA-256
  per file), then marked done; a crashed run is taken over when the lease ends, skipping done clients and overwriting the
  one it was on. Then `export.zip`: `clients/<clientId>/files/<entity or group>/<year>/<id8>-<name>` (the client export's
  selection: not binned, erased, uploading or rejected) and `manifest.json` (ids, counts, checksums, `generatedAt`,
  `clientsLeftOut`). Spooled temporary files (8 MB in memory) and 1 MB chunked copies only. Over `FIRM_EXPORT_MAX_FILES`
  (50000) or `FIRM_EXPORT_MAX_BYTES` (20 GiB): `failed`, `too_large`; still unfinished `FIRM_EXPORT_MAX_RUN_SECONDS`
  (21600, 6 hours) after it first started: `failed`, `timed_out`; after `firm_export_max_attempts` (3) unfinished runs:
  `failed`, `build_failed`. Staged objects are deleted when ready or failed.
- **Poll and download.** `GET /v1/firm-exports`, `GET /{id}` (`clientsDone` of `clientsTotal`), `POST /{id}/link`
  (pre-signed GET of `client_export_link_ttl`, 15 minutes); any partner of the firm, each a recorded decision; another firm 404. Object keys are `firm-exports/<firm>/<export>/` with a random export id, reached only through a pre-signed link.
  No event is published; logs and decision records carry ids and counts only. Migration 0012 has a downgrade (drops both
  tables). Ready for `CLIENT_EXPORT_TTL_DAYS` (7), then the archive is deleted (`expired`). Tests:
  `tests/service/test_firm_export.py`, `tests/test_firm_export_stream.py`.

## Retention and deletion per entity (AF28, flag `firm.data_protection`)

A partner's own retention period and legal hold for one entity of a client group, and the deletion of the entity's files
once retention has ended. Code: `firmretention/entity.py` (pure: `effective()`), `firm/erasure_controller.py`
(`/v1/entity-retention`), `firm/erasure.py` (use cases), `firm/retention_repository.py`; migration
`0011_entity_retention.py` (expand only: tables `entity_retention`, `entity_erasure`, columns `firm_file.erased_at`,
`erasure_id`; forced row-level security on `firm_id`).

- **Setting.** `PUT /v1/entity-retention/{entityId}` `{clientId, closedOn, keepYears, legalHold}` (`If-Match` optional,
  stale 409 `record_changed`; an entity another client group holds is 404), `GET ?client=` lists them. `keepYears`
  **replaces** the per-kind rules of AF11 for the entity's files: a file is kept until 31 December of
  max(file year, year of `closedOn`) + `keepYears`; without it the kind rules stay. The numbers are the firm's: no
  legal period is coded (the kind periods stay data in `firmretention/rules/BG/v2.yaml`, all `[verify]`). `legalHold`
  keeps every file of the entity. The file view's `data.retention` shows the result (`rule: entity`, `legalHold`), and
  the bin purge archives a held file instead of deleting it.
- **Deletion run.** `POST /v1/entity-retention/{entityId}/erasures {clientId, dryRun}`; `dryRun` defaults to true (200,
  the plan: due files with their `keepUntil` and rule, counts and bytes, kept files and the last day they are kept,
  `blockers`). `dryRun: false` refuses 409 `legal_hold`, `open_files` (a file `uploading` or `to_sort` not in the bin)
  or `nothing_due`; otherwise, per due file (the bin included): every object under the file's folder is deleted
  (all versions), then the row becomes a tombstone in one transaction (`erased_at`, `erasure_id`, name `erased`, note,
  sorting fields cleared, versions, bank statement and history rows deleted); a file whose bytes could not be deleted
  stays as it was (`failed`, a later run tries again). A tombstone is out of every read (`get`, lists, exports, the bin
  sweep). A live file leaves the search feed (`search.doc.removed.v1`). The run is stored in `entity_erasure` (ids of
  firm, client, entity, run, the partner `sub` and the delegate `act`, the time, counts of files, versions,
  statements, bytes, kept, failed) and returned 201; `GET .../erasures?client=` lists the last 50. Logs: ids and counts.
  The same transaction deletes the entity's journal imports, their lines and its account mapping (AF41, "Journal import").
- Every call decides `client.offboard` (partners) on the client group and leaves a decision record with its `clientId`;
  responses are `private, no-store`. Off, every route is 404. Open work in work-service is checked by the BFF before it
  asks for a run; this service makes no call to work-service.
- Not built here: the entity's records in practice, work, billing and conversation (their own services), and
  idempotency replay bodies of the files' create calls (`idempotency_key`, kept until their own cleanup).
- **A refused run keeps everything.** `legal_hold`, `open_files` and `nothing_due` delete nothing: no file, and none of the
  entity's journal imports or its account mapping, since the run's transaction is never opened. A hold keeping the journal is
  intended; the journal goes only with a run that deletes files.
- Tests: `tests/service/test_entity_retention.py` (journal data included, refused runs, the nil id), `tests/test_firmretention.py`
  (entity rules), `tests/service/test_migrations.py` (0011).

### Known gaps in firm data deletion (checked 2026-12-22)

Deletion triggers in this service today: `user.deleted`, `case.deleted` and `case.health_data_erased` (taxpayer `document` rows only, never firm
tables); the entity run above (HTTP, a partner, one entity); the bin purge (`firm.bin_purge`, one binned file at a time); the
journal preview expiry (`Worker.expire_journal_previews`, previews only) and `DELETE` of a preview; the expiry of client and
firm-wide export archives. **Nothing deletes the data of a client group as a whole or of a firm**: no such route, and no
event for it is defined in `contracts/asyncapi/events.yaml` (practice publishes `practice.client.status_changed.v1`, which
this service does not consume; identity has no firm-closure event). So, for as long as the database lives:

- the group's own files (`firm_file.entity_id` null) with their objects, versions, bank statements (`firm.bank_import`) and
  history go only file by file (a member bins, the purge deletes 30 days later unless kind retention archives it); a file
  never binned stays after its retention has ended;
- the group's confirmed journal imports and lines (entity key nil) are never deleted (no route; previews still expire), and
  its account mapping can only be emptied by a `PUT` with no rows (the header row with its version stays);
- ids-only rows: `file_visit`, `sort_example`, `entity_retention`, `entity_erasure`, `firm_export`, the access projection.

An entity run on the nil UUID erases files filed under that id but never the group's journal data (`erasure._journal_step`).
Closing the gap needs a contract first: a group erasure here (a route the BFF calls at offboarding, or a consumer of a new
practice-service event such as "client group erased" with firm and client ids, published after practice's own retention
checks), and the owner's choice of the retention clock for a group's own files and confirmed journals (Accounting Act
register periods, `[verify]`). Open for the owner as well: an entity run deletes all the entity's journal data as soon as one
file is due, even while other files are kept or the entity is still active (journal imports have no retention clock of
their own), and journal data of an entity with no file left to delete can never be deleted (`nothing_due`).

## E-mail attachments (AF14a, flag `firm.files`)

`POST /v1/internal/firm-files?firmId=&clientId=&entityId=&year=` takes one attachment from conversation-service: a **service
token** (client credentials, scope `files:ingest`, `aud` document-service, P06; `docscan.api.principal.service_call`, listed
in contracts/service-calls.yaml; a person's token or another service's is 403 `service_token_required` /
`service_audience_mismatch` / `service_scope_required`, and a service token on any other route is 403
`service_route_required`). The bytes are the body (octet-stream); the name is the percent-encoded header `X-File-Name` (never a
URL); `Idempotency-Key` is a UUID (conversation-service derives it from Message-ID and part index). The file id is derived
from firm and key, so a repeat answers 200 with the same file and another body under the same key is 422
`idempotency_key_reused`. Limits are the firm upload limits (PDF, JPEG, PNG, size, name, malware gate): 422 / 413 with the
usual codes. Without `clientId` the file is `to_sort` with `firm_file.client_id` null (migration 0010), visible to the firm's
members only and with no search or sort event until it has a client; with a client (a matched sender) it is announced as an
upload. `POST /v1/internal/firm-files/{fileId}/file` (same scope) places a file this service ingested at the client its thread
was filed to (409 `client_set` on another client, 404 for any other file); a person may also file it with PATCH. The history
line names the service client as actor; no `audit.decision.v1` is written for these routes (reviewed in
`scripts/audit-coverage.test.mjs`, `PYTHON_SERVICE_CALLS`). Tests: `tests/service/test_ingest.py`.

## Firm document sorting (AF12, flag `firm.document_sorting`)

A firm file that arrives without a kind is sorted by template rules: no LLM, no cloud OCR, nothing learned by a model.
Needs `firm.files`; targeting key is the firm. Off, a file without a kind waits in `to_sort` as before and the sort routes
answer 404.

- **Rules** (`src/docscan/firmsort/rules/<CC>/v<N>.yaml`, BG v2; the highest version runs): general rules (invoice, contract,
  payroll sheet, NRA letter, bank statement) and since v2 one narrow rule per templated type (36 more: employment papers go to
  `payroll`, not to `contracts`; on a tie a narrow rule wins over one marked `general`): keywords with weights (`any` phrases, `zone: top` for the title,
  `exact`), negatives (a proforma is not an invoice, a credit note is not an invoice), regex fields with checksum
  validation (ЕИК through the adapter's identifier rule with OCR-lookalike repair, IBAN mod 97) and `evidence` weights,
  bank layout cues (UniCredit Bulbank, ДСК, ОББ, Райфайзен, Пощенска; synthetic, `[verify]` against real statements).
  Text is lower-cased and folded with the adapter's `fold_text`, so Latin lookalikes in OCR output still match. Raise
  `version` on every change: it is stored with each result (`BG-2`). `rules.py` refuses a file that breaks the schema, a
  field filing does not need (`ALLOWED_FIELDS`: number, date, issuer and recipient ЕИК, amount, period, IBAN, balances) or
  a kind that is not a firm kind.
- **Confidence** = (keyword weight + valid-field evidence + the firm's own keywords - negatives) / the type's target,
  clamped to 0..1. A kind is given only at or above `threshold` (0.65) and `margin` (0.15) ahead of the best type of
  another kind (`engine.py`). An invoice also needs its direction (sales or purchase): known from the client's own
  identifier (`own_identifiers`), a firm keyword for `sales_invoices` or `purchase_invoices`; today document-service has no
  client identifiers, so invoices wait with reason `direction_unknown` and the guess `invoice` until a person picks the
  side (wiring the client's ЕИК from practice-service is the follow-up).
- **Pipeline**: `complete` -> `firmsort/read.py` (text layer of the first 2 pages, else the existing Tesseract path, in the
  scan sandbox child process unless `SCAN_ISOLATION=inline`) -> `FirmSorter.sort` -> `received` with kind, `period` (if
  empty) and `data.sorting` (`decidedBy: rules`), or `to_sort` with the best guess and the `reason` (`below_threshold`,
  `ambiguous`, `direction_unknown`, `no_text`, `unreadable`). The text itself is never stored, logged or sent; only the few
  fields filing needs are kept (`firm_file.sort_fields`) and shown to members (never to portal contacts).
- **Sort queue** (`firm/sorting.py`, `firm/sort_controller.py`): `GET /v1/files/sort-queue`; `POST /v1/files/{id}/sort`
  (`{kind, learn?: {text, weight?}}`, `If-Match`) gives the kind to a file in `to_sort`, or corrects one the rules sorted, and
  keeps the decision as a labelled example (`sort_example`: ids and codes only); `learn` also stores a firm-level keyword
  (`sort_keyword`: 3 to 60 characters, at most 6 words, no run of 6 digits, 200 per firm) that every later arrival counts,
  so a kind in the rule file's `open_kinds` (`filings`, `other`) can be given by the firm's phrase alone. Keywords:
  `GET/POST /v1/files/sort-keywords`, `DELETE /v1/files/sort-keywords/{id}`.
- **Events** (ids and codes only): `document.sorted` (`kind`, `docType`, `decidedBy` rules or person, `rulesVersion`) and
  `document.to_sort` (`reason`, `docType`), published straight to the bus; a failed publish is logged and never fails the
  change. Migration `0007_firm_document_sorting.py` (expand only; forced row-level security on `sort_example` and
  `sort_keyword`).
- Tests: `tests/test_firmsort.py` (rules, near-misses, golden accuracy over generated texts: 192 positives with 15 % OCR
  letter noise on half of them and 168 negatives, recall 1.000, no wrong kind, no false accept), `tests/test_firmsort_read.py`
  (text layer and Tesseract on synthetic pages), `tests/service/test_firm_sorting.py` (the flow against PostgreSQL, S3 and
  NATS). Samples are generated by `tests/firmsort_samples.py` from fake companies and valid-checksum identifiers
  (reserved `TEST` bank code), never real data.

## Bank statement import (AF41 phase 1, flag `firm.bank_import`)

A firm file of kind `bank_statements` may be a camt.053 (XML, versions 001.02 to 001.12), a camt.052 (intraday account report, same versions) or MT940 (SWIFT text) file. Needs `firm.files`;
targeting key is the firm. Off, such an upload is 422 `unsupported_content_type` and the route answers 404. Deterministic, no LLM and no
cloud service. Research and the open format questions: `skills/tax-law/bg/bookkeeping-bridges/SKILL.md`.

- **Parsers** (`docscan/bankstatement/`): `xmlsafe.py` reads XML with `xml.parsers.expat` directly, namespace-aware; any DOCTYPE, entity
  declaration, external entity or notation is refused (`statement_forbidden_xml`: billion laughs, XXE, external subset), depth 24, 400 000
  elements, UTF-8 only. `camt.py` (shared entry, balance and counterparty reading), `camt053.py`, `camt052.py` and `mt940.py` give `model.StatementFile` (IBAN, currency, period, opening and closing balance,
  transactions with booking and value date, signed `Decimal` amount, currency, counterparty name and IBAN, reference). A counterparty
  IBAN that fails mod 97 is dropped; the account's own must pass. MT940 `:86:` is read in the structured `?NN` form or by finding an
  IBAN in free text (`[verify]` against real bank files). Limits: 5 MiB, 20 000 entries, 400 statements.
- **Reconciliation**: opening plus the signed transactions must equal the closing balance, one currency per statement; else the file is
  refused. Reason codes (`bankstatement.REASONS`): `statement_too_large`, `_encoding`, `_unsupported_format` (other
  namespaces), `_malformed`, `_forbidden_xml`, `_invalid_iban`, `_invalid_amount`, `_invalid_date`, `_balance_missing`,
  `_currency_mismatch`, `_balance_mismatch`, `_too_many_entries`. Errors name a position, never content.
- **Upload**: `contentType` `application/xml`, `text/xml` or `text/plain`, kind `bank_statements` only, name extension xml, sta, mt940,
  940, swi, txt or none, at most 5 MB. `complete` checks size and malware, parses, keeps the model (`bank_statement`, migration 0008,
  forced row-level security) and moves the file to `received` (period filled as `YYYY-MM` from a single statement); a refused file is
  `rejected` with the code as `failureReason`, 422 with that code, bytes deleted.
- **Route** `GET /v1/files/{id}/statement` (`client.read`, same decision and audit record as the file; a portal contact, another firm, a
  PDF and a binned file are 404). Contract: `openapi/document.yaml` (`FileStatement`).
- **Events** (straight to the bus, ids only): `document.statement_imported` (format, statement and transaction counts) and
  `document.statement_refused` (reason code).
- Tests: `tests/test_bank_statement.py` (parsers, hostile XML), `tests/service/test_bank_statement_import.py` (flow); samples are
  generated by `tests/bankstatement_samples.py` (reserved `TEST` bank code, made-up names).
- Matching to invoices is billing-service's (AF41c, flag `billing.statement_matching`): it takes `document.statement_imported` of
  the firm's own client group and reads `GET /v1/files/{id}/statement` with a partner's token (call map `billing-bank-statement`).
- **camt.052** (`Document/BkToCstmrAcctRpt/Rpt`, format `camt.052`; format picked from the namespace, `bankstatement.parse_statement`): booked
  entries only. A pending entry (`Sts` PDNG, also `Sts/Cd`) is skipped and counted in `skippedPending` (stored and served; absent for
  camt.053 and MT940), because the end-of-day camt.053 books it again. A report must carry `OPBD` or `PRCD` and `CLBD` and reconcile; interim
  balances (`ITBD`, `ITAV`) are never used, and a report with only those is refused `statement_balance_missing`. Migration 0014 widens the
  `bank_statement.format` check.
- **Entry key**: each served transaction has `entryKey`, a sha256 prefix of account, booking and value date, amount, currency, counterparty
  IBAN and reference. The same booked entry has the same key in the camt.052 and the camt.053 of the day. document-service itself keeps one
  statement per file and has no cross-file duplicate check; a consumer that reads several files of one account must count an `entryKey`
  once (it is not unique inside one file: two equal payments share it).
- **No event for a report**: `document.statement_imported` is published for camt.053 and MT940 only. A camt.052 is stored and served but
  not announced, so billing's statement matching reads end-of-day statements only and never counts a day twice.
- Not built: CSV variants, a worker path for very large files. The
  CSV export of a statement is phase 2 (next section).

## Bookkeeping bridges (AF41 phase 2, flag `firm.bookkeeping_bridges`)

Needs `firm.files`; targeting key is the firm. Off, or for a portal contact, every route is 404. Members only; every decision is
recorded (`audit.decision.v1` with `firmId` and `clientId`). Logs: ids, counts, the check's status; never content or figures.

- **No vendor format.** `skills/tax-law/bg/bookkeeping-bridges` documents no Bulgarian bookkeeping program's import format with a
  source we could read (Microinvest Delta Pro XML: layout `[verify]`; Ajur, Plus Minus, Business Navigator, Perfecta: nothing public).
  So the exports are our own neutral layouts, named and versioned (`docscan/firm/bridges_csv.py`), for a program's generic CSV
  import; a named-program adapter waits for a pilot firm's sample file and written import description.
- **CSV rules**: RFC 4180, UTF-8 without BOM, CRLF, a header row, `delimiter=comma|semicolon`; amounts unsigned decimal strings with
  a point plus `direction` `C`/`D` (no number cell starts with `-`); text cells that start with `= + - @`, tab or CR get a `'`
  (`export_build.csv_cell`). The layout name is in `X-Export-Layout`.
- `GET /v1/files/{id}/statement/export` → `taxfiller.bank-statement.v1`: per statement an `opening` row, one `transaction` row per
  entry and a `closing` row (`rowType, statement, statementId, iban, currency, date, valueDate, amount, direction, counterpartyName,
counterpartyIban, reference`). Also needs `firm.bank_import`; reads through `StatementService.get` (same decision, same 404s).
- `GET /v1/bookkeeping/files-index?client=&entity=&year=` → `taxfiller.file-index.v1`: one row per stored firm file of the client
  (`fileId, entityId, year, period, kind, status, docStatus, source, name, contentType, size, pageCount, uploadedAt, contentPath`);
  never a note or the storage key. Decision `client.read` on the client (restricted clients 404). 422 `index_too_large` past 10 000.
- `POST /v1/bookkeeping/saft-readiness` (`docscan/saft/`): the NRA SAF-T roll-out table is **data**, one YAML per country and edition
  year (`saft/tables/BG/2026.yaml`; the check picks the latest edition not after `asOf`). Phases in order, first match wins: size
  class (Accounting Act art. 19), `vatRegistered`, `anyOf` thresholds (fact > above, `Decimal`, the table's currency, never
  converted: other currency is 422 `currency_mismatch`). Answers `phase_found`, `facts_missing` (`missing`, `couldBe`) or
  `undetermined` (`candidates` from the sources, `noLaterThan`). All stages of 2026 to 2030 are in the table (ДОПК чл. 71з–71к,
  from `bg-vat-and-ledgers` section 5; BGN thresholds as written), with `monthlyDue` (end of the following month, not served yet).
  Only wave 1 (2026-01, two sources) is `verify: false`: the skill gives the later stages' year, not their month. A
  micro-enterprise without VAT registration is left out by the act and stays `undetermined`, with that exception as the candidate.
  The figures are held by no service and practice's entity size class (AF41) is prefilled by the client, so all facts still
  come in the request; nothing is stored. Decision `client.read` on resource `client`.
- Tests: `tests/test_saft_table.py` (table, check, CSV layouts), `tests/service/test_bookkeeping_bridges.py` (routes, flags,
  decisions, logs).
- Not built: named-program adapters (they still wait for a pilot firm's sample files), a shipped chart of accounts (the
  per-client account mapping of the journal import is next section), SAF-T file generation or submission, reading entity facts from
  practice-service here (the client prefills the class practice-service holds).

## Journal import (AF41, flag firm.journal_import)

Needs `firm.files` and `firm.bookkeeping_bridges`; targeting key is the firm (default off, server only). Off, or for a portal
contact, every route is 404. Code: `docscan/firm/journal_csv.py` (parser, pure), `journal_model.py` (keys, views, cursors),
`journal.py` (`JournalImportService`), `journal_repository.py`, `journal_controller.py`; import-linter keeps the layers. Design
from `skills/tax-law/bg/bookkeeping-bridges` section 1: mapping is configuration per client, nothing is imported without a
person's confirmation, booked records are never overwritten.

- **Layout `taxfiller.journal.v1`** (our own, not a vendor's: no program's format is documented with a source). One row per
  journal line. Header (case and space insensitive, any order, no other column): required `entry_date` (`YYYY-MM-DD`, 2000 to
  2100), `document_number` (at most 64), `debit_account`, `credit_account` (account codes, below; not the same), `amount`
  (`[0-9]{1,15}(.[0-9]{1,2})?`, above zero, `Decimal` only, never a float), `currency` (3 capital letters); optional
  `counterparty_eik` (9 or 13 digits passing the checksum of the scanner country's adapter, `docscan_bg.identifiers.is_valid_eik`
  for BG; a country without an EIK rule checks the shape only) and `description` (at most 200). UTF-8 with or without BOM;
  comma or semicolon, read from the header line (both, or neither, is refused).
- **Hardening** as the broker CSV: 5 MiB, 20 000 rows, 20 columns, 200 characters per cell; UTF-16, cp1251 and NUL bytes refused;
  a text cell starting with `= + - @ | %` or holding a control character is refused (not neutralised); one currency per file
  (`mixed_currencies`), nothing converted. Any problem refuses the whole file: 422 `journal_invalid` with `issues` (row, column,
  code; at most 50; never the cell's text).
- **Account codes** are opaque: `[A-Za-z0-9][A-Za-z0-9./-]{0,31}` (ASCII). No chart of accounts is shipped and no target
  nomenclature assumed (the NRA SAF-T account nomenclature is `[verify]`).
- **Mapping** `GET`/`PUT /v1/bookkeeping/account-mapping?client=&entity=` (entity optional: without it, the client group's own
  mapping; an import uses the mapping of exactly its client and entity). Rows `sourceAccount → targetAccount` with an optional
  `label` (at most 100, no control characters), each source once, at most 2000; replaced as a whole. `version` (0 while none, the
  `ETag`): the first PUT needs no `If-Match`, a change does (428), a stale one is 409 `record_changed` with `currentVersion`.
- **Preview** `POST /v1/bookkeeping/journal-imports?client=&entity=`, body `text/csv` (415 otherwise, 413 past 5 MiB): parses,
  applies the current mapping and stores status `preview` with the lines (source accounts only): `lineCount`, `accountCount`,
  `totals` per currency as decimal strings, `dateFrom`/`dateTo`, `unmappedAccounts`, `mappingVersion` (null when none), `sha256`,
  `expiresAt`. A file byte-identical (sha256) to an import already confirmed for the same client and entity is 409
  `already_imported` (also enforced by a partial unique index at confirm).
- **Confirm** `POST .../{id}/confirm`: 409 `mapping_changed` (the mapping is not the preview's version: preview again),
  `mapping_incomplete` (with `unmappedAccounts`), `already_confirmed`, `already_imported`; else status `confirmed` and every line
  stored with its source and mapped accounts (`debitTarget`, `creditTarget`). Confirmed imports never change: no update route,
  `DELETE` only for a preview (409 `import_confirmed`), and database triggers refuse an update of a confirmed import or a mapped
  line.
- **Reading** `GET .../journal-imports?client=&entity=` (newest first, keyset `cursor`, `limit` 1 to 100), `GET .../{id}`,
  `GET .../{id}/lines` (file order, `cursor`, `limit` 1 to 500).
- **Expiry**: a preview lives `JOURNAL_PREVIEW_TTL_DAYS` (7). Past `expiresAt` every read and confirm treats it as gone (404); the
  worker's clean-up loop (`Worker.expire_journal_previews`, every 10 minutes) deletes it with its lines, finding the firms through
  the select policy `journal_import_sweep` (`app.sweep = 'journal_preview'`, previews only) and deleting under each firm's own
  row-level security.
- **Decisions**: members only; reads `client.read`, writes (mapping PUT, preview, confirm, delete) `job.write` (the permission of a
  firm-file upload), on resource `account_mapping` or `journal_import` with the client, each recorded (`audit.decision.v1` with
  `firmId` and `clientId`); a restricted client is 404, an unknown import is recorded as `not_found` and 404.
- **Storage**: migration `0015_journal_import.py` (expand only): `account_mapping`, `account_mapping_row`, `journal_import`,
  `journal_import_line`; amounts `numeric`, `firm_id` on every row and in every key and index, forced row-level security.
- **Logs** carry ids, counts and status only (`importId`, `clientId`, `lines`, `unmapped`, `rows`, `version`, `code`); never
  account codes, amounts, document numbers, EIKs or descriptions. **No event** is published: no consumer exists yet.
- Tests: `tests/test_journal_csv.py` (layout, every refusal, limits, decimals, delimiters, BOM),
  `tests/service/test_journal_import.py` (flags, contacts, restricted clients, mapping versions, preview, confirm refusals,
  immutability, duplicate file, expiry, decisions, logs), `tests/service/test_migrations.py` (0015),
  `tests/contract/test_flows_contract.py` (answers against `openapi/document.yaml`).
- **Erasure (AF28)**: an entity's deletion run also deletes, in the transaction that stores the run, every journal import of
  that client and entity (previews and confirmed, with their lines) and its account mapping
  (`journal_repository.erase_entity_journal`); the counts (`journalImports`, `journalLines`, `accountMappings`) go to the log
  only, the stored run and its answer are unchanged. Another entity, the client group's own (nil entity key) rows and other
  firms are untouched, also by a run on the nil UUID; there is no client-group or firm erasure in this service, so the nil-key
  rows have no erasure path yet (see "Known gaps in firm data deletion"). A run refused (`legal_hold`, `open_files`,
  `nothing_due`) deletes nothing, journal data included.
- Not built: named-program adapters (wait for sample
  files); the BFF routes and the client screen are built (apps/bff `routes/firmJournal.ts`, client `JournalImportCard`); posting the confirmed lines anywhere else (no consumer); deleting the client group's own (nil entity key) journal
  imports and mapping, which waits for a client-group erasure.

## Broker CSV (K19, flag `documents.broker_csv`)

`docscan/pipeline/brokercsv.py` `parse_broker_csv(bytes) -> BrokerImport`; `sale_extraction(sale)` gives the extraction of one
trade's `broker_statement` document (`layout` `neutral_csv_v1`, `source` `csv`, the rule pack's fields `instrument`,
`asset_kind`, `trade_date`, `proceeds`, `cost`, `currency`, `tax_year`, and `isin`, `venue`, `income_code`, `regulated_market`
when given); `template()` the header-only file. **The layout is our own**, not a broker's: no broker export could be confirmed
from a primary source, and `skills/tax-law/bg/source-documents` only says "prefer CSV". The person reshapes a broker export into
it (the client's card says how). Broker-specific layouts (Trading 212, Revolut, IBKR, eToro…) are `[verify]` and not built: each
needs a real sample file and the broker's column documentation first.

- Header (case and space insensitive, any order, no other column): required `trade_date` (`YYYY-MM-DD`, 2000 to 2100),
  `instrument`, `asset_kind` (`shares`, `government_bonds`, `bonds`, `derivatives`, `other`, `crypto`, `forex`), `currency`
  (3 capital letters), `proceeds`, `cost`; optional `isin` (ISO 6166 checksum), `venue`, `regulated_market` (`yes`, `no`,
  empty), `income_code` (`508`, `5082`, `509`).
- Amounts: `Decimal` from `[0-9]{1,15}(.[0-9]{1,8})?` only (no sign, exponent, separators, other scripts' digits); never
  floats; nothing is converted to euro and no tax or gain is computed (rule pack and tax-engine). filing-service's money
  check takes at most 2 decimals: a trade with more stays a proposal for the person to fix.
- Limits: 2 MiB, 5000 rows, 20 columns, 200 characters per cell. Encoding UTF-8 with or without BOM; UTF-16, cp1251 and NUL
  bytes are refused. Text cells starting with `= + - @ | %`, tab or CR, or holding a control character or line break, are
  refused (a spreadsheet would run them); nothing is echoed back.
- Strict: any problem refuses the whole file: 422 `broker_csv_invalid` with `issues` (row, column, code; at most 50; never the
  cell text).
- **The import** (`docscan/api/imports.py` → `docscan/services/broker_import.py` → `Database.insert_imported`): flag off for the
  taxpayer (`sub`) is 404 `not_found` before the body is read; then `documents:write` on the case (`DocumentService.require_case_write`,
  recorded), then the parse. Each row becomes a document (`doc_type` `broker_statement`, `content_type` `text/csv`, status `done`,
  `page_count` 0, `template_set_version` = the layout name, the custodian workspace as for an upload) with its extraction, in
  one transaction; **no bytes are stored** (no object under `storage_key`: delete, retention and erasure find nothing to
  remove; the data export lists the document without a link; there is no page image). One `document.extracted` per document
  (`source: import`, `Nats-Msg-Id` `extracted:<id>:neutral_csv_v1`), so filing-service keeps one proposal per trade as for a
  scan; notification-service sends no "document read" notice for `source: import`. Ids are `uuid5` of taxpayer, case, the
  file's sha256 and the row: the same file again into the same case makes no new document (`created` 0) and re-publishes the
  same events (a failed publish, 503 `queue_unavailable`, is mended by importing the file again).
- Confirming: filing-service `POST /v1/cases/{id}/proposals/confirm-many` (same flag) stores the proposals as they are; trades
  of another year (`year_mismatch` warning) or with a value the field list refuses stay pending.
- Tests: `tests/test_broker_csv.py` (parser), `tests/service/test_broker_import.py` (route, events, idempotency, delegate,
  export, delete).
- Not built: broker-specific layouts (`[verify]`), keeping the CSV file itself, a firm-files variant.

## Extraction versions (PV18)

`extraction` holds the current extraction of a document. When a document is scanned again (a changed template set, a
requeue) `Database.save_result` first copies the extraction being replaced into `extraction_version(document_id, version,
template_set_version, result_json, scanned_at, superseded_at)` in the same transaction (migration 3 in
`src/docscan/repositories/db.py`), so earlier readings are kept, numbered from 1; `get_extraction_versions` lists them with the
current one last. Earlier versions go with the document (`on delete cascade`: delete, `user.deleted`, retention). Nothing
serves old versions over HTTP yet.

## Events

Publishes `document.uploaded`, `document.extracted`, `document.failed`,
`document.deleted`; for firm files (AX11, AF12) `document.received`, `document.sorted`, `document.to_sort`. Consumes `user.deleted`, `case.deleted` (V33), `case.health_data_erased`, `case.closed` (retention clock), `compliance.aml.evidence_released.v1` and `compliance.aml.evidence_checked.v1` (L1-12, "Held evidence"; it asks with `document.evidence_unconfirmed`).
On `user.deleted {userId}` the worker deletes the user's originals and page images in S3 (and anything left under
`taxpayers/<userId>/`), then the rows (extractions cascade), shreds the taxpayer's data key (AC09), then publishes `user.erasure_completed {eventId, occurredAt, userId,
service: "document-service"}` (`Nats-Msg-Id` `erasure:document-service:<userId>`) and acknowledges.
A failure in any step naks; the step is repeatable (M14).

**`case.deleted` (V33).** filing-service publishes it (stream FILING) when a draft case is purged (V17). The worker
(`docscan.events.casedeleted`, durable `document-case-deleted`) deletes every document with that `caseId`: objects in S3
(originals, page images), the `document` rows with their `extraction` and `extraction_version` rows (cascade) and
unfinished upload rows (`awaiting_upload`; there is no other session table). It reuses the deletion steps of a deleted
user (`services/retention.py`, `_delete_documents`: objects first, then rows). Payload ids only; a `taxpayerId`, when the
event has one, narrows the deletion to that owner (a personal case has none: case ids are server-made UUIDs). Other
cases, other taxpayers' documents and **firm files** are untouched: firm files are in `firm_file` and its tables, which
have no case column and are never queried by this path, so a taxpayer case id cannot match them (they keep their own
retention, AF28). The taxpayer's data key stays (the account lives on). No flag: like `user.deleted`, a deletion that
follows another service's deletion is not switchable; the publisher is behind `privacy.draft_purge`. Idempotent: a
redelivery or a case with nothing finds no rows and acknowledges; a database or storage failure naks (5 s) and repeats;
an unreadable payload (not JSON, no UUID `caseId`) is terminated. Logs hold the case id and a count; the counter
`docscan_case_documents_deleted_total` is on the worker's `/metrics`. Not published: `document.deleted` (as for a deleted
user). A file the browser puts to a pre-signed URL after its row was deleted leaves one orphan object (the row is gone,
so it is never completed); a case id written in upper case by a client does not match the canonical one.

**`case.health_data_erased`.** The person withdrew the `health_data` consent; filing-service publishes it per own return that
was never filed (never for one filed or held by a workspace). The worker (`docscan.events.healtherased`, durable
`document-case-health-data-erased`) deletes, by the steps above (original, page images, recognised text, extraction and its
versions), the papers of that case and `taxpayerId` that are (1) named in `documentIds`, or (2) of a type the registry marks
`consent: health_data` (BG: `telk_decision`, `disability_child_document`), by the tile the person added them to
(`doc_type_hint`) or the type read. Papers uploaded after `occurredAt` (a later consent), papers a workspace holds and firm
files stay. No flag; idempotent; a failure naks, an unreadable payload is terminated; the type is never logged.
**Gap:** no tile of a person's return is a health type today and health papers are never recognised (`types_to_skip`), so a
disability decision added under `other` is not known as one and stays until the person deletes it.

## Quality targets (measured on the golden set, per doc type)

| Metric                                                 | Target at launch                                      |
| ------------------------------------------------------ | ----------------------------------------------------- |
| Form identification accuracy, supported types          | ≥ 98%                                                 |
| False identification (wrong type accepted)             | ≤ 0.5% — prefer `unknown`                             |
| Field accuracy, text-layer PDFs                        | ≥ 99.5%                                               |
| Field accuracy, phone photos                           | ≥ 92%; amounts and identifiers ≥ 97% after validation |
| Fields accepted with a wrong value and high confidence | ≤ 0.2% — the metric that matters most                 |
| p95 processing time, single page                       | ≤ 5 s photo, ≤ 1 s text layer                         |

### Golden sets (Q11)

Both are generated by `docscan_bg.samples` (never committed; expected values come from the generator's inputs, not from
the scanner). People come from a fixed list of obviously fictional names, companies likewise; ЕГН/ЛНЧ and ЕИК are random
numbers of valid checksum form, IBANs use the reserved `TEST` bank code.

- **Fast set** (default `uv run pytest`, `tests/test_golden.py`): seed 42, 3 documents per layout. The first 8 layouts as a
  text-layer PDF and in the 7 classic variants (`VARIANTS`: clean, rotation ±5° as scan and photo, blur, shadow, noisy JPEG
  q35, perspective) = **24 pages per layout**; the 39 of TX06 to TX08 as a PDF and one image each (clean, photo, JPEG in turn) =
  6 pages; plus 16 unknown pages.
- **Full set** (`uv run pytest -m golden_full`, `tests/test_golden_full.py`, deselected by default; about 7 minutes
  including generation): seed 2026, 8 documents per layout, each as a PDF, a clean image and two capture conditions =
  **32 pages per layout** (47 layouts, 1504 pages, plus 16 unknown pages). Every layout sees each of the 16 capture
  conditions once: the 6 classic ones plus `CAPTURES` (rotation −2° scan and +3° photo, blur σ 1.8, light noise with JPEG
  q60, JPEG q20, scale 0.7 and 1.3 of 150 dpi, strong perspective, strong shadow, and a phone mix of rotation,
  perspective, shadow, blur, noise and JPEG q70). Each document has a random print style: amounts as `12 345,67`,
  `12.345,67`, `12345,67`, `12345.67` or `12,345.67`; on invoices, statements and payrolls often with a currency (`лв.`,
  `лв`, `BGN`, `EUR`, `€`, `евро`); dates as `dd.mm.yyyy`, `d.m.yyyy`, `dd/mm/yyyy`, `dd-mm-yyyy` or with `г.`.
  Report by hand: `uv run python -m docscan_bg.samples --full --out DIR` then
  `uv run python -m docscan.pipeline.golden --dir DIR` (per layout and per capture condition; `--json` for all of it).

Measured on the full set, seed 2026 (2026-12-18, Windows host, Tesseract 5.4; field accuracy = field-level exact
match over all pages of the layout, PDFs and images together). Before = the untuned scanner of Q11; after = Q11a
(deblur, check boxes from the pixels, relaxed identifier labels, exact corroboration):

| Layout                           | Pages | Classification before → after | Field accuracy before → after | Wrong value, high confidence |
| -------------------------------- | ----- | ----------------------------- | ----------------------------- | ---------------------------- |
| `sb_45_1/label_value`            | 32    | 96.9% → 100%                  | 90.7% → 99.4%                 | 0                            |
| `sb_45_1/stacked_table`          | 32    | 100% → 100%                   | 92.6% → 99.4%                 | 0                            |
| `sb_45_5/standard`               | 32    | 96.9% → 100%                  | 96.9% → 100%                  | 0                            |
| `smetka_izplateni_sumi/standard` | 32    | 96.9% → 96.9%                 | 94.2% → 96.2%                 | 0                            |
| `invoice/standard`               | 32    | 100% → 100%                   | 96.6% → 98.8%                 | 0                            |
| `bank_statement/standard`        | 32    | 100% → 100%                   | 94.9% → 96.5%                 | 0                            |
| `payroll/standard`               | 32    | 100% → 100%                   | 96.1% → 100%                  | 0                            |
| `nra_income_statement/standard`  | 32    | 96.9% → 100%                  | 94.0% → 97.4%                 | 0                            |
| unknown (prose, rental)          | 16    | 100% `unknown`                | –                             | 0                            |

The other 39 layouts are in the README, "Accuracy on the synthetic set"; the eight above did not change with them. The unknown
pages are prose and a power of attorney since rental contracts are read (TX08).

Overall 272 pages after Q11a: classification 99.6% (98.5% before), false identification 0%, fields 98.3% (94.4%), **0
wrong values with high confidence of 1441 high-confidence fields**. Text-layer PDFs: 100% fields in every print style.
Clean images 99.6% (98.3%), degraded 96.8% (89.6%). `sb_45_1` on degraded images 99.1% (86.2%), clean images 99.4%
(94.0%): over the 92% photo target. Blur σ 1.8: 84.2% of fields (13.7%), all 8 pages classified (5 of 8); blur σ 1.2
98.9% (81.8%). Left: strong shadow (81.5%, one `smetka_izplateni_sumi` page `unknown`), JPEG q20 (95.2%), an ЕГН label
read in Latin letters ("ECH/NH/NHY/Cn."), amounts whose thousands group OCR splits ("44 076,66" read as 44).

Not tuned on: the fast set (seed 42) went from 94.4% to 99.1% on degraded images (95.6% to 99.3% overall, 0 wrong
values with high confidence), and a fresh full set, seed 11, generated once at the end, from 93.5% to 97.8% of fields
(classification 97.4% to 99.3%; degraded images 87.8% to 95.7%; `sb_45_1` degraded 84.7% to 97.6%; blur σ 1.8 5.4% to
85.9%). Seed 11 also showed the one wrong value with high confidence that the exact-corroboration rule removes (it was
there before Q11a too): 1 → 0. Run time: the full suite takes about 90 s (70 s before); deblurring adds about 1 to 1.5 s
to a blurred page, nothing to the others. The floors in `tests/test_golden_full.py` sit a little under the seed-2026
numbers (regression guard), with Q11a's own floors for degraded images, `sb_45_1` and blur.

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
- Fuzzing of the upload validator with malformed PDFs and polyglot files (K24): `tests/test_fuzz_uploads.py` over the
  seeded corpus of `tests/fuzz_corpus.py` (truncated, bit-flipped, wrong magic, polyglots, pixel bombs, Flate and zip
  bombs, 31 to 5000 pages, odd page trees and page sizes). Every case must give a result with a final status or a
  `ScanError` (the worker fails the document as `unreadable`) within 30 s; any other exception (the worker would retry it
  until `processing_error`) or a timeout fails the test.
- Determinism test (K24): same input again, in a fresh process and under other hash seeds → identical `to_json()` and
  identical prepared pages (`tests/test_determinism.py`); the same through the scan child (`tests/test_sandbox.py`).
- Scan child (K24): `tests/test_sandbox.py` (hang with a grandchild process, crash, memory hog on Linux only, scan errors
  keep their type, reuse and replacement after N scans, idle death, `close()`, worker killed hard) and
  `tests/service/test_scan_limits.py` (hang and crash through API, queue and worker: `rejected`, object gone, one event,
  next document `done`). Test targets are in `tests/sandbox_targets.py`.
- Real services (TP04c): the tests marked `infra` need the local PostgreSQL, NATS and S3 (`pnpm infra:up`; the VM must be
  awake). `tests/infra.py` probes the three ports (settings as the service reads them: environment, local defaults); the
  conftest of `tests/integration` and `tests/contract` skips each test with the reason `needs ... (pnpm infra:up)` when one
  is down, so the default `uv run pytest` includes them only when the services answer; `uv run pytest -m infra` runs
  them alone. Names are unique per test (schema, key prefix in the existing bucket, streams, subjects, consumers) and
  removed afterwards; data is synthetic. Every `tests/service` test uses the same real services too, but its path has no
  integration marker for `scripts/test-inventory.mjs`; the new folders are what the inventory counts.
  - `tests/integration/test_nats_bus_integration.py`: `clients/bus.py` on JetStream (streams, `schemaVersion` stamped as in
    `schemas/events.py`, de-duplication by message id, nack then redelivery, `max_deliver`, subject filter).
  - `tests/integration/test_s3_storage_integration.py`: `clients/storage.py` on S3 (pre-signed PUT then GET, URL bound to
    size and type, head, ranged read, listing, delete, missing keys).
  - `tests/integration/test_upload_scan_event_integration.py`: upload, scan job, worker consumes it once, `document.extracted`
    on the stream; the same job delivered again and a job nacked after a failed scan leave one result.
  - `tests/contract/`: responses of the running app against `contracts/openapi/document.yaml` with `jsonschema`
    (`openapi_check.py`: status declared, media type, body schema, `$ref` into `components`; problem details included).
    `test_served_responses_contract.py` walks every operation without a token (401 problem) and as a firm member with an
    empty request; `test_flows_contract.py` checks working flows per family (documents, firm files, versions, bin and
    restore, sorting, visits, bank statement, bookkeeping bridges, client exports, entity retention); `test_checker_contract.py`
    proves the check reports violations (no services needed). Not covered by a happy path: `/v1/internal/firm-files*`
    (service token) and the `build`/`link` success of client exports (the S3 side is in `tests/service/test_client_export.py`).

## Data export (M14)

`GET /v1/users/me/export` (`docscan/api/export.py`) lists the caller's documents: ids, case, year, status, type,
pages, size, content type, times and a **pre-signed GET link** to the stored original (`Storage.presign_get`,
`export_url_ttl` 900 s, one object, saved as an attachment). Rows without a stored object (`awaiting_upload`,
`rejected`) have `null` links. No bytes inline. V49 (`services/export_parts.py`): each document also has `recognisedText`
(`DocumentText`, or null when none is kept; whatever the flag of the text screen says), `pages` (a signed link per stored page image, a
plain copy for a sealed one; a PDF with a text layer has none, its pages are the original's) and `extractedValues` (every extraction kept). **Limits:** one answer has to be ready while the BFF waits
(15 s), so the parts are filled in for `export_parts_seconds` (8) and up to `export_parts_max_bytes` (20 MB), oldest document first. Past
that a document names what it lacks in `leftOut` and `complete` is false; every document with the link to its original is always
there. Only the caller's `document` rows are read, never `firm_file`. Owner in person only
(403 `owner_in_person_required`), `no-store`, one log line with a count. This is the one place an original is
reachable by a signed URL; the other rule (originals only through this service's authorization check) holds
everywhere else. Tests `tests/service/test_export.py`, `tests/service/test_export_parts.py`. Flow and file: [contracts/events/export.md](../../contracts/events/export.md).

## Taxpayer (AC01)

Every document belongs to a taxpayer (identity-service, table `taxpayer`): `document.taxpayer_id` (revision 0005: backfilled
from `owner_id`, written with it, filled by the trigger `document_fill_taxpayer` for a pod of the previous release; NOT NULL
next release, `db/next-release/document_taxpayer_not_null.sql`). A person's own taxpayer has their account id, so it equals
`owner_id`; a managed taxpayer is the `sub` of a custodian token. `document.workspace_id` is the workspace holding a managed
taxpayer's document (the custodian token's `ws`).

`document_decision` decides on the taxpayer (`taxpayer_of`). With flag `accountant.taxpayer_access` (default off,
`DOCUMENT_FLAGS_ENABLED`, targeting key `sub`) a custodian token (`Principal.is_custodian`: actor, no grant, `ws` without
`ws_roles`) is allowed within its scopes on a document its workspace holds (no years: a custodian has no grant); a personal
document is `not_found`, another workspace's `workspace_mismatch` (answered 404 like any refused document); its uploads are
recorded with `workspace_id` and its list is that taxpayer's documents in that workspace. Off, nothing changes (a custodian
token is refused as a delegate without years). Tests: `tests/test_taxpayer_decisions.py`, `tests/service/test_taxpayer_access.py`,
`tests/service/test_migrations.py`.

## Per-taxpayer data keys (AC09)

Envelope encryption of stored objects, the same design as filing-service (libs/security `envelope` there,
`docscan/models/envelope.py` here). Code: the envelope (AES-256-GCM, `KeyRing`, `DataKeyWrapper`, `TtlCache`, sealed
object format), `repositories/keystore.py` (table `taxpayer_data_key`, revision 0006), `services/datakeys.py` (`TaxpayerKeys`,
`SealedObjects`).

- **Keys.** One DEK per taxpayer, stored only wrapped by a KEK of `DOCUMENT_DATA_KEKS` / `DOCUMENT_DATA_KEK_ACTIVE`
  (`kid:base64key,...`, 32 bytes); this service keeps the wrapped keys of the taxpayers whose documents it holds. Empty =
  a public development KEK, refused for new keys behind an https issuer (the upload then answers 503 `key_unavailable`).
  Unwrapped keys are cached `DOCUMENT_DATA_KEY_CACHE_SECONDS` (300). Never logged.
- **Client-side sealing, not SSE-C.** Uploads go from the browser straight to the store with a pre-signed PUT; SSE-C would
  put the key in the browser's request (and in every presigned GET), and SeaweedFS's SSE-C support is recent and
  unverified here. Sealing in the service works on any S3 store and the store never sees a key or a plaintext object
  after `complete`. Format: `TFDK\x01 | iv | ciphertext | tag`, associated data `taxpayer|document|part` (`original`,
  `page/<n>`); reads recognise it by the header, so plain objects keep working whatever the flag says.
- **Flag `privacy.taxpayer_keys`** (default off, targeting key the taxpayer, `DOCUMENT_FLAGS_ENABLED`). On at `create`:
  the key is `<prefix>taxpayers/<taxpayer id>/documents/<document id>/original` and `document.object_key_id = 'dek:1'`;
  `complete` validates the plain upload, then (status `uploaded`, before the scan job exists) seals it in place
  (`SealedObjects.ensure_sealed`, idempotent); the worker opens it to scan and seals the page images it stores. Plaintext
  is at rest only between the upload and `complete` (stale uploads go after an hour). Off: the old layout, plain.
  Existing objects are not moved or sealed (no job yet). Switch it on only after every pod runs this release.
- Delete, rejection, stale-upload cleanup and erasure remove the document's folder derived from its `storage_key`, so
  both layouts work.
- **Data export.** A sealed original is opened and a plain copy is put under `<prefix>export-copies/<random>/<document>`
  for the pre-signed link; the worker's cleanup removes copies older than twice `export_url_ttl`.
- **Crypto-shred.** On `user.deleted` the worker shreds the taxpayer's key after deleting the objects: the wrapped key is
  nulled and a tombstone row kept (`shredded_at`; no new key is made later). Any copy of the objects (store replica or
  backup, a missed object) can no longer be opened. One `audit.crypto` log line (taxpayer id, reason, whether a key was
  destroyed). Another process may hold the key in its cache up to `DOCUMENT_DATA_KEY_CACHE_SECONDS`.
- **KEK rotation.** `TaxpayerKeys.rewrap_batch` rewraps keys of an older KEK (not scheduled yet: run it from a shell, see
  the runbook 5.2a). Firm files (AX11) and the extraction JSON in the database are not sealed with the taxpayer key.
- Tests: `tests/test_envelope.py`, `tests/service/test_taxpayer_keys.py` (new upload sealed under the taxpayer prefix with
  sealed pages, plain document next to a sealed one, erasure deletes and shreds and a fresh process cannot open a copy,
  export copy and its cleanup, KEK rotation), `tests/service/test_migrations.py` (0006).

## Database migrations

Alembic (`src/docscan/migrations/`), run at start by `Database.open()`; databases from the former runner are stamped,
not recreated. Add a revision, never edit an applied one. Expand then contract: a release only adds; a drop or rename
of something the previous release reads goes in a later release with a `# contract: <reason>` comment
(`pnpm migrations:check`). See the README section "Database migrations".

## Event versions (PV15)

`docscan.schemas.events` mirrors `contracts/events/versions.yaml` (`tests/test_events.py` compares them). `Bus.publish` stamps
`schemaVersion`; the worker and the revoked-grant follower read payloads through `decode()`, which applies `UPCASTERS`.

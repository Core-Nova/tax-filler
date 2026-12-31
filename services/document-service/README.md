# document-service

Rule-based document scanning (Python 3.12, FastAPI API plus a NATS worker): OCR, form identification and
field extraction with no LLM and no cloud OCR. Country-neutral core `docscan` in `src/docscan`, the Bulgarian
scanner adapter `docscan_bg` in `src/docscan_bg` (see [Country adapters](#country-adapters)), templates in the rule
packs (`rulepacks/<CC>/<YYYY>/templates/`, see [Templates from the rule packs](#templates-from-the-rule-packs)). Port 8085. Contract and rules: [SKILL.md](SKILL.md); API:
[contracts/openapi/document.yaml](../../contracts/openapi/document.yaml); flow:
[documents contract](../../contracts/documents/README.md).

## Run on macOS, Linux or Windows

Port **8085** (API) plus a worker process. Needs [uv](https://docs.astral.sh/uv/) (it installs Python 3.12),
Tesseract 5 on the PATH (`brew install tesseract`, `sudo apt install tesseract-ocr`, or the UB Mannheim build on
Windows; or set `TESSERACT_CMD`) and, from the repository root, `pnpm infra:up` (PostgreSQL database `document`, NATS,
the S3 store). The Bulgarian, English and orientation language data is not versioned: `pnpm ocr:data`
(part of `pnpm setup`) fetches it into `tessdata/` here, where it is used automatically (`TESSDATA_DIR` overrides it); the
worker says at its start when a file is missing. Tokens are checked against identity-service on :8081.

| Goal                                            | Command                                                                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run API and worker with everything else (way A) | `pnpm dev:stack` from the root, or `pnpm dev:stack -- --only document-api,document-worker`                                                                          |
| Run by hand                                     | in this folder: `uv sync`, then `uv run python -m docscan.api` and `uv run python -m docscan.worker`                                                                |
| Tests and lint                                  | `pnpm test:python` and `pnpm lint:python` from the root, or the commands below                                                                                      |
| Container image (way B)                         | `docker build -f services/document-service/Dockerfile -t taxfiller/document-service:dev .` from the root; on Windows `pnpm vm docker-build-all.sh document-service` |
| Kubernetes (way C)                              | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                                                                |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## Real-world samples

The templates (in the BG rule packs, `services/tax-engine/src/main/resources/rulepacks/BG/<year>/templates/`) use
synthetic layouts. The official blank samples to compare wording and
fields against (no files are kept in this repository; see
[the documents check](../../docs/legal/documents-check-2026-11.md)):

- employer certificate, чл. 45, ал. 1 (образец № 1), 2025: nra.bg, Формуляри, ЗДДФЛ 2025,
  `nra.bg/wps/portal/nra/documents/taxes/zddfl/2025/2d9c4aa1-c78a-47a3-8920-7854e2d17a2b`;
- certificate чл. 45, ал. 5 (образец № 3), сметка за изплатени суми чл. 45, ал. 4 (образец № 3а), certificate
  чл. 45, ал. 7 (образец № 4): State Gazette no. 94 of 29 November 2019, pp. 120–124 (order ЗМФ-996); later
  editions by orders of 2024 and 2025 not yet seen;
- declarations образец 2005 and 2006 (2025): `nra.bg/wps/portal/nra/documents/documents_priority/53a41081-4fe6-497e-8252-553ab9caef26`
  and `…/7e48fdab-02ac-4aab-932d-9327c29b10ca`.

The `sb_45_1` templates (version 2) and their synthetic samples (`docscan_bg.samples`) follow the 2025 certificate: the
official anchors ("ЕИК/Служебен № от регистъра на НАП", "Облагаем доход", "Удържани по реда на КСО и ЗЗО", "Авансов
данък по чл. 42 от ЗДДФЛ", rows 6 and 20), the main-employer box as `main_employer`, `tax_total` (row 20) apart from
`advance_tax` (column 9), the person's number as type `personal_id` (ЕГН or ЛНЧ), and checks with one unit of tolerance,
the base check only when `main_employer` is ticked (`when:` in a check). Page detection (`imaging.find_page_quad`) now
refuses a quad that is not page-shaped (long/short side outside 1.2–1.65): on a shaded photo of the new layout the
bright half of the page was taken for the page and the text was cut away.

The payers' templates (DX06, DX08) follow the 2019 samples: `sb_45_5/standard.yaml` (certificate under чл. 45, ал. 5,
образец № 3) reads the 4 × 4 table with `grid` fields (row label × column header "301", "от 302 до 305", "306 и 307",
"от 401 до 403"); `smetka_izplateni_sumi/standard.yaml` version 2 (образец № 3а) reads the contract, rows 1 to 9 with row
2 as an amount, and no longer invents a payment date, IBAN or self-insured box. The synthetic samples draw the official
payer box, titles, notes and rows (one to three filled columns; slips at 10, 25, 40 and 60%, rent slips without rows 5
and 6). Golden set (seed 42): classification 100% in every group, fields 100% on clean PDFs, 0 wrong values with high
confidence.

The NRA income statement (K18, `nra_income_statement/standard.yaml`, pack BG/2026 2026.0.22) has **no official sample**:
the NRA page on the prefilled return names no columns and publishes no printout. Its title, captions and geometry are
the synthetic layout of `docscan_bg.samples` and are `[verify]` against a real, consented printout before the template
is relied on for real documents. It reads up to eight table rows with `table_cell` fields; an empty contributions or tax
cell would shift the rows below it, so the layout prints 0,00 there.

## Country adapters

Since CY12 the scanner is split into a country-neutral core and one adapter per country, both packages of this one
distribution (`pyproject.toml` builds `src/docscan` and `src/docscan_bg`):

- `docscan` (the core, "docscan-core" in the design): imaging, text layer, OCR call, word boxes, fuzzy matching,
  classification, extraction, checks, generic IBAN mod-97 (`docscan.pipeline.iban`) and amount parsing (`docscan.pipeline.numbers`).
  `docscan/pipeline/adapters.py` defines the `ScannerAdapter` protocol: `country`, `ocr_languages`, `template_locale`,
  `template_languages`, `min_script_ratio`, `digit_lookalikes`, `identifiers` (template field type to `IdentifierRule`:
  pattern, lengths, validator), `date_pattern`, `iban_fold_variants`, `fold_text`, `is_known_letter`, `parse_date`,
  `parse_number`, `repair_digits`, `repair_iban`, `health_cues` (what marks a medical paper, whose text is not kept), `tidy_text`
  (short words OCR reads in the wrong script) and `generate_samples` (the synthetic golden set). (`template_dir` is
  gone since CY13: templates come from the packs, `docscan/pipeline/packs.py`.)
- `docscan_bg`: ЕГН, ЛНЧ, ЕИК and BG IBAN rules (`identifiers.py`), Cyrillic and Latin lookalike folding, d.m.yyyy
  dates and the Cyrillic/Latin script check (`text.py`), OCR languages `bul+eng`, the synthetic samples
  (the package `samples/`, one module per group of documents, `uv run python -m docscan_bg.samples --out <dir>`) and `adapter.py` (`BulgarianScannerAdapter`).

Adapters are found only through the entry point group `taxfiller.scanner_adapters` (name = country code, value = a
zero-argument callable returning the adapter; `BG = "docscan_bg.adapter:BulgarianScannerAdapter"`). The registry loads
them sorted by country; a duplicate country, a name that is not a country code, an object that is not a
`ScannerAdapter` or a country that does not match its name is an `AdapterError`, and asking for a country with no
adapter is `UnknownCountryError` naming the installed ones. A process scans for one country: `SCAN_COUNTRY` (default
`BG`); `docscan.pipeline.adapters.use_adapter(...)` overrides it in tests and tools. The core never imports an adapter package:
`tests/test_adapters.py` checks every core module's imports (AST), and import-linter has the same contract. The adapter
also gives a template's defaults (`template_locale`, `template_languages`; BG `bg-BG`, `bul`); the templates themselves
are in the rule packs (next section). After changing entry points run `uv sync` (they are package metadata).

## Templates from the rule packs

Since CY13 the scanner templates belong to the rule pack of their country and year:
`services/tax-engine/src/main/resources/rulepacks/<CC>/<YYYY>/templates/<doc_type>/<layout>.yaml` (BG 2026 today; the
packs stay in tax-engine's resources until CY07's bundle store). `docscan/pipeline/packs.py` finds them:

- **Packs root**: `DOCSCAN_PACKS`; unset, the repository's pack folder found relative to this service (no machine
  path). The image sets `DOCSCAN_PACKS=/app/rulepacks`; the Dockerfile copies only `<CC>/<YYYY>/templates/` of each pack
  (build context: the repository root).
- **Years**: a template's `validYears` lists the tax years its layout serves, or is `any` for a layout that does not
  change with the tax year (invoice, bank statement, payroll: not dated tax forms); without it, its pack's year. The
  worker passes the case's tax year (`document.tax_year`) to the scan, which classifies only against the templates of
  `SCAN_COUNTRY` that serve that year (`any` ones always); when two packs carry the same `doc_type`/`layout`, the pack of
  that year wins, else the newest. A year no dated template serves takes the newest pack's dated templates (the document
  is still read; filing's year check flags it). Without a year (tools, the golden set) the newest pack's year is used.
- **Template set version**: a hash over the names (`<YYYY>/templates/...`) and bytes of every template of the country's
  packs; a changed template means results are redone on redelivery, as before.
- **Pack versions**: the templates are pack files, so they are in the pack checksum; a change to a released pack needs a
  new pack version (`pnpm rulepacks:release`, [tax-engine README](../tax-engine/README.md)). CI runs this service's
  tests when a pack template changes (`scripts/ci-affected.mjs`, CROSS_LINKS).

## Run, test (from `services/document-service`)

```bash
uv sync                                  # create .venv from uv.lock
uv run python -m docscan.api             # HTTP API on :8085
uv run python -m docscan.worker          # scanning worker (NATS)
uv run pytest -q                         # tests (also: pnpm test:python from the repository root)
uv run ruff check .                      # lint, includes PLR0913 and PLR1702
uv run python ../../scripts/check-code-shape.py   # function length and nested defs vs baseline
uv run lint-imports                      # layer contracts, see below
uv run mypy                              # mypy strict over src (errors counted in mypy-baseline.json)
uv run python -m docscan.pipeline.golden          # accuracy report over a generated golden set
```

From the repository root: `pnpm lint:python` runs ruff and the code-shape check. Tesseract with Bulgarian
data is needed for OCR tests; `pnpm ocr:data` puts it in `services/document-service/tessdata` (pass
`--tessdata-dir` to the program itself), see CLAUDE.md.

## Container and cluster

`Dockerfile` (build context: the repository root; Python 3.12, Tesseract 5 from apt, language data from
`tessdata/`, non-root uid 10001): one image, two commands, `python -m docscan.api` (default) and
`python -m docscan.worker`. Build and push in the VM: `scripts/docker-build-all.sh --push document-service`.
Manifests: [deploy/k8s/base/apps/document-service](../../deploy/k8s/base/apps/README.md) (Deployments
`document-service` and `document-worker-bg`, Service on 8085, readiness `/health/ready`, worker egress limited to
DNS, PostgreSQL, NATS and S3 by NetworkPolicy; see "Per-country workers"). The browser uploads to the pre-signed URL, so that URL must
name an address the browser can reach: `S3_PUBLIC_ENDPOINT` (optional; unset = `S3_ENDPOINT`) is used only to
sign upload URLs, with its own boto client because SigV4 signs the Host header; server-side reads and writes keep
`S3_ENDPOINT`. In the cluster it is `https://s3.<host>` (ingress-nginx to SeaweedFS, bucket `documents` only, see
`deploy/k8s/base/data/s3-ingress.yaml`).

## Per-country workers (CY14)

Scanning is split by country. The API queues a job on `document.scan.requested.<CC>` (`CC` = the country of the
scan: until the document row carries its case's country, CY09, the API's own `SCAN_COUNTRY`, default `BG`, as
filing-service uses `FILING_COUNTRY`) and a worker consumes only its own country's subject, with the durable pull
consumer `<CONSUMER_PREFIX>-scan-<CC>` (`document-scan-BG`). Replicas of one country bind the same durable consumer:
that is JetStream's queue group, each job goes to exactly one replica. Subjects stay inside the `DOCUMENT` stream
(`document.>`).

- **Image per country:** `Dockerfile` target `worker-bg` (image `taxfiller/document-worker-bg`) holds only `bul`, `eng`
  and `osd` tessdata and the BG templates; `SCAN_COUNTRY=BG`, command `python -m docscan.worker`, no API port. The
  default target (`runtime`) is the unchanged all-purpose image. Build in the VM: `pnpm vm docker-build-all.sh --push
document-worker-bg`.
- **Deployment per country:** `document-worker-<cc>` (base `deploy/k8s/base/apps/document-service/worker-bg.yaml`);
  the overlays are generated from `SCAN_COUNTRIES` in `scripts/k8s-gen-overlays.mjs` (`pnpm k8s:gen`, `pnpm
k8s:render`); one replica each and no PDB/HPA, they are meant to scale on queue depth. Adding a country: the steps in
  the comment above `SCAN_COUNTRIES` (a unit test lists what is missing).
- **Queue depth metric:** with `METRICS_PORT` (9102 in the image and the manifest; 0 = off) the worker serves
  `GET /metrics` in the Prometheus text format: `docscan_scan_pending{country="BG"}`, the consumer's not yet
  delivered plus delivered-not-acknowledged jobs (counts only; 503 when NATS cannot be read). The NetworkPolicy
  `document-worker-metrics-ingress` lets the namespaces `monitoring` and `keda` read it. KEDA is NOT installed; when it
  is, scale with a ScaledObject like (replace the server address by the Prometheus service):

  ```yaml
  apiVersion: keda.sh/v1alpha1
  kind: ScaledObject
  metadata: { name: document-worker-bg }
  spec:
    scaleTargetRef: { name: document-worker-bg }
    minReplicaCount: 1
    maxReplicaCount: 4
    triggers:
      - type: prometheus
        metadata:
          serverAddress: http://prometheus.monitoring.svc:9090
          query: sum(docscan_scan_pending{country="BG"})
          threshold: '5'
  ```

  The `nats-jetstream` scaler can read the same consumer (`document-scan-BG`, stream `DOCUMENT`) from the NATS
  monitoring port without the worker endpoint. When KEDA owns the replicas, drop the `replicas` line for the worker from
  the generator.

- **Old subject (removal note):** for one release a BG worker also drains the country-less `document.scan` (durable
  `document-scan`), so jobs queued before the upgrade are not lost; nothing publishes there any more. Remove the
  consumer (`SCAN_LEGACY_SUBJECT`, `Worker.setup`, `Settings.legacy_scan_subject`), the `documentScan` channel and its
  `versions.yaml` line one release after CY14 shipped, or earlier with `SCAN_LEGACY_SUBJECT=false` once the old subject
  is empty.

## Configuration

Environment variables read in `src/docscan/config.py` (defaults are for local development):
`PORT` (8085), `DOCUMENT_DB_URL`, `DOCUMENT_DB_SCHEMA`, `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`,
`S3_BUCKET` (`documents`), `S3_REGION`, `S3_PREFIX`, `NATS_URL`, `NATS_USER` and `NATS_PASSWORD` (P06a: the API and the
workers log in as NATS user `document-service`, reply inbox `_INBOX.document-service`; empty: anonymous), `DOCUMENT_STREAM`,
`DOCUMENT_SUBJECT_PREFIX`, `IDENTITY_STREAM`, `USER_DELETED_SUBJECT`, `FILING_STREAM` (`FILING`), `CASE_DELETED_SUBJECT` (`case.deleted`, V33: the worker deletes the documents of a deleted case, SKILL.md "Events"), `HEALTH_DATA_ERASED_SUBJECT` (`case.health_data_erased`: the papers that prove a disability, after a withdrawn consent), `CONSUMER_PREFIX`,
`IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`, `IDENTITY_AUDIENCE`, `LOG_LEVEL`; for the firm files' access projection
(AX11) `MEMBERS_STREAM` (`MEMBERS`), `MEMBERS_SUBJECT_PREFIX` (`identity`), `PRACTICE_STREAM` (`PRACTICE`),
`PRACTICE_SUBJECT_PREFIX` (`practice`); for the release of held files (SKILL.md, "Held evidence") `COMPLIANCE_STREAM` (`COMPLIANCE`), `COMPLIANCE_STREAM_SUBJECTS` (`compliance.>`), `EVIDENCE_RELEASED_SUBJECT`, `EVIDENCE_CHECKED_SUBJECT`; `DOCUMENT_FLAGS_ENABLED` (empty: flags this environment turns on for everyone, e.g. `firm.files`; other keys are ignored with a warning; the list stays on whatever the snapshot says); admin-service's flag snapshot, off unless all of `ADMIN_URL`, `FLAGS_TOKEN_URL` and `FLAGS_CLIENT_SECRET` are set (the API and the worker then poll every `FLAGS_REFRESH_SECONDS` (30), `FLAGS_TIMEOUT_SECONDS` (3), with a client-credentials token for scope `flags:read` from client `FLAGS_CLIENT_ID` (`taxfiller-document-service`), optional `FLAGS_ENVIRONMENT`; a failed fetch keeps the last good snapshot; SKILL.md "Firm files"); AC09 per-taxpayer data keys (flag `privacy.taxpayer_keys`): `DOCUMENT_DATA_KEKS` / `DOCUMENT_DATA_KEK_ACTIVE` (key-encryption keys `kid:base64key,...`; empty = a public development key, refused for new keys behind an https issuer) and `DOCUMENT_DATA_KEY_CACHE_SECONDS` (300), see SKILL.md "Per-taxpayer data keys". Limits (20 MB, 30 pages, retries, sweep intervals) are fields of `Settings`. Read by the scanner itself (`src/docscan/pipeline/adapters.py`):
`SCAN_COUNTRY` (`BG`), the country whose scanner adapter this process loads (and whose scan subject the API publishes
to and the worker consumes). Worker only: `SCAN_LEGACY_SUBJECT` (`true`, BG only, see "Per-country workers"),
`METRICS_PORT` (`0`, off).
Barcode decoding (K09) is off unless the flag `document.barcodes` is on (`DOCUMENT_FLAGS_ENABLED=document.barcodes` in the worker's
environment; SKILL.md, Pipeline). zxing-cpp is a wheel for Windows, macOS and manylinux (x86-64 and arm64), so the image needs no
extra package; segno and python-barcode (dev only) draw the synthetic codes of `tests/test_barcodes.py`.
Document store (AF11): `BIN_RETENTION_DAYS` (30), `BIN_PURGE_INTERVAL_SECONDS` (86400) for the worker's bin purge, which runs only for firms with the flag `firm.bin_purge` (SKILL.md, "Document store"); retention rules live in `src/docscan/firmretention/rules/<CC>/v<N>.yaml` (the highest version runs).
Firm files (`/v1/files`) are off unless the flag `firm.files` is on for the firm (SKILL.md, "Firm files"); the firm-wide export (`/v1/firm-exports`, AF27) needs `firm.firm_export` on top and is capped by `FIRM_EXPORT_MAX_FILES` (50000), `FIRM_EXPORT_MAX_BYTES` (20 GiB) and `FIRM_EXPORT_MAX_RUN_SECONDS` (21600) (SKILL.md, "Firm-wide export"). Sorting arriving files by template rules (the sort queue) is off unless `firm.document_sorting` is on too (SKILL.md, "Firm document sorting"); `SCAN_ISOLATION=inline` reads their text in the API process (tests and tools only).
Malware scan (P08): `CLAMD_HOST` (`localhost`), `CLAMD_PORT` (3310), `CLAMD_TIMEOUT_SECONDS` (30), used while the flag
`document.malware_scan` is on (`DOCUMENT_FLAGS_ENABLED=document.malware_scan`; on in every cluster environment, off in local
development); `UPLOAD_MAX_BYTES` (20 MB). Locally: `pnpm vm vm-clamav.sh up` starts clamd from docker-compose (profile
`clamav`), `pnpm vm vm-clamav.sh eicar` checks it with the EICAR test string, `pnpm vm vm-clamav.sh down` stops it.

## Error reports to GlitchTip (OP01, ADR 0005)

`src/docscan/errortracking/` reports unexpected errors of the API and the worker, off by default: no `ERROR_TRACKING_DSN`,
no reporter, no thread, no network call. With a DSN it still sends only while the flag `ops.error_reporting` is on (asked at
every report; `DOCUMENT_FLAGS_ENABLED=ops.error_reporting` until the admin snapshot is read). Variables, the BFF's names:
`ERROR_TRACKING_DSN`, `ERROR_TRACKING_ENVIRONMENT` (else `VERSION_ENVIRONMENT`), `TAXFILLER_COMMIT` (release),
`ERROR_TRACKING_TIMEOUT_MS` (2000), `ERROR_TRACKING_MAX_PER_MINUTE` (30), `ERROR_TRACKING_PATTERNS_PATH` (default: the
shipped `log-patterns.json`, a copy of `deploy/platform/monitoring/log-patterns.json` that a test compares).

- **Own sender, no Sentry SDK** (ADR 0005, point 3): `http.client`, no proxy, no redirect, one background thread with a
  bounded queue, a 2 s timeout; it talks only to the DSN's host; a failure drops the event.
- **What is reported:** the catch-all 500 handler of the API (`api/problems.py`; problems, validation and HTTP errors are
  never reported) and an unexpected failure of a worker job (`events/worker.py`: scan, user deletion, the loops). A scan
  that ends `rejected`, `unknown` or `unreadable_file` is a result, not an error.
- **What leaves:** class names, scrubbed messages, stack frames (module path below `src/` or `site-packages/`, function,
  line; no source lines, no local variables), tags `service`, `kind` (`request` or `job`), the route template, method,
  request id, job name, a few scalar extras. Never a body, query string, header, cookie, file name or content, OCR text,
  user or IP. Messages pass the log patterns (EGN, IBAN, e-mail, tokens, phones), then the reporter's own rules (names,
  Cyrillic words, UUIDs, runs of 6+ digits, document file names, paths); a serialised event that still matches a pattern
  is dropped.
- Tests: `tests/test_error_tracking.py` (fake transport; one loopback server for the real one).
- **Deployment:** with `errorTracking: true` for an environment in `scripts/k8s-gen-overlays.mjs`, the API and `document-worker-*`
  Deployments get `ERROR_TRACKING_DSN` from the optional key `DOCUMENT_ERROR_TRACKING_DSN` of the Secret `app-credentials` and
  `ERROR_TRACKING_ENVIRONMENT` (the environment's name); a missing key leaves the reporter off. All variables of the service
  are declared in `config.schema.yaml` (`pnpm config:check` compares it with the environment reads in `src/docscan`, their defaults and the manifests).

## Hostile uploads, determinism, broker CSV (K24, K19)

- `src/docscan/pipeline/upload_check.py`: header-level limits shared by `complete` (API and firm files) and `scan()`: magic bytes,
  at most 64 million pixels read from the picture header, at most 30 pages, page sides at most 14 400 pt, a PDF page
  drawn at most 25 million pixels (the DPI drops for a huge page), no PDF stream that inflates past 48 MiB (800 MiB in
  all). A refused file gets the contract codes `unsupported_file_type`, `unreadable_file` or `too_many_pages`.
- Upload hardening (P08), in the order `complete` runs it (`src/docscan/services/uploads.py`, `UploadInspector`, shared by
  documents and firm files): size from the object's head (past the limit 413 `file_too_large`, never downloaded); the
  ClamAV scan of the bytes (`src/docscan/clients/malware.py`: clamd `INSTREAM` over TCP in 64 KiB chunks, flag
  `document.malware_scan`; a finding is 422 `malware_detected` plus `document.failed` with reason `malware_detected`, ids
  only; no verdict is 503 `malware_scan_unavailable`, nothing is parsed and the upload keeps waiting: fail closed);
  then the header checks above plus `src/docscan/pipeline/content_check.py`: polyglots (422 `polyglot_file`: a ZIP/JAR central
  directory found from the end, HTML/SVG/script markup in the first KiB, more than 1 KiB after a PDF's last `%%EOF` or a
  PNG's `IEND`; a JPEG may carry trailing data, as Motion Photos do) and active PDF content (422 `active_content`:
  JavaScript, Launch, embedded files, RichMedia, XFA, GoToE/GoToR, SubmitForm, ImportData names in the object syntax or
  in object streams, hex escapes decoded, and what pdfium reports as document JavaScript or attachments). Refused, not
  stripped: the stored original stays what was uploaded. PDFs with more than 100 000 objects or 20 000 streams are
  `unreadable_file` before parsing. At create, a file name with the extension of another accepted type or of a type that
  runs or renders (`.html`, `.svg`, `.exe`, `.zip`, ...) is 400 `unsupported_content_type`, a size past the limit 413 (the
  BFF answers 413 before calling).
- Tests: `tests/test_fuzz_uploads.py` (about 185 cases from `tests/fuzz_corpus.py`, fixed seed 20260524, about 25 s: every
  case ends in a result with a final status or a `ScanError` within 30 s), `tests/test_upload_check.py`,
  `tests/test_determinism.py` (same bytes, same JSON, in-process and in fresh processes with other hash seeds),
  `tests/service/test_hostile_uploads.py` (through the API and the worker).
- `src/docscan/pipeline/sandbox.py`: every scan of the worker runs in a child process (spawn; Windows too) with a wall-clock
  limit and, on Linux, an address-space limit. Settings (environment): `SCAN_TIMEOUT_SECONDS` (600), `SCAN_MEMORY_LIMIT_MB`
  (8192, Linux, 0 = none), `SCAN_CHILD_MAX_SCANS` (50, then the child is replaced), `SCAN_ISOLATION` (`process`, or
  `inline` to debug without limits). The child side is `src/docscan/pipeline/sandbox_child.py` (P08): an audit hook refuses
  network (socket connect, bind, send, name lookups) and starting any program but Tesseract; its own scratch directory
  (`TMPDIR`, emptied after every scan, removed with the child; the pod's root file system is read-only); on Linux no core
  files and no file past 256 MiB; Pillow raises past 64 million pixels and OpenCV's reader has the same cap. A scan that hangs or kills the child is tried once more (`SCAN_KILL_DELIVERIES`, 2); stopped
  again, the document ends `rejected` (`unreadable_file`) and the file is removed; a host failure is retried as before. The
  worker counts every stop in `/metrics` as `docscan_scan_stopped_total{country,cause}` (`timeout`, `crash`; counts only) and keeps the job alive while it scans (`in_progress`, `updated_at` every 30 s). Measured in a container with
  `--memory 1g --memory-swap 1g` (cgroup peak, whole worker): 30-page grey 599 MiB, colour 622 MiB, 48 MP photo 522 MiB (inline: 586,
  553, 471); 30-page colour takes 44 s on 2 CPUs, 50 s on 1, 202 s on 0.2. The child's start-up is 2 s, once; no overhead
  per scan beyond noise. Tests: `tests/test_sandbox.py`, `tests/service/test_scan_limits.py`; P08:
  `tests/test_malware.py` (fake clamd in a thread, EICAR built from parts at run time, clamd down or slow or answering
  an error: no verdict; `CLAMD_TEST_ADDRESS=localhost:3310` also scans with a real clamd), `tests/test_upload_hardening.py`
  (polyglots, active PDFs, names, the 413 without a download, scan before parse), `tests/service/test_hostile_uploads.py`
  (EICAR rejected and announced, clamd down fails closed and the upload waits, flag off scans nothing).
- `src/docscan/pipeline/brokercsv.py`: reads sales of securities from our own neutral CSV (no broker layout is confirmed from a
  primary source; broker-specific layouts are `[verify]`). Columns, limits and rules are in its docstring and in SKILL.md;
  `tests/test_broker_csv.py`. Wired (K19, flag `documents.broker_csv`) to `POST /v1/imports/broker-csv`
  (`src/docscan/api/imports.py`, `src/docscan/services/broker_import.py`): one `broker_statement` document per row, final at once,
  each announced with `document.extracted` (`source: import`); no bytes stored; `GET /v1/imports/broker-csv/template` serves
  the header-only file. `tests/service/test_broker_import.py`.

## Accuracy on the synthetic set (L15, Milestone 3 check)

`uv run python -m docscan.tools.accuracy` generates the full synthetic set (seed 2026, 8 documents per layout, each as
a text-layer PDF, a clean image and two capture conditions, random print styles, fictional people only), runs every page
through `scan` with every template of the pack (real Tesseract; a person's upload is offered fewer types while
`documents.more_types` is off, see SKILL.md; the host copy of the language data is found through
`TESSDATA_DIR` or `services/document-service/tessdata`) and compares the fields as the `extracted` event carries them
(`EVENT_FIELD_KEYS`) with the generator's expected values. It writes `build/accuracy.json` and `build/accuracy.md`
(git-ignored) and exits 1 on a wrong value with high confidence. Options: `--dir`, `--seed`, `--workers`, `--out`.
Takes about 6 minutes. "Needs review" = pages whose status is not `ok` (the user confirms them in the app).

Measured 2026-12-27 (Windows host, Tesseract 5.4). The first seven types read exactly as on 2026-12-19:

| Document type                    | Pages | Classification | Fields exact | Needs review | Read exactly | Wrong, high confidence |
| -------------------------------- | ----- | -------------- | ------------ | ------------ | ------------ | ---------------------- |
| `sb_45_1` (2 layouts)            | 64    | 100%           | 99.4%        | 4            | 60           | 0                      |
| `sb_45_5`                        | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `smetka_izplateni_sumi`          | 32    | 96.9%          | 96.2%        | 2            | 29           | 0                      |
| `invoice` (3 layouts)            | 96    | 100%           | 98.6%        | 1            | 88           | 0                      |
| `bank_statement`                 | 32    | 100%           | 96.5%        | 6            | 25           | 0                      |
| `payroll`                        | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `nra_income_statement`           | 32    | 100%           | 97.4%        | 4            | 28           | 0                      |
| `broker_dividend_report`         | 32    | 96.9%          | 95.6%        | 2            | 18           | 0                      |
| `broker_statement`               | 32    | 100%           | 99.6%        | 1            | 31           | 0                      |
| `cash_payment_order`             | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `cash_receipt_order`             | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `cash_register_daily_report`     | 32    | 100%           | 98.0%        | 2            | 26           | 0                      |
| `civil_contract`                 | 32    | 100%           | 99.7%        | 0            | 31           | 0                      |
| `cmr`                            | 32    | 100%           | 96.3%        | 0            | 19           | 0                      |
| `company_status_certificate`     | 32    | 100%           | 99.6%        | 1            | 31           | 0                      |
| `credit_note`                    | 32    | 100%           | 99.7%        | 1            | 31           | 0                      |
| `customs_import_declaration`     | 32    | 100%           | 95.7%        | 6            | 23           | 0                      |
| `debit_note`                     | 32    | 100%           | 99.7%        | 1            | 31           | 0                      |
| `declaration_receipt_protocol`   | 32    | 100%           | 96.4%        | 4            | 25           | 0                      |
| `employment_amendment`           | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `employment_contract`            | 32    | 100%           | 99.8%        | 0            | 31           | 0                      |
| `fiscal_receipt`                 | 32    | 96.9%          | 93.0%        | 5            | 26           | 0                      |
| `foreign_invoice`                | 32    | 100%           | 98.4%        | 2            | 29           | 0                      |
| `foreign_wage_certificate`       | 32    | 100%           | 99.1%        | 1            | 31           | 0                      |
| `lease_schedule`                 | 32    | 100%           | 96.7%        | 0            | 23           | 0                      |
| `loan_schedule`                  | 32    | 100%           | 96.8%        | 1            | 25           | 0                      |
| `local_tax_notice`               | 32    | 100%           | 99.3%        | 2            | 30           | 0                      |
| `mortgage_bank_certificate`      | 32    | 100%           | 98.8%        | 0            | 29           | 0                      |
| `nra_document_request`           | 32    | 100%           | 99.6%        | 1            | 31           | 0                      |
| `nra_mismatch_notice`            | 32    | 100%           | 98.8%        | 1            | 29           | 0                      |
| `nra_obligations_statement`      | 32    | 100%           | 97.1%        | 2            | 28           | 0                      |
| `owner_decision`                 | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `payment_order` (2 layouts)      | 64    | 100%           | 98.9%        | 2            | 61           | 0                      |
| `penalty_act`                    | 32    | 100%           | 99.7%        | 1            | 31           | 0                      |
| `property_valuation_certificate` | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `rental_contract`                | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `sick_note`                      | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `telk_decision`                  | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| `termination_order`              | 32    | 100%           | 98.6%        | 0            | 28           | 0                      |
| `trial_balance`                  | 32    | 96.9%          | 96.6%        | 2            | 30           | 0                      |
| `utility_bill`                   | 32    | 96.9%          | 96.6%        | 2            | 30           | 0                      |
| `vat_protocol`                   | 32    | 96.9%          | 96.6%        | 1            | 30           | 0                      |
| `vat_registration_act`           | 32    | 100%           | 100%         | 0            | 32           | 0                      |
| unknown (prose, proxy)           | 16    | 100% `unknown` | -            | -            | 16           | 0                      |
| **All**                          | 1520  | 99.6%          | 97.9%        | 58           | 1386         | 0                      |

Every type is above 90% of fields; text-layer PDFs are exact (100%). The lowest are `fiscal_receipt` (a till strip) and
`broker_dividend_report`, `customs_import_declaration` and `cmr` (small print in narrow columns). By capture condition the
worst are strong blur (74.1% of fields, 93.6% of pages recognised; the first seven types still 84.2%) and the turned photo
(94.0%). Only synthetic documents are measured; real-world samples are in
"Real-world samples". Values reaching a case (filing-service intake of the `extracted` event) are covered by its own
tests, not here.

## Quality gates

- ruff `PLR0913` (max 5 arguments) and `PLR1702` (max 3 nested blocks, a preview rule enabled
  explicitly) in `pyproject.toml`; files with existing violations are listed under
  `per-file-ignores` and the list may only shrink.
- `code-shape-baseline.txt`: existing functions over 120 lines and nested `def`s; the check fails only on
  new ones. Refresh after fixing some: `python ../../scripts/check-code-shape.py --update-baseline`.
- Stricter ruff and mypy baselines (CE06): `pnpm lint:python` runs `scripts/check-python-baseline.mjs`, which runs
  ruff with `ruff-strict.toml` (the base rules plus `S C90 N PT ERA TRY PERF C4 DTZ LOG`) and mypy strict, and compares
  the findings per rule (or mypy error code) and file with `config/quality/python-ruff-baseline.json` and
  `mypy-baseline.json`. More findings than an entry allows fail (new code is strict), fewer fail too until
  `node scripts/check-python-baseline.mjs --update` is run, so a baseline only shrinks; every entry needs a reason.
  Prefer fixing a finding to adding one.
- Mutation testing (TP06, on demand): `pnpm vm vm-mutation-python.sh` runs mutmut in the Linux VM over the extraction rules
  (scope in `[tool.mutmut]`); 98.7% of 787 mutants killed (777; the 10 survivors are equivalent mutants); see
  `docs/engineering/testing-pyramid.md`.
- import-linter (`[tool.importlinter]` in `pyproject.toml`, W11): layers
  `api > events > services > repositories | clients > schemas | models`; `pipeline` (the scanning engine) imports
  none of them, nor `config` or `firm`; `config`, `logs` and `flags` import no layer; the feature packages (`firm`,
  `firmsort`, `firmretention`, `saft`) keep their own contracts. The package layout is in SKILL.md, "Code layout".

## Database migrations

Alembic, in `src/docscan/migrations/` (`versions/0001_*.py` to `0012_firm_export.py`; `0004`, `0007`, `0008`, `0009`, `0011` and `0012` have forced row-level security on the firm tables; no `alembic.ini`). `Database.open()` runs
`docscan.migrations.runner.upgrade` at start of the API and the worker, under a PostgreSQL advisory lock, in the
schema named by `DOCUMENT_DB_SCHEMA`. A database made by the earlier home-grown runner (it has `schema_migrations`
but no `alembic_version`) is stamped at the matching revision instead of being recreated; `schema_migrations` is
left in place because the previous release still reads it (drop it in a later release, with a `# contract:`
comment). New revision: add `versions/NNNN_name.py` with `down_revision` set to the last one. Releases follow
expand then contract (code guidelines section 8); `pnpm migrations:check` enforces the marker. Tests:
`tests/service/test_migrations.py` (empty schema, repeat, stamping), on the local PostgreSQL.

## Document types (TX05)

Flag `documents.more_types` (off): a person's upload may be recognised as any scanned type without special data, not only the first seven. Details in [SKILL.md](SKILL.md).

Flag `documents.type_registry` (off): `GET /v1/document-types` serves what every document type of the country is (title, help, group, sensitivity, retention, firm-file kinds, what it feeds, whether it is scanned) from `src/docscan/doctypes/registry/<CC>/v<N>.yaml`, checked at start. Details in [SKILL.md](SKILL.md#document-types-tx05-flag-documentstype_registry).

## Bank statement import (AF41)

Flag `firm.bank_import` (off): camt.053, camt.052 (intraday, booked entries only) and MT940 files in a firm's bank statements folder are parsed, reconciled and served at `GET /v1/files/{id}/statement`. Details in [SKILL.md](SKILL.md#bank-statement-import-af41-phase-1-flag-firmbank_import).

Flag `firm.bookkeeping_bridges` (off, AF41 phase 2): a statement as CSV (`GET /v1/files/{id}/statement/export`), a client's documents index as CSV (`GET /v1/bookkeeping/files-index`) and the SAF-T readiness check (`POST /v1/bookkeeping/saft-readiness`, roll-out table as data in `src/docscan/saft/tables/<CC>/<year>.yaml`). Details in [SKILL.md](SKILL.md#bookkeeping-bridges-af41-phase-2-flag-firmbookkeeping_bridges).

Flag `firm.journal_import` (off, AF41; needs `firm.files` and `firm.bookkeeping_bridges`): a per-client account mapping (`GET`/`PUT /v1/bookkeeping/account-mapping`) and the two-step journal import of our neutral CSV `taxfiller.journal.v1` (`POST /v1/bookkeeping/journal-imports` makes a preview, `POST .../{id}/confirm` books it; `GET` list, one, `/lines`; `DELETE` a preview). `JOURNAL_PREVIEW_TTL_DAYS` (7): unconfirmed previews are deleted by the worker's clean-up loop after that. Details in [SKILL.md](SKILL.md#journal-import-af41-flag-firmjournal_import).

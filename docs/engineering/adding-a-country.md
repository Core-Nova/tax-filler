# Adding a country

Step by step, from what the repository does today. The country is XT, a fictional test country (CY21,
[jurisdictions/xt](../../jurisdictions/xt/README.md)), which is added exactly as a real one would be and serves as the
worked example in every step. Replace `<CC>` (ISO 3166-1 alpha-2, upper case) and `<cc>` (lower case). The tax years of
an existing country are in [adding-a-tax-year.md](adding-a-tax-year.md). Design: "Countries, years and accounts" in the
design document.

A country is **data plus one adapter**: a rule pack per year, a Kotlin adapter module, a Python scanner adapter and
configuration. No service changes its code. If one does, that is a finding: write it into
[known gaps](../../jurisdictions/README.md#adding-a-country-known-gaps) and fix it only when it is a plain bug of
country neutrality.

## 0. Before writing anything

1. Write the country's tax-law skills in [skills/tax-law/<cc>/](../../skills/tax-law/README.md) (overview first, then
   topics: form, income and rates, reliefs, source documents, identifiers, deadlines, filing channels). Mark every
   unchecked rule `[verify]`; nothing ships from a `[verify]` rule (see the Bulgarian set for the shape, and
   [skills/tax-law/README.md](../../skills/tax-law/README.md)).
2. Check the code: an ISO 3166-1 alpha-2 code; the currency (ISO 4217; XT uses XTS, the code reserved for testing); the
   languages of the pack: BCP-47 tags in `pack.yaml` `languages`, the default first. Every text of the pack is a
   `LocalText` map in those languages (CY19): the default one in every text, no undeclared one (tax-engine at start and
   `pnpm rulepacks:check`). XT declares `[qaa, en]` (`qaa`: ISO 639 local use).
3. A fictional country for tests uses an ISO user-assigned code (AA, QM to QZ, XA to XZ, ZZ) and never ships; see step 11.

## 1. The adapter module `jurisdictions/<cc>`

1. Add `"jurisdictions:<cc>"` to `settings.gradle.kts` and a `build.gradle.kts` like
   [xt's](../../jurisdictions/xt/build.gradle.kts): plugin `taxfiller.kotlin-library`, `api(project(":libs:jurisdiction"))`,
   `implementation(project(":libs:pdf"))` for the printed return, snakeyaml for the pack files. An adapter depends on
   libs only, never on a service (`verifyModuleBoundaries`).
2. Package `bg.taxfiller.jurisdictions.<cc>`; one class implements `JurisdictionModule` (public no-argument
   constructor; XT: `XtModule`): `country`, `adapterId` (`<cc>`), `version` (semantic; packs ask for `^1`), `taxYears`
   (an `IntRange`, widened per year, see adding-a-tax-year), and per year `calculator`, `formFiller`, `formPrinter`,
   `identifiers`, `detailsRules` and `filingChannels` ([libs/jurisdiction](../../libs/jurisdiction/README.md) lists
   them).
3. List the class in `src/main/resources/META-INF/services/bg.taxfiller.jurisdiction.JurisdictionModule`
   (ServiceLoader). A broken entry, overlapping years of two adapters of one country, or one adapter id for two
   countries is a `JurisdictionConfigurationException` and the service does not start.
4. Keep numbers in `parameters.yaml`, texts in `messages.yaml`, rows in `form.yaml`; the code holds only the steps that
   cannot be data (`NoNumbersInCalculatorTest` style). Money is `BigDecimal`; the currency is the pack header's.
5. The computation document keeps the shape other services read: `issues[]` with `severity`, `code`, `refs`, `text`
   (submission-service refuses a preparation with ERROR issues by that name; gap 5).
6. Tests in the module: registry discovery, calculator, estimate, filler, channels, identifier, details, printer
   (`XtModuleTest`, `XtFormPrinterTest`). `.\gradlew.bat :jurisdictions:<cc>:check`.

## 2. The rule pack `rulepacks/<CC>/<year>/`

1. Files: `pack.yaml` (country, year, version, currency, languages, deadline, `adapter: { id: <cc>, range: '^1' }`,
   `extends: null`), `questions.yaml`, `documents.yaml`, `parameters.yaml`, `messages.yaml` (including the `pdf` texts of
   the printed return and the `ui.*` wording, CY18), `form.yaml`, optional `deadlines.yaml`, `carryover.yaml` and
   `templates/<docType>/<layout>.yaml` for the scanner. Field meanings: the BG pack,
   `services/tax-engine/src/main/resources/rulepacks/BG/2026/pack.yaml`, and the contracts
   ([questions](../../contracts/questions/README.md), [documents](../../contracts/documents/README.md)).
2. Where it lives: a real country in tax-engine's resources, `src/main/resources/rulepacks/<CC>/<year>/` (the image
   then holds it); a fictional one in its own module (`jurisdictions/xt/src/main/resources/rulepacks/XT/2026`), never
   in tax-engine's resources. `pnpm rulepacks:check` refuses a fictional country among the real packs.
3. `version` in `pack.yaml` and `questions.yaml` must agree; every version change has an entry in the pack's
   `CHANGELOG.md`. Mark every unverified parameter `provisional: true`.
4. Years that follow use overlays, see adding-a-tax-year.
5. `pnpm rulepacks:check` validates the header against the folder, the version and the checksums.

## 3. tax-engine

1. `build.gradle.kts` of tax-engine: `runtimeOnly(project(":jurisdictions:<cc>"))` (a fictional country:
   `testRuntimeOnly`, nothing else). A service never compiles against an adapter; `assertDependsOnlyOnJurisdictionApi`
   fails the build when it does.
2. Configuration: `ENGINE_COUNTRIES` names the countries a deployment serves (default `BG`; add `<CC>`, a configured
   country without an adapter fails at start). `ENGINE_DEFAULT_COUNTRY` stays `BG` until the owner decides otherwise.
3. Golden cases `src/test/resources/golden/<CC>/<year>/` (expected results, run through the service by
   `GoldenCasesTest`). Changing or deleting one later needs a `CHANGELOG.md` entry (`pnpm rulepacks:golden`).
4. A country test like `XtCountryTest`: the pack loads, the interview, documents, compute, validate, missing and
   estimate answer for the new country, golden cases pass.

## 4. The pack registry: registering, publishing and opening

The registry (table `jurisdiction_pack`, database `engine`) decides which versions are served.

1. At start tax-engine registers every image pack an adapter serves that is not registered yet, with
   `ENGINE_SEED_STATUS` (`open`; set `draft` to make admins decide).
2. Release the version when it is final: `pnpm rulepacks:release <CC>/<year>` copies the yaml files to
   `history/<version>/` and writes the SHA-256 to `history/manifest.json` (the `packChecksum` of every computation).
3. Publish through the admin API `/v1/admin/packs` (permission `admin.rulepacks.publish`): publish the released
   snapshot or an uploaded zip, which registers the version as `draft`. **A second admin approves** (403
   `second_admin_required` for the requester; the database checks it too); the requester may reject. The status then
   moves `draft` to `open`, later `closed` (still served; no new case) or `retired`. `opens_at` / `closes_at` date it.
4. A pack that is not `open` or `closed` answers 409 `jurisdiction_not_open`.

## 5. Listing the country (feature flag)

`GET /v1/jurisdictions` lists open and closed packs filtered by the caller's flag `jurisdiction.<cc>_enabled`. Add the
flag to `flags/registry.yaml` (owner tax-engine, type boolean, default `false` while the country is tested, with a
`removeBy` date; `pnpm flags:check`), switch it on per caller or environment (`ENGINE_FLAGS_ENABLED` /
`ENGINE_FLAGS_DISABLED`). Without a flag the country is hidden: that is XT's state, served but never listed. The flag
only hides the country from the listing; the pack is still served, so existing cases keep working.

## 6. filing-service, BFF, client

Nothing to add for the country itself. filing-service asks the registry (`GET /v1/jurisdictions`, per caller) which
country and year a case may be started in: a missing country is the registry's default, a missing year the newest open
year of the named country; a closed or unknown year is refused. The BFF passes the same listing on and the client shows
a country choice only when more than one country is open. filing-service's own details columns are still the BG ones
(gap 9), and its deadline reminders use `FILING_COUNTRY`.

## 7. document-service: the scanner adapter

1. Package `src/docscan_<cc>` in `services/document-service` (a `ScannerAdapter`: OCR languages, text normalising,
   `parse_date`, `parse_number`, identifier validators, script check; the core never imports an adapter package, which
   `tests/test_adapters.py` and import-linter check). Model it on `docscan_bg` and the XT test adapter
   `tests/docscan_xt`.
2. Register one entry point in `pyproject.toml`: `[project.entry-points."taxfiller.scanner_adapters"]`
   `<CC> = "docscan_<cc>.adapter:<Class>"`; list the package under `packages` and `root_packages`; run `uv sync`
   (entry points are package metadata).
3. Templates are the pack's: `templates/<docType>/<layout>.yaml` with `validYears` when a layout serves several
   years (`any` for undated layouts). `DOCSCAN_PACKS` is one root (gap 8).
4. One process scans for one country: `SCAN_COUNTRY=<CC>`. The worker takes `document.scan.requested.<CC>` with the
   durable consumer `document-scan-<CC>`.
5. The country's worker image: a `worker-<cc>` stage in `services/document-service/Dockerfile` (OCR data of the country
   only, its templates, `SCAN_COUNTRY`), the name in `scripts/docker-build-all.sh`.
6. Cluster: copy `deploy/k8s/base/apps/document-service/worker-bg.yaml` to `worker-<cc>.yaml` (name, labels, image,
   `SCAN_COUNTRY`), list it in that folder's kustomization, add the code to `SCAN_COUNTRIES` in
   `scripts/k8s-gen-overlays.mjs` and run `pnpm k8s:gen` and `pnpm k8s:render` (overlays are generated, never edited;
   a unit test lists what is missing).
7. Tests: the adapter's own, plus an end-to-end test like `tests/test_xt_country.py` (a generated statement scanned
   with `SCAN_COUNTRY=<CC>` and the pack's template). No LLM and no cloud OCR; synthetic samples only.

## 8. submission-service: printing and channels

1. `runtimeOnly(project(":jurisdictions:<cc>"))` (fictional: `testRuntimeOnly`).
2. The adapter's `FormPrinter` prints the stored preparation snapshot with the texts of the pack's `messages.yaml`
   `pdf` section (footer, title, file name; every key in every language of the pack), through libs/pdf. Its
   `FilingChannelRules` decide what is offered (a refund electronic only, for XT).
3. Configuration: `SUBMISSION_COUNTRIES` (adapters to load; empty is every adapter found) and
   `SUBMISSION_DEFAULT_COUNTRY`. One country per deployment today: a preparation does not record its country (gap 4).
4. A test like `XtCountryPrintTest`: a preparation printed and its channels offered.

## 9. Kubernetes and CI

- CI is derived from the real graphs (`scripts/ci-affected.mjs`: Gradle `project()` edges): a new module needs no
  workflow edit. Cross links of the pack folder (BG pack files copied into adapter tests) are in that script.
- The cluster changes only for scanner workers (step 7); tax-engine and submission-service take the country from
  configuration (`ENGINE_COUNTRIES`, `SUBMISSION_COUNTRIES`) in their overlays (`scripts/k8s-gen-overlays.mjs`).

## 10. Checks before the country is "done"

`.\gradlew.bat :jurisdictions:<cc>:check :services:tax-engine:check :services:submission-service:check`, in
`services/document-service` `uv run pytest`, `pnpm rulepacks:check`, `pnpm rulepacks:golden`, `pnpm flags:check`,
`pnpm docs:check` (link the module's README and SKILL.md from [docs/README.md](../README.md)), `pnpm lint`.
Add the row to the table of [jurisdictions/README.md](../../jurisdictions/README.md).

## 11. A test-only country

XT is the template. Differences: the pack lives in the adapter module, services add the module as `testRuntimeOnly`,
no flag, `verifyModuleBoundaries` and `verifyNoTestOnlyModules` keep it out of every image, `pnpm rulepacks:release`
refuses it, its `history/` stays empty.

## Known gaps

The open gaps found by building XT (Bulgarian core wording, closed set of document field types,
one country per submission deployment, the adapter's document shape, the estimate body, the engine serving every pack of
its image, the worker image as build configuration, filing/BFF/client not exercised) are numbered in
[jurisdictions/README.md](../../jurisdictions/README.md#adding-a-country-known-gaps). Read them before a real second
country.

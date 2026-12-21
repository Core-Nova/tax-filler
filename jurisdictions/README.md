# jurisdictions

Country adapters (CY04): one Gradle module per country, `jurisdictions/<cc>` with the package
`bg.taxfiller.jurisdictions.<cc>`, implementing the interfaces of [libs/jurisdiction](../libs/jurisdiction/README.md)
for the tax years whose packs exist. Design: "Countries, years and accounts" in the design document, section
"Architecture: core and adapters".

| Module             | Country                       | Years      | Adapter (`pack.yaml` `adapter:`) |
| ------------------ | ----------------------------- | ---------- | -------------------------------- |
| [bg](bg/README.md) | Bulgaria                      | 2025, 2026 | `bg` 1.0.0 (packs ask for `^1`)  |
| [xt](xt/README.md) | XT, fictional, **tests only** | 2026       | `xt` 1.0.0 (packs ask for `^1`)  |

Rules:

- An adapter depends on libs only, never on a service (`verifyModuleBoundaries`).
- A service never compiles against an adapter: it adds it as `runtimeOnly(project(":jurisdictions:<cc>"))` and reaches it
  through `JurisdictionRegistry` (ServiceLoader). `verifyModuleBoundaries` of every service refuses an adapter in any other
  configuration, and `assertDependsOnlyOnJurisdictionApi` (libs/testing) refuses any use of an adapter package.
- Tax-year law lives here or in the pack, never in a service. Numbers, texts and form rows are pack data; the adapter
  holds the steps that cannot be data.
- A fictional test country (an ISO 3166-1 user-assigned code: AA, QM to QZ, XA to XZ, ZZ; XT today) is for tests only.
  A service adds it as `testRuntimeOnly` and nothing else: `verifyModuleBoundaries` refuses it in any other configuration
  of any module, and `verifyNoTestOnlyModules` (in `check` and `bootJar` of every service) fails when a service's runtime
  class path holds it. Its pack lives in its own module (`src/main/resources/rulepacks/<CC>/<year>`), never in
  tax-engine's resources; `pnpm rulepacks:check` checks it and refuses a fictional country among the real packs.

Health data (V35): a pack marks its own special-category questions and details fields (`dataCategory: health`, with
`noneValues` on a question; format in the [questions contract](../contracts/questions/README.md#health-data-marks-v35)).
filing-service and the client read the marks, so a new country with disability reliefs marks them in its pack and adds no
code. XT has no such question and marks nothing.

Step-by-step guides: [adding a country](../docs/engineering/adding-a-country.md) and
[adding a tax year](../docs/engineering/adding-a-tax-year.md) (CY22).

## Adding a country: what it takes (CY21)

XT ([xt](xt/README.md)) is added the way a real country would be, and each service serves it with no change to its
code, only configuration:

| Part                          | What a country adds                                                                                                          | XT                                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Pack `rulepacks/<CC>/<year>/` | `pack.yaml`, `questions.yaml`, `documents.yaml`, `parameters.yaml`, `messages.yaml` (`pdf` texts), `form.yaml`, `templates/` | in `xt/src/main/resources/rulepacks/XT/2026`                                                    |
| Adapter module                | `jurisdictions/<cc>` implementing `JurisdictionModule` (calculator, filler, printer, identifiers, details, channels)         | `XtModule`, a flat 10% tax on wages                                                             |
| tax-engine                    | `runtimeOnly` of the module, `ENGINE_COUNTRIES`; golden cases `golden/<CC>/<year>`                                           | `XtCountryTest`: pack, interview, documents, compute, validate, missing, estimate, golden cases |
| submission-service            | `runtimeOnly` of the module, `SUBMISSION_COUNTRIES` / `SUBMISSION_DEFAULT_COUNTRY`                                           | `XtCountryPrintTest`: the PDF and the filing channels                                           |
| document-service              | a `docscan_<cc>` package with one entry point, `SCAN_COUNTRY`, the pack's templates                                          | `tests/docscan_xt`, `tests/test_xt_country.py`: a generated statement scanned end to end        |
| Listing                       | the flag `jurisdiction.<cc>_enabled` in `flags/registry.yaml` (without it `GET /v1/jurisdictions` hides it)                  | no flag: XT is served but never listed                                                          |

## Adding a country: known gaps

Found by building XT (CY21). Two were bugs of country neutrality and were fixed with a generic change:

- tax-engine found packs only in the first class path root holding `rulepacks/` (`classpath:`), so a pack shipped in
  another jar was never seen; `RulePacks.keys` now searches every root (`classpath*:`). Fixed.
- document-service's core money pattern grouped thousands by spaces only, so `89,014.41` (English) or `1.234,56`
  (German) were read as `89.01` and `1.23`; it now accepts a comma or a dot between groups too (`extract.MONEY_RE`). Fixed.

The others need a change of a service or a contract before a real second country, and are left as they are:

1. ~~**Texts are `{ bg, en }`, not language maps.**~~ Fixed by CY19: every text of packs, adapters and contracts is a
   `LocalText` (BCP-47 tag → text) in the pack's declared languages, the default in each (tax-engine at start,
   `pnpm rulepacks:check`); XT declares `[qaa, en]` and its texts reach the API in `qaa` (`XtCountryTest`). Left: the BG
   adapter's printed form is bilingual by design (Bulgarian and English side by side, `print/`), and the client's own
   screens have two languages, so a text in a third one is shown in English (the fallback rule).
2. **Core wording in Bulgarian and English only.** tax-engine's `/missing` puts "Няма отговор на въпроса: …" /
   "No answer to the question: …" and "Липсва документ: …" / "A document is missing: …" before the pack's text, per
   language of the text; a language without such wording gets the English one (`ComputationService`). The wording
   belongs in the pack's messages. filing-service's own missing details (name, personal number, address, IBAN) are
   `bg` and `en` texts of its own as well (gap 9).
3. **Document field types are Bulgarian.** `documents.yaml` field types are a closed set with `egn` and `eik`
   (`DocumentRules.FIELD_TYPES`); there is no `personal_id` or `company_id`, so a country cannot type an identifier
   field of its own documents (XT's wage statement types its employee number only in the scanner template, where the
   adapter adds `xtin`). The design renames them (CY10/CY11).
4. **One country per submission-service deployment.** A preparation does not record its country; every print and channel
   offer uses `SUBMISSION_DEFAULT_COUNTRY`. Planned (preparations gain country and pack version).
5. **The adapter's document shape is a silent contract.** submission-service refuses a preparation with ERROR issues by
   reading `issues[].severity` from the adapter's own computation document; an adapter that names it otherwise would let
   errors through. XT keeps the BG shape (`issues` with `severity`, `code`, `refs`, `text`).
6. **The estimate body is fixed.** `POST /v1/estimate` takes the BG-shaped amounts (`employmentTaxable`, `freelanceGross`,
   `rentGross`, `children`, …) and needs the parameter `estimate.band_percent`; a country with other inputs needs a
   contract change. XT maps `employmentTaxable` and `employmentTaxWithheld`.
7. **tax-engine serves the interview of every pack in its image**, whatever `ENGINE_COUNTRIES` says: `/questions`,
   `/interview/*` and `/documents/*` of a country without an adapter in this deployment answer 200 (only the calls that
   need the adapter answer 404 `year_not_supported`, and the serving gate skips them). Harmless while the image holds
   only served packs; a per-country engine deployment (design, "How they are deployed") needs the gate to refuse them.
8. **A country's worker image is build configuration.** document-service's Dockerfile has one `worker-<cc>` stage per
   country (OCR data, templates, `SCAN_COUNTRY`), and the cluster one Deployment per country (CY14): new stages, not new
   code. `DOCSCAN_PACKS` is a single root.
9. **filing-service, the BFF and the client were not exercised** with XT end to end (outside CY21). Since CY10 filing
   stores the personal data as one sealed document described by the pack's `details.yaml`, and since CY11 it checks them
   with the case's adapter (`DetailsRules`, identifier validators; `CountryRulesTest` covers XT's), but its details API
   and model are still the Bulgarian shape (`egn`, children of forms 2005/2006, the derived `children.count`), and the
   client's details screen is still the Bulgarian one (not rendered from `details.yaml`). XT has no `details.yaml` yet.

## Year inheritance (CY08)

A later year of a country can be authored as an overlay on an earlier one (`extends: <CC>/<year>` in
`rulepacks/<CC>/<year>/overlay/pack.yaml`; `pnpm rulepacks:flatten` writes the flat bundle the services read; rules in
[tax-engine's README](../services/tax-engine/README.md#year-inheritance-and-carry-over-cy08)). The test pack XT/2027
(tax-engine's test resources) extends XT/2026 and carries a `carryover.yaml`. Left as they are:

- The XT adapter still serves 2026 only, so XT/2027 is loaded and checked at start but not registered or served over
  HTTP; the engine tests read it directly. A real new year needs its adapter's `taxYears` widened as well.
- Scanner templates are inherited as they are; nothing checks their `validYears` against the pack's year (XT/2027 repeats
  its one template to add 2027). A check in `rulepacks:check` or document-service would catch a forgotten one.

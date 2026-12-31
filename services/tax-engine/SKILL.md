---
name: svc-tax-engine
description: Contract and rules for the stateless tax engine — per-year rule packs, form models, interview logic and computation. Use when encoding a tax rule, adding a tax year, or debugging a wrong result.
---

# tax-engine

**Stack:** Kotlin, stateless HTTP service (also consumable as a library in
tests). Computations store nothing. Rule packs are versioned artifacts bundled in the image; the pack registry (CY07,
PostgreSQL database `engine`, bundles in S3) says which versions are served (section "Pack registry").

**Property tests (TP07):** `DeadlinePropertyTest` (kotest-property, fixed seed): a due date is after its period end unless the rule says `duringPeriod`, offsets repeat every year, and an effective date is a working day on or after the statutory one.

**Builds alone:** `.\gradlew.bat :services:tax-engine:check`; it depends on `libs/*` and, at run time only, on the country adapters `jurisdictions/*` (CY04); never on another service, and CI runs it only when it or a lib it uses changes (also on `contracts/` changes, for its contract test).

## Responsibilities

Given a case's answers and items, for a tax year:

- `interview/next` — which questions are still needed, in what order. Questions and blocks may carry an optional `guide` line (a LocalText); the step has `blockStart`; `at` is honoured only for answered or current questions. The rule pack may list `outcomes` (QX09): end screens such as "you do not need to file". Evaluated only when no question is shown; a `needsReturn: true` outcome wins, then file order; `step.outcome` is null when none holds. Unknown keys in an outcome's `when` fail at load. Every outcome has a `reason` (`noReturn`, `notCovered`, `handoff`; closed set checked at load, and it must fit `needsReturn`), and the step carries `outcomeQuestion`, the last answered question the outcome's `when` reads (J20).
- `appendices` — which appendices the return must contain.
- `compute` — every form row, tax due or refundable, reliefs allowed vs claimed.
- `validate` — errors (cannot file) and warnings (probably wrong).
- `explain` — every computation carries its `steps`: inputs, article and provenance of each value.
- `carryover` — prefill suggestions for a new year from last year's answers, by the pack's `carryover.yaml` (CY08;
  [README](README.md#year-inheritance-and-carry-over-cy08)); stateless, values never logged; not called by filing yet.

Pure function: same input and rule-pack version → same output, forever.

## Code layout (W10)

`bg.taxfiller.engine` holds only `EngineApplication`; everything else sits in a layer of
[code guideline 1](../../docs/engineering/code-guidelines.md#1-layered-architecture) or in the domain module `rules/`.

```
controller/   HTTP only: InterviewController, DocumentsController, ComputationController, EstimateController,
              PackController (header), PackUiController, PackDetailsController, DeadlineController, ObligationController, PaymentController, CarryOverController,
              JurisdictionController, PackAdminController, LegacyYearController (deprecated /v1/{year} alias),
              PackServingGate (interceptor). Each resolves the path with RulePacks.key and calls one service method.
service/      InterviewService, DocumentService, PackHeaderService (header and ui), ComputationService,
              EstimateService, DeadlineService, ObligationService (ProfileAnswerReader), PaymentService, CarryOverService, PackDetailsService, JurisdictionService,
              PackPublishService
repository/   pack registry (PackRegistryRepository, JdbcPackRegistryRepository)
dto/          request and response shapes of contracts/openapi/tax-engine.yaml
model/        domain types (computation input, registry, EngineAccess reasons)
mapper/       NeutralMapper, RegistryMapper, DeadlineMapper, ObligationMapper, AmountHints
client/       BundleStore (S3)
event/        registry start-up and audit outbox
config/       wiring (jurisdiction registry, flags, JSON, registry, outbox, authz)
rules/        domain module, used by services: RulePacks (loading, caches, start-up validation), PackPaths,
              PackHeaders, PackChecksum, PackVersions, PackLanguages, PackUi, PackBundles, ClasspathPack, Adapters
              (the calculator of a jurisdiction), the interview engine (Questions: RulePack and Conditions;
              Interview; Documents), LocalTextJson, DeadlinePack (DeadlineModel, DeadlineChecks), DeadlineCalendar, HolidayCalendar,
              ObligationPack (ObligationModel, ObligationChecks, ObligationEvaluator, ObligationDates), CarryOverMap, PaymentPack, PackYaml,
              PlainText; rules/vat (TX10), rules/payroll (TX11), rules/corporate (TX13), rules/advancetax (TX23), and what the
              last two share: RuleBook (checks and notes of a pack file) and DueDates (dates of a deadline rule)
```

`ArchitectureTest` enforces the layer rules (libs/testing), that the root package holds only the application class and
that `rules/` depends on no layer package. The interview step, required documents and document fields of `rules/` are
served as they are: their JSON is the contract shape.

## Rule pack layout

```
rulepacks/BG/2026/     # rulepacks/<country>/<year>/ (CY02): ISO 3166-1 alpha-2 country, tax year
  pack.yaml            # header: country, year, version, currency, languages, filing deadline, adapter {id, range},
                       # extends; version and currency must equal questions.yaml (checked at start and by rulepacks:check);
                       # languages are BCP-47 tags, the default first: every text of the pack (a LocalText map, CY19) has
                       # the default and no undeclared language (PackLanguages at start, rulepacks:check before a commit)
  overlay/             # CY08, only in a pack that extends another: what it changes (its own pack.yaml); every other file
                       # of the folder is then GENERATED by pnpm rulepacks:flatten (the flat bundle); not part of the pack
  carryover.yaml       # optional (CY08): last year's answer keys -> this year's, for prefilling; never inherited
  questions.yaml       # question keys, types, conditions for asking, outcomes (the version id lives here); V35: an optional
                       # `dataCategory: health` marks an answer as special-category health data and `noneValues` the
                       # answers that say "none" (option values, or numbers), checked at load and served with the question
  documents.yaml       # which documents, field meaning; AF58: optional portal fields per type (why, where, availableFrom,
                       # portalKind), see "API"
  payment.yaml         # optional (AF60): how the year's return tax is paid (payee, IBAN, payment code, due deadline,
                       # discount parameters, refund text), every value verify in 2026; see "API"
  vat.yaml             # optional (TX10): VAT of a month, with vat-ledgers, vat-return, vat-files, vat-findings and
                       # vat-postings.yaml beside it; see "VAT of a month"
  payroll.yaml         # optional (TX11): payroll of a month, with payroll-tables, payroll-codes, payroll-calendar,
                       # payroll-declarations and payroll-findings.yaml beside it; see "Payroll of a month"
  corporate.yaml       # optional (TX13): company tax, with corporate-adjustments, -assets, -advances, -expense-tax, -withholding,
                       # -size and -findings.yaml beside it; see "Company tax of a year"
  advance-tax.yaml     # optional (TX23): a person's quarterly advance tax; see "Advance tax of a person"
  parameters.yaml      # every number: rates, expense %, relief amounts and caps, discount; each with
                       # its article and `provisional` (= verify); reliefs order; appendix numbers; dated numbers (`validFrom`/`validTo`)
  messages.yaml        # texts (LocalText, the pack's languages) of issues, missing details and steps
  details.yaml         # the person's details: fields, neutral types, identifier kinds, sealed (CY10); V35: an optional
                       # `dataCategory: health` on a field (none values follow from its type), served by GET .../details
  history/             # older versions of questions.yaml (QX04: <version>.yaml); released packs (PV17: <version>/ with all
                       # five files, and manifest.json with one checksum per version)
  CHANGELOG.md         # one entry per released version and per change of a golden result (PV17)
  form.yaml            # form 2001 (parts I-V as on the official form) and appendices as rows: code, label, `from` path into the computation, `formRow`, `round` (H21)
  deadlines.yaml       # optional (AX11): filing deadlines of a firm's clients (`deadlines`), which catalogue services of which
                       # entity kinds bring them (`obligations`), fine ranges (`penalties`); TX02: conditions on `facts`,
                       # terms from an event (`events`), fines by date (`amounts`); `verify: false` = the act was read
  holidays.yaml        # TX02: days off (fixed, from Orthodox Easter, declared) and the rule for a holiday on a weekend
  obligations.yaml     # optional (TX03): what one person files, pays and registers: the short profile, the obligations with
                       # their reasons, dates, documents and support, hints, amounts; format in the head of the file
  templates/           # CY13: document-service's scanner templates, <doc_type>/<layout>.yaml, each with `validYears`
                       # (years, or `any`);
                       # tax-engine does not read them, but they are pack files (checksum, release); format in
                       # services/document-service/SKILL.md
src/test/resources/golden/BG/2026/*.yaml   # worked cases, status: engineering until an accountant signs
```

**Keys (CY02, CY04).** Every loader, the checksum, the caches of `RulePacks` and the start-up validation take a
`JurisdictionKey` of libs/jurisdiction (country, year; `PackPaths` gives its folder `rulepacks/<country>/<year>/`). The API
names both (`/v1/{country}/{year}/...`, CY05; `RulePacks.key` checks the country). At start every
`rulepacks/*/*/questions.yaml` of every class path root (`classpath*:`, CY21: a pack in another jar, such as the test
country's, is found too) is loaded with its `pack.yaml`, read by `PackHeaders` into libs/jurisdiction's `PackHeader`
(the one header type; `extends` is checked but not kept: CY08 resolves it at build time into the flat bundle the
runtime reads, see [README](README.md#year-inheritance-and-carry-over-cy08)): a folder without a header, or a header whose country, year,
version or currency disagrees, stops the service. The adapter range is `^N[.N[.N]]` or an exact version.

**Checksum (H02).** `PackChecksum.of(key)` is the SHA-256 (hex) over the pack's own files under `rulepacks/<country>/<year>/`,
subfolders included (`templates/...`, CY13; the name is the path inside the pack), PV17: not `history/`, not `CHANGELOG.md`;
name and bytes, in name order. `RulePacks` computes it once per pack, logs it at start
(`rule pack BG/2026 version ... checksum ...`) and returns it as `packChecksum` next to `packVersion` in the
questions, interview step and computation responses. A changed pack changes the checksum, so a stored result can be
tied to the exact pack bytes that produced it.

Design of the computation: [contracts/computation/README.md](../../contracts/computation/README.md).

Read the tax-law skills before writing rules: `skills/tax-law/bg/*`.

## Pack versions (QX04)

A tax year can have several pack versions. The current one is `rulepacks/<country>/<year>/questions.yaml`;
older ones that cases may have started on are kept in `rulepacks/<country>/<year>/history/<version>.yaml`
(same shape). Policy:

- A case keeps working against the **latest** pack of its tax year. The engine always evaluates
  with the latest and returns its `packVersion`; filing-service stores that version on the case
  (`rule_pack_version`) whenever it changes. The stored version is information, not a pin.
- Every question has a stable `key`. **Rewording** (text, help, option labels) keeps the key, so
  stored answers stay valid. A **new** question gets a new key and is asked when next applicable.
  A **removed** key's stored answer is kept in storage and ignored (not listed in `obsolete`,
  which means "an earlier answer made it not apply" and makes filing-service mark it obsolete, PV17).
- A **change of answer type** for a key is a pack-authoring error: change of type means a new key.
  `PackVersions.validate` checks every version of a year at startup and in tests; it fails the
  service start when two versions declare one key with different `type`.
- Stored computations keep the version that produced them (rule 4 below is unchanged).

**Released versions (PV17).** `pnpm rulepacks:release` snapshots the current pack to `history/<version>/` and records its
checksum in `history/manifest.json`; the checksum equals `packChecksum`, so a stored computation (filing-service
`computation.rule_pack_checksum`) or preparation (submission-service `preparation.rule_pack_checksum`) points at its
exact pack. `pnpm rulepacks:check` keeps released versions frozen and refuses a current version that is already released
with other content; `pnpm rulepacks:golden` demands a `CHANGELOG.md` entry whenever a golden case is changed or
deleted. Rules and commands: [README](README.md#released-versions-pv17). Answers that stop applying are kept by
filing-service, marked obsolete (see its SKILL.md).

## Pack registry (CY07)

Table `jurisdiction_pack` (Flyway `V1__pack_registry.sql`): one row per pack version of a country and year, with
`checksum`, `status` (`draft`, `open`, `closed`, `retired`), `opens_at` / `closes_at`, `source` (`image`: built into
this image, bundle key `classpath:rulepacks/<cc>/<year>`; `bundle`: in the object store), `bundle_key`, who asked for
the publication and who approved it. `pack_change` holds requested changes (`publish` = draft to open, or `status`),
at most one pending per pack. Code: `model/PackRegistry.kt`, `repository/JdbcPackRegistryRepository`,
`service/JurisdictionService` (registration at start, serving gate, listing), `service/PackPublishService` (admin
work), `controller/PackServingGate`, `controller/JurisdictionController`, `controller/PackAdminController`,
`PackBundles` (zip, checksum, released snapshots), `client/S3BundleStore`, `config/RegistryConfig`, `FlagConfig`,
`OutboxConfig`.

- **Registration at start.** Every image pack an adapter serves is registered when its version is not registered yet,
  with `ENGINE_SEED_STATUS` (default `open`), so an empty registry serves exactly what the image holds. A registered
  version keeps the status admins gave it (a retired version stays retired after a restart).
- **Monthly packs (TX26, BG/2027).** `scope: monthly` in `pack.yaml` (`PackScope`, `RulePacks.monthlyOnly`): only the rules of
  the months of a year whose return is not written: deadlines, holidays, VAT, payroll. No `questions.yaml`, documents, form, texts
  or adapter for the year. Always registered as `draft` whatever the seed status, only `retired` can be asked for (`open` is 409
  `pack_status_transition_invalid`), never listed. `/vat/...` and `/payroll/...` answer like `/deadlines`; every other path is
  409 `jurisdiction_not_open`. Numbers of people and companies are checked with the country's newest adapter
  (`JurisdictionRegistry.identifierValidators(country, kind)`). How to write one: docs/engineering/adding-a-tax-year.md.
- **Serving.** Every path that names a year (`/v1/{country}/{year}/...` and the deprecated `/v1/{year}/...`) is
  served only while the image's version of that year is `open` or `closed` (and an open one has reached `opens_at`;
  past `closes_at` it counts as closed): otherwise 409 `jurisdiction_not_open`. Closed years stay served so existing
  cases can be recomputed and reprinted; refusing new cases in a closed year is filing-service's job (CY09, with
  `GET /v1/jurisdictions`). `.../deadlines` is calendar data for firms and is not gated. The status is cached 15 s per
  instance; an approval clears this instance's cache at once.
- **`GET /v1/jurisdictions`** (`@NoPermission`, rule pack data): open and closed packs, filtered by the caller's
  country flag `jurisdiction.<cc>_enabled` (flags/registry.yaml; a country without a flag is hidden; BG defaults on),
  with currency, languages, deadline and dates; `default` = newest open year of `ENGINE_DEFAULT_COUNTRY`. The flag only
  hides from the listing; the pack itself is still served.
- **Admin (`/v1/admin/packs`, `@Requires("admin.rulepacks.publish")`).** List the registry (with released snapshots
  of the image packs that have a `pack.yaml` and are not registered); publish a released snapshot (`releases`: its
  checksum must equal `history/manifest.json`) or an uploaded zip (`uploads`: base64, at most 768 KiB, pack files at
  the root, header and questions must agree, an adapter must serve the jurisdiction); ask for a status change; approve
  or reject. Publishing stores the bundle under `<cc>/<year>/<version>/<checksum>.zip` (never overwritten), registers
  the version as `draft` and opens a pending `publish` change. Four eyes: the approver must differ from the requester
  (403 `second_admin_required`; the database checks it too); the requester may reject (withdraw). Transitions: draft to
  open or retired, open to closed or retired, closed to open or retired; retired is final. Every call is an access
  decision record (`audit.decision.v1`) through the outbox (`outbox_event`, relayed to the AUDIT stream).
- **Not yet.** The engine serves only the image's version of each year; registered bundles of other versions are
  kept for pinned cases (CY09), which will load them. Bundles are always flat (CY08): a pack that extends another is
  published as its generated flat bundle, and `overlay/` files in an uploaded zip are ignored like `history/`.

## Rules for writing rules

1. Every parameter and rule carries a legal citation; `explain` surfaces it.
2. `BigDecimal` everywhere; rounding only where the form instructions round, with
   the mode they state.
3. No reference to wall-clock time. "Today" is an input.
4. A rule pack is immutable once its season opens. Fixes ship as a new pack
   version; stored computations keep the version that produced them.
5. Parameters that change mid-year are date-ranged (see the 2026 insurable income).
6. Currency is declared by the pack (`currency` in `questions.yaml`, read by the calculator from `parameters.yaml`;
   both must agree). Rules never convert between BGN and EUR except where the law itself requires it (e.g. foreign income).
7. Unknown or contradictory input yields a validation result, never an exception
   and never a silently assumed value.

## API

All calls are internal (bearer JWT, no ownership to check: every call carries what it needs), except `POST /v1/estimate`.
**PV06:** every endpoint declares `@NoPermission` (reasons in `model/EngineAccess`): tax-engine stores and reads no user
data, and the case is authorized in filing-service, which calls with the caller's token; a permission here would have no
record to decide on and would refuse narrower grants filing allows. `ArchitectureTest` fails for an endpoint that declares
neither. The decider bean is wired (`config/AuthzConfig`) for a future `admin.rulepacks.publish` endpoint.

**Jurisdiction paths (CY05).** Every pack call names the country and the year: `/v1/{country}/{year}/...` (ISO 3166-1
alpha-2, lower case accepted). A country without any pack is 404 `jurisdiction_not_supported`; a known country in a year
without a pack stays 404 `tax_year_not_supported`. The year-only paths below (`/v1/{taxYear}/...`) are served by
`controller/LegacyYearController` as a **deprecated alias of `/v1/BG/{taxYear}/...`**: same answers, plus `Deprecation`
(since 2026-12-17) and `Sunset` (2027-03-17) headers from libs/web `@DeprecatedEndpoint`; nothing in the repository calls
them any more, and the class goes after the sunset. `GET /v1/{country}/{year}/ui` returns the `ui` section of `messages.yaml` (CY18: the words of the screens that name the
country, `{messages: {bg: {key: text}, en: {...}}}`, empty when the pack has none; `PackUi`, read country-neutrally, so the BG
adapter's `Messages2026` only tolerates the section). `GET /v1/{country}/{year}/details` returns the pack's details schema (CY10, `details.yaml`:
`schemaVersion` and the fields with neutral types, identifier kinds, choices, limits and `sealed`; `service/PackDetailsService`
parses it with libs/jurisdiction `DetailsSchema`, once per pack checksum; 404 `details_not_defined` for a pack without the file;
BG/2026 since 2026.0.19, BG/2025 since 2025.1.1 (CY11); test `PackDetailsTest`). `GET /v1/{country}/{year}/pack` returns the pack header (`country`,
`taxYear`, `packVersion`, `packChecksum`, `currency`, `languages`, `filingDeadline`); filing-service reads a new case's
currency there (CY06). `POST /v1/estimate` takes an optional `country` (default BG).

- `POST /v1/{taxYear}/interview/next`, `POST /v1/{taxYear}/interview/validate`
- `POST /v1/{taxYear}/compute` body `CaseInput` -> `Computation` (incomes, reliefs, tax, `steps` = the
  explanation, `issues`, `verify`; money as strings with 2 decimals, currency from the pack)
- `POST /v1/{taxYear}/validate` body `CaseInput` -> `{ currency, issues }`
- `POST /v1/{taxYear}/missing` body `CaseInput` -> `{ currency, missing }`, each entry a QUESTION
  (unanswered), a DOCUMENT (required and not there) or a DETAIL (a value the questionnaire does not
  collect, or a field missing in an item), with a LocalText reason and refs
- `GET /v1/{taxYear}/questions` (the whole pack, with `packChecksum`), `POST /v1/{taxYear}/documents/required`,
  `GET /v1/{taxYear}/documents/fields/{docType}`. There is no form-model endpoint: the form is served as `formRows` of
  `compute`; `form.yaml` is read and checked at start by the adapter (jurisdictions/bg `FormModel`).
- Penalties (AF42): a deadline names a `penalties` entry when a fine is known ( `interest` is the optional
  late-payment interest basis, ДОПК чл. 175, no rate). Amounts and their dates are the skills' (TX02); one that is not known is empty, never invented. Packs 2026.0.23 and 2025.1.4.
- `GET /v1/{taxYear}/deadlines` (AX11, `@NoPermission` rule pack data; read by work-service's deadline generation with
  the caller's token; the country route `GET /v1/{country}/{year}/deadlines` is also `@ServiceCall(scope = deadlines:read,
people = true)`, P06: filing-service's reminder job reads it with its own machine token, `aud` tax-engine) -> `{ taxYear, currency, packVersion, packChecksum, nonWorkingDaysApplied, deadlines, obligations,
penalties }`. `deadlines` are the rules of `deadlines.yaml` expanded by `rules/DeadlineCalendar` into one per period
  of the tax year (`2026-03`, `2026-Q1`, `2026`), each `{ ruleKey, title, serviceKeys, entityKinds, period, due,
legalRef, penalty, verify }`; `serviceKeys` and `entityKinds` come from the `obligations` that name the rule.
  **Dates (TX02).** A rule's `due` is `{ monthsAfterPeriod, day }` (a day or `last` of the month that many months after the
  period's last month; `from: year_end` counts from the end of the year), or fixed `dates`; `quarters` and `months` narrow
  the periods; `duringPeriod: true` is needed for a date inside its own period. `due` stays the statutory date
  (`nonWorkingDaysApplied` is false); `effectiveDue` is the working day it ends on (ДОПК чл. 22, ал. 7, `HolidayCalendar`
  from `holidays.yaml`), equal to `due` for a rule with `moves: false` (OSS). `once`, `optional` and `conditions` (facts of
  the entity from the closed list `facts`: `is`, `in`, `above`, `upTo`) tell a reader what it cannot assume: work-service
  answers such a rule as conditional and creates no record. `events` are terms from an event the firm enters;
  `GET .../deadlines/events/{ruleKey}?date=` counts one (calendar days, working days or months; `before` counts back;
  400 `validation_failed` for a date that is missing, unreadable or over five years away).
  **Fines.** `penalties[].amounts` holds ranges by day of the breach, entity kind and payer; the top-level `min`, `max`,
  `repeatMax` are the entity's on 31 December of the tax year, else the first later one. Not given by the skills = null.
  `rules/DeadlineChecks` checks the file at start: periods, dates, keys, facts, entity kinds, every rule in an
  obligation, fines non-negative with 2 places and in order. A pack without the file answers 404 `deadlines_not_defined`
  (work-service: no deadlines). Dates of tax year 2027 need a BG/2027 pack.
  **Corrections (PV20)**: the response also has `corrections`, one per `corrections` entry of `deadlines.yaml`:
  `{ returnRule, period, filingDeadline, correctionLimit, legalRef, verify }` (`DeadlineCalendar.correctionWindows`).
  2026: `annual_personal_return`, corrected once until 30 September of Y+1 (ЗДДФЛ чл. 53, ал. 2; after it ДОПК
  чл. 103-104), `verify: true` `[verify deadline]`. `DeadlinePack` checks: a known yearly deadline, a legal reference,
  a limit after the deadline. Read by filing-service for the correction phase (informational, never refuses).
- **A person's obligations (TX03)**, flag `portal.obligations` (off: 404 `not_found`), country paths only, `@NoPermission`.
  `GET /v1/{country}/{year}/obligation-questions` -> the short profile in plain words: `{ key, type (yes_no, choice,
multi_choice, date), text, help, options, askWhen, optional, amounts }`. `POST /v1/{country}/{year}/obligations` body
  `{ asOf, answers }` -> `{ annualReturn { status: required | undecided | not_found, text }, obligations, undecided, hints }`;
  each obligation has what to do, `reasons`, `dates` and `next` (statutory and effective), `needsDate`, documents, amounts,
  (`certain: false` while an open question decides one; those the answers rule out are left out),
  the fine for missing the next date (`PenaltyRange.amountOn`: the day after it, for a sole trader or a person) and
  `support`. All rules are in `obligations.yaml`; `ObligationEvaluator` applies them in three values, so an answer that is
  missing makes an obligation `undecided` and never absent. **No answer says that no return is needed**: `not_found` says
  no reason was found. Answers are not stored, logged or repeated in an error (400 `validation_failed` names the question).
  A pack without the file is 404 `obligations_not_defined`. Tests: `ObligationProfilesTest` (every profile of section 1 of
  the skill `filing-obligations-by-person`, table `src/test/resources/obligations/BG/2026/profiles.yaml`),
  `ObligationDatesTest`, `ObligationEvaluatorTest`, `ObligationApiTest`. Not read by the BFF or the client yet.
- `POST /v1/estimate` - anonymous quick estimate (H23): **the only call without a token** (listed in
  `taxfiller.security.public-paths` in `application.yml`; the BFF rate-limits it). Body `{ taxYear, employmentTaxable?,
employmentTaxWithheld?, freelanceGross?, rentGross?, rentTaxPaid?, children?, otherReliefs? }`, answer
  `{ currency, result, low, high, verify }`; low and high are `result` minus and plus `estimate.band_percent` of the tax
  due. No case, nothing stored or logged, errors never echo an amount. See the "Quick estimate" section of the contract.

A year with no rule pack answers 404 `tax_year_not_supported`; a pack without a calculator answers 404 `year_not_supported`. `CaseInput` is `{ packVersion, answers, items,
details }`; `details` carries what the questionnaire does not ask for: `children.count`,
`children.disabled_count`, `relief.voluntary_pension`, `relief.voluntary_insurance`, `relief.donations.low|mid|high`,
`relief.mortgage.interest`, `relief.mortgage.principal`, `relief.pension_service`, `relief.home_repair`,
`advance.freelance` (amounts as strings), `selfinsured.months` (comma list of insured months, optional). Only answers that still apply are used (a changed answer retires
what hung on it). Provenance refs: `answer:<key>`, `item:<id>`, `income:<id>`, `detail:<key>`.

**Portal fields of a document type (AF58, BG/2026 since 2026.1.0).** `documents.yaml` may give a type `why` and `where`
(LocalText), `availableFrom` (the due shape of `deadlines.yaml`, `{ monthsAfterPeriod, day }`, counted from the end of the
tax year) and `portalKind` (`id`, `certificate`, `contract`, `statement`, `relief`, `other`). All optional and additive
(the documents contract keeps `schemaVersion` 1). Checked at load: a known kind, a due shape that makes a real date in the
pack's year (`DeadlinePack.checkDue`, `DeadlineCalendar.afterYearEnd`), texts in the pack's languages and plain
(`rules/PlainText`: no placeholder such as `{name}` or `%s`, no amount such as a number with a currency or money with two
decimals, as for notice texts). `POST .../documents/required` (also `@ServiceCall(scope = documents:rules, people =
true)`, AF58: filing-service's own machine token when work-service reads a firm's client's required documents from
filing; service call `filing-document-rules`) answers them resolved: `availableFrom` as a date (absent:
available at once), `portalKind` always (absent in the pack: `other`), `why` and `where` when the pack has them. The
missing-documents count of `/missing` and `/compute` does not resolve the date. Every place and date in BG/2026 is `[verify]`
in the pack's comments. Tests: `DocumentsTest`, `unit/PortalPackUnitTest`, `XtCountryTest` (XT: `last` as the day).

**Payment details (AF60).** `GET /v1/{country}/{year}/payment` (`@NoPermission` rule pack data; a person's or a
delegate's token, a machine token is refused because no service hop names the route) answers `payment.yaml` of the pack
as `{ taxYear, currency, packVersion, annualReturn: { payee, iban, paymentCode, due, discount, refundText, verify } }`.
`due` is the date of the yearly deadline the file names in `deadlines.yaml` (`due: { deadline: annual_personal_return }`,
statutory, not moved off weekends); `discount` is null or `{ rate, cap, until, condition, verify }`, its `rate` and `cap`
named as `parameters.yaml` keys and read through the country adapter (`TaxCalculator.parameter`; `Adapters` checks at
start that they have values), `until` the due shape counted from the end of the year; `verify` is true when the file
says so or a parameter is provisional. The file is checked at load (`rules/PaymentPack`): IBAN shape, payment code,
a known yearly deadline, a real discount date, plain texts in the pack's languages; a pack with it needs `deadlines.yaml`.
No amount to pay is computed here (that is the case's computation). A pack without the file answers 404
`payment_not_defined` (BG/2025, XT); only BG/2026 has one, with a placeholder IBAN and every value `[verify]`. Behind
flag `portal.return_summary` (the design's flag table: tax-engine reads it), targeting key the token's `sub`, through
`model/FeatureFlags` (`OpenFeatureFlags` in `FlagConfig`, the snapshot of `taxfiller.engine.registry.flags`): 404
`not_found` while off, so the placeholder account is never served before the slice is switched on. Tests:
`PaymentApiTest` (on), `PaymentFlagOffTest` (off), `unit/PortalPackUnitTest`.

Documents rule pack (J08; DX10 to DX12: `parent_declaration` retired, new `home_repair_invoice`, `mortgage_bank_certificate`,
`foreign_tax_proof`, `donation` gains `recipient_eik` and `donation_date`; a `foreign_tax_proof` item raises WARNING
`foreign_tax_not_computed`): a type may be `repeatable` (more than `count`, sent in `RequiredDocument`) and name its documents by
a text `labelField`; a field may be `type: choice` with `options`. Donations are `donation` documents (`recipient_class`
low, mid or high, `amount`) summed per class in `DonationsRelief`; the old per-class details still work when there are
none. Design: contracts/questions/README.md, "Repeaters".

## VAT of a month (TX10)

Law, field by field: `skills/tax-law/bg/vat-and-ledgers/SKILL.md`. Stateless: accounting-service stores the ledgers and sends
the whole month; it also holds the feature flag. Filing stays with the person. `vat*.yaml` hold every column, code, formula,
rate, record length, rule text and posting rule; `rules/vat` only applies them, and `VatPackCheck` compares the six files with
each other at start (unknown column or cell, a cell that sums itself, a record whose fields do not add up, a rule without a text).

| Endpoint (`/v1/{country}/{year}/vat/...`) | Gives                                                                                                |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `GET layout`                              | columns, document types, operation kinds, cells, rates, rules, for the screens                       |
| `POST returns/compute`                    | every cell with its parts and explanation, VIES lines, result, findings; 200 also when `blocked`     |
| `POST returns/files`                      | DEKLAR, PRODAGBI, POKUPKI and, when needed, VIES.TXT; 422 `vat_return_blocked` with the findings     |
| `POST files/read`                         | rows, declared cells and findings of files any program made; months before 2026 are in BGN           |
| `POST postings/propose`                   | ledger rows of one confirmed document with the reason, and `personReasons` wherever a person decides |

- Classes: `VatPack` (data), `VatMonth` (rows with their totals), `VatReturnCalculator` (cells), `VatViesBuilder`, the `VatCheck`
  list of `VatCalculator`, `VatRecords` + `VatFields` (what goes where) for `VatFileWriter` and `VatFileReader`, `VatPostingProposer`.
- **A new rule** needs a code in `VatRules`, a text in `vat-findings.yaml` and a check; the start fails when one of them is missing.
- **A credit has a month** (ЗДДС чл. 92, ал. 1; `VatCredits`): `options.openCredits` by month of origin, deducted in the next `creditPeriods` (2) returns. In
  the last one the rest is proposed in the `afterDeduction` cell (80), an older one is not deducted (`refund.credit_expired`), and `result.openCredits`
  is what the next month sends. A bare `carriedCredit` counts as of the month before, with `refund.credit_month`.
- A finding says where (ledger, row, column, cell, file), never what: no name, number or amount. It may be stored.
- 400 `vat_period_invalid`, `vat_period_outside_year`, `vat_credit_invalid`, `vat_file_unknown`, `vat_file_unreadable`; 404 `vat_not_defined`; 413
  `vat_input_too_large` (100 000 rows, 8 MiB of files). Amounts are decimal strings with at most 2 places, else 400.
- **Waste and grain** (чл. 163а; ППЗДДС чл. 97а): the buyer gets three rows, the third (`received: true` in `vat-postings.yaml`) the supplier's document with
  no amounts; the seller's base stands in 9 and 11 with no tax. `exceptKinds` in `vat-ledgers.yaml` names the codes of 8а the 20% check leaves out. Lines of
  one document are one row per type, also when only some of them carry the code.
- Tests: `engine/vat/*`; golden months in `src/test/resources/golden-vat/BG/2026` (hand-computed, each also written and read back).

## Payroll of a month (TX11)

Law: `skills/tax-law/bg/payroll-and-insurance/SKILL.md`. Stateless: the caller stores people and contracts, sends one month and holds
the feature flag. `payroll*.yaml` hold every amount, rate, table, code, day off, field and rule text; `rules/payroll` only applies
them, and `PayrollPackCheck` compares the files at start. **2026 has two halves**: every lookup is by month, never by year alone.

| Endpoint (`/v1/{country}/{year}/payroll/...`) | Gives                                                                                              |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `GET layout`                                  | amounts, rates, both tables, codes, working days, declaration fields, checks                       |
| `POST compute`                                | one person and month: lines of pay, insurable income, contributions by kind and payer, tax, totals |
| `POST civil-contracts/compute`                | statutory expenses, contributions, advance tax, what is paid out                                   |
| `POST declarations`                           | rows of declaration 1, columns of declaration 6, sums by account, checks P, D1 and D6              |

- **No file for the NRA.** The specification of its format is not in the repository: `fileAvailable` is always false and
  `fileNote` says so. Do not write an exporter from guesses.
- **Rounding is law**: per person, per kind, per payer, half up to the cent, then added. Declaration 6 is added up from the numbers
  in the rows of declaration 1, as the NRA does it.
- **Social expenses** (`outsideFloor` in `payroll-codes.yaml`) come on top of the minimum insurable income and never help to reach it. Benefit days take
  the employer's part of the group's own health rate of the month.
- **A value the pack lacks** is a blocking finding (`payroll.floor_missing`, `payroll.accident_missing`,
  `payroll.kind_not_supported`), never a guess. Kinds of insured without a `group` in `payroll-codes.yaml` are not computed.
- `POST declarations` takes facts and builds the row, or checks a `row` or `declaration6` of another program against the same facts.
- `verify` in an answer lists only the unconfirmed rules that the month used (`topic` in `payroll.yaml`).
- 400 `payroll_period_invalid`, `payroll_period_outside_year`, `payroll_code_unknown`, `payroll_value_invalid`,
  `payroll_entry_invalid`; 404 `payroll_not_defined`; 413 `payroll_input_too_large` (5 000 entries).
- Tests: `engine/payroll/*`; the NRA's own example (fiche IV.I.5) is in `DeclarationsTest`, the hand-computed months in
  `src/test/resources/golden-payroll/BG/2026/month.yaml`.

## Company tax of a year (TX13)

Law: `skills/tax-law/bg/corporate-tax-and-accounts/SKILL.md`. Stateless: the caller stores the client's figures and registers, sends one
year and holds the feature flag. `corporate*.yaml` hold every rate, limit, code, form row and text; `rules/corporate` only applies them
and `CorporatePackCheck` compares the files at start.

| Endpoint (`/v1/{country}/{year}/corporate/...`) | Gives                                                                                    |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET layout`                                    | entity kinds, adjustments, asset categories, donations, expense and payment kinds, sizes |
| `POST return/compute`                           | the working paper from the accounting result to what is owed, with registers and terms   |
| `POST advances/compute`                         | who makes instalments, how much, until when, and whether the forecast still holds        |
| `POST withholding/compute`                      | tax on dividends and foreign income by payment and quarter                               |
| `POST size/compute`                             | size category by the rule of two years, what is prepared and published, the audit test   |

- **No file for the NRA**: `fileAvailable` is always false and `fileNote` says so, as for payroll.
- **Computed, never entered**: depreciation, donations above the limits, the increase for thin capitalisation, deducted losses. Every
  other adjustment is entered with a code and a direction of `corporate-adjustments.yaml`.
- **Key a line by `key`, not by its row.** Rows and codes are those of the form for 2024; the form for 2026 is not published.
- **What the pack lacks comes from the caller or is a finding**: the legal interest rate (`yearlyInterestPercent`), treaty rates
  (`treatyPercent`, only with `residenceProof`), net sales of two years ago, enforceable debts, the choice of part IX.
- The files are for one tax year (`taxYear` in `corporate.yaml` and `advance-tax.yaml`, checked at start): a pack that extends this one
  brings its own. From 2027 the loss limit, the rate for personal use, the voucher limit and the asset threshold differ.
- **Two interest figures**: `interest.expense` is the one thin capitalisation regulates, `interest.allExpense` every one of the year, for the result before
  interest. A use without `flatPercent` (real estate) takes units only.
- 400 `corporate_code_unknown`, `corporate_value_invalid`, `corporate_adjustment_direction`, `corporate_use_method`,
  `corporate_years_invalid`; 404 `corporate_not_defined`; 413 `corporate_input_too_large` (5 000 entries in one list).
- Tests: `engine/corporate/*`; returns computed by hand in `src/test/resources/golden-corporate/BG/2026/returns.yaml`.

## Advance tax of a person (TX23)

Law: `skills/tax-law/bg/filing-obligations-by-person/SKILL.md`, section 2.2 (row Q2). `POST /v1/{country}/{year}/advance-tax/compute`,
flag `portal.advance_tax` for the caller's `sub` (off: 404 `not_found`), stateless. Quarters of the year so far -> per quarter the income
by kind with statutory expenses, contributions, tax, what is left to pay, the date (rule `advance_tax_quarterly`), the cells of form
4001 as data and the sums of the year.

- **Each quarter is computed on its own** (ЗДДФЛ чл. 43, ал. 1 and 3); `yearToDate` only adds the quarters up. The fourth has none.
- `GET /v1/{country}/{year}/advance-tax/layout` (same flag) has what a form asks: the kinds with name, group and statutory expenses, the four
  quarters with their date (null for the fourth) and the sentence why it has none.
- A quarter sent without `incomes` is one whose incomes are not known: it is not computed, its `paid` counts in the year and
  `advance_tax.quarter_missing` names it. An empty list says that there were none.
- Income a payer withheld from is listed and not taxed again. Sole traders and farmers taxed like them follow `corporate/advances`.
- Not asked and not applied: the higher limit for people with reduced working capacity (health data) and the reliefs for children.
- 400 `advance_tax_input_invalid`, `advance_tax_kind_unknown`; 404 `advance_tax_not_defined`. Tests: `engine/advancetax/*`,
  `src/test/resources/golden-advance-tax/BG/2026/quarters.yaml`.

## Computation code

The Bulgarian rules (calculators per year, form rows, identifiers, details rules, filing channels) are the country
adapter [jurisdictions/bg](../../jurisdictions/bg/SKILL.md) since CY04; this service holds no tax-year law.

- `config/JurisdictionConfig` builds the `JurisdictionRegistry` of libs/jurisdiction (ServiceLoader) from
  `taxfiller.engine.countries` (`ENGINE_COUNTRIES`, default `BG`; a listed country without an adapter stops the start).
  Adapters are `runtimeOnly` dependencies (`verifyModuleBoundaries` refuses any other configuration; `ArchitectureTest`
  refuses any use of an adapter package).
- `rules/Adapters` gives a service the `TaxCalculator` of a jurisdiction with its `JurisdictionPack` (`ClasspathPack`: header,
  checksum, files of `rulepacks/<country>/<year>/`); a jurisdiction no adapter serves is 404 `year_not_supported`. At
  start it hands every served pack to its adapter once (an estimate case), so a bad `parameters.yaml`, `messages.yaml` or
  `form.yaml`, or a pack asking for another adapter version, stops the service.
- `service/ComputationService` keeps the answers that still apply, calls the calculator, and adds the unanswered
  questions and missing documents from the rule pack; `/compute` returns the computation's `document` (the adapter's own
  shape; for BG exactly the JSON of before CY04), `/validate` and `/missing` map the neutral issues and missing items
  (`mapper/NeutralMapper`). `service/EstimateService` asks the adapter for the synthetic case and the band parameter.

### How to add a tax year

1. Copy the previous year's folder `rulepacks/<country>/<year>/`; set `taxYear`, `currency`, versions (in `questions.yaml`
   and `pack.yaml`, with the new deadline); update every number
   in `parameters.yaml` from the new law and form instructions (keep `provisional: true` until verified).
2. Add the year to the country's adapter (for BG: [jurisdictions/bg](../../jurisdictions/bg/SKILL.md), "How to add a
   Bulgarian tax year"); nothing changes in this service.
3. Add golden cases in `src/test/resources/golden/<country>/<year>/` first, then run the whole suite.
4. Money is in the pack's `currency` (`pack.yaml`, CY06; for BG: BGN up to 2025, EUR from 2026). `parameters.yaml` money
   units must be that currency (the BG adapter's `ParameterSet` refuses any other); no code picks a currency by year.

## Build and deployment

- `services/tax-engine/Dockerfile` (build context: repository root) builds the jar and runs it as a non-root user on
  port 8083. Compose (`docker-compose.yml`) holds infrastructure only (postgres, redis, nats, mailpit); the service has
  no compose entry, it runs in Kubernetes like the others.

## Tests (this service carries the product's correctness)

- **Golden cases:** (119 engineering cases of 2026 and 41 of 2025 today, none pending, H25, CY20; `GoldenCasesTest` runs every year's folder
  against its own pack) at least 150 per tax year before launch — every income type,
  every relief, edge values at each cap, multi-employer, mid-year changes. Each
  reviewed and signed off by a licensed accountant. Sources: NRA worked examples
  from the form instructions, and accountant-written cases.
- **Property tests:** jurisdictions/bg's `y2026/PropertyTest` covers the 2026 rules: tax is never negative; more deductible relief never
  raises tax; splitting one income item into two equal halves does not change the result. The BGN 2025 vs EUR
  comparison is not built (the 2025 pack exists since CY20; `y2025/Year2025Test` compares the discount rule only).
- **Differential tests:** not built. They need a previous year's pack and anonymised filed cases; the first pack
  year after 2026 brings them.
- **A second country (CY21):** `XtCountryTest` serves XT, the fictional test country of
  [jurisdictions/xt](../../jurisdictions/xt/README.md) (adapter and pack in its jar, `testRuntimeOnly` only), with
  `ENGINE_COUNTRIES=BG,XT` and no code change: pack header, interview and outcome, documents, compute, validate, missing,
  the estimate and the golden cases `golden/XT/2026`. It is not listed by `GET /v1/jurisdictions` (no flag). Its own
  registry schema keeps XT out of the other tests. Gaps found: [jurisdictions/README.md](../../jurisdictions/README.md#adding-a-country-known-gaps).
- **Contract test:** `ContractTest` checks the served `/v1` routes against `contracts/openapi/tax-engine.yaml` in both
  directions and that each 200 response carries the fields the contract requires. A change to a route or a response
  shape means changing the contract in the same commit. `contracts:lint` (redocly) lints the file.
- **Mutation testing** on rule code (Pitest) with a high threshold: an untested
  branch in tax logic is a defect. The rule code and the form mapping are mutation-tested in jurisdictions/bg
  (`.\gradlew.bat :jurisdictions:bg:pitest`, threshold 70%, H27); here `.\gradlew.bat :services:tax-engine:pitest` targets
  `Conditions` (threshold to be measured again after CY04). Neither is part of `check`.

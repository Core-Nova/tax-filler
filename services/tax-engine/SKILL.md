---
name: svc-tax-engine
description: Contract and rules for the stateless tax engine — per-year rule packs, form models, interview logic and computation. Use when encoding a tax rule, adding a tax year, or debugging a wrong result.
---

# tax-engine

**Stack:** Kotlin, stateless HTTP service (also consumable as a library in
tests). No database. Rule packs are versioned artifacts bundled in the image.

**Builds alone:** `.\gradlew.bat :services:tax-engine:check`; it depends on `libs/*` only, never on another service, and CI runs it only when it or a lib it uses changes (also on `contracts/` changes, for its contract test).

## Responsibilities

Given a case's answers and items, for a tax year:

- `interview/next` — which questions are still needed, in what order. Questions and blocks may carry an optional bilingual `guide` line; the step has `blockStart`; `at` is honoured only for answered or current questions. The rule pack may list `outcomes` (QX09): end screens such as "you do not need to file". Evaluated only when no question is shown; a `needsReturn: true` outcome wins, then file order; `step.outcome` is null when none holds. Unknown keys in an outcome's `when` fail at load. Every outcome has a `reason` (`noReturn`, `notCovered`, `handoff`; closed set checked at load, and it must fit `needsReturn`), and the step carries `outcomeQuestion`, the last answered question the outcome's `when` reads (J20).
- `appendices` — which appendices the return must contain.
- `compute` — every form row, tax due or refundable, reliefs allowed vs claimed.
- `validate` — errors (cannot file) and warnings (probably wrong).
- `explain` — every computation carries its `steps`: inputs, article and provenance of each value.

Pure function: same input and rule-pack version → same output, forever.

## Rule pack layout

```
rulepacks/BG/2026/     # rulepacks/<country>/<year>/ (CY02): ISO 3166-1 alpha-2 country, tax year
  pack.yaml            # header: country, year, version, currency, languages, filing deadline, adapter {id, range},
                       # extends; version and currency must equal questions.yaml (checked at start and by rulepacks:check)
  questions.yaml       # question keys, types, conditions for asking, outcomes (the version id lives here)
  documents.yaml       # which documents, field meaning
  parameters.yaml      # every number: rates, expense %, relief amounts and caps, discount; each with
                       # its article and `provisional` (= verify); reliefs order; appendix numbers; dated numbers (`validFrom`/`validTo`)
  messages.yaml        # bilingual texts of issues, missing details and steps
  history/             # older versions of questions.yaml (QX04: <version>.yaml); released packs (PV17: <version>/ with all
                       # five files, and manifest.json with one checksum per version)
  CHANGELOG.md         # one entry per released version and per change of a golden result (PV17)
  form.yaml            # form 2001 (parts I-V as on the official form) and appendices as rows: code, label, `from` path into the computation, `formRow`, `round` (H21)
  deadlines.yaml       # optional (AX11): filing deadlines of a firm's clients (`deadlines`), which catalogue services of which
                       # entity kinds bring them (`obligations`), fine ranges (`penalties`); every rule `verify` in 2026
src/test/resources/golden/BG/2026/*.yaml   # worked cases, status: engineering until an accountant signs
```

**Keys (CY02).** Every loader, the checksum, the caches of `RulePacks` and the start-up validation take a `PackKey`
(country, year); the folder is `rulepacks/<country>/<year>/`. The API still names only the year (`/v1/{year}/...`), which
means `PackKey.DEFAULT_COUNTRY` (BG) until CY05. At start every `rulepacks/*/*/questions.yaml` is loaded with its
`pack.yaml` (`PackHeader`): a folder without a header, or a header whose country, year, version or currency disagrees,
stops the service.

**Checksum (H02).** `PackChecksum.of(key)` is the SHA-256 (hex) over the pack's own files directly under `rulepacks/<country>/<year>/`
(PV17: not `history/`, not `CHANGELOG.md`), name and bytes, in name order. `RulePacks` computes it once per pack, logs it at start
(`rule pack BG/2026 version ... checksum ...`) and returns it as `packChecksum` next to `packVersion` in the
questions, interview step and computation responses. A changed pack changes the checksum, so a stored result can be
tied to the exact pack bytes that produced it.

Design of the computation: [contracts/computation/README.md](../../contracts/computation/README.md).

Read the tax-law skills before writing rules: `skills/tax-law/*`.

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

- `POST /v1/{taxYear}/interview/next`, `POST /v1/{taxYear}/interview/validate`
- `POST /v1/{taxYear}/compute` body `CaseInput` -> `Computation` (incomes, reliefs, tax, `steps` = the
  explanation, `issues`, `verify`; money as strings with 2 decimals, currency from the pack)
- `POST /v1/{taxYear}/validate` body `CaseInput` -> `{ currency, issues }`
- `POST /v1/{taxYear}/missing` body `CaseInput` -> `{ currency, missing }`, each entry a QUESTION
  (unanswered), a DOCUMENT (required and not there) or a DETAIL (a value the questionnaire does not
  collect, or a field missing in an item), with bilingual reason and refs
- `GET /v1/{taxYear}/questions` (the whole pack, with `packChecksum`), `POST /v1/{taxYear}/documents/required`,
  `GET /v1/{taxYear}/documents/fields/{docType}`. There is no form-model endpoint: the form is served as `formRows` of
  `compute`; `form.yaml` is read and checked at start (`FormModel`).
- `GET /v1/{taxYear}/deadlines` (AX11, `@NoPermission` rule pack data; read by work-service's deadline generation with
  the caller's token) -> `{ taxYear, currency, packVersion, packChecksum, nonWorkingDaysApplied, deadlines, obligations,
  penalties }`. `deadlines` are the rules of `deadlines.yaml` expanded by `rules/DeadlineCalendar` into one per period
  of the tax year (`2026-03`, `2026-Q1`, `2026`), each `{ ruleKey, title, serviceKeys, entityKinds, period, due,
  legalRef, penalty, verify }`; `serviceKeys` and `entityKinds` come from the `obligations` that name the rule. A rule's
  `due` is `{ monthsAfterPeriod, day }` (a day or `last` of the month that many months after the period's last month):
  the statutory date, **not** moved off weekends or public holidays (the skill wants the official holiday calendar,
  which the pack does not hold), so the real deadline is never earlier but may be later; `nonWorkingDaysApplied` is
  false. `rules/DeadlinePack` checks the file at start: known period, quarters only for quarterly rules, day 1 to 31 or
  `last`, every date of the year exists, known penalty and deadline keys, catalogue-shaped service keys (each once),
  entity kinds of practice-service, every rule in an obligation, fines non-negative with 2 places, min <= max <=
  repeatMax, a fine without an amount or a converted one stays `verify`. Fine amounts that the skills do not give are
  null, never invented. A pack without the file answers 404 `deadlines_not_defined` (work-service: no deadlines).
  **Corrections (PV20)**: the response also has `corrections`, one per `corrections` entry of `deadlines.yaml`:
  `{ returnRule, period, filingDeadline, correctionLimit, legalRef, verify }` (`DeadlineCalendar.correctionWindows`).
  2026: `annual_personal_return`, corrected once until 30 September of Y+1 (ЗДДФЛ чл. 53, ал. 2; after it ДОПК
  чл. 103-104), `verify: true` `[verify deadline]`. `DeadlinePack` checks: a known yearly deadline, a legal reference,
  a limit after the deadline. Read by filing-service for the correction phase (informational, never refuses).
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

Documents rule pack (J08; DX10 to DX12: `parent_declaration` retired, new `home_repair_invoice`, `mortgage_bank_certificate`,
`foreign_tax_proof`, `donation` gains `recipient_eik` and `donation_date`; a `foreign_tax_proof` item raises WARNING
`foreign_tax_not_computed`): a type may be `repeatable` (more than `count`, sent in `RequiredDocument`) and name its documents by
a text `labelField`; a field may be `type: choice` with `options`. Donations are `donation` documents (`recipient_class`
low, mid or high, `amount`) summed per class in `DonationsRelief`; the old per-class details still work when there are
none. Design: contracts/questions/README.md, "Repeaters".

## Computation code

- `rules/TaxYearCalculator` is the interface; `rules/y2026/Calculator2026` implements 2026 in the order of the
  contract: incomes (`IncomeBuilder2026`; employer certificates through `EmploymentCertificates2026`: column 5 is before
  contributions, base = column 5 less columns 6 to 8 (code 103: 10% of it), tax = row 20 `tax_total`, other employers' rows
  on a main employer's certificate counted once by EIK, relief rows 7 to 14 by type; payers' documents through
  `PayerDocuments2026`: one income per column of the чл. 45, ал. 5 certificate `sb_45_5` and per payment slip, each with
  its income code, rate and payer from `IncomeCodes2026` (the document decides the group, the item or F1/F1A the code
  inside it; rates `expense.code.<code>` from the Appendix 3 code table; the retired `sb_45_4` items still compute),
  typed business income per code (`OwnBusinessIncome2026`, `own_business_income`, DX16) or F5 with the code of F1 (F1
  is multi-choice since 2026.0.10; a stored single option is read as a list of one; several kinds and one F5 total is
  ERROR `income_kinds_need_split`), rent from a person with code 401, other sources under чл. 35 (`OtherSources2026`:
  `sb_45_7` rows and `other_income` entries, category OTHER, Appendix 6, taxable = gross), and last the NRA statement
  (`NraStatement2026`, DX15: one item per NRA row; a row whose payer EIK and code a payer document gives is not counted,
  `nra_row_duplicates_document` or `nra_row_amount_differs`, never summed; the other rows are the fallback, employer rows
  with their reliefs); `EmployerAnswers2026` checks E4/E5 against the main-employer box and relief rows), total base, reliefs (`ReliefApplier2026` with one `ReliefRule` per relief
  in `ReliefRules2026`, order from `relief.order`), tax, credit and discount (`TaxStep2026`; a public debt, S4, blocks every relief and the cashless credit through `PublicDebts2026`; percentage caps use the total base; the discount is 5% of the whole tax to pay and `discount.toPayAfter` is form row 11 with cents; the form row cuts it down; `relief.order` follows чл. 21: 18, 19, 20, 22в, 22г, then donations, mortgage interest, home repair; `HomeRepairRelief` (чл. 22е, FX11, DX11): the cap is per home and shared by co-owners, so L9A to L9C ask about co-ownership, whether another co-owner claims and the person's part (never above the cap); the conditions of ал. 1 are L9E (work by a person or firm resident in BG or the EU/EEA), L9F (the home is not in a trader's enterprise) and L9G (not related to whoever did the work), each not met gives a warning (`relief_contractor_condition`, `relief_home_business_condition`) and no relief; a firm may do the work; the amount is the labour of the `home_repair_invoice` documents, else the detail. `MortgageInterestRelief` takes the bank certificates' `interest_on_limit` when there are `mortgage_bank_certificate` items (DX12). Relief documents go to `reliefs[].documents` through `ReliefDocuments2026` and feed `app10.V.certificate[]` and `app10.VIII.document[]`), the self-insured yearly balance
  (`Equalisation2026`, H16: contributions due on the insurable income held between the date-ranged monthly minima and
  maxima, against advance paid; result in `equalisation`, contributions of the year taken off the freelance incomes),
  sales (`SalesBuilder2026`, H18: `transfers` for appendix 5 plus TRANSFER incomes; `PropertySales2026` is Table 1 from
  `notary_deed` items: share of price and cost, `acquired_by` (inheritance or restitution exempt by чл. 13, ал. 1, т. 26;
  gift cost 0), holding period from the item, its two dates or P2, code 501 or 502 with the part of the gain received in
  the year (чл. 33, ал. 7); `SecuritiesSales2026` is Table 2 from `broker_statement` lots: code 508/5082/509 by
  `asset_kind`, the regulated-market exemption only for shares, fund units and government securities, gains less losses
  of all codes less 10% (чл. 33, ал. 3) in `securities`; DX13, DX14), and scope hooks (`ScopeChecks2026`: abroad and a non-resident route to an
  issue; a vehicle held up to a year and "something else" sold still raise `sales_needs_accountant`).
- `config/CalculatorConfig` wires a calculator per year into `CalculatorRegistry`; `service/ComputationService`
  adds the unanswered questions and missing documents from the rule pack.
- `form/` (H21): `FormModel` reads and checks `form.yaml` (also at start through `RulePacks.validateAtStart`),
  `FormPath` is the small path language (`field`, `list[]`, `list[field=VALUE]`; no scripting, no reflection),
  `ComputationTree` is the only thing a path can read, `FormBuilder` fills `formRows` (code, label, value rounded
  half-up, or cut down to whole units where the row says `round: whole_down`, refs) and derives Part III (`appendices`:
  those with a non-zero row; a provisional one adds `form.appendix.<id>` to `verify`; none is provisional in 2026).
  Structure (FX05 to FX07, FX10): Part I taxpayer data and Part II data of the proxy or legal representative have no engine
  rows (filing and submission fill them); Part V is a title only; there is no Part VI. Part IV is rows 1 to 12 of the form with
  `formRow` filled (`main.IV.total_base` 1, `reliefs_total` 2 = Appendix 10 Part IX row 11 column 4 (2025 edition) without the cashless relief,
  `taxable_base` 3, `tax_due` 4, `cashless_relief` 5, `tax_withheld` 6, `tax_after_deductions` 7, `advance_paid` 8 = the person's own
  advance only, `to_pay` 9, `discount` 10, `to_pay_after_discount` 11, `to_refund` 12; 11 and 12 are cut down with `Money.wholeDown`,
  the computation keeps cents). Rows 12.1 to 12.4 are `external`: the person's choices, filled by filing and submission. The
  `formRow` numbers come from the BGN edition and must be re-checked against the 2026 form in January 2027. Since form
  2026.8.0 (DX17) rows of Appendices 1, 3 and 10 carry `formRow` as `<part>.<row>` of their 2025 editions (App. 1 `II.7`
  base, `III.1` tax; App. 3 Part I payers `I.1` to `I.3`, Part II `II.1`, `II.4`, `II.6` to `II.8`, `II.10`, `III.1`; App. 10
  `I.1` to `VIII.9`, `VIII.6.5`, `IX.11`), only where one official row holds exactly the value; `FormModelTest` pins them.
  The reliefs live in Appendix 10 (confirmed, образец 2010: per relief, the part an employer applied (`app10.<relief>.employer` = `alreadyApplied`, inside the allowed amount, never added to it), the total (Part IX row 11), and Part X
  `app10.cashless.credit`). The young-family relief needs L7B "no" (the spouse does not use it, чл. 22а, ал. 3; pack
  2026.0.11, DX12b): "yes" is WARNING `relief_spouse_claims`; and L7C "no" (no one in the family, spouse and minor children
  included, owns another home or a share of one, чл. 22а, ал. 1, т. 3; pack 2026.0.12, DX21): "yes" is WARNING
  `relief_other_home`. The children reliefs (DX21, form 2026.9.0) follow Appendix 10: `claimed` is Part VI row 5 / Part VII
  row 4 (the full amount less what the other parent used, L1 "partly" with L1A / L1B = `usedByOther`, rows VI.4 / VII.3),
  `allowed` is Part IX rows 7 / 8 column 4; for a first parent (L1 "no") whose base runs out the difference is `remainder`
  with WARNING `relief_remainder_children` / `relief_remainder_children_disabled` naming the amounts (чл. 22в, ал. 4; чл. 22г,
  ал. 4). The spouse's, the other parent's and the repaired home's personal data stay in filing-service. Foreign final taxes belong to Appendix 8 (no rows yet).
  Attachments (FX08, FX09): `attachments:` in form.yaml lists the documents of Part III rows 14.1 (образец 2004: the self-insured
  equalisation rows `att2004.*`, moved out of Appendix 3), 15 (form 2005, children relief) and 16 (form 2006, disabled children);
  each has `attachedWhen`, a path to amounts, and is listed in `Computation.attachments` when they add up to more than 0. Appendix 3 has
  rows 7, 8, 9 and the annual base (see the contract); `partI.selfInsured` is Part I item 9, item 10 is filled by filing. To add a row, add it to `form.yaml`; a wrong
  path stops the start. `Computation.totalReliefs` and `tax.afterDeductions` exist so rows 2 and 7 are plain paths.
- `TaxYearCalculator.estimateCase` turns an `EstimateInput` into the year's own synthetic case (`EstimateCase2026`);
  `service/EstimateService` runs `compute` on it and adds the band. Question keys of a year stay in that year's class.
- A calculator file contains no decimal literal except 0, 1 and 100 (`NoNumbersInCalculatorTest` scans the
  sources). Every number is read through `ParameterReader`, which records the provisional ones used: they
  become `verify` in the response.

### How to add a tax year

1. Copy the previous year's folder `rulepacks/<country>/<year>/`; set `taxYear`, `currency`, versions (in `questions.yaml`
   and `pack.yaml`, with the new deadline); update every number
   in `parameters.yaml` from the new law and form instructions (keep `provisional: true` until verified).
2. Add `rules/y<year>/Calculator<year>` (copy and change only what the law changed), a bean in `CalculatorConfig`.
3. Add golden cases in `src/test/resources/golden/<country>/<year>/` first, then run the whole suite.
4. Currency follows the year (BGN up to 2025, EUR from 2026).

## Build and deployment

- `services/tax-engine/Dockerfile` (build context: repository root) builds the jar and runs it as a non-root user on
  port 8083. Compose (`docker-compose.yml`) holds infrastructure only (postgres, redis, nats, mailpit); the service has
  no compose entry, it runs in Kubernetes like the others.

## Tests (this service carries the product's correctness)

- **Golden cases:** (50 engineering cases today, H25) at least 150 per tax year before launch — every income type,
  every relief, edge values at each cap, multi-employer, mid-year changes. Each
  reviewed and signed off by a licensed accountant. Sources: NRA worked examples
  from the form instructions, and accountant-written cases.
- **Property tests:** `rules/y2026/PropertyTest` covers the 2026 rules: tax is never negative; more deductible relief never
  raises tax; splitting one income item into two equal halves does not change the result. The BGN 2025 vs EUR
  comparison is not built: there is no 2025 pack yet.
- **Differential tests:** not built. They need a previous year's pack and anonymised filed cases; the first pack
  year after 2026 brings them.
- **Contract test:** `ContractTest` checks the served `/v1` routes against `contracts/openapi/tax-engine.yaml` in both
  directions and that each 200 response carries the fields the contract requires. A change to a route or a response
  shape means changing the contract in the same commit. `contracts:lint` (redocly) lints the file.
- **Mutation testing** on rule code (Pitest) with a high threshold: an untested
  branch in tax logic is a defect. Run `.\gradlew.bat :services:tax-engine:pitest` (about 3 minutes; not part of
  `check`). It targets the rule packages, `Conditions` and the form mapping; threshold 70%, measured 73% on 2026-11-17
  (H27). Raise the threshold as the score rises.

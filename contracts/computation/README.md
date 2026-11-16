# Computation contract (tax-engine)

How tax-engine turns a case (answers + confirmed document items) into the annual result, the
form rows and the list of what is still missing. Items H13 to H24 build it; filing-service and the
BFF call it in phase M. Engineering reference, not legal advice: every rule and parameter marked
`verify` must be checked against the law and the year's form instructions before the year opens.

## Where the rules live

A tax year's **rule pack** is everything under `services/tax-engine/src/main/resources/rulepacks/<year>/`
plus one calculator class for that year:

| Part | File | Holds |
| --- | --- | --- |
| Questions | `questions.yaml` | the interview (exists) |
| Documents | `documents.yaml` | which documents, field meaning (exists) |
| Parameters | `parameters.yaml` | every number: rates, expense percentages, relief amounts and caps, insurable income by date range, thresholds. Each entry has `key`, `value`, `unit` (`EUR`, `percent`, `count`), `article`, `provisional` (true = `verify`), and optional `validFrom`/`validTo` |
| Form model | `form.yaml` | main form parts I to VI and the appendices as rows; each row = `code`, label `{bg,en}`, `from` (a path into the computation); see "Form model" below |
| Calculator | `bg.taxfiller.engine.rules.y2026.Calculator2026` | the order of steps for that year; implements `TaxYearCalculator`; reads every number from `parameters.yaml` |

Service code (controllers, the interview, filing) never contains a rate, an amount or an article.
A test fails the build when a calculator file contains a decimal literal other than 0, 1 or 100.
The parameters file is part of the pack version: changing a number is a new pack version.

## Money

- `BigDecimal` throughout, never floating point; JSON carries money as strings `"1234.50"`.
- Currency comes from the pack (`EUR` for 2026, `BGN` for 2025) and is echoed in every response.
- Intermediate values keep full scale. A value is rounded to 2 places, half-up, only where it
  becomes a form row, and the next step uses the rounded row (the form is what is filed). `verify`

## Endpoints (internal, bearer JWT; caller is filing-service; the estimate is public)

| Endpoint | Body | Returns |
| --- | --- | --- |
| `POST /v1/{year}/compute` | `CaseInput` | `Computation` |
| `POST /v1/{year}/validate` | `CaseInput` | `{ issues: [Issue] }` only (cheap, used on every answer) |
| `POST /v1/{year}/missing` | `CaseInput` | `{ missing: [Missing] }` (H24) |
| `POST /v1/estimate` | `EstimateInput` (no case, **no token**; the BFF rate-limits it for anonymous visitors) | `{ currency, result, low, high, verify }` (H23, see "Quick estimate") |

`explain` is not a separate call: every `Computation` carries its `steps`.

### CaseInput

```json
{
  "packVersion": "2026.0.4",
  "answers": { "S1": ["employed", "rent"], "R3": "6000.00" },
  "items": [
    { "id": "uuid", "docType": "sb_45_1", "source": "SCANNED", "fields": { "taxable_income": "18000.00", "tax_withheld": "1800.00", "employer_eik": "…" } }
  ]
}
```

`items` are the confirmed document items from filing-service (source `SCANNED` or `TYPED`).
No names or identifiers are needed for the computation; filing-service may leave out
`*_name`, `*_egn` and `*_iban` fields, and tax-engine never logs `fields` or `answers`.

### Computation

```json
{
  "taxYear": 2026, "currency": "EUR", "packVersion": "2026.0.4",
  "incomes": [
    { "id": "inc-1", "category": "EMPLOYMENT", "appendix": "1", "refs": ["item:uuid"],
      "gross": "18000.00", "statutoryExpenses": "0.00", "contributions": "0.00",
      "taxable": "18000.00", "taxWithheld": "1800.00", "advancePaid": "0.00" }
  ],
  "totalBase": "24000.00",
  "reliefs": [
    { "key": "children", "article": "ЗДДФЛ чл. 22в", "claimed": "…", "allowed": "…", "refs": ["answer:S3", "item:uuid"] }
  ],
  "taxableBase": "…",
  "tax": { "rate": "10", "due": "…", "withheld": "…", "advancePaid": "…", "credits": "…",
           "result": "-412.50", "discount": { "eligible": false, "amount": "0.00" } },
  "equalisation": null,
  "formRows": [ { "code": "app1.employer[1].taxable_income", "label": { "bg": "…", "en": "…" },
                  "value": "18000.00", "refs": ["item:uuid"] } ],
  "appendices": ["1", "10"],
  "steps": [ { "id": "base.total", "label": { "bg": "…", "en": "…" }, "value": "24000.00",
               "article": "ЗДДФЛ чл. 24", "inputs": ["inc-1", "inc-2"] } ],
  "issues": [ { "severity": "ERROR|WARNING", "code": "…", "refs": ["…"], "text": { "bg": "…", "en": "…" } } ],
  "verify": ["children.amount.one", "rate.final.interest"]
}
```

- `formRows` come from `form.yaml` (H21): rows of the main form and of every appendix, in model order; a row for
  a value that is zero is still listed (the form shows it), repeated rows exist only for the items that exist.
  `appendices` is form Part III: the ids of the appendices with at least one non-zero row.
- `tax.result` < 0 is a refund, > 0 is to pay. It is rounded to 2 places.
- `refs` are provenance: `answer:<key>`, `item:<id>`, `income:<id>`. Every income, relief and
  form row traces to at least one ref (bg-form-2001 mapping rule).
- `verify` lists every provisional parameter the result used; the UI shows the
  not-legal-advice line when it is not empty.
- `issues` with severity `ERROR` block "prepare" in submission-service (M03).

### Missing (H24)

`{ "kind": "QUESTION|DOCUMENT|DETAIL", "key": "R3 | sb_45_1 | iban", "reason": {bg,en}, "refs": [] }`.
The client opens the exact place: a question by `/interview/<key>`, a document tile, a details field.

## Order of the 2026 computation (Calculator2026)

The order follows the form instructions for the year (`verify` against the 2026 указания).

1. **Income items.** One `Income` per source:
   - employment (`sb_45_1`, one per employer): `taxable = taxable_income` from the certificate,
     `taxWithheld = tax_withheld`. If the employer did the annual reconciliation
     (`reconciliation_done`) the reliefs it applied are not applied again (H19).
   - freelance and civil contracts (`sb_45_4`, `smetka_izplateni_sumi`, and typed F5/F6 answers):
     `statutoryExpenses = gross × expense percent of the category` (25% general, 40% royalties
     and authors' fees; percent from parameters), then `contributions` withheld or paid.
   - rent (R3, R4A): `statutoryExpenses = 10%` of gross; R5A share applies first.
   - sales (P block): per transaction; exempt cases from чл. 13 produce an income with
     `taxable = 0` and an exemption step, still reported (appendix 5 / non-taxable list).
   - abroad (A block): not computed in the first release; an `ERROR` issue `abroad_needs_accountant`
     routes the case to the accountant hand-off (same as the A1 salary notice).
2. **Self-insured equalisation** (H16) when F3 says self-insured: the yearly table per
   `bg-social-security-self-insured`, each month with its own minimum and maximum from the
   date-ranged parameters; result in `equalisation` (rows per month) and the contributions
   still due feed step 3.
3. **Contributions** paid by the person reduce the base of the category they belong to.
4. **Total annual base** = sum of `taxable` of all non-final incomes.
5. **Reliefs** (H19) in the order of the parameters file `reliefOrder`; each one computes
   `claimed` from answers and items, `allowed` after its cap (fixed amount, % of the base,
   65% overall cap for donations); the running base never goes below 0; unused relief is lost.
6. **Tax due** = taxable base × rate (10%), rounded to 2 places.
7. **Credits**: cashless-payment relief (чл. 22б) as a credit on tax due, capped; foreign tax
   credit not in the first release.
8. **Result** = due − credits − withheld − advance paid.
9. **5% discount** (H20) only on the part due for income without withholding, when the user
   files electronically by the early deadline and pays in time; amount capped by parameter.
   `verify`
10. **Form rows** (H21): `form.yaml` maps results to rows; totals in Part IV come only from rows.

## Form model (`form.yaml`, H21)

The form is data, never code (bg-form-2001-and-appendices: row numbers change every year). Shape:

```yaml
formVersion: '2026.0.1'
taxYear: 2026
parts:                       # main form I to VI
  - id: IV
    title: { bg: ..., en: ... }
    rows:
      - { code: main.IV.tax_due, label: { bg: ..., en: ... }, from: tax.due }
  - id: III                  # derived: no rows, the engine lists the appendices that have a non-zero row
    derived: appendices
appendices:
  - id: '1'
    title: { bg: ..., en: ... }
    provisional: false       # true = numbering unconfirmed: the id goes to `verify` as form.appendix.<id> when used
    rows:
      - { code: 'app1.employer[].taxable_income', label: ..., repeat: 'incomes[category=EMPLOYMENT]', from: taxable }
      - { code: app1.total.taxable_income, label: ..., from: 'incomes[category=EMPLOYMENT].taxable', total: true }
```

- **Row fields.** `code` is stable (`main.<part>.<name>`, `app<id>.<name>`) and never an official row number;
  `label {bg,en}`; `from` is a path; `repeat` is a list path, one row per element (the code carries `[]`, the index
  replaces it, from 1; `from` is then read from each element); `total: true` adds every value the path reaches;
  `sign: to_pay|to_refund` splits the signed `tax.result` into the amount to pay or to refund; `formRow` is the
  official row number and is **left out for every row of 2026**: the skill names none, so none is invented.
- **Paths** are a small language of our own (`FormPath`), not a script: `name` (field), `name[]` (every element
  of a list), `name[field=VALUE]` (elements whose field equals VALUE), joined with dots. They read a plain tree of
  the computation (`ComputationTree`: `totalBase`, `taxableBase`, `incomes[]`, `reliefs[]`, `tax`, with the income and
  relief fields named in the contract above); nothing else is reachable and nothing is looked up by reflection.
- **Check at start.** `RulePacks.validateAtStart` loads `form.yaml` with the other pack files. The load fails the
  service start (and a test) on: an unknown field or filter field, a filter value outside a closed set (`category`),
  a path that does not reach an amount, a `[]` path that is not a total or a repeat, a `total` on a single value,
  a repeat code without `[]` (or the reverse), a duplicate code, a property the model does not know, an unknown `sign`.
  Filter values on open fields (relief `key`) are checked by a test against the relief rules.
- **Values and provenance.** Amounts are rounded half-up to 2 places at the row. `refs` of a row are those of the
  income or relief element it was read from; a row that reads totals or tax values carries the `income:<id>` refs of
  all incomes; a row that matched nothing (a relief not claimed) is `0.00` with no refs. A non-total row that reaches
  more than one value is a pack error and fails the call (the golden cases catch it).
- **Part III** is derived, not data: an appendix is attached when one of its rows is not zero.
- **2026 content.** Parts I, II and V have no rows (identity, foreign final taxes and refund details are person
  data, not computed). Part IV: total base, one row per relief, taxable base, tax due, credits, withheld, advance paid,
  to pay, to refund. Part VI: discount. Appendices 1 (employment), 3 (freelance), 4 (rent) with a repeated block per
  income and totals; 5 and 6 without rows until sales (H18) and other sources exist; **10 (reliefs, claimed and
  allowed) is provisional** (the skill marks the number `[verify]`), and numbers 7, 8, 9, 11 and 13 are not modelled.
  The relief rows in Part IV and in appendix 10 are both kept until the 2026 form shows where the reliefs go.

## Quick estimate (`POST /v1/estimate`, H23)

The anonymous estimate behind the public landing page. No case, nothing stored, nothing logged.

```json
{ "taxYear": 2026, "employmentTaxable": "18000.00", "employmentTaxWithheld": "1800.00",
  "freelanceGross": "10000.00", "rentGross": "4000.00", "rentTaxPaid": "100.00",
  "children": 1, "otherReliefs": "500.00" }
```

Every field except `taxYear` is optional; money is a string with at most 2 decimals, `children` 0 to 20. The call needs no
token: `/v1/estimate` is the only entry in `taxfiller.security.public-paths` besides the health paths, and a test checks
that every other computation path still answers 401 without a token. A bad token on it is still 401.

The year's calculator turns the numbers into a synthetic `CaseInput` (`TaxYearCalculator.estimateCase`, for 2026
`EstimateCase2026`: a resident, no public debts, none of the other reliefs; employment as one typed certificate, freelance
as F5 from private people with civil-contract expenses, rent from one person, alone) and the normal `compute` runs on it.
The answer is `{ currency, result, low, high, verify }`: `result` as in `tax.result` (below 0 a refund), `low` and `high` =
`result` minus and plus `estimate.band_percent` (provisional parameter, today 10) of the tax due, so the UI says "about".
`verify` is the computation's list plus `estimate.band_percent`, so the not-legal-advice line is always shown.

Errors (problem details): 404 `year_not_supported`, 400 `tax_year_required`, 400 `invalid_amount` (`detail` names the field,
never the value), 400 `malformed_request`. No income given is not an error: the result is `0.00`.

## Tests (skills/design/testing)

- Unit tests per step with synthetic numbers.
- Golden cases (H25): `src/test/resources/golden/2026/*.yaml`, each with `input` (a CaseInput),
  `expected` (selected result paths) and `status: engineering` until an accountant signs it off.
- Property tests (H26): tax ≥ 0; more relief never raises tax; splitting an income item in two
  changes nothing; currency of every money value = pack currency.
- No real people: identifiers in fixtures come from `packages/test-data` / `libs/validation` Synthetic.

## Decisions during build

Choices made while building H13 to H24 where the design was silent or two readings fit. The simplest
reading was taken; change them here first, then in code.

- **`details` in `CaseInput`.** The questionnaire collects no number of children, no relief amounts and no
  advance tax paid. `CaseInput` gets an optional `details` map (strings) filled by filing-service from "Your
  details": `children.count`, `children.disabled_count`, `relief.voluntary_pension`, `relief.voluntary_insurance`,
  `relief.donations.low|mid|high`, `relief.mortgage.interest`, `relief.mortgage.principal`, `relief.pension_service`,
  `relief.home_repair`, `advance.freelance`. A value that is needed and absent is never guessed: the relief is not
  applied, a WARNING `relief_detail_missing` (or `advance_tax_amount_missing`) is raised and `missing` lists a
  DETAIL with that key. Provenance refs gain `detail:<key>`.
- **Only answers that still apply count** (`Interview.effective`): a stored answer whose question no longer applies
  after an earlier answer changed is ignored. Money answers must be strings or integers; floats are refused.
- **Employment**: `gross = taxable_income + contributions_withheld`, `taxable = gross - contributions`, so the row
  equals the certificate's `taxable_income` (the certificate's taxable income is taken as already after the
  contributions `[verify]`).
- **Freelance expense category** comes from F1 only (civil and profession 25%, royalties 40%, farming 60% provisional);
  a document's own expense fields are not used. A payment slip from a payer whose `sb_45_4` is already counted
  (same `payer_eik`) is not added again (WARNING `slip_covered_by_certificate`).
- **Which income an `sb_45_4` is for** follows from the answers (freelance with F2 companies, or rent with R2 company
  or both). When both fit it cannot be told: ERROR `income_kind_ambiguous`, the item is left out.
- **Rent share** (R5A) applies to the typed rent R3 only; certificates and R4A are taken as given. Expenses are 10% of
  the share-adjusted gross row.
- **Employer-applied relief.** With `reconciliation_done` and `annual_tax_base`, the employer's relief is
  `taxable_income - annual_tax_base`, summed over certificates. The computation starts from the pre-relief income,
  records a relief row `employer_applied`, and gives each relief an `alreadyApplied` part (in `reliefOrder`), so the
  base falls by `max(employer relief, reliefs claimed)` and nothing is applied twice. `Relief` has the extra field
  `alreadyApplied`.
- **Percentage caps** (10% pension and insurance, 5/15/50% and 65% donations) use the running base at the moment the
  relief is applied. Donation recipient classes are named `low`, `mid`, `high` after their cap.
- **Public debts.** Parameter `relief.blocked_by_public_debts` (provisional) lists the blocked reliefs: children and
  children with disabilities. S4 "yes" blocks (WARNING `relief_blocked_public_debts`), "not sure" blocks until clear
  (WARNING `public_debts_unsure`). The same parameter style would hold more reliefs once confirmed.
- **Unknown amount in the parameters.** The skill gives no amount for children with disabilities (чл. 22г): the
  parameter has `value: null, provisional: true`; the relief is not applied (WARNING `relief_parameter_unknown`).
- **Cashless credit** (L8 "yes") = 1% of the tax due, capped, never above the tax due; "not sure" is not applied.
- **5% discount.** Offered (`eligible`) when the result is to pay, S4 is "no" and some tax is for income without
  withholding; the base is `min(result, due x share of taxable base without withholding)`; amount is
  `discount.rate` of it, capped. Filing electronically and paying by 31 March is the person's part: the engine has no
  clock and does not check dates.
- **Steps** carry `refs` as well as `inputs`: income steps are `income.<income id>`, then `base.total`, one
  `relief.<key>` per relief, `base.taxable`, `tax.due`, `credit.cashless`, `tax.result`, `discount`.
- **Responses.** `validate` and `missing` also echo `currency`. `equalisation` is `null`. `Computation` has the extra
  field `appendices` (form Part III) and a form row has `label` and `refs` besides `code` and `value`.
- **`missing` QUESTION** lists every applicable question without a valid answer, in questionnaire order; DOCUMENT
  lists required documents with fewer confirmed items than needed; DETAIL comes from the calculator.
- **Scope hooks.** ERROR `abroad_needs_accountant` (S1 abroad), ERROR `sales_needs_accountant` (a sale not shown
  exempt by P2/P3/P3A/P6; shares and other things always count as taxable), WARNING `equalisation_not_computed`
  (F3 "yes"), ERROR `non_resident_not_supported` (S2 "no"), WARNING `resident_unsure`. ERROR `answer_missing`
  when an answer the computation needs is absent.
- **Pack version** is not bumped: `parameters.yaml` and `messages.yaml` are new files of 2026.0.4, which has not
  opened yet. Texts are in `messages.yaml`, appendix numbers are `reference` parameters (the form model of H21
  will replace them).
- **Form model (H21).** The row model, the path language and the checks are described in "Form model". Choices: a
  zero row is listed, not left out, so the form shows every row of a part; the appendix numbers of the income
  categories stay as `appendix.*` parameters (they feed `Income.appendix`); the signed result is split into two rows
  (`to_pay`, `to_refund`) because the form has separate rows for them; reliefs appear in Part IV (one row each) and in
  provisional appendix 10 (claimed and allowed).
- **Estimate (H23).** `otherReliefs` is counted as a voluntary pension contribution (questionnaire L4), the most
  common relief and one with a cap (10% of the base), so the estimate does not promise more than the law allows.
  A year's question keys appear only in that year's `EstimateCase<year>`; the service and controller know none.
  The band is a percentage of the tax due, not of the result, so it does not collapse to nothing when the result is 0.

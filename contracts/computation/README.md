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
| Form model | `form.yaml` | main form and appendices as rows; each row = `code`, label `{bg,en}`, `from` (a result path) |
| Calculator | `bg.taxfiller.engine.rules.y2026.Calculator2026` | the order of steps for that year; implements `TaxYearCalculator`; reads every number from `parameters.yaml` |

Service code (controllers, the interview, filing) never contains a rate, an amount or an article.
A test fails the build when a calculator file contains a decimal literal other than 0, 1 or 100.
The parameters file is part of the pack version: changing a number is a new pack version.

## Money

- `BigDecimal` throughout, never floating point; JSON carries money as strings `"1234.50"`.
- Currency comes from the pack (`EUR` for 2026, `BGN` for 2025) and is echoed in every response.
- Intermediate values keep full scale. A value is rounded to 2 places, half-up, only where it
  becomes a form row, and the next step uses the rounded row (the form is what is filed). `verify`

## Endpoints (internal, bearer JWT; caller is filing-service)

| Endpoint | Body | Returns |
| --- | --- | --- |
| `POST /v1/{year}/compute` | `CaseInput` | `Computation` |
| `POST /v1/{year}/validate` | `CaseInput` | `{ issues: [Issue] }` only (cheap, used on every answer) |
| `POST /v1/{year}/missing` | `CaseInput` | `{ missing: [Missing] }` (H24) |
| `POST /v1/estimate` | `EstimateInput` (no case, no auth beyond the BFF's anonymous rate limit) | `{ currency, result, low, high, verify }` |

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
  "formRows": [ { "code": "A1.R1.employer_income", "value": "18000.00" } ],
  "steps": [ { "id": "base.total", "label": { "bg": "…", "en": "…" }, "value": "24000.00",
               "article": "ЗДДФЛ чл. 24", "inputs": ["inc-1", "inc-2"] } ],
  "issues": [ { "severity": "ERROR|WARNING", "code": "…", "refs": ["…"], "text": { "bg": "…", "en": "…" } } ],
  "verify": ["children.amount.one", "rate.final.interest"]
}
```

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
- **Responses.** `validate` and `missing` also echo `currency`. `formRows` is `[]` until H21. `equalisation` is `null`.
- **`missing` QUESTION** lists every applicable question without a valid answer, in questionnaire order; DOCUMENT
  lists required documents with fewer confirmed items than needed; DETAIL comes from the calculator.
- **Scope hooks.** ERROR `abroad_needs_accountant` (S1 abroad), ERROR `sales_needs_accountant` (a sale not shown
  exempt by P2/P3/P3A/P6; shares and other things always count as taxable), WARNING `equalisation_not_computed`
  (F3 "yes"), ERROR `non_resident_not_supported` (S2 "no"), WARNING `resident_unsure`. ERROR `answer_missing`
  when an answer the computation needs is absent.
- **Pack version** is not bumped: `parameters.yaml` and `messages.yaml` are new files of 2026.0.4, which has not
  opened yet. Texts are in `messages.yaml`, appendix numbers are `reference` parameters (the form model of H21
  will replace them).

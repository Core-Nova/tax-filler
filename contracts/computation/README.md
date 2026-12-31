# Computation contract (tax-engine)

How tax-engine turns a case (answers + confirmed document items) into the annual result, the
form rows and the list of what is still missing. Items H13 to H24 build it; filing-service and the
BFF call it in phase M. Engineering reference, not legal advice: every rule and parameter marked
`verify` must be checked against the law and the year's form instructions before the year opens.

## Where the rules live

A tax year's **rule pack** is everything under `services/tax-engine/src/main/resources/rulepacks/<country>/<year>/` (CY02; BG only today)
plus one calculator class for that year:

| Part | File | Holds |
| --- | --- | --- |
| Questions | `questions.yaml` | the interview (exists) |
| Documents | `documents.yaml` | which documents, field meaning (exists) |
| Parameters | `parameters.yaml` | every number: rates, expense percentages, relief amounts and caps, insurable income by date range, thresholds. Each entry has `key`, `value`, `unit` (the pack's currency from `pack.yaml` such as `EUR` (CY06: no other currency), `percent`, `count`, `list`, `reference`), `article`, `provisional` (true = `verify`), and optional `validFrom`/`validTo` |
| Form model | `form.yaml` | main form parts I to V and the appendices as rows; each row = `code`, label `{bg,en}`, `from` (a path into the computation); see "Form model" below |
| Calculator | `bg.taxfiller.jurisdictions.bg.y2026.Calculator2026` (module jurisdictions/bg, CY04) | the order of steps for that year; `Bg2026Calculator` implements libs/jurisdiction's `TaxCalculator`; reads every number from `parameters.yaml` |

Service code (controllers, the interview, filing) never contains a rate, an amount or an article.
A test fails the build when a calculator file contains a decimal literal other than 0, 1 or 100.
The parameters file is part of the pack version: changing a number is a new pack version.

## Money

- `BigDecimal` throughout, never floating point; JSON carries money as strings `"1234.50"`.
- Currency comes from the pack (`EUR` for 2026, `BGN` for 2025) and is echoed in every response.
- Intermediate values keep full scale. A value is rounded to 2 places, half-up, only where it
  becomes a form row, except the two rows the form cuts down to whole units (Part IV rows 11 and 12, `Money.wholeDown`:
  1000.31 and 1000.95 both give 1000; whole euros for 2026 is `[verify]`), and the next step uses the rounded row (the form is what is filed). `verify`

## Endpoints (internal, bearer JWT; caller is filing-service; the estimate is public)

| Endpoint | Body | Returns |
| --- | --- | --- |
| `POST /v1/{country}/{year}/compute` | `CaseInput` | `Computation` |
| `POST /v1/{country}/{year}/validate` | `CaseInput` | `{ issues: [Issue] }` only (cheap, used on every answer) |
| `POST /v1/{country}/{year}/missing` | `CaseInput` | `{ missing: [Missing] }` (H24) |
| `POST /v1/estimate` | `EstimateInput` (no case, **no token**; the BFF rate-limits it for anonymous visitors) | `{ currency, result, low, high, verify }` (H23, see "Quick estimate") |

`explain` is not a separate call: every `Computation` carries its `steps`.

### CaseInput

```json
{
  "packVersion": "2026.0.4",
  "answers": { "S1": ["employed", "rent"], "R3": "6000.00" },
  "items": [
    { "id": "uuid", "docType": "sb_45_1", "source": "SCANNED", "fields": { "taxable_income": "18000.00", "tax_total": "1800.00", "employer_eik": "…" } }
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
      "taxable": "18000.00", "taxWithheld": "1800.00", "advancePaid": "0.00" },
    { "id": "inc-2", "category": "FREELANCE", "appendix": "3", "refs": ["item:uuid"],
      "gross": "8000.00", "statutoryExpenses": "2000.00", "contributions": "0.00",
      "taxable": "6000.00", "taxWithheld": "600.00", "advancePaid": "0.00",
      "code": "307", "expenseRate": "25", "payerEik": "000000000", "payerName": "…" }
  ],
  "totalBase": "24000.00",
  "totalReliefs": "…",
  "reliefs": [
    { "key": "children", "article": "ЗДДФЛ чл. 22в", "claimed": "…", "allowed": "…", "refs": ["answer:S3", "item:uuid"],
      "remainder": "…" }
  ],
  "taxableBase": "…",
  "tax": { "rate": "10", "due": "…", "withheld": "…", "advancePaid": "…", "credits": "…",
           "afterDeductions": "…", "result": "-412.50", "discount": { "eligible": false, "amount": "0.00", "toPayAfter": "0.00" } },
  "transfers": [],
  "securities": null,
  "equalisation": null,
  "partI": { "selfInsured": false },
  "formRows": [ { "code": "app1.employer[1].taxable_income", "label": { "bg": "…", "en": "…" },
                  "value": "18000.00", "refs": ["item:uuid"] } ],
  "appendices": ["1", "10"],
  "attachments": [ { "id": "2005", "partIIIRow": "15", "title": { "bg": "…", "en": "…" } } ],
  "steps": [ { "id": "base.total", "label": { "bg": "…", "en": "…" }, "value": "24000.00",
               "article": "ЗДДФЛ чл. 24", "inputs": ["inc-1", "inc-2"] } ],
  "issues": [ { "severity": "ERROR|WARNING", "code": "…", "refs": ["…"], "text": { "bg": "…", "en": "…" } } ],
  "verify": ["children.amount.one", "rate.final.interest"]
}
```

- `formRows` come from `form.yaml` (H21): rows of the main form and of every appendix, in model order; a row for
  a value that is zero is still listed (the form shows it), repeated rows exist only for the items that exist.
  `appendices` is form Part III: the ids of the appendices with at least one non-zero row. `attachments` is the rest of
  Part III (FX08): образец 2004 as row 14.1 when the person has an insurable income (a self-insured person with an equalisation),
  the declaration of form 2005 as row 15 when the children relief is claimed in this return (allowed above what the employer
  already applied), form 2006 as row 16 likewise for `children_disabled`; rows 14.2, 17 and 18 are the person's own documents and
  are not derived. `partI.selfInsured` is item 9 of Part I (answer F3); item 10 (чл. 40, ал. 5 ЗЗО) is not asked and not in the computation.
- `tax.result` < 0 is a refund, > 0 is to pay. It is rounded to 2 places (cents stay here; only the form rows 11 and 12 are
  cut down to whole units). `totalReliefs` is form Part IV row 2 (= `totalBase` - `taxableBase`, cashless credit not in it);
  `tax.afterDeductions` is row 7, `tax.withheld` row 6, `tax.advancePaid` row 8.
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
   - employment (`sb_45_1`, образец № 1 по чл. 45, ал. 1; DX01 to DX04): one income per certificate row, `gross` =
     column 5 (`taxable_income`, **before** contributions), `contributions` = columns 6 to 8 (`contributions_withheld`),
     `taxable = gross - contributions` (certificate row 2; code 103: 10% of it, row 5), `taxWithheld` = row 20
     (`tax_total`). The relief rows 7 to 14 are reliefs the employer applied, by type (step 5).
   - business and rent from payers' documents (DX06 to DX08; `PayerDocuments2026`, `IncomeCodes2026`): the
     certificate under чл. 45, ал. 5 (`sb_45_5`, образец № 3) gives one income per filled column (301 | 302 to 305 |
     306 and 307 | 401 to 403: row 1 gross, row 2 contributions, row 3 tax under чл. 43, row 4 tax under чл. 44); a
     payment slip (`smetka_izplateni_sumi`, образец № 3а) one income per slip, its code group from the rate of row 2
     (10% rent, 25%, 40%, 60%; within one unit). Every income carries `code`, `expenseRate` and the payer's `payerEik`
     and `payerName`; `statutoryExpenses = gross × expense.code.<code>` (60% 301/3011; 40% 302 to 305 and 3061; 25% 306,
     307; 10% 401 to 403). Codes 401 to 403 are category `RENT` (Appendix 4, no contributions), the rest `FREELANCE`.
   - typed freelance income: the entries `own_business_income` (DX16), one income per entry with its own code; else F5
     with the code of F1 (civil 307, profession 306, lawyer 3061, royalties 304, farming by F1A: registered 301, other 302,
     forest 303). F1 is multi-choice since pack 2026.0.10: with several kinds and no entries, F5 is not guessed (ERROR
     `income_kinds_need_split`).
   - other sources, чл. 35 (DX16; `OtherSources2026`): category `OTHER`, appendix 6, one income per filled row of
     `sb_45_7` (codes 601, 603, 604, 605, 606; row 6 tax on the first) and per `other_income` entry. `taxable = gross`: no
     statutory expenses, no contributions (handbook 2026, fiche II.III.12); `taxWithheld` is the advance tax under чл. 44а;
     `expenseRate` is absent.
   - the NRA statement (DX15; `NraStatement2026`): the rows no payer document covers, last in `incomes` (see "NRA
     statement" below).
   - rent from a private person (R3, R4A): code 401, 10% of gross; R5A share applies first.
   - sales (P block, H18, DX13, DX14): every sale is a `transfers[]` entry for appendix 5, taxed or exempt (still
     reported), with its Appendix 5 `code`. **Property** (`PropertySales2026`, Table 1; `notary_deed` item: `sale_price`,
     `acquisition_cost`, `acquired_by`, `share`, `instalments`, `received_in_year`, `income_code`, `sale_date`,
     `acquisition_date`, optional `holding`, `home`, `land`, `currency`): `acquired_by` inheritance or restitution is
     exempt whatever the holding period and uses no slot (`inherited`, чл. 13, ал. 1, т. 26); otherwise one home held
     over 3 years and up to two other properties held over 5 years (land: any number) are exempt (чл. 13, ал. 1, т. 1),
     the holding period from `holding`, else the deed's two dates ("more than" 3 or 5 years), else P2 when there is one
     property. `share` ("1/2", "50", "50%"; empty = whole) applies to price and cost; a gift has cost 0 (чл. 33, ал. 6,
     т. 3). Taxed: col. 5 `gain = price - cost`, col. 6 `statutoryExpenses` = 10% of a positive gain (чл. 33, ал. 1),
     col. 9 `taxable` = gain - expenses (never below 0); code 502 (`instalments` or `income_code` 502): `taxable` =
     (gain - expenses) × `received` / price (чл. 33, ал. 7), the income being `received` with the rest as expenses.
     One `TRANSFER` income per taxed property (code 501: gross price, expenses cost + 10%). **Financial assets**
     (`SecuritiesSales2026`, Table 2; `broker_statement` items, one per trade: `asset_kind`, `income_code`, `proceeds`,
     `cost`, `trade_date`, `venue`, `regulated_market`, `currency`): code 508 (shares, government securities, bonds,
     derivatives, other), 5082 (crypto), 509 (forex) from `asset_kind`, else the typed `income_code`, else 508.
     `regulated_market` exempts only shares/fund units and government securities (and lots without a kind, as before)
     (чл. 13, ал. 1, т. 3, § 1, т. 11 ДР; it stands for a regulated or a growth market, a fund redemption and a tender offer, L3-03); on another kind it is WARNING `regulated_market_not_exempt` and the lot is taxed.
     The taxed lots make `securities` (rows per code with `proceeds`, `cost`, `gains`, `losses`; `gains`, `losses`, `net`
     = gains - losses never below 0 across all codes, `expenses` = 10% of `net`, `taxable` = net - expenses; чл. 33, ал. 3
     and 4) and one `TRANSFER` income (gross Σ proceeds, expenses Σ cost + `expenses`). Taxed gains join the base at the
     annual rate.
   - abroad (A block): not computed in the first release; an `ERROR` issue `abroad_needs_accountant`
     routes the case to the accountant hand-off (same as the A1 salary notice).
2. **Self-insured equalisation** (H16) when F3 says self-insured: the yearly table per
   `bg-social-security-self-insured`, each month with its own minimum and maximum from the
   date-ranged parameters; result in `equalisation` (rows per month) and the contributions
   due for the year feed step 3 (they come off the freelance incomes). See "Decisions during build".
3. **Contributions** paid by the person reduce the base of the category they belong to.
4. **Total annual base** = sum of `taxable` of all non-final incomes.
5. **Reliefs** (H19) in the order of the parameter `relief.order` (чл. 18, 19, 20, 22в, 22г, then donations, mortgage interest and home repair: our choice, provisional, because чл. 21 orders the tax bases and not the reliefs, L3-14; the home repair cap is per home and shared by co-owners: the person takes the whole cap, or the part named in answer L9C when another co-owner claims; the conditions of чл. 22е, ал. 1 are L9E (work by a person or firm resident in Bulgaria or the EU/EEA), L9F (the home is not in a trader's enterprise) and L9G (not related to whoever did the work), and the relief is left out while one is not met; FX11, DX11); each one computes
   `claimed` from answers and items, `allowed` after its cap (fixed amount, % of the base,
   65% overall cap for donations); the running base never goes below 0; unused relief is lost, except the children
   reliefs of a first parent: their unused part is `remainder`, for the other parent (DX21, see "Decisions during build").
6. **Tax due** = taxable base × rate (10%), rounded to 2 places.
7. **Credits**: cashless-payment relief (чл. 22д) as a credit on tax due, capped; foreign tax
   credit not in the first release.
8. **Result** = row 7 (due − credits − withheld, may be negative) − advance paid (row 8, only the person's own payments).
9. **5% discount** (H20, чл. 53, ал. 6) = 5% of the whole tax to pay (form Part IV row 9), when the user
   files electronically by the early deadline and pays in time; amount capped by parameter.
   `discount.toPayAfter` is row 11 before the form cuts it down to whole units (to pay minus discount, 0 when nothing is to pay).
   `verify`
10. **Form rows** (H21): `form.yaml` maps results to rows; totals in Part IV come only from rows.

## Form model (`form.yaml`, H21)

The form is data, never code (bg-form-2001-and-appendices: row numbers change every year). Shape:

```yaml
formVersion: '2026.4.0'
taxYear: 2026
parts:                       # main form I to V
  - id: IV
    title: { bg: ..., en: ... }
    rows:
      - { code: main.IV.tax_due, formRow: '4', label: { bg: ..., en: ... }, from: tax.due }
      - { code: main.IV.to_refund, formRow: '12', label: { bg: ..., en: ... }, from: tax.result, sign: to_refund, round: whole_down }
    external:                # rows of the form that others fill (12.1 to 12.4): code, formRow, label, no value
      - { code: main.IV.refund_to_account, formRow: '12.1', label: { bg: ..., en: ... } }
  - id: III                  # derived: no rows, the engine lists the appendices that have a non-zero row
    derived: appendices
attachments:                 # documents of Part III rows 14.1, 15, 16 that are not appendices
  - id: '2004'
    partIIIRow: '14.1'
    title: { bg: ..., en: ... }
    attachedWhen: 'equalisation[].insurableIncome'   # listed when the amounts this path reaches add up to more than 0
    rows: [ { code: att2004.balance, label: ..., from: 'equalisation[].balance', total: true } ]
appendices:
  - id: '1'
    title: { bg: ..., en: ... }
    provisional: false       # true = numbering unconfirmed: the id goes to `verify` as form.appendix.<id> when used
    rows:
      - { code: 'app1.employer[].taxable_income', label: ..., repeat: 'incomes[category=EMPLOYMENT]', from: gross }
      - { code: app1.total.base, label: ..., from: 'incomes[category=EMPLOYMENT].taxable', total: true }
```

- **Row fields.** `code` is stable (`main.<part>.<name>`, `app<id>.<name>`) and never an official row number;
  `label {bg,en}`; `from` is a path; `repeat` is a list path, one row per element (the code carries `[]`, the index
  replaces it, from 1; `from` is then read from each element); `total: true` adds every value the path reaches;
  `sign: to_pay|to_refund` splits the signed `tax.result` into the amount to pay or to refund; `round: whole_down` cuts
  the amount down to whole units (the form's own rule, `Money.wholeDown`, never half-up; omitted = 2 places half-up);
  `formRow` is the official row number: Part IV rows `1` to `12` from the BGN edition of form 2001 (service 298 of the
  government register); since form 2026.8.0 (DX17) also rows of Appendices 1, 3 and 10 as `<part>.<row>` of their 2025
  editions (`II.7`, `II.10`, `VIII.6.5`, `IX.11`), only where one official row holds exactly our value (the column is in
  the label). **Re-check every `formRow` against the 2026 forms in January 2027.** It is part of the form model, not of
  the `formRows` output. Appendices 4, 5 and 6 have none yet.
  `external` (on a part) lists rows the engine does not compute, the person's own choices and data that filing-service and
  submission-service fill (Part IV rows 12.1 to 12.4); they share the code space and have no value in `formRows`.
- **Paths** are a small language of our own (`FormPath`), not a script: `name` (field), `name[]` (every element
  of a list), `name[field=VALUE]` (elements whose field equals VALUE), joined with dots. They read a plain tree of
  the computation (`ComputationTree`: `totalBase`, `taxableBase`, `incomes[]`, `transfers[]` (with `code`), `appendix5`
  (`table1[]`: taxed properties with `code`, `price`, `cost`, `difference`, `expenses`, `received`, `taxable`; `table2[]`: per
  code `code`, `proceeds`, `cost`, `gains`, `losses`; `table2Total[]`: none or one with the sums and `net`, `expenses`,
  `taxable`), `equalisation[]` (none or one element, so
  its rows are 0.00 for a person who is not self-insured), `reliefs[]` (also `inReturn` = allowed less what the employer already applied), `tax`, `appendix3` (sums of the freelance incomes: `income` = Part II row 6, `advanceContributions` = row 7, `finalContributions` = row 8 (2025 edition; the 2017 one had 7, 8, 9); `payers[]` = one element per payer EIK and code of the freelance incomes with a payer document (`eik`, `name`, `code`, `gross`, `refs`) and `others[]` = per code the incomes without one (`code`, `gross`, `refs`), for Part I), with the income and relief fields named in
  the contract above); nothing else is reachable and nothing is looked up by reflection.
- **Check at start.** `RulePacks.validateAtStart` loads `form.yaml` with the other pack files. The load fails the
  service start (and a test) on: an unknown field or filter field, a filter value outside a closed set (`category`, `kind`),
  a path that does not reach an amount, a `[]` path that is not a total or a repeat, a `total` on a single value,
  a repeat code without `[]` (or the reverse), a duplicate code, a property the model does not know, an unknown `sign` or `round`, a `round` on a repeated row, an `external` code that repeats a row code.
  Filter values on open fields (relief `key`) are checked by a test against the relief rules.
- **Values and provenance.** Amounts are rounded half-up to 2 places at the row (`round: whole_down` rows are cut down). `refs` of a row are those of the
  income or relief element it was read from; a row that reads totals or tax values carries the `income:<id>` refs of
  all incomes; a row that matched nothing (a relief not claimed) is `0.00` with no refs. A non-total row that reaches
  more than one value is a pack error and fails the call (the golden cases catch it).
- **Part III** is derived, not data: an appendix is attached when one of its rows is not zero.
- **2026 content (form structure of FX05 to FX07 and FX10).** Parts as on the official form: I (taxpayer data) and II
  (data of the proxy or legal representative, filled when an accountant or legal representative files) have no
  engine rows: filing-service and submission-service fill them from the details (т. 9 self-insured and т. 10 under
  чл. 40, ал. 5 ЗЗО come with FX09); III is derived; V (cross-border tax schemes, чл. 143я ДОПК) is a title, the product
  does not support it; there is no Part VI. Part IV is exactly rows 1 to 12: `main.IV.total_base` (1), `reliefs_total` (2,
  = Appendix 10 Part IX row 11 column 4 in the 2025 edition, no cashless relief), `taxable_base` (3), `tax_due` (4), `cashless_relief` (5),
  `tax_withheld` (6), `tax_after_deductions` (7), `advance_paid` (8), `to_pay` (9), `discount` (10),
  `to_pay_after_discount` (11, whole units down), `to_refund` (12, whole units down); 12.1 to 12.4 are `external`. The relief
  rows left Part IV for appendix 10 (claimed and allowed per relief, `app10.<relief>.employer` = the part an employer applied, the total
  `app10.total.allowed` and Part X `app10.cashless.credit`, the amount of the relief: non-zero exactly when it is granted).
  Appendices 1 (employment), 3 (freelance), 4 (rent) with a repeated block per income and totals (appendix 3 also carries
  the rows that reduce the base, see below); appendix 5 (form 2026.6.0, DX13, DX14) has Table 1 repeated per taxed property
  (`app5.t1.sale[].price|cost|difference|expenses|received|taxable` over `appendix5.table1[]`, total `app5.t1.total`), Table 2
  rows per code (`app5.t2.508|5082|509.proceeds|cost|gains|losses` over `appendix5.table2[code=…]`), rows 4 to 7
  (`app5.t2.total.*`, `app5.t2.net`, `app5.t2.expenses`, `app5.t2.taxable` over `appendix5.table2Total[]`, none or one
  element), Part II row 1 `app5.total.taxable`, and the list of every sale with its exempt gain (`app5.transfer[]`, not rows of
  the official form); 6 (form 2026.7.0, DX16, provisional: `app6.income[].gross|tax_withheld` over `incomes[category=OTHER]`,
  per code `app6.601|603|604|605|606.income`, totals `app6.total.taxable` and `app6.total.tax_withheld`); 8 (foreign final
  taxes, which belong there and not in a Part II) has no rows yet; **10 (образец
  2010) is confirmed** and no longer provisional. Numbers 2, 7, 9, 11, 12 and 13 are not modelled.
  **Appendix 3 by income code (DX07, form 2026.4.0).** Part II per expense column: `app3.II.c60.*`, `app3.II.c40.*`,
  `app3.II.c25.*` (`income` row 1, `expenses` row 4; filters `incomes[expenseRate=60|40|25]`). Part I: repeated
  `app3.I.payer304[].amount` and `app3.I.payer307[].amount` over `appendix3.payers[code=304|307]` (the EIK, name and
  code are on the incomes the row's refs name: `payerEik`, `payerName`, `code`), and `app3.I.other304`, `app3.I.other307`
  (totals of incomes of those codes without a payer document, typed F5). An income without a code is in no Part I row.
  **Appendix 3 and form 2004 (FX09).** The yearly equalisation table (H16) is the statement образец 2004, an attachment with
  rows `att2004.*` (activity income, insurable income, pension and health due, contributions due, advance paid, balance), no
  longer rows of appendix 3. Appendix 3 keeps `app3.total.income_before_contributions` (row 7), `app3.contributions.advance_or_withheld`
  (row 8), `app3.contributions.final` (row 9) and `app3.total.taxable` (the annual base). Mapping: the engine takes the whole
  contributions of the year off the freelance incomes (withheld by payers, plus the full yearly amount due from the equalisation).
  Row 9 is the positive balance of the equalisation (the final top-up from form 2004; 0 when the person overpaid, never negative);
  row 8 is every other contribution taken off (withheld by payers, advance paid, or the part of the yearly total the advance covers).
  So row 8 + row 9 = what was taken off and row 7 - row 8 - row 9 = the annual base the engine uses (equal unless the
  contributions exceed the income of a single income line, where the engine floors that line at 0 and the form floors the total). Row 10
  (contributions paid abroad) has no row: no question asks for them. The income is not split by expense column (60 / 40 / 25 percent)
  and Part III (payers of codes 304 and 307) is not modelled: the computation holds one statutory-expense amount per income, with no
  income code or payer. Every row number is the 2017 edition's and is `[verify]` (the current main form puts the annual base at row 10, not 11).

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

The year's calculator turns the numbers into a synthetic `CaseInput` (`TaxCalculator.estimate` of the country adapter, for 2026
`EstimateCase2026`: a resident, no public debts, none of the other reliefs; employment as one typed certificate, freelance
as F5 from private people with civil-contract expenses, rent from one person, alone) and the normal `compute` runs on it.
The answer is `{ currency, result, low, high, verify }`: `result` as in `tax.result` (below 0 a refund), `low` and `high` =
`result` minus and plus `estimate.band_percent` (provisional parameter, today 10) of the tax due, so the UI says "about".
`verify` is the computation's list plus `estimate.band_percent`, so the not-legal-advice line is always shown.

Errors (problem details): 404 `year_not_supported`, 400 `tax_year_required`, 400 `invalid_amount` (`detail` names the field,
never the value), 400 `malformed_request`. No income given is not an error: the result is `0.00`.

## Tests (skills/design/testing)

- Unit tests per step with synthetic numbers.
- Golden cases (H25): `src/test/resources/golden/BG/2026/*.yaml`, each with `input` (a CaseInput),
  `expected` (selected result paths) and `status: engineering` until an accountant signs it off.
- Property tests (H26): tax ≥ 0; more relief never raises tax; splitting an income item in two
  changes nothing; currency of every money value = pack currency.
- No real people: identifiers in fixtures come from `packages/test-data` / jurisdictions/bg's test fixture `testing.Synthetic`.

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
- **Relief documents (DX11, DX12).** A relief made of documents lists them in `reliefs[].documents` (left out when
  empty): `{id, refs, number, date, issuerEik, amount}`. **Home repair** (чл. 22е) reads `home_repair_invoice` items: the
  relief counts `labour_amount` (the labour paid), summed over the documents before the cap; `amount` of each document is
  `total_amount` when given (Appendix 10 Part VIII т. 6.5, the total paid by the document), else the labour; a total below
  the labour gives WARNING `relief_document_part_above_total`. Without such items the detail `relief.home_repair` still
  works; with neither, WARNING `relief_detail_missing` (the document is listed as required when L9 is yes). The
  conditions of чл. 22е, ал. 1 are answers L9E (т. 3: the work was done by a person or firm resident in Bulgaria or another
  EU/EEA state), L9F (т. 4: the home is not included in the enterprise of a person trading as a trader under the Commercial
  Act) and L9G (т. 6: the person and whoever did the work are not related): a firm may do the work. **Mortgage interest**
  (чл. 22а) reads `mortgage_bank_certificate` items: the relief is the sum of `interest_on_limit` (interest paid in the
  year on the first EUR 51 129.19 of the principal, as the bank certifies; Appendix 10 Part V т. 8), `claimed` is the sum
  of `interest_total` where given; the details `relief.mortgage.*` are then not read and `relief.mortgage.principal_cap`
  is not used. Form rows: `app10.V.certificate[].interest` and `app10.VIII.document[].amount`, one per document; the
  number, date and EIK are in `documents`. The issuer's name and personal number (`issuer_name`, `issuer_egn`) stay in
  filing-service: `*_name` and `*_egn` fields never reach the engine. **Spouse (DX12b, pack 2026.0.11):** чл. 22а, ал. 3 grants
  the relief only when the spouse does not use it for the year, never split; L7B (asked when L7 and L7A are yes) "no" lets
  it through, "yes" leaves it out with WARNING `relief_spouse_claims`, "not sure" with `relief_answer_unsure`, no answer is
  ERROR `answer_missing`; `mortgage_bank_certificate` is listed and required only with L7B "no". The spouse's names and
  personal number (Part V т. 6) and the repaired home's address (Part VIII т. 3) are filing-service details (`spouse`,
  `repairedHome`, sealed): the engine never receives them. **Only home (DX21, pack 2026.0.12):** чл. 22а, ал. 1, т. 3 (Part
  V т. 5) needs the mortgaged home to be the family's only home in the year; ownership counts, not use, and the family is
  the spouses and their minor children, each alone, jointly or in marital community, any share (2026 handbook fiche
  II.II.6). L7C (asked when L7 and L7A are yes, after L7B) "no" lets the relief through, "yes" leaves it out with WARNING
  `relief_other_home`, "not sure" `relief_answer_unsure`, no answer ERROR `answer_missing`; each condition not met (L7C,
  L7B) is reported at once. `mortgage_bank_certificate` is required only with L7C "no" and L7B "no". Golden 71.
- **Children reliefs shared with the other parent (DX21, pack 2026.0.12, form 2026.9.0).** чл. 22в, ал. 4 and чл. 22г,
  ал. 4 (Appendix 10 instructions, forms 2005 and 2006, handbook fiches II.II.7 and II.II.8): when a relief is higher than
  the parent's bases, the difference may be used by the other parent in their own return; together never more than the
  full amount. **First parent** (L1 "no"): `claimed` is the full amount (Part VI row 5, Part VII row 4); when the base runs
  out, `allowed` (Part IX rows 7 and 8, column 4) is lower and the difference within the cap is the relief's `remainder`,
  with WARNING `relief_remainder_children` / `relief_remainder_children_disabled` whose text names the remainder and the
  amount used (what the other parent enters). **The other parent** (L1 "partly"): L1A (children) and L1B (asked when L2 is
  yes) are what the first parent used (Part VI row 4, Part VII row 3) = `usedByOther`; `claimed` = full amount − used,
  never below 0 (a used amount above the full one: WARNING `relief_used_by_other_above_full`); a missing L1A or L1B is
  ERROR `answer_missing` and that relief waits. A parent using a remainder passes nothing back. The other parent's names
  stay in "Your details" (form 2005); the engine gets amounts only. Form rows `app10.children.used_by_other` (VI.4),
  `app10.children.claimed` (VI.5), `app10.children.allowed` (now IX.7), `app10.children.remainder` (no form row), the same
  for `children_disabled` (VII.3, VII.4, IX.8). `[verify]`: the instructions compare the relief with the sum of the bases;
  the engine takes the part the base could not take after the reliefs before it in `relief.order` (Part IX column 3 − column 4).
  Goldens 50, 69, 70.
- **Donations from documents (J08).** `DonationsRelief` reads `donation` items (`recipient_class` low, mid or high, and
  `amount`; one per donation) and sums the amounts per class before the class caps (5%, 15%, 50% of the total base) and
  the 65% overall cap. Items win over `relief.donations.low|mid|high` in the details, which still work when there is
  no `donation` item. A bad class or missing amount: `item_field_missing` on that item, not counted. No donation at
  all: `relief_detail_missing`, and the required `donation` document is listed as missing (no DETAIL entry). Refs: `item:<id>`.
- **Only answers that still apply count** (`Interview.effective`): a stored answer whose question no longer applies
  after an earlier answer changed is ignored. Money answers must be strings or integers; floats are refused.
- **Employment** (the certificate is the source of truth, docs/legal/documents-check-2026-11.md findings 1, 3, 8):
  - `gross` = column 5 "Облагаем доход" (before contributions), `contributions` = columns 6 to 8, `taxable = gross -
    contributions`: certificate row 2 and Appendix 1 Part II row 6. Appendix 1 shows `gross` as the taxable income (row 1)
    and `taxable` as the base (`app1.employer[].base`, `app1.total.base`).
  - Income code (`income_code`, column 2, empty = 101; parameter `employment.codes`): 101 and 102 as above (102, a
    partner's personal work, is not in the employer's reconciliation, rows 2 and 6 leave it out; the final contributions
    of образец 2004 for it, Appendix 1 row 4, are not modelled); 103 (seafarer): the base is
    `employment.seafarer_base_percent` (10%, provisional) of column 5 less contributions (certificate row 5, Appendix 1
    Part II column 5 row 6). Another code: ERROR `item_field_missing`, the item is left out.
  - Tax withheld = row 20 `tax_total` ("Общ размер на удържания данък", column 9 + row 18 - row 19; Appendix 1 Part III
    row 1 takes "the last row of the certificate"), never column 9 `advance_tax` alone, except on a certificate from an
    employer that is not the main one with no row 20 (row 20 equals column 9 there). Items confirmed earlier may carry the
    deprecated `tax_withheld` (read as `tax_total`) and `reconciliation_done` (read as `main_employer`).
  - Other employers on a main employer's certificate (`other_1_*`, `other_2_*`: EIK, code, column 5, columns 6 to 8) become
    incomes of their own with the main certificate's ref and no tax (their column 9 is inside its row 20). A separate
    certificate from the same EIK (same year) is then not counted: WARNING `employer_income_on_main_certificate` when its
    column 5 agrees within one unit, WARNING `duplicate_employer_income` when it does not or when several certificates list
    it; the main employer's rows win. Two certificates of one EIK and year: the first counts, `duplicate_employer_income`.
- **Income code per document** (DX07). The document decides the code group and the rate; the code inside a group comes,
  in this order, from the item (`code_302_305`, `code_306_307`, `code_401_403` of `sb_45_5`; `income_code` of a slip,
  typed by the person, since neither form prints a code), from the column alone when its codes share one rate and none
  is an Appendix 3 Part I code (301 column: 301; rent column: 401), or from F1 when F1's code is in the group (lawyer
  3061 in the 306 and 307 column takes 40%). Otherwise the income keeps the group's rate (the first code of
  `income.column.*` or of the slip rate) with no code: WARNING `income_code_unknown` (it is then in no Part I row). A
  slip whose row 2 fits no rate and has no code: ERROR `slip_expense_rate_unknown`; a chosen code whose rate differs from
  row 2: WARNING `slip_code_rate_mismatch`, the code's rate is used. F1 = farming without F1A: code 301, WARNING
  `income_code_assumed`. A certificate with no column filled: ERROR `certificate_columns_empty`. A slip from a payer whose
  annual certificate is there (same `payer_eik`) is not added again (WARNING `slip_covered_by_certificate`). A business
  income needs S1 freelance and F1, F2 answered (else ERROR `answer_missing`, no business income); a rent income needs
  S1 rent; otherwise WARNING `income_item_unused`. No payer document while F2 companies or R2 company/both: WARNING
  `company_income_missing` (not when `own_business_income` entries or NRA rows of business or rent are there). Payers'
  documents come before typed income in `incomes`. With several kinds in F1, the answers decide a column or slip rate only
  when exactly one of the kinds belongs to it (else `income_code_unknown`).
- **NRA statement** (DX15). Each `nra_income_statement` item is one row: payer EIK, code, amount, contributions, tax. The
  code gives the category: 101 to 103 `EMPLOYMENT` (code 103: 10% base), business codes `FREELANCE` (statutory expenses
  of the code), 401 to 403 `RENT`, 601 to 606 `OTHER`. A row whose payer EIK and code a payer's document already gives (an
  employer certificate row, including a main employer's rows for other employers; a certificate column or slip, matched by
  its code or, without one, its code group; an `sb_45_7` row; a typed entry naming its payer) is **not counted**: WARNING
  `nra_row_duplicates_document` when the amounts agree within one unit, WARNING `nra_row_amount_differs` otherwise; both
  name the NRA item first and then the document items, and the amounts are never summed. A second row of the same payer
  and code: counted once, WARNING `nra_row_repeated`. An entry typed before DX15 (no code, `total_income`): WARNING
  `nra_row_incomplete`, not counted. The remaining rows are the fallback: an employer row like a certificate row
  (`taxWithheld` = `tax_withheld`, the relief fields join the employer reliefs of step 5); other rows like a payer's
  document. A row of a kind S1 does not include: WARNING `income_item_unused`. NRA rows of employment stand in for missing
  certificates (`employment_income_missing` is not raised).
- **Employment checks** (DX16). E4 yes and no certificate or NRA row with the main-employer box: WARNING
  `main_employer_not_marked`; E4 no and a marked one: WARNING `main_employer_answer_conflict`; E5 yes and no relief row:
  WARNING `employer_reliefs_missing`. The documents decide; the answers only catch what was not typed.
- **Typed business income** (DX16). `own_business_income` entries come before F5; when there are entries, F5 is not
  counted and an F5 that differs by more than one unit from the entries without a payer is WARNING `typed_income_differs`.
- **Other sources** (DX16). S1 `other_sources` with no `sb_45_7`, `other_income` or NRA row of codes 601 to 606: WARNING
  `other_income_missing`; O1 `unsure`: WARNING `other_income_kind_unsure`. An `other_income` entry from a payer whose
  `sb_45_7` is there: WARNING `other_income_covered_by_certificate`, not counted. Without S1 `other_sources` the items are
  `income_item_unused`. Appendix 6 rows (form model 2026.7.0) are provisional: `form.appendix.6` and `income.codes.other`
  go to `verify` when used.
- **Migration of `sb_45_4`** (the invented "чл. 45, ал. 4 certificate", retired in documents.yaml: never listed, fields
  kept). Its items still compute as before: one income of `gross_total`, `contributions_withheld` (not for rent),
  `tax_withheld`; the code from `income_code` when it is a code of the table, else from the answers (F2 companies:
  F1's code; R2 company or both: 401; both kinds: ERROR `income_kind_ambiguous`, left out). Slips confirmed before row 2
  was an amount are read through `expense_percent`; their `payment_date`, `payout_iban`, `self_insured` are ignored.
- **Rent share** (R5A) applies to the typed rent R3 only; certificates and R4A are taken as given. Expenses are 10% of
  the share-adjusted gross row.
- **Employer-applied relief** (DX02). The certificate's relief rows are fields of the item, summed per relief over the
  certificates: row 7 `relief_working_capacity`, 8 `relief_voluntary_pension`, 9 `relief_voluntary_insurance`, 10
  `relief_pension_service`, 12 `relief_donations` (12.1 to 12.3 together), 13 `relief_children`, 14
  `relief_children_disabled` (row 11, donations withheld by an employer that is not the main one, is not read). They are
  part of the same relief, never a relief of their own: the return recomputes the full relief (Appendix 10 Part VI and VII
  notes) and the employer's share shows only through the lower tax of row 20. So a relief's `allowed` is the larger of
  the person's claim and the employer's amount, cut to the claim's cap and to the base (employer part + return part <= cap);
  `alreadyApplied` is the employer's part of it; `inReturn` = `allowed - alreadyApplied` (forms 2005 and 2006 are attached
  only when it is above zero: a relief used in full at the employer needs no declaration). Without a claim the employer's
  amount is kept as it is. An employer amount above the cap: WARNING `employer_relief_above_allowed` (the difference is
  taxed). A relief of one type never absorbs another type. Nothing is derived from `annual_tax_base`.
- **Percentage caps** (10% pension and insurance, 5/15/50% and 65% donations) are shares of the sum of the annual tax bases
  (form row 1, `totalBase`, before any relief; чл. 19 and чл. 22); the allowed amount is still cut to what is left of the base. Donation recipient classes are named `low`, `mid`, `high` after their cap.
- **Public debts.** Parameter `relief.blocked_by_public_debts` (provisional) lists the blocked reliefs: every key of
  `relief.order` plus `cashless_credit` (чл. 23, ал. 2). S4 "yes" blocks (WARNING `relief_blocked_public_debts`), "not sure"
  blocks until clear (WARNING `public_debts_unsure`). The part of a relief an employer already applied is kept when the claim is blocked `[verify]`.
- **Children with disabilities** (чл. 22г): EUR 6 135.50 per child (`provisional`, NRA handbook 2026 fiche II.II.8). A parameter
  with `value: null` stays possible for an unknown amount (the loader allows it with `provisional: true`).
- **Cashless credit** (L8 "yes") = 1% of the tax due, capped, never above the tax due; "not sure" is not applied;
  blocked by public debts like the reliefs.
- **5% discount.** Offered (`eligible`) when the result is to pay and S4 is "no"; amount is
  `discount.rate` of the whole result (row 9), capped; `toPayAfter` = result - amount (row 11). Filing electronically and paying by 31 March is the person's part: the engine has no
  clock and does not check dates.
- **Steps** carry `refs` as well as `inputs`: income steps are `income.<income id>`, then `base.total`, one
  `relief.<key>` per relief, `base.taxable`, `tax.due`, `credit.cashless`, `tax.result`, `discount`. A pack with the parameter
  `payment.euro_rate` (BG/2025: declared in leva, paid in euro; L3-16) adds `payment.euro.to_pay` or `payment.euro.to_refund`: the
  value is form row 11 or 12 in the return's currency, the label names the euro amount.
- **Responses.** `validate` and `missing` also echo `currency`. `equalisation` is `null` unless the person is self-insured (H16). `Computation` has the extra `transfers` (H18), `securities` (Appendix 5 Table 2, null when no lot was taxed; DX13) and the
  field `appendices` (form Part III) and a form row has `label` and `refs` besides `code` and `value`.
- **`missing` QUESTION** lists every applicable question without a valid answer, in questionnaire order; DOCUMENT
  lists required documents with fewer confirmed items than needed; DETAIL comes from the calculator.
- **Scope hooks.** ERROR `abroad_needs_accountant` (S1 abroad), ERROR `sales_needs_accountant` (now only a vehicle
  held up to a year, or "something else" sold; H18 computes the rest), ERROR `sale_item_missing`, ERROR
  `sale_currency_not_converted`, ERROR `sale_share_invalid`, WARNINGs `sale_gift_cost_zero`, `sale_cost_before_1998`,
  `sale_received_above_price`, `regulated_market_not_exempt`, `sale_code_mismatch` (DX13, DX14), WARNING `selfinsured_unsure` (F3 "not sure"), WARNING `selfinsured_months_assumed`,
  WARNINGs `selfinsured_kind_missing`, `selfinsured_employment_estimate`, `selfinsured_farming_mixed` (L3-04 to L3-07), WARNINGs
  `sale_exemption_choice` and `sale_other_home_missing` (L3-02), WARNINGs `holdings_abroad_not_prepared` and `loans_not_prepared`
  (S7; Appendices 8 and 11 are not prepared, L3-10), ERROR `selfinsured_months_invalid`, ERROR `non_resident_not_supported` (S2 "no"), WARNING `resident_unsure`. ERROR `answer_missing`
  when an answer the computation needs is absent (for home repair: L9A, L9B, L9C when it applies, L9E, L9F, L9G; for the
  mortgage: L7B), WARNING `relief_spouse_claims` (L7B "yes": the spouse uses the young-family relief, DX12b), WARNING
  `relief_contractor_condition` (L9E "another country" or "not sure", or L9G "no" or "not sure": home repair not applied),
  WARNING `relief_home_business_condition` (L9F "no" or "not sure"), WARNING `foreign_tax_not_computed` (a confirmed
  `foreign_tax_proof`: kept for the accountant, nothing computed from it). The earlier L9D is no longer read (DX11).
- **Pack version** is not bumped: `parameters.yaml` and `messages.yaml` are new files of 2026.0.4, which has not
  opened yet. Texts are in `messages.yaml`, appendix numbers are `reference` parameters (the form model of H21
  will replace them).
- **Form model (H21).** The row model, the path language and the checks are described in "Form model". Choices: a
  zero row is listed, not left out, so the form shows every row of a part; the appendix numbers of the income
  categories stay as `appendix.*` parameters (they feed `Income.appendix`); the signed result is split into two rows
  (`to_pay`, `to_refund`) because the form has separate rows for them; reliefs appear in appendix 10 (claimed and allowed), their total in Part IV row 2 (FX06).
- **Estimate (H23).** `otherReliefs` is counted as a voluntary pension contribution (questionnaire L4), the most
  common relief and one with a cap (10% of the base), so the estimate does not promise more than the law allows.
  A year's question keys appear only in that year's `EstimateCase<year>`; the service and controller know none.
  The band is a percentage of the tax due, not of the result, so it does not collapse to nothing when the result is 0.

### Decisions during build: self-insured balance and sales (H16, H18)

The skills are short on both; the simplest reading was taken and every number is a `provisional` parameter (see
`verify`). The rule pack questions are unchanged here (version 2026.0.4; 2026.0.5 since FX11 added the home repair follow-ups L9A to L9D); `form.yaml` was 2026.0.2 (2026.1.0 since FX05 to FX07) and `documents.yaml` gained
two document types.

- **Self-insured balance (H16; L3-04 to L3-08)** runs when F3 is "yes" and F6 (chosen monthly insurable income; not needed with
  F6A `minimum`, then each month's own minimum) and F7 (months) are answered. Activity income = sum of `gross - statutoryExpenses` of the freelance incomes. Months are the answer F7A, else the detail
  `selfinsured.months` (comma list), as many as F7, else the first F7 months with WARNING `selfinsured_months_assumed`.
  Each month reads its own `selfinsured.income.min|max` (date ranges: 2026-01-01..07-31 and from 2026-08-01). Final
  insurable income = the activity income in equal parts over the months, each part held between the minimum and maximum of its
  month, then summed (КСО чл. 6, ал. 9). With employment in the same year (L3-06) the
  person gives its insurable income by month: F8 (months), F8A `same` with F8B, or `differs` with F8C1 to F8C12
  (`months[].employmentIncome`). The upper limit of a month is then its maximum less that amount, not below 0 (чл. 6, ал. 11), and the lower
  one its minimum, not above the upper (`selfinsured.employment_minimum`, `[verify]`), with WARNING `selfinsured_employment_minimum` when
  that decides the result. Without every amount it is an estimate, with WARNING `selfinsured_employment_estimate`: income from
  employment (`gross` of the employment incomes) counts towards the maximum (cap = sum of maxima less it, not below 0)
  and then no minimum applies; `limit` says which bound hit (`NONE|MINIMUM|MAXIMUM|EMPLOYMENT`). Contributions due =
  19.8% pension + 8% health on it, each rounded to 2 places; advance paid = the same rates on F6 x months (F6 as
  stated, not clamped); `balance = due - advancePaid` (below 0 overpaid). The contributions due for the year, not
  only the balance, come off the freelance incomes (`Income.contributions`), in turn, never below zero on one income.
  The balance is not part of `tax.result`: it is paid to the NRA with Declaration 6. F3A decides the
  rates: `pension_health`, `sickness` (3.5% more, `sicknessDue`), `health_only`; without the answer the first one, with a WARNING.
  Codes 301 and 3011 (`selfinsured.codes.no_final`) have no final income: `equalisation` is null, no form 2004, and the advance
  contributions come off the base (step `selfinsured.advance`); next to other activities also WARNING `selfinsured_farming_mixed`.
- **Sales (H18)** need amounts the questionnaire does not collect, so they come from confirmed document items:
  `notary_deed` (one per property sold) and `broker_statement` (one per lot), both typed (`scanned: false`) and
  required by P1. Exemptions come from the answers P2, P3, P3A for a single property, and from the item fields
  `holding` (`lt3|3to5|gt5`), `home`, `land` when there are several; P3A "no" counts as the home exemption already used
  only while at most one home is entered (WARNING `sale_other_home_missing`). The places (`sale.realestate.exempt.home_max|other_max`)
  are shared out over all sales: a home held 3 to 5 years takes the one for a home before a home held over 5; otherwise item
  order, with WARNING `sale_exemption_choice` naming the entries when a sale with the same right is left taxed (L3-02). A taxed sale without its document is
  ERROR `sale_item_missing`; an exempt property without a deed costs nothing and raises nothing. Amounts in another
  currency than the pack's are not converted (ERROR `sale_currency_not_converted`, item left out). Exempt gains and the
  losses of exempt lots are reported in appendix 5 but neither add to the base nor offset anything.
- **Statutory deduction of a property gain** (10%) is taken off a positive gain before the annual rate: taxable = 90%
  of the gain. Confirmed by DX14 from чл. 33, ал. 1 ("положителната разлика … се намалява с 10 на сто разходи") and
  Appendix 5 Table 1 column 6; the parameter is no longer provisional.
- **DX13 and DX14 (November 2026).** Read: чл. 13, ал. 1, т. 1, 3, 26, чл. 33, ал. 1 to 7 and § 1, т. 11 ДР (consolidated
  text, trudipravo.bg), Appendix 5 (образец 2051, 2025 edition, instructions). Table 2 takes 10% expenses off the year's
  gains less losses (чл. 33, ал. 3, row 6), one pool for codes 508, 5082 and 509 (one sentence of ал. 3; row 5 is the
  difference of row 4 = the sum of rows 1 to 3); there is no carry forward. An inherited, bequeathed or restituted property
  is exempt (т. 26): the earlier "acquisition cost 0 for an inheritance" idea does not arise; a gift has cost 0 (ал. 6, т. 3).
  Instalments: ал. 7 (code 502, Table 1 column 9 formula 2). The codes are those of the 2025 form (`sale.code.*`,
  provisional until the 2026 form). New issues: ERROR `sale_share_invalid`, WARNING `sale_gift_cost_zero`,
  `sale_cost_before_1998` (the CPI update to 1997, ал. 6, т. 7, is not computed), `sale_received_above_price`,
  `regulated_market_not_exempt`, `sale_code_mismatch`; a `trade_date` outside the year is WARNING `item_year_mismatch`.
  Exempt sales are in no row of Table 1 or 2 (where an exempt sale is declared, if anywhere, is `[verify]`: possibly the
  appendix of non-taxable income).
- **Not computed:** foreign-currency conversion, a vehicle or other movable property held less than a year (gain not
  collected), codes 503 to 507 (movables, leasing, чл. 27, ал. 5, a sole trader's business), the CPI update of a cost from
  before 1998, the 3.5% optional insurance.

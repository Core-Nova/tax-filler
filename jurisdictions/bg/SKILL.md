---
name: jurisdiction-bg
description: The Bulgarian jurisdiction adapter (CY04) - calculators per tax year, form 2001 rows, identifiers, details rules and filing channels behind libs/jurisdiction. Use when encoding a Bulgarian tax rule, adding a Bulgarian tax year, or debugging a wrong result.
---

# jurisdictions/bg

The code of Bulgarian law that cannot be data, behind the country-neutral interfaces of
[libs/jurisdiction](../../libs/jurisdiction/README.md). Package `bg.taxfiller.jurisdictions.bg`. The packs it reads are
`rulepacks/BG/<year>/` (today still in tax-engine's resources, see [tax-engine SKILL.md](../../services/tax-engine/SKILL.md#rule-pack-layout));
the computation contract is [contracts/computation/README.md](../../contracts/computation/README.md). Read the tax-law
skills before writing rules: `skills/tax-law/bg/*`.

**Builds alone:** `.\gradlew.bat :jurisdictions:bg:check`. Depends on `libs/jurisdiction`, `libs/validation` and `libs/pdf`, never on a
service. tax-engine, submission-service and filing-service (CY11) load it as `runtimeOnly` through `JurisdictionRegistry` (ServiceLoader,
`META-INF/services/bg.taxfiller.jurisdiction.JurisdictionModule`) and never names a class of it.

## Computation code

- `y2026/Bg2026Calculator` implements libs/jurisdiction's `TaxCalculator` (one per pack, by checksum: it reads
  `parameters.yaml`, `messages.yaml` and `form.yaml` through `JurisdictionPack`); `y2026/Calculator2026` computes 2026 in the
  order of the contract: incomes (`IncomeBuilder2026`; employer certificates through `EmploymentCertificates2026`: column 5 is before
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
  in `ReliefRules2026`, order from `relief.order`), tax, credit and discount (`TaxStep2026`; a public debt, S4, blocks every relief and the cashless credit through `PublicDebts2026`; percentage caps use the total base; the discount is 5% of the whole tax to pay and `discount.toPayAfter` is form row 11 with cents; the form row cuts it down; `relief.order` is our choice (18, 19, 20, 22в, 22г, then donations, mortgage interest, home repair): чл. 21 orders the tax bases, not the reliefs (L3-14), `[verify]` for the remainder; `HomeRepairRelief` (чл. 22е, FX11, DX11): the cap is per home and shared by co-owners, so L9A to L9C ask about co-ownership, whether another co-owner claims and the person's part (never above the cap); the conditions of ал. 1 are L9E (work by a person or firm resident in BG or the EU/EEA), L9F (the home is not in a trader's enterprise) and L9G (not related to whoever did the work), each not met gives a warning (`relief_contractor_condition`, `relief_home_business_condition`) and no relief; a firm may do the work; the amount is the labour of the `home_repair_invoice` documents, else the detail. `MortgageInterestRelief` takes the bank certificates' `interest_on_limit` when there are `mortgage_bank_certificate` items (DX12). Relief documents go to `reliefs[].documents` through `ReliefDocuments2026` and feed `app10.V.certificate[]` and `app10.VIII.document[]`), the self-insured yearly balance
  (`Equalisation2026`, H16, with `SelfInsuredMonths2026`: the activity income spread over the months, each held between its own
  date-ranged minimum and maximum, L3-05; the rates by F3A, L3-07; against the advance paid, F6A or F6 and the months F7, F7A,
  L3-08; result in `equalisation`, contributions of the year taken off the freelance incomes; codes 301 and 3011 have no balance,
  L3-04; employment in the year lowers the maximum of its own month, given by month in F8 to F8C12 and read by `EmploymentMonths2026`, else
  it is an estimate and a warning, L3-06),
  sales (`SalesBuilder2026`, H18: `transfers` for appendix 5 plus TRANSFER incomes; `PropertySales2026` is Table 1 from
  `notary_deed` items: share of price and cost, `acquired_by` (inheritance or restitution exempt by чл. 13, ал. 1, т. 26;
  gift cost 0), holding period from the item, its two dates or P2, code 501 or 502 with the part of the gain received in
  the year (чл. 33, ал. 7), and which sales are exempt is decided over all of them in `PropertyExemptions2026`, L3-02; `SecuritiesSales2026` is Table 2 from `broker_statement` lots: code 508/5082/509 by
  `asset_kind`, the market exemption (regulated or growth market) only for shares, fund units and government securities, gains less losses
  of all codes less 10% (чл. 33, ал. 3) in `securities`; DX13, DX14), and scope hooks (`ScopeChecks2026`: abroad and a non-resident route to an
  issue; S7, shares or property abroad and large loans, warns that Appendices 8 and 11 are not prepared, L3-10; a vehicle held up to a year and "something else" sold still raise `sales_needs_accountant`).
- `model/Neutral` turns the result into the neutral `Computation` (summary, `tree` = `ComputationTree`, steps, issues,
  verify) with the full Bulgarian computation as its `document`, which tax-engine returns as the response body unchanged.
  `BgModule` (adapter `bg` 1.2.0, years 2025..2026) also gives `BgFormFiller` (form 2001 rows from the computation),
  `BgFilingChannels` (electronic only for the self-insured; the only copy of the rule since CY16, submission-service asks for it
  through the registry; table in `BgFilingChannelsTest`),
  `BgIdentifier` (ЕГН, ЛНЧ, ЕИК with their checksums in `BgIdentifiers.kt` (`Egn`, `Lnch`, `Eik`, moved from libs/validation
  in CY11), the IBAN through libs/validation's country-neutral `Iban`; numbers are stored without white space) and
  `BgDetailsRules` (CY10, filing-service's only details validation since CY11: checks the details against the pack's
  `details.yaml` through `SchemaDetailsCheck`: types, names, identifier kinds, choices, lengths and control characters,
  patterns, counts 0 to 20, non-negative amounts, fields required inside a given group or list item (a group whose values
  are all blank is not given), a child whose birth date gives no relief in the year (`child_age_not_eligible`, `ChildAge`, L3-01), and the Bulgarian hooks `requiredWhen: personal_id_not_egn` (only next to a valid ЛНЧ) and
  `validator: domestic_iban`; then `BgCrossChecks`: `child_in_state_care`, `exceeds_children_count`,
  `children_count_mismatch`. `BgDetailsCodes` turns the generic codes into the details API's (`invalid_egn`,
  `invalid_residence`, `invalid_role`, `invalid_name`, `invalid_address`, `invalid_text`, `too_many_children`,
  `unknown_detail`). A pack without `details.yaml` is a deployment error; every current BG pack has one (BG/2026
  2026.0.19, BG/2025 2025.1.1). Tests `BgDetailsRulesTest`, `BgIdentifiersTest`).
- Property tests (TP07, kotest-property, fixed seed 20261218): `EgnPropertyTest` (ЕГН of every century, check digit, dates),
  `MoneyPropertyTest` (rounding, whole-unit cut), `y2026/TaxPropertyTest` (tax of random incomes). New rules add a property.
- Test fixtures (CY11, `src/testFixtures`): `testing.Synthetic`, the synthetic Bulgarian test identities (ЕГН, ЛНЧ, ЕИК,
  IBAN, from a seed; never real people). Services' tests take them with `testImplementation(testFixtures(project(":jurisdictions:bg")))`,
  the only way a service may compile against this module (buildSrc `verifyModuleBoundaries`).
- `form/` (H21): `FormModel` reads and checks `form.yaml` (at tax-engine's start, when `Adapters.checkAtStart` hands every pack to its adapter),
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
- **Tax year 2025 (CY20).** `y2025/Bg2025Calculator` delegates to `Bg2026Calculator`: the steps of the law are the same in
  2025 and 2026, and everything that differs is data of `rulepacks/BG/2025` (currency BGN, the 2025 amounts, the self-insured
  thresholds that change on 1 April 2025). One rule is a pack switch: the optional reference `discount.closed` (read with
  `ParameterReader.has` in `TaxStep2026`) says the discount deadline has passed for every return the pack serves, so no
  discount is offered (BG/2025, released after 31 March 2026). A 2025 rule that differs in kind gets its own step in `y2025`.
  Tests: `y2025/Year2025Test`; golden cases `golden/BG/2025`. Sources of the figures: docs/legal/bg-2025-pack-sources.md.
- `TaxCalculator.estimate` turns an `EstimateRequest` (amounts and counts by the names of tax-engine's `/v1/estimate` body)
  into the year's own synthetic case (`EstimateCase2026`); tax-engine's `EstimateService` computes it and adds the band
  (`estimate.band_percent`, read with `TaxCalculator.parameter`). Question keys of a year stay in that year's class.
- A calculator file contains no decimal literal except 0, 1 and 100 (`NoNumbersInCalculatorTest` scans the
  sources). Every number is read through `ParameterReader`, which records the provisional ones used: they
  become `verify` in the response.

## Printed return (CY15)

`BgFormPrinter` implements libs/jurisdiction's `FormPrinter` (`BgModule.formPrinter`); submission-service prints every
preparation through it and has no layout of its own. The layout moved here from submission-service unchanged (package
`print`): `Form2001Pdf` (header, the rows of `formRows` grouped by `FormSections` into Part IV, appendices and attachments,
the corrective and electronic-only notes), `Appendix10Parties` (spouse Part V т. 3 and т. 6, home address Part VIII т. 3,
codes by `PersonalNumbers`), `AttachmentPages` and `DeclarationSheet` (helper sheets of forms 2005 and 2006), `BgMoney`
(`12 345,50 €`, libs/pdf `MoneyStyle`). The title, footer, page label, the PDF's document title and subject and the file
name are the pack's `messages.yaml` section `pdf` (`PrintTexts`; every key needs `bg` and `en`; `{year}`, `{page}`,
`{pages}` are filled in; a pack without them cannot print). `detailSources` names the personal details the snapshot needs
(`children` when Part III lists form 2005 or 2006, `case_details` when Appendix 10 claims the young-family or home repair
relief); `DetailsReader` reads filing-service's answers and the sheets use them only at the preparation's case version.
Tests: `PrintRegressionTest` (19 synthetic cases: the extracted text of every page equals the baseline captured from
submission-service's renderer before the move, `src/test/resources/print/baseline`; the bytes were identical at the
move), `Form2001PrintTest`, `BgFormPrinterTest` (texts from the pack), `DetailsReaderTest`, `VisualBaselineTest` (page 1 as
PNG, regenerate with `-Dbaseline.update=true`).

### How to add a Bulgarian tax year

1. Copy the previous year's pack folder `rulepacks/BG/<year>/` (see tax-engine's SKILL.md, "How to add a tax year").
2. Add `y<year>/Bg<year>Calculator`: when only numbers changed, delegate to an existing year's calculator (as `y2025` does)
   and put the numbers in the pack; otherwise add `Calculator<year>` (change only what the law changed). Widen
   `BgModule.taxYears` and return the year's calculator from `BgModule.calculator`. Raise the adapter version and the
   packs' `adapter.range` when an existing year's result would change.
3. Golden cases go to tax-engine's `src/test/resources/golden/BG/<year>/` (run through the service, `GoldenCasesTest`).

## Tests

- Unit tests per step (`y2026/*StepsTest`, `PropertyTest`, `MessagesTest`, `NoNumbersInCalculatorTest`), the form model
  (`form/*Test`) and the adapter through the registry (`BgModuleTest`). They read the real BG packs: Gradle copies
  `services/tax-engine/src/main/resources/rulepacks/BG/**` into the test resources (`TestPacks`); `scripts/ci-affected.mjs`
  has the matching cross link. Answers are taken as given here; the interview's filtering of answers that no longer apply
  is tax-engine's, and its `GoldenCasesTest` runs the whole path.
- **Mutation testing** (Pitest, H27): `.\gradlew.bat :jurisdictions:bg:pitest` (not part of `check`); threshold 70%,
  measured 73% on this code on 2026-11-17 while it was in tax-engine.

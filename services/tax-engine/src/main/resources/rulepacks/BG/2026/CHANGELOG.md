# Rule pack BG/2026: changelog

One entry per released version and per change of a golden result (`src/test/resources/golden/BG/2026/*.yaml`).
`pnpm rulepacks:golden` fails when a golden case was changed or deleted and this file was not changed in the same
change (rule and details: services/tax-engine/README.md, "Released versions"). Newest first.

## 2026.7.0

- **V51 (L3-06): employed and self-insured in one year.** New questions F8 (months with an employer), F8A (the same amount or not), F8B and F8C1 to
  F8C12 (the insurable income from the employer), only for who is both. Each month's maximum is lowered by that month's employment, never below
  zero (КСО чл. 6, ал. 11), and employment outside the self-insured months changes nothing. A case without the answers keeps its result and the
  WARNING `selfinsured_employment_estimate`. No key was removed or changed its type. Adapter `bg` ^1.2.
- New parameter `selfinsured.employment_minimum` (provisional): the minimum holds in a month with employment too, up to what is left of the maximum,
  with WARNING `selfinsured_employment_minimum` when it changes the result. `[verify]` with an accountant.
- New golden cases: 132 to 134. No existing golden case changed.
- **V52 (L5-10), VAT: waste and grain (чл. 163а).** The buyer also gets the row of the supplier's invoice (columns 1 to 8а only; ППЗДДС чл. 97а, ал. 5) and
  the code in 8а of the purchase rows (`[verify]`: ал. 1 against приложение № 12); the seller gets the rule `domestic_reverse_charge_sale` (base in 9
  and 11, no tax; ал. 3); the 20% check leaves out codes 01 and 02. New person reasons `received_invoice_row`, `operation_kind_missing` and
  `buyer_vat_number_missing`. New golden month 11.

## 2026.6.0

- **Legal review of December 2026 (docs: skills/tax-law/bg; findings L3-01 to L3-23).** Results of existing cases can change; the pack asks
  for adapter `bg` ^1.1. Answers given before stay valid: no key was removed or changed its type.
- L3-01, children: S3 asks for children who were under 18 on 1 January or were born in the year (чл. 22в, ал. 2 and 7; чл. 22г, ал. 2). It asked
  about pupils up to 20, for whom no relief exists. The details checks refuse a child whose birth date is outside this
  (`child_age_not_eligible`).
- L3-02, two homes sold: the places of чл. 13, ал. 1, т. 1 are shared out over all the sales, so a home held over 5 years leaves the place for a
  home to one held over 3. P3A "no" takes that place away only when the other home is not entered (WARNING
  `sale_other_home_missing`). Equal rights: the order of the entries, with WARNING `sale_exemption_choice`.
- L3-03, growth market: the texts of `documents.yaml`, `messages.yaml` and `parameters.yaml` name it beside the regulated market
  (§ 1, т. 11, б. "а" ДР, ДВ 113/2025, from 1 January 2026). The field `regulated_market` keeps its name.
- L3-04, registered farmers (codes 301 and 3011, new parameter `selfinsured.codes.no_final`): no equalisation and no form 2004 (КСО чл. 6, ал. 10);
  the advance contributions reduce the base. Next to another activity: WARNING `selfinsured_farming_mixed`.
- L3-05, equalisation: each month is held between its own minimum and maximum (КСО чл. 6, ал. 9), then summed; it was the year against the sums.
- L3-06: WARNING `selfinsured_employment_estimate` when there is employment in the same year; the estimate itself is as before.
- L3-07: question F3A (pension and health, also sickness and maternity, or health only) and `selfinsured.rate.sickness` (3.5%, КСО чл. 6, ал. 1,
  т. 5). A case without the answer keeps its result, with WARNING `selfinsured_kind_missing`.
- L3-08: questions F6A ("the minimum every month") and F7A (which months); F6 is not asked with the minimum.
- L3-10: S7 (shares or property abroad, large loans; limits `declare.loans.*`) is asked of everyone and replaces A4. "Yes" gives WARNING
  `holdings_abroad_not_prepared` or `loans_not_prepared`. The outcome `loans_not_covered` is left for a person with no income.
- L3-15: "not sure" at S6, and dividends from abroad, end in the new outcome `abroad_unclear`, not in "you do not need to file".
- L3-17: F1 has `craft` (code 305, 40%, чл. 29, ал. 1, т. 2, б. "в").
- L3-14: чл. 21 orders the tax bases, not the reliefs: comments only, `relief.order` stays as it was and provisional.
- L3-21, L3-23: the helps of S4 (a debt blocks every relief and the discount) and L3 (§ 10а, ал. 3 ПЗР, after the term of the decision).
- L3-09: the option `lawyer` of F1 and the code 3061 in `documents.yaml` read "lawyer or notary": 40% from 1 January 2026 (чл. 29, ал. 1, т. 2, б. "г",
  ДВ 30/2026). `[verify]` the notary's code on the 2026 Appendix 3.
- L3-11: `advance-tax.yaml` says that the 2026 reliefs for children can reduce the advance tax too and that they are not computed.
- L3-13: the step text of the discount states its condition. No row or amount changed.
- L3-18: the amounts of чл. 18, 22а, 22в, 22г, 22д, 22е, the discount and the insurable income are confirmed (`provisional: false`): NRA handbook on
  ЗДДФЛ 2026, ЗБДОО 2026 чл. 9. The children amounts name § 3 ПЗР ЗДБРБ 2026.
- Golden cases changed, no figure changed: 16, 17, 18, 45, 68, 96, 97 expect `selfinsured_kind_missing`; 46 also `selfinsured_employment_estimate`; 26
  expects `sale_exemption_choice` (three properties for two places); 108 expects `holdings_abroad_not_prepared` (A4 "yes"); 50 a comment.
- New golden cases 120 to 131.
- **Legal review of December 2026, payroll, deadlines, VAT and company tax** (findings L4 and L5; articles in the skills). No answer or golden case of
  form 2001 is touched. Results that change:
  - `payroll-codes.yaml` (`outsideFloor`): social expenses are insurable on top of the minimum insurable income (НЕВДПОВ чл. 2, ал. 5). Minimum 936.00,
    pay 800.00, social expense 150.00: 1 086.00, was 950.00.
  - `payroll.yaml`: health insurance for benefit days follows the employer's part of the group's own rate (ЗЗО чл. 40, ал. 1, т. 5): civil servants 8%
    until July and 6.4% from August, was 4.8%. Occupational fund for civil servants in labour category I and II, 12% or 7% (КСО чл. 127, ал. 2);
    the 3 points more for them in 2026 are not confirmed and not included (`state_category_points`).
  - `vat-return.yaml` (`creditPeriods`, `afterDeduction`): VAT to recover is deducted in the next two returns only, the rest is proposed in cell 80
    (ЗДДС чл. 92, ал. 1). `vat-postings.yaml`: an invoice from before the supply no longer sets the month (чл. 51, ал. 5; чл. 63, ал. 5).
  - `corporate-expense-tax.yaml`: food vouchers are exempt only without enforceable public debts (ЗКПО чл. 209а); new use `real_estate`, by area or hours
    (чл. 215а, ал. 3); another asset may have a documented share (ал. 4).
  - Company size: two years in two other categories take the last one (ЗСч чл. 20, ал. 2); a sole trader without an audit publishes nothing.
  - `corporate-withholding.yaml`: payment `hidden_distribution`, 5%; `treatyDeadlines`.
- New deadlines: `payer_tax_declaration_q4` (31 January), `treaty_relief_declaration` (31 March), events `employment_record_before_start` and
  `vehicle_inherited_declaration` (6 months, was the 2 months of a bought one). `employment_record_change` does not move off a day off. The articles of the
  work accident and of the appeal of an audit act are corrected.
- `obligations.yaml`: question `inherited_vehicle` and obligation `vehicle_inherited_declaration`; `vehicle_case` no longer asks about inheritance.
- New findings: `civil.reduced_capacity`, `return.annual_adjustment`, `refund.credit_month`, `refund.credit_expired`, `refund.last_month`,
  `refund.added_credit`, `corporate.interest_total_missing`, `corporate.expense_pooled`. Golden month `02-mixed-rates` names the month of its credit;
  two golden returns of company tax expect the two new company findings. No figure of them changed.

## 2026.5.1

- Bulgarian texts only: every sentence for a person or an accountant says "ти", as the app does (apps/client/SKILL.md, "Copy"), and avoids
  gendered forms. Before, the obligations, the advance tax and some findings said "Вие" beside screens that say "ти". Files:
  `obligations.yaml`, `advance-tax.yaml`, `messages.yaml`, `corporate*.yaml`, `payroll-findings.yaml`, `vat-findings.yaml`,
  `vat-postings.yaml`. No question, condition, number, date, form row or golden result changed.
- Golden cases reformatted by Prettier (long inline items split over lines). No input, expected result or form row changed.

## 2026.5.0

- TX13 (company tax of the year), a minor version: new optional files only. `corporate.yaml` (entity kinds and rates, losses,
  donations, interest, lines of the working paper), `corporate-adjustments.yaml` (20 tax adjustments by code),
  `corporate-assets.yaml` (tax depreciation, categories I to VII), `corporate-advances.yaml` (who makes instalments and the
  interest for a low forecast), `corporate-expense-tax.yaml`, `corporate-withholding.yaml` (dividends and foreign income),
  `corporate-size.yaml` (size categories and the audit test) and `corporate-findings.yaml`. Source:
  skills/tax-law/bg/corporate-tax-and-accounts/SKILL.md. `verify`: rows and codes (of the form for 2024), the 357.90 asset
  threshold, the audit limits for 2026, four adjustments or lines marked in the files.
- TX23 (quarterly advance tax of a person, form 4001 as data): `advance-tax.yaml` (new, optional). `verify`: rounding, the order in
  which contributions reduce income from work and from rent, the place of the amounts on the form.
- `obligations.yaml`: a document of an obligation may have a condition (`{ type, when }`). The three yearly returns list a document only
  when the answers call for it; an open question keeps it with `certain: false`. The certificate for income from other sources
  (`sb_45_7`) is no longer listed there: no question of the profile asks about such income. New groups `paid_by_company` and
  `income_from_abroad`. No number, date, form row or golden result of form 2001 changed.

## 2026.4.0

- TX06 to TX08 (more documents are read), a minor version: new optional data only. `templates/`: 39 new layouts for 36
  document types (invoice with mixed rates and without VAT, credit and debit note, fiscal receipt and daily till report,
  foreign invoice, VAT protocol, payment order, utility bill; employment contract, amendment and termination, sick note;
  four NRA papers; contracts, municipality, register, bank, customs, transport, cash desk and broker papers; decision of
  a medical board, German wage certificate). `templates/constants.yaml` (new): the VAT rates the templates check against
  (ЗДДС чл. 66 and чл. 66а). `invoice/standard` version 2 accepts every rate of that file and 0. No template of a health
  paper has a field for the diagnosis, and their recognised text is limited to the fields (`recognised_text`).
- `documents.yaml`: three new optional types that nothing requires and nothing is computed from: `rental_contract` (rent),
  `property_valuation_certificate` (a property sale) and `foreign_wage_certificate` (tax paid abroad);
  `mortgage_bank_certificate` is `scanned: true`. `[verify]`: every layout against a real, consented document, and the
  `where` texts. No question, condition of an existing type, number, form row or golden result changed.

## 2026.3.0

- TX10 (VAT of a month), a minor version: new optional files only. `vat.yaml` (periods 2026-01 to 2028-06, rates, document
  types, operation kinds, registration kinds, partner numbers), `vat-ledgers.yaml` (columns of both ledgers), `vat-return.yaml`
  (cells and their formulas), `vat-files.yaml` (record layouts of the four files), `vat-findings.yaml` (rules of the monthly
  check) and `vat-postings.yaml` (from a document to ledger rows; every rule `verify: true`). Source:
  skills/tax-law/bg/vat-and-ledgers/SKILL.md. No question, condition, number, form row or golden result of form 2001 changed.
- TX11 (payroll of a month): new optional files only. `payroll.yaml` (amounts of both halves of 2026, contribution rates by
  fund, payer and group), `payroll-tables.yaml` (all 86 rows of the minimum insurable incomes and all 87 accident fund rates,
  from the gazette, ДВ бр. 68/2026, annexes 1, 1А, 2 and 2А), `payroll-codes.yaml` (kinds of insured, pay items, absences,
  deductions, kinds of civil income), `payroll-calendar.yaml` (days off; 2 January is `verify`), `payroll-declarations.yaml`
  (fields of declarations 1 and 6) and `payroll-findings.yaml` (checks P, D1 and D6). Source:
  skills/tax-law/bg/payroll-and-insurance/SKILL.md. Nothing of form 2001 changed.

## 2026.2.0

- TX02, the deadline engine: `deadlines.yaml` holds the periodic obligations and event terms of the practice skills for
  companies, sole traders, people and associations: 69 periodic rules, 38 terms from an event, 50 services. New, additive
  shapes: `months`, `dates`, `from` (year end), `once`, `optional`, `conditions` on `facts`, `events`, penalty `amounts` by
  date and payer. New `holidays.yaml`: the days off of КТ чл. 154 and Orthodox Easter; a date on a day off ends on the next
  working day (ДОПК чл. 22, ал. 7) beside the statutory one, so 30 April 2027 ends on 5 May 2027 `[verify]`.
  Corrected: `no_activity_declaration` is once and only for companies and associations; articles of
  `annual_return_sole_trader` (ЗДДФЛ чл. 53, ал. 1) and `declaration_6_self_insured_annual` (Н-13 чл. 4, ал. 3, т. 2), with
  a separate rule for sole traders (30 June); fines in force from 2027 kept apart by date. `verify: false` only where the
  skill says the act itself was read.
- TX03, a person's obligations: new `obligations.yaml`: the short profile (45 questions), 52 obligations with their reasons,
  dates, documents and support, hints, amounts. Read by `GET .../obligation-questions` and `POST .../obligations`, behind
  flag `portal.obligations`. No interview question, document, parameter, form row or golden result changed.

## 2026.1.0

- AF58 and AF60 (individual client portal), a minor version: new optional data only. `documents.yaml`: every listed
  document type except `other` gains `why` and `where` (plain texts in both languages, checked at load for placeholders
  and amounts), `portalKind` (certificate, statement, contract, relief or other) and, where it exists only after the year
  ends, `availableFrom` (the due shape of `deadlines.yaml` counted from the end of the year: employer certificate 31
  January, NRA data 1 March, the on-request certificates, the broker report and the bank certificate 1 January). New
  `payment.yaml`: payee, a placeholder IBAN, payment code `110000`, due on `annual_personal_return` (30 April 2027), the
  early-filing discount (parameters `discount.rate` and `discount.cap`, until 31 March 2027) and the refund text. Every
  place to get a document, every date and every payment value is `[verify]` (comments in the files); the IBAN is a
  placeholder, not an account. No question, condition, number, form row or golden result changed; the documents
  contract keeps `schemaVersion` 1.

## 2026.0.24

- V35: the pack marks its own health-data questions. `questions.yaml`: L2 (a child with a disability decision) and L3
  (the person's own decision) carry `dataCategory: health` and `noneValues: ['no']`; `details.yaml`: the detail
  `children.disabled_count` carries `dataCategory: health` (0, the none value of a count, needs no consent).
  filing-service reads them instead of its setting `health-data.countries`, the client from the served question, both
  with the same keys and none values as before (V13). Metadata only: no question text, condition, number, form row or
  golden result changed; the version moves because the pack checksum changes. `[verify]` whether the disabled-children
  relief applied by the employer (from the employment certificate, no question of its own) needs the consent too.

## 2026.0.23

- `deadlines.yaml` (AF42): every deadline now names a penalty entry. New entries `advance_tax_late` and `no_activity_declaration_late`; `annual_return_sole_trader` uses `annual_return_late` (ЗДДФЛ чл. 80), `advance_tax_quarterly` uses `advance_tax_late`. New optional `interest` on a penalty: the late-payment interest basis (ДОПК чл. 175). `vat_return_late` has the range of ЗДДС чл. 179, ал. 1 (500 to 10 000 лв, converted to 255.65 to 5 112.92 EUR with `convertedFrom`). Source: the 2015 text of the article as quoted at https://trudipravo.bg/izbrani-statii/novite-administrativnonakazatelni-razporedbi-na-zdds-2015/ (secondary, not the act in force). No amount was found for КСО чл. 355, ЗКПО чл. 261 and Закон за счетоводството чл. 74 (searches of lex.bg-indexed pages and minfin.bg returned no text of the fine); they stay empty and `verify: true`. Every penalty stays `verify: true`. No question, number, form row or golden result changed.

## 2026.0.22

- `deadlines.yaml`: `financial_statements_publication` is due 30 September of the following year (`monthsAfterPeriod: 9`), not 30 June. Source: Закон за счетоводството чл. 38, ал. 1 (publication of the annual financial statements "в срок до 30 септември на следващата година"); 30 June applies only to the declaration of no activity (чл. 38, ал. 9, т. 2), which the pack already has as `no_activity_declaration`. Text read on pravko.bg and confirmed by several practice sources; the rule stays `verify: true` until read in the State Gazette text. The `legalRef` of `declaration_6_monthly` and `declaration_6_self_insured_annual` names Наредба № Н-13 от 17.12.2019 г. (Наредба Н-8 от 29.12.2005 г. was repealed, ДВ бр. 1/2020), as `declaration_1_monthly` already did. No question, number, form row or golden result changed.

## 2026.0.21

- `messages.yaml`, section `steps`: a label for every relief line the calculator can emit (`relief.working_capacity`,
  `relief.voluntary_pension`, `relief.voluntary_insurance`, `relief.pension_service`, `relief.children`,
  `relief.children_disabled`, `relief.donations`, `relief.mortgage_interest`, `relief.home_repair`), in Bulgarian and
  English. Before, the review showed the generic template with the raw key ("Relief: children"). The calculator reads
  `relief.<key>` from `steps` and falls back to the template only for a relief without a text. The wording follows the
  names of the reliefs in documents.yaml and form 2001 (чл. 18 to 22е ЗДДФЛ); `[verify]` the long names of the two
  insurance reliefs and of the young-family mortgage relief against the form instructions. No question, number, form row
  or golden result changed; the version moves because the pack checksum changes.

## 2026.0.20

- New scanner template `templates/nra_income_statement/standard.yaml` (K18): the statement of the NRA data for the
  annual return (the helper table of the prefilled return, portal.nra.bg), read as up to eight table rows
  (`row_<n>_payer_name`, `payer_eik`, `income_code`, `amount`, `contributions`, `tax_withheld`) with the person, the tax
  year and the date, `validYears` 2025 and 2026, and checks per row (contributions within the income, tax at most 10%).
  `[verify]` the NRA publishes no sample of this printout: title, captions and geometry are the synthetic layout of
  `docscan_bg.samples`. No question, number, form row or golden result changed; the version moves because the pack
  checksum changes.

## 2026.0.19

- New pack file `details.yaml` (CY10): the person's details of a return (names, personal number, IBAN, address, contact
  data, tax residence, the computation inputs, the children of forms 2005 and 2006, the spouse and the repaired home of
  Appendix 10) with neutral types, the identifier kinds, the choices and which fields are stored sealed, `schemaVersion: 1`.
  The Bulgarian adapter's details checks (`BgDetailsRules`) read the field types from it instead of key names, and
  tax-engine serves it at `GET /v1/{country}/{year}/details`. It describes the details filing-service already accepts. No
  question, number, form row or golden result changed; the version moves because the pack checksum changes.

## 2026.0.18

- `messages.yaml` gains the section `ui` (CY18): the words of the app's screens that name the country (the tax authority's
  name, the name of the personal number, the numbers of the declaration forms 2005 and 2006), in both languages, which
  tax-engine serves at `GET /v1/{country}/{year}/ui` and the client shows instead of words of its own. The wording is the
  one the client already had. No question, number, form row or golden result changed; the version moves because the pack
  checksum changes.

## 2026.0.17

- `messages.yaml` gains the section `pdf` (CY15): the title, footer, page label, PDF document title and subject and the
  file name of the printed return, in both languages, which the Bulgarian adapter's form printer (`BgFormPrinter`,
  jurisdictions/bg) reads instead of text in submission-service's code. The wording is the one the PDF already had. No
  question, number, form row or golden result changed; the version moves because the pack checksum changes.

## 2026.0.16

- The document scanner's templates moved into the pack (CY13): `templates/<doc_type>/<layout>.yaml`, from
  `services/document-service/templates/` (moved with git, history kept). Each template gains `validYears`, the tax
  years its layout serves: the employer certificate (чл. 45, ал. 1, 2025 edition) and the two payer forms (ЗМФ-996) serve
  2025 and 2026 `[verify]` that the editions are unchanged for 2026; the invoice, bank statement and payroll layouts
  have `validYears: any` (not dated tax forms: they serve every tax year). document-service reads them from here (`DOCSCAN_PACKS`). The checksum covers the files in
  subfolders too (it always did in tax-engine; `scripts/lib/rulepacks.mjs` now does as well), so the template files are
  part of the pack. No question, number, form row or golden result changed; the version moves because the pack
  checksum changes.

## 2026.0.15

- The pack moved from `rulepacks/2026/` to `rulepacks/BG/2026/` and its golden cases from `golden/2026/` to
  `golden/BG/2026/` (CY02: packs keyed by country and year). The checksum covers file names and bytes, not the folder,
  so every released version (2026.0.12 to 2026.0.14) keeps its checksum and snapshot.
- New pack file `pack.yaml`, the header: country `BG`, year, version, currency `EUR`, languages `bg`, `en`, the filing
  deadline 30 April 2027 (чл. 53, ал. 1 ЗДДФЛ), the adapter `bg@^1` and `extends: null`. tax-engine checks it at start
  against `questions.yaml`. No question, number, form row or golden result changed; the version moves because the pack
  checksum changes.

## 2026.0.14

- `deadlines.yaml` gains `corrections` (PV20): the correction window of the annual return under чл. 50 ЗДДФЛ. Until
  the return's deadline (30 April of the next year) a new full return replaces the filed one; until 30 September of
  the next year one correction is allowed (чл. 53, ал. 2); after that only the NRA's procedure (ДОПК чл. 103-104).
  Served as `corrections` of `GET /v1/2026/deadlines`; read by filing-service for the notice on a corrective return.
  **`verify: true` [verify deadline]**: from the tax-law skill and the NRA handbook, not from the act. No question,
  number, form row or golden result changed; the version moves because the pack checksum changes.

## 2026.0.13

- New pack file `deadlines.yaml` (AX11): the filing deadlines of a firm's clients (`deadlines`: monthly VAT return,
  declarations 1 and 6, quarterly advance tax, the annual returns under чл. 50 ЗДДФЛ, of a sole trader and under чл. 92
  ЗКПО, Declaration 6 of the self-insured for the year, publication of the financial statements, no-activity
  declaration), which catalogue services of which entity kinds bring them (`obligations`) and fine ranges
  (`penalties`). Served by `GET /v1/2026/deadlines`. **Every date rule and fine is `verify: true`**: only the 30 April
  return, Declaration 6 of the self-insured, the quarterly advance tax dates, Declaration 1 by the 25th and the чл. 80
  fine (BGN, converted) come from the tax-law skills; the rest are the articles we believe apply. Only `annual_return_late`
  has amounts. Dates are statutory, not moved off weekends or holidays. No question, number, form row or golden result
  changed; the version moves because the pack checksum changes.

## 2026.0.12

- First snapshot in `history/2026.0.12/` with its checksum in `history/manifest.json` (PV17). No rule or golden result
  changed. Earlier versions of this year were not snapshotted; their answers stay valid under the key rules of
  SKILL.md, "Pack versions (QX04)".

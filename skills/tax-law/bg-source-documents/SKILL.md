---
name: bg-source-documents
description: Catalogue of documents Bulgarian taxpayers hold (служебна бележка, сметка за изплатени суми, НАП справки, broker statements) with the fields each carries and where they map in form 2001. Use when adding a document template, an extraction rule or an upload checklist.
---

# Source documents and their fields

Each row is a document type the scanning service should recognise. `doc_type` is
the stable identifier used in templates, events and the form mapping.

## Income documents

| doc_type | Bulgarian name | Issuer | Fields to extract | Feeds |
| --- | --- | --- | --- | --- |
| `sb_45_1` | Служебна бележка по чл. 45, ал. 1 ЗДДФЛ (образец № 1) | Employer | issuer ЕИК and name; main-employer box; person's names, ЕГН/ЛН/ЛНЧ; year; per row: code, paying employer's ЕИК, column 5 (before contributions), columns 6–8, column 9; rows 2, 5, 6; relief rows 7–14; rows 15–20 (row 20 = tax to deduct). See below | Appendix 1 (Part III row 1 = row 20), Appendix 10 |
| `sb_45_4` | Служебна бележка по чл. 45, ал. 4 | Paying enterprise | payer name, ЕИК; recipient, ЕГН; income code; gross amount per quarter; statutory expenses; contributions withheld; tax withheld | Appendix 3, 4 or 6 by income code |
| `smetka_izplateni_sumi` | Сметка за изплатени суми | Payer + recipient, at each payment | payer, ЕИК; recipient, ЕГН; date; gross amount; statutory expense %; taxable income; contributions; tax withheld; net paid; self-insured declaration tick boxes | Appendix 3 |
| `nap_spravka_dohodi` | Справка за изплатени доходи (NRA portal export) | NRA | list of payers with ЕИК, income type code, amount, tax withheld | Cross-check for every appendix; best single document to ask for |
| `rental_contract` | Договор за наем | Parties | landlord, tenant (ЕГН/ЕИК), property address, monthly rent, period | Appendix 4 |
| `notary_deed` | Нотариален акт | Notary | property, price, date, parties, acquisition deed reference | Appendix 5 |
| `broker_statement` | Annual statement / tax report (Trading 212, Revolut, IBKR, eToro…) | Broker | per trade or per summary: instrument, ISIN, market, proceeds, cost, gain/loss, dividends, withholding tax, currency | Appendix 5, foreign holdings, dividends |
| `bank_interest_cert` | Удостоверение за лихви | Bank | interest paid, tax withheld | Final tax section |

## The employer certificate, row by row (образец № 1, 2025 edition)

Source: order ЗМФ-1099 of 28 November 2025, ДВ 109/2025 (the 2019 sample, ДВ 94/2019, has the same structure);
docs/legal/documents-check-2026-11.md, Details 1. Engineering reading, not legal advice.

| Part | Official wording (shortened) | Meaning | Field in `documents.yaml` |
| --- | --- | --- | --- |
| Box | ЕИК/Служебен № от регистъра на НАП; НАИМЕНОВАНИЕ/ИМЕ | the issuing employer | `employer_eik`, `employer_name` |
| Box | Работодател по основно трудово правоотношение към 31 декември на данъчната година | ticked by the main employer, who did the annual reconciliation (чл. 49) and fills rows 2, 5, 6, 10, 12, 15–19 | `main_employer` |
| Person | Собствено име, презиме и фамилно име; ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП | the employee | `employee_name`, `employee_egn` |
| Table col. 2 | код | 101 employment; 102 a partner's or member's personal work; 103 seafarer | `income_code` |
| Table col. 3–4 | Данни за работодателя – изплатил дохода | the employer that paid this row; a main employer may list other employers whose certificate it was given | `other_1_*`, `other_2_*` for rows of other employers |
| Table col. 5 | Облагаем доход | income of the row, **before** contributions | `taxable_income` |
| Table col. 6–8 | Задължителни осигурителни вноски за сметка на физическото лице: удържани по реда на КСО и ЗЗО / авансово внесени чрез дружеството на самоосигуряващото се лице / внесени в чужбина | the person's compulsory contributions | `contributions_withheld` (sum) |
| Table col. 9 | Авансов данък по чл. 42 от ЗДДФЛ | advance tax during the year | `advance_tax` |
| Row 2 | Годишна данъчна основа за доходите с код 101 | Σ col. 5 − Σ col. 6 and/or 8, code 101 | (derived) |
| Row 5 | Годишна данъчна основа за доходите с код 103 … х 10% | (Σ col. 5 − Σ col. 6 and/or 8) × 10%, code 103 | (derived) |
| Row 6 | Годишна данъчна основа по чл. 49, ал. 1 (ред 2 + ред 5) | base of the reconciliation; code 102 is not in it | `annual_tax_base` |
| Rows 7–10 | облекчения по чл. 18, чл. 19 (доброволно осигуряване), чл. 19 (здравно осигуряване, „Живот“), чл. 20 | reliefs the employer applied (a non-main employer: 7–9 used in advance) | `relief_working_capacity`, `relief_voluntary_pension`, `relief_voluntary_insurance`, `relief_pension_service` |
| Row 11.1–11.3 | Суми за дарения, удържани при изплащане на дохода | donations withheld by an employer that is not the main one (an amount donated, not a relief) | not read |
| Row 12.1–12.3 | Данъчно облекчение за дарения по чл. 22 (codes 01, 02, 03) | donation relief at the main employer | `relief_donations` (total) |
| Rows 13, 14 | облекчение за деца (чл. 22в), за деца с увреждания (чл. 22г) | the annual relief at the main employer; advance use at another | `relief_children`, `relief_children_disabled` |
| Row 15 | Годишна данъчна основа … след намаленията (6 − 7 − 8 − 9 − 10 − 12 − 13 − 14) | base after reliefs | (not stored) |
| Row 16 | Дължим годишен данък (ред 15 × 10%) | annual tax | (not stored) |
| Row 17 | Разлика между ред 16 и сбора от колона 9 за кодове 101 и 103 | cut to whole units | (not stored) |
| Rows 18, 19 | удържана / възстановена до 31 януари | the reconciliation | (not stored) |
| Row 20 | Общ размер на удържания данък за доходите от трудови правоотношения (колона 9 + ред 18 − ред 19) | **the tax to deduct** (Appendix 1 Part III row 1: "the last row of the certificate") | `tax_total` |

Consequences for the computation (tax-engine): base = column 5 − contributions (code 103: × 10%); tax withheld = row 20,
never column 9 alone; the reliefs of rows 7–14 are part of the person's reliefs of the same type (Appendix 10 recomputes
the full relief; used in full at the main employer → ticked in the first table of Appendix 10, no documents attached);
an employer listed on the main employer's rows is counted once. Values are in leva and stotinki except row 17 (whole leva);
for 2026 the currency is euro `[verify]` against the 2026 edition.

## Relief documents

| doc_type | Bulgarian name | Fields | Relief |
| --- | --- | --- | --- |
| `decl_22v` | Декларация по чл. 22в, ал. 8 | other parent's names, ЕГН, children's names, ЕГН, statement of non-use | Children |
| `telk_decision` | Експертно решение на ТЕЛК/НЕЛК | person, ЕГН, % reduced capacity, validity dates | Disability |
| `pension_ins_cert` | Удостоверение за доброволно осигуряване | fund, contributions paid in year | Voluntary pension / health / life insurance |
| `donation_doc` | Договор/свидетелство за дарение | recipient, ЕИК, amount, date | Donations |
| `mortgage_interest_cert` | Удостоверение от банката за лихви по ипотечен кредит | loan contract, interest paid in year, principal | Young families |
| `bank_statement` | Банково извлечение | account holder, IBAN, movements | Cashless-payment relief; proof of advance tax paid |

## Recognition cues (for rule-based classification)

- Title strings: `СЛУЖЕБНА БЕЛЕЖКА`, `за облагаеми доходи от трудови правоотношения`, `чл. 45, ал. 1`, `чл. 45, ал. 4`,
  `СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ`, `ГОДИШНА ДАНЪЧНА ДЕКЛАРАЦИЯ`, `Образец 2001`.
- NRA official forms print an `Образец NNNN` number in a corner and, on barcoded
  variants, a 2D barcode that encodes the form identity and data.
- Payroll software (Omeks, Microinvest, Ajur, Plus Minus and others) prints the
  employer certificate with stable layouts; a template per vendor layout pays off.
- Broker statements are English-language born-digital PDFs or CSV; prefer CSV.

## Field validation that makes extraction trustworthy

Apply `bg-identifiers-and-validation` to every ЕГН, ЕИК and IBAN, and these
arithmetic checks before accepting a document:

- `sb_45_1`: on a main employer's certificate, column 5 − contributions = row 6 (one row of code 101) and row 20 ≤
  10% of row 6; on every certificate, column 9 ≤ 10% of column 5. Allow one unit: row 17 is cut to whole units.
- `smetka_izplateni_sumi`: gross × (1 − expense%) = taxable income;
  net = gross − contributions − tax.
- `sb_45_4`: the four quarterly amounts sum to the annual total.

A document that fails a check is never auto-accepted; it goes to user confirmation
with the failing fields highlighted.

## Privacy note

These documents contain ЕГН, addresses and income of the user **and third
parties** (other parent, tenants, employers' staff). Store originals encrypted,
keep only fields the form needs, and apply the retention rules in
`skills/design/design-considerations`.

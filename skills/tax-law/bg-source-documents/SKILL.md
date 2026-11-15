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
| `sb_45_1` | Служебна бележка по чл. 45, ал. 1 ЗДДФЛ | Employer | employer name, ЕИК; employee names, ЕГН; year; taxable income; mandatory contributions withheld; annual tax base; tax withheld; whether annual reconciliation was done; reliefs already applied | Appendix 1 |
| `sb_45_4` | Служебна бележка по чл. 45, ал. 4 | Paying enterprise | payer name, ЕИК; recipient, ЕГН; income code; gross amount per quarter; statutory expenses; contributions withheld; tax withheld | Appendix 3, 4 or 6 by income code |
| `smetka_izplateni_sumi` | Сметка за изплатени суми | Payer + recipient, at each payment | payer, ЕИК; recipient, ЕГН; date; gross amount; statutory expense %; taxable income; contributions; tax withheld; net paid; self-insured declaration tick boxes | Appendix 3 |
| `nap_spravka_dohodi` | Справка за изплатени доходи (NRA portal export) | NRA | list of payers with ЕИК, income type code, amount, tax withheld | Cross-check for every appendix; best single document to ask for |
| `rental_contract` | Договор за наем | Parties | landlord, tenant (ЕГН/ЕИК), property address, monthly rent, period | Appendix 4 |
| `notary_deed` | Нотариален акт | Notary | property, price, date, parties, acquisition deed reference | Appendix 5 |
| `broker_statement` | Annual statement / tax report (Trading 212, Revolut, IBKR, eToro…) | Broker | per trade or per summary: instrument, ISIN, market, proceeds, cost, gain/loss, dividends, withholding tax, currency | Appendix 5, foreign holdings, dividends |
| `bank_interest_cert` | Удостоверение за лихви | Bank | interest paid, tax withheld | Final tax section |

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

- Title strings: `СЛУЖЕБНА БЕЛЕЖКА`, `чл. 45, ал. 1`, `чл. 45, ал. 4`,
  `СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ`, `ГОДИШНА ДАНЪЧНА ДЕКЛАРАЦИЯ`, `Образец 2001`.
- NRA official forms print an `Образец NNNN` number in a corner and, on barcoded
  variants, a 2D barcode that encodes the form identity and data.
- Payroll software (Omeks, Microinvest, Ajur, Plus Minus and others) prints the
  employer certificate with stable layouts; a template per vendor layout pays off.
- Broker statements are English-language born-digital PDFs or CSV; prefer CSV.

## Field validation that makes extraction trustworthy

Apply `bg-identifiers-and-validation` to every ЕГН, ЕИК and IBAN, and these
arithmetic checks before accepting a document:

- `sb_45_1`: taxable income − contributions = annual tax base (within 0.01);
  tax withheld ≈ 10% of base after reliefs.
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

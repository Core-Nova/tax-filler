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
| `sb_45_5` | Служебна бележка по чл. 45, ал. 5 ЗДДФЛ (образец № 3) | Paying enterprise or self-insured payer, **on request** within 14 days | payer name, ЕИК, NRA office; person's names, ЕГН/ЛНЧ; year; four columns "Доходи с код 301 / от 302 до 305 / 306 и 307 / от 401 до 403" × rows 1 gross (before expenses), 2 contributions withheld, 3 advance tax чл. 43, 4 advance tax чл. 44 (rent). No quarters, no expenses, no single code. See below | Appendix 3 (columns 1–3), Appendix 4 (column 4) |
| `smetka_izplateni_sumi` | Сметка за изплатени суми по чл. 45, ал. 4 ЗДДФЛ (образец № 3а) | Paying enterprise or self-insured payer, **at each payment** | payer name, ЕИК, NRA office; person's names, ЕГН/ЛН/ЛНЧ; contract number and date; quarter boxes; rows 1 amount, 2 statutory expenses (**an amount**: 10, 25, 40 or 60% of row 1), 3 taxable, 4 taxable part, 5 insurable income, 6 contributions (6.1–6.3), 7 amount for advance tax, 8 advance tax, 9 amount received. No payment date, IBAN, income code or self-insured box. See below | Appendix 3 (25/40/60%) or 4 (10%) |
| `nra_income_statement` | Данните от НАП: помощната таблица на предварително попълнената декларация (portal.nra.bg, услуга по чл. 50, с ПИК или КЕП) | NRA, from the payers' reports (чл. 73, ал. 1 and ал. 6) | per row: payer ЕИК and name, income code, amount (employer: column 5), contributions, tax withheld; for the main employer the reliefs used in full (Appendix 10). One item per row, typed (DX15); the scanner reads a printout of it as up to 8 rows (K18, template layout synthetic `[verify]`: the NRA publishes no sample). Employers' data are there after 1 March | Fallback for every appendix where the payer's own document is missing; the payer's document wins on the same ЕИК and code |
| `own_business_income` | — (the person's own figures) | the person | per income code: gross, optional payer ЕИК; for the self-insured who declared it to the payers (no slip or certificate) and for private or foreign clients (DX16) | Appendix 3 |
| `sb_45_7` | Служебна бележка по чл. 45, ал. 7 ЗДДФЛ (образец № 4) | Paying enterprise or self-insured payer, **on request** within 14 days (чл. 45, ал. 8) | payer name, ЕИК; person; year; rows 1 code 601 (compensation for lost profits, penalties), 2 code 603 (interest, also in leasing, except чл. 38, ал. 13), 3 code 604 (production dividends of cooperatives), 4 code 605 (intellectual property by inheritance), 5 code 606 (other sources), 6 advance tax чл. 44а. 2019 text `[verify]`; no 602 on it | Appendix 6 |
| `other_income` | — (the person's own figures) | the person | one чл. 35 income: code 601 to 606, gross, payer, tax withheld (DX16) | Appendix 6 |
| — (no type) | Договор за наем | Parties | landlord, tenant (ЕГН/ЕИК), property address, monthly rent, period. Not a document type of the 2026 pack: rent from individuals is typed through the questions (R1 to R5), rent from companies comes from the slip or the ал. 5 certificate | Appendix 4 |
| `notary_deed` | Нотариален акт (no official sample) | Notary | sale price and date from the deed of the sale; acquisition price, date and basis (purchase, built, inheritance, gift, restitution) from the **acquisition** document, a separate paper; the person's share; whether the price is paid in instalments over several years and the part received in the year (code 502). Typed, DX14 | Appendix 5 Table 1 (501, 502) |
| `broker_statement` | Annual statement / realised gains report (Trading 212, Revolut, IBKR, eToro…; no official form) | Broker or exchange | per trade: instrument, ISIN, asset kind (shares/funds, government securities, other bonds, derivatives, other → 508; crypto → 5082; currency → 509), trade date, venue (regulated EU/EEA market or not: the statement rarely says, the person decides), proceeds, cost, currency (converted at the BNB rate of the trade date); dividends and withholding tax are a separate section. Typed, DX13 | Appendix 5 Table 2 (508, 5082, 509), foreign holdings, dividends |
| — (no type) | Удостоверение за лихви | Bank | interest paid, tax withheld. Not a document type of the 2026 pack; interest on loans between persons (code 603) is `sb_45_7` or `other_income` | — |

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

## Payers' documents for business income and rent (образци № 3 and № 3а)

Source: order ЗМФ-996 of 13 November 2019, ДВ 94/2019 (the 2024 and 2025 editions were not found as files: `[verify]`);
docs/legal/documents-check-2026-11.md, Details 2 and 3. Engineering reading, not legal advice.

- **Сметка за изплатени суми (№ 3а, чл. 45, ал. 4)** is issued at every payment of business income or rent by an
  enterprise or a self-insured payer. It is **not** filled for business income when the recipient is self-insured and
  declared it to the payer in writing (note on the form); a rent slip is issued anyway (rows 5 and 6 empty: no
  contributions on rent). In the fourth quarter the payer withholds tax only if the person asked (note 2, чл. 65, ал. 13).
  Row 3 = row 1 − row 2; row 7 = row 4 − row 6; row 8 = row 7 × 10%; row 9 = row 1 − row 6 − row 8. The rate of row 2
  tells the code group: 10% rent (401–403), 25% (306, 307), 40% (302–305, 3061), 60% (301, 3011).
- **Служебна бележка по чл. 45, ал. 5 (№ 3)** is the year's total from one payer, issued only on request, never in the
  self-insured case above. Row 1 is gross **before** expenses (note 3); row 2 contributions; row 3 tax under чл. 43
  (business columns; Appendix 3 Part III row 1 "ред 3 от Образец № 3"); row 4 tax under чл. 44 (rent column). A lawyer's
  income (3061, 40%) is printed in the "306 и 307" column of the 2019 sample (3061 is newer than the sample): the column
  alone does not give the rate.
- In the product: the slip is expected from company payers (F2 companies with F3 not yes, R2 company or both); the
  certificate is optional and replaces the slips of the same payer (same ЕИК). The code inside a group comes from the
  item (`code_*`, `income_code`, typed) or the answers (F1, F1A); see `contracts/computation/README.md`.
- `sb_45_4` was an invented document (its "ал. 4" is the slip); the type is retired and its old items still compute.

## Without the payer's document (DX15, DX16, DX19)

- **Payslips are not a source.** No rule lets a фиш за заплата replace the employer certificate: it lacks the annual
  reconciliation, the reliefs by type, the code and the main-employer status, and it follows the month earned, not the
  payment. The product has no payslip type; a person without a certificate adds the employer's rows from the NRA data.
- **The NRA data** (handbook and the NRA page on the prefilled return): with an NRA PIK code, or a qualified electronic
  signature with full access to the чл. 50 service, the portal shows a helper table loaded from the employers' reports
  (Appendix 1, reliefs used in full at the main employer in Appendix 10) and the payers' reports (Appendices 3, 4, 5, 6).
  The person confirms, rejects or corrects each row; two rows of one employer and code are confirmed once. Partial
  employer reliefs are not loaded.
- **The self-insured** who declared it to the payers get no slip and no ал. 5 certificate (the forms' notes; чл. 45, ал. 6
  `[verify]`): the income is the person's own per code; the contributions come from the declared insurable income
  (образец 1 monthly, образец 2004 for the year), not from a payer document.
- **чл. 35 income** (handbook 2026, fiches II.III.12 and IV.3А): taxable income is the gross amount; an enterprise or
  self-insured payer withholds 10% advance tax on cash income (чл. 44а; none in Q4 unless asked, none for non-cash income
  or other payers) and issues образец № 4 only on request.

## Relief documents

Types of the 2026 rule pack (`documents.yaml`; all typed, none scanned). Appendix 10 (2025 edition, "Документи, които се
прилагат") attaches only the donation documents, the bank document for young families and forms 2005 and 2006, and none
of them when the relief was used in full at the main employer; the other reliefs need no documents with the return.

| doc_type | Bulgarian name | Fields | Relief | With the return |
| --- | --- | --- | --- | --- |
| — (generated) | Декларации по чл. 22в, ал. 8 и чл. 22г, ал. 7 (образци 2005 и 2006) | the **claimant's** own declaration: declarant, role, children's names, ЕГН, birth date, residence, other parent's names and ЕГН, statement of non-use; signed by the claimant, not uploaded: printed pre-filled from "Your details" (DX10). The old upload `parent_declaration` is retired | Children, children with disabilities | attached (Part III rows 15, 16) |
| `donation` | Дарение (документ, че получателят е от списъка и е получил дарението) | recipient name, ЕИК, kind of recipient (code 01 5%, 02 culture 15%, 03 NHIF children / Assisted Reproduction Centre 50%), amount, date; one item per donation | Donations (Appendix 10 Part IV) | attached |
| `mortgage_bank_certificate` | Удостоверение от банката за лихвите по ипотечния кредит | bank, ЕИК, contract number and date, principal, interest on the first EUR 51 129.19 (100 000 лв) of the principal, all interest. The spouse's names and ЕГН/ЛНЧ (Part V т. 6) are not on it: "Your details" `spouse` (DX12b) | Young families (Part V) | attached |
| `home_repair_invoice` | Документ за платения труд (фактура или друг документ по чл. 6, ал. 1 ЗСч) с документ за плащането | issuer name, ЕИК or ЕГН/ЛНЧ, number, date, labour paid, total paid (Part VIII т. 6.1 to 6.5). The home's address (т. 3) is one per return: "Your details" `repairedHome` (DX12b) | Home repair (Part VIII) | not attached (declared) |
| `foreign_tax_proof` | Документ за платен данък в чужбина | country, kind of income, income, tax paid, currency, number, date | Appendix 9 (not computed yet) | attached |
| — | Експертно решение на ТЕЛК/НЕЛК; удостоверения на пенсионен фонд или застраховател | not document types: the answers (L3, L4, L5) and the amounts in the details (`relief.voluntary_pension`, `relief.voluntary_insurance`) or the employer certificate's rows 7–9 | чл. 18, чл. 19 | not attached |
| — | Банково извлечение | not a document type: the cashless relief is declared (Appendix 10 Part X) | чл. 22д | not attached |

## Where a person gets each document, and from when (AF58)

The 2026 pack (`documents.yaml`, 2026.1.0) tells the client portal why each document is needed, where to get it, from
when it exists and its display group. Engineering reading, not legal advice; every row is `[verify]` until checked
against the act or the NRA's own pages.

| doc_type | Where | Exists from (counted from the year end) | Group |
| --- | --- | --- | --- |
| `sb_45_1` | each employer | 31 January (чл. 45, ал. 1 `[verify]`) | certificate |
| `smetka_izplateni_sumi` | the paying company, at each payment (чл. 45, ал. 4) | at once | certificate |
| `sb_45_5` | the payer, on written request, within 14 days (чл. 45, ал. 5) | 1 January `[verify]` | certificate |
| `nra_income_statement` | NRA portal, PIK or electronic signature, the чл. 50 service | 1 March: payers report by the end of February (чл. 73, ал. 1 and ал. 6 `[verify]`) | statement |
| `own_business_income`, `other_income` | the person's own records | at once | other |
| `sb_45_7` | the paying company, on request (чл. 45, ал. 7 and ал. 8) | 1 January `[verify]` | certificate |
| `notary_deed` | from the sale; copies from the notary or the Registry Agency `[verify]` | at once | contract |
| `broker_statement` | the broker's website or app | 1 January (practice, no legal date) `[verify]` | statement |
| `donation` | the recipient | at once | relief |
| `mortgage_bank_certificate` | the bank | 1 January (practice) `[verify]` | relief |
| `home_repair_invoice` | the company that did the work, with the proof of payment | at once | relief |
| `foreign_tax_proof` | the foreign tax office or payer | at once (depends on the other country) `[verify]` | certificate |

The year's payment details (payee, account, payment code, due date, the early-filing discount of чл. 53, ал. 6, the
refund) are in the pack's `payment.yaml` (AF60), every value `[verify]`; the IBAN there is a placeholder: the tax goes to
the account of the NRA territorial directorate where the person is registered.

## Recognition cues (for rule-based classification)

- Title strings: `СЛУЖЕБНА БЕЛЕЖКА`, `за облагаеми доходи от трудови правоотношения`, `чл. 45, ал. 1`, `чл. 45, ал. 4` (the slip),
  `чл. 45, ал. 5` and `възмездно предоставяне за ползване на права или имущество` (the ал. 5 certificate),
  `СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ`, `ГОДИШНА ДАНЪЧНА ДЕКЛАРАЦИЯ`, `Образец 2001`.
- NRA official forms print an `Образец NNNN` number in a corner and, on barcoded
  variants, a 2D barcode that encodes the form identity and data.
- Fiscal receipt (фискален бон, Наредба № Н-18): a QR code carrying five `*`-separated parts, fiscal device number,
  receipt number (or the unique sale number, УНП), date, time and total `[verify]` exact layout and notations against the
  current text of Н-18 (its appendix on the receipt's content). document-service reads it when the flag `document.barcodes`
  is on (`docscan_bg/fiscal.py`; K09) and offers the parts as candidate fields; the currency is not in the code. A
  receipt is evidence of a payment (for example a home-repair or cashless-payment relief document), not an income document.
  Other Bulgarian documents with codes (invoices with a printed QR, NRA barcoded form variants) have no known layout
  `[verify]`: their payload is kept raw in the extraction result and not interpreted.
- Payroll software (Omeks, Microinvest, Ajur, Plus Minus and others) prints the
  employer certificate with stable layouts; a template per vendor layout pays off.
- Broker statements are English-language born-digital PDFs or CSV; prefer CSV.

## Field validation that makes extraction trustworthy

Apply `bg-identifiers-and-validation` to every ЕГН, ЕИК and IBAN, and these
arithmetic checks before accepting a document:

- `sb_45_1`: on a main employer's certificate, column 5 − contributions = row 6 (one row of code 101) and row 20 ≤
  10% of row 6; on every certificate, column 9 ≤ 10% of column 5. Allow one unit: row 17 is cut to whole units.
- `smetka_izplateni_sumi`: row 3 = row 1 − row 2; row 7 = row 4 − row 6; row 8 ≤ 10% of row 7; row 9 = row 1 − row 6 −
  row 8 (one unit of tolerance; a check over the empty rows 5 and 6 of a rent slip is skipped).
- `sb_45_5`: in each column, the tax ≤ 10% of row 1 (one unit).

A document that fails a check is never auto-accepted; it goes to user confirmation
with the failing fields highlighted.

## Privacy note

These documents contain ЕГН, addresses and income of the user **and third
parties** (other parent, tenants, employers' staff). Store originals encrypted,
keep only fields the form needs, and apply the retention rules in
`skills/design/design-considerations`.

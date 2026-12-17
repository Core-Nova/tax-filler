# Documents check: what we ask for against the official documents (November 2026)

Engineering review, not legal advice. The 2026 forms and certificates are published in late 2026 and
January 2027; every finding below must be re-checked against them before the year opens.

## Status (25 November 2026)

**Done:** all 20 findings and every to-do item DX01 to DX19, with DX12a to DX12c (children on Your details, the forms
2005/2006 check in e2e, and the Appendix 10 personal data). The last ones: finding 16 and DX17 (form.yaml 2026.8.0:
labels and `formRow` of Appendices 1, 3 and 10 from their 2025 editions; the form check and the form skill corrected),
DX12b (spouse data for Part V and the repaired home's address for Part VIII in filing-service, sealed; question L7B and
the чл. 22а, ал. 3 rule in the engine; the L9G help on related persons per § 1, т. 3 ДР ДОПК) and DX18 (tax-law skills
aligned with the rule pack and the official texts; the donation classes relabelled with the official codes 01, 02, 03).
DX21 (pack 2026.0.12, form 2026.9.0): the children reliefs shared with the other parent (the first parent's remainder, the
other parent's L1 "partly" with L1A / L1B) and the young-family "only home" condition for the whole family (L7C).

**Still `[verify]`:**

- every row number and label against the **2026 (EUR) editions** of form 2001 and its appendices (January 2027): Part IV
  rows, the appendix `formRow` values, the codes of Appendix 5 (`sale.code.*`), Appendix 6 (not found as a file) and
  Appendix 4 (not read);
- the 2026 amounts in euro of every relief and cap (`provisional` in parameters.yaml);
- the current editions of образци 3, 3а and 4 (2019 text used) and чл. 45, ал. 6 as the basis of the self-insured
  exception;
- the columns of the NRA helper table (`nra_income_statement` fields follow the certificate);
- open product points: where exempt sales are declared, slots of an instalment sale, foreign-currency trades, codes 503 to
  507, foreign income (Appendices 8, 9); submission-service does not yet print the spouse and the home address on
  Appendix 10, and no client screen edits them (the client echoes them on a save);
- § 1, т. 3 ДР ДОПК was read as quoted in the NRA handbook (lex.bg could not be read in full): re-check against the
  consolidated code.

**What was checked:**

- `services/tax-engine/src/main/resources/rulepacks/2026/documents.yaml` (documents and their fields) and
  `questions.yaml` (pack 2026.0.6: the questions that trigger them);
- the scanner templates in `services/document-service/templates/**` (since CY13 in the rule packs,
  `services/tax-engine/src/main/resources/rulepacks/BG/2026/templates/**`) (anchors, fields, checks, `maps_to`).
  Their layouts are synthetic (made by `docscan.samples`), so this review compares their wording and fields
  with the official samples, not their geometry;
- the flow of confirmed values: filing-service proposals, then `IncomeBuilder2026`, `SalesBuilder2026`,
  `ReliefApplier2026` and `ReliefRules2026`, then `form.yaml`;
- the skills `bg-source-documents`, `bg-form-2001-and-appendices`, `bg-income-types-and-rates`,
  `bg-reliefs-and-deductions`.

**Sources** (downloaded copies were read as untrusted data outside the repository; none contained a real
person's data except document-author metadata, which is not repeated here):

1. **State Gazette no. 94 of 29 November 2019, unofficial section, pp. 118–124.** Order ЗМФ-996 of
   13 November 2019 with the samples of the сметка за изплатени суми and the чл. 45 certificates: образец № 1
   (employment, чл. 45, ал. 1), образец № 3 (other business activity and rent, чл. 45, ал. 5), образец № 3а
   (сметка за изплатени суми, чл. 45, ал. 4), образец № 4 (чл. 35 income, чл. 45, ал. 7), and order ЗМФ-995
   (employer report under чл. 73, ал. 6). Read from the issue as republished by kik-info:
   kik-info.com/forum/index.php?action=dlattach;topic=26016.0;attach=7531 (announced at
   kik-info.com/novini/novini-i-akcenti/Aktualizatsiya-v-smetka-za-izplateni-sumi-i-sluzhebni.153316.php).
   The rest of this report calls these "the 2019 samples".
2. **NRA, employer certificate for 2025** ("Служебна бележка за облагаеми доходи от трудови правоотношения по
   чл. 45, ал. 1 от ЗДДФЛ за 2025 г.", published 28 November 2025; образец № 1 of order ЗМФ-1099 of
   28 November 2025, State Gazette no. 109 of 16 December 2025):
   nra.bg/wps/portal/nra/documents/taxes/zddfl/2025/2d9c4aa1-c78a-47a3-8920-7854e2d17a2b (file
   `служебна бележка_45_1 облагаеми.doc`). "The 2025 certificate" below.
3. **NRA, declarations for 2025** (published 28 November 2025): образец 2005 (чл. 22в, ал. 8)
   nra.bg/wps/portal/nra/documents/documents_priority/53a41081-4fe6-497e-8252-553ab9caef26 and образец 2006
   (чл. 22г, ал. 7) nra.bg/wps/portal/nra/documents/documents_priority/7e48fdab-02ac-4aab-932d-9327c29b10ca.
4. **NRA, appendices for 2025:** Appendix 1 (2011)
   nra.bg/wps/portal/nra/documents/documents_priority/3ecd3b36-f066-44f2-b060-8f97a9bd51de; Appendix 3 (2031)
   …/882ed3f6-c2e6-4db8-aaac-ee46832db8f0; Appendix 5 (2051) …/afb614c3-14f9-4f3d-b9a3-64cde4d347b6;
   Appendix 10 (2010, published 29 December 2025) …/a132e8fa-d574-4821-81b0-ce371c0f9b58.
5. **NRA pages:** prefilled return
   nra.bg/wps/portal/nra/uslugi/predvaritelno-populnena-godishna-deklaracia-za-oblagane-na-dohodite-na-fl;
   documents to attach
   nra.bg/wps/portal/nra/taxes/godishen-danak-varhu-dohdite/dokumenti-koito-se-prilagat-kam-godishnata-danachna-deklaratsiya;
   home repair notice nra.bg/wps/portal/nra/actualno/vuzstanovjavame_do_200_lv_danuk_sled_remont_vkusti.
6. **NRA handbook on ЗДДФЛ, 2026 edition** (kik-info.com/danatsi/naruchnik-zddfl/v/2026/): fiches V.3
   (annual tax on employment income, certificate orders), IV.2 (СИС and certificate, чл. 45, ал. 4–6),
   II.II.10 (home repair).

No filled-in real certificate, СИС or broker statement was found online. Every comparison is against the
blank official samples and their instructions. The current editions of образци 3, 3а and 4 (orders of 2024 and 2025) were not found as files; their 2019 text is used and marked `[verify]`.

## Summary

| #   | Finding                                                                                                                                                                                                                                                                                  | Effect                                                                                                          | Severity |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------- |
| 1   | **Done (DX01).** The certificate's "Облагаем доход" (column 5) is **before** contributions; `IncomeBuilder2026` treats it as after them and never deducts the contributions                                                                                                                               | Employment base too high by the contributions; tax too high by 10% of them                                      | High     |
| 2   | **Done (DX02).** Employer-applied reliefs are derived as `taxable_income − annual_tax_base`; with finding 1 this "relief" is mostly the contributions, and the pool then absorbs the person's real reliefs                                                                                                | Reliefs lost or misreported in Appendix 10; result right only by accident                                       | High     |
| 3   | **Done (DX03).** The tax to deduct is the certificate's **last row** (row 20, total tax incl. the annual reconciliation), not column 9 (advance tax); our anchors would read either                                                                                                                       | Tax withheld wrong by the reconciliation amount                                                                 | High     |
| 4   | **Done (DX06).** Our `sb_45_4` is not a real document: чл. 45, ал. 4 is the **сметка за изплатени суми**; the certificate for other business and rent is **чл. 45, ал. 5, образец № 3**, with four code-group columns and no quarters, no expenses, no single code                                        | Real certificates fail extraction (required quarter fields); the "ал. 4" title phrase matches a СИС             | High     |
| 5   | **Done (DX07).** The engine ignores the document's income code and uses one answer (F1) for the expense rate of all freelance income, and the answers F2/R2 for freelance vs rent                                                                                                                         | Wrong expenses for mixed incomes and for lawyers (code 3061, 40%); certificates unusable when a person has both | High     |
| 6   | **Done (DX10).** `parent_declaration` is the wrong document: forms 2005/2006 are the **claimant's own** declaration (children, other parent, role, residence), signed by the claimant and attached to the return; form 2006 is not asked at all                                                           | Wrong instruction to the user; required attachments missing                                                     | High     |
| 7   | **Done (DX11).** Home repair: the "trader" condition is about the **home** (not part of a trader's enterprise), not the contractor; a firm may do the work. L9D refuses the relief when the contractor is a trader. Appendix 10 Part VIII needs the document's number, date, issuer and EIK/ЕГН, amount   | Relief wrongly refused in the commonest case; Part VIII cannot be filled                                        | High     |
| 8   | **Done (DX04).** A main employer's certificate can list **other employers' income** on extra rows (the employer included it in the reconciliation); we assume one employer per certificate. Codes 102 and 103 are not modelled                                                                            | Double counting if both certificates are uploaded; sailors' base (×10%) wrong                                   | Medium   |
| 9   | **Done (DX05).** Template anchors are not the official wording (table in Details 1, 3, 4); ЕГН fields reject ЛН/ЛНЧ which the forms allow                                                                                                                                                                 | Extraction misses fields on real documents; foreign residents blocked                                           | Medium   |
| 10  | **Done (DX05).** There is no "годишно изравняване" box: the sign is the "Работодател по основно трудово правоотношение към 31 декември" box plus rows 15–19. Appendix 1 has no reconciliation flag                                                                                                        | `reconciliation_done` never found; skill text wrong                                                             | Medium   |
| 11  | **Done (DX08).** СИС fields differ: no payment date or IBAN, no self-insured box (the СИС is not issued to a self-insured person who declared it), row 2 is an **amount**; one СИС per payment; also issued for rent (10%)                                                                                | Fields missing or invented; `count: 1` too low; rent СИС treated as freelance                                   | Medium   |
| 12  | **Done (DX09).** Required/optional reversed: the СИС is always issued, the ал. 5 certificate only on request, and **neither** for a self-insured person who declared it (чл. 45, ал. 6)                                                                                                                   | We require a document the person may not have                                                                   | Medium   |
| 13  | **Done (DX12; образец 2004 by FX08).** Documents the return needs that we do not ask for: bank certificate for young families (attached), donation documents (attached; the engine already reads a `donation` item that documents.yaml does not declare), proof of foreign tax (attached, Appendix 9), образец 2004 (generated) | Return incomplete; donation items cannot be created                                                             | Medium   |
| 14  | **Done (DX13).** Appendix 5 Table 2 (shares, forex, crypto): 10% expenses on the net gain, and one row per code; we deduct no expenses and keep no asset kind                                                                                                                                             | Tax on securities too high by 1% of the net gain (confirmed: чл. 33, ал. 3)                                     | Medium   |
| 15  | **Done (DX15).** The NRA prefilled data gives payer EIK, income code, amount, tax and the reliefs used at the employer; our `nra_income_statement` keeps only name, total and tax                                                                                                                         | The best single source cannot drive the computation                                                             | Medium   |
| 16  | **Done (DX17).** Appendix numbering in the 2025 editions differs from our labels and from the earlier form check (App. 3: payers in Part I, rows 6–10; App. 10: VIII home repair, IX totals, X cashless)                                                                                  | Wrong row labels                                                                                                | Low      |
| 17  | **Done (DX19).** Payslips are not a tax document and no source lets them replace the certificate; the fallback is the NRA data                                                                                                                                                                            | Product decision; see Details 8                                                                                 | Low      |
| 18  | **Done (DX16).** Certificate for чл. 35 income (образец № 4, codes 601–606, Appendix 6) is never asked; `sb_45_4` maps to Appendix 6 wrongly. Образец № 1а (non-taxable employment income) is not needed for the tax                                                                                      | Appendix 6 income missed                                                                                        | Low      |
| 19  | **Done (DX14).** Notary deed lacks the share sold, the acquisition deed as a separate source (cost 0 when inherited or donated), payment in instalments (code 502), the income code                                                                                                                       | Wrong gain for co-owned or inherited property                                                                   | Low      |
| 20  | **Done (DX05).** Template checks: "tax ≤ 10% of base" can fail by under one unit (row 17 truncation on refunds); "base = income − contributions" holds only for rows 2/6 and only on a main employer's certificate                                                                                        | False flags                                                                                                     | Low      |

## Details

### 1. Employer certificate, чл. 45, ал. 1 (образец № 1) — findings 1, 2, 3, 8, 9, 10, 20

**The official sample** (2025 certificate, same structure as the 2019 sample):

- Box "Данни за работодателя": ЕИК/Служебен № от регистъра на НАП; НАИМЕНОВАНИЕ/ИМЕ; checkbox "Работодател по
  основно трудово правоотношение към 31 декември на данъчната година".
- Title "СЛУЖЕБНА БЕЛЕЖКА за облагаеми доходи от трудови правоотношения, изплатени през 2025 г. (по чл. 45,
  ал. 1 от ЗДДФЛ)". Person: "Собствено име, презиме и фамилно име"; "ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП".
- Income table, columns 1–9: № / код / employer that paid (3 EIK, 4 name) / **5 Облагаем доход** /
  contributions for the person's account: **6 удържани по реда на КСО и ЗЗО**, 7 paid in advance through the
  company of a self-insured person, 8 paid abroad / **9 Авансов данък по чл. 42**. Rows 1.1–1.3 code 101,
  row 3 code 102, rows 4.1–4.2 code 103 — **one certificate may hold several employers** (instructions:
  the main employer includes another employer's income when given that employer's certificate).
- Row 2: annual base for code 101 = Σ column 5 − Σ columns 6 and/or 8. Row 5: same for code 103 × 10%.
  Row 6: annual base by чл. 49, ал. 1 (row 2 + row 5).
- Rows 7–14 reliefs: 7 чл. 18; 8 чл. 19 pension; 9 чл. 19 health/life; 10 чл. 20; 11.1–11.3 donations
  withheld (non-main employer only); 12.1–12.3 donation relief by code 01/02/03; 13 children (чл. 22в);
  14 children with disabilities (чл. 22г). A non-main employer fills 7–9, 13, 14 with reliefs used **in
  advance** during the year.
- Row 15: base after reliefs (6 − 7 − 8 − 9 − 10 − 12 − 13 − 14). Row 16: tax (15 × 10%). Row 17: difference
  with column 9, cut to whole units. Rows 18/19: withheld/refunded by 31 January. **Row 20: "Общ размер на
  удържания данък за доходите от трудови правоотношения" (col. 9 + row 18 − row 19).**
- A non-main employer leaves rows 2, 5, 6, 10, 12, 15–19 empty.

**Appendix 1 (2025):** Part I per employer (EIK, name, code, amount); Part II by code column 101/102/103:
row 1 taxable income, row 2 contributions withheld, rows 3–4 self-insured (code 102), row 5 abroad, row 6
base = row 1 − row 2 − row 5, then the total; Part III row 1 "the amount on the **last row** of the
certificate". There is **no reconciliation flag** in Appendix 1; reliefs used in full at the main employer
are ticked in Appendix 10 (first table) and their amounts go only to Appendix 10 Part IX.

**What we do:**

- `IncomeBuilder2026.employmentItem` sets `gross = taxable_income + contributions` and `add()` computes
  `taxable = gross − contributions` = column 5. The comment says the certificate's taxable income "is
  already after the contributions"; the official form and our own template check
  (`annual_tax_base == taxable_income − contributions_withheld`) say it is before. The base is therefore
  column 5, not row 6: **the contributions (about 13.8% of gross for 2026 rates) are never deducted.**
- `noteEmployerRelief` takes `taxable_income − annual_tax_base` when `reconciliation_done`. If the scanner
  reads row 6, that difference is exactly the contributions; if row 15, contributions plus reliefs. The
  result goes to `employer_applied`, which `ReliefApplier2026.assemble` uses as a pool against the
  person's own reliefs (`already = min(pool, allowed)`), so a person with children and a reconciled
  certificate gets max(contributions, children) instead of both.
- `tax_withheld` anchors: "Удържан данък" (label_value) and "Удържан авансов данък" (stacked_table). Neither
  is official wording; the first is closest to row 20, the second to column 9.

**Anchors against the official wording:**

| Field                  | Our anchors                                                                         | Official wording                                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| employer_eik           | ЕИК на работодателя / Идентификационен код                                          | ЕИК/Служебен № от регистъра на НАП (twice: issuer box and column 3)                                                             |
| employer_name          | Наименование на работодателя / на дружеството                                       | НАИМЕНОВАНИЕ/ИМЕ                                                                                                                |
| employee_name          | Имена на лицето / Три имена на лицето                                               | Собствено име, презиме и фамилно име                                                                                            |
| employee_egn           | ЕГН на лицето / Единен граждански номер                                             | ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП                                                                                            |
| tax_year               | за периода / правоотношения през                                                    | изплатени през 2025 г.; през 2025 година е придобил/а                                                                           |
| taxable_income         | Облагаем доход ✓ / … по трудови правоотношения                                      | Облагаем доход (column 5, one value per code and employer)                                                                      |
| contributions_withheld | Удържани задължителни осигурителни вноски / Осигурителни вноски за сметка на лицето | Задължителни осигурителни вноски за сметка на физическото лице → Удържани по реда на КСО и ЗЗО (column 6), plus columns 7 and 8 |
| annual_tax_base        | Годишна данъчна основа / Данъчна основа за годишното облагане                       | four rows start with "Годишна данъчна основа": 2, 5, 6, 15                                                                      |
| tax_withheld           | Удържан данък / Удържан авансов данък                                               | Авансов данък по чл. 42 (column 9); Общ размер на удържания данък … (row 20)                                                    |
| reconciliation_done    | годишно изравняване                                                                 | not on the form; box "Работодател по основно трудово правоотношение към 31 декември…"                                           |

**Checks on a real certificate:**

- `base_equals_income_minus_contributions` holds for row 2 (and row 6 with code 101 only) on a main
  employer's certificate. It cannot run on a non-main employer's certificate (row 6 empty) and fails if the
  field is read from row 15.
- `tax_not_above_ten_percent`: row 16 = 10% of row 15 ≤ 10% of row 6. Row 20 differs from row 16 by the
  truncation of row 17; on a refund it can be up to one unit **above** row 16, beyond the 0.01 tolerance.
  For a non-main employer, monthly advance tax is about 10% of income less contributions; it holds.

**Fix (DX01–DX05):** extract the table, not single labels: per row code, employer EIK and name, column 5,
columns 6–8, column 9; rows 6 and 15; reliefs rows 7–14 by type; rows 16–20; the main-employer box. In the
engine: base = column 5 − columns 6 and 8 (code 103 × 10%); tax to deduct = row 20 when present, else Σ
column 9; employer reliefs by type from rows 7–14 into Appendix 10 (tick "used in full" only when the
whole allowed amount was used, else the part counts through row 20 and Appendix 10 recomputes the full
relief, as the Appendix 10 Part VI/VII notes say). Rows for other employers on a main employer's
certificate become separate Appendix 1 Part I rows and are matched by EIK against other uploaded
certificates.

**Done (DX01–DX05, November 2026):**

- DX01: `EmploymentCertificates2026` (called by `IncomeBuilder2026`) takes `taxable_income` as column 5: gross = column 5,
  contributions = columns 6–8, base = gross − contributions. Golden cases 10, 19 and 20 were rebuilt on the certificate's
  meaning; the other golden cases with an `sb_45_1` item carry no contributions, so their numbers do not change.
- DX02: relief rows 7, 8, 9, 10, 12, 13, 14 are fields `relief_*` of the item; `ReliefApplier2026` treats them as part of
  the person's relief of the same type (allowed = larger of claim and employer amount, cut to the cap; `alreadyApplied` =
  the employer's part); Appendix 10 has `app10.<relief>.employer`; the `employer_applied` pool is gone. Row 11 is not read.
- DX03: `tax_total` (row 20) and `advance_tax` (column 9); the tax withheld is row 20; `tax_withheld` of earlier items is
  read as row 20, `reconciliation_done` as `main_employer`.
- DX04: `other_1_*` and `other_2_*` hold a main employer's rows for other employers (EIK, code, column 5, contributions); a
  separate certificate with that EIK is not counted (WARNING `employer_income_on_main_certificate`, or
  `duplicate_employer_income` when the amounts differ or the employer appears twice). Codes: 102 is computed like 101
  (its final contributions of образец 2004 are not modelled); 103 has the base × 10% (row 5, parameter
  `employment.seafarer_base_percent`, provisional). The scanner reads row 1.1 only; the other rows are typed.
- DX05: templates `sb_45_1/*.yaml` version 2 with the official anchors and title, `main_employer` (the box), field type
  `personal_id` (ЕГН or ЛНЧ), checks with one unit of tolerance and the base check only `when: main_employer`; the synthetic
  samples follow the official wording and rows.

### 2. Certificate for other business activity and rent — чл. 45, ал. 5, образец № 3 (our `sb_45_4`) — findings 4, 5, 12, 18

**The official sample** (2019 text; current edition `[verify]`): issuer name, ЕИК/Служебен №, ТД на НАП;
title "СЛУЖЕБНА БЕЛЕЖКА за доходи от друга стопанска дейност и/или от наем или от друго възмездно
предоставяне за ползване на права или имущество (по чл. 45, ал. 5 от ЗДДФЛ)"; person name and
ЕГН/ЛНЧ/Сл. №; year. Four columns: **"Доходи с код 301" | "код от 302 до 305" | "код 306 и 307" | "код
от 401 до 403"**. Rows: **1 Размер на изплатения доход** (gross, before expenses: note 3), **2 Удържани
задължителни осигурителни вноски за сметка на лицето по КСО и ЗЗО**, **3 Авансово удържан данък по чл. 43**,
**4 Авансово удържан данък по чл. 44** (rent). Issued on request, within 14 days; **not issued** when the
recipient is self-insured and declared it to the payer (now чл. 45, ал. 6, handbook IV.2).

The Appendix 3 instructions (as quoted in the brief) take "ред 3 от Образец № 3" as the tax withheld, which
matches row 3 above.

**What we do:** the template looks for "чл. 45, ал. 4", "Код на вида доход" (one 3-digit code), four
required quarterly amounts, "Общо брутен доход за годината" and "Нормативно признати разходи". None of these
is on the form. The title phrase "чл. 45, ал. 4" is printed on the СИС ("СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ по чл. 45,
ал. 4"), so the two templates compete. `maps_to: [3, 4, 6]` includes Appendix 6, which has its own
certificate (образец № 4).

In the engine, `certificateKind()` decides freelance or rent for **all** certificates from the answers F2
and R2 and raises `income_kind_ambiguous` when both apply; `income_code` and `statutory_expenses` are
never read; the expense rate is one value from F1.

**Official code table (Appendix 3, 2025 edition):** 301 and 3011 (subsidies for 301): 60%; 302–305, the
subsidy code for 302, and **3061 lawyers**: 40%; 306 (other liberal professions) and 307 (civil contracts):
25%. Rent codes 401 (immovable), 402 (movable), 403 (franchise, factoring, other use of rights), 10%,
Appendix 4 `[verify App. 4 rows]`. Our F1 values map: civil → 307 ✓; profession → 306 ✓ except lawyers
(3061, 40%) ✗; royalties → 304 ✓; farming → 301 (60%) or 302/303 (40%) — one answer cannot tell.

**Fix (DX06–DX09):** rename the type to the real basis (`sb_45_5`, "Служебна бележка по чл. 45, ал. 5
(образец № 3)"), rebuild the template as a 4 × 4 grid, one income per non-empty column (category and
expense group from the column, rent tax from row 4). Ask the exact code only for the 302–305 and 306–307
groups when it changes the rate (lawyer, farmer type). Make it optional ("ask the payer if you have no
СИС"), and not expected at all when F3 = yes and the person declared it to the payer.

**Done (DX06, DX07, November 2026).** Source: the 2019 sample (ДВ 94/2019, образец № 3); a search for the 2024/2025
editions on nra.bg found nothing again, so the 2019 text stays `[verify]`. The code table and rates are those of
Appendix 3 (2025 edition): 301 and 3011 60%; 302 to 305 and **3061 (lawyers) 40%**, confirmed; 306 and 307 25%.

- DX06: document type `sb_45_5` ("Годишна служебна бележка от платеца (чл. 45, ал. 5)"), fields per column with the
  official labels: `income_301`, `contributions_301`, `tax_301`, the same for `302_305` and `306_307`, and `income_401_403`,
  `tax_401_403` (row 4); `code_302_305`, `code_306_307`, `code_401_403` are typed choices (the form prints no code). Template
  `templates/sb_45_5/standard.yaml` with a new extraction region `grid` (row label × column header), title phrases
  "СЛУЖЕБНА БЕЛЕЖКА", "възмездно предоставяне за ползване на права или имущество", "чл. 45, ал. 5 от ЗДДФЛ", negatives
  "СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ", "чл. 45, ал. 4", "чл. 45, ал. 1" (and "чл. 45, ал. 5" added to the `sb_45_1` negatives);
  synthetic samples draw the payer box, title, notes and the 4 × 4 table. The `sb_45_4` template is deleted.
  **Migration:** `sb_45_4` stays in documents.yaml as `retired: true` (never listed, fields kept); its confirmed items
  compute as before (code from `income_code` if it is a code of the table, else from F2/F1 or R2 as before).
- DX07: `IncomeCodes2026` and `PayerDocuments2026`: one income per filled column or slip, each with `code`,
  `expenseRate`, `payerEik`, `payerName`; rates `expense.code.<code>` in parameters.yaml. The code inside a group comes
  from the item, from the column when unambiguous (301, rent 401), or from F1 (new option `lawyer` → 3061; F1A new for
  farming: registered 301, other 302, forest 303); otherwise the group's rate with no code and WARNING
  `income_code_unknown`. Appendix 3 Part II by expense column (`app3.II.c60|c40|c25.*`) and Part I payers of 304 and 307
  (`app3.I.payer304[]`, `app3.I.payer307[]`, `app3.I.other304`, `app3.I.other307`) in form.yaml 2026.4.0.

### 3. Сметка за изплатени суми — чл. 45, ал. 4 (образец № 3а) — findings 11, 12

**The official sample** (2019 text; current edition `[verify]`): issuer name, EIK, ТД на НАП; "Този образец
не се попълва, когато получателят … е самоосигуряващо се лице и е декларирало това…"; person name and
ЕГН/ЛН/ЛНЧ; "Съгласно договор №", "Дата на договора"; quarter boxes І–ІV ("отбележете тримесечието, през
което е изплатена сумата"). Rows: **1 Сума по тази сметка**; **2 Нормативно признати разходи за дейността
(10%, 25%, 40% или 60% от ред 1)** — an amount; **3 Облагаем доход по тази сметка (ред 1 – ред 2)**; 4
taxable part (filled by the person, reduced-capacity case); 5 insurable income; **6 contributions**
(6.1 pensions, 6.2 ДЗПО, 6.3 health); 7 amount subject to advance tax (4 − 6); **8 Удържан авансов данък
(ред 7 × 10%)**; **9 Сума за получаване (ред 1 – ред 6 – ред 8)**. Additional data by the person: reduced
capacity; wish to have tax withheld in Q4; insured on the maximum income; pensioner. "Дата на
предоставяне", signature. No income code: the expense rate tells the group (10% rent; 25%, 40%, 60%
business).

**Against ours:**

| Our field                         | Official                                                   |
| --------------------------------- | ---------------------------------------------------------- |
| payment_date (required)           | not on the form: quarter box, contract date, date of issue |
| expense_percent (type money, "%") | row 2 is an amount; the rate is row 2 ÷ row 1              |
| taxable_income                    | row 3 ✓                                                    |
| contributions_withheld            | row 6 (sum of 6.1–6.3) ✓                                   |
| tax_withheld                      | row 8 ✓ (zero in Q4 unless the person asked)               |
| net_amount                        | row 9 ✓                                                    |
| payout_iban                       | not on the form                                            |
| self_insured                      | not on the form (the СИС is not issued in that case)       |
| —                                 | missing: contract number and date, quarter, row 4, row 5   |

**Checks:** `net_equals_gross_less_deductions` matches row 9 ✓. `taxable_equals_gross_less_expenses` is
right in meaning but must use row 2 as an amount: row 3 = row 1 − row 2.

**Documents.yaml:** `count: 1` but a СИС is issued **at each payment**; listed only under F2 companies,
but a company tenant also issues one for rent (10%, no contributions: note 2 of the form).

**Done (DX08, DX09, November 2026).** Fields as on образец № 3а (2019 text, `[verify]`): payer box, person (ЕГН/ЛН/ЛНЧ),
`contract_number`, `contract_date`, `quarter` (typed choice), rows 1 `gross_amount`, 2 `statutory_expenses` (amount), 3
`taxable_income`, 4 `taxable_part`, 5 `insurable_income`, 6 `contributions_withheld`, 7 `advance_base`, 8 `tax_withheld`, 9
`net_amount`, and a typed `income_code`; `payment_date`, `payout_iban`, `self_insured`, `expense_percent` are gone (old
items' `expense_percent` is still read when row 2 is empty). Template version 2 with checks row 3 = 1 − 2, row 7 = 4 − 6,
row 8 ≤ 10% of row 7, row 9 = 1 − 6 − 8 (one unit). The engine takes the code group from the rate of row 2 (within one
unit); 10% is rent (Appendix 4), so a company tenant's slip is offered and computed. Documents: the slip is required for
F2 companies with F3 not yes and for R2 company or both (rent slips are issued to the self-insured too), any number,
repeatable, and an `sb_45_5` of any payer counts for it (`satisfiedBy`); `sb_45_5` is optional and listed in the same
cases. Help texts of F2, F3, R2 and both documents say when each is issued. чл. 45, ал. 6 as the current basis of the
self-insured exception stays `[verify]` (the forms' own notes are the source used).

### 4. NRA data (справка / prefilled return) — finding 15

The prefilled return loads employer data (чл. 73, ал. 6 report: same columns as the certificate, by
code and employer) into Appendix 1 and the reliefs used in full at the main employer into Appendix 10;
payer reports (чл. 73, ал. 1) into Appendices 3, 4, 5 and 6; advance tax the person paid and чл. 20
contributions; self-insured insurable income; non-taxable income into Appendix 13. The person confirms,
rejects or corrects each row; duplicate rows for one employer and code must be confirmed once. Partial
reliefs are not loaded. The employer data is in the NRA after 1 March (Appendix 10 note).

Our `nra_income_statement` keeps payer name, total income, tax withheld, and the engine does not read it.
It needs per row: payer EIK, name, income code, amount, contributions, tax; and the reliefs used at the
employer. The skill calls the same document `nap_spravka_dohodi`.

**Done (DX15, November 2026).** Source: the NRA page on the prefilled return (read again November 2026): access with an
NRA PIK code, or a qualified electronic signature with full access to the чл. 50 service; the helper table loads employers'
data into Appendix 1 and the reliefs used in full at the main employer into Appendix 10, payers' data into Appendices 3 to
6; each row is confirmed, rejected or corrected; "when there is more than one row from the same employer for the same
income code, confirm only one". The page names no columns: the fields follow the certificate (column 5, contributions,
tax) `[verify on the portal]`.

- `nra_income_statement` is now **one item per row** (repeatable, label `payer_name`, no count): `payer_eik` and
  `income_code` (choice of every code we compute: 101 to 103, 301 to 307 with 3011 and 3061, 401 to 403, 601 and 603 to
  606) and `amount` required, `contributions`, `tax_withheld`, `main_employer`, the seven `relief_*` fields of `sb_45_1`,
  `tax_year`. Old entries (total only) keep `total_income` and are not computed (WARNING `nra_row_incomplete`). The skill
  now uses the product's type name.
- `NraStatement2026`: the code gives the category; a row whose payer EIK and code a payer document gives (certificate
  rows, a main employer's rows for others, `sb_45_5` columns by code or code group, slips, `sb_45_7` rows, typed entries
  with a payer EIK) is not counted: WARNING `nra_row_duplicates_document` (amounts within one unit) or
  `nra_row_amount_differs` (the NRA item and the document items referenced; never summed, the payer's document wins). A
  repeated row of one payer and code counts once (`nra_row_repeated`). The other rows are the fallback: employment like a
  certificate row (with its reliefs as employer reliefs), business and rent with the code's rate, other sources at gross.
  `sb_45_1`, the slips, `own_business_income` and `other_income` are `satisfiedBy` the NRA statement. Golden 65.

### 5. Declarations for children, образци 2005 and 2006 — finding 6

**Official 2005 (for 2025):** filled and **signed by the declarant** (the person claiming). Part I:
declarant's ЕГН/ЛН/ЛНЧ and code, names, residence (Bulgaria / EU-EEA), the statement that the other parent
will not claim, and (row 6, only when given to an employer) no enforceable public debts or "will file a
return". Part II, one table per child (three, plus extra rows): declarant's role at 31 December (parent,
foster parent, guardian, relative, parent without custody after divorce or without marriage), child's
names, ЕГН/ЛН/ЛНЧ, birth date, residence, not placed in full state care; **other parent's names and
ЕГН/ЛН/ЛНЧ**. Part III: documents attached (only for EU/EEA residents). Date, signature of the declarant
or the proxy. **2006** has the same structure for a child with 50% or more disability, and needs a copy of the
ТЕЛК/НЕЛК decision only when given to the employer. Both: when the relief was used in full at the main
employer, the declaration is not attached again; a tick in Appendix 10 replaces it.

**What we do:** `parent_declaration` "Декларация от другия родител", fields other parent's name, ЕГН and a
date, required when L1 = "no". This tells the user to obtain a document from the other parent. 2006 is
never listed (L2). The form check (finding 8) already requires submission-service to render 2005/2006.

**Fix (DX10):** replace `parent_declaration` with two generated attachments (2005 when the children
relief is claimed in the return, 2006 when the disability relief is), filled from "Your details" (children,
other parent, role, residence) and confirmed by the user; drop the upload.

**Done (DX10, November 2026).** Source: образци 2005 and 2006 for 2025 (Part I т. 1 to 6, Part II tables т. 1 to 7, Part III,
instructions). `parent_declaration` is `retired: true` (never listed, fields kept; the engine never read it), so no upload is
asked for the children relief. filing-service "Your details" gained `taxResidence` and `children[]` (names, ЕГН/ЛНЧ, birth
date, residence, the declarant's role т. 1 to 6, statement т. 6.8, `disabled`, the ТЕЛК/НЕЛК decision, the other parent),
sealed as one JSON value with FieldCipher (`children_enc`, migration V10), validated by path, masked like the person's own
number; the counts `children.count` and `children.disabled_count` follow from the children when given. New
`GET /v1/cases/{id}/details/children` gives submission-service the declarant and the children (numbers whole for the owner in
person only). submission-service reads it with the caller's token at each download when Part III lists form 2005 or 2006
(never stored in the snapshot, never logged) and prints a pre-filled sheet per form in the order of the official form (Part
I, one Part II table per child; form 2006 only the children with a disability, with the decision), still marked as a helper
sheet: the official layout is not reproduced. Data of another case version, or masked numbers, print as blank lines. The
statement that the other parent will not claim stays for the person to tick at signing. Forms 2005/2006 attach only for the
part claimed in the return (FX08, DX02). L1 and L2 help say who signs. The client echoes the children back on a save; a
screen to enter them is still to build.

### 6. Notary deed and broker statements — findings 14, 19

**Appendix 5 (2025):** Table 1 per sale: code (501 real estate, 502 real estate paid in instalments, 503
vehicles and other listed movables, 504 movables in instalments, 505 leasing with transfer, plus codes for
чл. 27, ал. 5 and sale of a sole trader's business), sale price, acquisition price, positive difference,
expenses 10% (501, 502, 505 only), part received in the year (502, 504), taxable income. Table 2 per code
(shares and other financial assets; foreign currency trading; virtual currencies/crypto): total sale
prices, total acquisition prices, **gains and losses per transaction**, net, **expenses 10% of the net
(row 6)**, taxable income. The appendix has no date columns: dates only decide the чл. 13 exemption.
Acquisition price is "documented", **zero** for property received as a gift or without documents, CPI
updated to 1997 for property acquired before 1998.

**Notary deed:** no official sample. For чл. 33 the facts are: price agreed (the sale deed), acquisition
price (the **acquisition** deed or other document, a separate paper), dates of both, type (home, other
real estate, agricultural or forest land), the **share** sold, payment schedule (instalments → code 502),
co-sellers. Our fields lack the share, instalments, the acquisition basis (bought / inherited / gift) and
the code.

**Broker statements:** no official form. Foreign brokers give a yearly realised gain/loss report per
trade (instrument, ISIN, trade dates, quantity, proceeds, cost basis, fees, currency), and often a
dividend and withholding section. What we need per lot: asset kind (share or fund / currency / crypto
for the Table 2 code), proceeds, cost, currency and trade date for conversion, and the trading venue
(regulated EU/EEA market for the exemption; UK venues are not EU since 2021 `[verify]`). A statement rarely
states "regulated market", so the user or a venue (MIC) list must decide. The engine nets
Σ proceeds − Σ cost, equal to gains minus losses, but takes no 10% expenses `[verify on the 2026 form]`,
and keeps one pool for all kinds.

**Done (DX13, DX14, November 2026).** Sources: ЗДДФЛ consolidated text (trudipravo.bg, read November 2026): чл. 13, ал. 1,
т. 1, т. 3 and т. 26, чл. 33, ал. 1 to 7, § 1, т. 11 ДР; Appendix 5 (образец 2051, 2025 edition) with its instructions. The
2026 handbook fiches on kik-info were not needed: the law text answered every question.

- **Table 2 (DX13).** чл. 33, ал. 3 (in force since 2024): the sum of the year's gains per trade less the sum of the year's
  losses per trade, **less 10% expenses**, in one sentence for financial assets, virtual currencies and currency trading. The
  form agrees: rows 1 to 3 are codes **508** (shares, units, compensation instruments, investment bonds, other financial
  assets), **5082** (virtual currencies, crypto-assets) and **509** (foreign currency trading), row 4 their sum, row 5 =
  row 4 col. 5 − col. 6 (0 if negative), row 6 = 10% of row 5, row 7 = row 5 − row 6. So losses net **across** codes; no
  carry forward. The regulated market exemption (т. 3, § 1, т. 11, б. "а") covers shares, fund units, rights and
  government securities on a regulated market (чл. 152 ЗПФИ), plus fund redemptions and tender offers (б. "б" to "г");
  not company bonds, derivatives, currency or crypto. `broker_statement` gained `asset_kind` (shares, government_bonds,
  bonds, derivatives, other → 508; crypto → 5082; forex → 509), `income_code` (used without a kind), `trade_date`, `venue`;
  `regulated_market` keeps its meaning and exempts only the kinds above (WARNING `regulated_market_not_exempt`
  otherwise; items without a kind read as shares, as before). `SecuritiesSales2026` builds `securities` (Table 2) and
  form.yaml 2026.6.0 rows `app5.t2.*`. Golden 13 and 44 changed (10% off the net: 4000 → 3600, 5000 → 4500); new 60, 61.
- **Table 1 (DX14).** чл. 33, ал. 1 confirms the 10% on the positive difference (the parameter is no longer provisional).
  **Inherited property:** чл. 13, ал. 1, т. 26 makes the sale of property acquired by inheritance or bequest, or restituted,
  not taxable at all, so the question of an inherited acquisition price does not arise (`acquired_by` inheritance or
  restitution → exemption `inherited`, no slot used). **Gift:** acquisition price 0 (ал. 6, т. 3). **Before 1998:** the
  documented price updated with the CPI up to 1997 (ал. 6, т. 7) is not computed: WARNING `sale_cost_before_1998`.
  **Instalments:** ал. 7 and column 9 formula 2: (difference − 10%) × part received in the year ÷ price, code 502. **Share:**
  `share` ("1/2", "50", "50%") applies to price and cost. The holding period comes from the item, from the deed's two dates
  ("more than" 3 or 5 years, parameters `sale.realestate.exempt.home_years|other_years`) or from P2; the slots (one home,
  two other properties, land unlimited) are counted per sale across the year. `notary_deed` gained `acquired_by`, `share`,
  `instalments`, `received_in_year`, `income_code`; `acquisition_cost` is no longer required (0 for a gift, not needed when
  inherited); the help says the acquisition price comes from the acquisition document. `PropertySales2026`, form rows
  `app5.t1.*`. New golden 62 (inherited flat), 63 (half share), 64 (instalments over two years).
- **Open `[verify]`:** the codes on the 2026 form (`sale.code.*` are provisional); where an exempt sale is declared, if
  anywhere (Appendix 5 has no row for it; we keep the list `app5.transfer[]` outside the official rows); whether a sale paid
  in instalments over several years uses up a чл. 13 slot in the year of the deed or in each year; a co-owned property
  whose shares were acquired at different times or on different bases (one deed item per share is the workaround);
  inherited shares (т. 26 applies to them too, `broker_statement` has no basis field); conversion of foreign-currency trades
  (still ERROR `sale_currency_not_converted`); codes 503 to 507.

### 7. Documents we miss — findings 7, 13, 18

| Document                                                                                                                 | Needed? (2025 sources)                                                                                                            | documents.yaml                      | Trigger     |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------- |
| Bank certificate of mortgage interest (чл. 22а)                                                                          | **attached** (Appendix 10 Part V; also spouse data, principal, contract date)                                                     | no                                  | L7/L7A      |
| Donation documents (чл. 22)                                                                                              | **attached**: proof the recipient is on the list and received the gift                                                            | no (engine reads a `donation` item) | L6          |
| ТЕЛК/НЕЛК decision (чл. 18)                                                                                              | not attached ("other reliefs need no documents"); valid in the year                                                               | no                                  | L3          |
| Voluntary insurance (чл. 19)                                                                                             | not attached; insurer's certificate useful for the amount; employer-withheld amounts are on the certificate rows 8–9              | no                                  | L4/L5       |
| Home repair labour document (чл. 22е)                                                                                    | not attached, but Part VIII asks: document no. and date, issuer name and EIK/ЕГН, amount paid, address of the home, sole/co-owner | no                                  | L9          |
| Образец 2004 (self-insured)                                                                                              | attached, generated by us                                                                                                         | no (form check FX)                  | F3 = yes    |
| Proof of tax paid abroad, contributions abroad                                                                           | attached (Appendix 9)                                                                                                             | `foreign_tax_proof` (DX12)          | A3 = yes    |
| Certificate чл. 45, ал. 7, образец № 4 (чл. 35: compensation, interest, cooperative dividends, IP by inheritance, other) | not attached; feeds Appendix 6                                                                                                    | `sb_45_7`, `other_income` (DX16)    | S1 `other_sources`, O1, O2 |
| Образец № 1а (non-taxable employment income)                                                                             | not needed for the tax; Appendix 13 is prefilled                                                                                  | no                                  | —           |

**Home repair condition.** Appendix 10 Part VIII (2025) and handbook II.II.10: the work may be done by a
Bulgarian or EU/EEA resident person or firm with a document carrying the accounting particulars and proof of
payment; the **home must not be part of the enterprise of a trader**; the claimant and the contractor must
not be related. Our L9D ("the contractor is not a trader and not related") and the FX11 rule
(`relief_contractor_condition`) refuse the relief when a firm did the work. `[verify against чл. 22е]`

**Done (DX11, November 2026).** The law (чл. 22е, ал. 1, consolidated text as published by trudipravo.bg; the 2026 handbook
fiche II.II.10 and the NRA notice agree): т. 3 the improvements or repair were done by **local persons** of an EU or EEA state;
т. 4 the residential property **is not included in the enterprise of a person who carries on business as a trader** under the
Commercial Act; т. 5 a document for the labour with the particulars of чл. 6, ал. 1 of the Accountancy Act, with a payment
document; т. 6 the taxpayer and **the person who did the repair are not related persons**; ал. 5 the conditions are declared in
the return (Appendix 10 Part VIII т. 1 to 7). So a firm may do the work. Questions (pack 2026.0.8): L9D is dropped (its meaning
changed; a stored answer is ignored) and replaced by L9E "who did the work" (`bg`, `eu_eea`, `other`, `unsure`; т. 3, Part VIII
т. 4), L9F "the home is not part of a trader's business" (т. 4, Part VIII т. 5) and L9G "you are not related to whoever did
the work" (т. 6, Part VIII т. 7). `HomeRepairRelief` checks the three and reports each one not met (WARNING
`relief_contractor_condition` for L9E/L9G, new `relief_home_business_condition` for L9F; ERROR `answer_missing` when one is
absent). New document type `home_repair_invoice` (required when L9 is yes, repeatable): issuer name, EIK or ЕГН/ЛНЧ, number,
date, labour paid, total paid; the relief sums the labour (documents win over the detail `relief.home_repair`), and
`reliefs[key=home_repair].documents` with form rows `app10.VIII.document[].amount` (form model 2026.5.0) carry Part VIII т. 6.
Golden 52 now has L9G "no"; 39 and 51 unchanged in numbers; new 58 (a firm with two documents). Open: the home's address
(Part VIII т. 3) is not collected separately (the person's address is in the details); the issuer's name and personal number
stay in filing-service, so the PDF does not print them.

**Done (DX12b, November 2026).** What Appendix 10 still lacked. Sources: Appendix 10 (2025 edition) Part V т. 1 to 8 and
Part VIII т. 1 to 9 with the instructions; the NRA handbook on ЗДДФЛ 2026, fiche II.II.6 (чл. 22а, ал. 1 to 6); § 1, т. 3 ДР
ДОПК as quoted in the NRA handbook on ЗКПО 2026, fiche XI.2 (the lex.bg text could not be read in full).

- **The rule (чл. 22а, ал. 3 and 6):** the young-family relief is used "при условие че съпругът/съпругата няма да ползва
  данъчното облекчение за съответната данъчна година"; it is **not split**: if both use it, each owes the tax on their part.
  New question L7B (pack 2026.0.11; asked when L7 and L7A are yes): "Will your spouse claim the young-family relief for 2026?"
  `MortgageInterestRelief` applies only with "no"; "yes" is WARNING `relief_spouse_claims`, "not sure" `relief_answer_unsure`,
  no answer ERROR `answer_missing`; `mortgage_bank_certificate` is listed and required only with L7B "no". Golden 33, 34 and
  59 gained L7B "no" (numbers unchanged); new unit tests for "yes", "not sure" and a missing answer (base stays 20 000.00;
  with "no" 20 000.00 − 1 500.00 = 18 500.00).
- **Personal data in filing-service (never in the engine):** "Your details" `spouse` (Part V т. 6.1 to 6.4 names and
  ЕГН/ЛНЧ, the code т. 6.5 follows from the number; т. 3 `loanSignedBy`) and `repairedHome` (Part VIII т. 3.1 to 3.5; one per
  return, since the relief is for one home, rather than a field on every `home_repair_invoice`). Each is one JSON object
  sealed with FieldCipher (migration V11, `spouse_enc`, `repaired_home_enc`), validated by path, the spouse's number masked
  like the person's own (always for a delegate; an echoed mask keeps it), never logged, in the data export in clear for the
  owner. contracts: filing.yaml (`Spouse`, `HomeAddress`), the BFF schema accepts them, the client echoes them on a save.
- **Related persons (L9G help):** rewritten from § 1, т. 3 ДР ДОПК: spouses; relatives in the direct line without limit;
  collateral relatives **up to the third degree** (the old text named only siblings); in-laws up to the second degree;
  employer and employee; partners; a person and a firm they manage or control or hold more than 5% of the votes of;
  persons one of whom made a **gift** to the other.
- **Done (DX20):** the spouse and the address are entered on "Your details" and printed in Appendix 10.

**Done (DX21, November 2026).** Sources: Appendix 10 (образец 2010, 2025 edition) Parts VI, VII and IX and the instructions
on чл. 22в and 22г ("ВАЖНО": when the relief is higher than the sum of the declarant's annual bases, the difference may be
used by the other parent in their own return under чл. 50; together never above the allowed amount); forms 2005 and 2006
(2025; 2005 also says that when the other parent did not use the relief in full, the difference may be used by a return);
the NRA handbook on ЗДДФЛ 2026, fiches II.II.7 (чл. 22в, ал. 4 and ал. 6, т. 1; example: base 5000 EUR, relief 6135.50
EUR, the other parent may use 1135.50 EUR), II.II.8 (чл. 22г, ал. 4) and II.II.6 (only home: ownership counts, not use;
neither spouse nor a minor child may own another home or a share, nor jointly; ВАС 8612/2011, 1765/2012).

- **How the remainder is declared.** The parent who uses it files their own return with Appendix 10 Part VI: rows 1 to 3
  the full amount for the number of children, **row 4 the amount the other parent used**, row 5 = the amount − row 4 (Part
  VII: row 2 = count × amount, row 3 used by the other parent, row 4 = row 2 − row 3), and attaches form 2005 (2006); the
  other parent's identity is on form 2005, not on Part VI. So the engine gets one amount per relief. Questions (pack
  2026.0.12): L1 gains `partly` ("only part: their income was not enough and I use the rest"; "yes" relabelled "yes, in
  full"); new L1A (MONEY, children) and L1B (MONEY, asked when L2 is yes) = what the first parent used (their Part IX rows
  7 / 8, column 4, employer part included). `claimed` = full − used (never below 0; above the full amount WARNING
  `relief_used_by_other_above_full`), `usedByOther` the used amount; a missing L1A / L1B is ERROR `answer_missing`.
- **The first parent.** `claimed` is the full amount (Part VI row 5, Part VII row 4), `allowed` what the base took (Part IX
  rows 7 / 8, column 4); when the base runs out the difference is the relief's `remainder`, and WARNING
  `relief_remainder_children` / `relief_remainder_children_disabled` names the remainder and the amount used (what the
  other parent enters on row 4). A parent who already uses a remainder passes nothing back. Form 2026.9.0:
  `app10.children.used_by_other` VI.4, `.claimed` VI.5, `.allowed` moved from VI.5 to IX.7, `.remainder` (no form row); the
  same for `children_disabled` (VII.3, VII.4, IX.8). Before, VI.5 / VII.4 held the allowed amount, which differs from the
  form when the base runs out.
- **Only home (чл. 22а, ал. 1, т. 3; Part V т. 5).** New L7C (asked when L7 and L7A are yes, after L7B so the client's
  L7A → L7B order holds): did you, your spouse or a child under 18 own another home or a share of one in 2026 (alone,
  jointly, marital property, inherited share, rented out). "no" lets the relief through; "yes" is WARNING
  `relief_other_home`, "not sure" `relief_answer_unsure`, no answer ERROR `answer_missing`; L7B is unchanged and both are
  reported at once. `mortgage_bank_certificate` is required only with L7C "no" and L7B "no". L7 keeps its key and meaning.
- **Golden cases:** 69 (two children, base 5000.00: allowed 5000.00, remainder 6135.50 − 5000.00 = 1135.50, result
  −500.00), 70 (the other parent: L1A 5000.00, claimed 6135.50 − 5000.00 = 1135.50, base 20000.00 − 1135.50 = 18864.50, tax
  1886.45, result −113.55), 71 (case 33 with L7C "yes": no relief, base 36000.00, tax 3600.00, result 0.00); 50 now shows
  its remainder 6135.50 − 6000.00 = 135.50; 33, 34, 59 gained L7C "no" (numbers unchanged). Unit tests:
  `ChildrenRemainderTest`, `ReliefStepsTest` (only home), `FormModelTest` (rows), `InterviewTest`, `DocumentsTest`.
- **`[verify]`:** the instructions compare the relief with the **sum of the bases**; the engine passes on the part the base
  could not take after the earlier reliefs of чл. 21 (чл. 18 to 20, and чл. 22в before 22г), i.e. Part IX column 3 − column
  4, which is larger when an earlier relief used part of the base. "Only home during the tax year" for a home sold or bought
  during the year is not settled by the sources read; L7C asks about any time in 2026 (the stricter reading).
- **Open:** submission-service and the client show the new rows and warnings generically; no client screen explains L1A
  / L1B beyond the question help. A parent using a remainder relies on the amount the first parent tells them.

### 8. Payslips — finding 17

No source says a payslip (фиш за заплата) can replace the certificate. Appendix 1 Part III takes the last
row of the certificate "ако такава е поискана", and the NRA preloads the employer's чл. 73, ал. 6 data:
the certificate is not mandatory, and the alternative is the NRA data, not payslips. A payslip lacks the
annual reconciliation (rows 15–20), the reliefs by type, the income code, the main-employer status, and is
on the month earned while the certificate is on income **paid** in the year (a December salary paid in
January belongs to the next year). Twelve payslips plus any bonus can give an estimate only.

**Recommendation:** do not accept payslips as a source for the return. Offer the NRA statement as the
fallback when the certificate is missing; allow payslips only for an estimate, marked as such.

**Done (DX19, November 2026).** No payslip type. The help of `sb_45_1` (and of E1) says that a payslip is not a document for
the return and that a person without a certificate adds the employer's rows from the NRA statement; the help of
`nra_income_statement` says how to get the data (portal.nra.bg, the чл. 50 service, PIK or КЕП, employers' data after
1 March). The client shows the rule pack's help texts, so no client copy changed; the client contract test checks them.

### 9. Questionnaire

- **Employment:** add "was this employer your employer on 31 December, and did it do the annual
  reconciliation?" and "did the employer apply a relief (children, ТЕЛК, insurance, donations)?"; these
  decide whether a return is needed (form check 14) and how Appendix 10 is filled.
- **Freelance:** F1 is single choice; a person can be both civil-contract and author. Make it multi, add
  "lawyer" (3061) and split farming (301 vs 302/303); or read the code from the documents.
- **Self-insured:** when F3 = yes, payers issue no СИС or certificate; ask for own records and the
  образец 2004 data instead.
- **Rent:** a company tenant issues a СИС (10%) and on request the ал. 5 certificate (column 401–403, tax
  row 4).
- **Other income (чл. 35):** S5 "other" leads nowhere; Appendix 6 and образец № 4 are not reachable.

**Done (DX16, November 2026; pack 2026.0.10, form model 2026.7.0).** Sources: образец № 4 (ДВ 94/2019: codes 601, 603,
604, 605, 606, row 6 tax under чл. 44а; no 602), handbook 2026 fiches II.III.12 (the gross is the taxable income) and IV.3А
(advance tax 10% by an enterprise or self-insured payer on cash income, none in Q4 unless asked; certificate on request
within 14 days, чл. 45, ал. 7 and 8), the NRA prefilled-return page (Appendix 6 holds чл. 35 income).

- **Employment:** new E4 (main employer on 31 December) and E5 (an employer applied reliefs); the keys E2 and E3 of
  2026.0.1 are not reused. The certificate's box and rows 7 to 14 still decide; the answers only warn
  (`main_employer_not_marked`, `main_employer_answer_conflict`, `employer_reliefs_missing`).
- **Freelance:** F1 is MULTI with the same values (civil, profession, lawyer, royalties, farming; F1A when F1 includes
  farming). Migration: a stored single option is read as a list of one (interview, `includes`, client), the one type
  widening `PackVersions` allows. The answers decide a column or slip rate only when one kind fits; several kinds with one
  F5 total is ERROR `income_kinds_need_split`; the person enters `own_business_income` per code (F5 then not counted,
  `typed_income_differs` when it disagrees). Golden 66.
- **Other sources:** S1 option `other_sources`, block `other`, O1 (kinds, MULTI, with `unsure`), O2 (who paid). Documents
  `sb_45_7` (optional, O2 company or both) and `other_income` (required on the path; the certificate or an NRA row stands
  in). Category OTHER, Appendix 6 per code, taxable = gross, the tax of row 6. Every code of образец № 4 is computed; the
  code list and Appendix 6 are provisional (`income.codes.other`, `form.appendix.6` in `verify`). Golden 67.
- **Self-insured without payer documents:** `own_business_income` is required when F3 yes and F2 companies (the slips are
  not); no contributions field: they come from F6, F7 and the equalisation. Golden 68.

### 10. Appendix numbering seen in the 2025 editions — finding 16

- Appendix 3 (2025): Part I payers of codes 304 and 307 (enterprise payers one by one; other payers as a
  total per code); Part II row 1 income by group, 2 already taxed under чл. 26, 3 sum, 4 expenses, 5 taxable
  per group, **6 total taxable income, 7 contributions withheld or paid in advance, 8 final contributions
  (8.1 чл. 40, ал. 5 ЗЗО), 9 abroad, 10 annual base**; Part III row 1 tax withheld (чл. 43, ал. 4), 2 patent
  tax, 3 чл. 37 tax. `form.yaml` labels say rows 7, 8, 9 (2017 numbering) and the form check put the payers
  in Part III.
- Appendix 1 (2025): Part I employers, Part II computation (rows 1–6 by code, then the total), Part III
  taxes. The form check calls the feeding row "App. 1 Part I row 7"; it is in Part II `[verify on 2026]`.
- Appendix 10 (2025): first table (reliefs used in full at the employer), I чл. 18, II чл. 19, III чл. 20,
  IV donations, V young families, VI children, VII children with disabilities, **VIII home repair, IX totals
  (row 10 col. 4 to main row 2), X cashless, XI farmers' subsidies (чл. 22з)**. The form check has VIII
  totals and IX cashless.

**Done (DX17, November 2026).** Sources: Appendices 1 (образец 2011), 3 (2031) and 10 (2010, published 29 December 2025) as
downloaded from nra.bg (sources 4 above), read with their table cells so the row numbers are certain. Corrections to the
notes above: Appendix 10 Part IX has rows 1 to 10 (one per relief, the tenth for "exemption with progression") and the
total is **row 11**, column 4, not row 10. Appendix 1 Part II row 7 is the sum of row 6 (the base that feeds Part IV row 1).

- form.yaml 2026.8.0: titles and labels of Appendices 1, 3 and 10 as in the 2025 editions; `formRow` as `<part>.<row>`
  where one official row holds exactly our value: App. 1 `I.1` (per employer, column 5), `II.7`, `III.1`; App. 3 `I.1`
  (payers of 304 and 307), `I.2`, `I.3`, `II.1` and `II.4` per expense column (named in the label), `II.6`, `II.7`, `II.8`,
  `II.10`, `III.1`; App. 10 `I.1`, `II.1`, `II.2`, `II.4`, `II.5`, `III.1`, `IV.7`, `V.8`, `VI.5`, `VII.4`, `VIII.9`,
  `VIII.6.5` (per document), `IX.11`. Rows with no single official row (per employer amounts of Part II, the donations paid,
  the per-certificate interest, the employer's part, the cashless relief of Part X, the person's own advance tax) have none.
  Codes are unchanged, so no client or golden case changed; `FormModelTest` pins the numbers. All `[verify 2026]`.
- `docs/legal/form-2001-check-2026-11.md`: Part IV row 1 references corrected (App. 1 Part II row 7, App. 3 Part II row 10),
  row 2 (App. 10 Part IX row 11), row 5 (Part X), and the Appendix 10 parts.
- `skills/tax-law/bg/form-2001-and-appendices`: Appendices 1, 3 and 10 rewritten from the 2025 editions; Appendices 4 and 6
  marked `[verify]`; the чл. 22в, ал. 8 declaration is the claimant's own (not the other parent's).

### 11. Skills — DX18

**Done (DX18, November 2026).** The tax-law skills touched by the DX phase were read against the rule pack (pack 2026.0.11,
form 2026.8.0, documents.yaml) and the 2025 appendices:

- `bg-source-documents`: the relief documents table listed invented types (`decl_22v`, `telk_decision`, `pension_ins_cert`,
  `donation_doc`, `mortgage_interest_cert`, `bank_statement`); it now lists the pack's types (`donation`,
  `mortgage_bank_certificate`, `home_repair_invoice`, `foreign_tax_proof`, forms 2005/2006 generated) with what is attached
  per Appendix 10; `rental_contract` and `bank_interest_cert` are marked as not types of the pack.
- `bg-reliefs-and-deductions`: the cashless relief is чл. 22д (not 22б) and declared in Part X; the 2025 amounts confirmed
  by Appendix 10 (children 6 000 / 12 000 / 18 000 лв, disability 12 000 лв per child, 7 920 лв, 500 лв, 100 000 лв, 2 000 лв);
  the proof column says what is attached and what is not; donation codes 01 (5%, the list), 02 (15%, culture), 03 (50%,
  NHIF children's treatment, Assisted Reproduction Centre); young families with чл. 22а, ал. 1, 3, 6 and the spouse data; the
  children split with the other parent as the instructions allow; related persons per § 1, т. 3 ДР ДОПК.
- `bg-form-2001-and-appendices`: see DX17; the чл. 22в, ал. 8 declaration is the claimant's own.
- The rule pack itself had the donation classes labelled by cause ("social, health and education 15%"), which contradicts
  Appendix 10 Part IV: the labels of `recipient_class` now name codes 01, 02 and 03; the values `low`, `mid`, `high` and the
  rates are unchanged.

## Proposed to-do items

DX01. **Done (November 2026, see Details 1).** Employment base: in `IncomeBuilder2026.employmentItem` treat `taxable_income` as column 5 (before contributions): gross = taxable_income, contributions deducted; add a golden case (files: `services/tax-engine/.../rules/y2026/IncomeBuilder2026.kt`, its tests).
DX02. **Done (November 2026, see Details 1).** Employer reliefs: replace `noteEmployerRelief` with per-type fields from certificate rows 7–14 and the main-employer box; feed Appendix 10 (tick "used in full" or recompute) and stop pooling contributions (files: `IncomeBuilder2026.kt`, `ReliefApplier2026.kt`, `documents.yaml` fields, `form.yaml` app10).
DX03. **Done (November 2026, see Details 1).** Tax withheld: add `tax_total` (row 20) and `advance_tax` (column 9) fields; Appendix 1 Part III uses row 20 when present (files: `documents.yaml`, `templates/sb_45_1/*.yaml`, `IncomeBuilder2026.kt`).
DX04. **Done (November 2026, see Details 1).** Certificate as a table: rows per code and employer (EIK, name, col. 5–9), rows 6 and 15–20, the main-employer box; match other employers' rows by EIK against other certificates (files: `templates/sb_45_1/*.yaml`, filing-service proposal item model, `IncomeBuilder2026.kt`).
DX05. **Done (November 2026, see Details 1).** Rewrite sb_45_1 anchors to the official wording, replace `reconciliation_done` by `main_employer` (box) plus "rows 16–19 filled", relax the 10% check tolerance to one unit, allow ЛН/ЛНЧ in identifier fields (files: `templates/sb_45_1/*.yaml`, `documents.yaml`, `skills/tax-law/bg/identifiers-and-validation`).
DX06. **Done (November 2026, see Details 2).** Replace `sb_45_4` by `sb_45_5` (образец № 3, чл. 45, ал. 5): four code-group columns × rows 1–4, no quarters or expenses; title phrases that do not match the СИС (files: `templates/sb_45_4/standard.yaml`, `documents.yaml`, `IncomeBuilder2026.kt` constants, document-service classifier tests).
DX07. **Done (November 2026, see Details 2).** Income by code: one income per non-empty column; expense rate and appendix from the code group; ask the exact code only where the group has two rates (3061 lawyer, 301 vs 302/303) (files: `IncomeBuilder2026.kt`, `parameters.yaml` with a code table, `questions.yaml` F1).
DX08. **Done (November 2026, see Details 3).** СИС fields: drop `payment_date`, `payout_iban`, `self_insured`; add contract number and date, quarter, `statutory_expenses` amount (row 2), rows 4–5; fix the check to row 3 = row 1 − row 2; `count` any; also offer it for company rent (files: `documents.yaml`, `templates/smetka_izplateni_sumi/standard.yaml`, `IncomeBuilder2026.kt`).
DX09. **Done (November 2026, see Details 3).** Required/optional: СИС expected for company payers, the ал. 5 certificate optional, neither when F3 = yes (files: `documents.yaml`, `questions.yaml` help texts).
DX10. **Done (November 2026, see Details 5).** Children declarations: remove `parent_declaration`; generate образци 2005 and 2006 from "Your details" (children, other parent, role, residence) and confirm; 2006 triggered by L2 (files: `documents.yaml`, `questions.yaml`, submission-service renderer, `skills/tax-law/bg/reliefs-and-deductions` and `bg-source-documents`).
DX11. **Done (November 2026, see Details 7).** Home repair: change L9D to "the home is not part of a trader's business" plus "the contractor is not related to you"; collect document no., date, issuer, issuer EIK/ЕГН, amount and the home address for Appendix 10 Part VIII `[verify чл. 22е]` (files: `questions.yaml` L9D, `ReliefRules2026.kt` HomeRepairRelief, `documents.yaml` new `repair_document`, `form.yaml` app10).
DX12. **Done (November 2026, see Details 7).** Add relief documents: `mortgage_bank_certificate` (interest, principal, contract date, spouse data; attached), `donation` (recipient, EIK, code 01/02/03, amount, date; attached), `foreign_tax_proof` (Appendix 9); declare the `donation` type the engine already reads (files: `documents.yaml`, `ReliefRules2026.kt`, submission-service attachments).
DX12b. **Done (November 2026, see Details 7).** Appendix 10 Part V spouse data and Part VIII home address in filing-service (sealed), L7B and the чл. 22а, ал. 3 rule, L9G help per § 1, т. 3 ДР ДОПК.
DX13. **Done (November 2026, see Details 6).** Securities: add `asset_kind` (shares/fx/crypto) to `broker_statement`, compute Appendix 5 Table 2 per code with 10% expenses on the net gain `[verify on 2026 form]`; add trade date and venue for conversion and the exemption (files: `documents.yaml`, `SalesBuilder2026.kt`, `parameters.yaml`, `form.yaml` app5).
DX14. **Done (November 2026, see Details 6).** Notary deed: add `share` (%), `acquired_by` (purchase/inheritance/gift → cost 0), `instalments` with the part received in the year, the App. 5 code; say in help that the acquisition price comes from the acquisition deed (files: `documents.yaml`, `SalesBuilder2026.kt`).
DX15. **Done (November 2026, see Details 4).** NRA statement as a source: rows of payer EIK, name, code, amount, contributions, tax, and reliefs used at the employer; let the engine use it when certificates are missing, with duplicate detection by EIK and code (files: `documents.yaml`, `IncomeBuilder2026.kt`, `skills/tax-law/bg/source-documents`).
DX16. **Done (November 2026, see Details 9).** Questionnaire: employment questions on main employer and reliefs applied by the employer; F1 multi with lawyer and farm split; an "other income (чл. 35)" path to образец № 4 and Appendix 6; self-insured path without payer documents (files: `questions.yaml`, `IncomeBuilder2026.kt`).
DX17. **Done (November 2026, see Details 10).** Row labels from the 2025 editions: Appendix 3 rows 6–10 and Part I payers; Appendix 10 Parts VIII–XI; correct the form check's App. 1 row reference; re-check on the 2026 forms (files: `form.yaml`, `docs/legal/form-2001-check-2026-11.md`, `skills/tax-law/bg/form-2001-and-appendices`).
DX18. **Done (November 2026, see Details 11).** Skills: fix `bg-source-documents` (sb_45_5, СИС fields, NRA statement fields, 2005/2006 signed by the claimant, payslips not accepted) and `bg-reliefs-and-deductions` (proof column) (files: the two SKILL.md files).
DX19. **Done (November 2026, see Details 8).** Payslips: do not add a payslip document type; point users without a certificate to the NRA statement (files: `documents.yaml` help of `sb_45_1`, client copy).
DX21. **Done (November 2026, see Details 7).** Children reliefs split with the other parent (чл. 22в, ал. 4; чл. 22г, ал. 4): the first parent's remainder with a warning naming it, the other parent's L1 "partly" with L1A / L1B (Part VI row 4, Part VII row 3), Part VI / VII / IX rows; young-family "only home" for the spouse and minor children (L7C, `relief_other_home`); goldens 69 to 71 (files: `questions.yaml` 2026.0.12, `form.yaml` 2026.9.0, `messages.yaml`, `documents.yaml`, `ReliefRules2026.kt`, `ReliefApplier2026.kt`, contracts, skills).

## Confirmed as correct

- The certificate under чл. 45, ал. 1 is the right document for Appendix 1; one per employer; issued on
  request within 14 days; amounts in euro for income paid in 2026 (handbook V.3).
- Our template check "annual base = taxable income − contributions" matches row 2 of the official
  certificate: the meaning of "Облагаем доход" in the template is right; the engine is what differs.
- The СИС checks: net = gross − contributions − tax (row 9) ✓; taxable = gross − expenses (row 3) ✓ in
  meaning.
- "Tax ≤ 10% of gross" on the ал. 5 certificate always holds (tax is 10% of an amount below gross).
- Preferring a payer's annual certificate over its СИС for the same payer (`slip_covered_by_certificate`)
  is sound: the certificate is the year's total.
- Expense rates 60/40/25% by code group and 10% for rent; 10% of the positive difference for real estate
  (codes 501, 502, 505 only); securities taxed on gains less losses of the year.
- Certificates and СИС are **not** attached to the return (NRA page): the product keeps them only as
  sources. Forms 2005 and 2006 are attached unless the relief was used in full at the employer (confirms
  form check finding 8).
- Appendix 1 Part III row 1 is the last row of the certificate; contributions abroad also reduce the base.

## Not checked

- The current editions of образци 3, 3а and 4 (2024 order ЗМФ-1532 and 2025 order ЗМФ-1099): not found as
  files; the 2019 text was used. The 2025 образец № 1 was checked.
- The 2026 editions of all forms (published from late 2026; Appendix 1–10 rows may move again).
- Appendices 4, 6, 9 and 13 row by row (rent codes 401–403, чл. 35 codes 601–606 and whether 602 exists, foreign tax,
  exempt sales). Appendix 6 (образец 2061) was searched for again in November 2026 and not found as a file.
- The columns of the NRA helper table (the page lists the appendices it loads, not its columns).
- The full text of чл. 22е (contractor condition) and of чл. 45 in its 2026 wording.
- Real filled certificates from payroll software, real СИС, Bulgarian and foreign broker statements: none
  public; layouts and wording of vendor variants are unknown.
- Whether Bulgarian investment intermediaries report sales to the NRA (prefill of Appendix 5).
- ТЕЛК/НЕЛК decision layout and the insurer and bank certificate layouts (no official samples).

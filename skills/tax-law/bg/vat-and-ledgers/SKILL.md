---
name: bg-vat-and-ledgers
description: Bulgarian VAT practice for one client-month, written to be implemented from - registration cases and thresholds, the purchase and sales ledgers (дневници), the VAT return (справка-декларация) and the VIES declaration cell by cell, the fixed-width NRA files (DEKLAR.TXT, POKUPKI.TXT, PRODAGBI.TXT, VIES.TXT) with positions, document type codes, rates, invoices, notes and протокол чл. 117, refunds and fines, OSS, Intrastat, cash-register reports, validation rules, and what ends on 1 July 2028. Use when building VAT ledgers, NRA file export, invoice or receipt extraction, VAT deadlines or the monthly VAT workflow.
---

# VAT and the VAT ledgers (ЗДДС, ППЗДДС)

**Status:** engineering reference, not legal advice. Read on 2026-12-27 in the consolidated acts on lex.bg (list in
section 9). A statement without a mark was read in the act named beside it. `[verify]` = not confirmed in a primary
source, `[derived]` = my conclusion from the text, not printed there. Check both before a rule ships.

**Which text applies to which year.** lex.bg already shows amendments that start later. The rules differ by period, so
they belong in a rule pack with an effective date, never in service code.

| Period         | What to use                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| up to 12.2025  | amounts in BGN `[verify]`; not covered here                                                                                                                  |
| 2026           | ЗДДС as after ДВ 115/2025 (many amounts in the act still in лева; 1 EUR = 1.95583 BGN)                                                                       |
| from 1.01.2027 | ДВ 110/2026 (§ 106): new registration thresholds, чл. 97г, fines in euro, cell 82 loses its ground. An invoice stays due in 5 days until 1.07.2028 (then 10) |
| from 1.07.2028 | ДВ 110/2026: **чл. 124 is repealed, the ledgers end**; structured e-invoices (чл. 120а) and an NRA draft return replace them. June 2028 is still old rules   |

ППЗДДС was last amended in ДВ 116 of 23.12.2026. That amendment put the forms into euro and changed note `***` to cell
19; the file layout did not change. Its effective date is not printed on lex.bg `[verify]`.

## 1. Registration and deregistration

| Case                                                      | Article (ЗДДС)      | Condition                                                                                               | Time limit for the application                                               |
| --------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Obligatory, turnover                                      | чл. 96, ал. 1       | taxable turnover in the calendar year above the national threshold (below)                              | 7 days from the day the threshold is exceeded (чл. 96, ал. 6)                |
| Obligatory, no establishment in Bulgaria                  | чл. 96, ал. 3 and 4 | taxable supplies here for which the supplier owes the tax                                               | at least 7 days before the tax becomes due                                   |
| Services received from or supplied to other member states | чл. 97а             | any amount                                                                                              | at least 7 days before the tax becomes due                                   |
| Intra-Community acquisitions (ВОП)                        | чл. 99              | above €10 000 in the calendar year                                                                      | at least 7 days before the tax event that exceeds it                         |
| Voluntary                                                 | чл. 100, ал. 1      | none                                                                                                    | any time; also through the Registry Agency when a company is founded (ал. 5) |
| Voluntary for ВОП                                         | чл. 100, ал. 2      | none                                                                                                    | any time                                                                     |
| OSS, Union scheme                                         | чл. 156             | B2C services in other member states, distance sales                                                     | section 4                                                                    |
| Small-business scheme                                     | глава 21б           | from 1.01.2026; number with suffix `-EX`; EU threshold €100 000; a quarterly turnover report (чл. 168л) | details not worked out here `[verify]`                                       |

**National threshold (чл. 96):** €51 130 in 2026 · €60 000 from 1.01.2027 · €70 000 from 1.01.2028 · €75 000 from
1.01.2029. Turnover is counted by calendar year under чл. 168в, not over 12 rolling months. It includes advance
payments and excludes sales of fixed assets and incidental financial, insurance and property supplies.

- The registration date in the turnover case is the day after the threshold was exceeded (чл. 103). In the other cases
  it is the day the act is served. The NRA issues the act in 7 days (чл. 101, ал. 6), or in 3 days for чл. 96, ал. 3
  and 4, чл. 97а and чл. 99 (ал. 8).
- **New from 1.01.2027: чл. 97г** (ДВ 110/2026, ЗИД на ЗДДС, § 25). Registration, whatever the turnover, for taxable supplies in the
  country of new buildings with the land attached, and of building plots under ЗУТ; the application is due at least 7 days before the tax
  becomes chargeable. A person counts only when acting as a business. Pack BG/2027: event `vat_registration_buildings`.
- чл. 97 was repealed on 1.01.2026.
- чл. 97а, чл. 99 and чл. 100, ал. 2 registrations give no right to deduct VAT (чл. 70, ал. 4; for чл. 99
  only ал. 1–6); their ledgers are reduced (section 2.2).
- Distance sales and electronic services to consumers in other member states are taxed at home up to €10 000 a year for
  all member states together (чл. 20б).
- Forms: appendix 1 (application, with monthly turnover and daily turnover for the month of exceeding), appendix 8
  (deregistration), appendix 9 (inventory of assets for чл. 111).

**Deregistration.** Obligatory (чл. 107): application in 14 days from the ground (чл. 109, ал. 1). By choice (чл. 108):
when the ground is gone, but not in a year after one in which the threshold was exceeded; after a voluntary registration not before 12 months from the start of the following year. The
assets on hand for which credit was used are taxed (чл. 111). Tax for the last period is due by the end of the month
after the month in which that return was due (чл. 89, ал. 2).

## 2. Ledgers, return, VIES and their files

### 2.1 Sales ledger (дневник за продажбите, appendix 10) and `PRODAGBI.TXT`

Record length **424**. Field codes, lengths and order are in appendix 12. **The start positions are computed from
them; the ordinance does not print them** `[derived]`. The 10-character width of the date follows from its format.

| Col. | Field | Start | Len | Type | Bulgarian heading (short)                                     | Meaning                                                     | Return cell |
| ---- | ----- | ----- | --- | ---- | ------------------------------------------------------------- | ----------------------------------------------------------- | ----------- |
| –    | 02-00 | 1     | 15  | sym  | Идентификационен номер по ДДС на лицето                       | VAT number of the filer                                     | –           |
| –    | 02-01 | 16    | 6   | sym  | Отчетен период                                                | `ггггмм`                                                    | –           |
| 2    | 02-02 | 22    | 4   | num  | Номер на клона                                                | branch 0 to 9999; blank or 0 = head office. Optional        | –           |
| 1    | 02-03 | 26    | 15  | num  | Номер по ред на документа в дневника                          | serial number, from 1, step 1                               | –           |
| 3    | 02-04 | 41    | 2   | sym  | Вид на документа                                              | code, section 2.6                                           | –           |
| 4    | 02-05 | 43    | 20  | sym  | Номер на документа                                            | document number                                             | –           |
| 5    | 02-06 | 63    | 10  | date | Дата на издаване                                              | `дд/мм/гггг`                                                | –           |
| 6    | 02-07 | 73    | 15  | sym  | Идентификационен номер на контрагента (получател)             | recipient ID, section 2.5                                   | –           |
| 7    | 02-08 | 88    | 50  | sym  | Име на контрагента (получател)                                | recipient name                                              | –           |
| 8    | 02-09 | 138   | 30  | sym  | Вид на стоката или вид и обхват на услугата                   | what was supplied                                           | –           |
| 9    | 02-10 | 168   | 15  | num  | Общ размер на данъчните основи за облагане с ДДС              | total base                                                  | 01          |
| 10   | 02-20 | 183   | 15  | num  | Всичко начислен ДДС                                           | total VAT                                                   | 20          |
| 11   | 02-11 | 198   | 15  | num  | ДО на облагаемите доставки със ставка 20 %                    | base at 20%, including distance sales taxed here            | 11          |
| 12   | 02-21 | 213   | 15  | num  | Начислен ДДС 20 %                                             | VAT at 20%                                                  | 21          |
| 13   | 02-12 | 228   | 15  | num  | ДО на ВОП                                                     | base of intra-Community acquisitions                        | 12          |
| 14   | 02-26 | 243   | 15  | num  | ДО на получени доставки по чл. 82, ал. 2–6 ЗДДС               | base of supplies received with reverse charge               | 12          |
| 15   | 02-22 | 258   | 15  | num  | Начислен ДДС за ВОП и за получени доставки по чл. 82, ал. 2–6 | VAT on columns 13 and 14                                    | 22          |
| 16   | 02-23 | 273   | 15  | num  | Начислен данък за доставки за лични нужди                     | VAT on private use                                          | 23          |
| 17   | 02-13 | 288   | 15  | num  | ДО на облагаемите доставки със ставка 9 %                     | base at 9%                                                  | 13          |
| 18   | 02-24 | 303   | 15  | num  | Начислен ДДС 9 %                                              | VAT at 9%                                                   | 24          |
| 19   | 02-14 | 318   | 15  | num  | ДО на доставките със ставка 0 % по глава трета                | exports and other chapter 3 supplies                        | 14          |
| 20   | 02-15 | 333   | 15  | num  | ДО на ВОД                                                     | intra-Community supplies                                    | 15          |
| 21   | 02-16 | 348   | 15  | num  | ДО на доставките по чл. 140, чл. 146 и чл. 173                | other 0% supplies                                           | 16          |
| 22   | 02-17 | 363   | 15  | num  | ДО на услуги по чл. 21, ал. 2 с място в друга държава членка  | B2B services in another member state                        | 17          |
| 23   | 02-18 | 378   | 15  | num  | ДО на доставки по чл. 69, ал. 2, вкл. дистанционни продажби   | supplies placed outside Bulgaria that keep the credit right | 18          |
| 24   | 02-19 | 393   | 15  | num  | ДО на освободени доставки и освободени ВОП                    | exempt supplies and exempt acquisitions                     | 19          |
| 25   | 02-25 | 408   | 15  | num  | ДО на доставки като посредник в тристранни операции           | supplies as the middle party of a triangular operation      | 18          |
| 8а   | 02-27 | 423   | 2   | sym  | Доставка по чл. 163а или внос по чл. 167а                     | operation kind, section 2.6. Optional                       | –           |

Row arithmetic:

- `02-10 = 02-11 + 02-12 + 02-26 + 02-13 + 02-14 + 02-15 + 02-16`
- `02-20 = 02-21 + 02-22 + 02-23 + 02-24`

Columns 22 to 25 (place of supply abroad, exempt) are **outside** the total base. Exception to the first sum: types 04 and
95 fill column 9 and none of its parts.

### 2.2 Purchase ledger (дневник за покупките, appendix 11) and `POKUPKI.TXT`

Record length **274**. Code 03-02 really comes before 03-01 in the ordinance.

| Col. | Field | Start | Len | Type | Bulgarian heading (short)                                      | Meaning                                                     | Return cell |
| ---- | ----- | ----- | --- | ---- | -------------------------------------------------------------- | ----------------------------------------------------------- | ----------- |
| –    | 03-02 | 1     | 15  | sym  | Идентификационен номер по ДДС на лицето                        | VAT number of the filer                                     | –           |
| –    | 03-01 | 16    | 6   | sym  | Отчетен период                                                 | `ггггмм`                                                    | –           |
| 2    | 03-03 | 22    | 4   | num  | Номер на клона                                                 | as 02-02                                                    | –           |
| 1    | 03-04 | 26    | 15  | num  | Номер по ред на документа в дневника                           | as 02-03                                                    | –           |
| 3    | 03-05 | 41    | 2   | sym  | Вид на документа                                               | code, section 2.6                                           | –           |
| 4    | 03-06 | 43    | 20  | sym  | Номер на документа                                             | document number                                             | –           |
| 5    | 03-07 | 63    | 10  | date | Дата на издаване                                               | `дд/мм/гггг`                                                | –           |
| 6    | 03-08 | 73    | 15  | sym  | Идентификационен номер на контрагента (доставчик)              | supplier ID                                                 | –           |
| 7    | 03-09 | 88    | 50  | sym  | Име на контрагента (доставчик)                                 | supplier name                                               | –           |
| 8    | 03-10 | 138   | 30  | sym  | Вид на стоката или вид и обхват на услугата                    | what was bought                                             | –           |
| 9    | 03-30 | 168   | 15  | num  | ДО и данък без право на данъчен кредит или без данък           | base plus tax without credit, or a purchase without tax     | 30          |
| 10   | 03-31 | 183   | 15  | num  | ДО с право на пълен данъчен кредит                             | base with full credit                                       | 31          |
| 11   | 03-41 | 198   | 15  | num  | ДДС с право на пълен данъчен кредит                            | VAT with full credit                                        | 41          |
| 12   | 03-32 | 213   | 15  | num  | ДО с право на частичен данъчен кредит                          | base with partial credit                                    | 32          |
| 13   | 03-42 | 228   | 15  | num  | ДДС с право на частичен данъчен кредит                         | VAT with partial credit                                     | 42          |
| 14   | 03-43 | 243   | 15  | num  | Годишна корекция по чл. 73, ал. 8 (+/-)                        | annual adjustment of the partial credit                     | 43          |
| 15   | 03-44 | 258   | 15  | num  | ДО при придобиване на стоки от посредник в тристранна операция | base bought as the middle party; does not affect the result | 30          |
| 8а   | 03-45 | 273   | 2   | sym  | Доставка по чл. 163а или внос по чл. 167а                      | operation kind. Optional                                    | –           |

**Reduced ledgers** (ППЗДДС чл. 113, ал. 2 and 3). Persons registered under чл. 97а, чл. 99 or чл. 100, ал. 2 enter in
the sales ledger only чл. 21, ал. 2 services supplied, services received with reverse charge and ВОП. Those under
чл. 97а, чл. 99, ал. 1–6 and чл. 100, ал. 2 may skip the purchase ledger; the file then has **one record** with zeros
in the numeric and spaces in the symbolic fields.

### 2.3 VAT return (справка-декларация, appendix 13) and `DEKLAR.TXT`

One record of **590** characters, every field obligatory. In the sums, ledger rows of excluded document types are left
out: sales types `11 12 13 04`, purchase types `11 12 13 94 05`.

| Cell | Field | Start | Len | Meaning                                                      | Value                                                                          |
| ---- | ----- | ----- | --- | ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| –    | 00-01 | 1     | 15  | VAT number (sym)                                             | as registered                                                                  |
| –    | 00-02 | 16    | 50  | name of the registered person (sym)                          | as registered                                                                  |
| –    | 00-03 | 66    | 6   | period (sym)                                                 | `ггггмм`, not before `200701`                                                  |
| –    | 00-04 | 72    | 50  | person filing (sym)                                          | personal data: never log it                                                    |
| –    | 00-05 | 122   | 15  | number of documents in the sales ledger                      | record count of `PRODAGBI.TXT`                                                 |
| –    | 00-06 | 137   | 15  | number of documents in the purchase ledger                   | record count of `POKUPKI.TXT`                                                  |
| 01   | 01-01 | 152   | 15  | total base                                                   | 11 + 12 + 13 + 14 + 15 + 16                                                    |
| 20   | 01-20 | 167   | 15  | total VAT charged                                            | 21 + 22 + 23 + 24                                                              |
| 11   | 01-11 | 182   | 15  | base at 20%                                                  | Σ 02-11                                                                        |
| 21   | 01-21 | 197   | 15  | VAT at 20%                                                   | Σ 02-21                                                                        |
| 12   | 01-12 | 212   | 15  | base of ВОП and supplies received under чл. 82, ал. 2–6      | Σ 02-12 + Σ 02-26                                                              |
| 22   | 01-22 | 227   | 15  | VAT on them                                                  | Σ 02-22                                                                        |
| 23   | 01-23 | 242   | 15  | VAT on private use                                           | Σ 02-23                                                                        |
| 13   | 01-13 | 257   | 15  | base at 9%                                                   | Σ 02-13                                                                        |
| 24   | 01-24 | 272   | 15  | VAT at 9%                                                    | Σ 02-24                                                                        |
| 14   | 01-14 | 287   | 15  | 0%, chapter 3                                                | Σ 02-14                                                                        |
| 15   | 01-15 | 302   | 15  | 0%, ВОД                                                      | Σ 02-15                                                                        |
| 16   | 01-16 | 317   | 15  | 0%, чл. 140, 146, 173                                        | Σ 02-16                                                                        |
| 17   | 01-17 | 332   | 15  | чл. 21, ал. 2 services in another member state               | Σ 02-17                                                                        |
| 18   | 01-18 | 347   | 15  | чл. 69, ал. 2 supplies, distance sales, triangular           | Σ 02-18 + Σ 02-25                                                              |
| 19   | 01-19 | 362   | 15  | exempt supplies and acquisitions                             | Σ 02-19                                                                        |
| 30   | 01-30 | 377   | 15  | purchases without credit or without tax                      | Σ 03-30 + Σ 03-44                                                              |
| 31   | 01-31 | 392   | 15  | base, full credit                                            | Σ 03-31                                                                        |
| 41   | 01-41 | 407   | 15  | VAT, full credit                                             | Σ 03-41                                                                        |
| 32   | 01-32 | 422   | 15  | base, partial credit                                         | Σ 03-32                                                                        |
| 42   | 01-42 | 437   | 15  | VAT, partial credit                                          | Σ 03-42                                                                        |
| 43   | 01-43 | 452   | 15  | annual adjustment (±)                                        | Σ 03-43                                                                        |
| 33   | 01-33 | 467   | 4   | coefficient чл. 73, ал. 5                                    | 0.00 to 1.00                                                                   |
| 40   | 01-40 | 471   | 15  | total credit                                                 | 41 + 42 × 33 + 43                                                              |
| 50   | 01-50 | 486   | 15  | VAT to pay                                                   | 20 − 40 when ≥ 0                                                               |
| 60   | 01-60 | 501   | 15  | VAT to recover                                               | 20 − 40 when < 0 (sign as printed or absolute: `[verify]`)                     |
| 70   | 01-70 | 516   | 15  | part of cell 50 covered by an earlier refund (чл. 92, ал. 1) | entered                                                                        |
| 71   | 01-71 | 531   | 15  | part of cell 50 actually paid                                | entered; 70 + 71 = 50 `[derived]`                                              |
| 80   | 01-80 | 546   | 15  | refund in 30 days, чл. 92, ал. 1                             | entered                                                                        |
| 81   | 01-81 | 561   | 15  | refund in 30 days, чл. 92, ал. 3                             | entered                                                                        |
| 82   | 01-82 | 576   | 15  | refund in 30 days, чл. 92, ал. 4                             | entered; the ground is repealed from 1.01.2027, the form still prints the cell |

Cell notes worth encoding: 16 includes the general travel service with third-country parts, margin-scheme goods under
чл. 28, supplies exempt by treaty, NATO forces and EU institutions; 18 includes financial and insurance services to
recipients established outside the EU, which are then **not** in 19.

### 2.4 VIES declaration (appendix 14) and `VIES.TXT` / `VIES.CSV` (appendix 15)

Filed with the return only for a month with ВОД, triangular supplies as middle party, or чл. 21, ал. 2 services in
another member state (чл. 125, ал. 2); also for call-off stock movements (section Г). One line per section; TXT is
fixed width, CSV uses `;`.

| Section, once unless noted  | Fields in order (length)                                                                                                                                                                         | Line length |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| `VHR` main record           | code 3 · period `мм/гггг` 7 · number of rows in section В num 5                                                                                                                                  | 15          |
| `VDR` declarant             | code 3 · ЕГН/ЛНЧ/service number 15 · three names 150 · town 50 · post code num 4 · address 150 · capacity 1 (`A` authorised, `R` representative, Latin)                                          | 373         |
| `VTR` registered person     | code 3 · VAT number 15 · name 150 · address 200                                                                                                                                                  | 368         |
| `TTR` totals                | code 3 · total base num 12 (к3 + к4 + к5) · ВОД base num 12 (к3)                                                                                                                                 | 27          |
| `VIR` per partner           | code 3 · row num 5 · partner VAT number with country prefix 15 · goods num 12 (к3) · triangular num 12 (к4) · services чл. 21, ал. 2 num 12 (к5) · period 7, only if other than the declared one | 66          |
| `CHR` call-off stock record | code 3 · number of rows in section Г num 5                                                                                                                                                       | 8           |
| `COS` per call-off movement | code 3 · row num 5 · partner VAT number 15 · operation num 1 (1 sent, 2 returned or wrong number corrected, 3 partner replaced) · replaced partner's VAT number 15 · period 7                    | 46          |

- Allowed files: `VHR VDR VTR TTR VIR…`, or `VHR VDR VTR CHR COS…`, or all seven in that order. Rows are numbered from 1
  in each of `VIR` and `COS`. Line lengths are my sums `[derived]`.
- Unlike appendix 12, leading zeros **are** allowed in numeric fields here.
- Refused when a partner number has no or an unknown member-state prefix. `XI` (Northern Ireland) is refused in a
  row with services and for periods before 2021; `GB` is refused for periods after 2020.
- Must agree with the return `[derived]`: Σ к3 = cell 15, Σ к5 = cell 17, Σ к4 = Σ 02-25. A row with another period
  breaks a naive check, so warn, do not block.

### 2.5 Rules of the electronic format (appendix 12)

- Three files for one period: `DEKLAR.TXT`, `POKUPKI.TXT`, `PRODAGBI.TXT`. All three are filed even with no documents
  (ППЗДДС чл. 114, ал. 3); an empty ledger file has no record. One period per package.
- Encoding **cp-1251**. No separators between fields. Every record ends with CR LF. An unused position is a space.
- `sym`: characters 0x20 to 0xFF, **left**-aligned, no zero fill.
- `num`: digits, **right**-aligned, spaces before, **no leading zeros**. Amounts may hold `.` and a minus: `100.00`,
  `-200.00`. No thousands separator, no currency. (The ordinance prints the negative example with spaces around the
  minus; appendix 15 prints it without. Whether NRA software accepts both is `[verify]`; write `-200.00`.)
- `date`: `дд/мм/гггг`. Empty = spaces, or spaces with the two slashes.
- An empty amount may be spaces or `0.00`. Write `0.00`.
- **All amounts in one record have the same sign.**
- Serial numbers start at 1 and rise by 1 over all branches, with no gap or duplicate. Records are ordered by them.
- Counterparty ID: the VAT number (Bulgarian or EU) when registered for VAT, else the identifier of § 1 ДР ППЗДДС.
  `999999999999999` (fifteen nines) for a foreign person with neither, and for a non-taxable individual whose ID the
  supplier need not state. Name is obligatory whenever the ID is filled.
- Customs document number: as issued by customs, without the date. The ordinance still describes the old number with
  office code, regime and serial; how to enter an 18-character MRN is `[verify]`.
- Text longer than the field: the ordinance is silent. Cut at the right, after transcoding, and warn `[derived]`. A
  character outside cp-1251 must be replaced before export, not turned into `?` silently.

### 2.6 Codes

**Document type** (02-04, 03-05). S = sales ledger, P = purchase ledger.

| Code       | Document                                                                                           | Where  | In the return sums                         |
| ---------- | -------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------ |
| 01         | фактура                                                                                            | S, P   | yes                                        |
| 02         | дебитно известие                                                                                   | S, P   | yes                                        |
| 03         | кредитно известие                                                                                  | S, P   | yes                                        |
| 04         | register of call-off stock sent (чл. 123, ал. 5)                                                   | S only | no                                         |
| 05         | register of call-off stock received (чл. 123, ал. 6)                                               | P only | no                                         |
| 07         | митническа декларация                                                                              | S, P   | yes                                        |
| 09         | протокол или друг документ                                                                         | S, P   | yes                                        |
| 11, 12, 13 | invoice, debit note, credit note marked „касова отчетност“                                         | S, P   | no                                         |
| 23         | кредитно известие по чл. 126б, ал. 1 (ППЗДДС чл. 126)                                              | S, P   | yes `[derived]`                            |
| 29         | протокол по чл. 126б, ал. 2 (minus) и ал. 7 (plus)                                                 | S only | yes `[derived]`                            |
| 81         | отчет за извършените продажби                                                                      | S only | yes                                        |
| 82         | отчет за продажбите при специален ред на облагане                                                  | S only | yes                                        |
| 91         | протокол чл. 151в, ал. 3 (cash accounting)                                                         | S, P   | yes                                        |
| 92         | протокол чл. 151г, ал. 8, or отчет чл. 104ж ППЗДДС                                                 | P only | yes                                        |
| 93         | протокол чл. 151в, ал. 7, recipient outside the scheme                                             | S, P   | yes                                        |
| 94         | протокол чл. 151в, ал. 7, recipient in the scheme                                                  | S, P   | S yes, P **no**                            |
| 95         | протокол for food given free, чл. 6, ал. 4, т. 4; only columns 1 to 9 are filled (ППЗДДС чл. 113б) | S only | cell 01 `[verify]`                         |
| 50, 83–85  | fuel compensation, bread, flour                                                                    | S only | ended 31.12.2023; accept in old files only |

**Operation kind** (column 8а): `01` чл. 163а, appendix 2 part I (waste) · `02` part II (grain and industrial crops) ·
`03` import under чл. 167а (appendix 3) · `41` call-off stock sent, `43` partner replaced, `46` wrong VAT number
corrected, `48` returned (sales) · `51` call-off stock arrived, `53` partner replaced, `54` scrap, shortage or loss, `58`
contract ended (purchases) · `07`, `08` bread and flour until 31.12.2023. Types 04 and 05 must fill columns 1, 3 to 8, 8а
and 9.

### 2.7 How operations are entered

`[derived]` from the column headings; have an accountant confirm the table before it becomes code.

| Operation                                                                     | Type | Sales ledger                  | Purchase ledger (full credit) |
| ----------------------------------------------------------------------------- | ---- | ----------------------------- | ----------------------------- |
| Domestic sale 20% / 9%                                                        | 01   | 9, 10 with 11, 12 / 17, 18    | –                             |
| Sales without invoices (чл. 119), one report per period, made by its last day | 81   | one row, columns 1–5 and 9–25 | –                             |
| Export                                                                        | 01   | 9, 19                         | –                             |
| ВОД of goods                                                                  | 01   | 9, 20                         | –                             |
| B2B service to another member state                                           | 01   | 22                            | –                             |
| Exempt supply                                                                 | 01   | 24                            | –                             |
| ВОП of goods                                                                  | 09   | 9, 10, 13, 15                 | 10, 11                        |
| Service from abroad (чл. 82, ал. 2)                                           | 09   | 9, 10, 14, 15                 | 10, 11                        |
| Waste or grain bought (чл. 163а): our protocol                                | 09   | 9, 10, 14, 15 and 8а          | 10, 11 and 8а `[verify]`      |
| Waste or grain bought: the supplier's invoice as well                         | 01   | –                             | 1 to 8а only, no amounts      |
| Waste or grain sold (чл. 163а) to a registered buyer                          | 01   | 9, 11 and 8а; not 10 and 12   | –                             |
| Import, VAT paid at customs                                                   | 07   | –                             | 10, 11                        |
| Domestic purchase, full / partial / no credit                                 | 01   | –                             | 10, 11 / 12, 13 / 9           |
| Private use                                                                   | 09   | 10, 16                        | –                             |
| OSS turnover                                                                  | 81   | one row, columns 1–5 and 23   | –                             |

Confirmed in the ordinance: the columns of the sales report (ППЗДДС чл. 112, ал. 4) and of the OSS row (чл. 113, ал. 19;
type code 81 there is `[derived]`). Period of the row: a sales document goes in the period of its issue; a ВОД document in the
period the tax becomes due, which is the 15th of the next month or an earlier invoice date (чл. 124, ал. 3; чл. 51). An invoice for a
payment received before the tax event does not count (чл. 51, ал. 5; for acquisitions чл. 63, ал. 5).

**Waste and grain** (ППЗДДС чл. 97а): code `01` or `02` in column 8а (ал. 1); the seller leaves columns 10 and 12 empty, so the base
stands in 9 and 11 (ал. 3) and the 20% check does not apply to such a row; the buyer enters the supplier's invoice too, with columns
1 to 8а only (ал. 5). `[verify]` the code on the buyer's purchase rows: ал. 1 speaks of both ledgers, appendix 12 names the sales
ledger.

**Cancelled documents** (appendix 12):

- cancelled in the period of issue: in the issuer's sales ledger with zero amounts, **not** in the recipient's ledger;
- cancelled later: original amounts with the opposite sign, in both ledgers, in the period of cancelling;
- a rescinded supply: original amounts with the opposite sign;
- протокол чл. 117, ал. 4: like a debit note (increase) or credit note (decrease), in both ledgers of the issuer;
- a cancelled document, or a cancelling record, cannot be cancelled again.

## 3. Rates, credit, documents, payment, refund, fines

**Rates.** 20% (чл. 66). 9% (чл. 66а): accommodation in hotels and similar places, books and periodicals, food for babies
and small children with nappies and similar hygiene goods (appendix 4). 0%: chapter 3, ВОД and the other cases of cells 14
to 16. Restaurants are at 20%; the 0% rate on bread and flour has ended.

**Credit.**

- Used in the period it arises or in one of the next 12 (чл. 72). Received credit notes go in the period of issue
  (чл. 124, ал. 5).
- None for exempt supplies, non-business use, representation, and cars and motorcycles with their running costs
  (чл. 70, ал. 1; exceptions in ал. 2).
- Partial credit (чл. 73): the coefficient has two decimals and is based on the previous calendar year. It is
  recalculated in the last period of the year, or of the registration (ал. 6 to 8), and the difference goes in cell 43
  (`return.annual_adjustment` asks for it).
- Needs a document (чл. 71): an invoice with tax on a separate line; or an issued протокол; or a customs document naming
  the person as importer with proof that the tax was paid.

**Invoice** (чл. 113, 114): within **5 days** of the tax event or advance payment. ВОД: by the 15th of the next month.
Number: 10 Arabic digits, rising, no gaps or duplicates (ППЗДДС чл. 78). Amounts may be in any currency, but base and tax
are in euro. Reverse charge: no rate or tax, the text „обратно начисляване“ and the ground. Simplified invoice up to €100
with tax. From 1.07.2028: 10 days, e-invoices, bank accounts on the invoice (т. 16).

**Notes** (чл. 115): within 5 days; дебитно известие for an increase, кредитно for a decrease or a rescinded supply.
**No corrections on a document**: cancel it and issue a new one (чл. 116). When it is already in a ledger, a cancellation
протокол with ground, both documents' numbers and dates, and signatures is made too (ал. 4).

**Протокол чл. 117**: within 15 days of the tax becoming due; free food 5 days. A change needs a new протокол in 15 days
(ал. 4 and 5). Numbers rise without gaps, separate from the invoice series (ППЗДДС чл. 80) `[derived]`.

**Return and payment.** Monthly (чл. 87). Return, ledgers and VIES by the **14th** inclusive of the next month,
electronically (чл. 125, ал. 5 and 7). A zero return is obligatory (ал. 4). Payment by the same date (чл. 89), counted when
the money is received. A date on a non-working day moves to the next working day (ДОПК чл. 22, ал. 7): for January 2027
it is 15.02.2027. From 1.01.2027 the tax goes to the NRA central account.

**Corrections** (чл. 126, until 30.06.2028): before the deadline, file everything again. After it: a document that was
**left out** goes in the period the mistake is found; a document entered **wrongly** needs a written notice to the NRA.

**Refund** (чл. 92). The NRA sets the refund off against other debts. The rest is deducted from the tax of the next two
periods; what remains is refunded in 30 days from the last of those returns, and is written in cell 80 of that return. A new credit of either of
those two periods is added to it (ал. 1, т. 5; an accountant should confirm how it is shown); only a credit after them, or one left when the
first was used up, starts its own two periods (т. 6). January 1 000, February −200, March −100: cell 80 of March is 700 and April starts with
nothing. The engine carries each credit with its month (`openCredits`). In 30 days at once (cell 81) for:
more than 30% zero-rated supplies in the last 12 months; certain farmers (extended to 31.12.2030 by ДВ 110/2026); water and
rail infrastructure projects; users of sales software on the NRA list. The declaration of circumstances is in the form.

**Fines**, for companies and sole traders (individuals who are not traders pay less):

| Breach                                      | Article        | 2026 (act in лева)                                                                          | From 1.01.2027                                                                       |
| ------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Return or VIES not filed or late            | чл. 179, ал. 1 | 500–10 000 лв (≈ €255.65–5 112.92)                                                          | €500–10 000; others €250–5 000                                                       |
| Tax not charged                             | чл. 180        | the tax, min 500 лв; 5% (min 200 лв) if charged within 6 months, 10% (min 400 лв) within 18 | the tax, min €500; 5% (min €200) in the next period, 10% (min €400) within 18 months |
| Ledgers not filed or different              | чл. 181        | 500–10 000 лв; repeated 1 000–20 000 лв                                                     | €500–10 000; repeated €1 000–20 000                                                  |
| Document left out, result better than due   | чл. 182        | the tax, min 1 000 лв; 25%, min 250 лв, if corrected in the next period                     | the tax, min €1 000; 25%, min €250, if corrected in the next period                  |
| VAT on a document by an unregistered person | чл. 183        | the tax, min 1 000 лв                                                                       | the tax, min €1 000                                                                  |
| No receipt issued                           | чл. 185, ал. 1 | 1 000–4 000 лв                                                                              | €500–2 000                                                                           |
| Other breach of Н-18                        | чл. 185, ал. 2 | 6 000–20 000 лв                                                                             | €3 000–10 000                                                                        |

**Quarterly cash declaration** (чл. 123, ал. 10): cash plus receivables from owners, staff and accountable persons above
50 000 лв (2026) or €25 000 (from 2027) at the end of a quarter, declared by the end of the next month with the form of
чл. 55 ЗДДФЛ and чл. 201 ЗКПО.

## 4. OSS and Intrastat

**OSS, Union scheme** (чл. 156, 159). Electronic application; valid from the first day of the next quarter, or from the
first supply if applied for by the 10th of the next month. Period: calendar quarter. Return and payment by the **last day
of the month after the quarter**: 30.04, 31.07, 31.10, 31.01. It does **not** move for a non-working day (чл. 159, ал. 4),
unlike the domestic return. A return is due with no supplies too. Euro, not rounded; ECB rate of the last day of the
period. The payment quotes the return's number.

- Fields: VAT number; per member state of consumption: rate, total base and tax, separately for services, intra-Community
  distance sales and domestic distance sales; numbers of establishments and dispatch states; corrections of earlier
  returns (up to 3 years) by period and state; balance per state; total.
- Non-Union scheme чл. 154 (quarterly). IOSS чл. 157а: monthly, by the end of the next month, consignments up to €150.
- The return for periods is filed in the NRA portal; an import file format was not found `[verify]`.

**Intrastat** (Закон за статистиката на вътресъюзната търговия със стоки; Наредба Н-4). Obliged: VAT-registered persons
above the threshold of a flow, by last year's volume or the running total of this year.

|                                | 2026        | 2027        |
| ------------------------------ | ----------- | ----------- |
| Arrivals (вътресъюзен внос)    | €899 874    | €900 000    |
| Dispatches (вътресъюзен износ) | €1 150 407  | €1 100 000  |
| Statistical value, arrivals    | €9 591 836  | €10 000 000 |
| Statistical value, dispatches  | €17 772 506 | €18 000 000 |

The thresholds are from NSI orders РД-05-665/14.10.2025 and РД-05-640/06.10.2026 as reported by kik-info.com; the orders
themselves were not read `[verify]`.

- Due by the **14th** of the next month, together with the VAT return. The first declaration after the threshold is
  crossed during the year: by the 20th (чл. 11). A zero declaration is due when there was no trade (чл. 8). Corrections
  7 days after a notice; for the previous year by 1 July (чл. 12).
- Header (Н-4 чл. 17, ал. 2): monthly or corrective; flow; name and ID of the operator; ID of the authorised person;
  period; number of rows; total value; total statistical value if obliged; contact.
- Row (чл. 17, ал. 3): partner VAT number (dispatches only), period, flow, CN code, partner member state, value, quantity
  (net weight in kg, supplementary unit), transport mode, country of origin, nature of transaction, delivery terms.
- Value is a whole positive number (чл. 18). Nature `1.1` ordinary sale, `1.2` distance sale; for `1.2` the partner
  number stays empty (NRA notice of 2022). The full code tables and the file format, which the NRA publishes, were not
  read `[verify]`.
- Check `[derived]`: dispatches compared with cell 15, arrivals with Σ 02-12 of the same month. They may differ (goods
  moved without a sale, other timing), so warn only.

## 5. Cash registers (Наредба Н-18) and SAF-T

**Receipt** (чл. 26, ал. 1): trader's name and address; name and address of the shop, or „БЕЗ СТАЦИОНАРЕН ОБЕКТ“; ID and
VAT number; receipt number, date, time; cashier; per item name, tax-group letter, quantity, value; total and payment
method; device number and fiscal memory number; УНП (unique sale number) where software is used; QR code; fiscal logo and
„ФИСКАЛЕН БОН“. A reversal carries „СТОРНО“, the original's number, date and time, and the reason (чл. 31).

**Tax groups** (чл. 27): `А` exempt, 0% or no VAT · `Б` 20% · `В` liquid fuels · `Г` 9%.

**QR code** (чл. 26, ал. 5, appendix 18а), fields separated by `*`, charset ISO/IEC 8859-5:

```text
<fiscal memory no>*<document no>*<ГГГГ-ММ-ДД>*<ЧЧ:ММ:СС>*<total>
01234567*0000000123456789*2017-05-20*12:45:56*45.89      (example of the ordinance)
```

A системен бон (receipt of an integrated system) starts with the system's number instead. A receipt of an online shop
without a fiscal device has seven fields: shop number, one space, order number, transaction reference, date, time, total.
**The QR has no tax groups and no trader ID**, so the VAT split has to come from the text.

**Daily Z report** (дневен финансов отчет с нулиране и запис във ФП; automatic at 23:59:59 on a day with registrations,
чл. 39). What the accountant needs for the sales ledger:

| Field                                                                        | Use                                            |
| ---------------------------------------------------------------------------- | ---------------------------------------------- |
| report number, date, device and fiscal memory numbers                        | document number; gap and duplicate check       |
| per tax group: turnover, tax, net                                            | columns 11, 12, 17, 18, 24                     |
| total turnover                                                               | control total                                  |
| per tax group: reversed turnover, tax, net; total reversed; counts by reason | subtract from sales                            |
| amounts by payment method; cash put in and taken out                         | cash and card reconciliation                   |
| totals since the start of the fiscal memory                                  | today's total = yesterday's + today's turnover |
| discounts, surcharges, corrections (count and value); last document number   | review                                         |

A **period report of the fiscal memory** (съкратен or детайлен) has the start and end number and date, rates, turnover and
tax per group, total turnover and total reversals. **The duty to print a monthly shortened report within 7 days
(чл. 41, ал. 1) now covers only fuel systems (ЕСФП)**; other clients may still give one, so accept it but do not demand it.
Invoiced cash sales are in the Z report **and** in the ledger as invoices: subtract them from the sales report
(отчет за продажбите, чл. 119) or they are counted twice.

**SAF-T** (ДОПК чл. 71з–71к, § 17 ПЗР ЗДБРБ 2025). Monthly, **by the end of the following month** (чл. 71к, ал. 1); fixed
assets once a year with the corporate return; stock on request.

| First year | Who (size at the date)                                                                          | And one of: net sales / payments to the NRA above |
| ---------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 2026       | large, 31.12.2023                                                                               | BGN 300 million / BGN 3.5 million (for 2023)      |
| 2027       | large, medium, small, 31.12.2024                                                                | BGN 300 million / BGN 3.5 million (for 2024)      |
| 2028       | large, medium, small, 31.12.2025                                                                | BGN 15 million / BGN 1.5 million                  |
| 2029       | large, medium, small, 31.12.2026                                                                | no condition                                      |
| 2030       | the rest, except those excluded by law (for example micro-enterprises without VAT registration) | –                                                 |

## 6. Source documents

Mandatory fields, words to recognise the title by, and checks. The rounding tolerance is ours to set; no act read gives one.
The title strings are the terms of the acts; what real devices and programs print must be checked on samples `[verify]`.

| Document                       | Mandatory fields (article)                                                                                                                                                                                                                                   | Title strings                                                                      | Checks                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Invoice                        | name; 10-digit number; date; supplier name, address, ID and VAT number; recipient the same; goods or service, quantity; date of the tax event or payment; unit price without tax, base, discounts; rate or ground for no tax; tax; amount due (ЗДДС чл. 114) | „ФАКТУРА“, „ДАНЪЧНА ФАКТУРА“; not „ПРОФОРМА“                                       | Σ lines − discounts = base; base × rate = tax, per rate; base + tax = total; date ≤ tax event + 5 days; no tax ⇒ ground present           |
| Credit note                    | as an invoice, plus number and date of the invoice and the ground (чл. 115)                                                                                                                                                                                  | „КРЕДИТНО ИЗВЕСТИЕ“                                                                | the invoice exists, same parties; Σ credit notes ≤ invoice; printed amount is positive on many forms, the ledger row is negative          |
| Debit note                     | same                                                                                                                                                                                                                                                         | „ДЕБИТНО ИЗВЕСТИЕ“                                                                 | the invoice exists, same parties                                                                                                          |
| Протокол чл. 117               | number, date; name and VAT number of the issuer; goods or service; date of the tax event; base; rate; ground; tax; EU supplier's VAT number with invoice number and date; for grain the supplier's ID and invoice (чл. 117, ал. 2)                           | „ПРОТОКОЛ“ with „чл. 117“                                                          | base × rate = tax; date ≤ due date + 15 days; same amounts in both ledgers                                                                |
| Customs declaration            | the person named as importer; proof of paid tax (чл. 71, т. 3); the field list of customs law was not read `[verify]`                                                                                                                                        | „МИТНИЧЕСКА ДЕКЛАРАЦИЯ“, „ЕАД“, „MRN“ `[verify]`                                   | base = customs value + duties, excise and costs to the first destination (чл. 55); tax = base × rate; payment found in the bank statement |
| Z report                       | section 5 (Н-18, appendix 1)                                                                                                                                                                                                                                 | „ДНЕВЕН ФИНАНСОВ ОТЧЕТ“, „НУЛИРАНЕ“, „ФИСКАЛЕН БОН“                                | Σ groups = total; net + tax = turnover per group; tax = turnover × 20/120 or 9/109; running total rises; numbers have no gaps             |
| Fiscal memory report           | section 5                                                                                                                                                                                                                                                    | „ОТЧЕТ НА ФИСКАЛНАТА ПАМЕТ“, „СЪКРАТЕН“, „ДЕТАЙЛЕН“                                | period total = Σ Z reports of the period                                                                                                  |
| Expense report (авансов отчет) | internal document: name, number, date, enterprise, subject in kind and value, compiler's name and signature (ЗСч чл. 6, ал. 3); for a business trip the expense documents are attached                                                                       | „АВАНСОВ ОТЧЕТ“, „ОТЧЕТ ЗА КОМАНДИРОВКА“                                           | Σ attached documents = total; advance − spent = returned or due; only attached **invoices** go in the purchase ledger                     |
| Stock note                     | internal document, same article                                                                                                                                                                                                                              | „СТОКОВА РАЗПИСКА“, „СКЛАДОВА РАЗПИСКА“, „ПРИЕМО-ПРЕДАВАТЕЛЕН ПРОТОКОЛ“ `[verify]` | quantity = invoice; not a VAT document: a stock note without an invoice in 5 days raises a question                                       |
| Bank statement                 | no VAT article; the bank's form                                                                                                                                                                                                                              | „ИЗВЛЕЧЕНИЕ“, „ОТЧЕТ ПО СМЕТКА“ `[verify]`                                         | opening + credits − debits = closing; closing = next opening                                                                              |

An external accounting document needs name, number, date, name, address and ID of issuer and recipient, and the subject in
kind and value (ЗСч чл. 6, ал. 1). A trip report is due in 3 days after the return (Наредба за командировките в страната,
чл. 29); no act read gives a time limit for other advances.

## 7. Monthly workflow for one client

Days marked "practice" are a proposal for the product, not law.

| Step       | When (month M+1)     | What                                                                                                                                                                                              |
| ---------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Collect | practice: by the 5th | sales invoices and notes with the full number range; Z reports; purchase invoices; foreign invoices; customs documents; expense reports; bank statements; changes in registration or activity     |
| 2. Ask     | practice: by the 7th | missing numbers, a bank payment without a document, a foreign supplier without a протокол, last month's open questions                                                                            |
| 3. Record  | by the 9th           | протоколи чл. 117 (15-day limit), sales report for cash sales, ledger rows, credit decision per purchase                                                                                          |
| 4. Check   | by the 11th          | the rules below                                                                                                                                                                                   |
| 5. Approve | by the 12th          | a second person reads the return; the client sees the amount to pay                                                                                                                               |
| 6. File    | by the **14th**      | three files, VIES if needed, Intrastat if obliged. A person signs with КЕП: the product exports, it does not sign                                                                                 |
| 7. Pay     | by the **14th**      | cell 50; the money must arrive that day                                                                                                                                                           |
| 8. Archive | after filing         | files as sent, input number, NRA protocol, ledgers, documents. A mismatch notice gives 7 days to fix (ППЗДДС чл. 114, ал. 8). Retention: 5 years after the limitation period of the tax (чл. 121) |

### Validation rules

**B** blocks the export: the NRA refuses such a file, or the arithmetic is wrong. **W** warns. Source "A12" = appendix 12.

| Rule                       | Level | Condition that must hold                                                                     | Source              |
| -------------------------- | ----- | -------------------------------------------------------------------------------------------- | ------------------- |
| `file.record_length`       | B     | after cp-1251 encoding every record is 590, 424 or 274 bytes, plus CR LF                     | A12                 |
| `file.charset`             | B     | every character exists in cp-1251, code ≥ 0x20                                               | A12                 |
| `file.package`             | B     | the three files exist, for one period and one VAT number                                     | чл. 114 ППЗДДС      |
| `file.required`            | B     | no obligatory field is empty                                                                 | A12                 |
| `period.valid`             | B     | not in the future; the client was registered; not already filed (else a correction, чл. 126) | A12                 |
| `row.serial`               | B     | serial numbers are 1, 2, … n                                                                 | A12                 |
| `row.type_ledger`          | B     | purchases have no 04, 50, 81–85; sales have no 05, 92                                        | A12                 |
| `row.same_sign`            | B     | the non-zero amounts of a row have one sign                                                  | A12                 |
| `row.cash_scheme`          | B     | types 11–13 in sales only if the client has the cash-accounting right in that period         | A12                 |
| `row.sales_sums`           | B     | 02-10 and 02-20 equal the sums in 2.1, except 02-10 for types 04 and 95                      | appendix 10         |
| `row.name_with_id`         | B     | ID filled ⇒ name filled                                                                      | A12                 |
| `row.call_off`             | B     | types 04 and 05 have their obligatory columns and a kind code 41–48 or 51–58                 | A12                 |
| `return.ledger_sums`       | B     | each cell equals its ledger sum without the excluded types                                   | A12                 |
| `return.counts`            | B     | 00-05 and 00-06 equal the record counts                                                      | A12                 |
| `return.totals`            | B     | 01, 20, 40 as in 2.3; 50 and 60 not both filled; 70, 71, 80, 81 not negative                 | appendix 13         |
| `return.coefficient`       | B     | 0.00 ≤ cell 33 ≤ 1.00; filled when cell 42 ≠ 0 `[derived]`                                   | чл. 73              |
| `vies.required`            | B     | 15 ≠ 0, or 17 ≠ 0, or Σ 02-25 ≠ 0 ⇒ a VIES declaration                                       | чл. 125, ал. 2      |
| `vies.partner_prefix`      | B     | partner number starts with another member state's code or `XI`                               | appendix 15         |
| `vies.totals`              | W     | к3, к4, к5 agree with the return                                                             | `[derived]`         |
| `row.vat_rate`             | W     | VAT = base × rate, within the tolerance                                                      | чл. 66, 66а         |
| `row.counterparty_id`      | W     | checksum of ЕИК/VAT number is right; Bulgarian format is `BG` + 9 or 10 digits               | identifiers skill   |
| `row.invoice_number`       | W     | own invoices: 10 digits, no gap or duplicate across periods; foreign numbers are free text   | чл. 78 ППЗДДС       |
| `row.duplicate`            | W     | (supplier ID, type, number) appears once in this and the last 12 periods                     | `[derived]`         |
| `row.credit_period`        | W     | purchase document date is within the period or the 12 before it; never after the period      | чл. 72, чл. 124     |
| `row.credit_note_sign`     | W     | type 03 ≤ 0, type 02 ≥ 0                                                                     | `[derived]`         |
| `row.no_credit`            | W     | car, fuel for it, representation ⇒ column 9 unless an exception is stated                    | чл. 70              |
| `reverse.both_ledgers`     | W     | a type 09 ВОП or service row in sales has its row in purchases                               | чл. 117             |
| `reverse.missing`          | W     | a foreign supplier's invoice without tax has a протокол                                      | чл. 117             |
| `doc.issue_time`           | W     | invoice in 5 days, протокол in 15                                                            | чл. 113, 117        |
| `cash.z_reports`           | W     | Z numbers have no gap; Σ Z − invoiced cash sales = sales report                              | `[derived]`         |
| `turnover.threshold`       | W     | unregistered client: calendar-year turnover near the threshold of that year                  | чл. 96              |
| `refund.cells`             | W     | cell 60 ≠ 0 ⇒ the refund route is chosen; cell 82 not used from 2027                         | чл. 92              |
| `return.annual_adjustment` | W     | December or last month, a coefficient, and cell 43 = 0                                       | чл. 73, ал. 6–8     |
| `refund.credit_month`      | W     | a carried credit without its month                                                           | чл. 92              |
| `refund.credit_expired`    | W     | a credit older than two periods is not deducted                                              | чл. 92              |
| `refund.last_month`        | W     | second period: the rest goes in cell 80                                                      | чл. 92              |
| `refund.added_credit`      | W     | a new credit of the two periods is asked back with it                                        | чл. 92, ал. 1, т. 5 |

Amounts are decimals with two places. Compute VAT per document, never from the sum of the ledger. Counterparty names and
IDs can be personal data (sole traders, individuals): not in logs, events or fixtures.

## 8. What the product has and what is missing (2026-12-27)

| Area               | Today                                                                                                                                                  | Missing                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Deadlines          | rule pack `deadlines.yaml`: `vat_return_monthly` on the 14th, fine `vat_return_late` (right for 2026, still `verify: true`), service key `vat_monthly` | VIES, Intrastat, OSS, payment, quarterly cash declaration; built in TX02 (2026) and TX26 (2027, fines in euro)              |
| Invoice extraction | template `invoice/standard`: number, date, parties, base, VAT, total; checks VAT = 20% of base and total = base + VAT                                  | 9%, 0% and mixed rates; tax event date; lines; ground for no tax; currency                                                  |
| Other documents    | `bank_statement`, payroll; fiscal receipt QR; sorting rules for invoice, credit note, debit note, bank statement, payroll, contract, NRA letter        | templates for credit and debit note, протокол, customs document, Z report, fiscal memory report, expense report, stock note |
| Purchase or sale   | sorting waits with `direction_unknown`                                                                                                                 | the client's own ЕИК and VAT number in document-service                                                                     |
| Ledgers and files  | journal import and SAF-T readiness check                                                                                                               | the ledger model, credit decision, return calculation, writers and readers for the four files, the rules of section 7       |
| Client data        | practice-service client record: `vatRegistered` (yes or no)                                                                                            | VAT number, ground and dates of registration, cash scheme, coefficient, branches, Intrastat and OSS flags                   |
| SAF-T              | `saft/tables/BG/2026.yaml` with the stages 2026 to 2030 and the monthly due date                                                                       | the file itself; the month in which the stages after 2026 start `[verify]`                                                  |

Suggested order: client VAT profile; ledger rows from confirmed documents; return calculation as a pure function in the
rule engine; file writer with the B rules; then a reader for files made by other software, which gives history and test
data. Build behind a flag and with an end date: the ledger files stop with the June 2028 period.

## 9. Sources (all read 2026-12-27)

- ЗДДС, consolidated with later amendments: <https://lex.bg/laws/ldoc/2135533201>
- ЗДДС as at 28.01.2026 (used for 2026): <http://web.archive.org/web/20260128102245/https://lex.bg/laws/ldoc/2135533201>
- ППЗДДС with appendices 10 to 15, consolidated to ДВ 116/2026: <https://lex.bg/laws/ldoc/2135534826>
- Наредба Н-18: <https://lex.bg/laws/ldoc/2135540645>
- ДОПК: <https://lex.bg/laws/ldoc/2135514513>
- Закон за статистиката на вътресъюзната търговия със стоки: <https://lex.bg/laws/ldoc/2135794454>
- Secondary copies on kik-info.com: Наредба Н-4 <https://kik-info.com/normativna-baza/naredbi/h-4/>, Закон за
  счетоводството <https://kik-info.com/normativna-baza/zakoni/zsch/>, Наредба за командировките в страната
  <https://kik-info.com/normativna-baza/naredbi/nks/>
- Intrastat thresholds (kik-info.com):
  [2026](https://kik-info.com/novini/nap/Vazhno-za-targovtsite-koito-osashtestvyavat-vatresayuzna-targoviya-sas.15115.php),
  [2027](https://kik-info.com/novini/nap/Vazhno-za-targovtsite-koito-osashtestvyavat-vatresayuzna-targoviya-sas.15344.php);
  partner number and codes 1.1 and 1.2:
  [NRA notice of 2022](https://kik-info.com/novini/nap/Vazhno-za-Intrastat-operatorite-otnosno-novo-pole-v.13550.php)
- SAF-T stages:
  [kik-info.com](https://kik-info.com/novini/novini-i-akcenti/SAF-T-Start-koi-predpriyatiya-podavat-i-ot.208658.php)
- NRA opinion on the file format, 22.03.2026 (only the public summary: no changes for 2026):
  [kik-info.com](https://kik-info.com/stanovishta-na-nap/671f0055f8990a2d97dd260b6d80aa8b)
- nra.bg answers automated requests with a bot check, so the NRA pages (file descriptions, Intrastat guide, OSS and
  SAF-T pages) must be read by a person.

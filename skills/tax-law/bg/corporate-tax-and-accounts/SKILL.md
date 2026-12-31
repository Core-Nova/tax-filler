---
name: bg-corporate-tax-and-accounts
description: Bulgarian company tax and annual accounts for an accounting firm — the annual return under чл. 92 ЗКПО (form 1010, its parts and rows), tax adjustments, losses, advance instalments, tax on expenses, withholding tax and dividends, size categories and annual statements, audit and publication, NSI annual reports, monthly and year-end closing. Use when building corporate-return, annual-accounts, dividend, advance-instalment or closing-checklist features, or the deadline rows behind them.
---

# Corporate tax and annual accounts

**Status:** engineering reference, not legal advice. Read from the consolidated acts on 27 December 2026. Anything not
confirmed in a primary source is marked `[verify]` and must be checked before a rule ships.

**Two traps in the sources**

- The consolidated texts already show wording in force from **1 January 2027** (ДВ бр. 110/2026 for ЗКПО, ДВ бр. 113/2026
  for ЗСч). Where 2026 and 2027 differ, this skill gives both. Tax year 2026 is filed in 2027 with the 2026 tax rules.
- Some thresholds are still printed in leva. Convert at 1 EUR = 1.95583 BGN and keep the original amount in the rule pack.

"Y" is the tax year, "Y+1" the year of filing. The tax year is the calendar year.

## Who files what

| Entity                         | Profit tax                                                               | Annual return                                                 | Annual statements                        | Publication                                                              |
| ------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------ |
| ЕООД, ООД, ЕАД, АД             | 10% (ЗКПО чл. 20)                                                        | form 1010                                                     | yes                                      | Commercial Register, 30 September                                        |
| Sole trader (ЕТ)               | 15% under ЗДДФЛ чл. 48, ал. 2, on a base computed by ЗКПО rules (чл. 26) | personal return, 1 March to 30 June                           | yes; simplified below €130 000 net sales | only when subject to audit (ЗСч чл. 38, ал. 9, т. 1)                     |
| Association, foundation (ЮЛНЦ) | 10% on trade and on letting property only (ЗКПО чл. 1, т. 2)             | form 1010 when it has such activity                           | yes, national standard only (ЗСч чл. 35) | register of ЮЛНЦ, 30 September                                           |
| Civil partnership (ДЗЗД)       | treated as a legal person (ЗКПО чл. 2, ал. 2)                            | form 1010                                                     | yes                                      | economic publication or internet, 30 September (ЗСч чл. 38, ал. 1, т. 3) |
| Company with no activity       | none                                                                     | none, unless it owes tax or wishes to declare (чл. 92, ал. 4) | yes                                      | one-time declaration, see "Publication"                                  |

"No activity" is a defined term (ЗСч, ДР § 1, т. 30). All four must hold for the period: no commercial transactions; no
conditions for recognising revenue; no investment, production or sale; no purchase of goods or services for profit.
**A company that paid its accountant or a bank fee needs a human decision, not an automatic "inactive" flag.**

## The annual return (form 1010)

Filed electronically only (ЗКПО чл. 7, ал. 2) from **1 March to 30 June** of Y+1 (чл. 92, ал. 2), together with the annual
activity report (ГОД, чл. 92, ал. 3). Tax is paid by **30 June** (чл. 93).

| Form        | What                                                                                      |
| ----------- | ----------------------------------------------------------------------------------------- |
| 1010        | Annual return under чл. 92                                                                |
| 1011        | Annex 1: tax relief, donations (чл. 31), scholarships (чл. 177а), hiring relief (чл. 177) |
| 1012        | Annex 2: profits taxed abroad                                                             |
| 1013        | Annex 3: interest limitation under чл. 43а                                                |
| 1020        | Advance instalments (чл. 87а) and their change (чл. 88)                                   |
| 4001        | Tax due under ЗДДФЛ чл. 55, ал. 1 and ЗКПО чл. 201, ал. 1 (one form for both)             |
| 1040 / 1090 | Budget enterprises (чл. 252) / recalculated withholding tax (чл. 202а)                    |

### Parts of form 1010

| Part | Content                                                                                                                                   |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| I    | Reason for filing: calendar year; termination; last tax period; expense tax only (row 4); one-time correction under чл. 75, ал. 3 (row 5) |
| II   | Identification, representative, **preparer of the statements** (person or accounting firm, row 7)                                         |
| III  | Activity code (4 digits; КИД-2025 from the 2025 return `[verify]`), activity abroad, relief flags                                         |
| IV   | Attached forms; row 4.1 incoming number of the ГОД; row 5 "no ГОД due"                                                                    |
| V    | Tax result and tax due (below)                                                                                                            |
| VI   | Related parties: income, expenses, receivables, payables; each with a "preferential-tax jurisdiction" line                                |
| VII  | Hidden profit distribution                                                                                                                |
| VIII | Tax on expenses                                                                                                                           |
| IX   | Choice to tax benefits in kind under ЗКПО for the **next** year                                                                           |
| X    | Owners (10% or more) of a foreign entity with a place of business here                                                                    |
| XI   | Thin capitalisation (чл. 43)                                                                                                              |
| XII  | Cross-border tax schemes                                                                                                                  |

### Part V, main rows

Row numbers are from the form for 2024 (ДВ бр. 16/2025), read in full. The form for 2025 (ДВ бр. 22/2026) keeps the layout but
splits row Б10, adds row Б22 (cost of an intangible asset from development work) and reworks row 20 `[verify the later Б
rows, which probably move by one]`. The form for 2026 is not published yet. **Key rows by code, not by row number.**

| Row          | Code         | Meaning                                       | Formula                                 |
| ------------ | ------------ | --------------------------------------------- | --------------------------------------- |
| 1 / 1.1      | 0100 / 0110  | Total income / net sales                      | from the P&L                            |
| 2            | 0200         | Total expenses                                | from the P&L                            |
| 3.1 / 3.2    | 0310 / 0320  | Accounting profit / loss                      | row 1 − row 2                           |
| 4, 5         | 0400, 0500   | Income and expenses taxed otherwise or exempt |                                         |
| 6.1 / 6.2    | 0610 / 0620  | Result for adjustment                         | (1 − 4) − (2 − 5)                       |
| 7            | 0700         | Total increases                               | sum of column А                         |
| 8            | 0800         | Total decreases                               | sum of column Б                         |
| 9 to 11      |              | Controlled foreign companies                  | usually 0                               |
| 12.1 / 12.2  | / 1220       | Tax profit / tax loss                         | 6 + 7 − 8 + 9 − 10 − 11                 |
| 13, 14       | 1300, 1400   | Rate 10%, tax                                 | 12.1 × 10%                              |
| 16, 17       | 1600, 1700   | Relief, annual tax                            | (14 or 15) − 16                         |
| 18           | 1800         | Advance instalments **made**                  | from the NRA account, not from the plan |
| 19.1 / 19.2  | 1910 / 1920  | To pay / overpaid                             | 17 − 18                                 |
| 20.1 / 20.2  | 2010 / 2020  | Refund to an account / offset                 |                                         |
| 26.1 to 26.5 | 2610 to 2650 | Kind and total of declared instalments        |                                         |
| 27.1 / 27.2  | 2710 / 2720  | Base for interest under чл. 89                | see "Advance instalments"               |

## Tax adjustments most small companies have

А = increase, Б = decrease; rows as in the form above. "Temporary" differences reverse later, so the product must carry a
register per client and year.

| Adjustment                                                                                                     | Article             | Row А | Row Б                | Kind                                |
| -------------------------------------------------------------------------------------------------------------- | ------------------- | ----- | -------------------- | ----------------------------------- |
| Depreciation: accounting out, tax in                                                                           | чл. 54              | 1     | 1                    | recalculated yearly                 |
| Disposal of assets: accounting book value out, tax value in                                                    | чл. 66              | 2     | 2                    | at disposal                         |
| Revaluation and impairment, write-off of receivables                                                           | чл. 34, 35, 37      | 3, 4  | 3, 4                 | temporary                           |
| Unpaid income of individuals at 31 December and its contributions                                              | чл. 42              | 5     | 5, 6                 | temporary                           |
| Thin capitalisation / interest limit                                                                           | чл. 43 / 43а        | 6 / 7 | 7 / 8                | temporary                           |
| Shortages and scrap, with their VAT                                                                            | чл. 28, 29          | 8     | 9                    | permanent                           |
| Expenses not related to the activity                                                                           | чл. 26, т. 1        | 9.1   |                      | permanent                           |
| Undocumented expenses                                                                                          | чл. 26, т. 2        | 9.2   |                      | permanent                           |
| Fines, confiscations, late-payment interest to the state                                                       | чл. 26, т. 6        | 9.3   | 10                   | permanent                           |
| Hidden profit distribution                                                                                     | чл. 26, т. 11       | 9.4   |                      | permanent; also Part VII and a fine |
| Other чл. 26 items: VAT on unrecognised expenses, donations outside чл. 31, withholding tax borne by the payer | чл. 26              | 9.6   | 10                   | permanent                           |
| Liabilities past limitation (3 or 5 years)                                                                     | чл. 46              | 10    | 11, 12               | temporary                           |
| Provisions; unused leave                                                                                       | чл. 38, 39; чл. 41  | 21    | 24                   | temporary                           |
| Dividends from Bulgarian and EU/EEA companies                                                                  | чл. 27, ал. 1, т. 1 |       | 24 `[verify row]`    | permanent                           |
| Loss carried forward                                                                                           | чл. 70 to 74        |       | 22 (code 0800 block) | see below                           |

Rules worth coding:

- **Shortages and scrap** of goods and materials are recognised for force majeure, technological loss, expiry of shelf life and,
  in self-service shops, up to 0.25% of the net sales of that shop (чл. 28, ал. 3). Missing cash or fixed assets: force majeure only.
- **Unpaid income (чл. 42):** covers fees and extras to individuals not paid by 31 December; basic pay is outside it. The
  decrease comes in the year of payment. The check needs the payment date, not only the ledger balance.
- **Receivables (чл. 37):** the unrecognised expense is recognised when the limitation period (3 or 5 years) has run, on
  sale, or on a court or insolvency event.
- **Donations (чл. 31):** recognised up to 10% of accounting profit for listed recipients, 50% to the health fund for
  treatment, 15% for patronage of culture; at most 65% in total. No profit, no recognition.
- **Thin capitalisation (чл. 43):** unrecognised interest = interest expense − interest income − 0.75 × (result before **all**
  interest, not below 0). Not applied when average debt ≤ 3 × average equity. In the first term bank loans and leases count only when
  from, or guaranteed by, a related party (ал. 4); the result is taken before every interest, theirs too. So two figures are needed.
- **Interest limit (чл. 43а):** 30% of tax EBITDA; only when net borrowing cost exceeds €3 000 000.
- **Non-arm's-length terms (чл. 16):** interest-free loans between related parties are adjusted to market interest. Flag any
  loan to or from an owner with no interest entry.

### Tax depreciation (чл. 50 to 58)

| Category | Assets                                      | Highest yearly rate                                                     |
| -------- | ------------------------------------------- | ----------------------------------------------------------------------- |
| I        | Buildings, structures, transmission lines   | 4%                                                                      |
| II       | Machines, equipment                         | 30%; 50% if new and part of an initial investment                       |
| III      | Transport vehicles without cars; roads      | 10%                                                                     |
| IV       | Computers, software, phones                 | 50%; 100% for software on the ЗДДС чл. 118, ал. 16 list and its devices |
| V        | Cars                                        | 25%; 50% for electric cars acquired from 1 January 2026                 |
| VI       | Assets with a legally limited period of use | 100 / years, at most 33⅓%                                               |
| VII      | All other                                   | 15%                                                                     |

- Yearly amount = tax value × rate × months / 12, from the month of putting into use or the next one (чл. 58).
- An asset enters the tax plan at the lower of the policy threshold and **€1 000** for assets acquired from 1 January 2027;
  before that 700 лв (€357.90) `[verify the older text]`.
- Development work: extra 25% of the recognised cost (чл. 69, from 1 January 2026).
- From 1 January 2027 a special scheme covers new assets for AI systems for 2027 to 2029 (ДВ бр. 110/2026, § 49)
  `[verify rates]`.

### Losses

| Losses used in                     | Period                          | Cap                                            |
| ---------------------------------- | ------------------------------- | ---------------------------------------------- |
| Tax years up to and including 2026 | the next 5 years, consecutively | up to the whole tax profit                     |
| Tax years from 2027                | 10 years                        | **70%** of the positive result before the loss |

Losses open at 31 December 2026 get ten years counted from the year after they arose, under the 70% cap (§ 48, ДВ бр. 110/2026).
From 2027 the deduction is a fixed amount: the smaller of the loss and 70% of the profit, oldest loss first (чл. 71, 72). Data needed: loss per year of origin, amount used per year, source (domestic, foreign).

### Correcting a filed return

Inside the term: a new full return replaces the old one. After it: **once, by 30 September** of Y+1 (чл. 75, ал. 3). Later: a
written notice to the NRA, which changes the result.

## Advance instalments

| Net sales of Y−2                             | Instalments                      | Article             |
| -------------------------------------------- | -------------------------------- | ------------------- |
| ≤ 300 000 лв (€153 387.56)                   | none                             | чл. 83, ал. 2, т. 1 |
| above that, ≤ 3 000 000 лв (€1 533 875.64)   | quarterly                        | чл. 85              |
| > 3 000 000 лв                               | monthly                          | чл. 84              |
| Newly founded, year of founding and the next | none (exception: reorganisation) | чл. 83, ал. 2, т. 2 |

- The test year is the **year before the previous one**: for 2027 use net sales of 2025.
- Newly founded companies may choose quarterly instalments; then the interest of чл. 89 does not apply (чл. 83, ал. 3).
- Monthly = forecast tax profit × 10% / 12. Quarterly = forecast tax profit × 10% / 4 (чл. 86, 87).
- Form 1020 is filed **1 March to 15 April** of the same year (чл. 87а). A change is filed by **15 November** (чл. 88) and takes
  effect after filing.
- Sole traders make the same instalments at 15% under ЗКПО rules (ЗДДФЛ чл. 43, ал. 8), **not** the quarterly чл. 55 ones.

| Instalment                        | Due                        |
| --------------------------------- | -------------------------- |
| Monthly: January, February, March | 15 April                   |
| Monthly: April to November        | the 15th of the same month |
| Monthly: December                 | 1 December                 |
| Quarterly: Q1, Q2                 | 15 April, 15 July          |
| Quarterly: Q3                     | **1 December**             |
| Quarterly: Q4                     | none                       |

Interest for under-forecasting (чл. 89), with Б = annual tax and В = declared instalments, from 16 April to 31 December of Y:

- monthly: base = Б − 1.25 × В
- quarterly: base = 0.75 × Б − 1.25 × В

A negative base is 0. Product rule: in October compare the running result with the declared forecast and propose form 1020.

## Tax on expenses (чл. 204 to 217)

| Expense                               | 2026 rate | From 2027 | Base                             |
| ------------------------------------- | --------- | --------- | -------------------------------- |
| Representative (чл. 204, ал. 1, т. 1) | 10%       | 10%       | the expense                      |
| Social, in kind (т. 2)                | 10%       | 10%       | the expense less the exempt part |
| Personal use of company assets (т. 4) | 3%        | **7%**    | see below                        |

- Declared in Part VIII of form 1010 and paid by **30 June** of Y+1 (чл. 217). The tax itself is deductible (чл. 206). It is due
  **even when the company has a loss**.
- Social exempt parts: voluntary insurance up to 60 лв (€30.68) per person a month, only with no enforceable public debts (чл. 208);
  food vouchers up to 200 лв (€102.26) in 2026 and **€200** from 1 January 2027 (чл. 209а; paper vouchers ended with 2024), also only with
  no enforceable public debts at the end of the month (ал. 1, т. 2). From 2027 the part above €102.26 is income of the person: 7% final tax
  withheld by the employer (ЗКПО чл. 205а; ЗДДФЛ чл. 38, ал. 16, чл. 46, ал. 2, т. 2).
- The limit is for **each person in each month** (чл. 213, ал. 2; чл. 214, ал. 2): what one person did not use does not cover another.
- Cash social benefits are pay, not this tax.
- Private use (чл. 215а): vehicles by kilometres or hours, or a flat 50% (ал. 2); real estate by private area or hours, with **no** flat share
  (ал. 3); other assets 20%, or another share proven with documents (ал. 4).
- The choice to tax benefits in kind under ЗКПО for year Y is made in Part IX of the return for **Y−1**; a new company makes it
  in its first return. No choice means they are taxed as income of the person. **Ask every client with a company car by June.**

## Withholding tax and dividends

| Payment                                                                                | Rate   | Article                  |
| -------------------------------------------------------------------------------------- | ------ | ------------------------ |
| Dividend, liquidation share to an individual                                           | **5%** | ЗДДФЛ чл. 38, 46, ал. 3  |
| Dividend to a non-EU/EEA company or a local non-trader entity                          | **5%** | ЗКПО чл. 194, 200, ал. 1 |
| Dividend to a Bulgarian or EU/EEA company                                              | none   | ЗКПО чл. 194             |
| Other income of foreign companies: interest, royalties, rent, technical services, fees | 10%    | ЗКПО чл. 195, 200, ал. 2 |
| Interest, royalties to an EU related company (25%, 2 years)                            | exempt | ЗКПО чл. 195             |

The dividend rate is 5% in 2026 **and unchanged in 2027** (consolidated texts with ДВ бр. 110/2026). Keep it in the rule pack.

- Dividends: declare (form 4001) and pay by the **end of the month after the quarter of the distribution decision**, paid out or
  not (ЗДДФЛ чл. 65, ал. 2; ЗКПО чл. 202, ал. 1). The trigger is the date of the decision.
- Liquidation share of an individual: the base is the share less the documented price of the holding (ЗДДФЛ чл. 38, ал. 4), not the whole.
- Hidden profit distribution to an individual, a foreign company or a local non-trader: 5% on the gross sum, by the end of the month after
  the quarter in which it was made (ЗДДФЛ чл. 38, ал. 3 and чл. 65, ал. 3; ЗКПО чл. 194); the EU exemption does not cover it.
- Other income of foreign companies: end of the month after the quarter of **accrual** (ЗКПО чл. 201, ал. 1; чл. 202, ал. 2).
- A lower treaty rate needs proof of residence. Up to 500 000 лв (€255 645.94) a year per foreign person the payer keeps the proof;
  above it a request goes to the NRA (ДОПК чл. 137 to 139, 142). A payer that applied a treaty without a request declares the income and the
  relief by **31 March** of the next year (чл. 142, ал. 5; deadline `treaty_relief_declaration`); the form was not checked `[verify]`.
- The Q4 declaration also carries yearly data for automatic exchange (чл. 201, ал. 5).
- Dividend check: adopted statements for the year; distributable profit ≥ the amount; decision minuted; for ООД the
  partners' shares; tax computed; 4001 job created with the quarter of the decision.

**Related parties** (ДОПК, ДР § 1, т. 3): spouses and relatives to the third degree, employer and employee, partners, holders of
more than 5%, common management or control. Transfer-pricing file (чл. 71б): not needed for purely domestic dealings, or when
two of €20m assets, €40m net sales, 250 staff are not exceeded at 31 December of the previous year.

**Excess-profit tax for 2027** (ДВ бр. 110/2026, § 52) concerns banks, insurers, telecoms, exchange bureaus, lenders and food
retailers above €25m sales. Not for small clients; an exchange bureau needs a flag.

## Annual financial statements

### Size categories (ЗСч чл. 19, as amended by ДВ бр. 113/2026; applied to 2026 by its § 33)

A category is not exceeded when at least **two of three** limits are kept at 31 December.

| Category | Assets      | Net sales   | Average staff |
| -------- | ----------- | ----------- | ------------- |
| Micro    | €450 000    | €900 000    | 10            |
| Small    | €5 000 000  | €10 000 000 | 50            |
| Medium   | €25 000 000 | €50 000 000 | 250           |
| Large    | above       | above       | above         |

The category changes after **two consecutive** periods over or under the limits, from the third (чл. 20, ал. 1). When the two periods fall in
two different categories, the last one decides (ал. 2): small, then medium makes a former micro enterprise medium.

### What each prepares and publishes

| Category                                   | Prepares (чл. 29)                                 | Publishes at least                             |
| ------------------------------------------ | ------------------------------------------------- | ---------------------------------------------- |
| Sole trader ≤ €130 000 net sales, no audit | P&L only                                          | nothing                                        |
| Sole trader above it, no audit             | as its category                                   | nothing (чл. 38, ал. 9, т. 1)                  |
| Micro                                      | short balance sheet by sections, short P&L        | what it prepares                               |
| Small, no audit                            | short balance sheet and P&L, notes                | balance sheet and notes (чл. 38, ал. 4)        |
| Medium, large, public interest             | full set: also cash flow, equity, activity report | all, audit report and profit-distribution data |

- Activity report (чл. 39): micro and small enterprises without audit may leave it out, with own-share data given in the notes
  (чл. 42, ал. 1).
- Standards: national (НСС) by default; IFRS compulsory for listed kinds and optional for others; the base may change once (чл. 34).
- Statements are in Bulgarian, in thousands of euro (чл. 23), signed by manager and preparer; e-signatures are valid (чл. 25).
- Preparer: economics degree plus 2 to 5 years of experience by degree, or secondary plus 8 years; no relevant convictions (чл. 18).
  Exception: single-entry sole traders and inactive micro enterprises. A sole trader may keep single entry up to €50 000 net
  sales of the previous year (чл. 3, ал. 4).
- Inventory at least once a year; not compulsory up to €130 000 net sales (**чл. 28**).
- Keeping (чл. 12): payroll 50 years, registers and statements 10, other 3, from 1 January of the next period. ДОПК чл. 38, ал. 1, т. 4
  asks 5 years for all other carriers, so other files are kept 5 (the longer period governs).

### Audit duty (ЗСч чл. 37)

| Who                            | Test                                                                    |
| ------------------------------ | ----------------------------------------------------------------------- |
| Small enterprise               | two of: assets €2 050 000, net sales €4 100 000, staff 50               |
| Medium, large, public interest | always                                                                  |
| Public-benefit ЮЛНЦ            | one of: assets €510 000, income €1 020 000, financing received €510 000 |

Financing is what was received in the year **plus** what earlier years left unused on 31 December (чл. 37, ал. 4, т. 3). A public-benefit ЮЛНЦ that
mediates in international adoption (чл. 116 СК) is always audited (ал. 5).

`[verify]` that these limits already apply to the statements for 2026: § 33 of ДВ бр. 113/2026 names the size categories only.
Run the test in **October of Y**: an ООД chooses its auditor before the end of the calendar year (ТЗ чл. 146, ал. 3).

### Publication (ЗСч чл. 38)

- Adopted statements are published **by 30 September** of Y+1. Traders and ЮЛНЦ: in the register of the Registry Agency.
- Since 1 January 2026 publication goes **only electronically, through the NSI system** "Единна входна точка" (ЗТРРЮЛНЦ чл. 15, ал. 4 and
  чл. 17, ал. 3; ЗСт чл. 7, ал. 1, т. 16). Statements not subject to audit are published automatically (чл. 19, ал. 8). **No state fee**
  (чл. 12, ал. 3).
- Forms under Наредба № 1: **Г2** statements and reports (чл. 62а), **Г3** no-activity declaration (чл. 62б), Г1 other acts. How Г2 looks
  inside the NSI system is `[verify]`.
- Document set: statements with notes; activity report and audit report where due; decision of the owners adopting them or a
  declaration of adoption; copy without personal data; power of attorney.
- **The preparer may file** with a notarised power of attorney (чл. 15, ал. 3). The firm needs one per client.
- After a refusal, a new filing within 14 days of its entry into force still counts as in time (ал. 2).
- **No-activity declaration:** by **30 June**, no fee, filed **once, for the first inactive period** (ал. 9, т. 2). Sole traders do not file it
  (ал. 10). It must be watched: activity in a later year brings back full publication.
- The Registry Agency sends the NRA lists of non-filers by 31 October and 31 July; the NRA acts within two months (ал. 13 to 15).

## NSI annual activity report (ГОД)

One entry point with the NRA, <https://isbs.nsi.bg>. Window for 2025: 1 January to 30 June 2026. The pattern for 2026 is the
same through ЗКПО чл. 92, ал. 3; watch the order each December. Figures for 2025 were in thousands of leva, from 2026 in euro.

| Set         | Who                                                                                     | Signature         |
| ----------- | --------------------------------------------------------------------------------------- | ----------------- |
| НФ1         | Non-financial, no balance sheet: sole traders and other persons in business             | КЕП or ПИК        |
| НФ2         | Non-financial with a balance sheet: most companies                                      | КЕП               |
| НСЦ         | Non-profit: associations, foundations, parties, churches                                | КЕП               |
| Own sets    | Insurers; investment firms; pension companies; pension funds; budget enterprises; banks | КЕП               |
| ЛИКВ        | In liquidation or insolvency                                                            | КЕП or paper      |
| Declaration | Had activity, but income and expenses under 500 лв                                      | КЕП, ПИК or paper |
| КОНФ2       | Consolidated, 1 January to 30 September, after the own report is accepted               | КЕП               |

НФ2 contains: data on the enterprise, local units, enterprise group, balance sheet, P&L and further tables. A company with no
activity files **nothing** at the NSI. Codes of sets НФ1, НФ2, НСЦ and КОНФ2 are `[verify]` each year.

## Chart of accounts

ЗСч чл. 11 requires an **individual** chart approved by the manager. There is no compulsory national one; most firms start from the
old national chart by groups `[verify group names against the firm's own chart]`:

| Class | Content           | Used for                                              |
| ----- | ----------------- | ----------------------------------------------------- |
| 1     | Capital and loans | equity, result, owner loans                           |
| 2     | Fixed assets      | depreciation, disposals                               |
| 3     | Inventories       | shortages, cost of sales                              |
| 4     | Settlements       | customers, suppliers, staff, taxes, owners            |
| 5     | Cash              | bank and cash reconciliation                          |
| 6     | Expenses          | adjustments: representative, social, fines, donations |
| 7     | Income            | net sales                                             |

A product should map accounts to **tax tags** (representative, social in kind, fine, donation, undocumented, private use, related
party) so that rows of Part V and Part VIII are proposed from tags, never from account numbers in code.

## Closing checklists

**Every month:** documents complete and numbered; bank and cash reconciled to zero difference; VAT ledgers equal the ledger;
payroll posted and equal to declarations 1 and 6; depreciation; accruals; customers and suppliers aged; cash balance not
negative; owner accounts explained; foreign suppliers checked for withholding tax.

**Year end:** all months closed; inventory; balances confirmed; receivables and payables reviewed (3 and 5 years); leave and
provisions accrued; currency balances; cut-off of income and expenses; unpaid fees of individuals at 31 December listed;
private use of assets measured; tax asset plan updated; loss register updated.

## Year-end workflow of a firm

Each check has an outcome: block, warn or ask. Tolerance for sums is 1 cent unless stated.

| #   | Step                 | When                       | Check                                                                                                          |
| --- | -------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1   | Classify the entity  | October Y                  | category from the last three year ends; audit test; `audit_required` creates an "appoint auditor" job          |
| 2   | Review advances      | by 15 November Y           | running result × 10% against declared instalments; over 25% creates a form 1020 job                            |
| 3   | Ask the client       | December Y                 | request list below sent; reminders until complete                                                              |
| 4   | Inventory            | 31 December Y              | skip only when net sales ≤ €130 000; signed lists stored                                                       |
| 5   | Close the ledger     | January to March           | debit = credit; opening = last closing; bank = statement; VAT accounts = returns; no negative cash (block)     |
| 6   | Decide "no activity" | January to March           | four conditions of § 1, т. 30, answered by a person; first inactive year: declaration; later years: nothing    |
| 7   | Statements           | February to April          | assets = equity + liabilities; result in P&L = result in equity; previous year = published; preparer qualified |
| 8   | Tax adjustments      | March to May               | every tagged expense mapped; temporary register rolls forward: opening + new − reversed = closing              |
| 9   | Losses               | with 8                     | used ≤ open per year of origin; order of origin; 70% cap from tax year 2027                                    |
| 10  | Expense tax          | with 8                     | base from tags; vehicle method chosen; Part IX answered                                                        |
| 11  | ГОД                  | before 12                  | figures = statements (thousands, rounding ±1); incoming number stored                                          |
| 12  | Return 1010          | by 30 June                 | needs ГОД number or "no ГОД"; row 1 − row 2 = result; row 18 = NRA account; client approval recorded           |
| 13  | Pay                  | by 30 June                 | row 19.1 + Part VIII + interest under чл. 89; proof of payment                                                 |
| 14  | Adopt the statements | by 30 June (ТЗ) `[verify]` | decision minuted, dated after the statements                                                                   |
| 15  | Dividend             | at the decision            | checks above; form 4001 job                                                                                    |
| 16  | Publish              | by 30 September            | notarised power of attorney valid; personal data removed; status "published" read back                         |
| 17  | Last correction      | by 30 September            | one new return only                                                                                            |
| 18  | Form 1020 for Y+1    | 1 March to 15 April Y+1    | category from net sales of Y−1                                                                                 |

**Minimum from the client:** bank statements to 31 December; inventory lists; contracts signed or ended; loans with owners and
related parties and their terms; unpaid salaries and fees; court cases and guarantees; vehicles and who uses them privately;
gifts, events and donations; foreign suppliers and proof of their tax residence; changes of owner or manager; the decision on
profit; confirmation of related parties.

## Closing a company

After deletion from the register, the return for the last period and the tax are due **within 30 days** (ЗКПО чл. 162, 163). When
deletion falls before the term of the previous year's return, that return moves to the same term (чл. 162, ал. 5). The
steps are in the skill `bg-registrations-and-local-taxes`.

## Periodic obligations (for the rule pack)

Due = N months after the period, day D (`last` = last day). `Y−1` as period means the row is dated from the end of the year before.
Fines marked "2027" are the text in force from 1 January 2027, so they apply to a return for 2026 missed in 2027; earlier
amounts are `[verify]`.

| key                                | Who                                                        | Period                  | Due             | Article                                  | Penalty                                                                                                                           | State                       |
| ---------------------------------- | ---------------------------------------------------------- | ----------------------- | --------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| annual_corporate_return            | company, ЮЛНЦ with trade                                   | year                    | 6, 30           | ЗКПО чл. 92, ал. 2                       | €500–3 000, repeat €1 000–6 000 (чл. 261, 2027); manager €200–1 000, repeat €400–2 000 (чл. 264)                                  | confirmed                   |
| annual_corporate_tax_payment       | same                                                       | year                    | 6, 30           | ЗКПО чл. 93                              | interest                                                                                                                          | confirmed                   |
| expense_tax_annual                 | company with such expenses; also ЕТ in the personal return | year                    | 6, 30           | ЗКПО чл. 217                             | interest; чл. 261 for the return                                                                                                  | confirmed                   |
| annual_activity_report_nsi         | company, ЮЛНЦ, ЕТ, with activity                           | year                    | 6, 30           | ЗКПО чл. 92, ал. 3; ЗСт чл. 20           | €500–2 000, repeat €1 500–5 000 (чл. 276, 2027); ЕТ: up to €500 (ЗДДФЛ чл. 83, 2027); ЗСт чл. 52: 200–2 000 лв (€102.26–1 022.58) | confirmed                   |
| consolidated_activity_report_nsi   | parent companies                                           | year                    | 9, 30           | NSI page for 2025                        | ЗСт чл. 52                                                                                                                        | confirmed for 2025          |
| corporate_advance_declaration      | liable for advances                                        | year Y−1                | 4, 15           | ЗКПО чл. 87а, ал. 1                      | чл. 261                                                                                                                           | confirmed                   |
| corporate_advance_change           | optional                                                   | year Y−1                | 11, 15          | ЗКПО чл. 88, ал. 1                       | none; interest under чл. 89                                                                                                       | confirmed                   |
| corporate_advance_monthly_q1       | net sales Y−2 > €1 533 875.64                              | months 1–3              | all on 15 April | ЗКПО чл. 90                              | interest                                                                                                                          | confirmed                   |
| corporate_advance_monthly          | same                                                       | months 4–11             | 0, 15           | ЗКПО чл. 90                              | interest                                                                                                                          | confirmed                   |
| corporate_advance_monthly_december | same                                                       | month 12                | 0, 1            | ЗКПО чл. 90                              | interest                                                                                                                          | confirmed                   |
| corporate_advance_quarterly        | net sales Y−2 above €153 387.56 up to €1 533 875.64        | Q1, Q2                  | 1, 15           | ЗКПО чл. 90                              | interest                                                                                                                          | confirmed                   |
| corporate_advance_quarterly_q3     | same                                                       | Q3                      | 3, 1            | ЗКПО чл. 90                              | interest                                                                                                                          | confirmed                   |
| withholding_tax_declaration        | payer of dividends or foreign income                       | quarter                 | 1, last         | ЗКПО чл. 201, ал. 1; ЗДДФЛ чл. 55        | чл. 261; ЗДДФЛ чл. 80: up to €500, not withheld or paid: up to €1 000 (чл. 81; both 2027)                                         | confirmed                   |
| dividend_tax_payment               | company distributing profit                                | quarter of the decision | 1, last         | ЗДДФЛ чл. 65, ал. 2; ЗКПО чл. 202, ал. 1 | interest                                                                                                                          | confirmed                   |
| financial_statements_publication   | traders except ЕТ without audit; ЮЛНЦ; others              | year                    | 9, 30           | ЗСч чл. 38, ал. 1                        | person €100–1 500; enterprise 0.1–0.5% of net sales, at least €100; repeat double (чл. 74)                                        | confirmed                   |
| no_activity_declaration            | first inactive year only; **not ЕТ**                       | year, once              | 6, 30           | ЗСч чл. 38, ал. 9, т. 2                  | €200–1 000 and €300–2 000 (чл. 77) `[verify that чл. 77 applies]`                                                                 | confirmed, fine `[verify]`  |
| inventory_annual                   | net sales > €130 000                                       | year                    | 0, 31           | ЗСч чл. 28                               | чл. 77                                                                                                                            | date is practice `[verify]` |
| corporate_return_correction        | optional, once                                             | year                    | 9, 30           | ЗКПО чл. 75, ал. 3                       | none                                                                                                                              | confirmed                   |

Other ЗСч fines (ДВ бр. 113/2026): no statements €500–3 000 for the person and €2 000–5 000 for the enterprise (чл. 72); no audit
€250–2 550 and €1 000–5 100 (чл. 75); unqualified preparer €500–3 000 and €2 000–5 000 (чл. 70, 71). Hidden profit distribution:
20% of the sum (ЗКПО чл. 267). A wrong or missing annex: €100–1 000 (чл. 262, 2027).

The pack format needs three additions for these rows: due in the same month (`monthsAfterPeriod: 0`), a list of months like the
existing `quarters`, and conditions on the entity (net sales of Y−2, audit, first inactive year).

## What the product has today

| Has                                                                                                                                              | Where                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Deadline rows `annual_corporate_return`, `financial_statements_publication`, `no_activity_declaration` (all `verify: true`, fines empty)         | tax-engine `rulepacks/BG/2026/deadlines.yaml`                          |
| Company tax as a working paper, instalments, expense tax, withholding tax, size category and audit test (TX13); stateless                        | tax-engine `rulepacks/BG/2026/corporate*.yaml`, `rules/corporate`      |
| Tax years per company: figures, registers of assets, losses and temporary differences carried on, closes with their paper (`firm.corporate_tax`) | accounting-service `corporate`; screens in the client's Accounting tab |
| Deadline records, jobs, checklists, templates, recurring work, penalty-risk sort                                                                 | work-service (generation behind `firm.deadline_generation`)            |
| `sizeClass` with its date, entered by a person; entity kind; VAT flag; year end                                                                  | practice-service entity                                                |
| Powers of attorney and КЕП registers                                                                                                             | practice-service                                                       |
| Double-entry books with tags for the return, the figures of a year, both depreciation plans, month and year checklists (TX24)                    | accounting-service (`firm.bookkeeping`)                                |

## What is missing

1. Entity facts for conditions: date of founding, first inactive year, audit duty. Net sales, assets and staff of the accounting
   profile are proposed in the checks of instalments and size; the other facts are typed each time.
2. Registers per client of related-party loans and dividend decisions. The withholding check stores nothing.
3. Files or forms for 1010 and 1020, the ГОД and the publication package; today the firm files outside the product. The amounts of form
   4001 are shown to copy.
4. From the books only income and expenses reach the tax year, on request; assets and marked expenses (fines, representative expenses)
   are named there and entered by a person.

## To verify before a rule ships

- Row numbers of form 1010 for 2025 and 2026; the fines of ЗКПО before 2027; the 700 лв asset threshold before 2027.
- Whether the new audit limits apply to statements for 2026; entry into force of ДВ бр. 113/2026.
- Term for adopting the statements under ТЗ.
- Fine for a missing no-activity declaration.

## Sources

All read on 2026-12-27.

- ЗКПО: <https://lex.bg/laws/ldoc/2135540562> · ЗСч: <https://lex.bg/laws/ldoc/2136697598> · ЗДДФЛ:
  <https://lex.bg/laws/ldoc/2135538631> · ДОПК: <https://lex.bg/laws/ldoc/2135514513> · Търговски закон:
  <https://lex.bg/laws/ldoc/-14917630> (consolidated texts).
- Forms 1010 to 1012 with instructions, ДВ бр. 16/2025: <https://dv.parliament.bg/DVPics/2025/16_25/1063.pdf> and the order
  <https://dv.parliament.bg/DVWeb/showMaterialDV.jsp?idMat=233125>
- NRA handbook on ЗКПО, 2026, as reprinted (secondary copy of an NRA text): forms and terms
  <https://kik-info.com/danatsi/naruchnik-zkpo/v/2026/FISH-I.4.php>, advances
  <https://kik-info.com/danatsi/naruchnik-zkpo/v/2026/FISH-II.VIII.2.php>, losses
  <https://kik-info.com/danatsi/naruchnik-zkpo/v/2026/FISH-II.VI.1.php>, social expenses
  <https://kik-info.com/danatsi/naruchnik-zkpo/v/2026/FISH-VII.II.3.php>, withholding tax
  <https://kik-info.com/danatsi/naruchnik-zkpo/v/2026/FISH-VI.3.php>. nra.bg itself answered with a robot check.
- ЗТРРЮЛНЦ <https://kik-info.com/normativna-baza/zakoni/zrtr/>, Наредба № 1 of 2007
  <https://kik-info.com/normativna-baza/naredbi/n-1ztrulnc/>, Закон за статистиката
  <https://kik-info.com/normativna-baza/zakoni/0X2134668297/> (secondary copies).
- NSI annual reports for 2025:
  <https://www.nsi.bg/pages/godishna-otchetnost-za-deinostta-na-predpriyatiyata-2025-850>,
  <https://www.nsi.bg/pages/godishen-otchet-za-deinostta-na-nefinansovite-predpriyatiya-sastavyashti-balans-prez-2025-godina-856>
  and <https://kik-info.com/novini/nap/Godishna-otchetna-deynost-na-predpriyatiyata-2025.15164.php>
- Changes in form 1010 for 2025 (secondary; the site showed a defacement banner that day, so use only as a hint):
  <https://trudipravo.bg/izbrani-statii/izbrani-statii-ot-epi-schetovodstvo-i-danatsi/popalvane-i-podavane-na-godishnata-danachna-deklaratsiya-po-chl-92-zkpo-za-2025-g/>

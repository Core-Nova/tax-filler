---
name: bg-tax-overview
description: Orientation on Bulgarian personal income tax (ЗДДФЛ) for anyone working on the tax engine, questionnaire or copy. Read first; it links to the detailed tax-law skills.
---

# Bulgarian personal income tax: overview

**Status of this folder:** engineering reference, not legal advice. Every amount and
row number must be re-verified against the current law, the State Budget Act and the
current-year form on nra.bg before a tax-year rule pack ships. Items marked
`[verify]` were not confirmed against a primary source when written (Nov 2026).

## The law in one page

- Governing act: Закон за данъците върху доходите на физическите лица (ЗДДФЛ).
  Procedure: ДОПК. Social security: КСО and ЗЗО. Local taxes (patent tax): ЗМДТ.
- Administrator: Национална агенция за приходите (НАП / NRA), portal.nra.bg.
- Residents are taxed on worldwide income; non-residents on Bulgarian-source income.
  Resident = permanent address in BG, or more than 183 days in any 12 months, or
  centre of vital interests in BG.
- The tax year is the calendar year.
- Flat 10% on the total annual tax base. 15% for sole traders (ЕТ). Final taxes
  (dividends 5%) are withheld at source and are not part of the annual base. Interest on deposits in EU and EEA banks
  is not taxable (чл. 13, ал. 1, т. 8; the 8% tax was repealed, ДВ 17/2022; act read on lex.bg, 27 December 2026).
- **Currency:** tax year 2025 is declared in BGN. Bulgaria adopted the euro on
  1 Jan 2026, so tax year 2026 onward is declared in EUR. Fixed rate 1 EUR =
  1.95583 BGN. Currency belongs to the tax year, never to the user or the app. The tax of a 2025 return is paid only in euro,
  whatever the day of filing.

## Who must file the annual return (Art. 50)

Must file: anyone with income not fully taxed at source by an employer — civil
contracts, freelance work, rent, sale of property or shares, foreign income,
sole-trader income — and anyone who holds shares or real estate abroad or received
or gave loans above the reporting thresholds (чл. 50, ал. 1, т. 4 and 5: more than 10 000 лв / EUR 5 112.92 not repaid of the year's
loans, or balances above 40 000 лв / EUR 20 451.68; bank loans received do not count). The last two are due whatever the
other income, also of an employee.

Need not file: a person with only employment income where the employer did the
annual reconciliation by 31 January and nothing is owed. They **may** file to claim
a relief the employer did not apply. This "optional filer who is owed money" is
the closest Bulgarian equivalent to the German refund case.

## Map of the other skills

| Topic                                                                                                                        | Skill                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Income categories, expense percentages, rates                                                                                | `bg-income-types-and-rates`                                                           |
| Form 2001 and each appendix                                                                                                  | `bg-form-2001-and-appendices`                                                         |
| Paper and PDF documents users hold                                                                                           | `bg-source-documents`                                                                 |
| Reliefs and what proves them                                                                                                 | `bg-reliefs-and-deductions`                                                           |
| Dates, discount, penalties                                                                                                   | `bg-deadlines-and-penalties`                                                          |
| Who files and pays what and when, per person profile (once, monthly, quarterly, yearly), with the numbers for 2025 to 2027   | `bg-filing-obligations-by-person` ([SKILL](../filing-obligations-by-person/SKILL.md)) |
| How a return reaches the NRA                                                                                                 | `bg-nra-filing-channels`                                                              |
| Contributions for the self-insured                                                                                           | `bg-social-security-self-insured`                                                     |
| EGN, EIK, IBAN checksums                                                                                                     | `bg-identifiers-and-validation`                                                       |
| What an accounting practice does for clients (VAT, payroll, ГФО, corporate tax, NSI, Intrastat), its calendar and firm roles | `bg-accountant-workflows` ([SKILL](../accountant-workflows/SKILL.md))                 |
| Accounting programs, bank statement formats (MT940, camt.053) and SAF-T for the NRA from 2026                                | `bg-bookkeeping-bridges` ([SKILL](../bookkeeping-bridges/SKILL.md))                   |

## Rules for anyone encoding tax logic

1. One rule pack per tax year, immutable once the campaign opens. A legal change
   mid-campaign is a new pack version with an effective date.
2. Every rule cites its article (`ЗДДФЛ чл. 29, ал. 1, т. 3`) in code and in the
   explanation shown to the user.
3. Money is decimal, rounded to 2 places only where the form says so.
4. When the law is ambiguous, the product asks the user or routes to an accountant.
   It never guesses silently.

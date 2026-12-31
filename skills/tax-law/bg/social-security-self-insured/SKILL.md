---
name: bg-social-security-self-insured
description: Social and health contributions for Bulgarian self-insured persons (самоосигуряващи се) and how they interact with the annual tax return. Use when building freelancer flows, the annual equalisation table, or Declaration 6.
---

# Social security for the self-insured

Applies to freelancers, liberal professions, sole traders, company owners working
in their company, and farmers. People on civil contracts who are insured
elsewhere are **not** self-insured; their payer withholds contributions.

## Mechanics

- During the year the person pays monthly advance contributions on a chosen
  income between the minimum and maximum insurable income, by the 25th of the
  following month, and files Declaration 1.
- After the year they compute the **final insurable income** from actual taxable
  income and pay the difference. This annual equalisation is a table inside the
  freelance-income appendix of form 2001, and Declaration 6 reports the amounts,
  due by 30 April (30 June for ЕТ and farmers taxed as ЕТ): КСО чл. 6, ал. 9. Registered farmers and tobacco growers
  owe no final contributions on unprocessed produce (ал. 10).
- Contributions paid for the year are deducted from the tax base.

## Parameters (per period — keep in the rule pack, not in code)

| Parameter                                                 | Value                                                 | Source status                                                |
| --------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| Minimum insurable income, self-insured, 1 Jan–31 Jul 2026 | €550.66 / month                                       | ЗБДОО 2026 чл. 9 (ДВ 68/2026)                                |
| Same, from 1 Aug 2026                                     | €620.20 / month                                       | ЗБДОО 2026 чл. 9 (ДВ 68/2026)                                |
| Maximum insurable income, 1 Jan–31 Jul 2026               | €2 111.64 / month                                     | ЗБДОО 2026 чл. 9 (ДВ 68/2026)                                |
| Same, from 1 Aug 2026                                     | €2 300 / month                                        | ЗБДОО 2026 чл. 9 (ДВ 68/2026)                                |
| Minimum and maximum, 2027                                 | €660 and €2 400 / month                               | ЗБДОО 2027 чл. 9 (ДВ 115/2026)                               |
| Minimum wage 2026; 2027                                   | €620.20; €660                                         | secondary source (kik-info.com); decrees not read `[verify]` |
| Pension fund                                              | 19.8% (born before 1960) or 14.8% + 5% universal fund | КСО чл. 6, ал. 1 and 3; чл. 157                              |
| Health insurance                                          | 8%                                                    | ЗБНЗОК чл. 2, 2026 (ДВ 68/2026) and 2027 (ДВ 115/2026)       |
| Optional sickness and maternity                           | 3.5%                                                  | КСО чл. 6, ал. 1, т. 5                                       |

The acts were read on lex.bg and the Gazette issues on kik-info.com, 27 December 2026. 2025, the uninsured, registration
(ОКд-5) and the once-a-year Declaration 1: `bg-filing-obligations-by-person`
([SKILL](../filing-obligations-by-person/SKILL.md)).

Note the mid-year change in 2026: parameters are keyed by **date range**, not by
year. The equalisation must apply each month's own minimum and maximum.

## Annual equalisation, in words

1. Take annual taxable income from self-insured activity (after statutory expenses; not the unprocessed produce of a
   registered farmer, codes 301 and 3011, and no subsidies).
2. Divide it by the months of activity and hold **each month** between its own minimum and maximum (КСО чл. 6, ал. 9), then add the
   months up. Limiting the year by the sums of the minima and maxima is wrong when they change during the year.
3. Income insured elsewhere counts first: the total of a month may not exceed that month's maximum (ал. 11). This needs the
   insurable income of the employment per month, as in the employer's declaration 1, not the taxable income of the certificate
   (column 3 of Table 1 of form 2004, read only in a secondary source: `[verify]`). The person gives it by month (F8, F8A, F8B, F8C1
   to F8C12): what is left of a month's maximum is never below zero, and employment in other months changes nothing. Without it the
   product computes an estimate and says so. Whether the minimum applies in a month that also has employment is `[verify]`:
   the product applies it, up to what is left of the maximum, and warns when that decides the result.
4. Apply the rates of the chosen insurance: pension and health; also 3.5% sickness and maternity by choice (чл. 4, ал. 4); health
   alone for a pensioner who did not choose pension insurance (чл. 4, ал. 6). Less the advance contributions, that is what is still due.
5. Deduct all contributions for the year from the tax base, then compute tax.

Steps 3–5 are circular with the tax computation only in appearance; the form
instructions fix the order. Follow them exactly and test against worked NRA examples.

## Product notes

- Freelancers are the segment Effortless Tax already serves monthly. Our wedge is
  the annual return with documents and equalisation done right; monthly
  declarations are a later release.
- Ask early: "Were you insured as an employee elsewhere during the year?" It
  changes the cap in step 3 and whether payers withheld contributions.
- A self-insured person who declared it to the payers gets no сметка за изплатени суми and no
  certificate under чл. 45, ал. 5 for business income (the forms' notes; чл. 45, ал. 6, read on lex.bg).
  The product then expects no payer document: the person types the income per code
  (`own_business_income`, DX16) and the contributions come from the chosen monthly insurable income
  (F3A, F6A, F6, F7, F7A; F8 and its follow-ups with employment) and the yearly equalisation, never from the entries, so nothing is counted twice.
- The equalisation is the most error-prone part of a freelancer's return. It
  deserves its own review screen showing the table row by row.

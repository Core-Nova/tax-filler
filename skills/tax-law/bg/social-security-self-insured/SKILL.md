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
  due by 30 April.
- Contributions paid for the year are deducted from the tax base.

## Parameters (per period — keep in the rule pack, not in code)

| Parameter | Value | Source status |
| --- | --- | --- |
| Minimum insurable income, self-insured, 1 Jan–31 Jul 2026 | €550.66 / month | secondary sources |
| Same, from 1 Aug 2026 | €620.20 / month | secondary sources |
| Maximum insurable income, 1 Jan–31 Jul 2026 | €2 111.64 / month | secondary sources |
| Same, from 1 Aug 2026 | €2 300 / month | secondary sources, official text not seen `[verify]` |
| Minimum wage 2026 | €620.20 | secondary sources |
| Pension fund | 19.8% (born before 1960) or 14.8% + 5% universal fund | `[verify]` |
| Health insurance | 8% | `[verify]` |
| Optional sickness and maternity | 3.5% | `[verify]` |

Note the mid-year change in 2026: parameters are keyed by **date range**, not by
year. The equalisation must apply each month's own minimum and maximum.

## Annual equalisation, in words

1. Take annual taxable income from self-insured activity (after statutory expenses).
2. Subtract income on which advance contributions were already paid.
3. Cap the result so that total insurable income, including employment income
   insured elsewhere, does not exceed the sum of monthly maxima for months worked.
4. Apply the pension and health rates to the capped remainder: that is the
   contribution still due.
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
  certificate under чл. 45, ал. 5 for business income (the forms' notes; чл. 45, ал. 6 `[verify]`).
  The product then expects no payer document: the person types the income per code
  (`own_business_income`, DX16) and the contributions come from the chosen monthly insurable income
  (F6, F7) and the yearly equalisation, never from the entries, so nothing is counted twice.
- The equalisation is the most error-prone part of a freelancer's return. It
  deserves its own review screen showing the table row by row.

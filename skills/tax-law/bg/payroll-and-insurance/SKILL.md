---
name: bg-payroll-and-insurance
description: Bulgarian payroll and social security for employers and the firms that serve them - gross to net with contribution rates, floors and caps for 2026 and 2027, employment and civil contracts, the employment register (ЕТЗ), leave and sick pay, declarations 1, 3, 5 and 6 field by field with their checks and corrections, annual duties under ЗДДФЛ, payment orders, payroll source documents and a month-by-month workflow. Use when building payroll calculation, declaration files, payroll document types, deadline rules or checks for the firm's payroll service.
---

# Payroll and insurance (employer side)

**Status:** engineering reference, not legal advice. Written on 27 December 2026. Unmarked facts were read in the text of
the act (consolidated text, or the Държавен вестник issue) or in the NRA handbook for 2026; section 9 says which.
`[verify]` marks what was not confirmed in a primary source. `(2nd)` marks a fact read only in a secondary source.

**Two gaps to know first.**

1. **nra.bg could not be read**: it answers automated requests with a bot check, which was not bypassed. Everything that
   only NRA publishes (file layouts, specimen forms, software versions) is therefore unconfirmed here.
2. **The electronic layout of the declaration files was not found** (file names, field order, lengths, separators,
   encoding). It is set by an order of the NRA executive director (Наредба № Н-13, чл. 8, ал. 5). The tables in section 4
   give the content of each field, which is law; they are not a file format. Do not write an exporter from them alone.

The self-insured person is covered by `bg-social-security-self-insured`; the employee's annual return by
`bg-form-2001-and-appendices`; the annual certificates box by box by `bg-source-documents`; identifiers by
`bg-identifiers-and-validation`.

Abbreviations: КСО (Social Insurance Code), ЗЗО (Health Insurance Act), КТ (Labour Code), ЗДДФЛ (Personal Income Tax
Act), Н-13 (Наредба № Н-13 от 17.12.2019 г.), НВРЗ (ordinance on the employment register), НСОРЗ (ordinance on the
structure of pay), НПОПДОО (ordinance on cash benefits), ЗБДОО (social security budget act), ДОО (state social
security), УПФ and ППФ (universal and occupational pension funds), УчПФ (teachers' fund), ТЗПБ (accident fund), ЗО
(health insurance), ГВРС (wage guarantee fund), МОД (minimum insurable income by activity and profession), ДТВ
(seniority supplement), ЕТЗ (electronic employment record), ДУК (management contract).

## 1. From gross to net

### 1.1 Parameters

All amounts in EUR. **2026 has two halves**: ЗБДОО 2026 (ДВ бр. 68 от 28.07.2026) changed the figures from 1 August.
Key every lookup by the month the work was done, never by the year alone.

| Parameter                                         | 1 Jan to 31 Jul 2026 | 1 Aug to 31 Dec 2026 | From 1 Jan 2027 | Basis                                                             |
| ------------------------------------------------- | -------------------- | -------------------- | --------------- | ----------------------------------------------------------------- |
| Maximum monthly insurable income                  | 2 111.64             | 2 300.00             | 2 400.00        | КСО чл. 6, ал. 2, т. 1; ЗБДОО 2026 чл. 9; ЗБДОО 2027 чл. 9        |
| Minimum monthly insurable income, self-insured    | 550.66               | 620.20               | 660.00          | same; also the base for health insurance in 1.6                   |
| Minimum monthly wage                              | 620.20               | 620.20               | 660.00          | ПМС № 243/13.11.2025 (2nd); ПМС № 235/29.10.2026, ДВ бр. 100/2026 |
| Minimum hourly wage                               | 3.74                 | 3.74                 | 3.98            | ПМС № 243/13.11.2025 (2nd); ПМС № 235/29.10.2026                  |
| МОД table                                         | annex 1              | annex 1А             | annex 1         | ЗБДОО of the year                                                 |
| ТЗПБ table                                        | annex 2              | annex 2А             | annex 2         | ЗБДОО of the year                                                 |
| ГВРС contribution                                 | 0                    | 0                    | 0               | ЗБДОО чл. 15                                                      |
| Child care benefit to age 2, per month            | 398.81               | 398.81               | 450.00          | ЗБДОО                                                             |
| Unemployment benefit per day, minimum and maximum | 9.21 / 54.78         | 9.21 / 54.78         | 13.00 / 60.76   | ЗБДОО                                                             |
| Food vouchers free of tax, per month              | 102.26               | 102.26               | see 1.5         | ЗДДФЛ чл. 24, ал. 2                                               |
| Income tax on employment                          | 10 %                 | 10 %                 | 10 %            | ЗДДФЛ чл. 42, ал. 4 (1 % for seafarers)                           |

The 2027 figures are enacted: ЗБДОО 2027 is in ДВ бр. 115 от 22.12.2026.

### 1.2 Contribution rates (percent of insurable income)

Employees under чл. 4, ал. 1, т. 1 КСО (employment contracts) and т. 7 (managers, ДУК). Same in 2026 and 2027.
Basis: КСО чл. 6, ал. 1, 3, 6, 7 and чл. 157; ЗЗО чл. 40, ал. 1, т. 1.

| Fund                       | Total      | Employer   | Employee | Note                                                          |
| -------------------------- | ---------- | ---------- | -------- | ------------------------------------------------------------- |
| Pensions, born before 1960 | 19.8       | 11.02      | 8.78     | III labour category                                           |
| Pensions, born after 1959  | 14.8       | 8.22       | 6.58     | III labour category                                           |
| Pensions, I or II category | +3         | +3         | 0        | employer 14.02 (before 1960) or 11.22 (after 1959)            |
| УПФ, born after 1959       | 5          | 2.8        | 2.2      | paid into fund Pensions if the person chose that (КСО чл. 4б) |
| ППФ, I category            | 12         | 12         | 0        | paid into fund Pensions if the person chose that (КСО чл. 4в) |
| ППФ, II category           | 7          | 7          | 0        | same                                                          |
| Sickness and maternity     | 3.5        | 2.1        | 1.4      | 60:40                                                         |
| Unemployment               | 1          | 0.6        | 0.4      | 60:40                                                         |
| ТЗПБ                       | 0.4 to 1.1 | 0.4 to 1.1 | 0        | by economic activity, see 1.4                                 |
| УчПФ (teachers)            | 4.3        | 4.3        | 0        | only teaching service                                         |
| Health                     | 8          | 4.8        | 3.2      | 60:40; the 8 % is set yearly by the health fund budget act    |
| ГВРС                       | 0          | 0          | 0        | field stays empty in declaration 1                            |

"Before 1960" means born before 1 January 1960; "after 1959" means born after 31 December 1959.

Totals, III category, without ТЗПБ:

| Group            | ДОО without ТЗПБ, employer / employee | УПФ employer / employee | Health employer / employee | Employer total | Employee total |
| ---------------- | ------------------------------------- | ----------------------- | -------------------------- | -------------- | -------------- |
| Born before 1960 | 13.72 / 10.58                         | 0 / 0                   | 4.8 / 3.2                  | 18.52          | 13.78          |
| Born after 1959  | 10.92 / 8.38                          | 2.8 / 2.2               | 4.8 / 3.2                  | 18.52          | 13.78          |

For I or II category add 3 to the employer's ДОО rate (13.92 or 16.72), and the ППФ rate.

**Civil servants and the judiciary** (КСО чл. 6, ал. 5а; declaration codes 05 and 24): until 31 July 2026 the budget paid
everything. From 1 August to 31 December 2026 the person pays a part: sickness and maternity 2.8 / 0.7, unemployment
0.8 / 0.2, pensions 15.8 / 4 (before 1960) or 11.8 / 3 (after 1959), УПФ 4 / 1. From 1 January 2027 the split is that of the
table above. Between August and December 2026 the health contribution of these persons is split 80:20 (6.4 / 1.6), also on
employer sick pay (ЗБДОО 2026, final provisions § 20).

**Rules that are easy to miss**

- The employer's share may never be deducted from the employee (КСО чл. 6, ал. 13).
- No employee share is withheld from an advance payment (КСО чл. 7, ал. 11).
- Social expenses given to staff in cash or in kind, regularly, are insurable income (КСО чл. 6, ал. 12) and go into field
  21 of declaration 1.
- Pay for past work is spread over the days worked in the months it refers to (КСО чл. 6, ал. 2), so each past month gets
  a corrected declaration with that month's floor and cap.
- Several grounds in one month are added up to one cap, in the order of КСО чл. 6, ал. 11: employment and similar grounds in
  the order of чл. 4, then insurable compensation, then self-insured income, then civil contracts.

### 1.3 Floor: minimum insurable income (МОД)

МОД still exists (КСО чл. 6, ал. 2, т. 3 and ал. 3). It is a table with 86 numbered rows (activities by КИД-2025) and 9 columns
(profession groups of НКПД 2011). Someone with no МОД in the table has the minimum wage as the floor.

Most rows share one set of values:

| Column (group) | Profession group                                   | Jan to Jul 2026 | Aug to Dec 2026 | 2027   |
| -------------- | -------------------------------------------------- | --------------- | --------------- | ------ |
| 1              | Managers                                           | 550.66          | 936.00          | 996.00 |
| 2              | Specialists                                        | 550.66          | 826.00          | 879.00 |
| 3              | Technicians and associate specialists              | 550.66          | 771.00          | 820.00 |
| 4              | Administrative support staff                       | 550.66          | 716.00          | 762.00 |
| 5              | Services, trade and security staff                 | 550.66          | 620.20          | 660.00 |
| 6              | Skilled agricultural, forestry and fishery workers | 550.66          | 620.20          | 660.00 |
| 7              | Skilled workers and craftsmen                      | 550.66          | 661.00          | 703.00 |
| 8              | Machine operators and assemblers                   | 550.66          | 661.00          | 703.00 |
| 9              | Elementary occupations                             | 550.66          | 620.20          | 660.00 |

Rows that differ (columns 1 and 2 only; other columns as above):

| Row | КИД-2025                                        | Jan to Jul 2026   | Aug to Dec 2026     | 2027                |
| --- | ----------------------------------------------- | ----------------- | ------------------- | ------------------- |
| 13  | 10.1 without 10.12; 10.2                        | 759.78            | 1 292.00            | 1 375.00            |
| 14  | 10.12                                           | 626.84            | 1 066.00            | 1 134.00            |
| 18  | 10.6                                            | 637.58            | 1 084.00            | 1 153.00            |
| 20  | 10.81 and 10.82                                 | 584.41            | 993.00              | 1 057.00            |
| 21  | 10.9                                            | 573.67            | 975.00              | 1 037.00            |
| 33  | 19                                              | 901.41; 2: 669.79 | 1 532.00; 2: 1 005  | 1 630.00; 2: 1 069  |
| 50  | 35.2; 35.4; 49.5                                | 747.00            | 1 270.00            | 1 351.00            |
| 58  | 46 without 46.46; 47 without 47.73, 47.74; 95.3 | 664.17            | 1 129.00            | 1 201.00            |
| 61  | 55; 56                                          | 647.30; 2: 557.31 | 1 100.00; 2: 836.00 | 1 170.00; 2: 890.00 |
| 65  | 51                                              | 614.06; 2: 563.95 | 1 044.00; 2: 846.00 | 1 111.00; 2: 900.00 |
| 69  | 64; 65; 66                                      | 812.44            | 1 381.00            | 1 469.00            |
| 76  | 86.1                                            | 683.09            | 1 161.00            | 1 235.00            |

Special rows with fewer columns: 81 (93.12, professional footballers only), 84 and 85 (86.1, heads of clinics; nurses and
similar staff), 86 (94.91, religious organisations). Values for August 2026 and for 2027: 81: 771 and 820; 84: 959 and 1 020;
85 (groups 1 to 3): 936, 826, 771 and 996, 879, 820; 86: 826 and 879. Load the whole annex into the pack: field 12.3 of declaration 1 is the
**row number**, so the common rows cannot be merged there.

Rules (notes to the annex):

1. Part-time work or an incomplete month: proportional to the statutory hours or to the working days of the month.
2. Specialised enterprises and cooperatives of people with disabilities: 50 % of the value.
3. The employer's main activity is the one with the most staff under employment contracts, not counting staff who serve
   all activities; on a tie the employer chooses.
4. Not applied to municipal councillors, budget enterprises and the elected bodies of a condominium.

**The floor is prorated; the cap is not.** A person who worked 12 of 22 days still has the full monthly cap (NRA handbook,
fiche I.I.8.2).

### 1.4 ТЗПБ rate by activity (two-digit КИД-2025)

| Rate | January to July 2026                                                                | August to December 2026                                                                | 2027                                                                                   |
| ---- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1.1  | 02 05 07 08 09 12 13 16 17 20 22 23 24 25 30 31 33 37 38 39 41 42 43 49 50 52 68 77 | 02 05 07 08 09 12 13 16 17 19 20 22 23 24 25 30 31 33 37 38 39 41 42 43 49 50 52 68 77 | 02 05 07 08 09 13 16 17 19 20 22 23 24 25 28 30 31 33 37 38 39 41 42 43 49 50 52 68 77 |
| 0.9  | 01 19 21 28 35 36 81                                                                | 01 10 21 28 35 36 81                                                                   | 01 03 10 12 21 35 36 81                                                                |
| 0.7  | 03 06 10 11 27 32 51 53 61 71 80 84 90                                              | 03 06 11 27 32 51 53 61 80 84 90 93                                                    | 11 27 29 32 46 51 53 61 80 84 90 93                                                    |
| 0.5  | 14 15 18 26 29 46 47 55 56 70 72 74 78 79 85 86 87 88 91 92 93 95 99                | 14 15 18 26 29 46 47 55 56 59 70 71 72 74 78 79 82 85 86 87 88 91 92 95                | 14 15 18 26 47 55 56 59 70 71 72 74 78 79 85 86 87 88 91 92 95 96                      |
| 0.4  | 58 59 60 62 63 64 65 66 69 73 75 82 94 96 97 98                                     | 58 60 62 63 64 65 66 69 73 75 94 96 97 98 99                                           | 06 58 60 62 63 64 65 66 69 73 75 82 94 97 98 99                                        |

Each column holds 87 activities. The rate follows the employer's main activity, not the employee's.

**Labour categories I and II.** Whoever is insured in fund Pensions and works in these categories is also insured in an occupational fund
(КСО чл. 127, ал. 2), 12 % or 7 % from the employer (чл. 157, ал. 1, т. 2 and ал. 4): **civil servants too**. The 3 points more for fund
Pensions are written in for them from 2027 (чл. 6, ал. 5а, т. 2, б. "в"); whether they were due in 2026 is not confirmed `[verify]`: the
engine leaves them out and says so (`state_category_points`).

### 1.5 The calculation

```text
gross            = basic pay for days worked + seniority + other pay + paid leave pay
insurable        = min(cap, max(floor_prorated, gross_insurable + employer_sick_pay) + insurable_social_expenses)
employee_share   = round(insurable * doo_ee) + round(insurable * upf_ee) + round(insurable * health_ee)
tax_base         = taxable_gross - employee_share - monthly reliefs (чл. 18, чл. 19 ЗДДФЛ)
tax              = round(tax_base * 10 %)            never below 0
net              = gross + non-taxable amounts due - employee_share - tax - deductions (advance, garnishment)
employer_cost    = gross + employer_sick_pay + employer_share
```

- **Social expenses in money or in kind** given regularly are insurable (КСО чл. 6, ал. 12) **on top of** the minimum: they are not included when
  the minimum insurable income is determined (НЕВДПОВ чл. 2, ал. 5, read 30 December 2026). Minimum 936.00, pay 800.00 and 150.00 social
  expense give 1 086.00, not 950.00.
- **Rounding is law** (чл. 3, ал. 2 of the contributions ordinance adopted by ПМС № 175/2018; NRA fiche IV.I.5): each
  contribution is computed **per person, per kind, separately for employer and employee**, to the second decimal, half up on
  the third digit. Then the rounded amounts are summed. Never round a total computed from a summed base.
- The kinds are: ДОО without ТЗПБ (one percentage, for example 8.38, not fund by fund), ТЗПБ, УчПФ, УПФ, ППФ, health.
- For the monthly tax no rounding rule was found; rounding half up to the cent is assumed `[verify]`. The annual tax of an
  annual return is rounded to a whole euro (ЗДДФЛ чл. 48, ал. 8); whether that also binds the employer's
  reconciliation is `[verify]`.
- Tax is withheld at the **final** payment for the month (чл. 42, ал. 5). If only part payments were made in a month, tax is
  paid on the gross of the part payments (ал. 6), it is not withheld from them but credited later (ал. 7), and none of this
  applies when the whole month is paid by the 25th of the next month (ал. 8).
- **Not taxable** (чл. 24, ал. 2), among others: employer sick pay under чл. 40, ал. 5 КСО, benefits from ДОО, compensation under
  чл. 222, ал. 2 and 3 КТ, food vouchers up to 102.26 a month, travel allowances up to twice the statutory amount.
- **Not insurable**: compensation under чл. 220, 221, 222, ал. 2 to 4, 224 and 225 КТ. **Insurable but not taxable**: employer
  sick pay. Model the two flags separately on each pay item; they are independent.
- From 2027 (ДВ бр. 110/2026, ЗИД на ЗДДФЛ, read on 27 December 2026; the voucher limit is 2nd): children's reliefs of 5 000, 10 000 and 15 000 a year, 12 000 for a child with a
  disability, 5 280 for reduced working capacity (440 a month), and monthly use of the child relief by the employer
  (чл. 22г¹: 416.66, 833.33, 1 250 or 1 000 a month, up to the monthly base, on a written declaration that the other parent does not
  use it in advance and that no other employer applies it); a new relief under чл. 22ж; food vouchers up to 200 with 7 % final tax on the
  part above 102.26. The engine does not compute the monthly child relief or the voucher tax yet and says so in every month of 2027
  (`notChecked` keys `monthly_child_relief`, `food_voucher_tax`).
  The voucher tax is withheld and paid by the end of the month after the month of receipt (ЗДДФЛ чл. 38, ал. 16, чл. 46, ал. 2, т. 2 and
  чл. 65, ал. 18; deadline `food_voucher_tax_monthly`), and is not due where the expense was taxed under ЗКПО.
- **Reduced working capacity, civil contracts and rent** (ЗДДФЛ чл. 43, ал. 2 and чл. 44, ал. 2): advance tax is due only once the person's income
  of the year less contributions passes the yearly threshold (7 920 лв in 2026, €5 280 in 2027), shown to the payer with the decision of
  ТЕЛК or НЕЛК (ал. 9). The engine does not know the year's income: it computes the tax and warns (`civil.reduced_capacity`).

**Seniority supplement (ДТВ).** A percentage of the basic pay in the individual contract (НСОРЗ чл. 12, ал. 1). The minimum
is 0.6 % for each year (ПМС № 147/29.06.2007 (2nd)); a higher rate may come from a collective agreement or the internal pay
rules. It starts after one full year (ал. 9), changes at intervals of at least one year (ал. 10), is due only for time
actually worked and only on the main employment contract; with part-time contracts, on each contract up to full time
(ал. 8). It is permanent pay (чл. 15), so it enters the leave base and the overtime base.

**Other pay minimums**

| Item             | Minimum                                                                            | Basis             |
| ---------------- | ---------------------------------------------------------------------------------- | ----------------- |
| Night hour       | 0.15 % of the minimum wage per hour or part: 0.93 in 2026, 0.99 in 2027            | НСОРЗ чл. 8       |
| Night definition | 22:00 to 06:00; up to 7 hours a night, 35 a week                                   | КТ чл. 140        |
| Night to day     | hours multiplied by day length / night length (8/7 for an 8-hour day)              | НСОРЗ чл. 9       |
| Overtime         | +50 % workdays, +75 % rest days, +100 % public holidays, +50 % with averaged hours | КТ чл. 262        |
| Public holiday   | at least double                                                                    | КТ чл. 264        |
| On call          | 0.05 per hour or part, outside the enterprise                                      | НСОРЗ чл. 10      |
| Doctorate        | 7.67 a month ("доктор"), 25.56 ("доктор на науките"), if related to the work       | НСОРЗ чл. 11      |
| Payment          | twice a month unless agreed otherwise                                              | КТ чл. 270, ал. 2 |
| Deductions       | only the closed list, within the ГПК limit                                         | КТ чл. 272        |

### 1.6 Health insurance when there is no pay

| Situation                                                                   | Base                                 | Who pays          | Declaration 1 fields |
| --------------------------------------------------------------------------- | ------------------------------------ | ----------------- | -------------------- |
| Sick leave from day 3, maternity, adoption, child care to 2, father's leave | self-insured minimum, for those days | employer, 4.8 % ¹ | 17, 18               |
| Unpaid leave at the worker's request, not insured elsewhere                 | **half** of the self-insured minimum | worker, 8 %       | 27, 28               |
| Unpaid leave under чл. 167а КТ, or for production needs or a stoppage       | **half** of the self-insured minimum | employer, 8 %     | 27, 28               |

¹ "The part of the contribution the employer or the institution owes" (ЗЗО чл. 40, ал. 1, т. 5). For civil servants and the judiciary that was
the whole 8 % until 31 July 2026 (КСО чл. 6, ал. 5 as then in force named чл. 4, ал. 1, т. 2, 3 and 10; ДВ бр. 68/2026, § 6) and 6.4 % from
1 August to 31 December 2026 (80:20, § 20); from 2027 it is 4.8 % for them too.

Basis: ЗЗО чл. 40, ал. 1, т. 1, б. „б" and т. 5. Full-month amounts: 4.8 % gives 29.77 (August 2026) and 31.68 (2027); 8 % of
half gives 24.81 and 26.40. The act does not say how to prorate a part of a month; dividing by the working days of the
month and multiplying by the days concerned is practice `[verify]`.

### 1.7 Worked examples

Made-up people; November 2026 has 21 working days. All amounts in EUR.

| Line                  | A: ordinary         | B: above the cap | C: older worker | D: below МОД                 |
| --------------------- | ------------------- | ---------------- | --------------- | ---------------------------- |
| Person                | born 1985, 10 years | born 1985        | born 1958       | born 1985, manager, 4 of 8 h |
| Activity (ТЗПБ)       | 62 (0.4)            | 62 (0.4)         | 56 (0.5)        | 47 (0.5)                     |
| Basic pay             | 1 500.00            | 3 000.00         | 620.20          | 500.00                       |
| Seniority             | 90.00 (10 × 0.6 %)  | 0                | 0               | 0                            |
| Gross                 | 1 590.00            | 3 000.00         | 620.20          | 500.00                       |
| Insurable income      | 1 590.00            | **2 300.00**     | 620.20          | **564.50** (1 129 × 4/8)     |
| Employee ДОО          | 133.24              | 192.74           | 65.62 (10.58 %) | 47.31                        |
| Employee УПФ          | 34.98               | 50.60            | 0               | 12.42                        |
| Employee health       | 50.88               | 73.60            | 19.85           | 18.06                        |
| Employee total        | 219.10              | 316.94           | 85.47           | 77.79                        |
| Tax base              | 1 370.90            | 2 683.06         | 534.73          | 422.21                       |
| Tax                   | 137.09              | 268.31           | 53.47           | 42.22                        |
| **Net**               | **1 233.81**        | **2 414.75**     | **481.26**      | **379.99**                   |
| Employer ДОО / ТЗПБ   | 173.63 / 6.36       | 251.16 / 9.20    | 85.09 / 3.10    | 61.64 / 2.82                 |
| Employer УПФ / health | 44.52 / 76.32       | 64.40 / 110.40   | 0 / 29.77       | 15.81 / 27.10                |
| Employer total        | 300.83              | 435.16           | 117.96          | 107.37                       |

Example B in January 2027 (cap 2 400): employee 330.72, tax 266.93, net 2 402.35, employer 454.08.

**E: a month with sick leave.** Person A is ill for 5 working days: 2 paid by the employer, 3 by НОИ; 16 days worked.

```text
basic      1500 * 16/21                 = 1142.86
seniority  1142.86 * 6 %                =   68.57      gross for work = 1211.43
sick pay   1211.43 / 16 * 70 % * 2      =  106.00      not below 70 % of the agreed daily pay
field 21   1211.43 + 106.00             = 1317.43
employee   110.40 + 28.98 + 42.16       =  181.54
tax base   1211.43 - 181.54             = 1029.89      sick pay is not taxable
tax                                     =  102.99
net        1211.43 + 106.00 - 181.54 - 102.99 = 1032.90
field 17   620.20 * 3/21                =   88.60      employer health 4.8 % = 4.25   [verify] proration
employer   143.86 + 5.27 + 36.89 + 63.24 = 249.26, plus 4.25
```

The tax base deducts all employee contributions, those on the sick pay included, as чл. 42, ал. 2 is worded; an NRA opinion on
this point was not read `[verify]`.

**F: civil contract**, 1 000 with 25 % statutory expenses, person born 1985 and not insured elsewhere: base 750 (at least
the minimum wage, so insured). Person: 49.35 (6.58 %) + 16.50 + 24.00 = 89.85. Payer: 61.65 + 21.00 + 36.00 = 118.65. Tax:
(750 − 89.85) × 10 % = 66.02. Paid out: 844.13. **In the fourth quarter** the payer withholds no advance tax unless the person asks for it
in writing (ЗДДФЛ чл. 65, ал. 13): then paid out is 910.15, and 844.13 only on request.

**Official test vector** (NRA fiche IV.I.5, January 2026). X: born after 1959, I category, field 21 = 2 073.47, ТЗПБ 1.1. ДОО
288.63 + 173.76 + 22.81 = 485.20; УПФ 58.06 + 45.62 = 103.68; ППФ 248.82; health 99.53 + 66.35 = 165.88. Y: born before 1960,
III category, field 17 = 424.10, field 21 = 1 647.28, ТЗПБ 1.1. ДОО 226.01 + 174.28 + 18.12 = 418.41; health 20.36 + 79.07 +
52.71 = 152.14. Declaration 6: ДОО 903.61, УПФ 103.68, ППФ 248.82, health 318.02. Make this the first golden case.

## 2. Contracts

### 2.1 The employment register replaced the чл. 62 notification

Until 31 May 2025 the employer sent NRA a notification under чл. 62, ал. 5 КТ (Наредба № 5/2002). **From 1 June 2025**
чл. 62, ал. 3 КТ and НВРЗ (ДВ бр. 65/2024, amended ДВ бр. 45/2025) apply: the employer enters the data in the register of
employment kept by NRA; the entries form the person's ЕТЗ. Civil servants' records follow from 1 June 2026. Do not offer the
old notification for a current event; it matters only when reading old files.

| Event                                                  | Time limit                                                |
| ------------------------------------------------------ | --------------------------------------------------------- |
| Conclusion of a contract                               | 3 days, **and before the person starts work**             |
| Change of the contract                                 | 3 days                                                    |
| Termination                                            | 7 days                                                    |
| Start date, when it was not known at conclusion        | a record with correction code 1, before the person starts |
| Payment of compensation under чл. 222, ал. 2 or 3 КТ   | 7 days                                                    |
| Garnishment notice on termination (чл. 512, ал. 5 ГПК) | 3 days                                                    |
| Change of employer under чл. 123 or 123а КТ            | 10 days                                                   |

After the time limit an entry is possible only after a binding order of the labour inspectorate (чл. 62, ал. 4 КТ). Whether the
limits are calendar or working days was not confirmed `[verify]`. Fine for a missing contract or entry (чл. 414, ал. 3 КТ):
1 500 to 15 000 лв for the employer for each breach, still shown in BGN in the text read `[verify EUR]`.

**ЕТЗ fields** (НВРЗ, annex 1; NRA fiche IV.II.2)

| No. | Field                                 | Values and rules                                                                   |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------- |
| 1   | Kind of relationship                  | 01 employment; 02 civil service; 03 civil service that ended before 1 June 2026    |
| 2   | Correction code                       | 0 new, 1 correction, 2 deletion. Code 1 cannot change fields 1, 3 to 10, 12 and 16 |
| 3   | Kind of document                      | 1 conclusion, 2 change, 3 termination. 2 and 3 only after a 1 exists               |
| 4   | Employer                              | ЕИК                                                                                |
| 5   | Person                                | ЕГН, ЛН or ЛНЧ                                                                     |
| 6   | Identifier code                       | 0 for ЕГН, 2 otherwise                                                             |
| 7–9 | First, middle, last name              |                                                                                    |
| 10  | Contract date                         | ddmmyyyy                                                                           |
| 11  | Act number and date                   | civil servants                                                                     |
| 12  | Basis code                            | see below                                                                          |
| 13  | Rank                                  | civil servants                                                                     |
| 14  | Start of work                         | if unknown, added later with correction code 1                                     |
| 15  | Term                                  | fixed-term contracts                                                               |
| 16  | Date of the additional agreement      | document 2                                                                         |
| 16А | Effective date of the change          | document 2                                                                         |
| 17  | Act number                            |                                                                                    |
| 18  | Basic pay                             | money                                                                              |
| 19  | Post, НКПД                            | 8 digits                                                                           |
| 20  | Post in the administration            | 12 digits                                                                          |
| 21  | Activity, КИД                         | 4 digits, `0000` for auxiliary activity, `8888` when field 1 is 03                 |
| 22  | Place of work, ЕКАТТЕ                 | 5 digits; `00000` for work abroad and similar cases; `99999` remote work           |
| 23  | Working time                          | 1 daily, 2 weekly                                                                  |
| 23А | Hours                                 | 1 to 8 (daily) or 1 to 40 (weekly); 0 on deletion                                  |
| 24  | Agreed annual leave                   | days                                                                               |
| 25  | Leave used in the year of termination | document 3                                                                         |
| 26  | Termination date                      | document 3                                                                         |
| 27  | Termination basis                     | see below                                                                          |
| 28  | Date of payment, чл. 222, ал. 2       |                                                                                    |
| 29  | Date of payment, чл. 222, ал. 3       |                                                                                    |
| 30  | Service recognised                    | yymmdd                                                                             |
| 31  | Time not recognised as service        | yymmdd                                                                             |
| 32  | Civil service length                  |                                                                                    |
| 33  | Garnishment                           | 0 or 1; sent as correction code 1 with all other data repeated                     |

Not filled: document 1: 16, 16А, 17, 25 to 32; document 2: 25 to 32; document 3: 11, 13 to 24.

Field 12, basis: 001 open-ended (чл. 67, ал. 1, т. 1); 002 to 006 fixed term (чл. 68, ал. 1, т. 1 to 5); 008 чл. 107 with 83; 009
чл. 107 with 89; 010 чл. 110; 011 чл. 111; 012 чл. 114, ал. 1; 013 чл. 405а; 014 чл. 230; 015 чл. 259; 016 чл. 233б; 017 чл. 68 with
121а, ал. 2; 018 чл. 121а, ал. 1, т. 1; 019 change of basic pay; 020 change of working time; 021 change of term, post, leave or
place. Code 007 was not seen in the source `[verify]`.

Field 27, termination (articles of КТ):

| Codes      | Articles, in order                                                                    |
| ---------- | ------------------------------------------------------------------------------------- |
| 001        | чл. 71, ал. 1                                                                         |
| 002 to 012 | чл. 325, ал. 1, т. 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12                                 |
| 013, 014   | чл. 325, ал. 2; чл. 326, ал. 1                                                        |
| 015 to 027 | чл. 327, ал. 1, т. 1, 2, 3, 3а, 4, 6, 7, 7а, 8, 9, 10, 11, 12                         |
| 028 to 041 | чл. 328, ал. 1, т. 1, 2, 3, 4, 5, 6, 7, 8, 10, 10а, 10б, 10в, 11, 12                  |
| 042        | чл. 328, ал. 2                                                                        |
| 043        | чл. 330, ал. 1                                                                        |
| 044 to 053 | чл. 330, ал. 2, т. 1, 2, 3, 5, 6, 7, 8, 9, 10, 11                                     |
| 054 to 057 | чл. 331; чл. 334, ал. 1; чл. 337; чл. 338                                             |
| 058 to 063 | Закон за администрацията чл. 19а, ал. 2, 3; ЗСВ чл. 340а, ал. 5, т. 1, 2, 3 and ал. 6 |
| 064        | other                                                                                 |

### 2.2 The contract file

- **Employment contract:** concluded before work starts (чл. 61), in writing (чл. 62, ал. 1). Mandatory content (чл. 66, ал. 1): the
  parties; place of work; post and nature of the work; date of conclusion and start; duration; basic, extended and
  additional annual leave; equal notice period for both sides; basic pay, permanent additional pay and how often it is
  paid; length of the working day or week.
- **Additional agreement** (допълнително споразумение): change by written consent (чл. 119). Written information about a change at
  the latest when it takes effect (чл. 66, ал. 5).
- **Termination order** or another document that certifies the termination (чл. 128а, ал. 3).
- **Personnel file** (чл. 128б) from the first day; documents on written request within 14 days (чл. 128а, ал. 1).
- **Retention 50 years** for payroll sheets, contracts, additional agreements, appointment and termination orders and orders for
  unpaid leave over 30 working days (КСО чл. 5, ал. 7, т. 1). Sick-note files: 5 years from 1 January of the next year (НПОПДОО
  чл. 6, ал. 2).

### 2.3 Three kinds of contract compared

| Question             | Employment contract               | Management contract (ДУК)          | Civil contract (граждански договор)                                                                     |
| -------------------- | --------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Law                  | КТ                                | Commerce Act, ЗЗД                  | ЗЗД                                                                                                     |
| Insurance ground     | КСО чл. 4, ал. 1, т. 1            | КСО чл. 4, ал. 1, т. 7             | КСО чл. 4, ал. 3, т. 5 (not insured elsewhere) or т. 6 (insured elsewhere)                              |
| Risks                | all                               | all                                | pension only (with УПФ), plus health                                                                    |
| ТЗПБ                 | yes                               | yes                                | no                                                                                                      |
| Floor                | МОД                               | МОД                                | т. 5: insured only if pay after expenses is at least the minimum wage; т. 6: any amount                 |
| Base                 | gross                             | gross                              | pay less statutory expenses (КСО чл. 6, ал. 4)                                                          |
| Below the threshold  | not applicable                    | not applicable                     | no contributions by the payer; the person pays own health insurance (ЗЗО чл. 40, ал. 1, т. 3 and ал. 5) |
| Declaration 1 code   | 01, 02, 03, 04, 08, 16 and others | 10                                 | 14                                                                                                      |
| ЕТЗ                  | yes                               | no `[verify]`                      | no                                                                                                      |
| Leave, sick pay, ДТВ | yes                               | only as agreed; sick benefit yes   | no                                                                                                      |
| Tax                  | чл. 42 ЗДДФЛ, monthly             | taxed as employment income, чл. 42 | чл. 43 ЗДДФЛ: 10 % of (income − expenses − contributions)                                               |
| Tax declared         | declaration 6, code 8             | declaration 6, code 8              | declaration under чл. 55, by quarter                                                                    |
| Certificate          | чл. 45, ал. 1                     | чл. 45, ал. 1                      | чл. 45, ал. 4 at each payment, ал. 5 on request                                                         |

A pensioner under a civil contract is insured for pension only by choice (КСО чл. 4, ал. 6). A person who declares being
self-insured gets no withholding (ЗДДФЛ чл. 43, ал. 5) and no чл. 45 papers (чл. 45, ал. 6).

## 3. Leave and absence

| Absence                          | Days                                                              | Paid by                             | Basis                                     |
| -------------------------------- | ----------------------------------------------------------------- | ----------------------------------- | ----------------------------------------- |
| Basic annual leave               | at least 20 working days; first use after 4 months' service       | employer                            | КТ чл. 155                                |
| Additional annual leave          | at least 5 for special conditions or for open-ended working hours | employer                            | КТ чл. 156                                |
| Marriage                         | 2 working days                                                    | employer                            | КТ чл. 157                                |
| Blood donation                   | 2 (day of the donation and the next)                              | employer                            | КТ чл. 157                                |
| Death of a close relative        | 2                                                                 | employer                            | КТ чл. 157                                |
| Two children, three or more      | 2 or 4, only if in a collective agreement                         | employer                            | КТ чл. 168                                |
| Sick leave, first 2 working days | 2                                                                 | employer, 70 %                      | КСО чл. 40, ал. 5                         |
| Sick leave, from day 3           | as in the sick note                                               | НОИ, 80 %; 90 % for a work accident | КСО чл. 40, 41                            |
| Maternity                        | 410 days, 45 of them before birth                                 | НОИ, 90 %                           | КТ чл. 163; КСО чл. 48а to 50             |
| Father at birth                  | 15 days                                                           | НОИ, 90 %                           | КТ чл. 163; КСО чл. 50                    |
| Father, child to 8               | 2 months                                                          | НОИ, fixed sum                      | КТ чл. 164в                               |
| Child care to 2                  | to the second birthday                                            | НОИ, fixed sum (1.1)                | КТ чл. 164                                |
| Parental leave to 8              | 6 months                                                          | unpaid                              | КТ чл. 167а                               |
| Unpaid leave                     | any; up to 30 working days a year count as service                | nobody; health insurance as in 1.6  | КТ чл. 160, ал. 3; КСО чл. 9, ал. 2, т. 3 |

- **Paid leave pay** (КТ чл. 177; НСОРЗ чл. 17, 18): average daily gross of the last calendar month before the leave in which the
  person worked at least 10 days, times the leave days. With monthly pay the average is multiplied by (working days of the
  base month / working days of the leave month). No such month: the agreed basic and permanent pay. The average may not be
  below the one from the minimum wage (НСОРЗ чл. 19, ал. 2). The base holds permanent pay only (чл. 17).
- Leave lapses two years after the end of its year (КТ чл. 176а). Cash instead of leave only on termination (чл. 178, 224),
  proportional to service in the year.
- **Compensation on termination** is due by the end of the month after the month of termination (КТ чл. 228, ал. 3).
- **Employer sick pay**: 70 % of the average daily gross **of the month the illness began**, not less than 70 % of the agreed
  daily pay. It is insurable (not below МОД for those days) and not taxable.
- **НОИ benefit**: needs 6 months of insurance for the risk (not under 18; not for accidents); base is 18 months for illness, 24
  for maternity (which needs 12 months). НОИ pays the person directly.
- Unused maternity leave when the mother returns to work: 50 % of the benefit in 2026, 75 % from 2027 (КСО чл. 50а).
- From 31 December 2027 employers get access to the electronic sick notes of their staff (КСО чл. 33, ал. 5, т. 12).

### Papers to НОИ (НПОПДОО)

| Form                | Who files                                               | For what                                                                       |
| ------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Приложение № 1      | the person, to the employer                             | bank account at the first sick note; also after day 42 from birth              |
| Приложения № 2 to 8 | the person, to the employer                             | application-declarations for the other benefits (maternity to 410 days, child) |
| **Приложение № 9**  | employer; self-insured persons for their own sick notes | every sick note, one certificate per contract                                  |
| **Приложение № 10** | employer                                                | every application under annexes 2 to 8                                         |
| **Приложение № 11** | self-insured persons, partners and owners of an ЕООД    | benefits other than sick notes                                                 |

- **Due** by the 10th of the month after the month in which the person gave the papers to the employer (чл. 12, т. 1; КСО
  чл. 40а). Changes: 3 working days (чл. 13).
- Electronic only, with КЕП, through НОИ's web application or a program that meets the format approved by НОИ (чл. 14, 15,
  17). The structure is published by НОИ; it was not read `[verify]`.
- A refused document is sent again within 3 working days. Corrections and deletions until 30 June of the next year, later
  only on НОИ's order (чл. 20, ал. 6). Identity fields (sick note number, person, ЕИК, number of contracts, sequence number)
  cannot be corrected: delete and file again.
- Main fields of № 9: mark (new, correction, deletion); insurer, ЕИК; sick note number and date; period; person and contact
  data; insured for the risk yes/no; contract open-ended or until a date; date when the needed service is reached; **code of
  the insured as in declaration 1**; number of contracts with the insurer; sequence number; date of termination or
  interruption; table of month, year, from, to, working days, working hours, daily hours; reassignment data; child data
  for maternity notes; incoming number and date at the employer; IBAN at the first filing.
- Main fields of № 10: which application annex; kind of benefit and start date; person and capacity (mother, father and so on);
  child and parents; leave article, order number, period; insured yes/no; service reached; insured code; daily hours; days or
  hours table; incoming number; IBAN at the first filing.

## 4. Declarations to NRA (Н-13)

| Form | Content                                               | Who                                                                       |
| ---- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| № 1  | one insured person, one ground, one month             | employer, payer under a civil contract, self-insured person               |
| № 3  | health insurance paid by the state budget             | schools, universities, social agencies, НОИ. **Not an ordinary employer** |
| № 5  | contributions paid in advance                         | self-insured persons (codes 12, 13)                                       |
| № 6  | totals due: contributions by kind, and employment tax | employer; the self-insured once a year                                    |

### 4.1 When

| Declaration or payment                           | Due                                                           |
| ------------------------------------------------ | ------------------------------------------------------------- |
| № 1 for month M                                  | 25th of M+1                                                   |
| № 1 when pay for M is accrued or paid after that | end of the month in which it is accrued or paid               |
| № 1 for additional income accrued or paid later  | 25th of the month after the accrual or payment                |
| № 1 and № 6 for civil contracts paid in M        | 25th of M+1                                                   |
| № 6, contributions                               | together with № 1                                             |
| № 6, tax under чл. 42 withheld in M              | 1st to 25th of M+1                                            |
| № 6, tax under чл. 49, ал. 5 (year Y)            | 25 February Y+1                                               |
| № 6 of a self-insured person (year Y)            | 30 April Y+1                                                  |
| Payment of contributions for M (КСО чл. 7)       | 25th of M+1; civil contracts: 25th of the month after payment |
| Payment of employment tax (ЗДДФЛ чл. 65, ал. 11) | 25th of the month after withholding                           |

The 25th that falls on a day off moves to the next working day (`bg-deadlines-and-penalties`).

**Channel** (чл. 8): with more than 2 insured persons in a month № 1 may not be filed on paper; with more than 10, № 1, 3 and 6 are
filed only electronically with КЕП. A firm that files for a client needs an authorisation (чл. 10). In practice a firm always
files with КЕП.

**Fine** for missing or late data (КСО чл. 355, ал. 1): 25.56 to 255.65 for individuals, 255.65 to 2 556.46 for companies and sole
traders. Repeated: 511.29 for each case, at most 5 112.92, for companies.

### 4.2 Declaration № 1, field by field

Source: Н-13, annex 1. Field numbers 8 to 11, 19, 20, 24, 32 and 33 do not exist in the current form. "Positions" are the ones the
act names; other lengths are not given.

| No.  | Meaning                                                           | Values and rules                                                                                                                                                                                                                   |
| ---- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Correction code                                                   | empty; `К` correction (**all** fields are filled again); `З` deletion (only 1 to 7, 5.1 and 12)                                                                                                                                    |
| 2    | Month                                                             | 2 positions, 01 to 12                                                                                                                                                                                                              |
| 3    | Year                                                              | 4 positions                                                                                                                                                                                                                        |
| 4    | Code of the liable person                                         | ЕИК or a number issued by NRA                                                                                                                                                                                                      |
| 5    | Insured person                                                    | ЕГН; for foreigners ЛН, ЛНЧ or a number issued by NRA                                                                                                                                                                              |
| 5.1  | Identifier code                                                   | 0 = ЕГН; 2 = ЛН, ЛНЧ or NRA number                                                                                                                                                                                                 |
| 6    | Last name                                                         | as in the identity document                                                                                                                                                                                                        |
| 7    | Initials                                                          | first letters of the first and the middle name                                                                                                                                                                                     |
| 12   | Kind of insured                                                   | 2 positions, table 4.3                                                                                                                                                                                                             |
| 12.1 | Profession group                                                  | column number 1 to 9 of the МОД table. 12.1 to 12.3 only for codes 01, 02, 03, 04, 08, 10, 16, 18, 19, 20, 25, 26, 42, 72, 82, 95, 97, 99 (and 94 when the income follows чл. 6, ал. 3 КСО)                                        |
| 12.2 | Activity of the person                                            | 4 digits; `0000` for staff in auxiliary activities. The text still names КИД 2008, the МОД tables use КИД-2025 `[verify]`                                                                                                          |
| 12.3 | Main activity of the insurer                                      | row number of the МОД table; 99 for budget enterprises without МОД and condominium bodies                                                                                                                                          |
| 13   | Averaged working time                                             | only code 16. Position 1: months in the period, 02 to 12. Position 2: which month of the period, 01 to 12                                                                                                                          |
| 14   | Day the insurance began or resumed                                | 2 positions, calendar day. May repeat after an interruption                                                                                                                                                                        |
| 15   | Last day in insurance                                             | 2 positions, calendar day, at each interruption or end                                                                                                                                                                             |
| 16   | Days in insurance, total                                          | positions 1–2: total days = 16.1 + 16.2 + 16.3 + 16.4 + 16.5 + 16.А; position 3: statutory daily hours; position 4: agreed daily hours, half an hour rounds up. Not filled for code 90                                             |
| 16.1 | Days worked and other days with contributions                     | includes paid leave; **not** overtime days                                                                                                                                                                                         |
| 16.2 | Days with benefit                                                 | sickness, maternity, accident, adoption and similar; without the days of 16.А                                                                                                                                                      |
| 16.3 | Days of child care                                                | leave under чл. 164, 164а, 164в, 167, 167а КТ; maternity without right to benefit                                                                                                                                                  |
| 16.4 | Days without contributions that count as service                  | unpaid sick leave and others; also all days of a second ground when the first is already at the cap                                                                                                                                |
| 16.5 | Unpaid leave that counts as service                               | up to 30 working days in the calendar year                                                                                                                                                                                         |
| 16.А | Sick days paid by the employer                                    | 0 to 2 per sick leave. If the person is at the cap on another ground: in 16.4 instead                                                                                                                                              |
| 16.7 | Hours worked, total                                               | with overtime and with the hours of paid leave; night hours converted to day hours; half an hour rounds up                                                                                                                         |
| 16.8 | Overtime hours                                                    | half an hour rounds up                                                                                                                                                                                                             |
| 17   | Income for health insurance during sick, maternity or child leave | base of 1.6; without employer sick pay                                                                                                                                                                                             |
| 18   | Health % on field 17                                              | employer's part: 4.8 (1.6)                                                                                                                                                                                                         |
| 21   | Insurable income                                                  | with employer sick pay and social expenses; between floor and cap                                                                                                                                                                  |
| 22   | ДОО % without ТЗПБ                                                | two values: insurer, insured                                                                                                                                                                                                       |
| 22.1 | Health % on field 21                                              | two values: insurer, insured                                                                                                                                                                                                       |
| 22.2 | ТЗПБ %                                                            | insurer                                                                                                                                                                                                                            |
| 23   | УчПФ %                                                            | insurer; only teachers                                                                                                                                                                                                             |
| 25   | ППФ %                                                             | insurer; I and II category (also when it goes to fund Pensions, чл. 4в)                                                                                                                                                            |
| 26   | УПФ %                                                             | two values; born after 1959 (also when it goes to fund Pensions, чл. 4б)                                                                                                                                                           |
| 27   | Income for health insurance only                                  | unpaid leave, чл. 167а and similar                                                                                                                                                                                                 |
| 28   | Health % on field 27                                              | 8                                                                                                                                                                                                                                  |
| 29   | Gross pay                                                         | only employment contracts, when ГВРС covers the employer                                                                                                                                                                           |
| 30   | ГВРС %                                                            | not filled for months since January 2011                                                                                                                                                                                           |
| 31   | Taxable income accrued for the month                              | all payments except those of чл. 24, ал. 2 ЗДДФЛ. Codes 01–06, 08, 09, 10, 12, 14, 16, 17, 18, 20, 21, 24–27, 42, 71, 72, 82, 83, 90, 92, 94, 95, 97, 99. 14: only shareholders over 5 %; 71: only the central election commission |
| 31а  | Tax accrued for the month                                         | tax of чл. 42, ал. 4 when field 31 is filled                                                                                                                                                                                       |
| 34   | Net pay                                                           | accrued pay less the person's contributions and tax, not above the cap (НПОПДОО чл. 32). Not for codes 12, 13, 14, 15, 18, 19, 20, 22, 27, 28, 41, 86 to 92, 96, 97                                                                |

- Positions 3 and 4 of field 16 are 0 for codes 09, 10, 12, 13, 14, 15, 22, 41, 71, 82, 86, 87, 88, 89, 91, 92 and 96.
- Fields 16.7 and 16.8 are empty for codes 09, 10, 12, 13, 14, 15, 18, 19, 20, 22, 27, 28, 41, 71, 82, 86 to 92 and 96.
- **Code 28** fills only 2, 3, 4, 5, 5.1, 6, 7, 14, 15, 27 and 28. **Code 90** gives only tax data (31, 31а) and no field 16.
- The NRA handbook says the total in field 16 is "16.1 to 16.4 and 16.А"; the ordinance says 16.1 to 16.5 and 16.А. The table
  follows the ordinance.
- With averaged hours, days are hours by the schedule divided by the daily hours of position 4, half or more rounds up; of two
  remainders of exactly one half, one rounds down.
- **More than one declaration per person and month** is normal: one per ground (contract), and a separate one for health when a
  pensioner's caps differ (ДОО and health order income differently). So a person and month is not a unique key.

### 4.3 Codes for field 12 (вид осигурен)

| Code | Who                                                       | Code | Who                                                                              |
| ---- | --------------------------------------------------------- | ---- | -------------------------------------------------------------------------------- |
| 01   | employee, one employer, not covered by another code       | 27   | compensation for being without work                                              |
| 02   | I labour category                                         | 28   | health insurance only                                                            |
| 03   | II labour category                                        | 29   | others, only on NRA instruction                                                  |
| 04   | additional employment contract                            | 41   | pickers of wild mushrooms and fruit (чл. 4а1)                                    |
| 05   | civil servant                                             | 42   | pupils in dual education                                                         |
| 06   | military, interior ministry and similar                   | 71   | members of election commissions                                                  |
| 08   | teaching service                                          | 72   | maternity support programmes                                                     |
| 09   | cooperative members without employment contract           | 82   | elected posts, clergy                                                            |
| 10   | managers, procurators, board members, liquidators (ДУК)   | 83   | military intelligence and state intelligence staff                               |
| 12   | self-insured, except 13 and 22                            | 86   | staff of international organisations insured at own cost                         |
| 13   | registered farmers and tobacco growers                    | 87   | sent abroad by a Bulgarian intermediary                                          |
| 14   | work without employment contract                          | 88   | compensation under чл. 230, ал. 1 of the Defence Act                             |
| 15   | unemployment benefit                                      | 89   | spouses under чл. 231, ал. 1 of the Defence Act                                  |
| 16   | averaged working time over more than one month            | 90   | income with tax under чл. 42 only, no insurance data                             |
| 17   | intelligence services staff                               | 91   | persons under чл. 4, ал. 7 КСО                                                   |
| 18   | unlawful dismissal or suspension, time counted as service | 92   | seafarers                                                                        |
| 19   | persons under чл. 9, ал. 3, т. 3 КСО                      | 94   | under foreign law by treaty, with contributions still due here (and the reverse) |
| 20   | reassigned for health reasons, no suitable work given     | 95   | ballet dancers                                                                   |
| 22   | self-insured, pension risk only, one declaration a year   | 96   | spouses under чл. 4, ал. 9 КСО                                                   |
| 24   | judiciary                                                 | 97   | seasonal day labour (КСО чл. 4, ал. 10; чл. 114а КТ)                             |
| 25   | employment programmes without unemployment insurance      | 99   | posted abroad under чл. 121а КТ, with Bulgarian insurance                        |
| 26   | people with disabilities in specialised enterprises       |      |                                                                                  |

Codes 07, 21 and 93 appear in field lists of other forms (НПОПДОО annex 9) but have no definition in the current annex 1.

Choice for an employer: 04 for any additional contract; otherwise 02 or 03 for category I or II; 08 for teachers; 16 when time is
averaged over more than one month; 99 for posting; else 01. The precedence when several fit (for example 16 with category II) is
not stated in the annex `[verify]`.

### 4.4 Declaration № 6, field by field

Source: Н-13, annex 4. One form has **four columns** (7.1 to 7.4, 8.1 to 8.4 and so on), in the order of the payment or accrual
dates. No field 6.

| No. | Meaning                     | Values and rules                                                                                                                                         |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Liable person               | ЕИК; the self-insured: ЕГН, ЛН, ЛНЧ or NRA number                                                                                                        |
| 2   | Name                        |                                                                                                                                                          |
| 3   | Member of an insurance fund | 0 no, 1 yes                                                                                                                                              |
| 4   | E-mail                      |                                                                                                                                                          |
| 5   | Phones                      |                                                                                                                                                          |
| 7   | Correction code             | `К` **only to reduce** a declared amount. An increase is a new declaration with only the difference. The handbook writes 0 for a first filing `[verify]` |
| 8   | Kind of payment             | table below; empty for the self-insured                                                                                                                  |
| 9   | Month and year              | the month the contributions are for. Tax чл. 42: the month of withholding. Code 9: 12 and the year. Self-insured: 13 and the past year                   |
| 10  | ДОО                         | sum, ТЗПБ included                                                                                                                                       |
| 11  | УчПФ                        | sum                                                                                                                                                      |
| 12  | УПФ                         | sum, including people who moved to fund Pensions (чл. 4б)                                                                                                |
| 13  | ППФ                         | sum, including people who moved to fund Pensions (чл. 4в)                                                                                                |
| 14  | Health                      | sum of fields 17, 21 and 27 times their rates                                                                                                            |
| 15  | ГВРС                        | 0 or empty                                                                                                                                               |
| 16  | Tax withheld                | чл. 41а, 42, 49, ал. 5                                                                                                                                   |
| 17  | Advance tax                 | чл. 42, ал. 6, months with part payments only                                                                                                            |
| 18  | Date of payment or accrual  | dd, mm, yyyy, table below                                                                                                                                |

| Field 8 | Use                                                                                                   | Fields filled  | Field 18                                                                                          |
| ------- | ----------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------- |
| 4       | civil contracts                                                                                       | 10, 12, 14     | last calendar day of the month of payment                                                         |
| 5       | pay for the month, paid, accrued or not accrued, with additional income                               | 10 to 15       | last calendar day of the month of accrual or payment; the 25th of the next month when not accrued |
| 6       | additional income accrued or paid after the 25th of the next month; also чл. 9, ал. 3, т. 1, 2, 5 КСО | 10 to 15       | day of the payment or accrual                                                                     |
| 7       | pickers of wild mushrooms and fruit                                                                   | 10, 12, 14, 16 | last calendar day of the month in field 9                                                         |
| 8       | tax under чл. 42                                                                                      | 16, 17         | last calendar day of the month in field 9                                                         |
| 9       | tax under чл. 49, ал. 5                                                                               | 16 only        | day the tax was withheld                                                                          |
| 1, 2, 3 | only for years before 2013                                                                            |                |                                                                                                   |

Example: pay for January 2026 accrued in February and paid on 20 February gives one column with code 5, field 9 = 01.2026 and field
18 = 28.02.2026, and one with code 8, field 9 = 02.2026 and field 18 = 28.02.2026.

### 4.5 Declaration № 5 and № 3 in short

**№ 5** (annex 3): 1 correction (`К`; `З` fills only 1, 2, 3, 10, 12, 13, 14); 2 liable person; 3 person; 3.1 identifier code 0 or 2; 10
kind of insured 12 or 13; 11 continuing (0) or new this month (1); 12 year; 13 from month; 14 to month; 15 monthly income for social
insurance; 16 % Pensions; 17 % УПФ; 18 monthly income for health; 19 health %.

**№ 3** (annex 2): 1 correction (`З` fills only 2 to 6); 2 month; 3 year; 4 payer's ЕИК; 5 kind of insured: 50, 52, 53, 55, 56, 57, 58, 59
(from 1 August 2026), 69; 6 person; 7 last name; 8 initials; 9 and 10 days from and to; 11 income; 12 %.

### 4.6 Checks NRA applies, and corrections

1. **Equality** (чл. 2, ал. 4): each contribution total in № 6 equals the sum of the rounded contributions computed from all № 1 for the
   month. If not, the declarations are refused (чл. 11, ал. 2). It does not apply to tax.
2. Refused also without ЕИК, ЕГН, month or signature, or with incorrect data (чл. 11, ал. 1); file again within 7 days.
3. `К` in № 1 repeats every field with the right values. It cannot change month, year, ЕИК, person or kind of insured: send `З` and a new
   declaration.
4. If a person has several № 1 with the same code in a month, one `З` removes all of them; file all the right ones again.
5. № 1 may be corrected until **30 April** of the next year, later only with permission or after an order (чл. 9, ал. 5).
6. № 6 (contributions) may be corrected until the end of the **second month** after the month in which the duty to file arose: for
   February 2026 (due in March) until 31 May 2026. Tax lines only until the filing deadline (чл. 9, ал. 8, 10).
7. A correction of № 1 that raises contributions goes with a new № 6 for the difference; one that lowers them goes with a № 6 with `К`
   (чл. 9, ал. 11, 12). Both are filed at the same time. A `К` column in № 6 repeats the whole column and cannot change month, payer, kind
   of payment or date (ал. 7).
8. № 1 is required even when another ground is at the cap (days in 16.4, no income, no percentages; чл. 4, ал. 8). Exception: no № 1 from
   the payer of a civil contract, or from a self-insured person without sickness insurance, when the person was insured at the cap under
   чл. 4, ал. 1 КСО for the full month (чл. 4, ал. 9).

**File layout.** Not confirmed; see the box at the top. What is known: NRA gives out free client software for № 1, 3 and 6 (version 18.04
in February 2026 (2nd)), and the act says that the structure and format are set by order. The team needs the current specification from
NRA's site, downloaded by a person, before writing the exporter. Until then produce a printable check sheet and a neutral export.

## 5. Annual duties of the employer

| Duty                                                               | Date                                                          | Basis (ЗДДФЛ)              |
| ------------------------------------------------------------------ | ------------------------------------------------------------- | -------------------------- |
| Employees bring relief papers                                      | 30 November to 31 December                                    | чл. 49, ал. 4              |
| Annual tax of those whose **main** contract is here on 31 December | 31 January Y+1                                                | чл. 49, ал. 1              |
| Withhold the difference; or pay the difference back                | 31 January Y+1                                                | чл. 49, ал. 5, 6           |
| Pay and declare the withheld difference (№ 6, code 9)              | 25 February Y+1                                               | чл. 49, 65; Н-13 чл. 4     |
| Certificate on request (чл. 45, ал. 1, 5, 7)                       | within 14 days of the request                                 | чл. 45, ал. 8              |
| Statement of paid sums to the civil contractor                     | at each payment                                               | чл. 45, ал. 4              |
| Declaration of tax withheld from civil contracts                   | end of the month after the quarter; Q4: none unless asked for | чл. 55, 56, 65, ал. 12, 13 |
| **Справка чл. 73, ал. 1**: other income paid to people             | 28 February Y+1                                               | чл. 73, ал. 4              |
| **Справка чл. 73, ал. 6**: employment income                       | 28 February Y+1                                               | чл. 73, ал. 7              |
| Corrections of both                                                | until 30 September Y+1                                        | чл. 73, ал. 9              |

**Annual reconciliation (чл. 49).** Sum the taxable income of the year here and at other employers for whom the person brought a чл. 45
certificate; deduct contributions and the reliefs of чл. 18, 19, 20, 22, 22в, 22г, 22ж (papers needed; чл. 19 and 22 only when the
employer withheld the sums); tax 10 %; compare with the tax withheld. An overpaid sum returned to the person is set off against the
next payments of employment tax (ал. 7). Required papers include a declaration on enforceable public debts, or that the person will
file an annual return (ал. 4, т. 9).

**Справка чл. 73, ал. 6** covers for each person: taxable employment income; the non-taxable items named in the article (such as чл. 24,
ал. 2, т. 1 б. „е", т. 5 б. „б" above 511.29 a year, т. 7, 8, 11, 12, 14, 15, and т. 16, 17 when not in kind; чл. 24, ал. 5); tax and
contributions withheld; the чл. 49 calculation for the main employer.

**Справка чл. 73, ал. 1** covers payments to people for business (freelance, civil contracts), rent and other sources; income with final
tax; transfer of rights or property; the listed non-taxable incomes. Self-insured payers file it too.

Both are electronic only, in a format set by NRA's order; the columns and income codes were not read `[verify]`. The content of the
чл. 45 certificates is in `bg-source-documents`: the specimens for 2025 income (Заповед № ЗМФ-1099/28.11.2025, ДВ бр. 109/2025) may be
used for 2026 income, in EUR, until new ones are approved. Fine for чл. 73: up to 250 for each person, up to 500 when repeated
(чл. 82).

### 5.1 Paying

Contributions and tax go to separate accounts of NRA at БНБ, in EUR, valid since 2 October 2023 (2nd, check on nra.bg):

| What                                            | IBAN (BIC BNBGBGSF)    | Code (2nd) |
| ----------------------------------------------- | ---------------------- | ---------- |
| Taxes to the central budget (№ 6 fields 16, 17) | BG88BNBG96618000195001 | 110000     |
| ДОО, with УчПФ and ГВРС (fields 10, 11, 15)     | BG97BNBG96618000112001 | 551111     |
| Health (field 14)                               | BG16BNBG96618000112101 | 561111     |
| УПФ and ППФ (fields 12, 13)                     | BG65BNBG96618000111801 | 581111     |
| Debts in enforced collection                    | BG34BNBG96618000195003 |            |

People who moved from УПФ or ППФ to fund Pensions: which account receives that part was not confirmed `[verify]`.

**The code does not go into the order to these accounts.** By the joint instruction of the Ministry of Finance and БНБ (ДДС №
03/25.06.2025) the field "Код за вид плащане" (6 digits) is meant for municipal accounts (type 84) and is optional there.

Payment order to the budget (платежно нареждане за плащане от/към бюджета, the instruction's annex 1):

| Field                                          | Rule                                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Bank, registration number, date of filing      | filled by the bank; date ДДММГГГГ                                                                       |
| Recipient; recipient's IBAN                    | up to 34 characters; checksum checked                                                                   |
| Code of the kind of payment                    | see above                                                                                               |
| Currency; amount                               | EUR; two decimals                                                                                       |
| Reason; more details                           | free text, for example the kind of duty and the month                                                   |
| Liable person                                  | may stay empty when it is the payer                                                                     |
| ЕИК **or** ЕГН **or** ЛНЧ of the liable person | for accounts of type 8x **exactly one** is required, and its check digit is verified (ЛНЧ: length only) |
| Payer; payer's IBAN                            |                                                                                                         |

When a firm pays for a client, the liable person is the client, not the firm. The product must never start a payment; it only prepares
the data.

## 6. Source documents

Only the forms marked "form" have a specimen set by law. For the others the law fixes the content (or nothing), the layout is that of
the payroll program, and the title strings are practice: treat them as anchors to test on real samples `[verify]`.

| Document                                                    | Title strings                                                                                       | Mandatory or usual fields                                                                                                                                               | Arithmetic and logic checks                                                                              |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Employment contract                                         | `ТРУДОВ ДОГОВОР`; `на основание чл. 67, ал. 1`; `чл. 68`; `чл. 70`                                  | number, date; parties with ЕИК and ЕГН; place; post, НКПД; start; term; basic pay; ДТВ %; hours; leave; notice (чл. 66 КТ)                                              | pay ≥ minimum wage × hours/8; leave ≥ 20; contract date ≤ start; НКПД 8 digits                           |
| Additional agreement                                        | `ДОПЪЛНИТЕЛНО СПОРАЗУМЕНИЕ`; `чл. 119`                                                              | number, date; contract it changes; changed terms; effective date                                                                                                        | contract exists; effective date ≥ contract start; new pay ≥ minimum                                      |
| Termination order                                           | `ЗАПОВЕД`; `за прекратяване на трудовото правоотношение`                                            | number, date; person; article of КТ; last day; compensation; handed over on                                                                                             | article maps to an ЕТЗ code 001 to 064; date ≥ start; leave compensation days ≤ balance                  |
| Old notification, to 31 May 2025                            | `УВЕДОМЛЕНИЕ`; `чл. 62, ал. 5 от Кодекса на труда`                                                  | employer, person, contract, НКПД, pay, incoming number                                                                                                                  | only for events before 1 June 2025                                                                       |
| ЕТЗ record or register extract                              | `ЕДИНЕН ЕЛЕКТРОНЕН ТРУДОВ ЗАПИС`; `регистър на заетостта`                                           | fields of 2.1                                                                                                                                                           | time limits of 2.1; agrees with the contract                                                             |
| Payslip                                                     | `ФИШ ЗА ЗАПЛАТА`; `Фиш за работна заплата`                                                          | employer, person, month; days and hours; pay items; contributions; tax; deductions; net                                                                                 | recompute 1.5; gross − contributions − tax − deductions = net                                            |
| Payroll sheet                                               | `ВЕДОМОСТ ЗА ЗАПЛАТИ`; `РАЗЧЕТНО-ПЛАТЕЖНА ВЕДОМОСТ`                                                 | employer, month; one line per person; totals; signatures                                                                                                                | each column total = sum of lines; line check as for the payslip; totals = declaration 6                  |
| Timesheet, форма 76                                         | `ТАБЛИЦА за отчитане явяването и неявяването на работа`; `Форма 76`                                 | unit, month; person; one mark per day; days worked, leave, sick; hours, night, overtime. Letter codes vary by firm (О leave, Б sick, НО unpaid, М maternity) `[verify]` | marks on workdays = working days of the month; hours ≤ limits; sum of day types = days in the contract   |
| Sick note                                                   | `БОЛНИЧЕН ЛИСТ`                                                                                     | number; date; issuer; person; diagnosis code; reason; from, to; first or continuation; employer. Health data: consent and access rules apply                            | from ≤ to; no gap from the previous note when "continuation"; first 2 working days only for a first note |
| Data to НОИ                                                 | `УДОСТОВЕРЕНИЕ`; `Приложение № 9`, `№ 10`, `№ 11` (**form**)                                        | section 3                                                                                                                                                               | days table = working days in the period less the employer's days; due on the 10th                        |
| Leave request and order                                     | `МОЛБА` or `ЗАЯВЛЕНИЕ за отпуск`; `ЗАПОВЕД за отпуск`                                               | person; kind and article (чл. 155, 157, 160 and so on); from, to; working days; approval                                                                                | working days by calendar; paid days ≤ balance; an order for each request                                 |
| Civil contract                                              | `ГРАЖДАНСКИ ДОГОВОР`; `ДОГОВОР ЗА ИЗРАБОТКА`; `ДОГОВОР ЗА УСЛУГА`                                   | parties; work; price; term; acceptance                                                                                                                                  | expenses rate by kind of activity                                                                        |
| Statement of paid sums                                      | `СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ`; `чл. 45, ал. 4` (**form**)                                              | see `bg-source-documents`                                                                                                                                               | income − expenses − contributions = base; base × 10 % = tax; net                                         |
| Declaration of the contractor on insurance                  | `ДЕКЛАРАЦИЯ`; `осигуряване`; `чл. 43, ал. 5`                                                        | insured elsewhere yes/no and on what income; pensioner; self-insured; disability; date                                                                                  | decides т. 5 or т. 6 of чл. 4, ал. 3 КСО, or no withholding                                              |
| Marriage, death and birth certificates; blood donation note | `УДОСТОВЕРЕНИЕ ЗА ГРАЖДАНСКИ БРАК`; `ПРЕПИС-ИЗВЛЕЧЕНИЕ ОТ АКТ ЗА СМЪРТ`; `УДОСТОВЕРЕНИЕ ЗА РАЖДАНЕ` | names; act number; date; municipality                                                                                                                                   | event date fits the leave under чл. 157                                                                  |
| Papers for reliefs (чл. 49)                                 | `ТЕЛК`; `НЕЛК`; `ДЕКЛАРАЦИЯ по чл. 22в`, `22г`, `22ж`                                               | section 5                                                                                                                                                               | valid on the date; received 30 November to 31 December                                                   |

## 7. Monthly workflow of a firm for one client

M is the month worked. The firm's own dates (F) are a proposal; statutory dates are in bold.

| Step | When                           | What                                                                                        | Stop if                                                |
| ---- | ------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 1    | any day, **before start**      | New contract: file, ЕТЗ record 1                                                            | the person starts before the entry is accepted         |
| 2    | **3 / 7 days**                 | Changes (ЕТЗ 2) and terminations (ЕТЗ 3)                                                    | an agreement or order has no accepted ЕТЗ              |
| 3    | F: last day of M               | Ask for the timesheet, leave orders, sick notes, bonuses, garnishments, new civil contracts | something is missing: request it from the client       |
| 4    | F: 3rd of M+1                  | Load the calendar of M: working days, holidays; parameters valid in M                       | no МОД, ТЗПБ or cap for the month                      |
| 5    | F: 5th                         | Compute pay for each contract; employer sick pay; leave pay                                 | P checks below                                         |
| 6    | F: 7th                         | Floor, cap over all grounds, contributions, tax, net                                        | P checks                                               |
| 7    | F: 8th                         | Client approves the payroll sheet; payslips; net payments list                              | a change after approval opens a new version            |
| 8    | **10th**                       | Appendices 9 and 10 to НОИ for papers received in M                                         | a sick note of M has no certificate                    |
| 9    | F: 15th                        | Build № 1 for each person and ground; № 6                                                   | D checks below                                         |
| 10   | F: 20th, **25th**              | Authorised person files № 1 and № 6 together; store the incoming numbers                    | NRA answers with errors: fix, file again within 7 days |
| 11   | **25th**                       | Payment orders: ДОО, health, ДЗПО, tax                                                      | sums differ from № 6                                   |
| 12   | after payment                  | Bank statement matched to № 6; post payroll in the ledger                                   | underpaid: interest                                    |
| 13   | later changes                  | `К` or `З` in № 1 with the matching № 6                                                     | past the limits of 4.6                                 |
| 14   | **end of month after quarter** | Declaration under чл. 55 for civil contracts                                                |                                                        |
| 15   | January and February           | чл. 49, № 6 code 9, чл. 73, ал. 1 and 6, certificates                                       | section 5                                              |

### 7.1 Checks before filing

`E` = error, blocks filing. `W` = warning, a person decides. All amounts are decimals with 2 places.

**Payroll (P)**

| Id  | Level | Rule                                                                                                                                                                             |
| --- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01 | E     | `basic_pay_full_month >= minimum_wage(M) * agreed_hours / statutory_hours`                                                                                                       |
| P02 | E     | days worked + leave + sick + unpaid + other absence = working days between start (or 1st) and end (or last day) of the contract in M                                             |
| P03 | E     | `seniority >= basic_for_days_worked * 0.6 % * full_years` when `full_years >= 1` and the contract is the main one                                                                |
| P04 | E     | `floor_prorated <= insurable <= cap_left`, where `cap_left = cap(M) - insurable income of earlier grounds (КСО чл. 6, ал. 11)`; if the cap left is below the floor, the cap wins |
| P05 | E     | employer sick days ≤ 2 for each first sick note; 0 for a continuation                                                                                                            |
| P06 | E     | sick pay per day ≥ 70 % of the agreed daily pay                                                                                                                                  |
| P07 | E     | `net = gross + non_taxable - employee_contributions - tax - deductions`, exactly                                                                                                 |
| P08 | E     | `net >= 0`; deductions are in the list of чл. 272 КТ                                                                                                                             |
| P09 | W     | garnishment within the ГПК limit                                                                                                                                                 |
| P10 | W     | unpaid leave in the year > 30 working days: the rest does not count as service; insurance is interrupted (fields 14, 15)                                                         |
| P11 | W     | gross differs by more than 20 % from the previous month without a recorded reason (threshold is a proposal)                                                                      |
| P12 | W     | paid leave days > balance                                                                                                                                                        |
| P13 | E     | sum of the lines = totals of the payroll sheet, column by column                                                                                                                 |

**Declaration 1 (D1)**

| Id    | Level | Rule                                                                                                              |
| ----- | ----- | ----------------------------------------------------------------------------------------------------------------- |
| D1-01 | E     | fields 2, 3, 4, 5, 5.1, 6, 7, 12 filled; ЕИК and ЕГН check digits valid; 5.1 = 0 if and only if field 5 is an ЕГН |
| D1-02 | E     | field 12 in the list of 4.3                                                                                       |
| D1-03 | E     | 12.1 to 12.3 filled if and only if the code needs them; 12.1 in 1..9; 12.3 a row of the МОД table of M, or 99     |
| D1-04 | E     | field 13 filled if and only if the code is 16; `2 <= months <= 12`; `1 <= order <= months`                        |
| D1-05 | E     | field 14 and field 15 are days of M; with one period, 14 ≤ 15                                                     |
| D1-06 | E     | total days of 16 = 16.1 + 16.2 + 16.3 + 16.4 + 16.5 + 16.А, and ≤ working days of M                               |
| D1-07 | E     | agreed hours ≤ statutory hours; both 0 for the codes listed under 4.2                                             |
| D1-08 | E     | 16.8 ≤ 16.7; both empty for the codes listed under 4.2                                                            |
| D1-09 | E     | 16.1 + 16.А > 0 if and only if field 21 > 0 (except code 28, 90 and cases at the cap on another ground)           |
| D1-10 | E     | field 21 ≤ cap of M, except averaged time under чл. 6, ал. 16 КСО; ≥ prorated МОД for employment and ДУК          |
| D1-11 | E     | 16.2 + 16.3 > 0: fields 17 and 18 filled; days under чл. 167а КТ go to 27 and 28 instead                          |
| D1-12 | E     | 16.5 > 0 for days without other insurance: fields 27 and 28 filled                                                |
| D1-13 | E     | 22, 22.1, 22.2, 23, 25, 26 equal the rates for code, birth date, labour category, activity and month              |
| D1-14 | E     | 26 empty for born before 1960; 25 filled for categories I and II only; 23 only for teachers                       |
| D1-15 | E     | 30 empty                                                                                                          |
| D1-16 | E     | 31а = round(10 % × (31 − employee contributions − monthly reliefs)), when 31 is filled                            |
| D1-17 | W     | 34 ≤ cap; 34 agrees with the payroll within the definition of НПОПДОО чл. 32                                      |
| D1-18 | E     | every active contract of the client in M has a № 1; no № 1 without a contract                                     |
| D1-19 | E     | `З` has only the allowed fields; `К` keeps month, year, ЕИК, person and code of the accepted one                  |
| D1-20 | W     | start or end in M agrees with the accepted ЕТЗ                                                                    |

**Declaration 6 (D6)**

| Id    | Level | Rule                                                                                                       |
| ----- | ----- | ---------------------------------------------------------------------------------------------------------- |
| D6-01 | E     | 10 = Σ over № 1 of [round(21 × 22 insurer) + round(21 × 22 insured) + round(21 × 22.2)]                    |
| D6-02 | E     | 11 = Σ round(21 × 23); 13 = Σ round(21 × 25)                                                               |
| D6-03 | E     | 12 = Σ [round(21 × 26 insurer) + round(21 × 26 insured)]                                                   |
| D6-04 | E     | 14 = Σ [round(17 × 18) + round(21 × 22.1 insurer) + round(21 × 22.1 insured) + round(27 × 28)]             |
| D6-05 | E     | contributions with code 4 come from № 1 with code 14 and the reverse; the rest under 5 or 6                |
| D6-06 | E     | 16 for code 8 = Σ tax withheld in the month of field 9 (by date of the final payment, not by month worked) |
| D6-07 | E     | field 18 follows the table of 4.4; columns in the order of dates                                           |
| D6-08 | E     | code 9: only field 16; month 12                                                                            |
| D6-09 | E     | `К` only when the amount falls; an increase is a new declaration with the difference                       |
| D6-10 | E     | the correction is inside the limit of 4.6, else mark "needs NRA permission"                                |
| D6-11 | W     | payment orders = № 6 by account; one identifier of the client on each                                      |

## 8. The product today and what is missing

**Has**

| Part                                                                           | Where                                                                                   |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Deadline records for № 1 and № 6 each month, service key `payroll`             | `services/tax-engine/src/main/resources/rulepacks/BG/2026/deadlines.yaml`, work-service |
| Self-insured minimum and maximum by date, rates 19.8 and 8                     | `rulepacks/BG/2026/parameters.yaml`, all `verify`                                       |
| Document type `payroll`: totals of a payroll sheet, without employee lines     | `rulepacks/BG/2026/templates/payroll/standard.yaml`                                     |
| Employment certificates (чл. 45) and the civil-contract statement as documents | document-service, see `bg-source-documents`                                             |
| Firm files, client requests, chat, approvals                                   | other firm services, see `bg-accountant-workflows`                                      |

**Can be confirmed or filled now**

- `parameters.yaml`: 550.66 / 620.20 and 2 111.64 / 2 300 agree with ЗБДОО 2026, чл. 9. For 2027: 660 and 2 400.
- `deadlines.yaml`: the 25th for both declarations agrees with Н-13, чл. 4 (better reference than КСО чл. 5 and 7).
  The penalty `insurance_declaration_late` has empty amounts; КСО чл. 355, ал. 1 and 4 gives them in EUR (4.1).
- Missing deadline rules: НОИ appendices (10th), № 6 code 9 (25 February), чл. 49 (31 January), чл. 55 for payers (quarterly), чл. 73, ал.
  1 and 6 (28 February), payment of contributions and tax (25th).

**Missing**

1. Built (TX11, `payroll*.yaml` of BG/2026): rates by fund and payer, МОД and ТЗПБ tables, minimum wage and working calendar by date range.
   Built for 2027 (TX26, draft pack BG/2027, months only; no declared day off was found for 2027). 2 January 2026 was a day off by decision of the Council of Ministers (КТ чл. 154, ал. 3) `[verify]`.
2. Built (TX12, accounting-service, `firm.payroll`): person, contract with dated terms, civil payment, absence and payroll-month
   records with approval, closes and corrections. Personal numbers, health and pension facts, kinds of absence and payslips are
   sealed; no diagnosis or sick note number is stored. Still by hand: which column of № 6 takes the difference of a correction.
3. Built (TX11): the calculation of 1.5 and of civil contracts, with the official test vector as a test.
4. Built (TX11): rows and checks for № 1 and № 6 as data. A file exporter only after the NRA specification is in the repository.
5. ЕТЗ records with event deadlines: the present deadline rules know months, quarters and years, not "3 days after an event".
6. Document types: contract, additional agreement, termination order, timesheet, payslip, sick note, leave request and order, НОИ
   certificates, ЕТЗ extract; employee lines of the payroll sheet.
7. Payment data for four accounts; no initiation of payments.

**Order worth coding**: parameters and tables; calculation with rounding; P checks; № 1 and № 6 model with D checks; deadline rules;
document types; exporter last.

## 9. Sources

All read on 27 December 2026.

Acts, consolidated text (lex.bg):

- КСО <https://lex.bg/laws/ldoc/1597824512> · КТ <https://lex.bg/laws/ldoc/1594373121>
- ЗЗО <https://lex.bg/laws/ldoc/2134412800> · ЗДДФЛ <https://lex.bg/laws/ldoc/2135538631>

Acts, full text on kik-info.com (a private site that reprints them; compare with dv.parliament.bg before a rule ships):

- ЗБДОО 2026, ДВ бр. 68/2026: <https://kik-info.com/normativna-baza/darzhaven-vestnik/2026/68/>
- ЗБДОО 2027, ДВ бр. 115/2026: <https://kik-info.com/normativna-baza/darzhaven-vestnik/2026/115/>
- Наредба № Н-13: <https://kik-info.com/normativna-baza/naredbi/h-13/>
- НСОРЗ: <https://kik-info.com/normativna-baza/naredbi/nsorz/>
- НПОПДОО: <https://kik-info.com/normativna-baza/naredbi/npopdoo/>
- Наредба за работното време, почивките и отпуските: <https://kik-info.com/normativna-baza/naredbi/nrvpo/>
- Наредба № 5/2002 (old notifications): <https://kik-info.com/normativna-baza/naredbi/n-5/>

Official documents:

- Contributions ordinance, ПМС № 175/2018 (rounding, чл. 3): <https://www.nssi.bg/wp-content/uploads/nriovrzovvfgvrsoi.pdf>
- Payment documents, МФ and БНБ, ДДС № 03/25.06.2025: <https://www.ccbank.bg/bg/files/2449-dds-03-25-06-2025.pdf> (copy at a bank)

NRA handbooks for 2026, reprinted on kik-info.com:

- Declarations: <https://kik-info.com/trz/naruchnik-osiguriavane/v/2026/FISH-IV.I.2.php> (fields), `…/FISH-IV.I.3.php` (dates),
  `…/FISH-IV.I.5.php` (equality and the test vector); insurable income `…/FISH-I.I.8.2.php`; ЕТЗ `…/FISH-IV.II.2.php`
- Tax: <https://kik-info.com/files/naruchnik-zddfl-2026/FISH-V.3.pdf> (чл. 49, 45),
  <https://kik-info.com/danatsi/naruchnik-zddfl/v/2026/FISH-VI.1.php> (чл. 73)

Secondary, marked (2nd) above:

- Minimum wage 2026: <https://trudipravo.bg/izbrani-statii/izbrani-statii-ot-epi-trud-i-sotsialno-osiguryavane/opredelen-e-noviyat-razmer-na-minimalnata-rabotna-zaplata-za-2026-godina/>
- Seniority minimum: <https://trudipravo.bg/izbrani-statii/mat07/>
- 2027 changes: <https://kik-info.com/novini/novini-i-akcenti/2027-Osigurovki-MRZ-MOD-TZPB-bolnichni-oblekcheniya.209049.php>
- 1 August 2026 changes: <https://kik-info.com/novini/novini-i-akcenti/Ot-01082026-Osigurovki-MOD-TZPB-bolnichni.208156.php>
- Payment codes: <https://kik-info.com/spravochnik/kodove-za-plashtane-na-osigurovki-i-danaci>
- NRA accounts: <https://kik-info.com/spravochnik/bankovi-smetki-na-nap.php>

Not read: nra.bg (bot check), so also the file specifications, the current specimens of чл. 73 and the software notes.

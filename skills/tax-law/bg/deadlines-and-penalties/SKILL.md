---
name: bg-deadlines-and-penalties
description: Bulgarian personal tax calendar, the 5% early-filing discount, interest and fines. Use for reminders, the notification schedule, campaign planning and "what happens if I'm late" copy.
---

# Deadlines, discount and penalties

Dates falling on a non-working day move to the next working day; compute them
with the official Bulgarian holiday calendar, not a fixed table (ДОПК чл. 22, ал. 7). 30 April 2027 is Good Friday:
the term for tax year 2026 becomes 5 May 2027 by our computation `[verify with the NRA notice]`.

Checked on 27 December 2026 in the consolidated acts on lex.bg; every other obligation of a person, by profile, is in
`bg-filing-obligations-by-person` ([SKILL](../filing-obligations-by-person/SKILL.md)).

## Annual calendar (tax year Y, filed in Y+1)

| Date                | Event                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 10 January          | Filing of the Art. 50 return opens                                                                                            |
| 31 January          | Employers finish the annual reconciliation and issue certificates under чл. 45, ал. 1 on request                              |
| Early–mid March     | NRA publishes the pre-filled return (10 March in 2026)                                                                        |
| 31 March            | Last day for the 5% discount: file electronically **and** pay                                                                 |
| 30 April            | Deadline to file and pay; Declaration 6 for the self-insured; deadline to file the Art. 55 declaration for Q1 of the new year |
| 1 March – 30 June   | Filing window for sole traders and farmers taxed as ЕТ                                                                        |
| 31 July, 31 October | Art. 55 declarations and advance tax for Q2, Q3                                                                               |
| No Q4 advance       | Q4 income is settled in the annual return                                                                                     |

## The 5% discount (чл. 53, ал. 6)

- 5% of the tax **due for additional payment**, capped at 500 лв / €255.65.
- Conditions: electronic filing by 31 March, payment by 31 March, no enforceable
  public debts at the time of filing.
- Product rule: from 1 March the app shows the discount in money and the days left.
  This is the strongest honest urgency lever we have.

## Late filing and payment

| Breach                                      | Consequence                                                                                                                                                                                                                 | Law                                                                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Return not filed on time                    | Fine up to 500 лв, 1 000 лв on repeat; **from 1 January 2027 up to €500, €1 000 on repeat** (ДВ 110/2026)                                                                                                                   | ЗДДФЛ чл. 80, ал. 1 and 3                                                                                                        |
| Income not declared or under-declared       | Fine up to 1 000 лв, 2 000 лв on repeat; **from 1 January 2027 up to €1 000, €2 000 on repeat** `[verify чл. 81: the corporate skill reads it as the fine for tax not withheld or paid]`                                    | ЗДДФЛ чл. 80, ал. 2 and 3 (чл. 81 is the payer who does not withhold)                                                            |
| Tax paid late                               | Legal interest per day (1/360): from 1 January 2026 the ECB main refinancing rate in force on 1 January or 1 July + 8 points; before that base rate + 10. On a missed advance instalment only up to 31 December of the year | ЗЛДТДПДВ чл. 1; ПМС № 426/2014, amended by ПМС № 347/2025 (ДВ 115/2025; NRA handbook 2026, fiche V.1); ДОПК чл. 175, ал. 2, т. 2 |
| Voluntary correction before an audit starts | No fine in most cases                                                                                                                                                                                                       | ЗАНН / ДОПК                                                                                                                      |

## Refunds

- Overpaid tax is refunded to the IBAN in the return within 30 days by law; in
  practice the NRA reported paying over 90% within a week in the 2026 campaign.
- Refunds are first offset against any other public debts.

## What the engine knows (firm product, AX11)

tax-engine's `rulepacks/BG/2026/deadlines.yaml` (served as `GET /v1/BG/2026/deadlines`, read by work-service to make deadline
records for a firm's clients) holds the obligations below. **Every row is still `verify: true`** in the pack: the
first group is stated in these skills, the second is only the article we believe applies and was not checked at all.

| Rule key                            | Period, statutory date                                                    | Article                                                                                                                                        | Source                                      |
| ----------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `annual_personal_return`            | year, 30 April of Y+1                                                     | ЗДДФЛ чл. 50, чл. 53, ал. 1                                                                                                                    | this skill                                  |
| `declaration_6_self_insured_annual` | year, 30 April of Y+1                                                     | КСО чл. 6, ал. 9; Наредба Н-13 чл. 4, ал. 3, т. 2 (read; the pack still says ал. 8). For ЕТ and чл. 29а farmers it follows their term, 30 June | this skill, bg-social-security-self-insured |
| `advance_tax_quarterly`             | Q1 to Q3, last day of the month after the quarter (no Q4)                 | ЗДДФЛ чл. 55, 56, 67, ал. 1 and 2 (read)                                                                                                       | this skill                                  |
| `declaration_1_monthly`             | month, 25th of the next month                                             | КСО чл. 5, ал. 4; Наредба Н-13 чл. 4, ал. 1, т. 1 and 2 (read); once a year is possible for the self-insured (чл. 6)                           | bg-social-security-self-insured             |
| `annual_return_sole_trader`         | year, 30 June of Y+1                                                      | ЗДДФЛ чл. 53, ал. 1; payment чл. 67, ал. 5 (read; the pack still says чл. 53, ал. 2)                                                           | this skill (window ending 30 June)          |
| `vat_return_monthly`                | month, 14th of the next month                                             | ЗДДС чл. 125, ал. 5                                                                                                                            | not in the skills                           |
| `declaration_6_monthly`             | month, 25th of the next month                                             | КСО чл. 7; Наредба Н-13 чл. 4, ал. 3, т. 1 and 5 (read; Н-8 repealed, ДВ бр. 1/2020)                                                           | not in the skills                           |
| `annual_corporate_return`           | year, 30 June of Y+1                                                      | ЗКПО чл. 92, ал. 1                                                                                                                             | not in the skills                           |
| `financial_statements_publication`  | year, 30 September of Y+1 (pack 2026.0.22, 2025.1.3; was wrongly 30 June) | Закон за счетоводството чл. 38, ал. 1                                                                                                          | not in the skills                           |
| `no_activity_declaration`           | year, 30 June of Y+1                                                      | Закон за счетоводството чл. 38, ал. 9, т. 2                                                                                                    | not in the skills                           |

Penalty risk (AF42): ЗДДС чл. 179, ал. 1 is 500 to 10 000 лв (€255.65 to €5 112.92, `verify`, from a 2015 text on trudipravo.bg, not the act in
force; from 1 January 2027 it is €500 to €10 000 for traders and €250 to €5 000 for other individuals, ДВ 110/2026, read on lex.bg);
the work service ranks upcoming deadlines by this upper bound, closeness and status. Interest on late tax payment (ДОПК чл. 175) is named in the pack, its rate is not.

Fines: only the late annual return (ЗДДФЛ чл. 80, the BGN amounts above converted at 1.95583 to €255.65 and €511.29
on repeat) has amounts; **they are out of date for a return that is late in 2027** (€500 and €1 000, see above). The VAT (ЗДДС чл. 179), insurance declarations (КСО чл. 355), corporate return
(ЗКПО чл. 261) and publication (Закон за счетоводството чл. 74) fines are listed with their article and no amount.
Corrections (PV20): the pack's `corrections` section says the annual return may be replaced by a new full return
until 30 April of Y+1 and corrected once until 30 September of Y+1 (ЗДДФЛ чл. 53, ал. 2), after which only ДОПК
чл. 103-104 applies (bg-form-2001-and-appendices, "Corrective returns"). Confirmed in the act (lex.bg, 27 December 2026).
The product only informs ("check the deadline with the NRA") and never refuses a correction.

The engine gives the statutory date and does **not** move it off a weekend or holiday (no official holiday calendar
in the pack yet): a reminder built on it is early, never late.

## Rules for product and notifications

- Reminders are computed per user from their filing status and the calendar; never
  send "deadline tomorrow" to someone who already filed.
- Peak traffic clusters around 28–31 March and 25–30 April. Capacity tests target
  those days.
- Copy must state consequences plainly and never invent a penalty amount: read it
  from the tax-year rule pack.

# Rule pack BG/2025: sources of every figure (December 2026)

Engineering reference, not legal advice (CY20). This note lists where each number of the rule pack BG/2025
(`services/tax-engine/src/main/resources/rulepacks/BG/2025/parameters.yaml` and `deadlines.yaml`) comes from, and what
is still to be checked. A figure is `provisional: false` in the pack only when one of the sources below states it for
2025; everything else stays `provisional: true` (or `verify: true` in `deadlines.yaml`).

## Sources

| Id  | Source                                                                                                                                                                                                                              | Kind                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| H25 | NRA handbook on ЗДДФЛ, 2025 edition ("Наръчник за данъците върху доходите на физическите лица, 2025"), as republished by kik-info.com (`/files/naruchnik-zddfl-2025/FISH-<fiche>.pdf`), fiches II.II.1, II.II.4 to II.II.10 and V.4 | official NRA text (quotes the act)       |
| HI5 | NRA handbook on compulsory social and health insurance, 2025 edition, fiche I.I.7.1 "Размер и разпределение на осигурителните вноски" (kik-info.com, `/files/naruchnik-osiguriavane-2025/FISH-I.I.7.1.pdf`)                         | official NRA text                        |
| DV  | ДВ бр. 25 от 25.03.2025: Закон за бюджета на ДОО за 2025 г. (ЗБДОО 2025) and Закон за бюджета на НЗОК за 2025 г. (ЗБНЗОК 2025), text as reproduced by kik-info.com (`/normativna-baza/darzhaven-vestnik/2025/25/`)                  | State Gazette text, secondary copy       |
| NOI | National Social Security Institute, "Среден осигурителен доход за 2025 г." (nssi.bg, `SOD_2025.pdf`, February 2026)                                                                                                                 | official NSSI report                     |
| EUR | NRA guidance on the euro changeover as reported by kik-info.com ("Евро и НАП от 01.01.2026"): returns for periods up to 31.12.2025 state amounts in leva; amounts due are paid in euro under чл. 12-13 ЗВЕРБ                        | secondary report of an NRA statement     |
| F25 | Form 2001 and its appendices, 2025 (BGN) editions, read in November 2026 for the 2026 pack (docs/legal/form-2001-check-2026-11.md, documents-check-2026-11.md; Appendix 10 published 29 December 2025)                              | official forms (read earlier, not again) |

The act itself (ЗДДФЛ as in force for 2025, the State Budget Act 2025 ЗДБРБ) was not read on lex.bg or dv.parliament.bg;
H25 quotes the articles word for word. ДВ was read through a reproduction; the NSSI report confirms the same insurance
thresholds independently.

## Figures

| Parameter                                        | 2025 value                               | Source                                                                                                                                   | Status                              |
| ------------------------------------------------ | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| currency                                         | BGN                                      | EUR (periods up to 31.12.2025 in leva); design "currency follows the pack"                                                               | confirmed                           |
| deadline                                         | 30 April 2026                            | H25 V.4 (чл. 53: 10 January to 30 April of the next year)                                                                                | confirmed                           |
| rate.annual                                      | 10%                                      | ЗДДФЛ чл. 48, ал. 1 (unchanged; H25 II.II.4 examples)                                                                                    | confirmed                           |
| expense.code.\* (60 / 40 / 25 / 10%)             | as 2026                                  | ЗДДФЛ чл. 29, чл. 31; F25 Appendix 3 code table                                                                                          | confirmed                           |
| relief.working_capacity.amount                   | 7 920 лв                                 | H25 II.II.1 (чл. 18, ал. 1; example 3: "за 2025 г. ... 7920 лв.")                                                                        | confirmed                           |
| relief.children.one / two / three_plus           | 6 000 / 12 000 / 18 000 лв               | H25 II.II.7: § 3 ПЗР ЗДБРБ 2025 raised the amounts of чл. 22в for 2025; F25 Appendix 10 Part VI                                          | confirmed                           |
| relief.children_disabled.amount                  | 12 000 лв per child                      | H25 II.II.8 (§ 3 ПЗР ЗДБРБ 2025); F25 Appendix 10 Part VII                                                                               | confirmed                           |
| relief.voluntary_pension / insurance cap_percent | 10% each                                 | ЗДДФЛ чл. 19 (unchanged since 2026 pack; F25 Appendix 10 Part IV)                                                                        | confirmed                           |
| relief.donations.cap_percent low/mid/high/total  | 5 / 15 / 50 / 65%                        | H25 II.II.5                                                                                                                              | confirmed                           |
| relief.mortgage.principal_cap                    | 100 000 лв                               | H25 II.II.6 (чл. 22а, ал. 1 и 2)                                                                                                         | confirmed                           |
| relief.home_repair.cap                           | 2 000 лв per home, shared                | H25 II.II.10 (чл. 22е, ал. 1)                                                                                                            | confirmed                           |
| credit.cashless.rate / cap                       | 1% / 500 лв                              | H25 II.II.9 (чл. 22д)                                                                                                                    | confirmed                           |
| discount.rate / cap                              | 5% / 500 лв                              | H25 V.4 (чл. 53, ал. 6)                                                                                                                  | confirmed                           |
| discount.closed (new)                            | deadline 31 March 2026 has passed        | H25 V.4; the pack is released in December 2026                                                                                           | fact of release                     |
| relief.order                                     | our choice                               | чл. 21 orders the tax bases the reliefs are taken from, not the reliefs (act read December 2026; H25 II.II.4 is an example of the bases) | provisional                         |
| relief.blocked_by_public_debts                   | every relief and the credit              | as 2026 (form check item 1); the employer-applied part kept is our reading                                                               | provisional                         |
| selfinsured.income.min                           | 933 лв (1.1-31.3), 1 077 лв (from 1.4)   | DV: ЗБДОО 2025 чл. 9, т. 1 and т. 2, б. "б"; NOI                                                                                         | confirmed                           |
| selfinsured.income.max                           | 3 750 лв (1.1-31.3), 4 130 лв (from 1.4) | DV: ЗБДОО 2025 чл. 9, т. 1 and т. 2, б. "в"; NOI                                                                                         | confirmed                           |
| selfinsured.rate.pension                         | 19.8% (14.8% + 5% universal fund)        | HI5                                                                                                                                      | confirmed                           |
| selfinsured.rate.health                          | 8%                                       | DV: ЗБНЗОК 2025 чл. 2                                                                                                                    | confirmed                           |
| selfinsured.rate.sickness                        | 3.5%                                     | КСО чл. 6, ал. 1, т. 5 (consolidated act, no amendment of the rate since 2009)                                                           | confirmed                           |
| selfinsured.codes.no_final                       | 301, 3011                                | КСО чл. 6, ал. 10; ЗЗО чл. 40, ал. 1, т. 2                                                                                               | confirmed                           |
| declare.loans.year_limit / balance_limit         | 10 000 / 40 000 лв                       | ЗДДФЛ чл. 50, ал. 1, т. 5                                                                                                                | confirmed                           |
| payment.euro_rate                                | 1.95583 лв for 1 euro                    | EUR (paid in euro under чл. 12-13 ЗВЕРБ); the rounding in the act not read                                                               | confirmed rate, rounding `[verify]` |
| sale.securities.exemption                        | regulated or growth market               | ЗДДФЛ § 1, т. 11 ДР; § 80 ПЗР ЗИД на ЗДДС (ДВ 104/2020), until 31.12.2025                                                                | confirmed                           |
| selfinsured.employment_cap                       | rule, no number                          | as 2026: how the form instructions treat it is not confirmed                                                                             | provisional                         |
| sale.code.\* (501, 502, 508, 5082, 509)          | codes                                    | F25 Appendix 5 (образец 2051, 2025 edition)                                                                                              | confirmed                           |
| income.codes.other (601 to 606)                  | codes                                    | Appendix 6 (2025 edition) not read                                                                                                       | provisional                         |
| employment.seafarer_base_percent                 | 10%                                      | article number not checked                                                                                                               | provisional                         |
| estimate.band_percent                            | 10%                                      | product choice, not law                                                                                                                  | provisional                         |
| deadlines.yaml annual_return_late                | up to 500 лв, 1 000 лв on repeat         | H25 V.4 (чл. 80, ал. 1 и 3)                                                                                                              | verify (act not read)               |
| deadlines.yaml other rules and fines             | as 2026                                  | not checked                                                                                                                              | verify                              |

Not in the pack because the product does not compute it: the minimum wage (1 077 лв from 1 January 2025, Council of
Ministers Decree № 244 of 23 October 2024; NOI), and the monthly
employer advance children relief of 2025 (500 / 1 000 / 1 500 лв a month, § 3, ал. 4 ПЗР ЗДБРБ 2025; H25 II.II.7). Since
2025.2.0 the pack asks about sickness and maternity (F3A) and the review shows the euro amount of rows 11 and 12.

## Open points

- Read ЗДДФЛ (consolidated for 2025) and § 3 ПЗР ЗДБРБ 2025 in the State Gazette itself, and the 2025 Appendix 6 (образец
  2061), before an accountant signs the 2025 golden cases off.
- The tax-law skills give the 2025 relief amounts already; `bg-social-security-self-insured` has no 2025 row (933 / 1 077
  and 3 750 / 4 130 лв, change on 1 April 2025) and `bg-tax-overview` could mention that 2025 is filed late in BGN and paid
  in euro: skill edits proposed, not made here (CY22 owns the skills).

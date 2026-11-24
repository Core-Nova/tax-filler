---
name: bg-income-types-and-rates
description: Bulgarian income categories under ЗДДФЛ with statutory expense deductions, rates, advance tax and the appendix each lands in. Use when modelling the questionnaire, the tax engine or document mapping.
---

# Income types, deductions and rates

Verify every figure against the law for the tax year being built. `[verify]` marks
items written from memory without a primary source.

## Annual base (taxed at 10% in the annual return)

| Income | Law | Statutory expenses | Advance tax during the year | Appendix |
| --- | --- | --- | --- | --- |
| Employment (трудови правоотношения) | чл. 24–25 | none; mandatory contributions deducted | monthly, by employer | 1 |
| Sole trader (ЕТ), 15% rate, separate base | чл. 26–28 | actual, per accounting | advance instalments | 2 |
| Liberal professions (306), civil contracts (извънтрудови правоотношения, 307) | чл. 29, ал. 1, т. 3 | 25% | 10% quarterly; withheld by a paying enterprise unless the person declares they are self-insured | 3 |
| Lawyers (3061) | чл. 29, ал. 1, т. 2 | 40% | as above | 3 |
| Other farming (302), forestry, hunting, fishing (303), royalties and licence fees (304), crafts without patent tax (305) | чл. 29, ал. 1, т. 2 | 40% | as above | 3 |
| Registered farmers, unprocessed produce (301; subsidies for it 3011) | чл. 29, ал. 1, т. 1 | 60% | as above | 3 |
| Rent of immovable (401) or movable (402) property, franchise, factoring, other rights (403) | чл. 31 | 10% | 10% quarterly; withheld if the tenant is an enterprise | 4 |
| Sale of real estate | чл. 33 | 10% of the gain | none | 5 |
| Sale of shares, crypto, other financial assets | чл. 33 | none; gains net of losses in the year | none | 5 |
| Sale of movable property (vehicles etc.) | чл. 33 | 10% of the gain `[verify]` | none | 5 |
| Other sources (penalties received, some interest, management fees etc.) | чл. 35 | none | varies | 6 |

The codes and rates of business income are the code table of Appendix 3 (образец 2031, 2025 edition): "за доходи с код
301 и 3011 - 60 на сто; за доходи с код от 302 до 305 и 3061 – 40 на сто; за доходи с код 306 и 307 – 25 на сто". Part II
of Appendix 3 has one column per rate (codes 301 and 3011 | 302 to 305 and 3061 | 306 and 307); Part I lists the payers
of codes 304 and 307 (an enterprise or self-insured payer one by one; others as a total per code). The subsidy code of
302 is in the table but not in the copy read `[verify]`. The certificate under чл. 45, ал. 5 (образец № 3, 2019 sample)
groups the codes 301 | 302–305 | 306 and 307 | 401–403, so a lawyer's 3061 sits in its 306–307 column at 40%. The
engine reads the rates from `parameters.yaml` (`expense.code.<code>`).

Fourth quarter: no advance tax is due under чл. 43–44 for Q4 income; it is settled
in the annual return. The engine must not flag a missing Q4 advance payment.

## Common exemptions that the questionnaire must detect (чл. 13)

- Sale of one residential property per year if held more than 3 years; up to two
  other properties and any number of agricultural or forest plots if held more
  than 5 years.
- Sale of a vehicle held more than 1 year; other movables are generally exempt.
- Gains on shares traded on a regulated EU/EEA market.
- Interest and gains on government and most EU-listed bonds; statutory pensions;
  benefits; scholarships; insurance payouts.

Exempt income is still **reported** when the form asks for it (the non-taxable
income appendix), so "exempt" never means "skip the question".

## Final taxes (outside the annual base)

| Income | Rate | Note |
| --- | --- | --- |
| Dividends and liquidation shares | 5% | Bulgarian payer withholds. Foreign dividends: the person self-assesses in the return and may credit foreign tax. |
| Interest on bank deposits | 8% `[verify]` | withheld by the bank |
| Non-residents' BG-source income | 10% | withheld; quarterly declaration by payer |

## Foreign income

- Treaty first: if a double-tax treaty (СИДДО) applies, use its method
  (exemption with progression or credit).
- No treaty: ordinary credit, capped at the Bulgarian tax on that income (чл. 76).
- Shares and real estate held abroad are disclosed even with no income.
- Foreign-currency amounts convert at the БНБ rate on the date of receipt
  (ECB reference rate from tax year 2026) `[verify]`.

## Engine implications

- A person can have many rows of the same category (three employers, two rentals).
  Model income as a list of typed items, each traceable to a document or answer.
- Statutory expenses are a property of the income code and tax year, never user input. The code comes from the payer's
  document where it can (a column of образец № 3, the rate of row 2 of a сметка за изплатени суми); one answer for all
  of a person's freelance income gets mixed incomes wrong.
- Mandatory social contributions paid by the person reduce the base before tax;
  see `bg-social-security-self-insured`.

---
name: bg-income-types-and-rates
description: Bulgarian income categories under ЗДДФЛ with statutory expense deductions, rates, advance tax and the appendix each lands in. Use when modelling the questionnaire, the tax engine or document mapping.
---

# Income types, deductions and rates

Verify every figure against the law for the tax year being built. `[verify]` marks
items written from memory without a primary source.

## Annual base (taxed at 10% in the annual return)

| Income                                                                                                                                                                                                                                                | Law                 | Statutory expenses                                             | Advance tax during the year                                                                          | Appendix   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------- |
| Employment (трудови правоотношения)                                                                                                                                                                                                                   | чл. 24–25           | none; mandatory contributions deducted                         | monthly, by employer                                                                                 | 1          |
| Sole trader (ЕТ), 15% rate, separate base                                                                                                                                                                                                             | чл. 26–28           | actual, per accounting                                         | advance instalments                                                                                  | 2          |
| Liberal professions (306), civil contracts (извънтрудови правоотношения, 307)                                                                                                                                                                         | чл. 29, ал. 1, т. 3 | 25%                                                            | 10% quarterly; withheld by a paying enterprise unless the person declares they are self-insured      | 3          |
| Lawyers (3061); from 1 January 2026 notaries too (т. 2, б. "г", ДВ 30/2026; their code `[verify on the 2026 form]`)                                                                                                                                   | чл. 29, ал. 1, т. 2 | 40%                                                            | as above                                                                                             | 3          |
| Other farming (302), forestry, hunting, fishing (303), royalties and licence fees (304), crafts without patent tax (305)                                                                                                                              | чл. 29, ал. 1, т. 2 | 40%                                                            | as above                                                                                             | 3          |
| Registered farmers, unprocessed produce (301; subsidies for it 3011)                                                                                                                                                                                  | чл. 29, ал. 1, т. 1 | 60%                                                            | as above                                                                                             | 3          |
| Rent of immovable (401) or movable (402) property, franchise, factoring, other rights (403)                                                                                                                                                           | чл. 31              | 10%                                                            | 10% quarterly; withheld if the tenant is an enterprise                                               | 4          |
| Sale of real estate (501; price paid in instalments over several years 502)                                                                                                                                                                           | чл. 33, ал. 1 and 7 | 10% of the positive difference                                 | none                                                                                                 | 5, Table 1 |
| Sale of shares, fund units and other financial assets (508), crypto (5082), foreign currency trading (509)                                                                                                                                            | чл. 33, ал. 3 and 4 | 10% of the year's gains less losses (all three codes together) | none                                                                                                 | 5, Table 2 |
| Sale of vehicles held under a year, art, collections, antiques (503; in instalments 504)                                                                                                                                                              | чл. 33, ал. 2 and 8 | none: the positive difference is taxed                         | none                                                                                                 | 5, Table 1 |
| Leasing with transfer of ownership (505)                                                                                                                                                                                                              | чл. 33, ал. 9       | 10%                                                            | none                                                                                                 | 5, Table 1 |
| Other sources: compensation for lost profits and penalties (601), interest incl. leasing, not чл. 38, ал. 13 (603), production dividends of cooperatives (604), intellectual property by inheritance (605), other sources the law does not name (606) | чл. 35              | none: the gross is taxed (handbook 2026, fiche II.III.12)      | 10% withheld by an enterprise or self-insured payer on cash income (чл. 44а); none from other payers | 6          |

The codes and rates of business income are the code table of Appendix 3 (образец 2031, 2025 edition): "за доходи с код
301 и 3011 - 60 на сто; за доходи с код от 302 до 305 и 3061 – 40 на сто; за доходи с код 306 и 307 – 25 на сто". Part II
of Appendix 3 has one column per rate (codes 301 and 3011 | 302 to 305 and 3061 | 306 and 307); Part I lists the payers
of codes 304 and 307 (an enterprise or self-insured payer one by one; others as a total per code). The subsidy code of
302 is in the table but not in the copy read `[verify]`. The certificate under чл. 45, ал. 5 (образец № 3, 2019 sample)
groups the codes 301 | 302–305 | 306 and 307 | 401–403, so a lawyer's 3061 sits in its 306–307 column at 40%. The
engine reads the rates from `parameters.yaml` (`expense.code.<code>`).

## Transfer of property (чл. 33, Appendix 5)

Read in November 2026 (DX13, DX14) from the consolidated ЗДДФЛ (trudipravo.bg) and Appendix 5 (образец 2051, 2025 edition,
with its instructions); the codes are those of the 2025 form `[verify on the 2026 form]`.

- **Real estate, Table 1** (чл. 33, ал. 1): "положителната разлика между продажната цена и цената на придобиване …
  се намалява с 10 на сто разходи". Columns: 3 sale price, 4 acquisition price, 5 positive difference, 6 expenses 10%
  (codes 501, 502, 505 only), 7 part of the price received in the year (502, 504), 9 taxable income.
- **Instalments** (ал. 7, code 502): each tax year taxes (difference − 10%) × part received in the year ÷ sale price
  (column 9, formula 2). Over all the years the whole taxable gain is taxed once.
- **Acquisition price** (ал. 6): the documented price (т. 1); **zero** when there is no documented price, "including for
  property acquired by gift" (т. 3); for property acquired before 1 January 1998 the documented price updated with the
  consumer price index up to 1997 (т. 7); the market price for property acquired by exchange (т. 6). The acquisition price
  comes from the document by which the person acquired the property, not from the deed of the sale.
- **Financial assets, Table 2** (ал. 3, in force from 1 January 2024): the sum of the gains of the year, each per
  trade, less the sum of the losses of the year, each per trade, less 10% expenses; one sentence covers financial assets,
  virtual currencies and currency trading, and the form sums rows 1 to 3 (codes 508, 5082, 509) in row 4 before row 5
  (gains − losses, 0 if negative), row 6 (10% of row 5) and row 7 (taxable). So **losses of one code offset gains of
  another**, within the year only (no carry forward). Gain or loss per trade = sale price − acquisition price (ал. 4); for
  lots of one kind and issuer with different prices that cannot be told apart, the weighted average price.
- **Co-owned property**: a co-owner sells their share; price and acquisition price are those of the share (the law has no
  special rule; the engine applies the share to the deed's prices).

Fourth quarter: no advance tax is due under чл. 43–44 for Q4 income; it is settled
in the annual return. The engine must not flag a missing Q4 advance payment.

## Common exemptions that the questionnaire must detect (чл. 13)

- Sale of one residential property per year if held more than 3 years (чл. 13, ал. 1, т. 1, б. "а"); up to two
  other properties and any number of agricultural or forest plots if held more
  than 5 years (б. "б"). "More than" counts from the date of acquisition to the date of sale. The limits are per tax
  year, counted per sale, and б. "а" and б. "б" add up: homes held six and four years sold in one year are both exempt.
  When more sales meet a condition than it exempts, the act does not say which: the engine takes the entries in order and warns.
- Sale of property acquired by inheritance or bequest, or restituted (чл. 13, ал. 1, т. 26): exempt whatever the holding
  period, and it uses none of the slots above. A gift is not in т. 26: its sale is taxed like a purchase, with
  acquisition price 0 (чл. 33, ал. 6, т. 3), unless т. 1 exempts it.
- Sale of a vehicle held more than 1 year; other movables are generally exempt (т. 2), except art, collections,
  antiques, and financial assets and currency (т. 2, б. "в").
- Disposal of financial instruments (т. 3, § 1, т. 11 ДР): trades with shares and units of collective investment schemes
  and national investment funds, shares, rights and government securities **on a regulated market** (чл. 152, ал. 1 и 2
  ЗПФИ: EU/EEA) **or a growth market** (such as beam of the Bulgarian Stock Exchange; for 2025 by § 80 of the act amending ЗДДС,
  ДВ 104/2020, from 2026 in т. 11 itself, ДВ 113/2025), redemptions by EU/EEA collective investment schemes, and tender offers. Not company bonds, derivatives,
  currency or crypto. A UK or US venue is not a regulated market in this sense `[verify for each venue]`.
- Interest and gains on government and most EU-listed bonds; statutory pensions;
  benefits; scholarships; insurance payouts.

Exempt income is still **reported** when the form asks for it (the non-taxable
income appendix), so "exempt" never means "skip the question".

## Final taxes (outside the annual base)

| Income                           | Rate | Note                                                                                                                                                                                     |
| -------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dividends and liquidation shares | 5%   | Bulgarian payer withholds. Foreign dividends: the person self-assesses in the return and may credit foreign tax.                                                                         |
| Interest on bank deposits        | none | Not taxable in EU and EEA banks (чл. 13, ал. 1, т. 8); чл. 38, ал. 13 and its 8% were repealed (ДВ 17/2022; lex.bg, read 27 December 2026). Banks elsewhere: чл. 35, code 603 `[verify]` |
| Non-residents' BG-source income  | 10%  | withheld; quarterly declaration by payer                                                                                                                                                 |

## Foreign income

- Treaty first: if a double-tax treaty (СИДДО) applies, use its method
  (exemption with progression or credit).
- No treaty: ordinary credit, capped at the Bulgarian tax on that income (чл. 76).
- Shares and real estate held abroad are disclosed even with no income.
- Foreign-currency amounts convert at the БНБ rate on the date of receipt; from 1 January 2026 to euro at the euro
  reference rate that БНБ publishes (ЗДДФЛ as amended by ДВ 70/2024 and 30/2026; lex.bg, read 27 December 2026).

## Engine implications

- A person can have many rows of the same category (three employers, two rentals).
  Model income as a list of typed items, each traceable to a document or answer.
- Statutory expenses are a property of the income code and tax year, never user input. The code comes from the payer's
  document where it can (a column of образец № 3, the rate of row 2 of a сметка за изплатени суми); one answer for all
  of a person's freelance income gets mixed incomes wrong.
- Mandatory social contributions paid by the person reduce the base before tax;
  see `bg-social-security-self-insured`.

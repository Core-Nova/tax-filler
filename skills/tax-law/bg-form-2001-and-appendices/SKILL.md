---
name: bg-form-2001-and-appendices
description: Structure of the Bulgarian annual tax return (образец 2001, чл. 50 ЗДДФЛ), its appendices and the information each needs. Use when building form models, the questionnaire-to-form mapping, or PDF/XML rendering.
---

# Form 2001 and its appendices

The form is re-issued every year by order of the Minister of Finance and published
on nra.bg with filling instructions (указания). **Appendix numbering and row
numbers change between years.** The form model is data, versioned by tax year;
never hard-code a row number in service code.

## Main form (образец 2001)

Confirmed against the official form with its instructions (BGN edition, service 298 of the
government services register; see `docs/legal/form-2001-check-2026-11.md`). Row numbers are of that
edition: re-check them against the year's form.

| Part | Content | Information needed |
| --- | --- | --- |
| I | Taxpayer data | identifier and its code (ЕГН 1, ЛН 2, ЛНЧ 3, NRA number 4, foreign EIK 5), names, permanent and correspondence address, phone; т. 7 resident / т. 8 non-resident, т. 9 self-insured (КСО), т. 10 insured under чл. 40, ал. 5 ЗЗО, т. 11 person under чл. 51, ал. 1; т. 12 address abroad (non-residents) |
| II | Proxy or legal representative | the same identity data of whoever files for the person (accountant, proxy, parent or guardian) |
| III | Attachments | rows 1–13 appendices; 14.1/14.2 образец 2004 (final insurable income, current and earlier years); 15 form 2005 (чл. 22в, ал. 8, children); 16 form 2006 (чл. 22г, ал. 7, children with disabilities); 17 annual activity report number; 18 count of other documents |
| IV | Computation | rows 1–12.4: 1 sum of annual bases; 2 reliefs (Appendix 10 total, without the cashless relief); 3 base; 4 tax 10%; 5 cashless relief; 6 taxes withheld by payers and credits; 7 = 4 − 5 − 6; 8 own advance tax (form 4001); 9 to pay; 10 5% discount; 11 to pay after discount; 12 overpaid (11 and 12 cut down to whole units); 12.1 refund to an account; 12.2–12.4 use for debts under чл. 130а ДОПК |
| V | Cross-border tax schemes (чл. 143я ДОПК) | scheme number and year |
| — | Date, signature of the person and of the proxy | |

There is no Part VI: the discount is Part IV row 10. Foreign final taxes go in Appendix 8.

## Appendices

| No. (образец) | Covers | Key information |
| --- | --- | --- |
| 1 (2011) | Employment income | per employer: name, ЕИК, taxable income, contributions withheld, tax withheld, whether the employer did the annual reconciliation. Source: служебна бележка чл. 45, ал. 1. Part I row 7 = annual base |
| 2 (2021) | Sole-trader (ЕТ) income and чл. 29а farmers | accounting result, tax adjustments, 15% tax; own discount row 18 shares the 500 лв cap |
| 3 (2031) | Other business activity: freelance, civil contracts, royalties, farmers | income by code in 60/40/25% columns, statutory expenses, taxable income; contributions withheld or paid in advance, final contributions (from образец 2004), contributions abroad; annual base (row 10 in the current edition); Part II tax withheld by payers; Part III payers of codes 304 and 307. The equalisation table itself is on образец 2004 |
| 4 (2041) | Rent and paid use of rights/property | per payer or per property: amount, tax withheld/advance tax paid. Part I row 9 = annual base |
| 5 (2051) | Transfer of rights or property | Part I Table 1 per sale (codes 501 real estate, 502 real estate in instalments, 503/504 vehicles, art and collections, 505 leasing, 506 чл. 27, ал. 5, 507 a sole trader's business): columns 3 sale price, 4 acquisition price, 5 positive difference, 6 expenses 10% (501, 502, 505), 7 part received in the year (502, 504), 8 leasing instalments (505), 9 taxable; Table 2 rows 1 to 3 per code (508 financial assets, 5082 crypto, 509 currency; 2025 edition): columns 3 sale prices, 4 acquisition prices, 5 gains, 6 losses per trade, row 4 sums, row 5 gains − losses (0 if negative), row 6 expenses 10% of row 5, row 7 taxable. No date columns. Part II row 1 = Table 1 total + Table 2 row 7; row 4 = annual base |
| 6 (2061) | Other sources (чл. 35) | type code, amount, tax withheld. Part I row 5 = annual base |
| 7 (2071) | Patent tax and taxi income under ЗМДТ | — |
| 8 (2081) | Shares, holdings, place of business and real estate abroad; tax under чл. 78; final tax on foreign dividends, liquidation shares and чл. 38 income | country, issuer, count, acquisition value, date; property address |
| 9 (2091) | Avoiding double taxation for income in Appendices 1–6 | country, income, foreign tax paid, method |
| 10 (2010) | Tax reliefs | parts per relief (VI children, VII children with disabilities), VIII totals (row 10, column 4 feeds main Part IV row 2), IX cashless-payment conditions; Parts IV and V need supporting documents |
| 11 (2020) | Loans given and received | lender or borrower, contract, amount |
| 12 (2030) | Recalculation of the final tax of non-residents (чл. 37) | — |
| 13 (2013) | Non-taxable income; property inherited, bequeathed, donated or restituted (optional) | type, amount |

## Mapping rules

- Fill only the appendices that match income actually received; Part III lists them.
- Each appendix row must trace to either an extracted document field or a user
  answer, with provenance stored (`source: document:<id>#field` or `answer:<key>`).
- Totals flow from appendices into Part IV. The form instructions define each
  transfer; encode them as declarative mappings in the tax-year form model.
- Corrective returns: before the deadline a new full return simply replaces the old
  one; after it, one correction is allowed until 30 September of the following year
  (чл. 53, ал. 2), marked in the box at the top of the first page; after that only
  via the NRA correction procedure (ДОПК чл. 103–104).
- Self-insured persons file electronically only (form instructions, "Внимание" 1).

## Related forms the product will meet

- **Declaration under чл. 55** — quarterly advance tax for freelance and rental
  income paid by non-enterprises.
- **Declaration образец 6** — annual social-security data for the self-insured.
- **Declaration чл. 22в, ал. 8** — the other parent's statement for child relief.
- **Form 2001а** — return for the income of a deceased person, filed by heirs.

## Building a new tax year

1. Download the new form, appendices and указания from nra.bg (January).
2. Diff against last year's form model; record every added, removed, renumbered row.
3. Update the model, the rule pack and the document field mappings together.
4. Run the golden-case suite (see `skills/design/testing`) before opening the year.

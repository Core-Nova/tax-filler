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

Appendices 1, 3, 5 and 10 are described from their **2025 editions** (nra.bg, read November 2026; see
`docs/legal/documents-check-2026-11.md`, finding 16, and DX17). Row numbers are written `Part.row` (`II.7`); form.yaml
carries them as `formRow` and they must be re-checked on the 2026 (EUR) editions `[verify 2026]`.

| No. (образец) | Covers | Key information |
| --- | --- | --- |
| 1 (2011) | Employment income | Part I rows 1.1–1.5 per employer (ЕИК, name, code 101/102/103, amount), rows 2–4 totals per code from payers that are not employers; Part II by code column: 1 taxable income (certificate column 5, before contributions), 2 contributions withheld, 3–4 the self-insured (code 102), 5 contributions abroad, 6 annual base (code 103 × 10%), **row 7 = annual base** (sum of row 6, to Part IV row 1); Part III row 1 tax withheld = the last row of the certificate, row 2 чл. 37 tax. No reconciliation flag: reliefs used in full at the main employer are ticked in Appendix 10. Source: служебна бележка чл. 45, ал. 1 or the NRA data |
| 2 (2021) | Sole-trader (ЕТ) income and чл. 29а farmers | accounting result, tax adjustments, 15% tax; own discount row 18 shares the 500 лв cap |
| 3 (2031) | Other business activity: freelance, civil contracts, royalties, farmers | Part I payers of codes 304 and 307 (rows 1.1–1.5 enterprises and self-insured payers, one by one; row 2 code 304 and row 3 code 307 from other payers, as totals); Part II by expense column (codes 301/3011 60%, 302–305/3061 40%, 306/307 25%): 1 income, 2 income already taxed under чл. 26, 3 sum, 4 expenses, 5 taxable per column, 6 total taxable income, 7 contributions withheld or paid in advance, 8 final contributions from образец 2004 (8.1 чл. 40, ал. 5 ЗЗО), 9 contributions abroad, **10 annual base**; Part III 1 tax withheld by payers (чл. 43, ал. 4), 2 patent tax, 3 чл. 37 tax. The person's own advance tax is not here (main Part IV row 8). The equalisation table itself is on образец 2004 |
| 4 (2041) | Rent and paid use of rights/property | per payer or per property: amount, tax withheld/advance tax paid. annual base = "Part I row 9" as the main form names it (the 2025 appendix was not read: `[verify]`; Appendices 1 and 3 moved their base to Part II) |
| 5 (2051) | Transfer of rights or property | Part I Table 1 per sale (codes 501 real estate, 502 real estate in instalments, 503/504 vehicles, art and collections, 505 leasing, 506 чл. 27, ал. 5, 507 a sole trader's business): columns 3 sale price, 4 acquisition price, 5 positive difference, 6 expenses 10% (501, 502, 505), 7 part received in the year (502, 504), 8 leasing instalments (505), 9 taxable; Table 2 rows 1 to 3 per code (508 financial assets, 5082 crypto, 509 currency; 2025 edition): columns 3 sale prices, 4 acquisition prices, 5 gains, 6 losses per trade, row 4 sums, row 5 gains − losses (0 if negative), row 6 expenses 10% of row 5, row 7 taxable. No date columns. Part II row 1 = Table 1 total + Table 2 row 7; row 4 = annual base |
| 6 (2061) | Other sources (чл. 35) | type code, amount, tax withheld. annual base = "Part I row 5" as the main form names it (the 2025 appendix was not found: `[verify]`) |
| 7 (2071) | Patent tax and taxi income under ЗМДТ | — |
| 8 (2081) | Shares, holdings, place of business and real estate abroad; tax under чл. 78; final tax on foreign dividends, liquidation shares and чл. 38 income | country, issuer, count, acquisition value, date; property address |
| 9 (2091) | Avoiding double taxation for income in Appendices 1–6 | country, income, foreign tax paid, method |
| 10 (2010) | Tax reliefs | first table: reliefs used in full at the main employer (ticked; that part is not filled, documents not attached); I чл. 18; II чл. 19; III чл. 20; IV donations (documents attached); V young families (т. 1 residence, 2 the spouse will not use it, 3 who signed the loan, 4 contract date and age under 35, 5 only home, **6 spouse's names and personal number**, 7 principal, 8 relief; bank document attached); VI children; VII children with disabilities; **VIII home repair** (т. 1 residence, 2 sole or co-owner, **3 the home's address** 3.1–3.5, 4 who did the work, 5 not a trader's home, 6 the labour document 6.1–6.5, 7 not related, 8 co-owners' cap, 9 relief; nothing attached); **IX** the reliefs by type, rows 1–10, columns 3/4 (чл. 17 bases)/5 (чл. 28 base), **row 11 column 4 feeds main Part IV row 2**; **X cashless payments** (statements; the relief is main Part IV row 5); **XI** farmers' relief чл. 22з |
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
- **Declarations under чл. 22в, ал. 8 and чл. 22г, ал. 7 (образци 2005 and 2006)** — the claimant's own declaration
  for the children reliefs (children, the other parent, the claimant's role, residence), signed by the claimant and
  attached to the return (Part III rows 15, 16) unless the relief was used in full at the main employer. Not a document
  from the other parent.
- **Form 2001а** — return for the income of a deceased person, filed by heirs.

## Building a new tax year

1. Download the new form, appendices and указания from nra.bg (January).
2. Diff against last year's form model; record every added, removed, renumbered row.
3. Update the model, the rule pack and the document field mappings together.
4. Run the golden-case suite (see `skills/design/testing`) before opening the year.

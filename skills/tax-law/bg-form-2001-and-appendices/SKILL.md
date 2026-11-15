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

| Part | Content | Information needed |
| --- | --- | --- |
| I | Taxpayer identity | names, ЕГН/ЛНЧ, permanent address, contact, residency status, representative if filed by proxy |
| II | Final taxes self-assessed | foreign dividends and similar |
| III | Which appendices are attached | derived by the engine |
| IV | Tax computation | annual base, tax due, advance tax paid/withheld, reliefs, result: to pay or to refund |
| V | Refund details | IBAN (BG), bank; consent for offsetting |
| VI | 5% discount claim | conditions in `bg-deadlines-and-penalties` |
| — | Date, signature, proxy data | |

## Appendices

Appendices 1–6 are confirmed by two secondary sources. Sources disagreed on the
numbering of 7 onward, so those rows are marked `[verify]` — check the current
form before modelling.

| No. | Covers | Key information |
| --- | --- | --- |
| 1 | Employment income | per employer: name, ЕИК, taxable income, contributions withheld, tax withheld, whether the employer did the annual reconciliation. Source: служебна бележка чл. 45, ал. 1 |
| 2 | Sole-trader (ЕТ) income | accounting result, tax adjustments, 15% tax |
| 3 | Other business activity: freelance, civil contracts, royalties, farmers | per payer: name, ЕИК, amount, code of income, tax withheld; statutory expense %; contributions; table for the annual equalisation of social security |
| 4 | Rent and paid use of rights/property | per payer or per property: amount, tax withheld/advance tax paid |
| 5 | Transfer of rights or property | per transaction: asset type, sale price, acquisition cost, dates, gain/loss |
| 6 | Other sources (чл. 35) | type code, amount, tax withheld |
| 7 `[verify]` | Patent-tax activities / or foreign-source income (sources disagree) | — |
| 8 `[verify]` | Shares, holdings and real estate abroad; foreign dividends; loans | country, issuer, count, acquisition value, date; property address |
| 9 `[verify]` | Foreign tax credit / treaty exemption | country, income, foreign tax paid, method |
| 10 `[verify]` | Tax reliefs | relief type code, amount, supporting-document data |
| 11 `[verify]` | Young-family mortgage relief / loans given and received | lender, contract, interest paid |
| 13 `[verify]` | Non-taxable income and income taxed with final tax | type, amount |

## Mapping rules

- Fill only the appendices that match income actually received; Part III lists them.
- Each appendix row must trace to either an extracted document field or a user
  answer, with provenance stored (`source: document:<id>#field` or `answer:<key>`).
- Totals flow from appendices into Part IV. The form instructions define each
  transfer; encode them as declarative mappings in the tax-year form model.
- Corrective returns: before the deadline a new return simply replaces the old
  one; after it, a single corrective return is allowed within the year `[verify]`,
  then only via the NRA correction procedure (ДОПК чл. 103–104).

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

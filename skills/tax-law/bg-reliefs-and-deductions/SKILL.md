---
name: bg-reliefs-and-deductions
description: Bulgarian personal tax reliefs (данъчни облекчения, чл. 17–23 ЗДДФЛ) with conditions, limits and proof. Use when writing questionnaire branches that find money for the user, relief rules in the engine, or upload checklists.
---

# Tax reliefs

Reliefs are the product's main value for employees: the employer often did not
apply them, and the annual return is the only way to get the money back. Amounts
change with each State Budget Act — the table gives the mechanism; the rule pack
holds the amount for its year (2026: euro, `provisional` in parameters.yaml until the 2026 forms are out). `[verify]` =
confirm against the law. The 2025 amounts below are confirmed by Appendix 10 (образец 2010, 2025 edition, read November
2026). "Proof" says what goes with the return; the product keeps the rest as sources only.

| Relief | Law | Mechanism | Conditions | Proof |
| --- | --- | --- | --- | --- |
| Children | чл. 22в | Reduces the annual base by a fixed amount for 1, 2, 3+ minor children. For 2025: 6 000 / 12 000 / 18 000 лв (Appendix 10 Part VI rows 1–3); 2026: EUR 3 067.75 / 6 135.50 / 9 203.25 `[verify 2026]` | Child is a minor; claimant resident in BG or EU/EEA; the other parent does not use it for the year, except that the part above the claimant's bases may be used by the other parent in their own return (ал. 4, ал. 6, т. 1; together never more than the amount): that parent declares the full amount on Part VI rows 1–3, what the first parent used on row 4, the difference on row 5, and also files form 2005; claimant has no enforceable public debts | Declaration чл. 22в, ал. 8 (образец 2005) filled and signed by the **claimant** (children, other parent, role, residence) and attached, unless used in full through the employer |
| Children with disabilities | чл. 22г | Reduces the base by a fixed amount per child with ≥50% disability: 12 000 лв per child for 2025 (Appendix 10 Part VII row 2) | Valid ТЕЛК/НЕЛК decision; the same split with the other parent as for children (ал. 4; Part VII row 3 what the other parent used, row 4 = row 2 − row 3) | Declaration чл. 22г, ал. 7 (образец 2006) signed by the claimant and attached; the ТЕЛК/НЕЛК decision copy only when given to the employer |
| Reduced working capacity | чл. 18 | Reduces the base by 7 920 лв a year (2025, Appendix 10 Part I; EUR 4 049.43 for 2026 `[verify 2026]`), also in the year the decision starts and the year it ends | ≥50% reduced capacity by a decision in force | Not attached; the decision is kept |
| Voluntary pension insurance | чл. 19, ал. 1 | Deduct contributions up to 10% of the sum of the annual bases (Part IV row 1) | Personal contributions to a licensed fund | Not attached; the fund's certificate gives the amount (or certificate rows 8–9 when withheld by the employer) |
| Voluntary health and life insurance | чл. 19, ал. 1 | Deduct premiums up to 10% of the sum of the bases, a separate 10% from the pension one | Qualifying policies | Not attached; the insurer's certificate gives the amount |
| Bought-back pension service | чл. 20 | Deduct personal contributions under чл. 9а КСО paid in the year | Paid in the year | Not attached |
| Donations | чл. 22 | Deduct up to 5% (code 01: the list of чл. 22, ал. 1: medical and educational institutions, social services, religions, community centres, public-benefit organisations and others), 15% (code 02: culture) or 50% (code 03: the National Health Insurance Fund for children's treatment, the Assisted Reproduction Centre) of the sum of the bases; all together capped at 65% | Recipient is on the statutory list (or the same kind in the EU/EEA) | Copy of the document that the recipient is on the list and received the gift (attached, Appendix 10 Part IV); a legalised document and translation for an EU/EEA recipient |
| Young families, mortgage interest | чл. 22а | Deduct interest paid in the year on the first 100 000 лв (EUR 51 129.19) of the principal of a loan to buy a home, up to the sum of the bases | ал. 1: the contract signed by the claimant and/or the spouse (civil marriage); the claimant and/or the spouse under 35 at the contract date; the mortgaged home is the family's only home in the year (ownership counts, not use: neither spouse nor a minor child owns another home or a share of one, alone, jointly or in marital community; handbook fiche II.II.6 after ВАС 8612/2011 and 1765/2012); claimant resident in BG or EU/EEA. ал. 3: **only if the spouse does not use the relief for the year**, never split; if both use it, each owes the tax on their part (ал. 6). Not through the employer | Bank document of the interest on the first part of the principal (attached, Appendix 10 Part V; translated for an EU/EEA bank). Part V т. 6 asks the spouse's names and ЕГН/ЛНЧ, т. 2 the statement that the spouse will not use it |
| Cashless payments | чл. 22д | 1% of the tax on the total base (Part IV row 4), capped at 500 лв (2025; EUR 255.65 for 2026 `[verify 2026]`); Part IV row 5 | Income taxed on the total base received in the year; 100% of the cash income received by bank; cashless payments ≥80% of it; not through the employer | Declared in Appendix 10 Part X; nothing attached |
| Home improvement / repair | чл. 22е | Deduct labour paid for one home, up to 2 000 лв (EUR 1 022.58) per home, shared by co-owners (ал. 3) | ал. 1: owner or co-owner; home in BG; work done by **local persons** of BG or another EU/EEA state (a firm may do it); the home **not included in the enterprise of a person trading as a trader** under the Commercial Act (a condition on the home, not on the contractor); a document with the particulars of чл. 6, ал. 1 Закон за счетоводството plus proof of payment; claimant and whoever did the work **not related**. Not through the employer | Not attached (ал. 5: declared in Appendix 10 Part VIII); Part VIII asks each document's number, date, issuer, EIK/ЕГН and amount (т. 6.1–6.5), and the home's address (т. 3.1–3.5) |

## Questionnaire rules

- Ask about every relief of every user. Employees assume they have nothing to
  claim; that assumption is the product's opportunity.
- Children relief: one parent uses it for the year. Ask whether the other parent claims it (L1): "yes, in full" stops;
  "only part" (`partly`) is the parent who uses the remainder, and L1A / L1B ask what the first parent used (their
  Appendix 10 Part IX rows 7 / 8, column 4, employer part included). A first parent whose base runs out is told the
  remainder and the amount used (WARNING `relief_remainder_children` / `_disabled`); the remainder passes once, never back.
  The other parent's names are personal data and stay in "Your details" (form 2005).
- Young families: ask whether anyone in the family (the person, the spouse, a child under 18) owned another home or a share
  of one in the year (L7C) and whether the spouse will claim it for the year (L7B); "yes" or "not sure" to either leaves it
  out, each with its own warning (`relief_other_home`, `relief_spouse_claims`). The
  spouse's names and personal number (Part V т. 6) and the repaired home's address (Part VIII т. 3) are personal data:
  filing-service keeps them sealed in "Your details" (`spouse`, `repairedHome`); the engine gets the answers only.
- Home repair, related persons (L9G): § 1, т. 3 ДР ДОПК — spouses; relatives in the direct line without limit;
  collateral relatives up to the third degree; in-laws up to the second degree; employer and employee; partners; a person
  and a firm they manage or control, or hold more than 5% of its votes; persons one of whom made a gift to the other;
  and the other links of that point (commercial agent, common control).
- The "no enforceable public debts" condition blocks several reliefs. Ask
  early, and explain how to check on the NRA portal.
- Caps that depend on the annual base (10%, 65%) can only be computed after all
  income is known. The engine computes the allowed amount; the UI shows both
  "you paid" and "you can deduct".

Sources for чл. 22а (checked November 2026): Appendix 10 (образец 2010, 2025 edition) Part V т. 1 to 8 and its
instructions, the NRA handbook on ЗДДФЛ 2026, fiche II.II.6 (ал. 1 to 6 as quoted there). Related persons: § 1, т. 3 ДР
ДОПК as quoted in the NRA handbook on ЗКПО 2026, fiche XI.2 (lex.bg could not be read).

Sources for чл. 22в and 22г (checked November 2026, DX21): Appendix 10 (образец 2010, 2025 edition) Parts VI, VII and IX
with the instructions ("Когато размерът на данъчното облекчение … е по-висок от сумата на годишните данъчни основи на
декларатора, разликата може да се ползва от другия родител"; together never above the allowed amount); forms 2005 and 2006
(2025); the NRA handbook on ЗДДФЛ 2026, fiches II.II.7 (ал. 4, ал. 6, т. 1; the example 5000 EUR base, 6135.50 EUR relief,
1135.50 EUR for the other parent) and II.II.8 (чл. 22г, ал. 4). `[verify]`: the text compares the relief with the sum of
the bases; the engine passes on the part the base could not take after the earlier reliefs of чл. 21.

Sources for чл. 22е (checked November 2026): the law text as published by trudipravo.bg (consolidated ЗДДФЛ, ал. 1 т. 3,
4 and 6), Appendix 10 (образец 2010, 2025 edition) Part VIII т. 1 to 7, the NRA notice "Възстановяваме до 200 лв. данък след
ремонт в къщи" and the NRA handbook on ЗДДФЛ 2026, fiche II.II.10. The 2026 form must be re-checked when published.

## Engine rules

- Order of application follows the form instructions for the year; do not invent
  an order.
- A relief already applied by the employer (shown on `sb_45_1`) must not be
  applied twice. The employer certificate carries that field; extract it.
- Reliefs cannot make the base negative; unused relief is lost, not carried forward, except the children reliefs of a
  first parent, whose unused part the other parent may use in the same year (`remainder`).
- Every relief result carries: amount claimed, amount allowed, article, and the
  ids of the documents or answers that prove it.

---
name: bg-reliefs-and-deductions
description: Bulgarian personal tax reliefs (данъчни облекчения, чл. 17–23 ЗДДФЛ) with conditions, limits and proof. Use when writing questionnaire branches that find money for the user, relief rules in the engine, or upload checklists.
---

# Tax reliefs

Reliefs are the product's main value for employees: the employer often did not
apply them, and the annual return is the only way to get the money back. Amounts
change with each State Budget Act — the table gives the mechanism; the rule pack
holds the amount for its year. `[verify]` = confirm against the law.

| Relief | Law | Mechanism | Conditions | Proof |
| --- | --- | --- | --- | --- |
| Children | чл. 22в | Reduces the annual base by a fixed amount for 1, 2, 3+ minor children. For 2025: 6 000 лв for one child (12 000 / 18 000 for two / three+ `[verify]`). 2026 amounts in EUR `[verify]` | Child is a minor and EU/EEA resident; only one parent claims; claimant has no enforceable public debts | Declaration чл. 22в, ал. 8 signed by the other parent |
| Children with disabilities | чл. 22г | Reduces the base by a fixed amount per child with ≥50% disability | Valid ТЕЛК decision; one parent claims | ТЕЛК decision, declaration |
| Reduced working capacity | чл. 18 | Reduces the base by a fixed annual amount (7 920 лв pre-euro `[verify]`) | ≥50% reduced capacity, valid in the year | ТЕЛК decision |
| Voluntary pension insurance | чл. 19, ал. 1 | Deduct contributions up to 10% of the annual base | Personal contributions to a licensed fund | Fund certificate |
| Voluntary health and life insurance | чл. 19, ал. 2 | Deduct premiums up to 10% of the base | Qualifying policies | Insurer certificate |
| Bought-back pension service | чл. 20 | Deduct personal contributions paid for missing service years | Paid in the year | Payment document |
| Donations | чл. 22 | Deduct up to 5%, 15% or 50% of the base depending on the recipient; all together capped at 65% | Recipient is on the statutory list (health, education, charities; 50% for specific funds) | Donation contract and receipt |
| Young families, mortgage interest | чл. 22а | Deduct interest paid on the first 100 000 лв of a mortgage `[verify EUR amount]` | Married; one spouse under 35 at contract date; only family home | Bank certificate, marriage data |
| Cashless payments | чл. 22б | 1% of tax due, capped at 500 лв `[verify]` | 100% of income received by bank; ≥80% of spending cashless | Declared; bank statements on request |
| Home improvement / repair | чл. 22е `[verify]` | Deduct labour costs up to 2 000 лв | Home in BG, contractor is a registered person, documents issued | Invoices, сметка за изплатени суми |

## Questionnaire rules

- Ask about every relief of every user. Employees assume they have nothing to
  claim; that assumption is the product's opportunity.
- Children relief is all-or-nothing per child between parents. Ask whether the
  other parent claimed it through their employer; if yes, stop.
- The "no enforceable public debts" condition blocks several reliefs. Ask
  early, and explain how to check on the NRA portal.
- Caps that depend on the annual base (10%, 65%) can only be computed after all
  income is known. The engine computes the allowed amount; the UI shows both
  "you paid" and "you can deduct".

## Engine rules

- Order of application follows the form instructions for the year; do not invent
  an order.
- A relief already applied by the employer (shown on `sb_45_1`) must not be
  applied twice. The employer certificate carries that field; extract it.
- Reliefs cannot make the base negative; unused relief is lost, not carried forward.
- Every relief result carries: amount claimed, amount allowed, article, and the
  ids of the documents or answers that prove it.

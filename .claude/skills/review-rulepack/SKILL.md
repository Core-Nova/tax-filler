---
name: review-rulepack
description: Judgement review of tax rule packs, jurisdiction adapters, tax-law skills and golden cases, and of escalated findings about tax rules in service code: tax-year logic in packs, decimal money, currency from pack.yaml, golden cases. Used on escalation by /review.
---

# Review rule packs (escalation target)

Used by the `rule-pack-reviewer` agent (Sonnet 5.5, read-only). It reviews folders of packs directly and
decides escalated findings about tax rules. Read `skills/tax-law/bg/tax-overview/SKILL.md` first, then the topic
skill it links for the rows or rates in question; then
[review-agents.md](../../../docs/engineering/review-agents.md) sections 1, 4 and 5 and
[code-guidelines.md](../../../docs/engineering/code-guidelines.md) section 7. The tax-law skills are engineering
reference, not legal advice.

## Commands (no other command)

| What                               | Command                 |
| ---------------------------------- | ----------------------- |
| Pack structure, flatten and schema | `pnpm rulepacks:check`  |
| Golden cases                       | `pnpm rulepacks:golden` |

Scope: `services/tax-engine/src/main/resources/rulepacks/**`, `jurisdictions/*` packs and adapters,
`skills/tax-law/**`, golden cases.

## What to check

- Tax-year-dependent logic lives in packs, never in service code: a rate, threshold, deadline or year literal
  in Kotlin, TypeScript or Python code outside a pack is `critical` (`NN-pack-only`).
- Money is decimal (`BigDecimal`, decimal strings); currency comes from `pack.yaml` (`NN-money-decimal`,
  `NN-currency-pack`): `Double`, `Float` or `number` for money is `critical`.
- Every changed rate or threshold has a golden case (`rulepack:golden-missing`, `major`).
- The pack agrees with the topic skill (value, year, row of form 2001): a difference is `critical` if the pack
  is wrong, `minor` if the skill is stale.
- An item marked `[verify]` in a skill is reported as `info`, never as an error, and never "fixed" from memory:
  it must be checked against primary sources.

## Decide each escalated finding

Confirm, downgrade, refine or dismiss as in [review-architecture](../review-architecture/SKILL.md) ("Decide each
escalated finding"): a confirmed or refined finding has `agent` = `rule-pack-reviewer` and `escalatedFrom` = the
raising agent; a dismissal is a line in `summary.text`.

## The report

Return one `json` block in the RA05 format (see [review-kotlin](../review-kotlin/SKILL.md), "The report", block
1). When you review a pack folder directly there is no `escalatedFrom`. Quote rules and positions, never
taxpayer data, and no fixture-like identifiers.

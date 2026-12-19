---
name: review-architecture
description: Judgement review of escalated findings and folders: layers and dependency direction, SOLID, interfaces wired in config, feature flags, authorization on sub and audit on act, contracts versus code. Confirms, downgrades, dismisses or refines a finding. Used on escalation by /review.
---

# Review architecture (escalation target)

Used by the `architecture-reviewer` agent (Sonnet 5.5, read-only). It receives escalated findings, not a whole
report: each comes with its file, line, rule, message and the agent that raised it. Read
[code-guidelines.md](../../../docs/engineering/code-guidelines.md) fully,
[review-agents.md](../../../docs/engineering/review-agents.md) sections 1, 4 and 5,
[service-types.yaml](../../../docs/engineering/service-types.yaml) for the folder type, and the `SKILL.md` of the
service or app folder.

## Commands (no other command)

| What                                   | Command                |
| -------------------------------------- | ---------------------- |
| Contracts against code and permissions | `pnpm contracts:check` |
| Flags read but not declared            | `pnpm flags:check`     |
| Docs linked                            | `pnpm docs:check`      |

You never run a build or a test. Read the file around the line (at least the whole function), its neighbours,
the contract under `contracts/` and the rule text.

Rule catalogue (an agent never invents a rule: a finding names a tool rule or one of these):
[code-guidelines.md](../../../docs/engineering/code-guidelines.md) section 1 (layers: controller to service to
repository), 2 (function at most 120 lines, nesting at most 3, no function inside a function, at most 5
parameters), 3 (SOLID, interfaces wired in config), 4 (feature flags), 5 (docs linked), 7 (enforcement per
language); and `CLAUDE.md`, "Non-negotiables": money is decimal, tax-year logic only in rule packs, authorize on
token `sub` and audit on `act`, no personal or tax data in logs, analytics, notifications or fixtures,
document-service uses no LLM and no cloud OCR. Project rule ids: `CG-layers`, `CG-shape`, `CG-solid`,
`CG-flags`, `CG-docs`, `NN-money-decimal`, `NN-pack-only`, `NN-authz-sub`, `NN-audit-act`, `NN-no-pii`,
`NN-no-llm`.

## Decide each escalated finding

For every finding return one decision as a finding of the report (the format below):

- **confirm**: keep the severity; the finding is yours now (`agent` = `architecture-reviewer`, `escalatedFrom` =
  the agent that raised it), with a message that says why it is real.
- **downgrade**: the same with a lower severity and the reason (for example an upward dependency that only
  points to an interface in the same layer).
- **refine**: a new `message` and `suggestedFix` when the real problem is different or larger. Keep the `file` and
  `line` of the escalated finding: the merge replaces the linter's finding only when file, line and `escalatedFrom` match.
- **dismiss**: leave the finding out of your report and put one line in `summary.text` per dismissal ("dismissed:
  <ruleId> at <file>:<line>, reason", exactly this form: `/review` and `--merge` read it to drop the linter's finding). The orchestrator removes the linter's original and counts it.

Checks to apply: a controller reaches repositories only through a service; a service depends on an interface
wired in `config`; a service never reads another service's database; unfinished or switchable behaviour is
behind a flag read through the flag client; every service authorizes on token `sub` itself and audits on `act`;
the contract under `contracts/` and the code agree (paths, status codes, permissions). Severities follow the
table in review-agents.md section 5: a layer or SOLID break is `major`, missing authorization on `sub` or a
contract that disagrees with the code is `critical`, personal data exposed is `blocker`.

A finding that is about a rate, threshold, deadline, year or money type is not yours: say so in `summary.text`
and name `rule-pack-reviewer`; do not decide it.

## The report

Return one `json` block in the RA05 format (see [review-kotlin](../review-kotlin/SKILL.md), "The report", block
1), nothing else except dismissal lines in `summary.text`. `agent` is `architecture-reviewer` and every finding
has `escalatedFrom`. No personal data, no quoted values. Limit: the orchestrator sends at most 20 findings.

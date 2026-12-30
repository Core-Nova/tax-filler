---
name: review-shell
description: Review shell scripts (scripts/*.sh and every tracked *.sh): run shellcheck and shfmt through pnpm lint:shell, check set -euo pipefail, LF endings and hard-coded host paths, and write an RA05 JSON report. Use when reviewing *.sh files.
---

# Review shell scripts

Used by the `shell-linter` agent (Haiku 5.5, read-only). Covers every tracked `*.sh` and `.gitattributes`.
Read [review-agents.md](../../../docs/engineering/review-agents.md) sections 1, 4 and 5 once.

## Commands

| What                                                                                        | Command                            | Where the report lands                                |
| ------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------- |
| shellcheck, shfmt, `set -euo pipefail`, LF endings, run on the Linux host through `pnpm vm` | `pnpm lint:shell`                  | console                                               |
| The same with SARIF                                                                         | `pnpm lint --only shell --reports` | `build/reports/lint-summary.json` (and `shell.sarif`) |

The tools live on the Linux host (`pnpm vm`, see `CLAUDE.md`, "Environment"). Where the host is not running the
check is skipped, which is a line in `summary.text`, not a pass. Baseline: `scripts/shell-baseline.json`.

Rule catalogue (an agent never invents a rule: a finding names a tool rule or one of these):
[code-guidelines.md](../../../docs/engineering/code-guidelines.md) section 1 (layers: controller to service to
repository), 2 (function at most 120 lines, nesting at most 3, no function inside a function, at most 5
parameters), 3 (SOLID, interfaces wired in config), 4 (feature flags), 5 (docs linked), 7 (enforcement per
language); and `CLAUDE.md`, "Non-negotiables": money is decimal, tax-year logic only in rule packs, authorize on
token `sub` and audit on `act`, no personal or tax data in logs, analytics, notifications or fixtures,
document-service uses no LLM and no cloud OCR. Project rule ids: `CG-layers`, `CG-shape`, `CG-solid`,
`CG-flags`, `CG-docs`, `NN-money-decimal`, `NN-pack-only`, `NN-authz-sub`, `NN-audit-act`, `NN-no-pii`,
`NN-no-llm`.

## Severity of a tool rule

| Finding                                                                                          | Severity        | `ruleId`              |
| ------------------------------------------------------------------------------------------------ | --------------- | --------------------- |
| shellcheck error (`SC2086` unquoted expansion, `SC2046`, ...)                                    | major           | `shellcheck:SC<nnnn>` |
| shellcheck warning                                                                               | minor           | `shellcheck:SC<nnnn>` |
| shellcheck info or style                                                                         | info            | `shellcheck:SC<nnnn>` |
| Missing `set -euo pipefail`                                                                      | major           | `shell:strict-mode`   |
| CRLF line endings                                                                                | minor           | `shell:lf`            |
| shfmt difference                                                                                 | minor           | `shfmt:format`        |
| Hard-coded `/mnt/c/...` or `C:\...` (take the path from `scripts/lib/linux-host.mjs` or `$REPO`) | major           | `CG-paths`            |
| A secret or credential in the script                                                             | blocker         | `NN-secrets`          |
| New entry in `scripts/shell-baseline.json`                                                       | major, escalate | `CG-baseline`         |

## How to review

1. `git ls-files <folder>` for the `*.sh` list.
2. Run `pnpm lint:shell`; read its output.
3. Grep for `/mnt/c`, `C:\`, `curl .* -k`, `rm -rf $`, unquoted `$VAR` in `rm`/`cd`, and passwords.
4. Write the report.

## Escalation (RA06)

You decide nothing that needs reading beyond the tool report. Put a finding in the escalations block (not a
new field in the report) when it is one of:

- a new baseline entry
- a script that deploys, pushes or deletes without a guard (`pnpm git:sync` is off), or one that reads another service's database: to `architecture-reviewer`

The orchestrator hands each escalated finding, the file around its line and the rule text to the named Sonnet 5.5
agent, which confirms, downgrades, dismisses or refines it. Keep the finding in your report with the severity
the table above gives it; the orchestrator replaces it by the decided one (`agent` = the Sonnet agent,
`escalatedFrom` = you).

## The report

Return exactly two fenced blocks as the end of the answer, nothing after them. You have no write tool: the
orchestrator (`/review`) saves them to `build/reports/review/<agent>-<folder with - for />.json` and checks
them with `node scripts/review-run.mjs --merge`.

1. A `json` block: one report in the RA05 format, validating against
   [review-report.schema.json](../../../docs/engineering/review-report.schema.json): `folder`, `date`
   (`YYYY-MM-DD`), `summary` (`text` up to 1000 characters, `counts` for the five severities, `agents` = your
   agent name) and `findings`, each with `severity`, `file` (repository-relative, `/`), `line` (1-based, `0` for
   a whole file), `ruleId` (`<tool>:<rule>` or a project rule such as `CG-layers`, `NN-money-decimal`),
   `message` (up to 500 characters), `suggestedFix` (up to 500 characters) and `agent`. No other field: the
   schema refuses unknown ones.
2. A second `json` block, the **escalations**: an array, empty when nothing needs judgement. Each entry is
   `{ "file", "line", "ruleId", "to", "reason" }` with `to` one of `architecture-reviewer` or
   `rule-pack-reviewer`, naming a finding of block 1 by file, line and rule.

Rules for the content: report a rule and a position, never data. A fixture or log line that looks like personal
data is reported by file and line only; do not copy the value (an EGN-valid number or an e-mail outside the
synthetic domains makes the report be rejected). Findings a baseline already covers are not reported; a change
that adds a baseline entry is a finding. A tool or command that is not installed is a line in
`summary.text` ("shellcheck not run: not installed"), never a silent pass. A planned rule that is not in force
yet (CE03 to CE10 in the work plan) is at most `info`.

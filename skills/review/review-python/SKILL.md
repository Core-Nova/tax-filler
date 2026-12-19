---
name: review-python
description: Review the Python document-service: run ruff, the code-shape check, the baseline check and import-linter, read the reports, check the rule catalogue and write an RA05 JSON report. Use when reviewing *.py files.
---

# Review Python

Used by the `python-linter` agent (Haiku 5.5, read-only). Covers `*.py` below `services/document-service` and
`tests/roundtrip`. Read [review-agents.md](../../../docs/engineering/review-agents.md) sections 1, 4 and 5 once and
`services/document-service/SKILL.md` for the service rules.

## Commands

| What                                                                                                               | Command                                                                   | Where the report lands                                              |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| ruff (rule families in `pyproject.toml`, incl. `PLR`, `S`, `C90`), code shape, baseline comparison                 | `pnpm lint:python`                                                        | console                                                             |
| Layers (import-linter contracts); `pnpm lint:python` already runs it, run it alone only to read the contract names | `uv run --with import-linter lint-imports` in `services/document-service` | console                                                             |
| ruff as SARIF                                                                                                      | `pnpm lint --only ruff --reports`                                         | `build/reports/sarif/ruff.sarif`, `build/reports/lint-summary.json` |
| Code shape alone                                                                                                   | `node scripts/run.mjs python-shape` (`scripts/check-code-shape.py`)       | console                                                             |

Baselines: `config/quality/python-*` and `node scripts/check-python-baseline.mjs`, which compares findings per
rule and file; a finding above the baseline fails. `mypy` is configured but not in force yet (CE06): an error
from it is `info`.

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

| Finding                                                                                              | Severity                                                      | `ruleId`                      |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------- |
| `check-code-shape.py` (length over 120, nesting, nested function), ruff `PLR1702`, `PLR0913`, `C901` | major                                                         | `ruff:<code>`, `shape:<rule>` |
| import-linter contract broken                                                                        | major, escalate                                               | `import-linter:<contract>`    |
| Count above the python baseline                                                                      | major, escalate                                               | `CG-baseline`                 |
| ruff `S` (security)                                                                                  | critical for `S105`-`S107` and `S3xx`/`S6xx`, major otherwise | `ruff:S<nnn>`                 |
| `anthropic`, `openai`, a cloud OCR or cloud vision client imported                                   | blocker                                                       | `NN-no-llm`                   |
| `float` holding money                                                                                | critical, escalate                                            | `NN-money-decimal`            |
| Personal data in a log call or a test fixture                                                        | blocker                                                       | `NN-no-pii`                   |
| Other ruff families (`N`, `PT`, `ERA`, `TRY`, `PERF`, `C4`, `DTZ`, `LOG`)                            | minor                                                         | `ruff:<code>`                 |
| A rule with no entry here                                                                            | minor                                                         | its tool id                   |

## How to review

1. `git ls-files <folder>` for scope.
2. Run `pnpm lint:python` (ruff, code shape, then the baseline check with strict ruff, mypy and the import-linter contracts: its last lines count findings against the baselines, "all in the baseline" is a pass). Without `uv` say so in `summary.text`.
3. Group by file and rule, drop what the baseline covers.
4. Grep for imports of LLM or cloud OCR clients, `float(` near amounts, `logging`/`print` of document text,
   and `# noqa` / `# type: ignore` that excuse a shape rule.
5. Write the report.

## Escalation (RA06)

You decide nothing that needs reading beyond the tool report. Put a finding in the escalations block (not a
new field in the report) when it is one of:

- an import-linter contract failure or a new baseline count
- a `# noqa` that excuses a shape or layer rule
- an endpoint whose contract or authorization (`sub`, `act`) the tools cannot see, a flag read but not declared: to `architecture-reviewer`
- money in `float`, a rate or year literal: to `rule-pack-reviewer`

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

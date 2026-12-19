---
name: test-audit
description: Audit test sources of every language: run the test-quality check (sleeps, real clocks, personal-data-looking fixtures, unowned skips) and the test inventory, check the testing strategy, and write an RA05 JSON report. Use when reviewing src/test, tests/, *.test.* or *.spec.* files.
---

# Audit tests

Used by the `test-auditor` agent (Haiku 5.5, read-only). Covers test sources of every language: `src/test/**`,
`tests/`, `*.test.*`, `*.spec.*`, `packages/e2e` (the classification of `scripts/test-quality.mjs`). Read
[skills/design/testing/SKILL.md](../../design/testing/SKILL.md) and
[review-agents.md](../../../docs/engineering/review-agents.md) sections 1, 4 and 5 once. Do not run the tests
themselves.

## Commands

| What                                                                                                                | Command                                   | Where the report lands                                 |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------ |
| Sleeps, real clocks, fixtures that look like personal data, quarantined or skipped tests without an owner           | `pnpm test:quality`                       | console; baseline `scripts/test-quality-baseline.json` |
| Which tests exist per service and level: read the committed file, do not run `pnpm test:inventory` (it rewrites it) | Read `docs/engineering/test-inventory.md` | the file                                               |
| The same with the rest of the lint                                                                                  | `pnpm lint --only test-quality --reports` | `build/reports/lint-summary.json`                      |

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

| Finding                                                                                                                           | Severity        | `ruleId`                  |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------- |
| `fixture`: a valid EGN, IBAN or an e-mail outside the synthetic domains in a fixture (report file and line only, never the value) | blocker         | `test-quality:fixture`    |
| `sleep`: a fixed sleep in a test                                                                                                  | major           | `test-quality:sleep`      |
| `clock`: a real clock in a test                                                                                                   | major           | `test-quality:clock`      |
| `quarantine`: a skip or `@Disabled` without an owner                                                                              | major           | `test-quality:quarantine` |
| A count above `scripts/test-quality-baseline.json`                                                                                | major, escalate | `CG-baseline`             |
| A tax rule or an authorization check with no test in the inventory                                                                | major, escalate | `testing:gap`             |
| Level or placement that disagrees with the testing pyramid                                                                        | minor           | `testing:pyramid`         |

## How to review

1. `git ls-files <folder>` for the test files; run `pnpm test:quality` (repository-wide: keep the findings under the folder) and read `docs/engineering/test-inventory.md`. Never run `pnpm test:inventory`: it writes that file.
2. Read the output; drop what the baseline covers.
3. Check that a changed rate or threshold has a golden case, and that an endpoint has an authorization test
   for the wrong person (the two release-blocking kinds in the testing skill).
4. Write the report.

## Escalation (RA06)

You decide nothing that needs reading beyond the tool report. Put a finding in the escalations block (not a
new field in the report) when it is one of:

- a skip with an owner (is the owner and the date still valid?)
- a missing authorization test: to `architecture-reviewer`
- a missing golden case for a changed rate or threshold: to `rule-pack-reviewer`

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

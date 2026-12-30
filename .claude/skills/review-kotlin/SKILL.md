---
name: review-kotlin
description: Review a Kotlin folder (services, libs, jurisdictions): run ktlint, detekt and the ArchUnit tests, read the reports, check the rule catalogue and write an RA05 JSON report. Use when reviewing *.kt or *.kts files.
---

# Review Kotlin

Used by the `kotlin-linter` agent (Haiku 5.5, read-only). Covers `*.kt` and `*.kts` below `services/*`, `libs/*`
and `jurisdictions/*`. Read [review-agents.md](../../../docs/engineering/review-agents.md) sections 1, 4 and 5 once.

## Commands

Run one Gradle command at a time (one shared daemon). Scope to the module; the Windows form is
`.\gradlew.bat`, on macOS and Linux `./gradlew`:

| What                                                                          | Command                                                                     | Where the report lands                                                                |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Format (ktlint) and static rules (detekt, incl. the custom `NoLocalFunction`) | `.\gradlew.bat :<kind>:<name>:ktlintCheck :<kind>:<name>:detekt --continue` | `<module>/build/reports/ktlint/` and `<module>/build/reports/detekt/detekt.sarif`     |
| Layers (ArchUnit via `assertArchitecture(ServiceType.<type>, ...)`)           | `.\gradlew.bat :<kind>:<name>:test --tests '*ArchitectureTest*'`            | `<module>/build/test-results/test/*.xml`                                              |
| Contract wiring                                                               | `pnpm contracts:check`                                                      | console                                                                               |
| Every module at once, with SARIF (whole repository: not for one folder)       | `pnpm lint --only ktlint,detekt --reports`                                  | `build/reports/sarif/ktlint.sarif`, `detekt.sarif`, `build/reports/lint-summary.json` |

`<kind>` is `services`, `libs` or `jurisdictions`. Read the SARIF or XML with Read; do not paste it into the
report. Baseline: `detekt-baseline.xml` of the module.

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

| Finding                                                                                 | Severity           | `ruleId`                         |
| --------------------------------------------------------------------------------------- | ------------------ | -------------------------------- |
| detekt `LongMethod`, `NestedBlockDepth`, `NoLocalFunction`, `LongParameterList`         | major              | `detekt:<Rule>`                  |
| ArchUnit test failure (layer or dependency direction)                                   | major, escalate    | `archunit:<test name>`           |
| New entry in `detekt-baseline.xml`                                                      | major, escalate    | `CG-baseline`                    |
| `Double` or `Float` holding money, found by reading                                     | critical, escalate | `NN-money-decimal`               |
| Rate, threshold, deadline or year literal in service code                               | critical, escalate | `NN-pack-only`                   |
| `@Suppress` of a detekt shape rule (for example `LongParameterList` on a wiring method) | minor, escalate    | `CG-shape`                       |
| ktlint, other detekt rules                                                              | minor              | `ktlint:<rule>`, `detekt:<Rule>` |
| A rule with no entry here                                                               | minor              | its tool id                      |

## How to review

1. `git ls-files <folder>` for scope; find the module (nearest `build.gradle.kts`).
2. Run the commands above for that module; if Gradle is not available say so in `summary.text` and review by
   reading only, at `info`.
3. Read the reports, group by file and rule, drop what the baseline covers.
4. Grep main sources for `Double`, `Float`, `BigDecimal` misuse in money paths, tax-looking literals and logging
   of request bodies (not a year range that bounds an input, such as `2000..2100`, and not literals in tests or fakes: those are not tax-year logic); add them as findings with the severities above.
5. Write the report.

Never run the whole-repository `pnpm lint` or a root `gradlew build` for one folder. `pnpm contracts:check` is
repository-wide: report only findings whose file is in the folder and name an unrelated failure in `summary.text`
("contracts:check not clean outside this folder").

## Escalation (RA06)

You decide nothing that needs reading beyond the tool report. Put a finding in the escalations block (not a
new field in the report) when it is one of:

- an ArchUnit failure: is the dependency really upward?
- a new baseline entry, or a `@Suppress` that excuses a shape rule
- a `@Disabled` test with an owner
- a controller calling a client or repository directly, a flag read but not declared, an endpoint whose contract or authorization (`sub`, `act`) the tools cannot see: to `architecture-reviewer`
- a rate, threshold, deadline or year literal in service code, money in `Double` or `Float`, any finding in a rule pack or adapter: to `rule-pack-reviewer`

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

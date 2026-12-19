---
name: review-typescript
description: Review a TypeScript or JavaScript folder (BFF, client, admin, packages): run ESLint, Prettier, dependency-cruiser and the type check, read the reports, check the rule catalogue and write an RA05 JSON report. Use when reviewing *.ts, *.tsx, *.js or *.mjs files.
---

# Review TypeScript

Used by the `typescript-linter` agent (Haiku 5.5, read-only). Covers `*.ts`, `*.tsx`, `*.js`, `*.mjs` below
`apps/bff`, `apps/client`, `apps/admin`, `packages/*` and `scripts/*.mjs`. Read
[review-agents.md](../../../docs/engineering/review-agents.md) sections 1, 4 and 5 once.

## Commands

| What                                                                                       | Command                                                                     | Where the report lands                                                |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ESLint (shape rules, SonarJS, import cycles, hooks, a11y, with `eslint-suppressions.json`) | `pnpm exec eslint <folder>` from the repository root                        | console; JSON with `pnpm exec eslint <folder> --format json`          |
| Format                                                                                     | `pnpm exec prettier --check <folder>`                                       | console                                                               |
| Layers of the BFF (`routes/ -> services/ -> clients/`)                                     | `pnpm --filter @taxfiller/bff exec depcruise src`                           | console                                                               |
| Types                                                                                      | `pnpm --filter @taxfiller/<pkg> typecheck` where the package has the script | console; baseline `scripts/tsc-baseline.json`                         |
| All packages at once, with SARIF (whole repository: not for one folder)                    | `pnpm lint --only eslint,prettier,typecheck,depcruise --reports`            | `build/reports/sarif/eslint.sarif`, `build/reports/lint-summary.json` |

Run ESLint from the repository root only: `eslint-suppressions.json` is read from the directory ESLint starts in, so
`pnpm --filter <pkg> exec eslint .` ignores the baseline and reports every frozen finding (1326 for `apps/bff` on
2026-12-20) as new. A run that reports hundreds of findings in a folder that `pnpm lint` passes is that mistake.

Baselines: `eslint-suppressions.json`, `scripts/tsc-baseline.json`, `scripts/knip-baseline.json` (unused code,
`pnpm lint:knip`).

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

| Finding                                                                                               | Severity           | `ruleId`           |
| ----------------------------------------------------------------------------------------------------- | ------------------ | ------------------ |
| `max-lines-per-function` 120, `max-depth` 3, `max-params` 5, `no-restricted-syntax` (nested function) | major              | `eslint:<rule>`    |
| dependency-cruiser rule violation (layer, cycle)                                                      | major, escalate    | `depcruise:<rule>` |
| New entry in `eslint-suppressions.json` or a tsc baseline                                             | major, escalate    | `CG-baseline`      |
| TypeScript error                                                                                      | major              | `tsc:TS<code>`     |
| `Number` arithmetic on money in a service or BFF route                                                | critical, escalate | `NN-money-decimal` |
| Tax rate, threshold or year literal in code                                                           | critical, escalate | `NN-pack-only`     |
| A route without an authorization check on token `sub`                                                 | critical, escalate | `NN-authz-sub`     |
| Personal data in a `console`, logger or analytics call                                                | blocker            | `NN-no-pii`        |
| Prettier, SonarJS, jsx-a11y, React Native style, knip                                                 | minor              | `<tool>:<rule>`    |
| A rule with no entry here                                                                             | minor              | its tool id        |

## How to review

1. `git ls-files <folder>` for scope; find the package.
2. Run the commands for that package. Prettier on the changed paths only.
3. Read the output, group by file and rule, drop what the baselines cover.
4. Grep for `console.`, `fetch(` in components, money maths with `Number`/`parseFloat`, tax-looking literals
   (`0.1`, `10 %` thresholds, `2026`), `eslint-disable` and `@ts-ignore`.
5. Write the report.

## Escalation (RA06)

You decide nothing that needs reading beyond the tool report. Put a finding in the escalations block (not a
new field in the report) when it is one of:

- a depcruise or import-cycle hit: is the dependency really upward?
- a new suppression or baseline entry, an `eslint-disable` that excuses a shape rule
- a route calling a client directly, a flag read but not declared, an endpoint whose contract or authorization (`sub`, `act`) the tools cannot see: to `architecture-reviewer`
- a rate, threshold, deadline or year literal, money as `number`: to `rule-pack-reviewer`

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

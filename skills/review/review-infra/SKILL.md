---
name: review-infra
description: Review infrastructure and documents (deploy, contracts, .github, docker-compose, Dockerfiles, YAML, Markdown): run the Kubernetes, Docker, workflow, Markdown, secret and dependency checks, and write an RA05 JSON report. Use when reviewing *.yaml, *.yml, Dockerfile*, *.md or deploy and contracts folders.
---

# Review infrastructure and documents

Used by the `infra-linter` agent (Haiku 5.5, read-only). Covers `deploy/`, `contracts/`, `.github/`,
`docker-compose.yml`, `Dockerfile`s, YAML and Markdown, and secrets and dependencies over the whole change. Read
[review-agents.md](../../../docs/engineering/review-agents.md) sections 1, 4 and 5 once.

## Commands

| What                                           | Command                                                                           | Where the report lands                                           |
| ---------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Render and validate the overlays (kubeconform) | `pnpm k8s:render`, `pnpm k8s:check` (needs the Linux host)                        | console                                                          |
| Dockerfiles (hadolint)                         | `pnpm lint:docker`                                                                | console                                                          |
| Kubernetes manifests                           | `pnpm lint:k8s`                                                                   | console                                                          |
| GitHub workflows                               | `pnpm lint:workflows`                                                             | console                                                          |
| Markdown                                       | `pnpm lint:md`                                                                    | console                                                          |
| Secrets (gitleaks)                             | `pnpm check:secrets`                                                              | console                                                          |
| Dependencies (osv-scanner)                     | `pnpm scan:deps`                                                                  | console                                                          |
| Docs linked and links valid                    | `pnpm docs:check`                                                                 | console                                                          |
| Contracts                                      | `pnpm contracts:check`                                                            | console                                                          |
| Several at once, with SARIF                    | `pnpm lint --only docker,k8s,workflows,markdown,secrets,contracts,docs --reports` | `build/reports/sarif/*.sarif`, `build/reports/lint-summary.json` |

Every command above checks the whole repository, not a folder. For a service or app folder run once, as one
`pnpm lint --only docker,markdown,docs,secrets --reports`, keep the findings whose file is under the folder and
say in `summary.text` which checks were left out ("k8s not run: folder has no manifests"). `k8s:*` and `lint:k8s`
are for `deploy/`, `lint:workflows` for `.github/`, `contracts:check` for `contracts/` and API changes, `scan:deps`
(network, osv-scanner) only when a lockfile or build file of the folder changed. A clean run is zero findings.

Overlays are generated: a finding in `deploy/k8s/overlays` is fixed in `scripts/k8s-gen-overlays.mjs`, say so in
`suggestedFix`. Credentials are in git-ignored `*.env` files; never open or quote them.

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

| Finding                                                                 | Severity           | `ruleId`            |
| ----------------------------------------------------------------------- | ------------------ | ------------------- |
| gitleaks hit (secret)                                                   | blocker            | `gitleaks:<rule>`   |
| osv-scanner: vulnerable dependency with a fix                           | critical           | `osv:<id>`          |
| Contract disagrees with the code or with `contracts/permissions`        | critical, escalate | `contracts:<check>` |
| kubeconform or `k8s:check` failure, workflow lint error, hadolint error | major              | `<tool>:<rule>`     |
| Workflow that pushes or deploys (CI never deploys or pushes)            | major, escalate    | `CG-ci-no-push`     |
| Hand-edited generated overlay                                           | major              | `CG-generated`      |
| README or SKILL.md not linked from `docs/README.md`, broken link        | minor              | `docs:check`        |
| Markdown lint, hadolint warning                                         | minor              | `<tool>:<rule>`     |
| A rule with no entry here                                               | minor              | its tool id         |

## How to review

1. `git ls-files <folder>` for scope; pick the commands for the file types present.
2. Run them (the Linux host must be up for `k8s:*`; otherwise say so in `summary.text`).
3. Read the output; never repeat a secret value, report file and line only.
4. Write the report.

## Escalation (RA06)

You decide nothing that needs reading beyond the tool report. Put a finding in the escalations block (not a
new field in the report) when it is one of:

- a contract change whose code or authorization (`sub`, `act`) you cannot compare with a tool
- a manifest that lets one service reach another's database, or exposes an admin route without the address allow list: to `architecture-reviewer`
- a finding in `skills/tax-law` or a rule pack file that is Markdown or YAML: to `rule-pack-reviewer`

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

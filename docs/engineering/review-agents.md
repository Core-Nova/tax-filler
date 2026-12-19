# Review agents

The roster of agents that review code in this repository, what each covers, which model runs it and what it may
do (RA01), and the format of the report they produce (RA05). The agents are built in steps RA02 to RA08 of the
work plan; this document is the design they are built from. The rules the agents check are in
[coding-excellence.md](coding-excellence.md) and [code-guidelines.md](code-guidelines.md), the folder types in
[service-types.yaml](service-types.yaml). An agent never invents a rule: a finding names a tool rule or a rule
from those documents (or from `CLAUDE.md`, "Non-negotiables").

## 1. Principles

- **Tools first, judgement second.** A linter run is cheap and exact, so a small model starts it and reads the
  report. Only what no tool can decide (layer intent, a rule that is respected in letter and broken in spirit,
  a tax rule) goes to a judgement agent.
- **Read-only.** An agent reads files and runs the lint commands listed for it. It has no edit, write or commit
  tools, runs no `git` command that changes state and never touches the network except through the listed
  commands. It proposes a fix in the report; a person or a build agent applies it.
- **Baselines are respected.** A finding already covered by a baseline (`detekt-baseline.xml`,
  `eslint-suppressions.json`, `code-shape-baseline.txt`, `scripts/shell-baseline.json`,
  `scripts/test-quality-baseline.json`) is not reported again; a change that adds to a baseline is a finding.
- **No personal data in a report.** Reports quote a rule and a position, not data. A fixture that looks like a
  real identifier is reported by file and line only (the check is in section 6).

## 2. Roster

Models: **Haiku 5.5** (`claude-haiku-5-5`) for agents whose work is to run a linter and sort its output;
**Sonnet 5.5** (`claude-sonnet-5-5`) for agents that read code and decide.

Each agent has one skill (RA02, [skills/review/](../../skills/review)`<skill>/SKILL.md`) that holds the commands,
the rule table, the severity table, the escalation table and the report instructions for its area; the agent
definition (RA03, [tools/review/agents/](../../tools/review/agents)`<agent>.md`) holds the model and the tool list.
Both are installed into `.claude/` (section 8). The two Sonnet agents have skills too (`review-architecture`,
`review-rulepack`), so every agent has exactly one.

| Agent                   | Folders and types covered                                                                                                                                                              | Model                            | Tools (read-only, plus)                                                                                                                                                                                               | Skill                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `kotlin-linter`         | `services/*` (REST service, rules engine, gateway config excluded), `libs/*`, `jurisdictions/*`: `*.kt`, `*.kts`                                                                       | Haiku 5.5 (`claude-haiku-5-5`)   | Read, Grep, Glob; `.\gradlew.bat :<module>:ktlintCheck :<module>:detekt :<module>:test --tests '*ArchTest*'` (ktlint, detekt, ArchUnit), `pnpm contracts:check`                                                       | `review-kotlin`       |
| `typescript-linter`     | `apps/bff` (BFF), `apps/client`, `apps/admin` (client app), `packages/*` (library): `*.ts`, `*.tsx`, `*.js`, `*.mjs`                                                                   | Haiku 5.5 (`claude-haiku-5-5`)   | Read, Grep, Glob; `pnpm --filter @taxfiller/<pkg> exec eslint .`, `pnpm exec prettier --check <paths>`, `pnpm --filter @taxfiller/bff exec depcruise src`                                                             | `review-typescript`   |
| `python-linter`         | `services/document-service` (REST service and worker): `*.py`                                                                                                                          | Haiku 5.5 (`claude-haiku-5-5`)   | Read, Grep, Glob; `pnpm lint:python` (ruff, `scripts/check-code-shape.py`), `uv run --with import-linter lint-imports` in the service folder                                                                          | `review-python`       |
| `shell-linter`          | `scripts/` (scripts type) and every tracked `*.sh`                                                                                                                                     | Haiku 5.5 (`claude-haiku-5-5`)   | Read, Grep, Glob; `pnpm lint:shell` (shellcheck, shfmt, `set -euo pipefail`, LF endings, run on the Linux host through `pnpm vm`)                                                                                     | `review-shell`        |
| `infra-linter`          | `deploy/`, `contracts/`, `.github/`, `docker-compose.yml`, `Dockerfile`s, `*.yaml`, `*.yml`, Markdown; secrets and dependencies over the whole change                                  | Haiku 5.5 (`claude-haiku-5-5`)   | Read, Grep, Glob; `pnpm k8s:render`, `pnpm k8s:check`, `pnpm lint:docker`, `pnpm lint:k8s`, `pnpm lint:workflows`, `pnpm lint:md`, `pnpm check:secrets` (gitleaks), `pnpm scan:deps` (osv-scanner), `pnpm docs:check` | `review-infra`        |
| `test-auditor`          | Test sources of every language: `src/test/**`, `tests/`, `*.test.*`, `*.spec.*`, `packages/e2e`                                                                                        | Haiku 5.5 (`claude-haiku-5-5`)   | Read, Grep, Glob; `pnpm test:quality` (sleeps, real clocks, personal-data-looking fixtures, unowned skips), `pnpm test:inventory`                                                                                     | `test-audit`          |
| `architecture-reviewer` | Any folder, on escalation (section 4): layers and dependency direction, SOLID, interfaces wired in config, feature flags, authorization on `sub` and audit on `act`, contracts vs code | Sonnet 5.5 (`claude-sonnet-5-5`) | Read, Grep, Glob; `pnpm contracts:check`, `pnpm flags:check`, `pnpm docs:check`; no other command                                                                                                                     | `review-architecture` |
| `rule-pack-reviewer`    | `services/tax-engine/src/main/resources/rulepacks/**`, `jurisdictions/*` packs and adapters, `skills/tax-law/**`, golden cases                                                         | Sonnet 5.5 (`claude-sonnet-5-5`) | Read, Grep, Glob; `pnpm rulepacks:check`, `pnpm rulepacks:golden`                                                                                                                                                     | `review-rulepack`     |

Notes on the table:

- The six linter agents are the "Haiku 5.5 for linter runs" class: they run the command, group the tool output
  by file and rule, drop what a baseline covers and write findings in the report format. They make no
  judgement beyond mapping a tool rule to a severity (section 5) and marking what needs a second look.
- The two Sonnet agents never run a build. They read the code named by an escalated finding, its neighbours and
  the rule documents, and either confirm, downgrade or refine the finding.
- `rule-pack-reviewer` reads `skills/tax-law/bg/tax-overview/SKILL.md` first, then the topic skill it links,
  and checks the pack against it: tax-year logic in packs and not in code, decimal money, currency from
  `pack.yaml`, golden cases for every changed rate or threshold. Items marked `[verify]` in a skill are
  reported as `info`, never as an error; the agent is engineering reference, not legal advice.
- Folders with a type in [service-types.yaml](service-types.yaml) get the agents of their language; the type
  adds rules, not agents (for example a `BFF` folder is checked for `routes/ -> services/ -> clients/` by the
  dependency-cruiser run, and a `rules engine` folder also goes to `rule-pack-reviewer`). A folder with no type
  is itself a finding (`docs:check`).
- The tool list of an agent file is `Read, Grep, Glob, Bash`: Claude Code cannot restrict `Bash` to a command list
  in an agent file, so the list is a rule in the agent body and its skill, and a person can add a permission rule
  (`.claude/settings.local.json`) that allows only those commands. No agent has `Write`, `Edit` or `NotebookEdit`.
- Tool names are the commands in force today. Commands that are planned (CE03 to CE10: strict ESLint, mypy,
  hadolint and the others) are added to the skill of the area when the rule becomes "in force", not before.

## 3. How `/review <folder>` picks agents (RA04)

1. Resolve the folder to its type in `service-types.yaml` (a folder inside a typed folder takes that type).
2. List the tracked files below it (`git ls-files <folder>`) and map extensions to agents:

   | Files                                                                 | Agent                           |
   | --------------------------------------------------------------------- | ------------------------------- |
   | `*.kt`, `*.kts`                                                       | `kotlin-linter`                 |
   | `*.ts`, `*.tsx`, `*.js`, `*.mjs`, `*.cjs`                             | `typescript-linter`             |
   | `*.py`                                                                | `python-linter`                 |
   | `*.sh`                                                                | `shell-linter`                  |
   | `*.yaml`, `*.yml`, `Dockerfile*`, `*.md`, `deploy/**`, `contracts/**` | `infra-linter`                  |
   | test sources (the classification of `scripts/test-quality.mjs`)       | `test-auditor`                  |
   | `rulepacks/**`, `skills/tax-law/**`, `pack.yaml`                      | `rule-pack-reviewer` (directly) |

3. Start the chosen linter agents **in parallel**, each on the folder only, with a cap of five at a time.
   Agents that share the Gradle daemon are serialised by the skill (one Gradle run at a time).
4. Collect the reports, escalate (section 4), merge into one report, sort by severity then file and line, and
   write it to `docs/reviews/<date>-<folder with / replaced by ->.md`. `docs/reviews/` is git-ignored: a report
   is a working document, not a record.
5. Print the summary and the blocker and critical findings in the conversation.

A folder with files for no agent (for example only images) produces a report with zero findings and the
sentence "no reviewable files".

Steps 1 and 2 and the merge in step 4 are deterministic and live in `scripts/review-run.mjs`
(`pnpm review:pick <folder>` prints the picked agents as JSON; `--merge` is described in section 8). A test source
goes to its language agent and to `test-auditor`. Files that belong to no agent are not counted.

## 4. Escalation (RA06)

A linter agent marks a finding for escalation when a tool cannot decide it. The report schema has no field for
this and refuses unknown fields, so the mark is a second `json` block after the report, the **escalations**: an
array of `{ "file", "line", "ruleId", "to", "reason" }`, `to` being `architecture-reviewer` or
`rule-pack-reviewer`, empty when nothing needs judgement. The finding itself stays in the report with the severity
of the skill's table. These cases go to a Sonnet 5.5 agent:

- **`architecture-reviewer`**: a layer rule hit in an ArchUnit or dependency-cruiser run (is the dependency
  really upward?), a new baseline entry, a function over the shape limits that a suppression comment excuses,
  a `@Disabled` or skipped test with an owner, a service calling a client directly, a flag that is read but not
  declared, an endpoint whose contract or authorization (`sub`, `act`) the linter cannot see.
- **`rule-pack-reviewer`**: any finding under a pack, an adapter or `skills/tax-law`, a numeric literal that
  looks like a rate, threshold, deadline or year in service code (tax-year logic outside a pack), money held in
  a floating-point type.

The Sonnet agent receives the finding, the file and the rule text, not the whole report, and returns one of
confirm, downgrade (with the new severity), dismiss (with the reason) or refine (new message and fix). The
merged report keeps one entry, with `agent` set to the Sonnet agent and `escalatedFrom` set to the linter
agent. A dismissed finding is dropped from the findings and counted in the summary text.

Escalation is bounded: at most 20 findings per report, highest severity first; the rest stay as the linter
reported them with a note in the summary.

How `/review` hands them on: the orchestrator collects the escalations blocks of all linter agents, groups them by
`to`, starts each Sonnet agent once with only its findings (file, line, rule, message, raising agent), saves its
report next to the others and, for each dismissal, removes the linter's original finding and counts it. At merge
(`scripts/review-run.mjs --merge`) a finding with `escalatedFrom` replaces the linter finding with the same agent,
file and line, and the markdown report lists escalated findings under their own heading, "Escalated findings".
The Sonnet agents return a report in the same format; they never run a build.

## 5. Report format (RA05)

The merged report is a JSON document that validates against
[review-report.schema.json](review-report.schema.json) (the machine form, which `/review` produces first) and is
rendered to Markdown in `docs/reviews/` (the human form). The schema is checked by
`scripts/review-report.test.mjs` (`node --test scripts/review-report.test.mjs`).

### Parts

1. **Summary**: `folder`, `date`, a short text (at most 1000 characters: what was reviewed, the worst finding,
   what was skipped), the count of findings per severity and the list of agents that ran.
2. **Findings**, ordered by severity (blocker first), then file, then line. Each has:

   | Field           | Content                                                                                                                                                                                    |
   | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | `severity`      | `blocker`, `critical`, `major`, `minor` or `info`                                                                                                                                          |
   | `file`          | repository-relative path with `/`                                                                                                                                                          |
   | `line`          | 1-based line; `0` when the finding is about the whole file                                                                                                                                 |
   | `ruleId`        | `<tool>:<rule>` (`detekt:LongMethod`, `eslint:max-depth`, `ruff:PLR0913`, `shellcheck:SC2086`, `test-quality:fixture`) or a project rule (`CG-layers`, `NN-money-decimal`, `NN-authz-sub`) |
   | `message`       | what is wrong, at most 500 characters, no quoted data                                                                                                                                      |
   | `suggestedFix`  | the smallest change that removes it, at most 500 characters                                                                                                                                |
   | `agent`         | the agent that raised (or, after escalation, decided) it                                                                                                                                   |
   | `escalatedFrom` | optional: the linter agent whose finding a Sonnet agent refined                                                                                                                            |

### Severity

| Severity   | Meaning                                                                                                                       | Examples                                                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `blocker`  | Must not be merged: breaks a non-negotiable or the build, or exposes data                                                     | a secret (gitleaks), personal data in a log or fixture, a tax rule in service code, a service reading another's database             |
| `critical` | Wrong behaviour or a security gap likely in production                                                                        | missing authorization on `sub`, money as `Double`, a vulnerable dependency with a fix (osv), a contract that disagrees with the code |
| `major`    | Breaks a rule in force that the tools catch or a review confirms; fix in this change                                          | a layer violation, a function over 120 lines, nesting over 3, a new baseline entry, an unflagged unfinished feature                  |
| `minor`    | A rule or style deviation with little effect; fix when touching the file                                                      | ktlint or Prettier format, a missing README link, a naming slip                                                                      |
| `info`     | Observation, no action required: a planned rule that would hit (CE03 to CE10), a `[verify]` item, a finding a baseline covers | a function at 100 of 120 lines, a skill item marked `[verify]`                                                                       |

A tool rule maps to a severity in the skill of its area (RA02), not in the agent, so the mapping is reviewed as
documentation. When a rule has no entry the linter agent uses `minor` and the Sonnet agent decides on
escalation. The exit status of `/review` is not used by CI: `pnpm lint` and CI stay the gates; the report is advice.

### Example (shortened)

```json
{
  "folder": "services/filing-service",
  "date": "2026-12-18",
  "summary": {
    "text": "One major finding.",
    "counts": { "blocker": 0, "critical": 0, "major": 1, "minor": 0, "info": 0 },
    "agents": ["kotlin-linter"]
  },
  "findings": [
    {
      "severity": "major",
      "file": "services/filing-service/src/main/kotlin/bg/FilingController.kt",
      "line": 42,
      "ruleId": "detekt:LongMethod",
      "message": "Method is 140 lines; the limit is 120.",
      "suggestedFix": "Extract the validation block into the service layer.",
      "agent": "kotlin-linter"
    }
  ]
}
```

## 6. No personal data

A finding about a fixture or a log line names the file, the line and the rule and does not repeat the value.
`scripts/review-report.test.mjs` runs every string of a report through the detectors of
`scripts/test-quality.mjs` (the same ones as `pnpm test:quality`):

- a 10-digit number that passes the EGN checksum (`isValidEgn`) is rejected;
- an e-mail address whose domain is not in the synthetic set (`example.*`, `taxfiller.local`, the `.test`,
  `.invalid`, `.example`, `.localhost` and `.local` top-level domains: `isAllowedDomain`) is rejected.

`scripts/review-run.mjs --merge` runs the same check (the validator is `scripts/review-report.mjs`, shared with the
test) on every agent report before writing anything. A report with such content is rejected (exit 1, naming the
JSON path); `/review` asks that agent to redo it, and only after a second rejection merges with `--redact`, which
replaces an offending string with `[removed: personal-data pattern]`. A report is never written with such content.

## 7. Cost

- A linter agent on Haiku 5.5 reads a tool report, not the source, so a folder review costs a few thousand
  tokens per agent; the commands dominate the time (a Gradle module check is the slowest, run once per module).
- Sonnet 5.5 is used only on escalated findings, at most 20 per report, each with a small context (the finding,
  the file around the line, the rule text). A clean folder costs no Sonnet tokens.
- `/review` on a whole top-level folder (`services/`) is a fan-out of one review per module; it is not the
  default. Review the folder you changed, or let the optional weekly routine (RA08) review the folders changed
  that week.
- The agents add nothing to `pnpm lint` or CI cost: they are run by a person or by the routine, on demand.

## 8. Install and run

The agents, skills and the command are committed outside `.claude/` because the build routine never commits
anything under that folder (it holds worktrees and local settings). Sources: `skills/review/<name>/SKILL.md`,
`tools/review/agents/<agent>.md`, `tools/review/commands/review.md` ([tools/review/README.md](../../tools/review/README.md)).

```text
pnpm review:install            # copy into .claude/skills, .claude/agents, .claude/commands (copies, not links)
pnpm review:install --check    # exit 1 when an installed copy is missing or differs from its source
pnpm review:install --force    # overwrite copies that differ (without it a differing file is left and reported)
```

Run it once per clone and again after a pull that changes the sources; restart Claude Code (or open `/agents`) to
load new agent files. Then, in Claude Code:

```text
/review services/filing-service
```

`/review` runs the steps of sections 3 and 4: pick (`node scripts/review-run.mjs --pick <folder>`), the agents in
parallel, escalation, then `node scripts/review-run.mjs --merge <reports> --dismissed <n>`, which writes
`docs/reviews/<date>-<folder>.md` and the merged `.json`. The reports of the single agents are kept in
`build/reports/review/`. The tests of the scripts: `pnpm review:test`.

# tools/review

The committed sources of the review agents (RA02 to RA06). Claude Code reads agents, skills and commands from
`.claude/`, and that folder is never committed (it holds worktrees and local settings), so the sources live here and
in `skills/review/` and are copied into `.claude/` on each machine.

| Source                                                                                                                                                                                                 | Installed as                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| [skills/review/](../../skills/review) `<name>/SKILL.md`: `review-kotlin`, `review-typescript`, `review-python`, `review-shell`, `review-infra`, `test-audit`, `review-architecture`, `review-rulepack` | `.claude/skills/<name>/SKILL.md` |
| `agents/<agent>.md`: the six linter agents on Haiku 5.5, `architecture-reviewer` and `rule-pack-reviewer` on Sonnet 5.5                                                                                | `.claude/agents/<agent>.md`      |
| `commands/review.md`: `/review <folder>`                                                                                                                                                               | `.claude/commands/review.md`     |

Skills are under `skills/` with the other skills (they are indexed in `skills/README.md`); agents and the command
are tooling and live here.

```text
pnpm review:install            copy what is new, refuse to overwrite a file that differs
pnpm review:install --force    overwrite files that differ
pnpm review:install --check    exit 1 when an installed copy is missing or differs
pnpm review:pick <folder>      the agents /review would start, as JSON
pnpm review:test               the tests of these scripts
```

The deterministic parts of `/review` (picking agents, validating and merging reports) are
`scripts/review-run.mjs`, built on the RA05 validator `scripts/review-report.mjs`. How it works, the roster, the
escalation rule and the report format: [review-agents.md](../../docs/engineering/review-agents.md).

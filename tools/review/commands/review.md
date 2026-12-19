---
description: Review a folder with the review agents picked by its file types, escalate what needs judgement, merge one report into docs/reviews/
argument-hint: <folder>
allowed-tools: Read, Grep, Glob, Write, Bash(node scripts/review-run.mjs:*), Bash(git ls-files:*), Agent
---

Review the folder `$ARGUMENTS` (repository-relative, with `/`). If the argument is empty, ask for a folder and stop.
Design: docs/engineering/review-agents.md sections 3 and 4. Do not edit, stage or commit anything; the only files
written are under `build/reports/review/` and `docs/reviews/` (both git-ignored).

1. **Pick.** Run `node scripts/review-run.mjs --pick $ARGUMENTS`. It prints the agents for the file types tracked
   below the folder. If `reviewable` is false, run
   `node scripts/review-run.mjs --merge --folder $ARGUMENTS` (a report with zero findings and "No reviewable
   files"), print its summary and stop.
2. **Run in parallel.** Start every picked agent in one step, each on the folder only (at most five at a time;
   `rule-pack-reviewer` is a picked agent here when the folder holds packs or tax-law skills). The prompt of each
   is: the folder, today's date, and "return your report and escalations blocks". Agents that run Gradle are
   serialised by their skill.
3. **Collect and check.** Save each agent's first `json` block to
   `build/reports/review/<agent>-<folder with - for />.json` and its second block (escalations) in memory. A
   report that is not valid JSON or has no blocks is a failure of that agent: note it and go on without it.
4. **Escalate (RA06).** Take the escalations of all linter agents, highest severity of the finding first, at most 20. For each `to` target, start `architecture-reviewer` or `rule-pack-reviewer` once with only: the findings
   escalated to it (each with file, line, rule, message, raising agent), and the instruction to read the file
   around the line and the rule text. Not the whole report. Save its report as
   `build/reports/review/<agent>-<folder with - for />.json`. Every escalated finding the Sonnet agent
   dismissed is a "dismissed: <ruleId> at <file>:<line>, reason" line in its `summary.text`; the merge removes the
   linter's original and counts it, so edit nothing by hand. Escalated findings beyond 20 stay as the linters reported them.
5. **Merge.** Run
   `node scripts/review-run.mjs --merge <every saved report>` (`--dismissed <n>` only to override the count). It validates each report against
   `docs/engineering/review-report.schema.json`, rejects one with personal-data-looking text (exit 1, naming the
   path), replaces a linter finding by the escalated one that refines it (same file, line and `escalatedFrom`),
   sorts by severity, file and line, and writes `docs/reviews/<date>-<folder with - for />.md` (and a `.json`
   beside it). If it rejects a report, ask that agent once to redo it without the offending text, then merge
   again; use `--redact` only after a second rejection and say so in the answer.
6. **Answer.** Print the summary line, the report path and every blocker and critical finding (rule, file, line,
   message). Name the agents that failed or skipped a tool. The report is advice: `pnpm lint` and CI remain the gates.

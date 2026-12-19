#!/usr/bin/env node
// RA04, RA06: the deterministic parts of /review (tools/review/commands/review.md).
//   node scripts/review-run.mjs --pick <folder>
//       prints {"folder", "agents": [{"name", "files"}], "reviewable"} as JSON: the agents chosen by the file types
//       tracked below the folder (the table in docs/engineering/review-agents.md, section 3).
//   node scripts/review-run.mjs --merge <report.json>... [--folder <f>] [--date <d>] [--dismissed <n>] [--redact]
//       validates each agent report against the RA05 schema (scripts/review-report.mjs), merges them into
//       docs/reviews/<date>-<folder with / replaced by ->.md (and .json next to it) and prints a summary.
//       A line "dismissed: <ruleId> at <file>:<line>, reason" in a judgement agent's summary.text removes the
//       linter's original finding and is counted (--dismissed <n> overrides the count).
//       A report with personal-data-looking text is rejected (exit 1) unless --redact replaces those strings.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { personalData, schema, validate } from './review-report.mjs';
import { classify } from './test-quality.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SEVERITIES = ['blocker', 'critical', 'major', 'minor', 'info'];
export const REDACTED = '[removed: personal-data pattern]';
export const MAX_ESCALATED = 20;

/** Roster order is the order of the output. */
const ROSTER = [
  'kotlin-linter',
  'typescript-linter',
  'python-linter',
  'shell-linter',
  'infra-linter',
  'test-auditor',
  'rule-pack-reviewer',
];

const BY_EXTENSION = [
  [/\.(kt|kts)$/, 'kotlin-linter'],
  [/\.(ts|tsx|js|mjs|cjs)$/, 'typescript-linter'],
  [/\.py$/, 'python-linter'],
  [/\.sh$/, 'shell-linter'],
  [/\.(ya?ml|md)$/, 'infra-linter'],
  [/(^|\/)Dockerfile[^/]*$/, 'infra-linter'],
  [/^(deploy|contracts|\.github)\//, 'infra-linter'],
];

/** The agents that review one tracked file (a file can belong to several, for example a test source). */
export function agentsForFile(rel) {
  const p = rel.replaceAll('\\', '/');
  const found = new Set();
  for (const [pattern, agent] of BY_EXTENSION) if (pattern.test(p)) found.add(agent);
  if (classify(p)) found.add('test-auditor');
  if (/(^|\/)rulepacks\//.test(p) || p.startsWith('skills/tax-law/') || /(^|\/)pack\.yaml$/.test(p))
    found.add('rule-pack-reviewer');
  return found;
}

/** Picks the agents for a list of tracked files: roster order, with the number of files each one gets. */
export function pickAgents(files) {
  const counts = new Map();
  for (const file of files)
    for (const agent of agentsForFile(file)) counts.set(agent, (counts.get(agent) ?? 0) + 1);
  const agents = ROSTER.filter((name) => counts.has(name)).map((name) => ({
    name,
    files: counts.get(name),
  }));
  return { agents, reviewable: agents.length > 0 };
}

const SEVERITY_ORDER = Object.fromEntries(SEVERITIES.map((s, i) => [s, i]));

function byPosition(a, b) {
  return (
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    a.file.localeCompare(b.file) ||
    a.line - b.line
  );
}

/** Replaces every string that looks like personal data with a fixed marker. */
export function redact(value) {
  if (typeof value === 'string') return personalData(value).length > 0 ? REDACTED : value;
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v)]));
  return value;
}

/** Errors of one agent report: schema violations and personal-data-looking strings. */
export function reportErrors(report) {
  return [...validate(report, schema), ...personalData(report)];
}

const DISMISSAL = /dismissed:\s*(\S+)\s+at\s+(\S+?):(\d+)/g;
const SKIPPED = /\b(not run|skipped|unavailable|not installed)\b/i;

/** The "dismissed: <ruleId> at <file>:<line>" lines of the judgement agents' summaries, as {ruleId, file, line}. */
export function dismissalsOf(reports) {
  return reports.flatMap((r) =>
    [...r.summary.text.matchAll(DISMISSAL)].map((m) => ({
      ruleId: m[1],
      file: m[2],
      line: Number(m[3]),
    })),
  );
}

/** The sentences of the agents' summaries that say a tool did not run, each once. */
export function notesOf(reports) {
  const sentences = reports.flatMap((r) => r.summary.text.split(/(?<=[.;])\s+/));
  return [...new Set(sentences.filter((t) => SKIPPED.test(t)).map((t) => t.trim()))];
}

/** A finding a judgement agent dismissed goes with the linter's original (same rule, file and line). */
function dropDismissed(findings, dismissals) {
  const gone = new Set(dismissals.map((d) => `${d.ruleId}|${d.file}|${d.line}`));
  return findings.filter((f) => f.escalatedFrom || !gone.has(`${f.ruleId}|${f.file}|${f.line}`));
}

/** An escalated finding replaces the linter finding it refines (same file and line, `escalatedFrom` = its agent). */
function dropRefined(findings) {
  const refined = new Set(
    findings.filter((f) => f.escalatedFrom).map((f) => `${f.escalatedFrom}|${f.file}|${f.line}`),
  );
  return findings.filter((f) => f.escalatedFrom || !refined.has(`${f.agent}|${f.file}|${f.line}`));
}

function countBySeverity(findings) {
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  for (const f of findings) counts[f.severity] += 1;
  return counts;
}

function summaryText({ folder, agents, counts, escalated, dismissed, notes }) {
  const total = SEVERITIES.reduce((n, s) => n + counts[s], 0);
  if (agents.length === 0) return `No reviewable files in ${folder}.`;
  const worst = SEVERITIES.find((s) => counts[s] > 0);
  const parts = [
    `${folder} reviewed by ${agents.length} agent${agents.length === 1 ? '' : 's'}: ${total} finding${total === 1 ? '' : 's'}${worst ? `, worst severity ${worst}` : ''}.`,
  ];
  if (escalated > 0) parts.push(`${escalated} escalated to a judgement agent.`);
  if (dismissed > 0) parts.push(`${dismissed} dismissed after escalation.`);
  if (escalated > MAX_ESCALATED)
    parts.push(
      `Escalation is capped at ${MAX_ESCALATED}; the rest stay as the linters reported them.`,
    );
  return [...parts, ...notes].join(' ').slice(0, 1000);
}

/**
 * Merges validated agent reports into one report object. Throws on a folder mismatch; invalid reports are the
 * caller's to reject first (see reportErrors).
 */
export function mergeReports(reports, { folder, date, dismissed } = {}) {
  const folders = new Set(reports.map((r) => r.folder));
  const dates = new Set(reports.map((r) => r.date));
  if (folders.size > 1)
    throw new Error(`reports are for different folders: ${[...folders].join(', ')}`);
  const resolvedFolder = folder ?? [...folders][0];
  const resolvedDate = date ?? [...dates].sort().at(-1);
  if (!resolvedFolder || !resolvedDate)
    throw new Error('folder and date are needed when there are no reports');
  const dismissals = dismissalsOf(reports);
  const findings = dropDismissed(dropRefined(reports.flatMap((r) => r.findings)), dismissals).sort(
    byPosition,
  );
  const agents = [...new Set(reports.flatMap((r) => r.summary.agents))];
  const counts = countBySeverity(findings);
  const notes = notesOf(reports);
  const escalated = findings.filter((f) => f.escalatedFrom).length;
  return {
    folder: resolvedFolder,
    date: resolvedDate,
    summary: {
      text: summaryText({
        folder: resolvedFolder,
        agents,
        counts,
        escalated,
        dismissed: dismissed ?? dismissals.length,
        notes,
      }),
      counts,
      agents,
    },
    findings,
  };
}

/** docs/reviews/<date>-<folder with / replaced by ->.md, relative to the repository. */
export function reportPath(folder, date) {
  const slug = folder
    .replaceAll('\\', '/')
    .replace(/^\.?\/+|\/+$/g, '')
    .replaceAll('/', '-');
  return `docs/reviews/${date}-${slug || 'root'}.md`;
}

const HEADINGS = {
  blocker: 'Blocker',
  critical: 'Critical',
  major: 'Major',
  minor: 'Minor',
  info: 'Info',
};

function renderFinding(f) {
  const where = f.line > 0 ? `${f.file}:${f.line}` : f.file;
  const by = f.escalatedFrom ? `${f.agent} (escalated from ${f.escalatedFrom})` : f.agent;
  return [`- \`${f.ruleId}\` at \`${where}\` (${by}): ${f.message}`, `  Fix: ${f.suggestedFix}`];
}

function renderGroup(findings) {
  const lines = [];
  for (const severity of SEVERITIES) {
    const group = findings.filter((f) => f.severity === severity);
    if (group.length === 0) continue;
    lines.push(
      `### ${HEADINGS[severity]} (${group.length})`,
      '',
      ...group.flatMap(renderFinding),
      '',
    );
  }
  return lines;
}

/** The human form of a merged report: summary, findings by severity, then escalated findings under their own heading. */
export function renderMarkdown(report) {
  const { counts } = report.summary;
  const plain = report.findings.filter((f) => !f.escalatedFrom);
  const escalated = report.findings.filter((f) => f.escalatedFrom);
  const lines = [
    `# Review of ${report.folder}, ${report.date}`,
    '',
    '## Summary',
    '',
    report.summary.text,
    '',
    `Agents: ${report.summary.agents.join(', ') || 'none'}`,
    '',
    '| Severity | Count |',
    '| -------- | ----- |',
    ...SEVERITIES.map((s) => `| ${HEADINGS[s]} | ${counts[s]} |`),
    '',
    '## Findings',
    '',
    ...(plain.length === 0 ? ['None.', ''] : renderGroup(plain)),
    '## Escalated findings',
    '',
    ...(escalated.length === 0
      ? ['None.', '']
      : [
          'Decided by a judgement agent after a linter agent marked them.',
          '',
          ...renderGroup(escalated),
        ]),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

function readReport(file) {
  try {
    return { report: JSON.parse(readFileSync(file, 'utf8')) };
  } catch (error) {
    return { errors: [`${file}: not readable JSON (${error.message})`] };
  }
}

/** Reads and checks the report files. Returns the reports to merge and the problems found. */
export function loadReports(files, { redactData = false } = {}) {
  const reports = [];
  const problems = [];
  for (const file of files) {
    const { report, errors } = readReport(file);
    const found = errors ?? reportErrors(report);
    if (!errors && redactData && found.length > 0 && validate(report, schema).length === 0) {
      reports.push(redact(report));
    } else if (found.length > 0) {
      problems.push(...found.map((e) => `${file}: ${e}`));
    } else {
      reports.push(report);
    }
  }
  return { reports, problems };
}

function option(argv, name) {
  const i = argv.indexOf(name);
  return i === -1 ? undefined : argv[i + 1];
}

function trackedFiles(folder) {
  const out = execFileSync('git', ['ls-files', '--', folder], { cwd: ROOT, encoding: 'utf8' });
  return out.split('\n').filter(Boolean);
}

function pick(argv) {
  const folder = option(argv, '--pick');
  if (!folder) return fail('--pick needs a folder');
  const { agents, reviewable } = pickAgents(trackedFiles(folder));
  console.log(JSON.stringify({ folder, agents, reviewable }, null, 2));
  return 0;
}

function fail(message) {
  console.error(`review-run: ${message}`);
  return 2;
}

function merge(argv) {
  const valued = new Set(['--folder', '--date', '--dismissed']);
  const rest = argv.slice(1);
  const files = rest.filter((a, i) => !a.startsWith('--') && !valued.has(rest[i - 1]));
  const { reports, problems } = loadReports(files, { redactData: argv.includes('--redact') });
  if (problems.length > 0) {
    for (const p of problems) console.error(`review-run: rejected: ${p}`);
    return 1;
  }
  const today = new Date().toISOString().slice(0, 10);
  let merged;
  try {
    merged = mergeReports(reports, {
      folder: option(argv, '--folder'),
      date: option(argv, '--date') ?? (reports.length > 0 ? undefined : today),
      dismissed:
        option(argv, '--dismissed') === undefined ? undefined : Number(option(argv, '--dismissed')),
    });
  } catch (error) {
    return fail(error.message);
  }
  const md = join(ROOT, reportPath(merged.folder, merged.date));
  mkdirSync(dirname(md), { recursive: true });
  writeFileSync(md, renderMarkdown(merged));
  writeFileSync(md.replace(/\.md$/, '.json'), `${JSON.stringify(merged, null, 2)}\n`);
  console.log(merged.summary.text);
  console.log(`report: ${reportPath(merged.folder, merged.date)}`);
  return 0;
}

function main(argv) {
  if (argv[0] === '--pick') return pick(argv);
  if (argv[0] === '--merge') return merge(argv);
  return fail(
    'usage: --pick <folder> | --merge <report.json>... [--folder f] [--date d] [--dismissed n] [--redact]',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}

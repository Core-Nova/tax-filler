// Semgrep over the Kotlin, TypeScript and Python sources (CE09; docs/security/scanning.md, "Static analysis").
// Open-source engine and the public rule packs p/kotlin, p/typescript and p/python: no account, no login, --metrics=off.
// Runs on the Linux host (the VM on Windows, scripts/lib/linux-host.mjs; install: pnpm vm vm-semgrep-install.sh).
// Findings accepted today are in config/security/semgrep-baseline.json: [{rule, path, count, reason}]. The baseline
// only shrinks: more findings than `count` fail, fewer fail too (run --update and keep the reasons), and an entry without
// a reason fails. Paths excluded from the scan are in .semgrepignore.
// Usage: node scripts/scan-semgrep.mjs [--update]      (pnpm scan:semgrep)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runOnHost, toolOnHost, trackedFiles } from './lib/file-lint.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BASELINE = 'config/security/semgrep-baseline.json';
export const FILES = 'build/scan/semgrep-files.txt';
export const REPORT = 'build/scan/semgrep.json';
export const SOURCE = /\.(kt|tsx?|js|mjs|py)$|^\.semgrepignore$/;
export const PACKS = ['p/kotlin', 'p/typescript', 'p/python'];
export const INSTALL_HINT = 'run pnpm vm vm-semgrep-install.sh';
const MARK = 'SEMGREP-JSON-BEGIN';

/** The shell command that scans the repository and prints the JSON report after a marker line. */
export function scanCommand() {
  return `bash scripts/vm-semgrep.sh 2>/dev/null | { echo ${MARK}; cat; }`;
}

/** Findings of Semgrep's JSON as {rule, path, line}; rule ids are kept whole. */
export function findingsOf(text) {
  const at = text.indexOf(MARK);
  const json = JSON.parse(at >= 0 ? text.slice(at + MARK.length) : text);
  const errors = (json.errors ?? []).filter((e) => e.level === 'error' || e.type === 'Fatal error');
  if (errors.length > 0)
    throw new Error(
      `semgrep reported ${errors.length} error(s): ${errors[0].message ?? errors[0].type}`,
    );
  return (json.results ?? []).map((r) => ({
    rule: String(r.check_id),
    path: String(r.path).replaceAll('\\', '/').replace(/^\.\//, ''),
    line: r.start?.line ?? 0,
  }));
}

/** Counts per rule and file, sorted. */
export function countByRuleAndPath(findings) {
  const counts = new Map();
  for (const f of findings) {
    const key = `${f.rule}\t${f.path}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => {
      const [rule, path] = key.split('\t');
      return { rule, path, count };
    })
    .sort((a, b) => a.path.localeCompare(b.path) || a.rule.localeCompare(b.rule));
}

const key = (e) => `${e.rule}\t${e.path}`;

/** Problems of the comparison between counts and the baseline (empty when they agree). */
export function compare(counts, baseline) {
  const problems = [];
  const known = new Map(baseline.map((e) => [key(e), e]));
  const seen = new Set();
  for (const e of baseline) {
    if (!String(e.reason ?? '').trim())
      problems.push(`${e.path} ${e.rule}: baseline entry has no reason`);
    if (!Number.isInteger(e.count) || e.count < 1)
      problems.push(`${e.path} ${e.rule}: count must be a positive integer`);
  }
  for (const c of counts) {
    seen.add(key(c));
    const allowed = known.get(key(c))?.count ?? 0;
    if (c.count > allowed)
      problems.push(`${c.path}: ${c.count}x ${c.rule}, baseline allows ${allowed}`);
  }
  for (const e of baseline) {
    if (!seen.has(key(e)))
      problems.push(
        `${e.path}: ${e.rule} is in the baseline but not found; remove the entry (run --update)`,
      );
    else {
      const n = counts.find((c) => key(c) === key(e)).count;
      if (n < e.count)
        problems.push(`${e.path}: ${n}x ${e.rule}, baseline has ${e.count}; run --update`);
    }
  }
  return problems;
}

/** The new baseline: current counts, with the reason of an old entry kept and an empty one for new entries. */
export function updatedBaseline(counts, baseline) {
  const reasons = new Map(baseline.map((e) => [`${e.rule}\t${e.path}`, e.reason]));
  return counts.map((c) => ({ ...c, reason: reasons.get(`${c.rule}\t${c.path}`) ?? '' }));
}

export function readBaseline(cwd = root) {
  const file = join(cwd, BASELINE);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
}

export function run(argv, io = console) {
  if (!toolOnHost('semgrep')) {
    io.error(`scan:semgrep: tool not installed: semgrep (${INSTALL_HINT})`);
    return 2;
  }
  let counts;
  try {
    mkdirSync(join(root, 'build/scan'), { recursive: true });
    writeFileSync(join(root, FILES), `${trackedFiles((f) => SOURCE.test(f)).join('\n')}\n`);
    const text = runOnHost(scanCommand());
    writeFileSync(join(root, REPORT), text.slice(text.indexOf(MARK) + MARK.length));
    counts = countByRuleAndPath(findingsOf(text));
  } catch (error) {
    io.error(`scan:semgrep: ${error.message}`);
    return 1;
  }
  const baseline = readBaseline();
  if (argv.includes('--update')) {
    writeFileSync(
      join(root, BASELINE),
      `${JSON.stringify(updatedBaseline(counts, baseline), null, 2)}\n`,
    );
    io.log(
      `scan:semgrep: baseline written (${counts.reduce((n, c) => n + c.count, 0)} finding(s) in ${counts.length} group(s)); fill in empty reasons`,
    );
    return 0;
  }
  const problems = compare(counts, baseline);
  for (const p of problems) io.error(p);
  if (problems.length > 0) {
    io.error(`scan:semgrep: ${problems.length} problem(s)`);
    return 1;
  }
  const total = counts.reduce((n, c) => n + c.count, 0);
  io.log(`scan:semgrep: ${total} finding(s), all in the baseline (${counts.length} group(s))`);
  return 0;
}

if (process.argv[1]?.endsWith('scan-semgrep.mjs')) process.exit(run(process.argv.slice(2)));

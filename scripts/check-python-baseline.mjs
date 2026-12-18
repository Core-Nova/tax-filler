// Python quality gate (CE06; docs/engineering/coding-excellence.md, "Python"). Runs, in services/document-service:
//  1. ruff with ruff-strict.toml (the base rules plus S C90 N PT ERA TRY PERF C4 DTZ LOG) and compares the findings
//     with config/quality/python-ruff-baseline.json: [{rule, path, count, reason}]. More findings than `count` fail
//     (new code is strict), fewer fail too (run --update; the baseline only shrinks), an entry without a reason fails.
//  2. import-linter (`lint-imports`, the contracts in pyproject.toml) when it resolves offline.
// mypy strict is configured in pyproject.toml but not run: mypy is not in uv.lock and not in the offline cache (planned).
// Usage: node scripts/check-python-baseline.mjs [--update]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, countByRuleAndPath } from './scan-semgrep.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docService = join(root, 'services/document-service');
export const BASELINE = 'config/quality/python-ruff-baseline.json';
export const DEFAULT_REASON = 'existing when the rule set was added (CE06, 2026-12-18)';

/** Findings of `ruff --output-format json` as {rule, path} with paths relative to the repository root. */
export function findingsOf(json, base = root) {
  return JSON.parse(json).map((r) => ({
    rule: String(r.code),
    path: relative(base, r.filename).replaceAll('\\', '/'),
  }));
}

/** Current counts with the reason of an old entry kept (the default reason for new ones). */
export function updated(counts, baseline) {
  const reasons = new Map(baseline.map((e) => [`${e.rule}\t${e.path}`, e.reason]));
  return counts.map((c) => ({
    ...c,
    reason: reasons.get(`${c.rule}\t${c.path}`) || DEFAULT_REASON,
  }));
}

function uv(args) {
  return spawnSync('uv', ['run', '--offline', ...args], {
    cwd: docService,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
}

export function run(argv, io = console) {
  const ruff = uv([
    'ruff',
    'check',
    '.',
    '../../tests/roundtrip',
    '--config',
    'ruff-strict.toml',
    '--output-format',
    'json',
    '-q',
  ]);
  if (ruff.status === null || ruff.status > 1) {
    io.error(`check-python-baseline: ruff failed: ${ruff.stderr || ruff.error}`);
    return 1;
  }
  const counts = countByRuleAndPath(findingsOf(ruff.stdout));
  const file = join(root, BASELINE);
  const baseline = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  if (argv.includes('--update')) {
    writeFileSync(file, `${JSON.stringify(updated(counts, baseline), null, 2)}\n`);
    io.log(
      `check-python-baseline: baseline written (${counts.reduce((n, c) => n + c.count, 0)} finding(s))`,
    );
    return 0;
  }
  const problems = compare(counts, baseline);
  problems.forEach((p) => io.error(p));
  if (problems.length > 0) {
    io.error(`check-python-baseline: ${problems.length} problem(s)`);
    return 1;
  }
  io.log(
    `check-python-baseline: ${counts.reduce((n, c) => n + c.count, 0)} finding(s), all in the baseline`,
  );
  const lint = uv(['--with', 'import-linter', 'lint-imports']);
  if (lint.status !== 0) {
    io.error(lint.stdout + lint.stderr);
    return 1;
  }
  io.log(`check-python-baseline: ${lint.stdout.trim().split('\n').pop()}`);
  return 0;
}

if (process.argv[1]?.endsWith('check-python-baseline.mjs'))
  process.exit(run(process.argv.slice(2)));

// Python quality gate (CE06; docs/engineering/coding-excellence.md, "Python"). Runs, in services/document-service:
//  1. ruff with ruff-strict.toml (the base rules plus S C90 N PT ERA TRY PERF C4 DTZ LOG) and compares the findings
//     with config/quality/python-ruff-baseline.json: [{rule, path, count, reason}]. More findings than `count` fail
//     (new code is strict), fewer fail too (run --update; the baseline only shrinks), an entry without a reason fails.
//  2. mypy strict (config in pyproject.toml) with services/document-service/mypy-baseline.json, same format and rules.
//  3. import-linter (`lint-imports`, the contracts in pyproject.toml).
// Usage: node scripts/check-python-baseline.mjs [--update]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, countByRuleAndPath } from './scan-semgrep.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docService = join(root, 'services/document-service');
export const BASELINE = 'config/quality/python-ruff-baseline.json';
export const MYPY_BASELINE = 'services/document-service/mypy-baseline.json';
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

/** Findings of `mypy` text output as {rule: error code, path}; paths relative to the repository root. */
export function mypyFindingsOf(text, base = root) {
  const out = [];
  for (const line of text.split('\n')) {
    const m = /^(.+?):\d+: error: .*\[([a-z-]+)\]\s*$/.exec(line);
    if (m)
      out.push({ rule: m[2], path: relative(base, join(docService, m[1])).replaceAll('\\', '/') });
  }
  return out;
}

function uv(args) {
  return spawnSync('uv', ['run', '--offline', ...args], {
    cwd: docService,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
}

/** Compares or (with --update) rewrites one baseline; true when there is a problem. */
function checkOne(name, counts, rel, argv, io) {
  const file = join(root, rel);
  const baseline = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  const total = counts.reduce((n, c) => n + c.count, 0);
  if (argv.includes('--update')) {
    writeFileSync(file, `${JSON.stringify(updated(counts, baseline), null, 2)}\n`);
    io.log(`check-python-baseline: ${name} baseline written (${total} finding(s))`);
    return false;
  }
  const problems = compare(counts, baseline);
  problems.forEach((p) => io.error(`${name}: ${p}`));
  if (problems.length > 0)
    io.error(`check-python-baseline: ${name}: ${problems.length} problem(s)`);
  else io.log(`check-python-baseline: ${name}: ${total} finding(s), all in the baseline`);
  return problems.length > 0;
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
  const mypy = uv(['mypy', '--no-color-output', '--no-error-summary']);
  if (mypy.status === null || mypy.status > 1) {
    io.error(`check-python-baseline: mypy failed: ${mypy.stderr || mypy.error}`);
    return 1;
  }
  const checks = [
    ['ruff', countByRuleAndPath(findingsOf(ruff.stdout)), BASELINE],
    ['mypy', countByRuleAndPath(mypyFindingsOf(mypy.stdout)), MYPY_BASELINE],
  ];
  let failed = false;
  for (const [name, counts, rel] of checks)
    failed = checkOne(name, counts, rel, argv, io) || failed;
  if (failed || argv.includes('--update')) return failed ? 1 : 0;
  const lint = uv(['lint-imports']);
  if (lint.status !== 0) {
    io.error(lint.stdout + lint.stderr);
    return 1;
  }
  io.log(`check-python-baseline: ${lint.stdout.trim().split('\n').pop()}`);
  return 0;
}

if (process.argv[1]?.endsWith('check-python-baseline.mjs'))
  process.exit(run(process.argv.slice(2)));

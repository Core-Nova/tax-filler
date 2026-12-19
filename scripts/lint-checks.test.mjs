// Tests of scripts/lib/lint-checks.mjs (CE10): the check table, skip and strict logic, argument parsing and the
// ci-affected mapping of the lint checks.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { computeAffected } from './ci-affected.mjs';
import {
  CHECKS,
  lintChecksFor,
  missingToolLine,
  parseArgs,
  selectChecks,
  skipOutcome,
} from './lib/lint-checks.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('check ids are unique and every check has a command and a path filter', () => {
  const ids = CHECKS.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of CHECKS) {
    assert.ok(c.run, `${c.id} has no command`);
    assert.ok(c.paths instanceof RegExp, `${c.id} has no path filter`);
    assert.ok(c.ci === null || typeof c.ci === 'string', `${c.id}: ci`);
    if (c.tool)
      assert.ok(c.hint || c.skipExit !== undefined, `${c.id}: a tool needs an install hint`);
  }
});

test('a skipped tool is a skip, and with --strict a failure only where CI has the tool', () => {
  const docker = CHECKS.find((c) => c.id === 'docker');
  assert.equal(skipOutcome(docker, 'x', false).status, 'skip');
  assert.equal(skipOutcome(docker, 'x', true).status, 'fail');
  const local = { id: 'local', ciTool: false };
  assert.equal(skipOutcome(local, 'x', true).status, 'skip');
});

test('a disabled check is always a skip with its reason, even with --strict', () => {
  const mypy = CHECKS.find((c) => c.id === 'mypy');
  const out = skipOutcome(mypy, '', true);
  assert.equal(out.status, 'skip');
  assert.match(out.reason, /mypy/);
});

test('the missing-tool line names the tool and the way to install it', () => {
  const line = missingToolLine({ tool: 'uv', hint: 'install uv: https://example.org' });
  assert.match(line, /^uv is not installed \(install uv/);
  for (const c of CHECKS.filter((x) => x.tool && !x.skipExit)) {
    assert.match(missingToolLine(c), new RegExp(c.tool.split('+')[0]));
  }
});

test('parseArgs reads flags and the environment; "--" from pnpm is ignored', () => {
  assert.deepEqual(parseArgs(['--', '--reports'], {}).reports, true);
  assert.equal(parseArgs([], { LINT_STRICT: '1' }).strict, true);
  assert.equal(parseArgs([], { LINT_REPORTS: '1' }).reports, true);
  const args = parseArgs(['--strict', '--only', 'eslint,layers', '--skip', 'docs']);
  assert.deepEqual([args.strict, args.only, args.skip], [true, ['eslint', 'layers'], ['docs']]);
  assert.throws(() => parseArgs(['--nope']), /unknown argument/);
});

test('selectChecks honours --only and --skip and rejects unknown ids', () => {
  assert.deepEqual(
    selectChecks(parseArgs(['--only', 'docs,flags'])).map((c) => c.id),
    ['flags', 'docs'],
  );
  const all = selectChecks(parseArgs(['--skip', 'docs']));
  assert.equal(all.length, CHECKS.length - 1);
  assert.throws(() => selectChecks(parseArgs(['--only', 'nope'])), /unknown check: nope/);
});

test('lintChecksFor maps a file type to the checks that must run, without a list of services', () => {
  assert.ok(lintChecksFor(['contracts/openapi/bff.yaml']).includes('contracts'));
  assert.ok(lintChecksFor(['contracts/openapi/bff.yaml']).includes('api-types'));
  assert.ok(
    lintChecksFor(['services/filing-service/src/test/kotlin/a/FooTest.kt']).includes(
      'test-quality',
    ),
  );
  assert.ok(
    lintChecksFor(['services/tax-engine/src/main/resources/rulepacks/BG/2026/pack.yaml']).includes(
      'rulepacks',
    ),
  );
  assert.deepEqual(lintChecksFor(['README.md']), []);
  assert.equal(lintChecksFor([], true).length, CHECKS.filter((c) => c.ci === 'lint').length);
});

test('computeAffected has a lint list: empty for a docs change, complete when ci-affected itself changes', () => {
  assert.deepEqual(computeAffected(root, ['docs/engineering/linting.md']).lint, []);
  const all = computeAffected(root, ['scripts/lint.mjs']).lint;
  assert.deepEqual(
    all,
    CHECKS.filter((c) => c.ci === 'lint').map((c) => c.id),
  );
  assert.ok(computeAffected(root, ['scripts\\check-migrations.mjs']).lint.includes('migrations'));
});

test('ci.yml passes the lint output on, runs the job with --strict --reports and uploads the SARIF artifact', () => {
  const yml = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
  assert.match(yml, /lint: \$\{\{ steps\.affected\.outputs\.lint \}\}/);
  assert.match(yml, /docs lint; do/);
  assert.match(yml, /node scripts\/lint\.mjs --strict --reports --only/);
  assert.match(yml, /build\/reports\/sarif/);
  assert.doesNotMatch(yml, /codeql-action\/upload-sarif/, 'no code scanning upload from CI');
});

test('build/ is git-ignored and the lint commands used by the table exist', () => {
  assert.match(readFileSync(join(root, '.gitignore'), 'utf8'), /^\/?build\/?$/m);
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.lint, 'node scripts/lint.mjs');
  for (const c of CHECKS) {
    for (const m of c.run.matchAll(/pnpm ([\w:-]+)/g)) {
      if (['-r', '--filter', 'exec'].includes(m[1])) continue;
      assert.ok(pkg.scripts[m[1]], `${c.id}: pnpm ${m[1]} is not a root script`);
    }
    for (const m of c.run.matchAll(/node (scripts\/[\w./-]+\.mjs)/g)) {
      assert.ok(existsSync(join(root, m[1])), `${c.id}: ${m[1]} is missing`);
    }
  }
});

test('the inventory in docs/engineering/coding-excellence.md lists every check with its command', () => {
  const doc = readFileSync(join(root, 'docs/engineering/coding-excellence.md'), 'utf8');
  for (const c of CHECKS) {
    const row = doc.split('\n').find((l) => l.startsWith(`| \`${c.id}\``));
    assert.ok(row, `${c.id} is missing from the inventory`);
    assert.ok(
      row.includes(c.run.replace(/\|/g, '\\|')),
      `${c.id}: the command differs from the table`,
    );
  }
});

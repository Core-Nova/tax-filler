// Tests of scripts/lint.mjs (CE10): skip and strict behaviour, exit codes and SARIF files, with a fake runner.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseArgs } from './lib/lint-checks.mjs';
import { sarifProblems } from './lib/sarif.mjs';
import { runLint } from './lint.mjs';

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'lint-'));
  mkdirSync(join(root, 'scripts'), { recursive: true });
  writeFileSync(join(root, 'scripts', 'bad.mjs'), '');
  const out = [];
  const io = { log: (m) => out.push(m), error: (m) => out.push(m) };
  return { root, out, io, done: () => rmSync(root, { recursive: true, force: true }) };
}

const ok = { code: 0, stdout: '', stderr: '' };
const checks = [
  { id: 'good', run: 'good', paths: /x/, ci: null },
  { id: 'bad', run: 'bad', paths: /x/, ci: null },
  {
    id: 'wrapped',
    run: 'wrapped',
    paths: /x/,
    ci: 'filelint',
    ciTool: true,
    skipExit: 2,
    tool: 'hadolint',
  },
  {
    id: 'needs-uv',
    run: 'uv',
    paths: /x/,
    ci: 'python',
    ciTool: true,
    tool: 'uv',
    hint: 'install uv',
  },
  { id: 'off', run: 'off', paths: /x/, ci: null, disabled: 'not enabled yet' },
];

function fakeRunner(seen) {
  return async (command) => {
    seen.push(command);
    if (command === 'bad')
      return { code: 1, stdout: '', stderr: 'scripts/bad.mjs:3 broke it\nsecond line' };
    if (command === 'wrapped')
      return {
        code: 2,
        stdout: '',
        stderr: 'lint:docker: tool not installed: hadolint (run pnpm vm x.sh)',
      };
    return ok;
  };
}

async function lint(argv, probe = () => false) {
  const s = setup();
  const seen = [];
  const code = await runLint(
    parseArgs(argv),
    { root: s.root, io: s.io, runner: fakeRunner(seen), probe },
    checks,
  );
  return { ...s, code, seen, text: s.out.join('\n') };
}

test('a failing check fails the run, the others still run, and the summary lists everything', async () => {
  const r = await lint([], () => true);
  try {
    assert.equal(r.code, 1);
    assert.deepEqual(r.seen, ['good', 'bad', 'wrapped', 'uv']);
    assert.match(r.text, /FAIL\s+bad/);
    assert.match(r.text, /PASS\s+good/);
    assert.match(r.text, /2 passed, 1 failed, 2 skipped/);
  } finally {
    r.done();
  }
});

test('skips name the tool and how to install it, and never fail without --strict', async () => {
  const r = await lint(['--only', 'wrapped,needs-uv,off'], (t) => t !== 'uv');
  try {
    assert.equal(r.code, 0);
    assert.match(r.text, /SKIPPED wrapped: .*hadolint.*pnpm vm x\.sh/);
    assert.match(r.text, /SKIPPED needs-uv: uv is not installed \(install uv\)/);
    assert.match(r.text, /SKIPPED off: not enabled yet/);
    assert.deepEqual(r.seen, ['wrapped'], 'the probe skips the command; the wrapper skips itself');
  } finally {
    r.done();
  }
});

test('--strict turns a skip into a failure for tools CI has, not for a disabled check', async () => {
  const r = await lint(['--strict', '--only', 'wrapped,needs-uv,off'], (t) => t !== 'uv');
  try {
    assert.equal(r.code, 1);
    assert.match(r.text, /FAIL\s+wrapped/);
    assert.match(r.text, /FAIL\s+needs-uv/);
    assert.match(r.text, /SKIP\s+off/);
  } finally {
    r.done();
  }
});

test('--reports writes valid SARIF for passed and failed checks, none for skipped ones', async () => {
  const r = await lint(['--reports'], () => true);
  try {
    const dir = join(r.root, 'build', 'reports', 'sarif');
    const good = JSON.parse(readFileSync(join(dir, 'good.sarif'), 'utf8'));
    assert.deepEqual(sarifProblems(good), []);
    assert.deepEqual(good.runs[0].results, []);
    const bad = JSON.parse(readFileSync(join(dir, 'bad.sarif'), 'utf8'));
    assert.deepEqual(sarifProblems(bad), []);
    assert.equal(bad.runs[0].results.length, 2);
    assert.equal(
      bad.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri,
      'scripts/bad.mjs',
    );
    assert.equal(existsSync(join(dir, 'wrapped.sarif')), false);
    assert.equal(existsSync(join(dir, 'off.sarif')), false);
    const summary = JSON.parse(
      readFileSync(join(r.root, 'build', 'reports', 'lint-summary.json'), 'utf8'),
    );
    assert.equal(summary.checks.length, 5);
    assert.ok(!JSON.stringify(good).includes(r.root.replaceAll('\\', '/')));
  } finally {
    r.done();
  }
});

test('without --reports nothing is written under build/', async () => {
  const r = await lint([], () => true);
  try {
    assert.equal(existsSync(join(r.root, 'build')), false);
  } finally {
    r.done();
  }
});

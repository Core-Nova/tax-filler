// Tests of the pure parts of scripts/scan-semgrep.mjs (CE09): report parsing, counting, baseline comparison.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  BASELINE,
  PACKS,
  compare,
  countByRuleAndPath,
  findingsOf,
  readBaseline,
  scanCommand,
  updatedBaseline,
} from './scan-semgrep.mjs';

const report = (results, errors = []) =>
  `warning noise\nSEMGREP-JSON-BEGIN\n${JSON.stringify({ results, errors })}`;
const result = (rule, path, line) => ({ check_id: rule, path, start: { line } });

test('findings come from the JSON after the marker, with normalised paths', () => {
  const found = findingsOf(report([result('a.b.rule', '.\\x\\Y.kt', 3)]));
  assert.deepEqual(found, [{ rule: 'a.b.rule', path: 'x/Y.kt', line: 3 }]);
});

test('a fatal Semgrep error is an error, not "no findings"', () => {
  assert.throws(() => findingsOf(report([], [{ level: 'error', message: 'boom' }])), /boom/);
  assert.deepEqual(findingsOf(report([], [{ level: 'warn', message: 'skipped' }])), []);
});

test('counts are per rule and file, sorted', () => {
  const counts = countByRuleAndPath([
    { rule: 'r2', path: 'b.py', line: 1 },
    { rule: 'r1', path: 'a.ts', line: 1 },
    { rule: 'r1', path: 'a.ts', line: 9 },
  ]);
  assert.deepEqual(counts, [
    { rule: 'r1', path: 'a.ts', count: 2 },
    { rule: 'r2', path: 'b.py', count: 1 },
  ]);
});

test('a finding beyond the baseline fails; fewer findings than the baseline fail too', () => {
  const baseline = [{ rule: 'r1', path: 'a.ts', count: 2, reason: 'why' }];
  assert.deepEqual(compare([{ rule: 'r1', path: 'a.ts', count: 2 }], baseline), []);
  assert.match(compare([{ rule: 'r1', path: 'a.ts', count: 3 }], baseline)[0], /allows 2/);
  assert.match(compare([{ rule: 'r1', path: 'a.ts', count: 1 }], baseline)[0], /--update/);
  assert.match(compare([], baseline)[0], /not found/);
  assert.match(compare([{ rule: 'r9', path: 'c.py', count: 1 }], baseline)[0], /allows 0/);
});

test('a baseline entry needs a reason and a positive count', () => {
  const bad = [{ rule: 'r1', path: 'a.ts', count: 1, reason: ' ' }];
  assert.match(compare([{ rule: 'r1', path: 'a.ts', count: 1 }], bad)[0], /no reason/);
});

test('--update keeps the reason of an old entry and leaves new ones empty', () => {
  const old = [{ rule: 'r1', path: 'a.ts', count: 5, reason: 'kept' }];
  const next = updatedBaseline(
    [
      { rule: 'r1', path: 'a.ts', count: 2 },
      { rule: 'r2', path: 'b.py', count: 1 },
    ],
    old,
  );
  assert.deepEqual(next, [
    { rule: 'r1', path: 'a.ts', count: 2, reason: 'kept' },
    { rule: 'r2', path: 'b.py', count: 1, reason: '' },
  ]);
});

test('the scan uses the open-source packs, no telemetry and no login', () => {
  const script = readFileSync(new URL('./vm-semgrep.sh', import.meta.url), 'utf8');
  for (const pack of PACKS) assert.ok(script.includes(`--config ${pack}`), pack);
  assert.ok(script.includes('--metrics=off'));
  assert.ok(!/semgrep login|--pro|SEMGREP_APP_TOKEN/.test(script));
  assert.ok(scanCommand().includes('vm-semgrep.sh'));
  assert.deepEqual(PACKS, ['p/kotlin', 'p/typescript', 'p/python']);
});

test('the committed baseline is well formed: reasons present, paths unique, none ignored', () => {
  const baseline = readBaseline();
  assert.deepEqual(
    compare(
      baseline.map(({ rule, path, count }) => ({ rule, path, count })),
      baseline,
    ),
    [],
  );
  const keys = baseline.map((e) => `${e.rule}\t${e.path}`);
  assert.equal(new Set(keys).size, keys.length, `${BASELINE}: duplicate entry`);
  const ignore = readFileSync(new URL('../.semgrepignore', import.meta.url), 'utf8');
  assert.ok(ignore.includes('node_modules'));
});

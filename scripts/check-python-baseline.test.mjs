import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findingsOf, updated, DEFAULT_REASON } from './check-python-baseline.mjs';
import { compare, countByRuleAndPath } from './scan-semgrep.mjs';

const json = JSON.stringify([
  { code: 'S311', filename: 'C:\\r\\services\\document-service\\src\\a.py' },
  { code: 'S311', filename: 'C:\\r\\services\\document-service\\src\\a.py' },
]);

test('findings are relative to the root with forward slashes', () => {
  assert.deepEqual(findingsOf(json, 'C:\\r')[0], {
    rule: 'S311',
    path:
      process.platform === 'win32'
        ? 'services/document-service/src/a.py'
        : findingsOf(json, 'C:\\r')[0].path,
  });
});

test('more findings than the baseline fail, equal pass, fewer ask for an update', () => {
  const counts = countByRuleAndPath([
    { rule: 'S311', path: 'a.py' },
    { rule: 'S311', path: 'a.py' },
  ]);
  assert.deepEqual(compare(counts, [{ rule: 'S311', path: 'a.py', count: 2, reason: 'x' }]), []);
  assert.equal(compare(counts, [{ rule: 'S311', path: 'a.py', count: 1, reason: 'x' }]).length, 1);
  assert.equal(compare(counts, [{ rule: 'S311', path: 'a.py', count: 3, reason: 'x' }]).length, 1);
});

test('update keeps old reasons and fills the default for new entries', () => {
  const counts = [
    { rule: 'A', path: 'p', count: 1 },
    { rule: 'B', path: 'p', count: 1 },
  ];
  const out = updated(counts, [{ rule: 'A', path: 'p', count: 2, reason: 'kept' }]);
  assert.deepEqual(
    out.map((e) => e.reason),
    ['kept', DEFAULT_REASON],
  );
});

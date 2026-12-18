import assert from 'node:assert/strict';
import { test } from 'node:test';
import { combine, runAll, wrappers } from './lint-other.mjs';

test('all passing is 0, new findings are 1', () => {
  assert.equal(combine([0, 0, 0, 0], false), 0);
  assert.equal(combine([0, 1, 0, 0], false), 1);
  assert.equal(combine([2, 1, 0, 0], true), 1);
});

test('a missing tool skips unless strict', () => {
  assert.equal(combine([2, 2, 0, 2], false), 0);
  assert.equal(combine([2, 2, 0, 2], true), 1);
});

test('every wrapper runs once, in order', () => {
  const seen = [];
  const code = runAll(false, (w) => (seen.push(w), 0));
  assert.deepEqual(seen, wrappers);
  assert.equal(code, 0);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kb, overBudget, padBudget, sizesOf } from './bundleBudget.mjs';

test('a new budget is the measured size plus 10 %, rounded up to a whole KiB', () => {
  assert.equal(padBudget(1000), 2048);
  assert.equal(padBudget(10240), 11264);
  assert.equal(padBudget(5836728) % 1024, 0);
  assert.ok(padBudget(5836728) >= 5836728 * 1.1);
  assert.ok(padBudget(5836728) < 5836728 * 1.1 + 1024);
});

test('sizesOf gives the raw and the gzip size', () => {
  const sizes = sizesOf(Buffer.alloc(10000, 'a'));
  assert.equal(sizes.raw, 10000);
  assert.ok(sizes.gzip > 0 && sizes.gzip < 100);
});

test('overBudget lists the figures above the budget and ignores keys the budget lacks', () => {
  const budget = { a: 100, b: 200 };
  assert.deepEqual(overBudget({ a: 101, b: 200, c: 9 }, budget, ['a', 'b', 'c']), ['a']);
  assert.deepEqual(overBudget({ a: 100, b: 200 }, budget, ['a', 'b']), []);
});

test('kb rounds to whole kilobytes', () => {
  assert.equal(kb(2048), '2 KB');
  assert.equal(kb(1536), '2 KB');
});

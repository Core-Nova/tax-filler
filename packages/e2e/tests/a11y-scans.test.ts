import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';

import { isOnOrigin, oneAtATime } from './a11y-scans.ts';

/** A scan that notes its start and its end, with other work able to run in between. */
async function noted(name: string, log: string[]): Promise<string> {
  log.push(`${name} starts`);
  await nextTurn();
  log.push(`${name} ends`);
  return name;
}

void test('two scans of one page run one after the other, and both answer', async () => {
  const page = {};
  const log: string[] = [];
  const results = await Promise.all([
    oneAtATime(page, () => noted('first', log)),
    oneAtATime(page, () => noted('second', log)),
  ]);
  assert.deepEqual(results, ['first', 'second']);
  assert.deepEqual(log, ['first starts', 'first ends', 'second starts', 'second ends']);
});

void test('a scan that fails tells its own caller and does not stop the next one', async () => {
  const page = {};
  const failed = oneAtATime(page, () => Promise.reject(new Error('the page navigated')));
  const next = oneAtATime(page, () => Promise.resolve('scanned'));
  await assert.rejects(failed, /the page navigated/);
  assert.equal(await next, 'scanned');
});

void test('scans of two pages do not wait for each other', async () => {
  const log: string[] = [];
  await Promise.all([
    oneAtATime({}, () => noted('one page', log)),
    oneAtATime({}, () => noted('other page', log)),
  ]);
  assert.deepEqual(log.slice(0, 2), ['one page starts', 'other page starts']);
});

void test('a page is on an origin by scheme, host and port, not by what its address contains', () => {
  const mock = 'http://localhost:8189/google';
  assert.equal(isOnOrigin('http://localhost:8189/google/authorize?state=x', mock), true);
  assert.equal(isOnOrigin('http://localhost:8081/login?next=http://localhost:8189/', mock), false);
  assert.equal(isOnOrigin('http://localhost:8188/google/authorize', mock), false);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  STEPS,
  coverage,
  enforcedGroups,
  journeysOfScript,
  problems,
  scriptJourneys,
} from './perf-journeys.mjs';

const table = JSON.parse(readFileSync(new URL('../perf/budgets.json', import.meta.url), 'utf8'));
const byScript = scriptJourneys();

test('journeysOfScript reads literal journeys and expands the prod-vm template', () => {
  assert.deepEqual(journeysOfScript("thresholdsFor(BUDGETS, 'peak')"), ['peak']);
  assert.deepEqual(
    journeysOfScript('thresholdsFor(BUDGETS, `prod-vm-${name}`, false)', ['a', 'b']),
    ['prod-vm-a', 'prod-vm-b'],
  );
  assert.deepEqual(journeysOfScript('nothing here'), []);
});

test('every k6 script in perf/ applies the budgets of journeys that exist, and every journey is run', () => {
  assert.deepEqual(problems(table, byScript), []);
});

test('problems names a script without budgets, a missing journey and an unused group', () => {
  const t = {
    groups: { a: { p95: 1 }, b: { p95: 1 } },
    journeys: { j: { groups: ['a'] }, k: { groups: ['a'] } },
  };
  const found = problems(t, { 'x.js': [], 'y.js': ['j', 'zzz'] });
  assert.equal(found.length, 4);
  assert.match(found.join('\n'), /x\.js applies no budget/);
  assert.match(found.join('\n'), /journey zzz has no entry/);
  assert.match(found.join('\n'), /journey k .* no script/);
  assert.match(found.join('\n'), /group b belongs to no journey/);
});

test('enforcedGroups lists the groups whose duration is a threshold', () => {
  assert.deepEqual([...enforcedGroups(table, ['firm-search'])], ['firm-search']);
});

test('every step of the main journeys has a budget enforced by a script', () => {
  const gaps = coverage(table, byScript).filter((r) => !r.budgeted);
  assert.deepEqual(
    gaps.map((r) => `${r.journey} / ${r.step}`),
    [],
  );
  assert.ok(STEPS.length >= 14);
});

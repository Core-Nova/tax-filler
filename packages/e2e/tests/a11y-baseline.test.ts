import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  type BaselineFile,
  type Finding,
  diffScreen,
  findingsOf,
  parseBaseline,
  prune,
  screenKey,
  seed,
  verdict,
} from './a11y-baseline.ts';

const f = (rule: string, selector: string, screen = 'desktop:/firm'): Finding => ({
  screen,
  rule,
  selector,
});
const base = (entries: Finding[], seeded = true): BaselineFile => ({
  seeded,
  ceiling: entries.length,
  entries,
});

test('screenKey folds ids, query and trailing slash, and keeps the project', () => {
  assert.equal(
    screenKey(
      'mobile',
      'http://localhost:8082/firm/clients/3f2a9c1e-1b2c-4d3e-8f90-123456789abc?x=1',
    ),
    'mobile:/firm/clients/:id',
  );
  assert.equal(screenKey('desktop', 'http://localhost:8082/portal/'), 'desktop:/portal');
  assert.equal(screenKey('desktop', 'http://localhost:8082/'), 'desktop:/');
  assert.equal(
    screenKey('desktop', 'http://localhost:8082/invoices/12345'),
    'desktop:/invoices/:id',
  );
});

test('findingsOf makes one finding per node and joins frame targets', () => {
  const got = findingsOf('desktop:/', [
    { id: 'color-contrast', nodes: [{ target: ['#a'] }, { target: [['#f', '.b']] }] },
  ]);
  assert.deepEqual(
    got.map((x) => x.selector),
    ['#a', '#f .b'],
  );
});

test('a known finding passes, a new one is added, a missing one is fixed', () => {
  const b = base([f('label', '#a'), f('region', '#b')]);
  const d = diffScreen(b, 'desktop:/firm', [f('label', '#a'), f('image-alt', '#c')]);
  assert.deepEqual(d.added, [f('image-alt', '#c')]);
  assert.deepEqual(d.fixed, [f('region', '#b')]);
});

test('entries of other screens are neither fixed nor matched', () => {
  const b = base([f('label', '#a', 'desktop:/other')]);
  const d = diffScreen(b, 'desktop:/firm', [f('label', '#a')]);
  assert.equal(d.added.length, 1);
  assert.equal(d.fixed.length, 0);
});

test('prune only removes and lowers the ceiling; it never adds', () => {
  const b = base([f('label', '#a'), f('region', '#b')]);
  const p = prune(b, [f('label', '#a'), f('new-rule', '#z')], new Set(['desktop:/firm']));
  assert.deepEqual(p.entries, [f('label', '#a')]);
  assert.equal(p.ceiling, 1);
});

test('prune keeps the entries of screens the run did not scan', () => {
  const b = base([f('label', '#a'), f('region', '#b', 'desktop:/other')]);
  const p = prune(b, [], new Set(['desktop:/firm']));
  assert.deepEqual(p.entries, [f('region', '#b', 'desktop:/other')]);
});

test('seed works once, then refuses', () => {
  const s = seed(base([], false), [f('a', '#1'), f('a', '#1'), f('b', '#2')]);
  assert.equal(s.seeded, true);
  assert.equal(s.entries.length, 2);
  assert.equal(s.ceiling, 2);
  assert.throws(() => seed(s, [f('c', '#3')]), /only shrink/);
});

test('verdict fails new findings once seeded and only warns before', () => {
  const added = [f('label', '#a')];
  assert.equal(verdict(base([], true), { added, fixed: [] }).fail.length, 1);
  const before = verdict(base([], false), { added, fixed: [] });
  assert.equal(before.fail.length, 0);
  assert.equal(before.warn.length, 1);
});

test('the committed baseline parses and never exceeds its ceiling', () => {
  const file = parseBaseline(
    readFileSync(new URL('./a11y-baseline.json', import.meta.url), 'utf8'),
  );
  assert.ok(file.entries.length <= file.ceiling);
  const keys = new Set(file.entries.map((e) => `${e.screen}|${e.rule}|${e.selector}`));
  assert.equal(keys.size, file.entries.length, 'no duplicate entries');
});

test('parseBaseline rejects a malformed file', () => {
  assert.throws(() => parseBaseline('{"entries": []}'), /expected/);
});

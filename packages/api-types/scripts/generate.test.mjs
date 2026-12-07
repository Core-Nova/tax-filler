import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CONTRACTS_DIR, contractNames, differences, header } from './generate.mjs';

test('every contract in contracts/openapi gets a generated file', () => {
  const names = contractNames(CONTRACTS_DIR);
  for (const name of ['bff', 'bff-firm', 'filing', 'identity', 'practice', 'work']) {
    assert.ok(names.includes(name), `${name}.yaml is generated`);
  }
});

test('contractNames reads only .yaml files, sorted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'api-types-'));
  for (const f of ['work.yaml', 'audit.yaml', 'README.md', 'x.json'])
    writeFileSync(join(dir, f), '');
  assert.deepEqual(contractNames(dir), ['audit', 'work']);
});

test('differences: in step means no problems', () => {
  const files = new Map([['bff', 'a']]);
  assert.deepEqual(differences(files, new Map(files)), []);
});

test('differences: missing, out of date and stale files are each reported', () => {
  const fresh = new Map([
    ['bff', 'new'],
    ['work', 'w'],
  ]);
  const onDisk = new Map([
    ['bff', 'old'],
    ['gone', 'g'],
  ]);
  assert.deepEqual(differences(fresh, onDisk), [
    'src/generated/bff.ts is out of date',
    'src/generated/work.ts is missing',
    'src/generated/gone.ts has no contract (stale)',
  ]);
});

test('the header names the contract it came from', () => {
  assert.match(header('bff-firm'), /contracts\/openapi\/bff-firm\.yaml/);
});

import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkRegistry, expiredFlags, schemaProblems } from './check-flags.mjs';

const registryPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'flags', 'registry.yaml');

const base = {
  description: 'd',
  owner: 'o',
  type: 'boolean',
  default: false,
  client: true,
  removeBy: '2027-01-01',
};
const valid = { flags: { 'area.thing': base } };

test('the real registry is valid and has no expired flag on the day of writing', () => {
  assert.deepEqual(checkRegistry(registryPath, new Date('2026-11-16T12:00:00Z')), []);
});

test('the real registry is valid and has no expired flag today', () => {
  assert.deepEqual(checkRegistry(registryPath), []);
});

test('a valid document has no problems', () => {
  assert.deepEqual(schemaProblems(valid), []);
});

test('bad keys, types and dates are reported', () => {
  const bad = {
    flags: {
      Bad: base,
      'a.b': { ...base, type: 'number' },
      'a.c': { ...base, removeBy: '31.12.2027' },
      'a.d': { ...base, default: 'yes' },
      'a.e': { ...base, owner: '', extra: 1 },
    },
  };
  assert.equal(schemaProblems(bad).length, 6);
});

test('a variant flag needs its variants and a default among them', () => {
  const variant = { ...base, type: 'variant', default: 'a' };
  assert.equal(schemaProblems({ flags: { 'a.v': variant } }).length, 1);
  assert.deepEqual(schemaProblems({ flags: { 'a.v': { ...variant, variants: ['a', 'b'] } } }), []);
  assert.equal(schemaProblems({ flags: { 'a.v': { ...variant, variants: ['b'] } } }).length, 1);
});

test('a flag past its removeBy date fails, on the day itself it still passes', () => {
  assert.deepEqual(expiredFlags(valid, new Date('2027-01-01T12:00:00Z')), []);
  assert.equal(expiredFlags(valid, new Date('2027-01-02T00:00:00Z')).length, 1);
});

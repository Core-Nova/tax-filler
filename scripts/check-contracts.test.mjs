import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkContracts, collectRefs, contractProblems, resolves } from './check-contracts.mjs';

const OPENAPI = ['paths', 'components'];
const good = `
openapi: 3.1.0
paths:
  /a:
    get:
      responses:
        '200': { $ref: '#/components/responses/Ok' }
components:
  responses:
    Ok: { description: ok }
`;

test('the real contracts are valid', () => {
  assert.deepEqual(checkContracts(), []);
});

test('a valid document has no problems', () => {
  assert.deepEqual(contractProblems(good, OPENAPI), []);
});

test('a duplicated components block is reported', () => {
  const problems = contractProblems(`${good}components:\n  schemas: {}\n`, OPENAPI);
  assert.ok(problems.length > 0);
});

test('a truncated, spliced line is reported', () => {
  const spliced = good.replace('/a:', "/a:\n    parameters:\n      - { pattern: '^[a-z]{1,40}");
  assert.ok(contractProblems(spliced, OPENAPI).length > 0);
});

test('a missing block is reported', () => {
  assert.deepEqual(contractProblems('openapi: 3.1.0\npaths: {}\n', OPENAPI), [
    'expected exactly one top-level `components:`, found 0',
  ]);
});

test('a $ref that points nowhere is reported', () => {
  const broken = good.replace('responses/Ok', 'responses/Nope');
  assert.deepEqual(contractProblems(broken, OPENAPI), [
    '$ref does not resolve: #/components/responses/Nope',
  ]);
});

test('refs are collected and pointers escape slashes', () => {
  assert.deepEqual(collectRefs({ a: [{ $ref: '#/x' }], b: { $ref: '#/y' } }), ['#/x', '#/y']);
  assert.ok(resolves({ paths: { '/a/b': {} } }, '#/paths/~1a~1b'));
  assert.ok(!resolves({ paths: {} }, '#/paths/missing'));
  assert.ok(resolves({}, 'other.yaml#/x'));
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  breakingProblems,
  fieldMapProblems,
  matrixSection,
  operationProblems,
  operationReach,
  readFieldMap,
  readOperations,
  rootFields,
} from './graphql-contract.mjs';
import { readFileSync } from 'node:fs';

const BASE = 'type Query { me: Me, cases: [Me!] }\ntype Me { id: ID!, tier: String! }\n';

test('a removed field is breaking', () => {
  const next = 'type Query { me: Me, cases: [Me!] }\ntype Me { id: ID! }\n';
  const found = breakingProblems(BASE, next);
  assert.equal(found.length, 1);
  assert.match(found[0], /FIELD_REMOVED.*Me\.tier/);
});

test('an added optional field is not breaking', () => {
  const next = BASE.replace('tier: String!', 'tier: String!, nick: String');
  assert.deepEqual(breakingProblems(BASE, next), []);
});

test('an operation that does not validate fails; a good one passes', () => {
  const good = { file: 'Who.graphql', text: 'query Who { me { id } }' };
  const unknown = { file: 'Bad.graphql', text: 'query Bad { me { nope } }' };
  const misnamed = { file: 'Other.graphql', text: 'query Who { me { id } }' };
  const broken = { file: 'Syntax.graphql', text: 'query Syntax { me { ' };
  assert.deepEqual(operationProblems(BASE, [good]), []);
  assert.match(operationProblems(BASE, [unknown])[0], /Bad\.graphql: .*nope/);
  assert.match(operationProblems(BASE, [misnamed])[0], /named as the file/);
  assert.match(operationProblems(BASE, [broken])[0], /Syntax\.graphql/);
});

test('every root field needs a map entry with a known route', () => {
  assert.deepEqual(rootFields(BASE), ['Query.me', 'Query.cases']);
  const routes = new Set(['GET /a']);
  const map = { 'Query.me': { route: 'GET /a' }, 'Query.gone': { route: 'GET /a' } };
  const found = fieldMapProblems(BASE, map, routes);
  assert.equal(found.length, 2);
  assert.match(found[0], /no entry for Query\.cases/);
  assert.match(found[1], /Query\.gone is not a root field/);
  const unknownRoute = fieldMapProblems(
    BASE,
    { ...map, 'Query.cases': { route: 'GET /b' } },
    routes,
  );
  assert.match(unknownRoute.join('\n'), /Query\.cases names route `GET \/b`/);
});

test('the matrix section lists fields read and the route permission', () => {
  const text = 'query Who { me { id tier } cases { id } }';
  assert.deepEqual(operationReach(text)[0], { type: 'Query', field: 'me', reads: ['id', 'tier'] });
  const map = { 'Query.me': { route: 'GET /a' }, 'Query.cases': { route: 'GET /b' } };
  const lines = matrixSection([{ file: 'Who.graphql', text }], map, (r) => `perm ${r}`);
  assert.ok(lines.includes('| Who | `me` | `id`, `tier` | `GET /a` | perm GET /a |'));
  assert.ok(lines.includes('| Who | `cases` | `id` | `GET /b` | perm GET /b |'));
});

test('the committed operations validate against the committed schema', () => {
  const sdl = readFileSync(new URL('../contracts/graphql/schema.graphql', import.meta.url), 'utf8');
  assert.deepEqual(operationProblems(sdl.replace(/\r\n/g, '\n'), readOperations()), []);
  assert.ok(Object.keys(readFieldMap()).length > 0);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compare, countErrors } from './check-tsc.mjs';

test('countErrors groups by package, file and code', () => {
  const out = [
    "src/a.ts(1,2): error TS2322: Type 'x' is not assignable.",
    '  continuation line',
    'src/a.ts(5,1): error TS2322: Again.',
    'src\\b.ts(3,3): error TS2532: Object is possibly undefined.',
  ].join('\r\n');
  assert.deepEqual(countErrors('apps/x', out), {
    'apps/x|src/a.ts|TS2322': 2,
    'apps/x|src/b.ts|TS2532': 1,
  });
});

test('compare passes when equal and fails on new or grown errors', () => {
  assert.deepEqual(compare({ a: 1 }, { a: 1 }), []);
  assert.equal(compare({ a: 2 }, { a: 1 }).length, 1);
  assert.equal(compare({ b: 1 }, {}).length, 1);
});

test('compare reports stale baseline entries so the file only shrinks', () => {
  assert.equal(compare({}, { a: 1 }).length, 1);
  assert.equal(compare({ a: 1 }, { a: 2 }).length, 1);
});

test('countErrors counts errors without a file under (global)', () => {
  assert.deepEqual(
    countErrors('apps/x', "error TS2688: Cannot find type definition file for 'node'."),
    {
      'apps/x|(global)|TS2688': 1,
    },
  );
});

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

test('CI generates the ignored Expo types before it lints and type-checks a package', () => {
  const workflow = read('.github/workflows/ci.yml');
  const generate = workflow.indexOf('run --if-present types:generate');
  assert.ok(generate > 0);
  assert.ok(generate < workflow.indexOf('pnpm exec eslint "$DIR"'));
  assert.ok(generate < workflow.indexOf('run typecheck'));
  assert.ok(JSON.parse(read('apps/client/package.json')).scripts['types:generate']);
});

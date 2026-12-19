import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  againstBaseline,
  exportedNames,
  mentions,
  unusedExports,
  withoutComments,
} from './unusedExports.mjs';

function checkedPath(p) {
  return p.startsWith('src/') && !p.startsWith('src/app/');
}

test('declarations, lists with renames and type exports are found; default exports are not', () => {
  const text = [
    'export const a = 1;',
    'export async function b() {}',
    'export type C = string;',
    'export interface D {}',
    'export enum E { X }',
    'export { f, g as h, type I };',
    'export default function main() {}',
  ].join('\n');
  assert.deepEqual(exportedNames(text).sort(), ['C', 'D', 'E', 'a', 'b', 'f', 'h', 'I'].sort());
});

test('an export inside a comment is not an export, and a name in a comment is not a use', () => {
  assert.deepEqual(exportedNames('// export const a = 1;\n/* export const b = 2 */'), []);
  assert.equal(withoutComments('x // note about foo\ny').includes('foo'), false);
  assert.equal(withoutComments("const u = 'http://x';").includes('http://x'), true);
});

test('a name matches as a whole word only', () => {
  assert.equal(mentions('use(foo)', 'foo'), true);
  assert.equal(mentions('foobar fooX $foo', 'foo'), false);
  assert.equal(mentions('a$x()', '$x'), false, 'a dollar name glued to another word is not a use');
  assert.equal(mentions('x($y)', '$y'), true);
});

test('an export that no other file mentions is reported, a used one is not', () => {
  const files = [
    { path: 'src/a.ts', text: 'export const used = 1;\nexport const lonely = 2;\nlonely;' },
    { path: 'src/b.ts', text: "import { used } from './a';" },
    { path: 'src/app/route.tsx', text: 'export const routeOnly = 1;' },
  ];
  assert.deepEqual(unusedExports(files, checkedPath), ['src/a.ts#lonely']);
});

test('the baseline separates new findings from entries that went away', () => {
  assert.deepEqual(againstBaseline(['a#x', 'b#y'], ['a#x', 'c#z']), {
    fresh: ['b#y'],
    stale: ['c#z'],
  });
});

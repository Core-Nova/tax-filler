import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chunkWithSource,
  chunksToLoad,
  firstLoadFiles,
  htmlScripts,
  kb,
  overBudget,
  padBudget,
  sizesOf,
  withoutMapComments,
} from './bundleBudget.mjs';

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

test('the comments --source-maps adds are left out of the measured code', () => {
  const code = '__r(1);\n//# sourceMappingURL=/_expo/static/js/web/a.js.map\n//# debugId=1-2';
  assert.equal(withoutMapComments(code), '__r(1);');
  assert.equal(withoutMapComments('__r(1);'), '__r(1);');
  assert.equal(withoutMapComments('a("//# debugId=x");\nb();'), 'a("//# debugId=x");\nb();');
});

test('htmlScripts lists the scripts index.html loads, by file name', () => {
  const html =
    '<script src="/_expo/static/js/web/__expo-metro-runtime-1.js" defer></script>' +
    '<script defer src="/_expo/static/js/web/entry-2.js"></script><script>inline()</script>';
  assert.deepEqual(htmlScripts(html), ['__expo-metro-runtime-1.js', 'entry-2.js']);
});

const MAPS = new Map([
  ['entry-1.js', { sections: [{ map: { sources: ['/node_modules/react/index.js'] } }] }],
  ['index-2.js', { sections: [{ map: { sources: ['/apps/client/src/app/index.tsx'] } }] }],
  ['index-3.js', { sections: [{ map: { sources: ['/apps/client/src/app/firm/index.tsx'] } }] }],
  ['[id]-4.js', { sources: ['C:\\repo\\apps\\client\\src\\app\\documents\\[id].tsx'] }],
]);

test('chunkWithSource finds the chunk of a route module by its path', () => {
  assert.equal(chunkWithSource(MAPS, 'src/app/index.tsx'), 'index-2.js');
  assert.equal(chunkWithSource(MAPS, 'src/app/firm/index.tsx'), 'index-3.js');
  assert.equal(chunkWithSource(MAPS, 'src/app/documents/[id].tsx'), '[id]-4.js');
  assert.equal(chunkWithSource(MAPS, 'src/app/_layout.tsx'), null);
});

const ENTRY =
  'var m={"16":["/_expo/static/js/web/index-2.js","/_expo/static/js/web/__shared-a-5.js"],' +
  '"17":["/_expo/static/js/web/[id]-4.js","/_expo/static/js/web/__shared-a-5.js","/_expo/static/js/web/__shared-b-6.js"],' +
  '"18":"/_expo/static/js/web/index-3.js"};';

test('chunksToLoad gives a chunk with the shared chunks the entry lists for it', () => {
  assert.deepEqual(chunksToLoad(ENTRY, 'index-2.js'), ['index-2.js', '__shared-a-5.js']);
  assert.deepEqual(chunksToLoad(ENTRY, '[id]-4.js'), [
    '[id]-4.js',
    '__shared-a-5.js',
    '__shared-b-6.js',
  ]);
  assert.deepEqual(chunksToLoad(ENTRY, 'index-3.js'), ['index-3.js']);
});

test('the first load is the scripts of index.html plus the start routes and what they need, once each', () => {
  const html =
    '<script src="/r.js"></script><script src="/_expo/static/js/web/entry-1.js"></script>';
  const files = firstLoadFiles({
    html,
    entryCode: ENTRY,
    maps: MAPS,
    routes: ['src/app/_layout.tsx', 'src/app/index.tsx', 'src/app/documents/[id].tsx'],
  });
  assert.deepEqual(files, [
    'r.js',
    'entry-1.js',
    'index-2.js',
    '__shared-a-5.js',
    '[id]-4.js',
    '__shared-b-6.js',
  ]);
});

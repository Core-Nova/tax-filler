import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countFindings, under } from './check-knip.mjs';

test('countFindings keys every finding by type, file and name', () => {
  const report = {
    issues: [
      {
        file: 'apps/x/src/a.ts',
        exports: [{ name: 'foo' }, { name: 'foo' }],
        types: [{ name: 'T' }],
      },
      { file: 'apps\\x\\package.json', dependencies: [{ name: 'left-pad' }], files: [] },
    ],
  };
  assert.deepEqual(countFindings(report), {
    'exports|apps/x/src/a.ts|foo': 2,
    'types|apps/x/src/a.ts|T': 1,
    'dependencies|apps/x/package.json|left-pad': 1,
  });
});

test('under keeps only the findings of one folder', () => {
  const counts = { 'exports|apps/x/a.ts|f': 1, 'exports|apps/xy/a.ts|f': 1 };
  assert.deepEqual(under(counts, 'apps/x'), { 'exports|apps/x/a.ts|f': 1 });
});

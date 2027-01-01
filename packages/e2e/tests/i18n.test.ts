/* eslint-disable @typescript-eslint/no-floating-promises -- node:test registers the tests, there is nothing to await */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findProblems } from './i18n.ts';

const DIR = fileURLToPath(new URL('../../../apps/client/src/i18n/', import.meta.url));
const source = (name: string) => readFileSync(`${DIR}${name}`, 'utf8');

/** One key of each file of texts a *Catalog.ts module adds: read from its imports, not with the reader under test. */
function keysOfCatalog(catalog: string): string[] {
  const tables = /from '\.\/(\w+Tables)'/.exec(source(catalog))?.[1];
  assert.ok(tables, `${catalog} imports no tables`);
  return [...source(`${tables}.ts`).matchAll(/from '\.\/(\w+Messages)'/g)].map((m) => {
    const key = /^ +'([\w.]+)':/m.exec(source(`${m[1] ?? ''}.ts`))?.[1];
    assert.ok(key, `${m[1] ?? ''} has no key`);
    return key;
  });
}

const rawKeys = (text: string) =>
  findProblems('screen', 'en', [text])
    .filter((p) => p.kind === 'raw-key')
    .map((p) => p.text);

test('a raw key of a text every screen has is a problem, a file name is not', () => {
  assert.deepEqual(rawKeys('Press common.continue now'), ['common.continue']);
  assert.deepEqual(rawKeys('Open summary.pdf now'), []);
});

test('a raw key of every catalogue that loads later is a problem', () => {
  const catalogs = readdirSync(DIR).filter((name) => name.endsWith('Catalog.ts'));
  assert.ok(catalogs.length >= 9);
  for (const catalog of catalogs) {
    const keys = keysOfCatalog(catalog);
    assert.ok(keys.length > 0, catalog);
    for (const key of keys) assert.deepEqual(rawKeys(`Press ${key} now`), [key], catalog);
  }
});

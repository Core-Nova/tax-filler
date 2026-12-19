import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { resolveRequest } from './serve-web-export.mjs';

const dir = mkdtempSync(join(tmpdir(), 'export-'));
mkdirSync(join(dir, '_expo'));
writeFileSync(join(dir, 'index.html'), '<html></html>');
writeFileSync(join(dir, 'account.html'), '<html></html>');
writeFileSync(join(dir, '_expo', 'app.js'), '');
after(() => rmSync(dir, { recursive: true, force: true }));

test('a file, a page without extension and an unknown route resolve like the nginx config', () => {
  assert.equal(resolveRequest(dir, '/_expo/app.js'), join(dir, '_expo', 'app.js'));
  assert.equal(resolveRequest(dir, '/account?x=1'), join(dir, 'account.html'));
  assert.equal(resolveRequest(dir, '/review/42'), join(dir, 'index.html'));
});

test('a path that climbs out of the folder never leaves it', () => {
  assert.equal(resolveRequest(dir, '/../secret'), join(dir, 'index.html'));
  assert.equal(resolveRequest(dir, '/%2e%2e/%2e%2e/secret'), join(dir, 'index.html'));
});

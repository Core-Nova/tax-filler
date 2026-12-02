import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkMigrations, fileProblems } from './check-migrations.mjs';

const none = new Set();

test('the real repository passes', () => {
  assert.deepEqual(checkMigrations(), []);
});

test('an add-only SQL migration is fine', () => {
  assert.deepEqual(fileProblems('V1__a.sql', 'alter table t add column c int;', none), []);
});

test('drop column, drop table and rename fail without a marker', () => {
  for (const sql of [
    'alter table t drop column c;',
    'DROP TABLE t;',
    'alter table t rename to u;',
    'alter table t rename column a to b;',
  ]) {
    assert.equal(fileProblems('V2__x.sql', sql, none).length, 1, sql);
  }
});

test('the marker comment lets a drop through', () => {
  const sql =
    '-- contract: nothing reads status_note since release 1.4\nalter table t drop column c;';
  assert.deepEqual(fileProblems('V3__x.sql', sql, none), []);
});

test('a marker without a reason does not count', () => {
  assert.equal(fileProblems('V3__x.sql', '-- contract:\ndrop table t;', none).length, 1);
});

test('a drop mentioned only in a comment is ignored', () => {
  assert.deepEqual(fileProblems('V4__x.sql', '-- we may drop column c later\nselect 1;', none), []);
});

test('Alembic: op.drop_column fails, "# contract:" passes', () => {
  assert.equal(fileProblems('versions/0003_x.py', 'op.drop_column("t", "c")', none).length, 1);
  const ok = '# contract: unread since release 1.4\nop.drop_column("t", "c")';
  assert.deepEqual(fileProblems('versions/0003_x.py', ok, none), []);
});

test('the allow list skips a file', () => {
  assert.deepEqual(fileProblems('V9__x.sql', 'drop table t;', new Set(['V9__x.sql'])), []);
});

test('files under services/ are found in both layouts', () => {
  const base = mkdtempSync(join(tmpdir(), 'mig-'));
  const flyway = join(base, 'services/a/src/main/resources/db/migration');
  const alembic = join(base, 'services/b/src/pkg/migrations/versions');
  mkdirSync(flyway, { recursive: true });
  mkdirSync(alembic, { recursive: true });
  writeFileSync(join(flyway, 'V1__x.sql'), 'drop table t;');
  writeFileSync(join(alembic, '0001_x.py'), 'op.drop_table("t")');
  assert.equal(checkMigrations(base, none).length, 2);
});

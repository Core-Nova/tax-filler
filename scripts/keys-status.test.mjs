import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  blocking,
  formatReport,
  KID_COLUMNS_SQL,
  parseLines,
  PREFIXED,
  prefixedSql,
} from './lib/keys-status-lib.mjs';

test('parseLines reads column|key id|count lines and skips noise', () => {
  const rows = parseLines(
    'filing',
    'taxpayer_details.details_kid|k1|3\r\n\nWARNING x\ntax_case.status_note_kid|dek:1|2\nbad|line\n',
  );
  assert.deepEqual(rows, [
    { db: 'filing', column: 'taxpayer_details.details_kid', keyId: 'k1', count: 3 },
    { db: 'filing', column: 'tax_case.status_note_kid', keyId: 'dek:1', count: 2 },
  ]);
});

test('a key id blocks its retirement while any value names it', () => {
  const rows = [
    { db: 'a', column: 't.c', keyId: 'k1', count: 0 },
    { db: 'a', column: 't.d', keyId: 'k2', count: 4 },
  ];
  assert.deepEqual(blocking(rows, 'k1'), []);
  assert.equal(blocking(rows, 'k2').length, 1);
  assert.deepEqual(blocking(rows, undefined), []);
  assert.match(formatReport(rows), /k2\s+4$/m);
  assert.equal(formatReport([]), 'no sealed values found');
});

test('the SQL reads key ids and counts only, never a sealed value', () => {
  assert.match(KID_COLUMNS_SQL, /column_name like '%\\_kid'/);
  assert.doesNotMatch(KID_COLUMNS_SQL, /_enc|payload|sealed/);
  const sql = prefixedSql();
  for (const { table, columns } of PREFIXED)
    for (const c of columns) assert.ok(sql.includes(`from ${table} where ${c} is not null`));
  assert.match(sql, /split_part\(secret_cipher, ':', 1\)/);
});

test("identity's prefixed columns match the re-seal job's specs", () => {
  const kotlin = readFileSync(
    new URL(
      '../services/identity-service/src/main/kotlin/bg/taxfiller/identity/repository/SealedColumnsRepository.kt',
      import.meta.url,
    ),
    'utf8',
  );
  const specs = [
    ...kotlin.matchAll(/SealedColumns\("(\w+)", "\w+", "\w+", listOf\(([^)]*)\)\)/g),
  ].map((m) => ({
    table: m[1],
    columns: [...m[2].matchAll(/"(\w+)"/g)].map((c) => c[1]),
  }));
  assert.deepEqual(specs, PREFIXED);
});

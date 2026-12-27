// Pure parts of `pnpm keys:status` (P07): which databases hold sealed values, the read-only SQL that counts them per
// key id, and the report. No value is ever read: only key ids and counts.

/** Service databases with sealed values. Columns named `*_kid`, `key_id` or `kek_id` are found by the SQL itself. */
export const DATABASES = [
  'filing',
  'document',
  'conversation',
  'compliance',
  'notification',
  'identity',
];

/**
 * identity-service names the key inside the value (`kid:base64`; none = the legacy key). Must match
 * services/identity-service/.../repository/SealedColumnsRepository.kt (checked by keys-status.test.mjs).
 */
export const PREFIXED = [
  { table: 'user_totp', columns: ['secret_cipher'] },
  { table: 'managed_client', columns: ['display_name_cipher', 'email_cipher'] },
  { table: 'account_phone', columns: ['phone_cipher'] },
  { table: 'signup_origin', columns: ['display_name_cipher'] },
  { table: 'signing_key', columns: ['private_key_enc'] },
];

/** Counts per key id of every key-id column of the public schema: lines `table.column|key id|count`. */
export const KID_COLUMNS_SQL = `select c.table_name || '.' || c.column_name || '|' || coalesce((xpath('/row/k/text()', r))[1]::text, '') || '|' ||
  (xpath('/row/n/text()', r))[1]::text
from information_schema.columns c
cross join lateral unnest(xpath('/table/row', query_to_xml(format(
  'select %I as k, count(*) as n from %I.%I where %I is not null group by 1', c.column_name, c.table_schema, c.table_name, c.column_name),
  false, false, ''))) as r
where c.table_schema = 'public' and (c.column_name like '%\\_kid' or c.column_name in ('key_id', 'kek_id'))
order by 1;`;

/** The same lines for identity's prefixed columns (`legacy` for a value without a key id). */
export function prefixedSql(specs = PREFIXED) {
  const parts = specs.flatMap(({ table, columns }) =>
    columns.map(
      (column) =>
        `select '${table}.${column}' as col, case when position(':' in ${column}) > 0 then split_part(${column}, ':', 1) ` +
        `else 'legacy' end as k, count(*) as n from ${table} where ${column} is not null group by 1, 2`,
    ),
  );
  return `select col || '|' || k || '|' || n from (${parts.join(' union all ')}) as t order by 1;`;
}

/** Parses `column|key id|count` lines into rows; anything else (warnings, blanks) is skipped. */
export function parseLines(db, text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().split('|'))
    .filter((p) => p.length === 3 && /^\d+$/.test(p[2]))
    .map(([column, keyId, count]) => ({ db, column, keyId, count: Number(count) }));
}

/** Rows still sealed with [retire] (a key id about to be removed); empty when it can go. */
export function blocking(rows, retire) {
  return retire ? rows.filter((r) => r.keyId === retire && r.count > 0) : [];
}

const HEADER = ['database', 'column', 'key id', 'rows'];

function formatLine(cells, widths) {
  return cells.map((v, i) => (i === 3 ? v.padStart(widths[i]) : v.padEnd(widths[i]))).join('  ');
}

/** A plain table: database, column, key id, count. */
export function formatReport(rows) {
  if (rows.length === 0) return 'no sealed values found';
  const lines = rows.map((r) => [r.db, r.column, r.keyId || '(empty)', String(r.count)]);
  const widths = [0, 1, 2, 3].map((i) =>
    Math.max(...lines.map((l) => l[i].length), HEADER[i].length),
  );
  return [HEADER, ...lines].map((l) => formatLine(l, widths)).join('\n');
}

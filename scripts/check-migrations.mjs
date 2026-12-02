// Expand then contract (docs/engineering/code-guidelines.md section 8): a migration that drops or
// renames something the previous release may still read must say so with a marker comment:
//   -- contract: <reason>      (Flyway V*.sql)      # contract: <reason>   (Alembic versions/*.py)
// Existing migrations that already drop things are listed in ALLOWED (an applied Flyway file must
// not be edited: its checksum would change). The list may only shrink.
// Usage: node scripts/check-migrations.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const ALLOWED = new Set([
  // seals the client's note: the old plain column is dropped in the same release (PV11)
  'services/filing-service/src/main/resources/db/migration/V13__seal_status_note.sql',
]);

const SQL_PATTERN = /\b(drop\s+(table|column)|rename\s+(to|column|table)|rename\s+constraint)\b/i;
const PY_PATTERN =
  /\b(drop_table|drop_column|rename_table)\b|new_column_name\s*=|\bdrop\s+(table|column)\b|\brename\s+(to|column|table)\b/i;
const SQL_MARKER = /--[ \t]*contract:[ \t]*\S/i;
const PY_MARKER = /#[ \t]*contract:[ \t]*\S/i;

/** Problems of one migration file: [] when it drops nothing or carries the marker. */
export function fileProblems(path, text, allowed = ALLOWED) {
  if (allowed.has(path)) return [];
  const isSql = path.endsWith('.sql');
  const comment = isSql ? /--.*$/ : /#.*$/;
  const pattern = isSql ? SQL_PATTERN : PY_PATTERN;
  const marker = isSql ? SQL_MARKER : PY_MARKER;
  const offending = text
    .split(/\r?\n/)
    .map((line, i) => ({ line: line.replace(comment, ''), n: i + 1 }))
    .filter(({ line }) => pattern.test(line));
  if (offending.length === 0 || marker.test(text)) return [];
  return offending.map(
    ({ n }) =>
      `${path}:${n} drops or renames something without a "contract: <reason>" comment ` +
      '(expand then contract: do it one release after the last reader is gone)',
  );
}

function listFiles(dir, pattern) {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => pattern.test(f))
        .map((f) => join(dir, f))
    : [];
}

function serviceFiles(svcDir) {
  const src = join(svcDir, 'src');
  const packages = existsSync(src) ? readdirSync(src) : [];
  return [
    ...listFiles(join(src, 'main/resources/db/migration'), /^V.*\.sql$/),
    ...packages.flatMap((p) => listFiles(join(src, p, 'migrations/versions'), /^\d.*\.py$/)),
  ];
}

function migrationFiles(base) {
  const services = join(base, 'services');
  const names = existsSync(services) ? readdirSync(services) : [];
  return names.flatMap((svc) => serviceFiles(join(services, svc)));
}

/** All problems under a repository root. */
export function checkMigrations(base = root, allowed = ALLOWED) {
  return migrationFiles(base).flatMap((file) =>
    fileProblems(relative(base, file).split(sep).join('/'), readFileSync(file, 'utf8'), allowed),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkMigrations();
  for (const p of problems) console.error(p);
  if (problems.length) process.exit(1);
  console.log('migrations: nothing dropped without a contract marker');
}

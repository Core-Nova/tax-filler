// Exchange of the client's bg and en copy as files, so a translator or lawyer need not edit code.
//   pnpm i18n:export [--changed-since <git ref>] [--missing] [--out <folder>]
//     writes one XLIFF 1.2 file and the same content as CSV into .i18n-exchange/ (git-ignored)
//   pnpm i18n:import <file.xlf|file.csv> [--dry-run] [--allow-source]
//     rewrites only the changed string literals in apps/client/src/i18n/*.ts, or refuses the whole
//     file with a report per key (rules in scripts/lib/i18n-rules.mjs). Guide: docs/engineering/translations.md
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyEdits,
  catalogueFromSources,
  formatLiteral,
  loadCatalogue,
  readSources,
} from './lib/i18n-catalogue.mjs';
import { parseCsv, parseXliff, writeCsv, writeXliff } from './lib/i18n-formats.mjs';
import { changedKeys, exportRows, planImport } from './lib/i18n-rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_MESSAGES = join(ROOT, 'apps', 'client', 'src', 'i18n');
const DEFAULT_OUT = join(ROOT, '.i18n-exchange');

/** Command line options: { positional, flags } where a flag with a value takes the next argument. */
export function parseArgs(argv) {
  const withValue = new Set(['--changed-since', '--out', '--messages-dir']);
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) positional.push(argv[i]);
    else if (withValue.has(argv[i])) flags[argv[i]] = argv[++i];
    else flags[argv[i]] = true;
  }
  return { positional, flags };
}

/** The catalogue as it was at a git ref (files missing there are left out). */
function catalogueAt(ref, dir) {
  const sources = new Map();
  for (const name of readSources(dir).keys()) {
    const path = relative(ROOT, join(dir, name)).split('\\').join('/');
    try {
      const text = execFileSync('git', ['-C', ROOT, 'show', `${ref}:${path}`], {
        encoding: 'utf8',
        stdio: 'pipe',
      });
      sources.set(name, text);
    } catch {
      // a file that did not exist at that ref: all its keys count as changed
    }
  }
  return catalogueFromSources(sources);
}

/** Timestamp for file names: 20261219-101500. */
function stamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

/** Writes the exchange files; returns { xliff, csv, count, total }. */
export function runExport({
  dir = DEFAULT_MESSAGES,
  out = DEFAULT_OUT,
  changedSince,
  missing,
  now = new Date(),
}) {
  const catalogue = loadCatalogue(dir);
  const only = changedSince ? changedKeys(catalogue, catalogueAt(changedSince, dir)) : null;
  const rows = exportRows(catalogue, { missing: Boolean(missing), only });
  mkdirSync(out, { recursive: true });
  const base = join(out, `i18n-exchange-${stamp(now)}`);
  writeFileSync(`${base}.xlf`, writeXliff(rows), 'utf8');
  writeFileSync(`${base}.csv`, writeCsv(rows), 'utf8');
  return {
    xliff: `${base}.xlf`,
    csv: `${base}.csv`,
    count: rows.length,
    total: catalogue.entries.size,
  };
}

/** Rows of an exchange file by extension. */
export function readRows(file) {
  const text = readFileSync(file, 'utf8');
  const ext = extname(file).toLowerCase();
  if (ext === '.csv') return parseCsv(text);
  if (ext === '.xlf' || ext === '.xliff') return parseXliff(text);
  throw new Error(`unsupported file type ${ext}: use .xlf, .xliff or .csv`);
}

/** Runs prettier (the repository's own) on the files; the folder's .prettierrc applies. */
export function runPrettier(files) {
  const bin = createRequire(join(ROOT, 'package.json')).resolve('prettier/bin/prettier.cjs');
  const result = spawnSync(process.execPath, [bin, '--write', ...files], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(`prettier failed: ${result.stderr}`);
}

/** Writes the changes into the message files; returns the paths touched. */
export function applyChanges(dir, changes, format = runPrettier) {
  const sources = readSources(dir);
  const byFile = new Map();
  for (const c of changes) {
    const edit = { start: c.entry.start, end: c.entry.end, text: formatLiteral(c.to) };
    byFile.set(c.entry.file, [...(byFile.get(c.entry.file) ?? []), edit]);
  }
  const touched = [];
  for (const [file, edits] of byFile) {
    const path = join(dir, file);
    writeFileSync(path, applyEdits(sources.get(file), edits), 'utf8');
    touched.push(path);
  }
  if (touched.length > 0) format(touched);
  return touched;
}

/** Shortens a text for the table. */
function cut(text, width = 48) {
  const flat = text.replace(/\s+/g, ' ');
  return flat.length > width ? `${flat.slice(0, width - 1)}…` : flat;
}

/** Lines of the table of changes. */
export function changeTable(changes) {
  const head = 'key | lang | from | to';
  return [head, ...changes.map((c) => `${c.key} | ${c.lang} | ${cut(c.from)} | ${cut(c.to)}`)];
}

/** Lines of the refusal report. */
export function refusalReport(refusals) {
  return [
    'Import refused, nothing was changed:',
    ...refusals.map((r) => `  ${r.key}: ${r.reason}`),
  ];
}

/** Checks (and unless dry-run, applies) an exchange file; returns { ok, lines, changes }. */
export function runImport({
  file,
  dir = DEFAULT_MESSAGES,
  dryRun,
  allowSource,
  format = runPrettier,
}) {
  const catalogue = loadCatalogue(dir);
  const { changes, refusals } = planImport(catalogue, readRows(file), {
    allowSource: Boolean(allowSource),
  });
  if (refusals.length > 0) return { ok: false, lines: refusalReport(refusals), changes: [] };
  const lines =
    changes.length === 0 ? ['0 changes.'] : [...changeTable(changes), `${changes.length} changes.`];
  if (!dryRun && changes.length > 0) applyChanges(dir, changes, format);
  return { ok: true, lines, changes };
}

/** Entry point: returns the exit code. */
export function main(argv, log = console.log) {
  const [command, ...rest] = argv;
  const { positional, flags } = parseArgs(rest);
  const dir = flags['--messages-dir'] ? resolve(flags['--messages-dir']) : DEFAULT_MESSAGES;
  if (command === 'export') {
    const out = flags['--out'] ? resolve(flags['--out']) : DEFAULT_OUT;
    const r = runExport({
      dir,
      out,
      changedSince: flags['--changed-since'],
      missing: flags['--missing'],
    });
    log(`${r.count} of ${r.total} keys exported\n  ${r.xliff}\n  ${r.csv}`);
    return 0;
  }
  if (command === 'import' && positional[0]) {
    const r = runImport({
      file: resolve(positional[0]),
      dir,
      dryRun: flags['--dry-run'],
      allowSource: flags['--allow-source'],
    });
    log(r.lines.join('\n'));
    return r.ok ? 0 : 1;
  }
  log(
    'Usage: i18n-exchange.mjs export [--changed-since <ref>] [--missing] [--out <dir>]\n       i18n-exchange.mjs import <file.xlf|file.csv> [--dry-run] [--allow-source]',
  );
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

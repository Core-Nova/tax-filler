// Start-up budget (MB09, MB07). Builds the web bundle and compares three gzip figures with startup-budget.json:
//   firstLoadGzipBytes  what a first visit to the start page downloads before it renders: the scripts of index.html
//                       plus the chunks of the routes that draw it (root layout, index) and the shared chunks they need;
//   entryGzipBytes      the entry chunk alone;
//   totalGzipBytes      every JavaScript file of the export, so code that only loads later cannot grow unnoticed.
// The export is built with source maps (to find the route chunks); the map comments are left out of the sizes.
// Usage: node scripts/startup-budget.mjs [--no-build] [--out <dir>] [--update]
//   --no-build  measure an existing export (built with --source-maps); --update writes the measured sizes (+10 %).
// A phone-side number would need a device; the bundle size is what the CI can measure everywhere.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  firstLoadFiles,
  kb,
  overBudget,
  padBudget,
  sizesOf,
  withoutMapComments,
} from './lib/bundleBudget.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const outIndex = args.indexOf('--out');
const outDir = resolve(root, outIndex >= 0 ? args[outIndex + 1] : 'dist');
const budgetFile = join(root, 'startup-budget.json');
const KEYS = ['firstLoadGzipBytes', 'entryGzipBytes', 'totalGzipBytes'];
/** The route modules that draw the start page (expo-router loads each as its own chunk on the web). */
const START_ROUTES = ['src/app/_layout.tsx', 'src/app/index.tsx'];

function build() {
  const run = spawnSync(
    'pnpm',
    ['exec', 'expo', 'export', '--platform', 'web', '--source-maps', '--output-dir', outDir],
    { cwd: root, stdio: 'inherit', shell: true },
  );
  if (run.status !== 0) throw new Error(`expo export failed (${run.status})`);
}

/** Each JavaScript file of the export: its code (map comments left out) and sizes. */
function readChunks(dir) {
  if (!existsSync(dir)) return new Map();
  const chunks = new Map();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const code = withoutMapComments(readFileSync(join(dir, file), 'utf8'));
    chunks.set(file, { code, ...sizesOf(Buffer.from(code)) });
  }
  return chunks;
}

function readMaps(dir, chunks) {
  const maps = new Map();
  for (const file of chunks.keys()) {
    const path = join(dir, `${file}.map`);
    if (existsSync(path)) maps.set(file, JSON.parse(readFileSync(path, 'utf8')));
  }
  if (maps.size === 0) throw new Error(`no source maps under ${dir}: export with --source-maps`);
  return maps;
}

/** The gzip bytes of [files]. */
function gzipOf(chunks, files) {
  return files.reduce((n, f) => n + (chunks.get(f)?.gzip ?? 0), 0);
}

function measure() {
  const dir = join(outDir, '_expo', 'static', 'js', 'web');
  const chunks = readChunks(dir);
  if (chunks.size === 0) throw new Error(`no JavaScript found under ${outDir}`);
  const html = readFileSync(join(outDir, 'index.html'), 'utf8');
  const entry = [...chunks.keys()].find((f) => f.startsWith('entry-'));
  if (!entry) throw new Error('no entry chunk in the export');
  const first = firstLoadFiles({
    html,
    entryCode: chunks.get(entry).code,
    maps: readMaps(dir, chunks),
    routes: START_ROUTES,
  });
  return {
    firstLoadGzipBytes: gzipOf(chunks, first),
    firstLoadFiles: first.length,
    entryRawBytes: chunks.get(entry).raw,
    entryGzipBytes: chunks.get(entry).gzip,
    totalGzipBytes: gzipOf(chunks, [...chunks.keys()]),
    files: chunks.size,
  };
}

function main() {
  if (!flag('--no-build')) build();
  const got = measure();
  process.stdout.write(
    `first load ${kb(got.firstLoadGzipBytes)} gzip (${got.firstLoadFiles} files); ` +
      `entry ${kb(got.entryRawBytes)} raw, ${kb(got.entryGzipBytes)} gzip; ` +
      `all JS ${kb(got.totalGzipBytes)} gzip (${got.files} files)\n`,
  );
  const budget = JSON.parse(readFileSync(budgetFile, 'utf8')); // also holds the Hermes figures (hermes-budget.mjs)
  if (flag('--update')) {
    for (const k of KEYS) budget[k] = padBudget(got[k]);
    writeFileSync(budgetFile, JSON.stringify(budget, null, 2) + '\n');
    process.stdout.write(`budget written: ${KEYS.map((k) => `${k} ${budget[k]}`).join(', ')}\n`);
    return;
  }
  const missing = KEYS.filter((k) => budget[k] === undefined);
  if (missing.length > 0)
    throw new Error(`no budget for ${missing.join(', ')} in startup-budget.json`);
  const over = overBudget(got, budget, KEYS);
  for (const k of over) console.error(`OVER BUDGET ${k}: ${got[k]} > ${budget[k]}`);
  if (over.length > 0) process.exit(1);
  process.stdout.write('within budget\n');
}

main();

// Start-up budget (MB09). Builds the web bundle and compares what the browser must download and
// parse before the first screen (the entry JavaScript, gzipped) with startup-budget.json.
// Usage: node scripts/startup-budget.mjs [--no-build] [--out <dir>] [--update]
//   --no-build  measure an existing export; --update writes the measured sizes (+10 %) as the new budget.
// A phone-side number would need a device; the bundle size is what the CI can measure everywhere.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const outIndex = args.indexOf('--out');
const outDir = resolve(root, outIndex >= 0 ? args[outIndex + 1] : 'dist');
const budgetFile = join(root, 'startup-budget.json');

function build() {
  const run = spawnSync(
    'pnpm',
    ['exec', 'expo', 'export', '--platform', 'web', '--output-dir', outDir],
    { cwd: root, stdio: 'inherit', shell: true },
  );
  if (run.status !== 0) throw new Error(`expo export failed (${run.status})`);
}

function jsFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => {
      const bytes = readFileSync(join(dir, f));
      return { file: f, raw: statSync(join(dir, f)).size, gzip: gzipSync(bytes).length };
    });
}

const sumOf = (list, key) => list.reduce((n, f) => n + f[key], 0);

function measure() {
  const files = jsFiles(join(outDir, '_expo', 'static', 'js', 'web'));
  if (files.length === 0) throw new Error(`no JavaScript found under ${outDir}`);
  const entry = files.filter((f) => f.file.startsWith('entry-'));
  return {
    entryRawBytes: sumOf(entry, 'raw'),
    entryGzipBytes: sumOf(entry, 'gzip'),
    totalGzipBytes: sumOf(files, 'gzip'),
    files: files.length,
  };
}

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
if (!flag('--no-build')) build();
const got = measure();
process.stdout.write(
  `entry ${kb(got.entryRawBytes)} raw, ${kb(got.entryGzipBytes)} gzip; all JS ${kb(got.totalGzipBytes)} gzip (${got.files} files)\n`,
);

if (flag('--update')) {
  const pad = (n) => Math.ceil((n * 1.1) / 1024) * 1024;
  const budget = {
    ...JSON.parse(readFileSync(budgetFile, 'utf8')), // keeps the Hermes figures (scripts/hermes-budget.mjs)
    entryGzipBytes: pad(got.entryGzipBytes),
    totalGzipBytes: pad(got.totalGzipBytes),
  };
  writeFileSync(budgetFile, JSON.stringify(budget, null, 2) + '\n');
  process.stdout.write(`budget written: ${JSON.stringify(budget)}\n`);
} else {
  const budget = JSON.parse(readFileSync(budgetFile, 'utf8'));
  const over = ['entryGzipBytes', 'totalGzipBytes'].filter((k) => got[k] > budget[k]);
  for (const k of over) console.error(`OVER BUDGET ${k}: ${got[k]} > ${budget[k]}`);
  if (over.length > 0) process.exit(1);
  process.stdout.write('within budget\n');
}

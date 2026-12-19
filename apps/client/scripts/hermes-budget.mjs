// Hermes bundle budget (MB07). Exports the Android bundle (`expo export --platform android` compiles it to Hermes
// bytecode; no Android SDK is needed) and compares the .hbc size and its gzip with startup-budget.json.
// Usage: node scripts/hermes-budget.mjs [--no-build] [--out <dir>] [--update]
//   --no-build  measure an existing export; --update writes the measured sizes (+10 %) next to the web figures.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kb, overBudget, padBudget, sizesOf } from './lib/bundleBudget.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const outIndex = args.indexOf('--out');
const outDir = resolve(root, outIndex >= 0 ? args[outIndex + 1] : join('dist', 'android'));
const budgetFile = join(root, 'startup-budget.json');
const KEYS = ['hermesBytes', 'hermesGzipBytes'];

function build() {
  const run = spawnSync(
    'pnpm',
    ['exec', 'expo', 'export', '--platform', 'android', '--output-dir', outDir],
    { cwd: root, stdio: 'inherit', shell: true },
  );
  if (run.status !== 0) throw new Error(`expo export failed (${run.status})`);
}

function measure() {
  const dir = join(outDir, '_expo', 'static', 'js', 'android');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.hbc')) : [];
  if (files.length === 0) throw new Error(`no Hermes bundle (.hbc) found under ${dir}`);
  const sizes = files.map((f) => sizesOf(readFileSync(join(dir, f))));
  return {
    hermesBytes: sizes.reduce((n, s) => n + s.raw, 0),
    hermesGzipBytes: sizes.reduce((n, s) => n + s.gzip, 0),
    files: files.length,
  };
}

function main() {
  if (!flag('--no-build')) build();
  const got = measure();
  process.stdout.write(
    `Hermes bundle ${kb(got.hermesBytes)}, ${kb(got.hermesGzipBytes)} gzip (${got.files} file)\n`,
  );
  const budget = JSON.parse(readFileSync(budgetFile, 'utf8'));
  if (flag('--update')) {
    for (const k of KEYS) budget[k] = padBudget(got[k]);
    writeFileSync(budgetFile, JSON.stringify(budget, null, 2) + '\n');
    process.stdout.write(`budget written: ${KEYS.map((k) => `${k} ${budget[k]}`).join(', ')}\n`);
    return;
  }
  const over = overBudget(got, budget, KEYS);
  for (const k of over) console.error(`OVER BUDGET ${k}: ${got[k]} > ${budget[k]}`);
  if (KEYS.some((k) => budget[k] === undefined))
    throw new Error('no Hermes budget in startup-budget.json');
  if (over.length > 0) process.exit(1);
  process.stdout.write('within budget\n');
}

main();

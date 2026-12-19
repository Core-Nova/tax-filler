// Unused-export check for the client (MB07). Usage: node scripts/unused-exports.mjs [--update]
// Fails on an export under src/ (outside src/app, whose route files are loaded by Expo Router) that no other file of the
// app mentions. Existing findings are frozen in unused-exports-baseline.json, which may only shrink; --update rewrites it.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { againstBaseline, unusedExports } from './lib/unusedExports.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baselineFile = join(root, 'unused-exports-baseline.json');
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const SKIP_DIRS = new Set(['node_modules', 'dist', '.expo', 'coverage', 'release', 'assets']);

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : walk(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

const files = walk(root).map((p) => ({
  path: relative(root, p).replaceAll('\\', '/'),
  text: readFileSync(p, 'utf8'),
}));
const checked = (path) =>
  path.startsWith('src/') && !path.startsWith('src/app/') && !path.endsWith('.d.ts');
const found = unusedExports(files, checked);

if (process.argv.includes('--update')) {
  writeFileSync(baselineFile, `${JSON.stringify(found, null, 2)}\n`);
  process.stdout.write(`unused-exports: baseline written, ${found.length} entries\n`);
} else {
  const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
  const { fresh, stale } = againstBaseline(found, baseline);
  for (const key of fresh) console.error(`unused export: ${key} (remove the export or use it)`);
  for (const key of stale)
    console.error(`baseline entry no longer needed: ${key} (run with --update)`);
  process.stdout.write(
    `unused-exports: ${found.length} known, ${fresh.length} new, ${stale.length} stale\n`,
  );
  process.exitCode = fresh.length + stale.length > 0 ? 1 : 0;
}

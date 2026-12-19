#!/usr/bin/env node
// CE05, MB07: unused code and dependencies with knip (config: knip.json). Findings that exist today are listed in
// scripts/knip-baseline.json as "<type>|<file>|<name>": count. New findings fail; the file only shrinks.
// Usage: node scripts/check-knip.mjs [--update] [--workspace <dir>]
//   --workspace <dir>  only the findings under that folder (CI runs it once per package of the matrix)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compare } from './check-tsc.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = [
  'files',
  'dependencies',
  'devDependencies',
  'unlisted',
  'unresolved',
  'binaries',
  'exports',
  'types',
  'enumMembers',
  'duplicates',
];

/** Flattens knip's JSON report into counts per "type|file|name". */
export function countFindings(report) {
  const counts = {};
  for (const issue of report.issues ?? []) {
    const file = issue.file.replaceAll('\\', '/');
    for (const type of TYPES) {
      const items = issue[type];
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const name =
          typeof item === 'string' ? item : (item.name ?? item.symbols?.[0]?.symbol ?? file);
        const key = `${type}|${file}|${name}`;
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
  }
  return counts;
}

/** Keeps the entries whose file lies under the folder. */
export function under(counts, dir) {
  const prefix = `${dir.replaceAll('\\', '/').replace(/\/$/, '')}/`;
  return Object.fromEntries(
    Object.entries(counts).filter(([key]) => key.split('|')[1].startsWith(prefix)),
  );
}

function runKnip() {
  const bin = join(root, 'node_modules', 'knip', 'bin', 'knip.js');
  const r = spawnSync(process.execPath, [bin, '--reporter', 'json', '--no-exit-code'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  try {
    return JSON.parse(r.stdout);
  } catch {
    console.error(`knip did not print a JSON report:\n${r.stdout}${r.stderr}`);
    process.exit(1);
  }
}

function main() {
  const file = join(root, 'scripts/knip-baseline.json');
  const args = process.argv.slice(2);
  const wsAt = args.indexOf('--workspace');
  const dir = wsAt >= 0 ? args[wsAt + 1] : undefined;
  let found = countFindings(runKnip());
  if (args.includes('--update')) {
    writeFileSync(file, `${JSON.stringify(found, null, 2)}\n`);
    console.log(`knip baseline written: ${Object.keys(found).length} entries`);
    return;
  }
  let baseline = JSON.parse(readFileSync(file, 'utf8'));
  if (dir) {
    found = under(found, dir);
    baseline = under(baseline, dir);
  }
  const failures = compare(found, baseline);
  for (const f of failures) console.error(`knip: ${f}`);
  if (failures.length > 0) process.exit(1);
  const total = Object.values(found).reduce((a, b) => a + b, 0);
  console.log(`knip${dir ? ` ${dir}` : ''}: ${total} baselined finding(s), none new`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

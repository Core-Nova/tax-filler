#!/usr/bin/env node
// CE05: type-check every TypeScript package with its own tsconfig (noUncheckedIndexedAccess is on in
// tsconfig.base.json and in the client and admin tsconfigs). Errors that exist today are listed in
// scripts/tsc-baseline.json as "<package>|<file>|<TS code>": count. New errors fail; the file only shrinks.
// Usage: node scripts/check-tsc.mjs [--update]
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const packages = [
  'apps/admin',
  'apps/bff',
  'apps/client',
  'packages/api-types',
  'packages/authz',
  'packages/e2e',
  'packages/flags',
  'packages/test-data',
];

/** Counts "file(line,col): error TSxxxx" lines per "pkg|file|TSxxxx". */
export function countErrors(pkg, output) {
  const counts = {};
  for (const line of output.split(/\r?\n/)) {
    const m = /^(.+?)\(\d+,\d+\): error (TS\d+):/.exec(line);
    const global = m ? null : /^error (TS\d+):/.exec(line); // no file: broken install or config
    if (!m && !global) continue;
    const key = m ? `${pkg}|${m[1].replaceAll('\\', '/')}|${m[2]}` : `${pkg}|(global)|${global[1]}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** New or grown findings fail; baseline entries that shrank or vanished are stale and fail too. */
export function compare(found, baseline) {
  const failures = [];
  for (const [key, n] of Object.entries(found)) {
    const allowed = baseline[key] ?? 0;
    if (n > allowed) failures.push(`${key}: ${n} error(s), baseline allows ${allowed}`);
  }
  for (const [key, n] of Object.entries(baseline)) {
    if ((found[key] ?? 0) < n) {
      failures.push(`${key}: baseline says ${n}, found ${found[key] ?? 0}; run with --update`);
    }
  }
  return failures;
}

/** Writes the types git ignores (expo-env.d.ts, the typed routes), which a clean checkout does not have. */
function generateClientTypes() {
  const client = join(root, 'apps/client');
  const expo = createRequire(join(client, 'package.json')).resolve('expo/bin/cli');
  const r = spawnSync(process.execPath, [expo, 'customize', 'tsconfig.json'], {
    cwd: client,
    encoding: 'utf8',
    env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1' },
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`Expo could not generate the client types: ${r.stderr}`);
}

function runTsc(pkg) {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const r = spawnSync(process.execPath, [tsc, '--noEmit', '-p', '.'], {
    cwd: join(root, pkg),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  return `${r.stdout}${r.stderr}`;
}

function main() {
  const file = join(root, 'scripts/tsc-baseline.json');
  const found = {};
  generateClientTypes();
  for (const pkg of packages) Object.assign(found, countErrors(pkg, runTsc(pkg)));
  if (process.argv.includes('--update')) {
    writeFileSync(file, `${JSON.stringify(found, null, 2)}\n`);
    console.log(`tsc baseline written: ${Object.keys(found).length} entries`);
    return;
  }
  const failures = compare(found, JSON.parse(readFileSync(file, 'utf8')));
  for (const f of failures) console.error(f);
  if (failures.length > 0) process.exit(1);
  console.log(
    `tsc: ${Object.values(found).reduce((a, b) => a + b, 0)} baselined error(s), none new`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();

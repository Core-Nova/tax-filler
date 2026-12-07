// Generates src/generated/<name>.ts from every contracts/openapi/<name>.yaml with openapi-typescript.
//   node scripts/generate.mjs           writes the files (and removes generated files whose contract is gone)
//   node scripts/generate.mjs --check   generates to memory and fails when a committed file differs, is missing or is stale
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const CONTRACTS_DIR = resolve(here, '../../../contracts/openapi');
export const TARGET_DIR = resolve(here, '../src/generated');

/** The contract names (file names without `.yaml`), sorted. */
export function contractNames(dir = CONTRACTS_DIR) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => basename(f, '.yaml'))
    .sort();
}

export function header(name) {
  return `/**
 * GENERATED from contracts/openapi/${name}.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run \`pnpm --filter @taxfiller/api-types generate\`.
 */

`;
}

/**
 * Compares what should be generated with what is on disk.
 * @param {Map<string, string>} fresh name -> generated text
 * @param {Map<string, string>} onDisk name -> committed text
 * @returns {string[]} one line per problem
 */
export function differences(fresh, onDisk) {
  const problems = [];
  for (const [name, text] of fresh) {
    if (!onDisk.has(name)) problems.push(`src/generated/${name}.ts is missing`);
    else if (onDisk.get(name) !== text) problems.push(`src/generated/${name}.ts is out of date`);
  }
  for (const name of onDisk.keys()) {
    if (!fresh.has(name)) problems.push(`src/generated/${name}.ts has no contract (stale)`);
  }
  return problems;
}

async function render(name) {
  const { default: openapiTS, astToString } = await import('openapi-typescript');
  // Free-form objects (`data`, `MergePatch`, `checks`) become `Record<string, unknown>`, not `Record<string, never>`.
  const ast = await openapiTS(pathToFileURL(resolve(CONTRACTS_DIR, `${name}.yaml`)), {
    emptyObjectsUnknown: true,
  });
  return header(name) + astToString(ast).replaceAll('\r\n', '\n');
}

function committed() {
  const files = new Map();
  let entries = [];
  try {
    entries = readdirSync(TARGET_DIR);
  } catch {
    return files;
  }
  for (const f of entries.filter((e) => e.endsWith('.ts'))) {
    files.set(
      basename(f, '.ts'),
      readFileSync(resolve(TARGET_DIR, f), 'utf8').replaceAll('\r\n', '\n'),
    );
  }
  return files;
}

async function main() {
  const fresh = new Map();
  for (const name of contractNames()) fresh.set(name, await render(name));
  const onDisk = committed();
  if (process.argv.includes('--check')) {
    const problems = differences(fresh, onDisk);
    if (problems.length === 0) return;
    console.error(
      `${problems.join('\n')}\nThe generated types differ from contracts/openapi: ` +
        'run `pnpm --filter @taxfiller/api-types generate` and commit the result.',
    );
    process.exit(1);
  }
  mkdirSync(TARGET_DIR, { recursive: true });
  for (const [name, text] of fresh) writeFileSync(resolve(TARGET_DIR, `${name}.ts`), text);
  for (const name of onDisk.keys()) {
    if (!fresh.has(name)) rmSync(resolve(TARGET_DIR, `${name}.ts`));
  }
  process.stdout.write(`wrote ${fresh.size} files to ${TARGET_DIR}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

// Generates src/generated/bff.ts from contracts/openapi/bff.yaml with openapi-typescript.
//   node scripts/generate.mjs           writes the file
//   node scripts/generate.mjs --check   generates to memory and fails when the committed file differs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';

const here = dirname(fileURLToPath(import.meta.url));
const spec = resolve(here, '../../../contracts/openapi/bff.yaml');
const target = resolve(here, '../src/generated/bff.ts');
const HEADER = `/**
 * GENERATED from contracts/openapi/bff.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run \`pnpm --filter @taxfiller/api-types generate\`.
 */

`;

async function render() {
  const ast = await openapiTS(pathToFileURL(spec));
  return HEADER + astToString(ast).replaceAll('\r\n', '\n');
}

function committed() {
  try {
    return readFileSync(target, 'utf8').replaceAll('\r\n', '\n');
  } catch {
    return null;
  }
}

async function main() {
  const fresh = await render();
  if (process.argv.includes('--check')) {
    if (committed() === fresh) return;
    console.error(
      'packages/api-types/src/generated/bff.ts is out of date with contracts/openapi/bff.yaml: ' +
        'run `pnpm --filter @taxfiller/api-types generate` and commit the result.',
    );
    process.exit(1);
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, fresh);
  process.stdout.write(`wrote ${target}
`);
}

await main();

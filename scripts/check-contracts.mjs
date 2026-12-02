// Offline contract check (contracts/README.md): every file in contracts/openapi and
// contracts/asyncapi parses with unique keys, has one top-level `paths` (OpenAPI) or `channels`
// (AsyncAPI) block and one `components` block, and every local `$ref` resolves.
// Catches a spliced or truncated file in milliseconds, without the network (`pnpm contracts:lint`
// does the full lint). Also the endpoint permission matrix (scripts/contract-permissions.mjs): every operation has
// `x-permission` with catalogue keys, the Kotlin controllers declare the same, contracts/permissions/endpoints.md
// is up to date.
// Usage: node scripts/check-contracts.mjs                  (pnpm contracts:check)
//        node scripts/check-contracts.mjs --write-matrix   writes endpoints.md (pnpm contracts:matrix)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';
import { MATRIX, permissionMatrix } from './contract-permissions.mjs';
import { checkEventVersions } from './event-versions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = [
  { dir: 'contracts/openapi', blocks: ['paths', 'components'] },
  { dir: 'contracts/asyncapi', blocks: ['channels', 'components'] },
];

/** Parse errors and warnings of a document, as messages with the line. */
function parseProblems(doc) {
  const all = [...doc.errors, ...doc.warnings];
  return all.map(
    (e) => `${e.code} at line ${e.linePos?.[0]?.line ?? '?'}: ${e.message.split('\n')[0]}`,
  );
}

/** Top-level keys of a document, in order (duplicates kept). */
function topLevelKeys(doc) {
  const items = doc.contents?.items ?? [];
  return items.map((pair) => String(pair.key?.value ?? pair.key));
}

/** Problems with the number of times each required top-level block appears. */
function blockProblems(doc, blocks) {
  const keys = topLevelKeys(doc);
  return blocks.flatMap((name) => {
    const count = keys.filter((k) => k === name).length;
    return count === 1 ? [] : [`expected exactly one top-level \`${name}:\`, found ${count}`];
  });
}

/** Every `$ref` string in a parsed value, depth first. */
export function collectRefs(node, found = []) {
  if (Array.isArray(node)) {
    node.forEach((item) => collectRefs(item, found));
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') found.push(value);
      else collectRefs(value, found);
    }
  }
  return found;
}

/** Follows a JSON pointer ("#/a/b~1c") from the root; true when it ends on a value. */
export function resolves(root, ref) {
  if (!ref.startsWith('#')) return true;
  const path = ref.slice(1);
  if (path === '') return true;
  if (!path.startsWith('/')) return false;
  const parts = path
    .slice(1)
    .split('/')
    .map((p) => decodeURIComponent(p).replace(/~1/g, '/').replace(/~0/g, '~'));
  let node = root;
  for (const part of parts) {
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, part)) return false;
    node = node[part];
  }
  return node !== undefined;
}

/** All problems of one contract file's text; `blocks` are its required top-level blocks. */
export function contractProblems(text, blocks) {
  const doc = parseDocument(text, { uniqueKeys: true });
  const problems = parseProblems(doc);
  if (problems.length > 0) return problems.slice(0, 10);
  const shape = blockProblems(doc, blocks);
  if (shape.length > 0) return shape;
  const root = doc.toJS();
  const missing = [...new Set(collectRefs(root))].filter((ref) => !resolves(root, ref));
  return missing.map((ref) => `$ref does not resolve: ${ref}`);
}

/** Problems of every contract file, as `file: message` lines. */
export function checkContracts(root = ROOT) {
  return DIRS.flatMap(({ dir, blocks }) =>
    readdirSync(join(root, dir))
      .filter((name) => /\.ya?ml$/.test(name))
      .flatMap((name) =>
        contractProblems(readFileSync(join(root, dir, name), 'utf8'), blocks).map(
          (p) => `${dir}/${name}: ${p}`,
        ),
      ),
  );
}

/** Permission problems of every contract, plus a stale endpoints.md; `write` rewrites the matrix instead. */
export function checkPermissions(root = ROOT, write = false) {
  const { problems, matrix } = permissionMatrix(root);
  if (write) {
    writeFileSync(join(root, MATRIX), matrix);
    return problems;
  }
  let committed = '';
  try {
    committed = readFileSync(join(root, MATRIX), 'utf8').replace(/\r\n/g, '\n');
  } catch {
    committed = '';
  }
  const stale =
    committed === matrix ? [] : [`${MATRIX}: out of date, run \`pnpm contracts:matrix\``];
  return [...problems, ...stale];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const write = process.argv.includes('--write-matrix');
  const problems = [
    ...checkContracts(),
    ...checkPermissions(ROOT, write),
    ...checkEventVersions(ROOT),
  ];
  if (problems.length > 0) {
    console.error(problems.map((p) => `  ${p}`).join('\n'));
    process.exit(1);
  }
  console.log(write ? `contracts ok, ${MATRIX} written` : 'contracts ok');
}

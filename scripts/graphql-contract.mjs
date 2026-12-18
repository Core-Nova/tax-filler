// GraphQL part of `pnpm contracts:check` (GQ05): contracts/graphql/schema.graphql must not break against the latest
// release tag `v*` (graphql-js `findBreakingChanges`, the base the OpenAPI check uses; no tag, nothing to compare),
// every file in operations/ must validate against the schema, persisted-operations.json must be current
// (`graphql:gen --check` of the BFF), and fields.yaml must name the REST route behind every root field. The endpoint
// matrix (scripts/contract-permissions.mjs) lists each operation with what it reaches.
//
//   node scripts/graphql-contract.mjs [base-ref]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { latestReleaseTag } from './contracts-diff.mjs';

// graphql is a dependency of the BFF only; resolve it from there so the root needs no second copy.
const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const graphql = createRequire(join(ROOT, 'apps/bff/package.json'))('graphql');
const { Kind, buildSchema, findBreakingChanges, parse, validate } = graphql;

export const GRAPHQL_DIR = 'contracts/graphql';

/** Descriptions of the breaking changes from `base` SDL to `current` SDL (empty when none). */
export function breakingProblems(baseSdl, currentSdl) {
  return findBreakingChanges(buildSchema(baseSdl), buildSchema(currentSdl)).map(
    (c) => `${c.type}: ${c.description}`,
  );
}

/** Problems of operation files `[{file, text}]` against an SDL: syntax, validation, one named query per file. */
export function operationProblems(sdl, operations) {
  const schema = buildSchema(sdl);
  return operations.flatMap(({ file, text }) => {
    let document;
    try {
      document = parse(text);
    } catch (error) {
      return [`${file}: ${error.message}`];
    }
    const defs = document.definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION);
    const named = defs.length === 1 && defs[0].name && `${defs[0].name.value}.graphql` === file;
    const shape = named ? [] : [`${file}: one named operation per file, named as the file`];
    return [...shape, ...validate(schema, document).map((e) => `${file}: ${e.message}`)];
  });
}

/** `Type.field` of every field of the root types the SDL defines. */
export function rootFields(sdl) {
  const schema = buildSchema(sdl);
  const roots = [schema.getQueryType(), schema.getMutationType(), schema.getSubscriptionType()];
  return roots.flatMap((t) => (t ? Object.keys(t.getFields()).map((f) => `${t.name}.${f}`) : []));
}

/** Problems of the declared field map: an entry per root field, none for others, routes that exist. */
export function fieldMapProblems(sdl, map, routeKeys) {
  const fields = rootFields(sdl);
  const entries = map ?? {};
  const missing = fields.filter((f) => !entries[f]).map((f) => `fields.yaml: no entry for ${f}`);
  const unknown = Object.keys(entries)
    .filter((f) => !fields.includes(f))
    .map((f) => `fields.yaml: ${f} is not a root field of the schema`);
  const routes = Object.entries(entries)
    .filter(([f, e]) => fields.includes(f) && !routeKeys.has(String(e?.route)))
    .map(([f, e]) => `fields.yaml: ${f} names route \`${e?.route}\` that no contract declares`);
  return [...missing, ...unknown, ...routes];
}

/** `a b{c d}` style listing of the leaf paths a selection set reads under one root field. */
function leafPaths(selectionSet, prefix = '') {
  if (!selectionSet) return [];
  return selectionSet.selections.flatMap((s) => {
    const path = prefix ? `${prefix}.${s.name.value}` : s.name.value;
    return s.selectionSet ? leafPaths(s.selectionSet, path) : [path];
  });
}

/** The root fields an operation reads with the paths below each: `[{type, field, reads}]`. */
export function operationReach(text) {
  const def = parse(text).definitions.find((d) => d.kind === Kind.OPERATION_DEFINITION);
  const type = { query: 'Query', mutation: 'Mutation', subscription: 'Subscription' }[
    def.operation
  ];
  return def.selectionSet.selections.map((s) => ({
    type,
    field: s.name.value,
    reads: leafPaths(s.selectionSet),
  }));
}

/** The markdown of the GraphQL section of the endpoint matrix. */
export function matrixSection(operations, map, permissionOf) {
  const rows = operations.flatMap(({ file, text }) =>
    operationReach(text).map((r) => {
      const route = map[`${r.type}.${r.field}`]?.route ?? '?';
      const reads = r.reads.length > 0 ? r.reads.map((p) => `\`${p}\``).join(', ') : 'whole field';
      return `| ${file.replace(/\.graphql$/, '')} | \`${r.field}\` | ${reads} | \`${route}\` | ${permissionOf(route)} |`;
    }),
  );
  return [
    '## GraphQL operations ([contracts/graphql](../graphql/schema.graphql))',
    '',
    'Persisted operations of the BFF (`/api/graphql`, flag `bff.graphql`). Each root field is answered by the REST',
    "route's service function with the caller's token ([fields.yaml](../graphql/fields.yaml)), so the permission is",
    "that route's.",
    '',
    '| Operation | Field | Reads | REST route behind it | Permission |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ];
}

/** The `.graphql` files of contracts/graphql/operations, LF line ends, sorted. */
export function readOperations(root = ROOT) {
  const dir = join(root, GRAPHQL_DIR, 'operations');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.graphql'))
    .sort()
    .map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n') }));
}

/** The declared field map of contracts/graphql/fields.yaml. */
export function readFieldMap(root = ROOT) {
  return parseYaml(readFileSync(join(root, GRAPHQL_DIR, 'fields.yaml'), 'utf8')) ?? {};
}

function git(args) {
  return spawnSync('git', args, { encoding: 'utf8', cwd: ROOT });
}

/** The schema as it was at `ref`, or null when there is no ref or the file did not exist there. */
function baseSchema(ref) {
  const shown = git(['show', `${ref}:${GRAPHQL_DIR}/schema.graphql`]);
  return shown.status === 0 ? shown.stdout.replace(/\r\n/g, '\n') : null;
}

/** Breaking changes against the latest release tag (or `ref`); a note on stdout when nothing can be compared. */
function breakingAgainstBase(sdl, ref) {
  const tag = ref ?? latestReleaseTag((git(['tag', '--list', 'v*']).stdout ?? '').split('\n'));
  if (!tag) {
    process.stdout.write(
      'graphql: no release tag v<major>.<minor>.<patch>, breaking check skipped\n',
    );
    return [];
  }
  const base = baseSchema(tag);
  if (base === null) {
    process.stdout.write(`graphql: schema is new since ${tag}, nothing to compare\n`);
    return [];
  }
  return breakingProblems(base, sdl).map((p) => `schema.graphql breaks ${tag}: ${p}`);
}

/** Stale generated files, from the BFF's own check (`graphql:gen --check`). */
function generatedProblems() {
  const bff = join(ROOT, 'apps/bff');
  if (!existsSync(join(bff, 'node_modules'))) return [];
  const run = spawnSync('pnpm', ['--filter', '@taxfiller/bff', 'graphql:gen', '--check'], {
    encoding: 'utf8',
    cwd: ROOT,
    shell: process.platform === 'win32',
  });
  if (run.status === 0) return [];
  return [
    `persisted operations out of date: ${`${run.stderr}${run.stdout}`.trim().split('\n').at(-1)}`,
  ];
}

function main(argv) {
  const sdl = readFileSync(join(ROOT, GRAPHQL_DIR, 'schema.graphql'), 'utf8').replace(
    /\r\n/g,
    '\n',
  );
  const problems = [
    ...breakingAgainstBase(sdl, argv[0]),
    ...operationProblems(sdl, readOperations()),
    ...generatedProblems(),
  ];
  if (problems.length > 0) {
    process.stderr.write(`${problems.map((p) => `  ${p}`).join('\n')}\n`);
    return 1;
  }
  process.stdout.write('graphql contract ok\n');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}

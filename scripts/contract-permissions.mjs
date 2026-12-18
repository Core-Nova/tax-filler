// The endpoint permission matrix (to-do PV07, which absorbs P01): every operation in contracts/openapi says what it
// needs in `x-permission` (catalogue keys, or `none` with `x-permission-reason`), the keys exist in
// contracts/permissions/catalogue.yaml, and each Kotlin service's controllers declare the same thing
// (`@Requires`, `@DecidedInService`, `@NoPermission`; read by scripts/kotlin-endpoints.mjs). The matrix is written to
// contracts/permissions/endpoints.md (`pnpm contracts:matrix`); `pnpm contracts:check` fails when it is stale.
// Rules: contracts/permissions/README.md, section "Endpoint matrix".
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import {
  fieldMapProblems,
  matrixSection as graphqlSection,
  readFieldMap,
  readOperations,
} from './graphql-contract.mjs';
import { kotlinEndpoints, normalizePath } from './kotlin-endpoints.mjs';

export const CATALOGUE = 'contracts/permissions/catalogue.yaml';
export const MATRIX = 'contracts/permissions/endpoints.md';
const OPENAPI = 'contracts/openapi';
const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options'];
/** Contract file → the Kotlin sources of the service it describes. The others are not compared with code. */
export const KOTLIN_SOURCES = {
  'audit.yaml': 'services/audit-service/src/main/kotlin',
  'billing.yaml': 'services/billing-service/src/main/kotlin',
  'compliance.yaml': 'services/compliance-service/src/main/kotlin',
  'conversation.yaml': 'services/conversation-service/src/main/kotlin',
  'filing.yaml': 'services/filing-service/src/main/kotlin',
  'identity.yaml': 'services/identity-service/src/main/kotlin',
  'insights.yaml': 'services/insights-service/src/main/kotlin',
  'practice.yaml': 'services/practice-service/src/main/kotlin',
  'submission.yaml': 'services/submission-service/src/main/kotlin',
  'tax-engine.yaml': 'services/tax-engine/src/main/kotlin',
  'work.yaml': 'services/work-service/src/main/kotlin',
};
/**
 * Paths of a Kotlin-backed contract whose service is built in slices: operations under these prefixes may have no
 * controller yet (matrix: "pending"). Each slice removes the prefixes it builds; the list may only shrink.
 */
export const KOTLIN_PENDING = {};
const RETIRED_ANNOTATIONS = ['x-scopes', 'x-roles', 'x-subject-rule'];
/** Error codes replaced by the catalogue's deny reasons (PV06, PV07); a contract must not name them any more. */
export const RETIRED_CODES = [
  'reveal_owner_only',
  'owner_only',
  'delegated_token_refused',
  'admin_role_required',
  'analyst_role_required',
  'admin_required',
  'support_or_admin_required',
  'insufficient_scope',
];
const ANNOTATION = { requires: '@Requires', decided: '@DecidedInService', none: '@NoPermission' };

/** Every operation of a parsed OpenAPI document: `{method, path, key, op}`; `key` is `METHOD normalised-path`. */
export function operations(doc) {
  return Object.entries(doc.paths ?? {}).flatMap(([path, item]) =>
    METHODS.filter((m) => item?.[m]).map((m) => ({
      method: m.toUpperCase(),
      path,
      key: `${m.toUpperCase()} ${normalizePath(path)}`,
      op: item[m],
    })),
  );
}

/** `x-permission` as a sorted list of keys, `['none']`, or null when absent or malformed. */
export function declared(op) {
  const value = op['x-permission'];
  const list = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(list) || list.length === 0 || !list.every((v) => typeof v === 'string'))
    return null;
  return [...list].sort();
}

/** Problems of one operation's own annotations against the catalogue. */
function operationProblems(entry, catalogue) {
  const where = `${entry.method} ${entry.path}`;
  const problems = RETIRED_ANNOTATIONS.filter((a) => entry.op[a] !== undefined).map(
    (a) => `${where}: \`${a}\` is retired, use \`x-permission\``,
  );
  const keys = declared(entry.op);
  if (keys === null)
    return [...problems, `${where}: needs \`x-permission\` (catalogue keys or \`none\`)`];
  const none = keys.includes('none');
  if (none && keys.length > 1) problems.push(`${where}: \`none\` cannot be combined with keys`);
  const reason = entry.op['x-permission-reason'];
  if (none && (typeof reason !== 'string' || reason.trim() === '')) {
    problems.push(`${where}: \`x-permission: none\` needs a short \`x-permission-reason\``);
  }
  if (!none && reason !== undefined)
    problems.push(`${where}: \`x-permission-reason\` is only for \`none\``);
  const unknown = keys.filter((k) => k !== 'none' && !Object.hasOwn(catalogue.permissions, k));
  unknown.forEach((k) => problems.push(`${where}: \`${k}\` is not a permission in ${CATALOGUE}`));
  if (!none && entry.op.responses?.['403']?.$ref === '#/components/responses/Problem') {
    problems.push(
      `${where}: the 403 of a checked operation is \`#/components/responses/Forbidden\` (a deny reason)`,
    );
  }
  return problems;
}

/** Problems with the file's `DenyReason` schema: needed when an operation is checked, equal to the catalogue list. */
function denyReasonProblems(doc, ops, catalogue) {
  const checked = ops.some((e) => !(declared(e.op) ?? ['none']).includes('none'));
  const schema = doc.components?.schemas?.DenyReason;
  if (!schema)
    return checked
      ? ['components.schemas.DenyReason is missing (403 codes of checked operations)']
      : [];
  const expected = Object.keys(catalogue.denyReasons);
  const actual = schema.enum ?? [];
  return JSON.stringify(actual) === JSON.stringify(expected)
    ? []
    : [
        `components.schemas.DenyReason.enum must be the catalogue's denyReasons: ${expected.join(', ')}`,
      ];
}

/** Problems of one contract document's permissions (no code comparison). */
export function contractPermissionProblems(text, catalogue) {
  const doc = parse(text);
  const ops = operations(doc);
  const retired = RETIRED_CODES.filter((code) => new RegExp(`\\b${code}\\b`).test(text)).map(
    (code) => `retired error code \`${code}\`: use the catalogue deny reason`,
  );
  return [
    ...ops.flatMap((e) => operationProblems(e, catalogue)),
    ...denyReasonProblems(doc, ops, catalogue),
    ...retired,
  ];
}

/** Every .kt file under a directory. */
function kotlinFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return kotlinFiles(path);
    return name.endsWith('.kt') ? [path] : [];
  });
}

/** The controller endpoints of one Kotlin service, files named relative to the repository root. */
export function serviceEndpoints(root, sourceDir) {
  return kotlinFiles(join(root, sourceDir)).flatMap((path) =>
    kotlinEndpoints(readFileSync(path, 'utf8'), path.slice(root.length + 1).replaceAll('\\', '/')),
  );
}

/** How a controller endpoint's declaration reads in a message. */
function describe(access) {
  if (access.kind === 'none') return '@NoPermission';
  if (access.kind === 'missing')
    return 'nothing (neither @Requires, @DecidedInService nor @NoPermission)';
  if (access.kind === 'conflict') return 'more than one access annotation';
  if (access.kind === 'unreadable') return 'a permission that is not a string literal';
  return `${ANNOTATION[access.kind]}(${access.permissions.join(', ')})`;
}

/** Problem of one controller endpoint against its contract operation (null when they agree). */
function endpointProblem(endpoint, entry) {
  const at = `${endpoint.method} ${endpoint.path} (${endpoint.file}:${endpoint.line})`;
  if (endpoint.problem) return `${at}: ${endpoint.problem}`;
  if (!entry) return `${at}: controller endpoint missing from the contract`;
  const want = declared(entry.op);
  if (want === null) return null;
  const got = endpoint.access.kind === 'none' ? ['none'] : [...endpoint.access.permissions].sort();
  const readable = ['requires', 'decided', 'none'].includes(endpoint.access.kind);
  if (readable && JSON.stringify(got) === JSON.stringify(want)) return null;
  return `${at}: contract says \`${want.join(', ')}\`, controller declares ${describe(endpoint.access)}`;
}

/**
 * Problems of one Kotlin-backed contract against its controllers, and the declaration found for each operation
 * key (for the matrix). An operation with no controller is fine only with `none` (actuator, OIDC, form login).
 */
export function compareWithCode(doc, endpoints, pending = []) {
  const entries = new Map(operations(doc).map((e) => [e.key, e]));
  const seen = new Map();
  const problems = [];
  for (const endpoint of endpoints) {
    const key = `${endpoint.method} ${endpoint.path}`;
    if (seen.has(key)) problems.push(`${key}: declared twice (${endpoint.file}:${endpoint.line})`);
    seen.set(key, endpoint);
    const problem = endpointProblem(endpoint, entries.get(key));
    if (problem) problems.push(problem);
  }
  for (const [key, entry] of entries) {
    const want = declared(entry.op);
    if (seen.has(key) || want === null || want.includes('none')) continue;
    if (pending.some((prefix) => entry.path === prefix || entry.path.startsWith(`${prefix}/`)))
      continue;
    problems.push(
      `${entry.method} ${entry.path}: no controller endpoint, contract says \`${want.join(', ')}\``,
    );
  }
  return { problems, seen, pendingKeys: new Set() };
}

/** One matrix row's "declared in code" cell. */
function codeCell(entry, seen, pendingKeys) {
  if (!seen) return 'not compared';
  const endpoint = seen.get(entry.key);
  if (!endpoint)
    return pendingKeys?.has(entry.key) ? 'pending (not built yet)' : 'framework (no controller)';
  return ANNOTATION[endpoint.access.kind] ?? endpoint.access.kind;
}

/** Text of a contract string for a table cell. */
function cellText(value) {
  return String(value ?? '').replaceAll('|', '\\|');
}

/** One matrix row's permission cell, with the operation's `x-permission-note` when it has one. */
function permissionCell(entry, catalogue) {
  const keys = declared(entry.op) ?? ['?'];
  if (keys[0] === 'none') return `none (${cellText(entry.op['x-permission-reason'])})`;
  const listed = keys
    .map((k) => `\`${k}\`${catalogue.permissions[k]?.inPerson ? ' (in person)' : ''}`)
    .join(' + ');
  const note = entry.op['x-permission-note'];
  return note ? `${listed}; ${cellText(note)}` : listed;
}

/** The markdown table of one contract. */
function matrixSection(name, doc, catalogue, seen, pendingKeys) {
  const rows = operations(doc).map(
    (e) =>
      `| ${e.method} | \`${e.path}\` | ${permissionCell(e, catalogue)} | ${codeCell(e, seen, pendingKeys)} |`,
  );
  return [
    `## ${doc.info?.title ?? name} ([${name}](../openapi/${name}))`,
    '',
    '| Method | Path | Permission | Declared in code |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ];
}

/** The whole endpoints.md text. */
export function renderMatrix(contracts, catalogue, extra = []) {
  const head = [
    '# Endpoint permissions',
    '',
    '<!-- GENERATED from contracts/openapi/*.yaml and the Kotlin controllers by scripts/check-contracts.mjs.',
    '     Do not edit: change the contract (`x-permission`) or the controller and run `pnpm contracts:matrix`. -->',
    '',
    'What every operation needs, from `x-permission` in each contract ([rules](README.md#endpoint-matrix)).',
    '"(in person)": the owner only, never a delegate or staff. "Declared in code" is what the Kotlin controller',
    'declares (`pnpm contracts:check` fails when it differs from the contract): `@Requires` (checked before the',
    'handler), `@DecidedInService` (checked in the service, which needs the record from elsewhere or filters a list),',
    '`@NoPermission`, "framework" (served by Spring: actuator, OIDC, form login), "pending" (a later slice builds it),',
    '"not compared" (BFF, document-service).',
    '',
  ];
  const body = contracts.flatMap((c) =>
    matrixSection(c.name, c.doc, catalogue, c.seen, c.pendingKeys),
  );
  return [...head, ...body, ...extra, 'Back to [permissions](README.md).', ''].join('\n');
}

/** The GraphQL operations: problems of the declared field map and the matrix section (GQ05). */
function graphqlMatrix(root, contracts, catalogue) {
  const sdl = readFileSync(join(root, 'contracts/graphql/schema.graphql'), 'utf8').replace(
    /\r\n/g,
    '\n',
  );
  const map = readFieldMap(root);
  const byRoute = new Map(
    contracts.flatMap((c) => operations(c.doc).map((e) => [`${e.method} ${e.path}`, e])),
  );
  const problems = fieldMapProblems(sdl, map, new Set(byRoute.keys())).map(
    (p) => `contracts/graphql/${p}`,
  );
  const cells = new Map([...byRoute].map(([k, e]) => [k, permissionCell(e, catalogue)]));
  const section = graphqlSection(readOperations(root), map, (route) => cells.get(route) ?? '?');
  return { problems, section };
}

/** Problems and the matrix text for every contract under contracts/openapi. */
export function permissionMatrix(root) {
  const catalogue = parse(readFileSync(join(root, CATALOGUE), 'utf8'));
  const names = readdirSync(join(root, OPENAPI))
    .filter((n) => /\.ya?ml$/.test(n))
    .sort();
  const problems = [];
  const contracts = names.map((name) => {
    const text = readFileSync(join(root, OPENAPI, name), 'utf8');
    problems.push(
      ...contractPermissionProblems(text, catalogue).map((p) => `${OPENAPI}/${name}: ${p}`),
    );
    const doc = parse(text);
    if (!KOTLIN_SOURCES[name]) return { name, doc, seen: null };
    const pending = KOTLIN_PENDING[name] ?? [];
    const result = compareWithCode(doc, serviceEndpoints(root, KOTLIN_SOURCES[name]), pending);
    for (const e of operations(doc)) {
      if (pending.some((p) => e.path === p || e.path.startsWith(`${p}/`)))
        result.pendingKeys.add(e.key);
    }
    problems.push(
      ...result.problems.map((p) => `${OPENAPI}/${name} vs ${KOTLIN_SOURCES[name]}: ${p}`),
    );
    return { name, doc, seen: result.seen, pendingKeys: result.pendingKeys };
  });
  const gql = graphqlMatrix(root, contracts, catalogue);
  return {
    problems: [...problems, ...gql.problems],
    matrix: renderMatrix(contracts, catalogue, gql.section),
  };
}

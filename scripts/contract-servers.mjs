// C17: Kotlin server stubs generated from the contracts of the Kotlin services (the contracts
// scripts/contract-permissions.mjs compares with code). Output: libs/contract-servers (committed, like the typed clients
// of scripts/contract-clients.mjs), in the clients' package of the contract (bg.taxfiller.contracts.<contract>): one
// `<OperationId>Endpoint` interface per operation with its Spring Web mapping, and the data classes the operations
// reach that libs/contract-clients does not already hold (those are reused, so a server and its callers share them).
//   node scripts/contract-servers.mjs           writes the files (and removes the ones no contract needs any more)
//   node scripts/contract-servers.mjs --check   fails when a committed file differs, is missing or is stale, and when a
//                                               controller that implements an endpoint does not declare its route
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { collect as collectClients, committed, differences } from './contract-clients.mjs';
import { KOTLIN_SOURCES } from './contract-permissions.mjs';
import { API_PREFIX, kotlinEndpoints, normalizePath } from './kotlin-endpoints.mjs';
import { KotlinModel, pascal, renderClass } from './lib/kotlin-model.mjs';
import { describeEndpoint, renderServer, unsupported } from './lib/kotlin-server.mjs';
import { loadCallMap } from './lib/service-calls.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT_DIR = 'libs/contract-servers/src/main/kotlin/bg/taxfiller/contracts';
const BASE_PACKAGE = 'bg.taxfiller.contracts';
const VERBS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const IMPORT = /^import bg\.taxfiller\.contracts\.(\w+)\.(\w+Endpoint)$/gm;

export const HEADER = (contract) =>
  `// GENERATED from contracts/openapi/${contract} by scripts/contract-servers.mjs.\n` +
  '// Do not edit: change the contract and run `pnpm contracts:servers`.';

function readYaml(full) {
  return parse(readFileSync(full, 'utf8'));
}

/** The Kotlin package directory of a contract file: `tax-engine.yaml` → `taxengine`. */
export function packageDir(file) {
  return file.replace(/\.yaml$/, '').replaceAll('-', '');
}

/** Adds one operation of the contract to [server]: an endpoint, or a skipped entry with the reason. */
function addOperation(server, doc, verb, contractPath, item) {
  const op = item[verb.toLowerCase()];
  if (!op) return;
  const entry = { verb, path: contractPath, operationId: op.operationId };
  if (!contractPath.startsWith(`${API_PREFIX}/`)) {
    server.skipped.push({ ...entry, reason: `outside ${API_PREFIX} (framework or @Unversioned)` });
    return;
  }
  const reason = unsupported(doc, item, op);
  if (reason) {
    server.skipped.push({ ...entry, reason });
    return;
  }
  const described = describeEndpoint(server.model, doc, {
    verb,
    path: contractPath,
    item,
    prefix: API_PREFIX,
  });
  if (described.problem) server.skipped.push({ ...entry, reason: described.problem });
  else server.operations.push(described);
}

/** One server per Kotlin-served contract: its model, endpoints and the operations left out. */
export function collect(rootDir = root, readContract = readYaml) {
  const servers = [];
  for (const [file, sources] of Object.entries(KOTLIN_SOURCES).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const doc = readContract(path.join(rootDir, 'contracts/openapi', file));
    const server = {
      file,
      service: sources.split('/')[1],
      sources,
      model: new KotlinModel(doc, file),
      operations: [],
      skipped: [],
    };
    for (const [contractPath, item] of Object.entries(doc.paths ?? {}))
      for (const verb of VERBS) addOperation(server, doc, verb, contractPath, item);
    server.operations.sort((a, b) => a.operationId.localeCompare(b.operationId));
    servers.push(server);
  }
  return servers;
}

/** What libs/contract-clients declares in a contract's package: its data classes and its other type names. */
export function clientShapes(clientTargets, file) {
  const target = [...clientTargets.values()].find((t) => t.file === file);
  if (!target) return { classes: new Map(), names: new Set() };
  const names = new Set([`${pascal(target.short)}RestClient`]);
  for (const op of target.ops.values()) {
    names.add(op.interfaceName);
    if (op.queryParams.length) names.add(op.queryClass);
  }
  return { classes: target.model.classes, names };
}

/** The data classes of one server: written here unless the clients hold them (then they must be the same). */
function renderClasses(server, client, pkg, files, problems) {
  const dir = packageDir(server.file);
  for (const entry of server.model.classes.values()) {
    const shared = client.classes.get(entry.name);
    if (shared && renderClass(shared, pkg, '') !== renderClass(entry, pkg, ''))
      problems.push(`${server.file}: the class ${entry.name} differs from libs/contract-clients`);
    else if (!shared && client.names.has(entry.name))
      problems.push(`${server.file}: the class ${entry.name} clashes with a client type`);
    else if (!shared)
      files.set(`${dir}/${entry.name}.kt`, renderClass(entry, pkg, HEADER(server.file)));
  }
}

function typeImports(server) {
  return [...server.model.imports].filter((i) =>
    server.operations.some((o) =>
      [
        o.body?.type,
        o.answer.type,
        ...[...o.pathParams, ...o.queryParams, ...o.headerParams].map((p) => p.type),
      ].some((t) => t && new RegExp(`\\b${i.split('.').pop()}\\b`).test(t)),
    ),
  );
}

/** Relative path (under OUT_DIR) → text of every generated file, and the clashes found on the way. */
export function render(servers, clientTargets) {
  const files = new Map();
  const problems = [];
  for (const server of servers) {
    const pkg = `${BASE_PACKAGE}.${packageDir(server.file)}`;
    const client = clientShapes(clientTargets, server.file);
    renderClasses(server, client, pkg, files, problems);
    const taken = new Set([
      ...client.names,
      ...client.classes.keys(),
      ...server.model.classes.keys(),
    ]);
    for (const op of server.operations.filter((o) => taken.has(o.interfaceName)))
      problems.push(`${server.file}: ${op.interfaceName} clashes with a generated type`);
    const text = renderServer(
      {
        service: server.service,
        pkg,
        operations: server.operations,
        skipped: server.skipped,
        typeImports: typeImports(server),
      },
      HEADER(server.file),
    );
    files.set(
      `${packageDir(server.file)}/${pascal(server.file.replace(/\.yaml$/, ''))}Server.kt`,
      text,
    );
  }
  return { files, problems };
}

/** The Kotlin files of a service's sources: relative path → text. */
function kotlinFiles(rootDir, sources) {
  const dir = path.join(rootDir, sources);
  return readdirSync(dir, { recursive: true })
    .filter((f) => String(f).endsWith('.kt'))
    .map((f) => ({
      file: `${sources}/${String(f).replaceAll('\\', '/')}`,
      text: readFileSync(path.join(dir, f), 'utf8'),
    }));
}

/**
 * A controller that implements a generated endpoint must also declare its route (the source scanners of the permission
 * matrix and the call map read the controller's own mapping annotation): verb and path as in the contract.
 */
export function routeProblems(servers, files) {
  const problems = [];
  const byName = new Map(
    servers.flatMap((s) =>
      s.operations.map((o) => [`${packageDir(s.file)}.${o.interfaceName}`, o]),
    ),
  );
  for (const { file, text } of files) {
    const declared = kotlinEndpoints(text, file).map((e) => `${e.method} ${e.path}`);
    for (const [, pkg, name] of text.matchAll(IMPORT)) {
      const op = byName.get(`${pkg}.${name}`);
      const expected = op && `${op.verb} ${normalizePath(op.path)}`;
      if (op && !declared.includes(expected))
        problems.push(`${file}: implements ${name} but does not declare ${op.verb} ${op.path}`);
    }
  }
  return problems;
}

function generate() {
  const { problems: hops, targets } = collectClients(loadCallMap(root));
  if (hops.length)
    return {
      problems: ['the typed clients fail: run `node scripts/contract-clients.mjs --check`'],
    };
  const servers = collect();
  const { files, problems } = render(servers, targets);
  const sources = servers.flatMap((s) => kotlinFiles(root, s.sources));
  problems.push(...routeProblems(servers, sources));
  return { files, problems, servers };
}

function main() {
  const { files, problems, servers } = generate();
  if (problems.length) {
    console.error(`${problems.join('\n')}\nThe server stubs cannot be generated as they are.`);
    process.exit(1);
  }
  const dir = path.join(root, OUT_DIR);
  const onDisk = committed(dir);
  const endpoints = servers.reduce((n, s) => n + s.operations.length, 0);
  if (process.argv.includes('--check')) {
    const drift = differences(files, onDisk, OUT_DIR);
    if (!drift.length)
      return console.log(
        `contract servers: ${endpoints} endpoints in ${files.size} files up to date`,
      );
    console.error(
      `${drift.join('\n')}\nThe server stubs differ from the contracts: run \`pnpm contracts:servers\`.`,
    );
    process.exit(1);
  }
  for (const [name, text] of files) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  for (const name of onDisk.keys()) if (!files.has(name)) rmSync(path.join(dir, name));
  console.log(`wrote ${files.size} files (${endpoints} endpoints) to ${OUT_DIR}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

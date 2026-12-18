// F02: typed Kotlin clients generated from the service contracts, for exactly the hops of contracts/service-calls.yaml
// that a Kotlin service makes with a token (`auth: service` or `user`). Output: libs/contract-clients (committed, like
// packages/api-types), one package per target service (bg.taxfiller.contracts.<target>): a data class per schema the
// called operations reach, one interface per called operation and a RestClient implementation of all of them.
//   node scripts/contract-clients.mjs           writes the files (and removes the ones no hop needs any more)
//   node scripts/contract-clients.mjs --check   fails when a committed file differs, is missing or is stale (pnpm contracts:check)
// A hop whose route is not an operation of the target's contract fails both: the call map and the contracts agree.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { renderApi, operationNames } from './lib/kotlin-api.mjs';
import { KotlinModel, pascal, renderClass } from './lib/kotlin-model.mjs';
import { loadCallMap } from './lib/service-calls.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT_DIR = 'libs/contract-clients/src/main/kotlin/bg/taxfiller/contracts';
const BASE_PACKAGE = 'bg.taxfiller.contracts';
const VERBS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export const HEADER = (contract) =>
  `// GENERATED from contracts/openapi/${contract} and contracts/service-calls.yaml by scripts/contract-clients.mjs.\n` +
  '// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.';

/**
 * `GET /v1/cases/{id}, /missing, POST /v1/x` → [{verb, path}]: a piece without a verb takes the last verb and, when it
 * is a bare suffix, is appended to the last full path (`/missing` → `/v1/cases/{id}/missing`).
 */
export function parseRoute(route) {
  const out = [];
  let verb = null;
  let base = null;
  for (const piece of String(route).split(/,\s*/)) {
    const match = piece.match(/^([A-Z]+)\s+(\/\S*)$/);
    if (match && VERBS.includes(match[1])) {
      [verb, base] = [match[1], match[2]];
      out.push({ verb, path: base });
    } else if (verb && /^\/\S*$/.test(piece) && !piece.startsWith('/v1/')) {
      out.push({ verb, path: base + piece });
    } else return null;
  }
  return out;
}

/** The hops a Kotlin service makes with a token: the scope of the generated clients. */
export function kotlinHops(map, rootDir = root) {
  return (map.calls ?? []).filter(
    (c) =>
      ['service', 'user'].includes(c.auth) &&
      existsSync(path.join(rootDir, 'services', c.from, 'build.gradle.kts')),
  );
}

const shape = (p) => p.replace(/\{[^}]+\}/g, '{}');

function resolveParam(doc, p) {
  if (!p.$ref) return p;
  return doc.components.parameters[p.$ref.split('/').pop()];
}

function jsonContent(content) {
  return content?.['application/json'] ?? content?.['application/merge-patch+json'];
}

/** The answer's Kotlin type: the first 2xx with a body, Unit when none has one. */
function responseType(model, op, hint) {
  const codes = Object.keys(op.responses ?? {})
    .filter((c) => /^2\d\d$/.test(c))
    .sort();
  for (const code of codes) {
    const content = op.responses[code].content;
    if (!content) continue;
    const json = jsonContent(content);
    return json ? model.typeOf(json.schema, `${hint}Response`) : 'ByteArray';
  }
  return 'Unit';
}

function describe(model, doc, verb, contractPath, entry) {
  const op = entry[verb.toLowerCase()];
  const names = operationNames(op.operationId);
  const params = [...(entry.parameters ?? []), ...(op.parameters ?? [])].map((p) =>
    resolveParam(doc, p),
  );
  const hint = pascal(op.operationId);
  const pathParams = [...contractPath.matchAll(/\{([^}]+)\}/g)].map(([, name]) => {
    const declared = params.find((p) => p.in === 'path' && p.name === name);
    return { name, type: model.typeOf(declared?.schema ?? { type: 'string' }, `${hint}Path`) };
  });
  const queryParams = params
    .filter((p) => p.in === 'query')
    .map((p) => ({
      name: p.name,
      required: !!p.required,
      type: model.typeOf(p.schema, `${hint}Query`),
    }));
  const body = jsonContent(op.requestBody?.content);
  return {
    ...names,
    operationId: op.operationId,
    verb,
    path: contractPath,
    pathParams,
    queryParams,
    body: body ? model.typeOf(body.schema, `${hint}Request`) : null,
    response: responseType(model, op, hint),
    callIds: [],
  };
}

/** Problems and per-target operations of the hops; each operation lists the call-map ids that use it. */
export function collect(
  map,
  rootDir = root,
  readContract = (full) => parse(readFileSync(full, 'utf8')),
) {
  const problems = [];
  const targets = new Map();
  for (const hop of kotlinHops(map, rootDir)) {
    const short = hop.to.replace(/-service$/, '');
    const file = `${short}.yaml`;
    const full = path.join(rootDir, 'contracts/openapi', file);
    if (!existsSync(full)) {
      problems.push(`${hop.id}: no contract contracts/openapi/${file} for ${hop.to}`);
      continue;
    }
    if (!targets.has(hop.to)) {
      const doc = readContract(full);
      targets.set(hop.to, {
        service: hop.to,
        short,
        file,
        doc,
        model: new KotlinModel(doc, file),
        ops: new Map(),
      });
    }
    const target = targets.get(hop.to);
    const routes = parseRoute(hop.route);
    if (!routes) {
      problems.push(`${hop.id}: route "${hop.route}" is not "VERB /path[, /suffix]..."`);
      continue;
    }
    for (const { verb, path: route } of routes) {
      const hit = Object.entries(target.doc.paths ?? {}).find(([p]) => shape(p) === shape(route));
      if (!hit?.[1]?.[verb.toLowerCase()]) {
        problems.push(
          `${hop.id}: ${verb} ${route} is not an operation of contracts/openapi/${file}`,
        );
        continue;
      }
      const key = `${verb} ${hit[0]}`;
      if (!target.ops.has(key))
        target.ops.set(key, describe(target.model, target.doc, verb, hit[0], hit[1]));
      const op = target.ops.get(key);
      if (!op.callIds.includes(hop.id)) op.callIds.push(hop.id);
    }
  }
  return { problems, targets };
}

/** Relative path (under OUT_DIR) → text of every generated file. */
export function render(targets) {
  const files = new Map();
  for (const target of [...targets.values()].sort((a, b) => a.service.localeCompare(b.service))) {
    const pkgDir = target.short.replaceAll('-', '');
    const pkg = `${BASE_PACKAGE}.${pkgDir}`;
    const header = HEADER(target.file);
    for (const entry of target.model.classes.values()) {
      files.set(`${pkgDir}/${entry.name}.kt`, renderClass(entry, pkg, header));
    }
    const operations = [...target.ops.values()].sort((a, b) =>
      a.operationId.localeCompare(b.operationId),
    );
    const prefix = pascal(target.short);
    const typeImports = [...target.model.imports].filter((i) =>
      operations.some((o) =>
        [
          o.body,
          o.response,
          ...o.pathParams.map((p) => p.type),
          ...o.queryParams.map((q) => q.type),
        ].some((t) => t && new RegExp(`\\b${i.split('.').pop()}\\b`).test(t)),
      ),
    );
    files.set(
      `${pkgDir}/${prefix}Client.kt`,
      renderApi({ service: target.service, pkg, prefix, operations, typeImports }, header),
    );
  }
  return files;
}

/** Relative path (`<pkg>/<File>.kt`) → text of the Kotlin files under [dir], one package level deep. */
export function committed(dir) {
  const files = new Map();
  if (!existsSync(dir)) return files;
  for (const pkg of readdirSync(dir)) {
    for (const f of readdirSync(path.join(dir, pkg)).filter((n) => n.endsWith('.kt'))) {
      files.set(
        `${pkg}/${f}`,
        readFileSync(path.join(dir, pkg, f), 'utf8').replaceAll('\r\n', '\n'),
      );
    }
  }
  return files;
}

/** One line per generated file that is missing, out of date or stale. */
export function differences(fresh, onDisk, outDir = OUT_DIR) {
  const problems = [];
  for (const [name, text] of fresh) {
    if (!onDisk.has(name)) problems.push(`${outDir}/${name} is missing`);
    else if (onDisk.get(name) !== text) problems.push(`${outDir}/${name} is out of date`);
  }
  for (const name of onDisk.keys())
    if (!fresh.has(name)) problems.push(`${outDir}/${name} is not generated (stale)`);
  return problems;
}

function main() {
  const { problems, targets } = collect(loadCallMap(root));
  if (problems.length) {
    console.error(
      `${problems.join('\n')}\ncontracts/service-calls.yaml and contracts/openapi disagree.`,
    );
    process.exit(1);
  }
  const fresh = render(targets);
  const dir = path.join(root, OUT_DIR);
  const onDisk = committed(dir);
  if (process.argv.includes('--check')) {
    const drift = differences(fresh, onDisk);
    if (!drift.length) return console.log(`contract clients: ${fresh.size} files up to date`);
    console.error(
      `${drift.join('\n')}\nThe typed clients differ from the contracts: run \`pnpm contracts:clients\`.`,
    );
    process.exit(1);
  }
  for (const [name, text] of fresh) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  for (const name of onDisk.keys()) if (!fresh.has(name)) rmSync(path.join(dir, name));
  console.log(`wrote ${fresh.size} files to ${OUT_DIR}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

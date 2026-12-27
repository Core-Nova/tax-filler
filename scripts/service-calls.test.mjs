// P06: every service-to-service call of contracts/service-calls.yaml carries a token and its target checks it, the
// cluster admits exactly those hops, and no HTTP client of a service calls another one without being listed.
// Run by `pnpm contracts:check`. Static checks over the source; the runtime rule is tested in libs/web
// (ServiceCallTest), identity-service (ContactPointsTest), admin-service (FlagApiTest) and tax-engine (DeadlinesApiTest).
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { POLICY_FILE, loadCallMap, mapProblems, networkPolicies } from './lib/service-calls.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replaceAll('\r\n', '\n');
const map = loadCallMap(root);
const PRINCIPAL = 'libs/security/src/main/kotlin/bg/taxfiller/security/Principal.kt';
const CLIENTS =
  'services/identity-service/src/main/kotlin/bg/taxfiller/identity/config/ClientsConfig.kt';
const IDENTITY_YML = 'services/identity-service/src/main/resources/application.yml';

/** `const val NAME = "value"` of libs/security `Scopes`: value -> NAME. */
function scopeConstants() {
  const out = {};
  for (const m of read(PRINCIPAL).matchAll(/const val (\w+) = "([^"]+)"/g)) out[m[2]] = m[1];
  return out;
}

/** The annotations right above the line [mapping] of [file] (and the mapping line itself). */
export function annotationBlock(text, mapping) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.trim() === mapping);
  if (at < 0) return null;
  let end = at;
  while (end + 1 < lines.length && lines[end + 1].trim().startsWith('@')) end++;
  let start = at;
  while (start > 0 && lines[start - 1].trim().startsWith('@')) start--;
  return lines.slice(start, end + 1).join('\n');
}

/**
 * A Python handler (FastAPI): `mapping` is the route function's first line; a service call's file declares the
 * `service_call("<scope>")` dependency of docscan.api.principal, a user call's the person's `authenticate`.
 */
function pythonProblems(call, readFile) {
  const text = readFile(call.handler);
  const out = [];
  if (!text.split('\n').some((l) => l.trim() === call.mapping))
    out.push(`${call.id}: ${call.handler} has no line ${call.mapping}`);
  if (call.auth === 'service') {
    const scoped = /service_call\(\s*(\w+)\s*\)/.exec(text);
    const named =
      scoped && (scoped[1] === call.scope || text.includes(`${scoped[1]} = "${call.scope}"`));
    if (!named)
      out.push(`${call.id}: ${call.handler} declares no service_call(${call.scope}) dependency`);
  } else if (!/\bauthenticate\b/.test(text)) {
    out.push(
      `${call.id}: ${call.handler} declares no authenticate dependency for the forwarded token`,
    );
  }
  return out;
}

/** Problems of one call against the code (empty when it carries and checks a token as the map says). */
export function callProblems(call, readFile = read, scopes = scopeConstants()) {
  const problems = [];
  const where = call.id;
  if (!['service', 'user'].includes(call.auth) || !call.handler) return problems;
  for (const file of [call.caller, call.sender, call.config, call.handler].filter(Boolean)) {
    if (!existsSync(path.join(root, file)) && readFile === read)
      problems.push(`${where}: ${file} does not exist`);
  }
  if (problems.length) return problems;
  // the file that sets the header: the caller, or `sender` when a shared package does (the BFF's flag snapshot)
  const sender = call.sender ?? call.caller;
  // F02: a caller on a generated client (libs/contract-clients) hands the token to it; the generated code sends it
  if (!/Bearer|import bg\.taxfiller\.contracts\./.test(readFile(sender)))
    problems.push(`${where}: ${sender} sends no bearer token`);
  // a Python handler (document-service): the route's function line, and the dependency that checks the token
  if (call.handler.endsWith('.py')) return [...problems, ...pythonProblems(call, readFile)];
  const block = annotationBlock(readFile(call.handler), call.mapping);
  if (!block) return [...problems, `${where}: ${call.handler} has no line ${call.mapping}`];
  const constant = scopes[call.scope];
  if (call.auth === 'service') {
    const named = [`scope = Scopes.${constant}`, `scope = "${call.scope}"`];
    if (!named.some((n) => block.includes(`@ServiceCall(${n}`)))
      problems.push(
        `${where}: ${call.mapping} in ${call.handler} declares no @ServiceCall(scope = ${call.scope})`,
      );
    const asked = readFile(call.config ?? call.caller);
    if (
      !asked.includes(`'${call.scope}'`) &&
      !asked.includes(`"${call.scope}"`) &&
      !asked.includes(`Scopes.${constant}`)
    )
      problems.push(`${where}: the caller does not ask for the scope ${call.scope}`);
  } else {
    const decides = /@Requires\(|@DecidedInService\(|@ServiceCall\([^)]*people = true/.test(block);
    const reference = call.data === 'rule-pack' && /@NoPermission\(/.test(block);
    if (!decides && !reference)
      problems.push(
        `${where}: ${call.mapping} in ${call.handler} declares no permission for the forwarded token`,
      );
  }
  return problems;
}

test('the call map is well formed', () => {
  assert.deepEqual(mapProblems(map), []);
  for (const name of Object.keys(map.services)) {
    if (map.services[name].namespace) continue;
    assert.ok(
      existsSync(path.join(root, 'deploy/k8s/base/apps', name)),
      `no deploy/k8s/base/apps/${name}`,
    );
  }
});

test('every call carries a token and its target checks it', () => {
  const problems = map.calls.flatMap((call) => callProblems(call));
  assert.deepEqual(problems, []);
  // every hop between two services carries something the target checks; only edges and keys are public by design
  for (const call of map.calls.filter((c) => c.auth === 'keys')) assert.match(call.route, /jwks/);
});

test('every service scope names its target in libs/security and has its client in identity-service', () => {
  const principal = read(PRINCIPAL);
  const clients = read(CLIENTS);
  const yml = parse(read(IDENTITY_YML)).taxfiller.identity.clients;
  const scopes = scopeConstants();
  const services = map.calls.filter((c) => c.auth === 'service');
  for (const call of services) {
    const constant = scopes[call.scope];
    assert.ok(constant, `${call.id}: Scopes has no ${call.scope}`);
    assert.match(
      principal,
      new RegExp(`${constant} to "${call.to}"`),
      `${call.id}: ${call.scope} is not for ${call.to}`,
    );
    const key = Object.keys(yml).find((k) => yml[k].id === call.client);
    assert.ok(key, `${call.id}: identity-service has no client ${call.client}`);
    const camel = key.replace(/-(\w)/g, (_, c) => c.toUpperCase());
    assert.match(
      clients,
      new RegExp(`props\\.clients\\.${camel},\\s*listOf\\([^)]*\\bScopes\\.${constant}\\b`),
      `${call.id}: ${call.client} is not registered with ${call.scope}`,
    );
  }
  // and no scope with a target is left without its call
  const targeted = [...principal.matchAll(/(\w+) to "([a-z-]+)"/g)].map((m) => m[1]);
  const used = services.map((c) => scopes[c.scope]);
  assert.deepEqual([...new Set(targeted)].sort(), [...new Set(used)].sort());
});

/** Every Kotlin file under `dir` (repository-relative), depth first. */
function kotlinFiles(dir) {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return kotlinFiles(rel);
    return rel.endsWith('.kt') ? [rel] : [];
  });
}

/** The main Kotlin sources of every service. */
function serviceSources() {
  return readdirSync(path.join(root, 'services'))
    .map((service) => `services/${service}/src/main/kotlin`)
    .filter((main) => existsSync(path.join(root, main)))
    .flatMap(kotlinFiles);
}

/** Kotlin files of the services under a `client` package that make HTTP calls (one that only names a client's exceptions does not). */
function httpClients() {
  return serviceSources().filter(
    (rel) =>
      rel.includes('/client/') &&
      /\bRestClient\b|\bHttpClient\b|HttpRequest|import bg\.taxfiller\.contracts\./.test(read(rel)),
  );
}

test('no service client calls another service without being in the map', () => {
  const listed = new Set([
    ...map.calls.map((c) => c.caller).filter(Boolean),
    ...(map.external ?? []),
  ]);
  const unlisted = httpClients().filter((f) => !listed.has(f));
  assert.deepEqual(
    unlisted,
    [],
    'add the call to contracts/service-calls.yaml (or to external for a provider)',
  );
});

test('every @ServiceCall endpoint is the handler of a service call', () => {
  const handlers = new Set(map.calls.filter((c) => c.auth === 'service').map((c) => c.handler));
  const found = serviceSources().filter((rel) => read(rel).includes('@ServiceCall('));
  assert.deepEqual(
    found.filter((f) => !handlers.has(f)),
    [],
  );
});

test('the app namespace admits exactly the hops of the map (pnpm k8s:gen)', () => {
  assert.equal(read(POLICY_FILE), networkPolicies(map));
  assert.match(read('deploy/k8s/base/apps/policies/kustomization.yaml'), /service-calls\.yaml/);
  // the hand-written file keeps no ingress allow of its own besides the scan workers' metrics scrape
  const hand = read('deploy/k8s/base/apps/policies/networkpolicy.yaml');
  const names = [...hand.matchAll(/^ {2}name: (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(names.sort(), [
    'document-worker-egress',
    'document-worker-metrics-ingress',
    'notification-service-egress',
  ]);
});

test('a handler without the check is reported', () => {
  const files = {
    'c.kt': 'header("Authorization", "Bearer $t") // scope "x:y"',
    'h.kt': '    @GetMapping("/a")\n    @NoPermission("none")\n    fun a() = 1',
  };
  const call = {
    id: 'c',
    auth: 'service',
    caller: 'c.kt',
    handler: 'h.kt',
    mapping: '@GetMapping("/a")',
    scope: 'x:y',
  };
  assert.match(callProblems(call, (f) => files[f], {}).join(), /declares no @ServiceCall/);
  const user = { ...call, auth: 'user' };
  assert.match(callProblems(user, (f) => files[f], {}).join(), /declares no permission/);
  files['h.kt'] = '    @GetMapping("/a")\n    @ServiceCall(scope = "x:y")\n    fun a() = 1';
  assert.deepEqual(
    callProblems(call, (f) => files[f], {}),
    [],
  );
});

// F02: the configuration of a service as a machine-readable schema, checked against what reads and what sets it.
// services/<name>/config.schema.yaml declares every environment variable the service takes: the property it sets,
// a type, the default, and whether it is a secret. `pnpm config:check` then fails when
//   - application.yml reads a variable (`${NAME:default}`) the schema does not declare, or with another property or default
//   - the schema declares a variable nothing reads (not in application.yml and not `binding: relaxed` or `binding: env`
//     with the `reader` that takes it from the environment itself)
//   - the deployment (deploy/k8s/base/apps/<name>/deployment.yaml) or an overlay patch sets an undeclared variable
//   - a secret is set as a plain value (ConfigMap or `value:`) instead of from a Secret
//   - a Secret key the deployment reads is missing from an overlay's secret template (app-secrets.env.example, ...)
//   - a variable without a default is not set by the deployment, or a set value does not parse as its type
// A Python service (document-service: pyproject.toml, no application.yml) is read from its source instead: every literal
// environment read in src/docscan (os.environ.get, os.getenv, os.environ[], the injectable mapping `e.get`, the helpers `_env`
// and `_int`) against the schema's keys both ways, the `reader` file of each key (it must exist and contain the name), and
// literal defaults against the schema's defaults (computed ones are skipped). Its Deployments are every .yaml of its base folder.
//   node scripts/config-schema.mjs                  check every service that has a schema
//   node scripts/config-schema.mjs --scaffold <svc> print a first schema from application.yml (then add types, secrets)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, parseAllDocuments } from 'yaml';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCHEMA_FILE = 'config.schema.yaml';
const OVERLAYS = 'deploy/k8s/overlays';
/** The Secret each template file fills (kustomize secretGenerator in every overlay). */
export const SECRET_TEMPLATES = {
  'app-credentials': 'app-secrets.env.example',
  'data-credentials': 'secrets.env.example',
  'nats-credentials': 'nats-secrets.env.example',
};
/** Spring Boot's own properties may be set through relaxed binding without a declaration of their own. */
const FRAMEWORK = /^(SERVER|SPRING|MANAGEMENT|LOGGING|JAVA_TOOL)_/;

const TYPES = {
  string: () => true,
  int: (v) => /^-?\d+$/.test(v),
  boolean: (v) => /^(true|false)$/.test(v),
  duration: (v) => /^\d+(ns|us|ms|s|m|h|d)?$/.test(v),
  url: (v) => /^[a-z][a-z0-9+.:-]*:\/\/\S+$/.test(v),
  list: () => true,
};

function collectPlaceholders(node, at, found) {
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectPlaceholders(v, at ? `${at}.${k}` : k, found);
    return;
  }
  if (typeof node !== 'string') return;
  for (const m of node.matchAll(/\$\{([A-Za-z0-9_.-]+)(?::([^}]*))?\}/g)) {
    found.push({ env: m[1], property: at, default: m[2] });
  }
}

/** Every `${NAME[:default]}` of an application.yml: [{ env, property, default }] (`default` undefined when none). */
export function placeholders(text) {
  const found = [];
  collectPlaceholders(parse(text), '', found);
  return found;
}

/** `taxfiller.filing.nats-url` → `TAXFILLER_FILING_NATSURL` (Spring's relaxed binding from the environment). */
export function relaxedEnv(property) {
  return property.replaceAll('-', '').replaceAll('.', '_').toUpperCase();
}

/** What the base deployment sets: ConfigMap data and container env, each { name, value?, secret? }. */
export function deploymentSettings(text, service) {
  const out = [];
  for (const doc of parseAllDocuments(text).map((d) => d.toJS())) {
    if (doc?.kind === 'ConfigMap' && doc.metadata?.name === `${service}-config`) {
      for (const [name, value] of Object.entries(doc.data ?? {}))
        out.push({ name, value: String(value), from: 'configmap' });
    }
    if (doc?.kind !== 'Deployment') continue;
    for (const c of doc.spec?.template?.spec?.containers ?? []) {
      for (const e of c.env ?? []) {
        const ref = e.valueFrom?.secretKeyRef;
        out.push({
          name: e.name,
          value: e.value,
          secret: ref && { name: ref.name, key: ref.key, optional: ref.optional === true },
          from: 'env',
        });
      }
    }
  }
  return out;
}

/** The `/data/<KEY>` operations of one kustomization's patches of the service's ConfigMap. */
function configMapPatches(file, service, overlay) {
  const out = [];
  const patches = (parse(readFileSync(file, 'utf8'))?.patches ?? []).filter(
    (p) => p.target?.kind === 'ConfigMap' && p.target?.name === `${service}-config` && p.patch,
  );
  for (const op of patches.flatMap((p) => [].concat(parse(p.patch)))) {
    const m = String(op.path ?? '').match(/^\/data\/(.+)$/);
    if (!m) continue;
    out.push({ overlay, name: m[1], value: op.value === undefined ? undefined : String(op.value) });
  }
  return out;
}

/** What the overlays patch into the service's ConfigMap: [{ overlay, name, value }]. */
export function overlaySettings(service, rootDir = root) {
  const out = [];
  const dir = path.join(rootDir, OVERLAYS);
  for (const overlay of readdirSync(dir)) {
    for (const rel of ['kustomization.yaml', 'apps/kustomization.yaml']) {
      const file = path.join(dir, overlay, rel);
      if (existsSync(file)) out.push(...configMapPatches(file, service, overlay));
    }
  }
  return out;
}

/** Keys of each Secret per overlay template: { 'app-credentials': { prod: Set }, ... }; `# KEY=` counts (optional). */
export function secretTemplates(rootDir = root) {
  const out = {};
  const dir = path.join(rootDir, OVERLAYS);
  for (const [secret, file] of Object.entries(SECRET_TEMPLATES)) {
    out[secret] = {};
    for (const overlay of readdirSync(dir)) {
      const full = path.join(dir, overlay, file);
      if (!existsSync(full)) continue;
      const keys = [...readFileSync(full, 'utf8').matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map(
        (m) => m[1],
      );
      out[secret][overlay] = new Set(keys);
    }
  }
  return out;
}

function properties(entry) {
  return [].concat(entry.property ?? []);
}

/** Problems of application.yml against the schema (both directions). */
export function ymlProblems(schema, found) {
  const problems = [];
  const keys = schema.keys ?? {};
  for (const p of found) {
    const entry = keys[p.env];
    if (!entry) {
      problems.push(
        `application.yml reads ${p.env} (${p.property}), which the schema does not declare`,
      );
      continue;
    }
    if (!properties(entry).includes(p.property))
      problems.push(
        `${p.env}: application.yml sets ${p.property}, the schema says ${properties(entry).join(', ')}`,
      );
    const declared = entry.default === undefined ? undefined : String(entry.default);
    if (declared !== p.default)
      problems.push(
        `${p.env}: default ${JSON.stringify(p.default)} in application.yml, ${JSON.stringify(declared)} in the schema`,
      );
  }
  const read = new Set(found.map((p) => p.env));
  for (const [env, entry] of Object.entries(keys)) {
    if (!TYPES[entry.type])
      problems.push(`${env}: type must be one of ${Object.keys(TYPES).join(', ')}`);
    if (entry.binding === 'relaxed') {
      if (!properties(entry).some((p) => relaxedEnv(p) === env))
        problems.push(`${env}: not the relaxed form of ${properties(entry).join(', ')}`);
    } else if (entry.binding === 'env') {
      // read straight from the environment by a library, not through Spring (NATS_USER: libs/messaging NatsCredentials)
      if (!entry.reader) problems.push(`${env}: binding env names its reader`);
    } else if (!read.has(env))
      problems.push(`${env}: declared, but application.yml does not read it`);
    if (
      entry.default !== undefined &&
      entry.default !== '' &&
      TYPES[entry.type] &&
      !TYPES[entry.type](String(entry.default))
    )
      problems.push(`${env}: default ${entry.default} is not a ${entry.type}`);
  }
  return problems;
}

function settingProblems(schema, setting, where) {
  const entry = schema.keys?.[setting.name];
  if (!entry)
    return FRAMEWORK.test(setting.name)
      ? []
      : [`${where} sets ${setting.name}, which the schema does not declare`];
  const problems = [];
  if (entry.secret && setting.value !== undefined)
    problems.push(`${where} sets the secret ${setting.name} as a plain value`);
  if (setting.value !== undefined && TYPES[entry.type] && !TYPES[entry.type](setting.value))
    problems.push(`${where} sets ${setting.name} to a value that is not a ${entry.type}`);
  return problems;
}

/** Problems of the deployment, the overlays and the secret templates against the schema. */
export function deployProblems(schema, base, overlays, templates) {
  const problems = [];
  for (const s of base) problems.push(...settingProblems(schema, s, `deployment.yaml (${s.from})`));
  for (const s of overlays) problems.push(...settingProblems(schema, s, `overlay ${s.overlay}`));
  for (const s of base.filter((b) => b.secret)) {
    const perOverlay = templates[s.secret.name];
    if (!perOverlay) {
      // an optional key of a Secret the overlays do not generate (billing-payments) is made by hand where it is wanted
      if (!s.secret.optional)
        problems.push(
          `${s.name}: Secret ${s.secret.name} has no template (SECRET_TEMPLATES in scripts/config-schema.mjs)`,
        );
      continue;
    }
    for (const [overlay, keys] of Object.entries(perOverlay)) {
      if (!keys.has(s.secret.key))
        problems.push(
          `${s.name}: key ${s.secret.key} is missing from ${OVERLAYS}/${overlay}/${SECRET_TEMPLATES[s.secret.name]}`,
        );
    }
  }
  const set = new Set(base.map((s) => s.name));
  for (const [env, entry] of Object.entries(schema.keys ?? {})) {
    if (entry.default === undefined && !set.has(env))
      problems.push(`${env} has no default and the deployment does not set it`);
  }
  return problems;
}

/** A Python service (document-service) has a pyproject.toml and no Spring application.yml. */
export function isPythonService(service, rootDir = root) {
  const dir = path.join(rootDir, 'services', service);
  return existsSync(path.join(dir, 'pyproject.toml')) && !existsSync(springYml(dir));
}

function springYml(dir) {
  return path.join(dir, 'src/main/resources/application.yml');
}

/** Package folders of a Python service whose environment reads are the service's configuration (not the sample tool). */
const PYTHON_PACKAGE = 'src/docscan';
const ENV_NAME = '[A-Z][A-Z0-9_]*';
/** The name of a read (groups 1 and 2: a literal, or a constant of the file) and its default (group 3: a literal only). */
const NAME = String.raw`(?:"(${ENV_NAME})"|(\w+))`;
const DEFAULT = String.raw`(?:\s*,\s*(?:("[^"\\\n]*"|'[^'\\\n]*'|-?\d+(?:\.\d+)?)(?=\s*[,)])|[^\n]*?))?`;

/** The read forms of the service, all with the same groups: os.environ.get / os.getenv / os.environ[...], the injectable
 * mapping (`e.get`, `env.get`, `source.get`) and the service's own helpers (`_env` in config.py, `_int` in errortracking). */
const READ_PATTERNS = [
  String.raw`\bos\.(?:environ\.get|getenv)\(\s*${NAME}${DEFAULT}`,
  String.raw`\bos\.environ\[\s*${NAME}\s*\](?!\s*=[^=])`,
  String.raw`\b(?:e|env|source)\.get\(\s*${NAME}${DEFAULT}`,
  String.raw`\b_env\(\s*${NAME}${DEFAULT}`,
  String.raw`\b_int\(\s*\w+\s*,\s*${NAME}${DEFAULT}`,
].map((source) => new RegExp(source, 'g'));

function literalValue(token) {
  if (token === undefined) return undefined;
  return /^["']/.test(token) ? token.slice(1, -1) : token;
}

/** `NAME_ENV = "X"` constants of one file, to resolve `os.environ.get(NAME_ENV)`. */
function envConstants(text) {
  const out = {};
  for (const m of text.matchAll(new RegExp(`^(\\w+)\\s*=\\s*"(${ENV_NAME})"\\s*$`, 'gm')))
    out[m[1]] = m[2];
  return out;
}

function addRead(reads, env, file, token) {
  const entry = reads.get(env) ?? { files: new Set(), defaults: [] };
  entry.files.add(file);
  if (token !== undefined) entry.defaults.push({ file, value: literalValue(token) });
  reads.set(env, entry);
}

/**
 * Every environment variable a Python service reads, from its source: Map name → { files, defaults }.
 * `files` is { 'docscan/config.py': text }. Only literal names (or a constant of the same file) count.
 */
export function pythonReads(files) {
  const reads = new Map();
  for (const [file, text] of Object.entries(files)) {
    const consts = envConstants(text);
    const matches = READ_PATTERNS.flatMap((pattern) => [...text.matchAll(pattern)]);
    for (const m of matches) {
      const env = m[1] ?? consts[m[2]];
      if (env) addRead(reads, env, file, m[3]);
    }
  }
  return reads;
}

function entryTypeProblems(env, entry) {
  const problems = [];
  if (!TYPES[entry.type])
    problems.push(`${env}: type must be one of ${Object.keys(TYPES).join(', ')}`);
  else if (
    entry.default !== undefined &&
    entry.default !== '' &&
    !TYPES[entry.type](String(entry.default))
  )
    problems.push(`${env}: default ${entry.default} is not a ${entry.type}`);
  return problems;
}

function readerProblems(env, entry, files) {
  if (!entry.reader) return [`${env}: binding env names its reader`];
  const text = files[entry.reader];
  if (text === undefined)
    return [`${env}: reader ${entry.reader} is not a source file of the service`];
  return text.includes(env) ? [] : [`${env}: reader ${entry.reader} does not contain ${env}`];
}

/** Problems of a Python service's environment reads against the schema (both directions). */
export function pythonProblems(schema, files) {
  const problems = [];
  const keys = schema.keys ?? {};
  const reads = pythonReads(files);
  for (const [env, read] of reads) {
    const entry = keys[env];
    if (!entry) {
      problems.push(`${[...read.files][0]} reads ${env}, which the schema does not declare`);
      continue;
    }
    const declared = entry.default === undefined ? undefined : String(entry.default);
    for (const d of read.defaults) {
      if (declared !== d.value)
        problems.push(
          `${env}: default ${JSON.stringify(d.value)} in ${d.file}, ${JSON.stringify(declared)} in the schema`,
        );
    }
  }
  for (const [env, entry] of Object.entries(keys)) {
    if (entry.binding !== 'env')
      problems.push(`${env}: a Python service reads the environment itself (binding: env)`);
    else problems.push(...readerProblems(env, entry, files));
    if (!reads.has(env))
      problems.push(`${env}: declared, but no source file of the service reads it`);
    problems.push(...entryTypeProblems(env, entry));
  }
  return problems;
}

/** The `.py` files of the service's package: { 'docscan/config.py': text }. */
export function pythonSources(service, rootDir = root) {
  const base = path.join(rootDir, 'services', service, 'src');
  const files = {};
  for (const rel of readdirSync(path.join(rootDir, 'services', service, PYTHON_PACKAGE), {
    recursive: true,
  })) {
    const name = String(rel).replaceAll('\\', '/');
    if (!name.endsWith('.py')) continue;
    files[`docscan/${name}`] = readFileSync(path.join(base, 'docscan', name), 'utf8');
  }
  return files;
}

/**
 * What the service's manifests set: every .yaml of its base folder (the API and the scan worker Deployments share one
 * ConfigMap). A variable another one expands as `$(NAME)` is a helper of the manifest (DB_PASSWORD), not configuration, and
 * a value that expands a Secret's variable carries the secret: it is not a plain value.
 */
export function pythonDeploymentSettings(texts, service) {
  const all = texts.flatMap((t) => deploymentSettings(t, service));
  const expanded = new Set(
    all.flatMap((s) =>
      [...String(s.value ?? '').matchAll(/\$\(([A-Z][A-Z0-9_]*)\)/g)].map((m) => m[1]),
    ),
  );
  return all
    .filter((s) => !expanded.has(s.name))
    .map((s) =>
      /\$\([A-Z][A-Z0-9_]*\)/.test(String(s.value ?? '')) ? { ...s, value: undefined } : s,
    );
}

function deploymentTexts(service, rootDir) {
  const dir = path.join(rootDir, 'deploy/k8s/base/apps', service);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => readFileSync(path.join(dir, f), 'utf8'));
}

/** All problems of one service (empty when its configuration agrees everywhere). */
export function serviceProblems(service, rootDir = root) {
  const dir = path.join(rootDir, 'services', service);
  const schema = parse(readFileSync(path.join(dir, SCHEMA_FILE), 'utf8'));
  const problems = [];
  if (schema.service !== service)
    problems.push(`service: is ${schema.service}, the folder is ${service}`);
  const python = isPythonService(service, rootDir);
  if (python) problems.push(...pythonProblems(schema, pythonSources(service, rootDir)));
  else problems.push(...ymlProblems(schema, placeholders(readFileSync(springYml(dir), 'utf8'))));
  const texts = python
    ? deploymentTexts(service, rootDir)
    : [path.join(rootDir, 'deploy/k8s/base/apps', service, 'deployment.yaml')]
        .filter((f) => existsSync(f))
        .map((f) => readFileSync(f, 'utf8'));
  if (texts.length) {
    const base = python
      ? pythonDeploymentSettings(texts, service)
      : deploymentSettings(texts[0], service);
    problems.push(
      ...deployProblems(schema, base, overlaySettings(service, rootDir), secretTemplates(rootDir)),
    );
  }
  return problems.map((p) => `${service}: ${p}`);
}

/** The services with a schema, and those still without one (Spring services and the Python document-service). */
export function coverage(rootDir = root) {
  const all = readdirSync(path.join(rootDir, 'services')).filter(
    (s) => existsSync(springYml(path.join(rootDir, 'services', s))) || isPythonService(s, rootDir),
  );
  const covered = all.filter((s) => existsSync(path.join(rootDir, 'services', s, SCHEMA_FILE)));
  return { covered, missing: all.filter((s) => !covered.includes(s)) };
}

/** A first schema from application.yml: every variable as a string, secret when its name says so. */
export function scaffold(service, rootDir = root) {
  const yml = readFileSync(
    path.join(rootDir, 'services', service, 'src/main/resources/application.yml'),
    'utf8',
  );
  const lines = [`service: ${service}`, 'keys:'];
  for (const p of placeholders(yml)) {
    const secret = /(SECRET|PASSWORD|_TOKEN|_KEYS?|_KEKS?)$/.test(p.env) ? ', secret: true' : '';
    const fallback = p.default === undefined ? '' : `, default: ${JSON.stringify(p.default)}`;
    lines.push(`  ${p.env}: { property: ${p.property}, type: string${fallback}${secret} }`);
  }
  return `${lines.join('\n')}\n`;
}

function main() {
  const at = process.argv.indexOf('--scaffold');
  if (at > 0) return process.stdout.write(scaffold(process.argv[at + 1]));
  const { covered, missing } = coverage();
  const problems = covered.flatMap((s) => serviceProblems(s));
  if (problems.length) {
    console.error(
      `${problems.join('\n')}\nSee services/<name>/${SCHEMA_FILE} and docs/engineering/configuration.md.`,
    );
    process.exit(1);
  }
  console.log(
    `config schemas: ${covered.join(', ')} agree (no schema yet: ${missing.length} services)`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

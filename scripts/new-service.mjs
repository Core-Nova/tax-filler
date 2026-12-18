// C18: a new Kotlin service from templates/spring-service (docs/engineering/new-service.md).
// Copies the template to services/<name> (and its k8s/ folder to deploy/k8s/base/apps/<name>), replaces the
// placeholders in file names and contents, adds the module to settings.gradle.kts and prints what is left to do by hand.
// Generators, contracts and indexes are never edited here: the printed steps name them.
//   node scripts/new-service.mjs <name> [--port <n>]      e.g. node scripts/new-service.mjs greeting-service
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TEMPLATE = path.join(ROOT, 'templates', 'spring-service');
const NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const PLACEHOLDER = /__(Name|NAME|name|package|short|snake|port)__/g;
const ANY_PLACEHOLDER = /__[A-Za-z]+__/;
const RENAMES = { 'README.template.md': 'README.md', 'SKILL.template.md': 'SKILL.md' };
const SKIP = new Set(['build', '.gradle', '.kotlin']);
// Kotlin hard keywords cannot be a package segment.
const KOTLIN_KEYWORDS = new Set(
  'as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while'.split(
    ' ',
  ),
);
const SERVICE_LINE = /^(\s*)"services:([^"]+)"(,?)\s*$/;

/** Why [name] cannot be a service folder name, or null when it can. */
export function nameProblem(name) {
  if (typeof name !== 'string' || !NAME.test(name)) {
    return 'the name is lower-case words joined by hyphens, e.g. greeting-service';
  }
  if (name.length > 40) return 'the name is at most 40 characters';
  const pkg = name.replace(/-service$/, '').replaceAll('-', '');
  if (KOTLIN_KEYWORDS.has(pkg)) return `"${pkg}" is a Kotlin keyword and cannot be a package`;
  return null;
}

/** The value of every placeholder for the service [name] on [port]. */
export function placeholderValues(name, port) {
  const short = name.replace(/-service$/, '');
  const words = short.split('-');
  return {
    name,
    short,
    package: words.join(''),
    snake: words.join('_'),
    NAME: words.join('_').toUpperCase(),
    Name: words.map((w) => w[0].toUpperCase() + w.slice(1)).join(''),
    port: String(port),
  };
}

/** [text] with every `__key__` replaced by its value. */
export function replacePlaceholders(text, values) {
  return text.replace(PLACEHOLDER, (_, key) => values[key]);
}

/** The first `server.port` of every services/<x>/src/main/resources/application.yml under [root], plus one. */
export function nextFreePort(root) {
  const services = path.join(root, 'services');
  const ports = (existsSync(services) ? readdirSync(services) : [])
    .map((s) => path.join(services, s, 'src', 'main', 'resources', 'application.yml'))
    .filter((file) => existsSync(file))
    .map((file) => /^server:\s*\n\s+port:\s*(\d+)/m.exec(readFileSync(file, 'utf8')))
    .filter(Boolean)
    .map((m) => Number(m[1]));
  return ports.length ? Math.max(...ports) + 1 : 8100;
}

/** settings.gradle.kts with `services:<name>` after the last included service. */
export function addToSettings(text, name) {
  const lines = text.split('\n');
  if (lines.some((l) => SERVICE_LINE.exec(l)?.[2] === name)) {
    throw new Error(`settings.gradle.kts already includes services:${name}`);
  }
  const last = lines.findLastIndex((l) => SERVICE_LINE.test(l));
  if (last < 0) throw new Error('settings.gradle.kts has no "services:..." line to add after');
  const [, indent, , comma] = SERVICE_LINE.exec(lines[last]);
  if (!comma) lines[last] = lines[last].replace(/"(\s*)$/, '",$1');
  lines.splice(last + 1, 0, `${indent}"services:${name}",`);
  return lines.join('\n');
}

/** Every file below [dir] as a path relative to it, with `/` separators. */
export function templateFiles(dir, base = dir) {
  return readdirSync(dir)
    .filter((entry) => !SKIP.has(entry))
    .flatMap((entry) => {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) return templateFiles(full, base);
      return [path.relative(base, full).split(path.sep).join('/')];
    });
}

/** Where the template file [rel] goes in the repository, relative to the root. */
export function targetPath(rel, values) {
  const parts = rel.split('/').map((p) => RENAMES[p] ?? replacePlaceholders(p, values));
  if (parts[0] === 'k8s')
    return ['deploy', 'k8s', 'base', 'apps', values.name, ...parts.slice(1)].join('/');
  return ['services', values.name, ...parts].join('/');
}

/** ktlint's import layout `*,java.**,javax.**,kotlin.**,^`: the group of one import path. */
function importGroup(line) {
  if (/ as \w+$/.test(line)) return 4;
  const at = ['import java.', 'import javax.', 'import kotlin.'].findIndex((p) =>
    line.startsWith(p),
  );
  return at + 1;
}

/**
 * Kotlin [text] with its import block sorted as ktlint wants. The order depends on the package name the placeholder
 * became (`bg.taxfiller.flags` sorts before `bg.taxfiller.greeting`, after `bg.taxfiller.billing`), so the template
 * cannot fix it in advance.
 */
export function sortKotlinImports(text) {
  const lines = text.split('\n');
  const first = lines.findIndex((l) => l.startsWith('import '));
  if (first < 0) return text;
  let end = first;
  while (end < lines.length && lines[end].startsWith('import ')) end += 1;
  const sorted = lines
    .slice(first, end)
    .sort((a, b) => importGroup(a) - importGroup(b) || (a < b ? -1 : a > b ? 1 : 0));
  lines.splice(first, end - first, ...sorted);
  return lines.join('\n');
}

/** The files to write: [{ target, content }] with every placeholder replaced; throws when one is left over. */
export function renderTemplate(templateDir, values) {
  return templateFiles(templateDir).map((rel) => {
    const target = targetPath(rel, values);
    const replaced = replacePlaceholders(readFileSync(path.join(templateDir, rel), 'utf8'), values);
    const content = target.endsWith('.kt') ? sortKotlinImports(replaced) : replaced;
    const left = ANY_PLACEHOLDER.exec(target) ?? ANY_PLACEHOLDER.exec(content);
    if (left) throw new Error(`unknown placeholder ${left[0]} in ${rel}`);
    return { target, content };
  });
}

/**
 * Creates the service [name] under [root] from [templateDir]: refuses an existing folder, writes the files, adds the
 * module to settings.gradle.kts. Returns { values, files } (files relative to the root).
 */
export function createService({ root = ROOT, name, port, templateDir = TEMPLATE }) {
  const problem = nameProblem(name);
  if (problem) throw new Error(problem);
  const values = placeholderValues(name, port ?? nextFreePort(root));
  for (const dir of [`services/${name}`, `deploy/k8s/base/apps/${name}`]) {
    if (existsSync(path.join(root, dir))) throw new Error(`${dir} already exists`);
  }
  const settingsFile = path.join(root, 'settings.gradle.kts');
  const settings = addToSettings(readFileSync(settingsFile, 'utf8'), name);
  const files = renderTemplate(templateDir, values);
  for (const { target, content } of files) {
    const file = path.join(root, target);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  writeFileSync(settingsFile, settings);
  return { values, files: files.map((f) => f.target) };
}

/** What the script leaves to a person, in order. */
export function manualSteps(values) {
  const { name, short, snake, NAME: env, port } = values;
  return [
    `Build it: ./gradlew :services:${name}:check (Windows: .\\gradlew.bat).`,
    `Replace the example (Note, account.manage, ${snake}.note_count) with the service's own records, permissions and flags.`,
    `Contract: contracts/openapi/${short}.yaml (index in contracts/README.md), paths in contracts/permissions/endpoints.md; then a ServedContractTest and its line in SERVED_CONTRACTS of scripts/ci-affected.mjs.`,
    `Permissions: add the service's own to contracts/permissions/catalogue.yaml, then pnpm authz:gen.`,
    `Flag: add ${snake}.note_count (or the service's own flags) to flags/registry.yaml; pnpm flags:check.`,
    `Database: database ${snake}, role ${snake}_svc in infra/postgres/init/01-service-databases.sh, deploy/k8s/base/data/postgres.yaml and deploy/k8s/base/data-cnpg (cluster.yaml, databases.yaml).`,
    `Kubernetes: add ${name}/ to deploy/k8s/base/apps/kustomization.yaml, an ingress rule from the gateway and the monitoring namespace on port ${port} in deploy/k8s/base/apps/policies, ${name} in IMAGE_SERVICES and DEPLOYMENTS of scripts/k8s-gen-overlays.mjs, then pnpm k8s:gen and pnpm k8s:render.`,
    `Secrets: ${env}_DB_PASSWORD comes from data-credentials (SERVICE_DB_PASSWORD); pnpm config:check.`,
    `Images: ${name} in scripts/docker-build-all.sh; monitoring: ${name} in deploy/platform/monitoring/monitors.yaml.`,
    `Docs: link services/${name}/README.md and SKILL.md from docs/README.md and add a row to services/README.md; pnpm docs:check.`,
  ];
}

function parseArgs(argv) {
  const args = { name: undefined, port: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--port') args.port = Number(argv[++i]);
    else args.name = argv[i];
  }
  if (
    args.port !== undefined &&
    !(Number.isInteger(args.port) && args.port > 1024 && args.port < 65536)
  ) {
    throw new Error('--port takes a number between 1025 and 65535');
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.name) {
    console.error(
      'Usage: node scripts/new-service.mjs <name> [--port <n>]   e.g. greeting-service',
    );
    process.exit(2);
  }
  const { values, files } = createService({ name: args.name, port: args.port });
  console.log(
    `Created ${values.name} on port ${values.port}: ${files.length} files, settings.gradle.kts updated.`,
  );
  console.log('Left to do by hand:');
  manualSteps(values).forEach((step, i) => console.log(`  ${i + 1}. ${step}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`new-service: ${error.message}`);
    process.exit(1);
  }
}

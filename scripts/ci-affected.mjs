// Affected-set computation for CI (.github/workflows/ci.yml, job `changes`).
// Reads the changed files and prints the jobs to run as JSON. The dependency graphs are read from
// the repository itself, so nothing here is a hand-kept list of services:
//   Kotlin      settings.gradle.kts (projects), build.gradle.kts and buildSrc convention plugins (project(":x") edges)
//   TypeScript  pnpm-workspace.yaml and every package.json ("workspace:*" edges)
//   Python      services/<name>/pyproject.toml
//   Containers  ports and URLs found in a project's tests and config (5432 -> postgres, 4222 -> nats, ...)
// The only table is CROSS_LINKS: files that a test of another language reads. A test guards it.
// No dependencies: it runs before `pnpm install`.
// Usage: node scripts/ci-affected.mjs --base origin/main     (git diff --name-only <base>...HEAD)
//        node scripts/ci-affected.mjs --all | --stdin | <file> <file> ...      (pnpm ci:affected)
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintChecksFor } from './lib/lint-checks.mjs';
import { imageTargets } from './scan-targets.mjs';

const ALL_SENTINEL = '.github/workflows/ci.yml';
const SKIP_DIRS = new Set([
  'node_modules',
  '.venv',
  'build',
  '.gradle',
  '.kotlin',
  'dist',
  '.expo',
  'tessdata',
  'fixtures',
  '__pycache__',
  '.pytest_cache',
  '.ruff_cache',
]);
const SCAN_EXTENSIONS = /\.(kt|kts|ts|yml|yaml|properties|py|toml)$/;

/** Ports and URLs that tell which container of docker-compose.yml a project's tests need. */
const CONTAINER_HINTS = [
  { container: 'postgres', re: /\b5432\b|jdbc:postgresql/ },
  { container: 'nats', re: /\b4222\b|nats:\/\//i },
  { container: 'redis', re: /\b6379\b|redis:\/\//i },
  { container: 's3', re: /\b8333\b|S3_ENDPOINT/ },
  { container: 'mailpit', re: /\b(1025|8025)\b|mailpit/i },
];

/** Files that affect a whole class of projects or one kind of job. Flag names are set on the state. */
const FILE_RULES = [
  // CE10: the lint entry point and its table decide which checks run, so a change to them reruns everything
  {
    re: /^\.github\/workflows\/ci\.yml$|^scripts\/ci-affected|^scripts\/(lint\.mjs|lib\/(lint-checks|sarif)\.mjs)$/,
    set: ['all'],
  },
  {
    re: /^(buildSrc|gradle)\/|^(settings|build)\.gradle\.kts$|^gradle\.properties$|^gradlew(\.bat)?$|^config\/detekt\/|^\.editorconfig$/,
    set: ['allKotlin'],
  },
  {
    re: /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|eslint\.config\.mjs|eslint-suppressions\.json|\.prettierrc\.json|\.prettierignore|tsconfig\.base\.json|\.editorconfig)$/,
    set: ['allTs'],
  },
  { re: /^(docker-compose\.yml|infra\/)/, set: ['infra'] },
  // P03: lock files and manifests feed the dependency scan; the scan's own configuration reruns it
  {
    re: /(^|\/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|uv\.lock|pyproject\.toml|build\.gradle\.kts|settings\.gradle\.kts|libs\.versions\.toml|gradle\.properties)$|^buildSrc\/|^config\/security\/|^scripts\/(scan|gradle\/)/,
    set: ['deps'],
  },
  { re: /^flags\//, set: ['flags'] },
  { re: /^contracts\//, set: ['contracts'] },
  { re: /^scripts\/(?!ci-affected)/, set: ['scripts'] },
  // CE07: shellcheck and shfmt run when a shell script or their rules change
  { re: /\.sh$|^\.gitattributes$|^scripts\/(lint-shell|shell-baseline)/, set: ['shell'] },
  // CE08: hadolint, kube-linter, yamllint, actionlint and markdownlint run when their inputs or rules change
  {
    re: /(^|\/)Dockerfile[\w.-]*$|\.(ya?ml|md)$|^\.(hadolint|yamllint|kube-linter|markdownlint)|^scripts\/(lint-(docker|k8s|workflows|md|files)|lib\/file-lint|lint-baselines\/|vm-lint-tools)/,
    set: ['filelint'],
  },
  // CE09: Semgrep runs when a Kotlin, TypeScript or Python source or the scan's own files change
  {
    re: /\.(kt|tsx?|js|mjs|py)$|^\.semgrepignore$|^config\/security\/semgrep|^scripts\/(scan-semgrep|vm-semgrep)/,
    set: ['semgrep'],
  },
  { re: /^scripts\/check-docs/, set: ['docs'] },
  { re: /^scripts\/check-flags/, set: ['flags'] },
  { re: /^scripts\/check-code-shape\.py$/, set: ['allPython'] },
  { re: /^docs\//, set: ['docs'] },
];

/** AX03: each service's ServedContractTest compares what it serves with its contract file. */
const SERVED_CONTRACTS = [
  ['admin', 'services/admin-service', 'bg/taxfiller/admin'],
  ['audit', 'services/audit-service', 'bg/taxfiller/audit'],
  ['billing', 'services/billing-service', 'bg/taxfiller/billing'],
  ['compliance', 'services/compliance-service', 'bg/taxfiller/compliance'],
  ['accounting', 'services/accounting-service', 'bg/taxfiller/accounting'],
  ['conversation', 'services/conversation-service', 'bg/taxfiller/conversation'],
  ['filing', 'services/filing-service', 'bg/taxfiller/filing'],
  ['identity', 'services/identity-service', 'bg/taxfiller/identity'],
  ['insights', 'services/insights-service', 'bg/taxfiller/insights'],
  ['notification', 'services/notification-service', 'bg/taxfiller/notification'],
  ['practice', 'services/practice-service', 'bg/taxfiller/practice'],
  ['submission', 'services/submission-service', 'bg/taxfiller/submission'],
  ['tax-engine', 'services/tax-engine', 'bg/taxfiller/engine'],
  ['work', 'services/work-service', 'bg/taxfiller/work'],
].map(([contract, dir, pkg]) => ({
  re: new RegExp(`^contracts/openapi/${contract}\\.yaml$`),
  kotlin: [dir],
  guards: [
    {
      file: `${dir}/src/test/kotlin/${pkg}/ServedContractTest.kt`,
      needle: `contractFile("${contract}")`,
    },
  ],
}));

/**
 * Files read by a test of another project (a different language or folder), so the graph cannot see them.
 * `guards` name the test file and the text it must still contain: `linkProblems` fails when a link rots.
 */
export const CROSS_LINKS = [
  ...SERVED_CONTRACTS,
  {
    re: /^contracts\/openapi\/document\.yaml$/,
    python: ['services/document-service'],
    guards: [
      { file: 'services/document-service/tests/test_served_contract.py', needle: 'document.yaml' },
    ],
  },
  {
    re: /^contracts\//,
    kotlin: ['services/tax-engine'],
    guards: [
      {
        file: 'services/tax-engine/src/test/kotlin/bg/taxfiller/engine/ContractTest.kt',
        needle: 'contracts/openapi/tax-engine.yaml',
      },
    ],
  },
  {
    re: /^(contracts\/|services\/tax-engine\/src\/main\/resources\/rulepacks\/)/,
    ts: ['@taxfiller/client'],
    guards: [
      {
        file: 'apps/client/test/rulepack-contract.test.ts',
        needle: 'rulepacks/BG/2026/questions.yaml',
      },
    ],
  },
  {
    // CY04: the BG adapter's tests read the BG packs, which stay in tax-engine's resources until CY07
    re: /^services\/tax-engine\/src\/main\/resources\/rulepacks\/BG\//,
    kotlin: ['jurisdictions/bg'],
    guards: [
      {
        file: 'jurisdictions/bg/build.gradle.kts',
        needle: 'services/tax-engine/src/main/resources',
      },
    ],
  },
  {
    // CY15: submission-service bundles the packs' headers, messages (the texts of the printed return) and release
    // manifests at build time, until the pack registry (CY07) serves them
    re: /^services\/tax-engine\/src\/main\/resources\/rulepacks\/[A-Z]{2}\/\d{4}\/(pack\.yaml|messages\.yaml|history\/manifest\.json)$/,
    kotlin: ['services/submission-service'],
    guards: [
      {
        file: 'services/submission-service/build.gradle.kts',
        needle: 'services/tax-engine/src/main/resources',
      },
    ],
  },
  {
    // CY11: filing-service bundles the packs' headers, details schemas and release manifests at build time (the country
    // adapter checks a case's details with them), and V35 their questions (the health-data marks), until the pack
    // registry (CY07) serves them
    re: /^services\/tax-engine\/src\/main\/resources\/rulepacks\/[A-Z]{2}\/\d{4}\/(pack\.yaml|details\.yaml|questions\.yaml|history\/manifest\.json)$/,
    kotlin: ['services/filing-service'],
    guards: [
      {
        file: 'services/filing-service/build.gradle.kts',
        needle: 'services/tax-engine/src/main/resources',
      },
    ],
  },
  {
    // CY13: the scanner templates are in the packs; document-service reads them from there (DOCSCAN_PACKS)
    re: /^services\/tax-engine\/src\/main\/resources\/rulepacks\/[A-Z]{2}\/\d{4}\/templates\//,
    python: ['services/document-service'],
    guards: [
      {
        file: 'services/document-service/src/docscan/pipeline/packs.py',
        needle: '"tax-engine"',
      },
      {
        file: 'services/document-service/Dockerfile',
        needle: 'services/tax-engine/src/main/resources/rulepacks',
      },
    ],
  },
  {
    // CY21: document-service's XT test scans with the template of the fictional test country's pack, which lives in
    // the test-only adapter module jurisdictions/xt (Kotlin users of the module follow from its project() edges)
    re: /^jurisdictions\/xt\/src\/main\/resources\/rulepacks\//,
    python: ['services/document-service'],
    guards: [
      {
        file: 'services/document-service/tests/test_xt_country.py',
        needle: '"jurisdictions" / "xt" / "src" / "main" / "resources" / "rulepacks"',
      },
    ],
  },
  {
    re: /^contracts\/openapi\/[^/]+\.yaml$/,
    ts: ['@taxfiller/api-types'],
    guards: [{ file: 'packages/api-types/scripts/generate.mjs', needle: 'contracts/openapi' }],
  },
  {
    re: /^flags\//,
    kotlin: ['libs/flags'],
    ts: ['@taxfiller/flags', '@taxfiller/client'],
    guards: [
      { file: 'libs/flags/build.gradle.kts', needle: 'flags/registry.yaml' },
      { file: 'packages/flags/src/registry.ts', needle: 'flags/registry.yaml' },
      { file: 'apps/client/test/flags.test.ts', needle: 'flags/registry.yaml' },
    ],
  },
];

function readText(root, rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function listDirs(root, rel) {
  const dir = join(root, rel);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !SKIP_DIRS.has(entry.name))
    .map((entry) => `${rel}/${entry.name}`)
    .sort();
}

/** Text files below rel (a folder or a file), without build output and virtual environments. */
function scanFiles(root, rel, found) {
  const full = join(root, rel);
  if (!existsSync(full)) return;
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) scanFiles(root, child, found);
    else if (SCAN_EXTENSIONS.test(entry.name)) found.push(child);
  }
}

/** The containers (names in docker-compose.yml) a project's tests and config point at. */
export function detectContainers(root, dir, scanDirs) {
  const files = [];
  for (const sub of scanDirs) scanFiles(root, `${dir}/${sub}`, files);
  const text = files.map((file) => readText(root, file)).join('\n');
  return CONTAINER_HINTS.filter((hint) => hint.re.test(text)).map((hint) => hint.container);
}

/** Gradle project paths from the include(...) calls of settings.gradle.kts, e.g. ":libs:flags". */
export function kotlinProjectPaths(root) {
  const text = readText(root, 'settings.gradle.kts');
  const paths = [];
  for (const block of text.matchAll(/include\(([\s\S]*?)\)/g)) {
    for (const name of block[1].matchAll(/"([^"]+)"/g)) paths.push(`:${name[1]}`);
  }
  return paths;
}

/** Adds the project(":x") references of a build script and of the convention plugins it applies. */
function scanBuildScript(root, rel, refs, seenPlugins) {
  if (!existsSync(join(root, rel))) return;
  const text = readText(root, rel);
  for (const match of text.matchAll(/project\("(:[^"]+)"\)/g)) refs.add(match[1]);
  for (const match of text.matchAll(/id\("(taxfiller\.[\w.-]+)"\)/g)) {
    if (seenPlugins.has(match[1])) continue;
    seenPlugins.add(match[1]);
    scanBuildScript(root, `buildSrc/src/main/kotlin/${match[1]}.gradle.kts`, refs, seenPlugins);
  }
}

function kotlinProject(root, path) {
  const dir = path.slice(1).replaceAll(':', '/');
  const refs = new Set();
  scanBuildScript(root, `${dir}/build.gradle.kts`, refs, new Set());
  refs.delete(path);
  const needs = detectContainers(root, dir, ['src/test', 'src/main/resources']);
  return { name: dir, key: path, dir, deps: refs, needs };
}

export function kotlinProjects(root) {
  const projects = kotlinProjectPaths(root)
    .filter((path) =>
      existsSync(join(root, path.slice(1).replaceAll(':', '/'), 'build.gradle.kts')),
    )
    .map((path) => kotlinProject(root, path));
  const known = new Set(projects.map((project) => project.key));
  for (const project of projects)
    project.deps = new Set([...project.deps].filter((d) => known.has(d)));
  return projects;
}

function workspaceDeps(json) {
  const deps = new Set();
  for (const field of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    for (const [name, range] of Object.entries(json[field] ?? {})) {
      if (String(range).startsWith('workspace:')) deps.add(name);
    }
  }
  return deps;
}

/**
 * The containers a package's tests connect to: only those they really open a connection to. The BFF tests name NATS and
 * PostgreSQL addresses as plain text (fake transports), so the general hints would start containers nobody uses.
 */
function tsContainers(root, dir) {
  const files = [];
  scanFiles(root, `${dir}/test`, files);
  return files.some((file) => /new Redis\(\s*['"`]redis:\/\//.test(readText(root, file)))
    ? ['redis']
    : [];
}

function tsPackage(root, dir) {
  const file = `${dir}/package.json`;
  if (!existsSync(join(root, file))) return null;
  const json = JSON.parse(readText(root, file));
  const scripts = json.scripts ?? {};
  return {
    name: json.name,
    key: json.name,
    dir,
    deps: workspaceDeps(json),
    typecheck: Boolean(scripts.typecheck),
    test: Boolean(scripts.test) && !/playwright/.test(scripts.test),
    needs: tsContainers(root, dir),
    budget: Boolean(scripts['budget:startup']),
  };
}

/** The `packages:` list of pnpm-workspace.yaml (read without a YAML parser: CI runs this before any install). */
function workspacePatterns(root) {
  const lines = readText(root, 'pnpm-workspace.yaml').split(/\r?\n/);
  const start = lines.findIndex((line) => /^packages:/.test(line));
  const patterns = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break; // next top-level key
    const item = /^\s+-\s*["']?([^"'\s#]+)/.exec(line);
    if (item) patterns.push(item[1]);
  }
  return start < 0 ? [] : patterns;
}

/** Workspace packages of pnpm-workspace.yaml (patterns of the form `folder/*`) with their workspace deps. */
export function tsPackages(root) {
  const patterns = workspacePatterns(root);
  const dirs = patterns.flatMap((pattern) => {
    if (!pattern.endsWith('/*')) throw new Error(`unsupported workspace pattern: ${pattern}`);
    return listDirs(root, pattern.slice(0, -2));
  });
  return dirs.map((dir) => tsPackage(root, dir)).filter(Boolean);
}

/** Python services: every folder under services/ with a pyproject.toml. */
export function pythonProjects(root) {
  return listDirs(root, 'services')
    .filter((dir) => existsSync(join(root, dir, 'pyproject.toml')))
    .map((dir) => ({
      name: dir.split('/').pop(),
      key: dir,
      dir,
      deps: new Set(),
      needs: detectContainers(root, dir, ['tests', 'src']),
    }));
}

export function loadModel(root) {
  return { kotlin: kotlinProjects(root), ts: tsPackages(root), python: pythonProjects(root) };
}

/** The node whose folder is the longest prefix of the file, or undefined. */
function ownerOf(file, nodes) {
  let best;
  for (const node of nodes) {
    const inside = file.startsWith(`${node.dir}/`);
    if (inside && (!best || node.dir.length > best.dir.length)) best = node;
  }
  return best;
}

/** The seeds plus everything that depends on them, directly or through other nodes. */
export function withDependents(seeds, nodes) {
  const result = new Set(seeds);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of nodes) {
      if (result.has(node.key) || ![...node.deps].some((dep) => result.has(dep))) continue;
      result.add(node.key);
      grew = true;
    }
  }
  return result;
}

function newState() {
  return {
    all: false,
    allKotlin: false,
    allTs: false,
    allPython: false,
    infra: false,
    deps: false,
    flags: false,
    contracts: false,
    docs: false,
    scripts: false,
    shell: false,
    filelint: false,
    semgrep: false,
    kotlin: new Set(),
    ts: new Set(),
    python: new Set(),
  };
}

function applyLinks(file, state) {
  for (const link of CROSS_LINKS) {
    if (!link.re.test(file)) continue;
    for (const dir of link.kotlin ?? []) state.kotlin.add(dir);
    for (const name of link.ts ?? []) state.ts.add(name);
    for (const dir of link.python ?? []) state.python.add(dir);
  }
}

function attribute(file, model, state) {
  const kotlin = ownerOf(file, model.kotlin);
  if (kotlin) state.kotlin.add(kotlin.key);
  const ts = ownerOf(file, model.ts);
  if (ts) state.ts.add(ts.key);
  const python = ownerOf(file, model.python);
  if (python) state.python.add(python.key);
}

function applyFile(file, model, state) {
  if (/\.md$/.test(file)) {
    state.docs = true; // prose never builds anything
    state.filelint = true; // CE08: markdownlint
    return;
  }
  for (const rule of FILE_RULES) {
    if (rule.re.test(file)) for (const flag of rule.set) state[flag] = true;
  }
  applyLinks(file, state);
  attribute(file, model, state);
}

/** Link targets are given as folders (Kotlin) or package names (TS); Gradle paths are the node keys. */
function resolveKotlinTargets(state, model) {
  const byDir = new Map(model.kotlin.map((project) => [project.dir, project.key]));
  const keys = new Set();
  for (const entry of state.kotlin) keys.add(byDir.get(entry) ?? entry);
  return keys;
}

function selectKotlin(state, model) {
  const everything = state.all || state.allKotlin;
  const seeds = resolveKotlinTargets(state, model);
  if (state.infra) model.kotlin.filter((p) => p.needs.length > 0).forEach((p) => seeds.add(p.key));
  const keys = everything
    ? new Set(model.kotlin.map((p) => p.key))
    : withDependents(seeds, model.kotlin);
  return model.kotlin
    .filter((p) => keys.has(p.key))
    .map((p) => ({ name: p.name, project: p.key, needs: p.needs.join(' ') }));
}

function selectTs(state, model) {
  const keys =
    state.all || state.allTs
      ? new Set(model.ts.map((p) => p.key))
      : withDependents(state.ts, model.ts);
  if (state.infra) model.ts.filter((p) => p.needs.length > 0).forEach((p) => keys.add(p.key));
  return model.ts
    .filter((p) => keys.has(p.key))
    .map((p) => ({
      name: p.name,
      dir: p.dir,
      typecheck: p.typecheck,
      test: p.test,
      needs: p.needs.join(' '),
    }));
}

function selectPython(state, model) {
  const everything = state.all || state.allPython;
  return model.python
    .filter((p) => everything || state.python.has(p.key) || (state.infra && p.needs.length > 0))
    .map((p) => ({ name: p.name, dir: p.dir, needs: p.needs.join(' ') }));
}

/**
 * S04: the Playwright job (packages/e2e against the stack of `pnpm dev:stack` and the web export) runs when anything
 * it exercises is selected: the e2e package, the client or the BFF (a change to a package they use selects them
 * through the workspace edges), any Kotlin service or the Python document-service. Libraries only matter through
 * the services that depend on them, which are already in the selection.
 */
const E2E_PACKAGES = new Set(['@taxfiller/e2e', '@taxfiller/client', '@taxfiller/bff']);
function selectE2e(everything, kotlin, ts, python) {
  if (everything) return true;
  return (
    ts.some((p) => E2E_PACKAGES.has(p.name)) ||
    kotlin.some((p) => p.project.startsWith(':services:') || p.name.startsWith('services/')) ||
    python.length > 0
  );
}

/** MB09: the selected TypeScript packages that define a `budget:startup` script (their web bundle size budget). */
function selectBudget(ts, model) {
  const withBudget = new Set(model.ts.filter((p) => p.budget).map((p) => p.name));
  return ts.filter((p) => withBudget.has(p.name)).map(({ name, dir }) => ({ name, dir }));
}

/** P03: the container images (one per Dockerfile, read from the repository) whose project is in the matrices. */
function selectImages(root, kotlin, ts, python) {
  const dirs = new Set([...kotlin, ...ts, ...python].map((p) => p.dir ?? p.name));
  return imageTargets(root)
    .filter((image) => dirs.has(image.dir))
    .map(({ name, dockerfile, target }) => ({ name, dockerfile, target: target ?? '' }));
}

/** The jobs to run for a list of changed files (repository-relative, `/` separators). */
export function computeAffected(root, files) {
  const model = loadModel(root);
  const state = newState();
  for (const file of files) applyFile(file.replaceAll('\\', '/').trim(), model, state);
  const everything = state.all;
  const kotlin = selectKotlin(state, model);
  const ts = selectTs(state, model);
  const python = selectPython(state, model);
  return {
    kotlin,
    ts,
    budget: selectBudget(ts, model),
    python,
    e2e: selectE2e(everything, kotlin, ts, python),
    images: selectImages(root, kotlin, ts, python),
    deps: everything || state.deps,
    contracts: everything || state.contracts,
    flags: everything || state.flags,
    scripts: everything || state.scripts,
    shell: everything || state.shell,
    filelint: everything || state.filelint,
    semgrep: everything || state.semgrep,
    docs: everything || state.docs,
    lint: lintChecksFor(
      files.map((f) => f.replaceAll('\\', '/').trim()),
      everything,
    ),
  };
}

/** Rotten CROSS_LINKS: a missing target project, a missing test file or a test that no longer names the file. */
export function linkProblems(root) {
  const model = loadModel(root);
  const problems = [];
  for (const link of CROSS_LINKS) {
    for (const dir of link.kotlin ?? []) {
      if (!model.kotlin.some((p) => p.dir === dir)) problems.push(`no Kotlin project in ${dir}`);
    }
    for (const name of link.ts ?? []) {
      if (!model.ts.some((p) => p.name === name)) problems.push(`no TypeScript package ${name}`);
    }
    for (const guard of link.guards) {
      const exists = existsSync(join(root, guard.file));
      if (!exists) problems.push(`${guard.file} is missing`);
      else if (!readText(root, guard.file).includes(guard.needle))
        problems.push(`${guard.file} no longer mentions ${guard.needle}`);
    }
  }
  return problems;
}

function changedFiles(root, argv) {
  const baseAt = argv.indexOf('--base');
  if (argv.includes('--all')) return [ALL_SENTINEL];
  if (argv.includes('--stdin')) return readFileSync(0, 'utf8').split(/\r?\n/);
  if (baseAt < 0) return argv;
  const base = argv[baseAt + 1];
  if (!base || /^0+$/.test(base)) return [ALL_SENTINEL]; // a new branch has no base: run everything
  try {
    const out = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], {
      cwd: root,
      encoding: 'utf8',
    });
    return out.split(/\r?\n/);
  } catch {
    return [ALL_SENTINEL]; // base not reachable (shallow clone, force push): run everything
  }
}

function main(argv) {
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  const files = changedFiles(root, argv).filter((file) => file.trim() !== '');
  process.stdout.write(`${JSON.stringify(computeAffected(root, files))}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
